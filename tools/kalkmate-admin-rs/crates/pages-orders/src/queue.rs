//! Strona: FulfillmentPage — kolejka realizacji zamówień od NAJSTARSZEGO opłaconego.
//! API: GET /api/admin/orders?view=to_ship&sort=oldest, PATCH /api/admin/orders/{id},
//! POST /api/admin/orders/{id}/basecourier (+ GET …/basecourier/label).

use std::time::Duration;

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::egui_extras;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, fmt, icons, ui, Action, ApiError, Ctx, Page, Remote, Route, Tone};

use crate::model::{self, ListResponse, Order};

/// Kolejka jest mała — jedna strona = maksimum API.
const PAGE_SIZE: usize = 200;
const ROW_H: f32 = 52.0;
/// Auto-odświeżanie, gdy strona jest widoczna.
const REFRESH_SECS: f32 = 60.0;
const HOUR: i64 = 3600;
const DAY: i64 = 24 * HOUR;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Filter {
    All,
    Unfulfilled,
    InProgress,
    Packing,
}

impl Filter {
    fn matches(self, o: &Order) -> bool {
        match self {
            Filter::All => true,
            Filter::Unfulfilled => stage(o) == "unfulfilled",
            Filter::InProgress => stage(o) == "in_progress",
            Filter::Packing => stage(o) == "packing",
        }
    }
}

/// Status realizacji (puste = nieruszone, jak w API).
fn stage(o: &Order) -> &str {
    if o.fulfillment_status.is_empty() { "unfulfilled" } else { o.fulfillment_status.as_str() }
}

/// Od kiedy zamówienie czeka: opłacenie, a dla starych bez `paidAt` — utworzenie.
fn waiting_since(o: &Order) -> i64 {
    o.paid_at.unwrap_or(o.created)
}

/// „2 dni 5 h", „5 h 12 min", „35 min".
pub fn wait_text(secs: i64) -> String {
    let s = secs.max(0);
    let (d, h, m) = (s / DAY, (s % DAY) / HOUR, (s % HOUR) / 60);
    if d > 0 {
        let unit = if d == 1 { "dzień" } else { "dni" };
        if h > 0 { format!("{d} {unit} {h} h") } else { format!("{d} {unit}") }
    } else if h > 0 {
        format!("{h} h {m} min")
    } else {
        format!("{m} min")
    }
}

/// Ton wieku: < 24 h normalny, 1–3 dni ostrzeżenie, > 3 dni czerwony.
pub fn wait_tone(secs: i64) -> Tone {
    if secs < DAY {
        Tone::Neutral
    } else if secs <= 3 * DAY {
        Tone::Warning
    } else {
        Tone::Danger
    }
}

fn is_pdf(b: &[u8]) -> bool {
    b.starts_with(b"%PDF")
}

/// Ilość + imiona z personalizacji (do kolumny „Sztuki").
fn units_text(o: &Order) -> (String, String) {
    let qty = o.quantity.max(1);
    let mut names: Vec<&str> = o.personalizations.iter().map(|u| u.name.trim()).filter(|n| !n.is_empty()).collect();
    if names.is_empty()
        && let Some(n) = o.personalized_name.as_deref()
        && !n.trim().is_empty()
    {
        names.push(n.trim());
    }
    let q = if qty == 1 { "1 szt.".to_string() } else { format!("{qty} szt.") };
    (q, names.join(", "))
}

fn short(s: &str, max: usize) -> String {
    let one_line = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if one_line.chars().count() <= max {
        one_line
    } else {
        format!("{}…", one_line.chars().take(max).collect::<String>())
    }
}

/// Co czeka na potwierdzenie.
enum Pending {
    Ship(String, String),
    Shipped(String, String),
}

/// Akcja w wierszu (klik → po klatce).
enum RowAct {
    Start(String, String),
    Label(Box<Order>),
    Shipped(String, String),
    Open(String),
}

pub struct FulfillmentPage {
    list: Remote<ListResponse>,
    /// Offset ostatniego żądania (0 = od nowa).
    req_offset: usize,
    want_offset: usize,
    orders: Vec<Order>,
    total: Option<i64>,
    has_more: bool,
    next_offset: usize,
    filter: Filter,
    confirm: ui::Confirm,
    pending: Option<Pending>,
    /// Akcja na jednym zamówieniu (id, wynik: komunikat dla toastu).
    act: Action<String>,
    act_id: Option<String>,
}

