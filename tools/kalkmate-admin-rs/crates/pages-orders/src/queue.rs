//! Strona: FulfillmentPage — kolejka realizacji zamówień od NAJSTARSZEGO opłaconego.
//! API: GET /api/admin/orders?view=to_ship&sort=oldest, PATCH /api/admin/orders/{id},
//! POST /api/admin/orders/{id}/basecourier (+ GET …/basecourier/label).
//! Cichy znacznik „Zrobione — zostało wysłać”: PATCH `{ ready_to_ship }` (patrz `cells.rs`).

use std::time::Duration;

use kalkmate_core::egui;
use kalkmate_core::egui_extras;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, fmt, icons, ui, Action, ApiError, Ctx, Page, Remote, Route, Tone};

use crate::cells::{self, waiting_since, wait_text, wait_tone, Filter, ReadyToggles};
use crate::model::{ListResponse, Order};

/// Kolejka jest mała — jedna strona = maksimum API.
const PAGE_SIZE: usize = 200;
const ROW_H: f32 = 52.0;
/// Auto-odświeżanie, gdy strona jest widoczna.
const REFRESH_SECS: f32 = 60.0;

fn is_pdf(b: &[u8]) -> bool {
    b.starts_with(b"%PDF")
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
    Ready(String, bool),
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
    /// Zapisy znacznika „Zrobione — zostało wysłać” (niezależne od `act`).
    ready: ReadyToggles,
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
            ready: ReadyToggles::default(),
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
            RowAct::Ready(id, ready) => {
                if let Some(o) = self.orders.iter_mut().find(|o| o.id == id) {
                    self.ready.start(ctx, cx.api, o, ready);
                }
            }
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
            self.ready.overlay(&mut self.orders);
        }
        for done in self.ready.poll() {
            done.apply(&mut self.orders);
            if let Some(e) = done.error {
                cx.toasts.error(e);
            }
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
            let count = |f: Filter| f.count(&self.orders) as i64;
            let (n_new, n_prog, n_pack, n_ready) =
                (count(Filter::Unfulfilled), count(Filter::InProgress), count(Filter::Packing), count(Filter::Ready));
            let total = self.total.unwrap_or(self.orders.len() as i64);
            let oldest = self.orders.iter().map(|o| now - waiting_since(o)).max();
            let partial = if self.has_more { "z załadowanych" } else { "" };
            ui::columns(ui, 6, |c| {
                ui::stat(&mut c[0], "W kolejce", &fmt::int(total), "opłacone, niewysłane", Tone::Neutral);
                ui::stat(&mut c[1], "Nieruszone", &fmt::int(n_new), partial, if n_new > 0 { Tone::Warning } else { Tone::Neutral });
                ui::stat(&mut c[2], "W realizacji", &fmt::int(n_prog), partial, Tone::Info);
                ui::stat(&mut c[3], "Pakujemy", &fmt::int(n_pack), "etykieta gotowa, czeka na kuriera", Tone::Neutral);
                let ready_tone = if n_ready > 0 { Tone::Success } else { Tone::Neutral };
                ui::stat(&mut c[4], "Gotowe do wysyłki", &fmt::int(n_ready), "zrobione, zostało wysłać", ready_tone);
                match oldest {
                    Some(s) => ui::stat(&mut c[5], "Najstarsze czeka", &wait_text(s), "od opłacenia", wait_tone(s)),
                    None => ui::stat(&mut c[5], "Najstarsze czeka", "—", "", Tone::Neutral),
                };
            });
            ui.add_space(4.0);

            cells::filter_tabs(ui, &mut self.filter, &self.orders);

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
                let act = table(ui, &visible, now, self.act_id.as_deref(), acting, &self.ready);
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
fn table(ui: &mut egui::Ui, visible: &[(usize, &Order)], now: i64, busy_id: Option<&str>, acting: bool, ready: &ReadyToggles) -> Option<RowAct> {
    let mut out: Option<RowAct> = None;
    ui::table(ui, "fulfillment_queue")
        .sense(egui::Sense::click())
        .column(egui_extras::Column::exact(40.0))
        .column(egui_extras::Column::exact(130.0))
        .column(egui_extras::Column::remainder().at_least(140.0).clip(true))
        .column(egui_extras::Column::exact(100.0).clip(true))
        .column(egui_extras::Column::exact(140.0).clip(true))
        .column(egui_extras::Column::exact(90.0))
        .column(egui_extras::Column::exact(130.0))
        .column(egui_extras::Column::exact(85.0))
        .column(egui_extras::Column::exact(70.0))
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
            h.col(|ui| {
                ui::th(ui, "Zrobione");
            })
            .1
            .on_hover_text(cells::READY_LABEL);
            h.col(|ui| ui::th(ui, "Akcje"));
        })
        .body(|body| {
            body.rows(ROW_H, visible.len(), |mut row| {
                let (pos, o) = visible[row.index()];
                let mut clicked_btn = false;
                row.col(|ui| cells::pos_cell(ui, pos));
                row.col(|ui| cells::number_cell(ui, o));
                row.col(|ui| cells::client_cell(ui, o));
                row.col(|ui| cells::units_cell(ui, o));
                row.col(|ui| cells::delivery_cell(ui, o));
                row.col(|ui| {
                    ui.label(theme::mono(fmt::money(o.amount, &o.currency)).color(pal(ui).text));
                });
                row.col(|ui| cells::status_cell(ui, o));
                row.col(|ui| cells::wait_cell(ui, o, now));
                row.col(|ui| {
                    if let Some(v) = cells::ready_checkbox(ui, o, ready.is_saving(&o.id), false) {
                        out = Some(RowAct::Ready(o.id.clone(), v));
                        clicked_btn = true;
                    }
                });
                row.col(|ui| {
                    if busy_id == Some(o.id.as_str()) {
                        ui.add(egui::Spinner::new().size(14.0));
                        return;
                    }
                    ui.add_enabled_ui(!acting, |ui| {
                        ui.horizontal(|ui| {
                            ui.spacing_mut().item_spacing.x = 4.0;
                            if cells::stage(o) == "unfulfilled" && ui::button(ui, icons::PLAY, "Zacznij").on_hover_text("Ustaw „W realizacji” (klient dostanie maila)").clicked() {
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