impl Default for FulfillmentPage {
    fn default() -> Self {
        Self {
            list: Remote::default(),
            req_offset: 0,
            want_offset: 0,
            orders: Vec::new(),
            total: None,
            has_more: false,
            next_offset: 0,
            filter: Filter::All,
            confirm: ui::Confirm::default(),
            pending: None,
            act: Action::default(),
            act_id: None,
        }
    }
}

impl FulfillmentPage {
    fn reload(&mut self) {
        self.want_offset = 0;
        self.list.invalidate();
    }

    fn start_status(&mut self, ctx: &egui::Context, cx: &mut Ctx, id: String, number: String, status: &'static str, label: &'static str) {
        let api = cx.api.clone();
        self.act_id = Some(id.clone());
        self.act.start(ctx, move || {
            api.patch::<Value, _>(&format!("/api/admin/orders/{}", enc(&id)), &json!({ "fulfillment_status": status }))?;
            Ok(format!("{number}: {label}"))
        });
    }

    /// Etykieta: istniejąca przesyłka → pobierz PDF; brak → nadaj InPost (płatne) i pobierz.
    fn start_label(&mut self, ctx: &egui::Context, cx: &mut Ctx, id: String, number: String, create: bool) {
        let api = cx.api.clone();
        self.act_id = Some(id.clone());
        self.act.start(ctx, move || {
            let base = format!("/api/admin/orders/{}/basecourier", enc(&id));
            if create {
                let v: Value = api.post(&base, &json!({}))?;
                if v.get("ok").and_then(Value::as_bool) != Some(true) {
                    let e = v.get("error").and_then(Value::as_str).unwrap_or("nieznany błąd");
                    return Err(ApiError::Decode(format!("{number}: {e}")));
                }
            }
            match api.get_bytes(&format!("{base}/label")) {
                Ok(f) if is_pdf(&f.bytes) => {
                    desktop::open_bytes(&format!("etykieta-{number}"), "pdf", &f.bytes).map_err(ApiError::Decode)?;
                    Ok(if create { format!("{number}: nadano, etykieta otwarta") } else { String::new() })
                }
                // Nadanie się udało, ale etykieta bywa gotowa dopiero po chwili.
                _ if create => Ok(format!("{number}: nadano — etykieta jeszcze niegotowa, pobierz ją za chwilę")),
                Ok(_) => Err(ApiError::Decode(format!("{number}: Base Courier nie zwrócił etykiety PDF"))),
                Err(e) => Err(e),
            }
        });
    }

    fn handle_row(&mut self, ctx: &egui::Context, cx: &mut Ctx, a: RowAct) {
        match a {
            RowAct::Open(id) => cx.navigate(Route::OrderDetail(id)),
            RowAct::Start(id, number) => self.start_status(ctx, cx, id, number, "in_progress", "w realizacji"),
            RowAct::Shipped(id, number) => {
                let text = format!(
                    "Oznaczyć {number} jako wysłane?\n\nZamówienie zniknie z kolejki, a klient dostanie maila o zmianie statusu."
                );
                self.pending = Some(Pending::Shipped(id, number));
                self.confirm.open("Oznaczyć jako wysłane?", &text, "Wysłane", false, "shipped");
            }
            RowAct::Label(o) => {
                let o = *o;
                if o.has_shipment {
                    self.start_label(ctx, cx, o.id, o.order_number, false);
                } else if o.can_ship_inpost() {
                    let text = format!(
                        "Nadać paczkę InPost Paczkomat dla {} ({}) przez Base Courier?\n\nTo PŁATNE nadanie. Po nadaniu zamówienie przejdzie w „Pakujemy”, a etykieta otworzy się jako PDF.",
                        o.order_number, o.pickup_point
                    );
                    self.pending = Some(Pending::Ship(o.id, o.order_number));
                    self.confirm.open("Nadać paczkę?", &text, "Nadaj (płatne)", false, "ship");
                } else {
                    // Zagraniczne / bez paczkomatu — wybór kuriera tylko w szczegółach.
                    cx.navigate(Route::OrderDetail(o.id));
                }
            }
        }
    }
}

impl Page for FulfillmentPage {
    fn on_enter(&mut self, _route: &Route) {
        self.reload();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // 1) Dane.
        if self.list.just_loaded()
            && let Some(resp) = self.list.take()
            && self.req_offset == self.want_offset
        {
            if self.req_offset == 0 {
                self.orders = resp.orders;
            } else {
                for o in resp.orders {
                    if !self.orders.iter().any(|x| x.id == o.id) {
                        self.orders.push(o);
                    }
                }
            }
            self.total = resp.counts.to_ship;
            self.has_more = resp.has_more;
            self.next_offset = resp.next_offset.max(0) as usize;
        }
        let acting = self.act.is_running();
        // Auto-odświeżanie co 60 s (tylko gdy strona widoczna — ui() woła się tylko wtedy).
        if !acting && !self.confirm.is_open() && !self.list.is_loading() && self.list.error().is_none() && self.list.older_than(REFRESH_SECS) {
            self.reload();
        }
        if self.list.needs_load() {
            let api = cx.api.clone();
            self.req_offset = self.want_offset;
            let path = format!("/api/admin/orders?view=to_ship&sort=oldest&limit={PAGE_SIZE}&offset={}", self.want_offset);
            self.list.request(ui.ctx(), move || api.get(&path));
        }
        ui.ctx().request_repaint_after(Duration::from_secs(REFRESH_SECS as u64 + 1));

        // 2) Wyniki akcji i potwierdzenia.
        if let Some(res) = self.act.poll() {
            self.act_id = None;
            match res {
                Ok(msg) if !msg.is_empty() => cx.toasts.success(msg),
                Ok(_) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
            self.reload();
        }
        if let Some(yes) = self.confirm.show(ui.ctx()) {
            let pending = self.pending.take();
            if yes {
                let ctx = ui.ctx().clone();
                match pending {
                    Some(Pending::Ship(id, number)) => self.start_label(&ctx, cx, id, number, true),
                    Some(Pending::Shipped(id, number)) => self.start_status(&ctx, cx, id, number, "shipped", "wysłane"),
                    None => {}
                }
            }
        }

        let loading = self.list.is_loading();
        let list_error = self.list.error().map(str::to_string);
        let now = chrono::Utc::now().timestamp();

        ui::page(ui, |ui| {
            ui::page_header(ui, "Realizacja zamówień", "Opłacone zamówienia do zrobienia — od najdłużej czekającego", |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.reload();
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            // Kafelki.
            let count = |f: Filter| self.orders.iter().filter(|o| f.matches(o)).count() as i64;
            let (n_new, n_prog, n_pack) = (count(Filter::Unfulfilled), count(Filter::InProgress), count(Filter::Packing));
            let total = self.total.unwrap_or(self.orders.len() as i64);
            let oldest = self.orders.iter().map(|o| now - waiting_since(o)).max();
            let partial = if self.has_more { "z załadowanych" } else { "" };
            ui::columns(ui, 5, |c| {
                ui::stat(&mut c[0], "W kolejce", &fmt::int(total), "opłacone, niewysłane", Tone::Neutral);
                ui::stat(&mut c[1], "Nieruszone", &fmt::int(n_new), partial, if n_new > 0 { Tone::Warning } else { Tone::Neutral });
                ui::stat(&mut c[2], "W realizacji", &fmt::int(n_prog), partial, Tone::Info);
                ui::stat(&mut c[3], "Pakujemy", &fmt::int(n_pack), "etykieta gotowa, czeka na kuriera", Tone::Neutral);
                match oldest {
                    Some(s) => ui::stat(&mut c[4], "Najstarsze czeka", &wait_text(s), "od opłacenia", wait_tone(s)),
                    None => ui::stat(&mut c[4], "Najstarsze czeka", "—", "", Tone::Neutral),
                };
            });
            ui.add_space(4.0);

            let labels = [
                (Filter::All, format!("Wszystkie  {}", self.orders.len())),
                (Filter::Unfulfilled, format!("Nieruszone  {n_new}")),
                (Filter::InProgress, format!("W realizacji  {n_prog}")),
                (Filter::Packing, format!("Pakujemy  {n_pack}")),
            ];
            let options: Vec<(Filter, &str)> = labels.iter().map(|(f, l)| (*f, l.as_str())).collect();
            ui::tabs(ui, &mut self.filter, &options);

            if let Some(err) = list_error
                && ui::error_retry(ui, &err)
            {
                self.reload();
            }

            ui::card(ui, |ui| {
                let visible: Vec<(usize, &Order)> =
                    self.orders.iter().enumerate().filter(|(_, o)| self.filter.matches(o)).collect();
                if visible.is_empty() {
                    if loading && self.orders.is_empty() {
                        ui::spinner_row(ui, "Ładowanie kolejki…");
                    } else if self.orders.is_empty() {
                        ui::empty(ui, icons::CHECK_CIRCLE, "Wszystko wysłane", "Brak opłaconych zamówień czekających na realizację.");
                    } else {
                        ui::empty(ui, icons::FUNNEL, "Nic w tym filtrze", "Wybierz inny filtr.");
                    }
                    return;
                }
                let act = table(ui, &visible, now, self.act_id.as_deref(), acting);
                let shown = visible.len();
                drop(visible);
                if let Some(a) = act {
                    let ctx = ui.ctx().clone();
                    self.handle_row(&ctx, cx, a);
                }
                ui.add_space(8.0);
                ui.horizontal(|ui| {
                    ui::faint(ui, format!("Wyświetlono {} z {}", fmt::int(shown as i64), fmt::int(total)));
                    if self.has_more {
                        let clicked = ui.add_enabled_ui(!loading, |ui| ui::button(ui, icons::ARROW_DOWN, "Załaduj więcej")).inner.clicked();
                        if clicked {
                            self.want_offset = self.next_offset;
                            self.list.invalidate();
                        }
                    }
                });
            });
        });
    }
}

/// Tabela kolejki; zwraca klikniętą akcję. `visible` = (pozycja w kolejce od 0, zamówienie).
fn table(ui: &mut egui::Ui, visible: &[(usize, &Order)], now: i64, busy_id: Option<&str>, acting: bool) -> Option<RowAct> {
    let p = pal(ui);
    let mut out: Option<RowAct> = None;
    ui::table(ui, "fulfillment_queue")
        .sense(egui::Sense::click())
        .column(egui_extras::Column::exact(40.0))
        .column(egui_extras::Column::exact(130.0))
        .column(egui_extras::Column::remainder().at_least(140.0).clip(true))
        .column(egui_extras::Column::exact(100.0).clip(true))
        .column(egui_extras::Column::exact(140.0).clip(true))
        .column(egui_extras::Column::exact(90.0))
        .column(egui_extras::Column::exact(100.0))
        .column(egui_extras::Column::exact(85.0))
        .column(egui_extras::Column::exact(250.0))
        .header(ui::HEADER_HEIGHT, |mut h| {
            h.col(|ui| ui::th(ui, "#"));
            h.col(|ui| ui::th(ui, "Numer"));
            h.col(|ui| ui::th(ui, "Klient"));
            h.col(|ui| ui::th(ui, "Sztuki"));
            h.col(|ui| ui::th(ui, "Dostawa"));
            h.col(|ui| ui::th(ui, "Kwota"));
            h.col(|ui| ui::th(ui, "Status"));
            h.col(|ui| ui::th(ui, "Czeka"));
            h.col(|ui| ui::th(ui, "Akcje"));
        })
        .body(|body| {
            body.rows(ROW_H, visible.len(), |mut row| {
                let (pos, o) = visible[row.index()];
                let mut clicked_btn = false;
                row.col(|ui| {
                    ui.label(theme::mono(format!("#{}", pos + 1)).color(p.text_faint));
                });
                row.col(|ui| {
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 0.0;
                        ui.label(theme::mono(&o.order_number).color(p.text));
                        let since = Value::from(waiting_since(o));
                        let what = if o.paid_at.is_some() { "opł." } else { "utw." };
                        ui.label(theme::small(format!("{what} {}", fmt::datetime(&since))).color(p.text_faint));
                    });
                });
                row.col(|ui| {
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 0.0;
                        let name = if o.customer_name.is_empty() { "—" } else { o.customer_name.as_str() };
                        ui.add(egui::Label::new(theme::strong(name).color(p.text)).truncate());
                        let country = if o.customer_country.is_empty() { "PL" } else { o.customer_country.as_str() };
                        let sub = if o.admin_notes.trim().is_empty() {
                            format!("{country} · {}", o.customer_email)
                        } else {
                            format!("{country} · {} {}", icons::NOTE, short(&o.admin_notes, 60))
                        };
                        let r = ui.add(egui::Label::new(theme::small(sub).color(p.text_faint)).truncate());
                        if !o.admin_notes.trim().is_empty() {
                            r.on_hover_text(&o.admin_notes);
                        }
                    });
                });
                row.col(|ui| {
                    let (q, names) = units_text(o);
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 0.0;
                        ui.label(theme::strong(q).color(p.text));
                        if !names.is_empty() {
                            ui.add(egui::Label::new(theme::small(&names).color(p.text_faint)).truncate()).on_hover_text(&names);
                        }
                    });
                });
                row.col(|ui| {
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 0.0;
                        if !o.pickup_point.is_empty() {
                            ui.label(theme::mono(&o.pickup_point).color(p.text));
                            let a = if o.pickup_point_address.is_empty() { "Paczkomat" } else { o.pickup_point_address.as_str() };
                            ui.add(egui::Label::new(theme::small(a).color(p.text_faint)).truncate());
                        } else {
                            ui.label(RichText::new("Kurier").color(p.text));
                            let a = if o.customer_address.is_empty() { "—" } else { o.customer_address.as_str() };
                            ui.add(egui::Label::new(theme::small(a).color(p.text_faint)).truncate()).on_hover_text(a);
                        }
                    });
                });
                row.col(|ui| {
                    ui.label(theme::mono(fmt::money(o.amount, &o.currency)).color(p.text));
                });
                row.col(|ui| {
                    let (t, tone) = model::fulfillment_badge(stage(o));
                    ui::badge(ui, &t, tone);
                });
                row.col(|ui| {
                    let secs = now - waiting_since(o);
                    let tone = wait_tone(secs);
                    let color = if tone == Tone::Neutral { p.text_muted } else { tone.colors(p).0 };
                    ui.label(theme::strong(wait_text(secs)).color(color));
                });
                row.col(|ui| {
                    if busy_id == Some(o.id.as_str()) {
                        ui.add(egui::Spinner::new().size(14.0));
                        return;
                    }
                    ui.add_enabled_ui(!acting, |ui| {
                        ui.horizontal(|ui| {
                            ui.spacing_mut().item_spacing.x = 4.0;
                            if stage(o) == "unfulfilled" && ui::button(ui, icons::PLAY, "Zacznij").on_hover_text("Ustaw „W realizacji” (klient dostanie maila)").clicked() {
                                out = Some(RowAct::Start(o.id.clone(), o.order_number.clone()));
                                clicked_btn = true;
                            }
                            let (tip, enabled) = if o.shipment_uncertain {
                                ("Nadanie w toku / niepewne — sprawdź w szczegółach", false)
                            } else if o.has_shipment {
                                ("Otwórz etykietę PDF", true)
                            } else if o.can_ship_inpost() {
                                ("Nadaj InPost Paczkomat (płatne) i otwórz etykietę", true)
                            } else {
                                ("Zagraniczne / kurier — nadanie z wyborem kuriera w szczegółach", true)
                            };
                            let r = ui.add_enabled_ui(enabled, |ui| ui::button(ui, icons::TAG, "Etykieta")).inner.on_hover_text(tip);
                            if r.clicked() {
                                out = Some(RowAct::Label(Box::new(o.clone())));
                                clicked_btn = true;
                            }
                            if ui::icon_button(ui, icons::TRUCK, "Oznacz jako wysłane").clicked() {
                                out = Some(RowAct::Shipped(o.id.clone(), o.order_number.clone()));
                                clicked_btn = true;
                            }
                        });
                    });
                });
                if row.response().clicked() && !clicked_btn && out.is_none() {
                    out = Some(RowAct::Open(o.id.clone()));
                }
            });
        });
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wait_text_formats() {
        assert_eq!(wait_text(35 * 60), "35 min");
        assert_eq!(wait_text(5 * HOUR + 12 * 60), "5 h 12 min");
        assert_eq!(wait_text(DAY + 3 * HOUR), "1 dzień 3 h");
        assert_eq!(wait_text(2 * DAY + 5 * HOUR + 59), "2 dni 5 h");
        assert_eq!(wait_text(3 * DAY), "3 dni");
        assert_eq!(wait_text(-10), "0 min");
    }

    #[test]
    fn wait_tones() {
        assert_eq!(wait_tone(23 * HOUR), Tone::Neutral);
        assert_eq!(wait_tone(DAY), Tone::Warning);
        assert_eq!(wait_tone(3 * DAY), Tone::Warning);
        assert_eq!(wait_tone(3 * DAY + 1), Tone::Danger);
    }

    #[test]
    fn short_truncates() {
        assert_eq!(short("a\n b", 10), "a b");
        assert_eq!(short("abcdef", 3), "abc…");
    }
}
