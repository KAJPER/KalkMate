//! Strona: OrdersPage — lista zamówień (odpowiednik `/admin/orders` + lista kompletacji).
//! API: GET /api/admin/orders, POST /api/admin/orders/labels,
//! POST /api/admin/orders/{id}/basecourier, PATCH /api/admin/orders/{id}.

pub mod cells;
mod export;
pub mod model;
mod queue;

pub use queue::FulfillmentPage;

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::egui_extras;
use kalkmate_core::serde_json::{self, json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, fmt, icons, spawn, ui, Action, Api, ApiError, Ctx, Page, Remote, Task};

use model::{Counts, ListResponse, Order, View};

const PAGE_SIZE: usize = 50;
const LABELS_LIMIT: usize = 100;
const PACKING_LIMIT: usize = 200;
const ROW_H: f32 = 48.0;

/// Cele zmiany statusu realizacji (jak w WWW).
const STATUS_TARGETS: [(&str, &str); 4] =
    [("in_progress", "W realizacji"), ("packing", "Pakujemy"), ("shipped", "Wysłane"), ("fulfilled", "Zrealizowane")];

// --- zadanie zbiorcze (sekwencyjnie, z postępem) --------------------------------------------

#[derive(Default)]
struct Progress {
    label: String,
    done: usize,
    total: usize,
    ok: Vec<String>,
    errors: Vec<String>,
}

struct Job {
    task: Task<()>,
    prog: Arc<Mutex<Progress>>,
}

fn lock(p: &Mutex<Progress>) -> std::sync::MutexGuard<'_, Progress> {
    p.lock().unwrap_or_else(|e| e.into_inner())
}

/// Raport po akcji zbiorczej (zostaje na stronie do zamknięcia).
struct Report {
    title: String,
    ok: Vec<String>,
    errors: Vec<String>,
    pdf: Option<Arc<Vec<u8>>>,
}

/// Co czeka na potwierdzenie w oknie dialogowym.
enum Pending {
    Ship(Vec<(String, String)>),
    Status(&'static str, Vec<(String, String)>),
}

struct LabelsOut {
    pdf: Vec<u8>,
    ok: Vec<String>,
    skipped: Vec<String>,
}

pub struct OrdersPage {
    /// Powrót ze szczegółów: odśwież tyle wierszy, ile było załadowanych (bez skoku na górę).
    refresh_limit: usize,
    list: Remote<ListResponse>,
    /// Parametry ostatniego żądania: (widok, zapytanie, offset).
    req: (View, String, usize),
    want_offset: usize,
    orders: Vec<Order>,
    counts: Counts,
    has_more: bool,
    next_offset: usize,
    view: View,
    search: String,
    query: String,
    search_edit: Option<Instant>,
    selected: std::collections::HashSet<String>,
    status_target: usize,
    confirm: ui::Confirm,
    pending: Option<Pending>,
    job: Option<Job>,
    report: Option<Report>,
    labels: Action<LabelsOut>,
    file_action: Action<String>,
    csv: Action<Option<std::path::PathBuf>>,
    packing: Action<()>,
}

impl Default for OrdersPage {
    fn default() -> Self {
        Self {
            refresh_limit: 0,
            list: Remote::default(),
            req: (View::All, String::new(), 0),
            want_offset: 0,
            orders: Vec::new(),
            counts: Counts::default(),
            has_more: false,
            next_offset: 0,
            view: View::All,
            search: String::new(),
            query: String::new(),
            search_edit: None,
            selected: Default::default(),
            status_target: 2, // "Wysłane"
            confirm: ui::Confirm::default(),
            pending: None,
            job: None,
            report: None,
            labels: Action::default(),
            file_action: Action::default(),
            csv: Action::default(),
            packing: Action::default(),
        }
    }
}

impl OrdersPage {
    fn reload(&mut self) {
        self.want_offset = 0;
        self.list.invalidate();
    }

    /// Zmiana widoku/zapytania: nowa lista od początku, zaznaczenie wyczyszczone.
    fn reset_list(&mut self) {
        self.selected.clear();
        self.reload();
    }

    fn selected_orders(&self) -> Vec<Order> {
        self.orders.iter().filter(|o| self.selected.contains(&o.id)).cloned().collect()
    }

    fn start_job(
        &mut self,
        ctx: &egui::Context,
        api: Api,
        label: String,
        items: Vec<(String, String)>,
        f: impl Fn(&Api, &str) -> Result<(), String> + Send + 'static,
    ) {
        let prog = Arc::new(Mutex::new(Progress { label, total: items.len(), ..Default::default() }));
        let p = prog.clone();
        let c = ctx.clone();
        let task = spawn(ctx, move || {
            for (id, number) in items {
                let res = f(&api, &id);
                {
                    let mut g = lock(&p);
                    match res {
                        Ok(()) => g.ok.push(number),
                        Err(e) => g.errors.push(format!("{number}: {e}")),
                    }
                    g.done += 1;
                }
                c.request_repaint();
            }
        });
        self.report = None;
        self.job = Some(Job { task, prog });
    }

    /// Odbiór wyników wszystkich zadań w tle (raz na klatkę).
    fn poll_tasks(&mut self, cx: &mut Ctx) {
        if let Some(job) = &mut self.job
            && job.task.poll().is_some()
        {
            let g = lock(&job.prog);
            self.report = Some(Report { title: g.label.clone(), ok: g.ok.clone(), errors: g.errors.clone(), pdf: None });
            drop(g);
            self.job = None;
            self.selected.clear();
            self.reload();
        }
        if let Some(res) = self.labels.poll() {
            match res {
                Ok(out) => {
                    self.report = Some(Report {
                        title: "Etykiety".into(),
                        ok: out.ok,
                        errors: out.skipped,
                        pdf: Some(Arc::new(out.pdf)),
                    });
                }
                Err(e) => {
                    self.report = Some(Report { title: "Etykiety".into(), ok: vec![], errors: vec![e.to_string()], pdf: None });
                }
            }
        }
        if let Some(res) = self.file_action.poll() {
            match res {
                Ok(msg) if !msg.is_empty() => cx.toasts.success(msg),
                Ok(_) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.csv.poll() {
            match res {
                Ok(Some(path)) => cx.toasts.success(format!("Zapisano {}", path.display())),
                Ok(None) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(Err(e)) = self.packing.poll() {
            cx.toasts.error(e.to_string());
        }
    }

    fn open_ship_confirm(&mut self) {
        let sel = self.selected_orders();
        let eligible: Vec<&Order> = sel.iter().filter(|o| o.can_ship_inpost()).collect();
        if eligible.is_empty() {
            self.report = Some(Report {
                title: "Nadanie InPost".into(),
                ok: vec![],
                errors: vec!["Żadne z zaznaczonych nie nadaje się do nadania hurtem (musi być opłacone, z Polski, z paczkomatem i jeszcze nienadane).".into()],
                pdf: None,
            });
            return;
        }
        let skipped = sel.len() - eligible.len();
        let mut text = format!(
            "Nadać {} paczek InPost Paczkomat przez Base Courier?\n\nTo PŁATNE nadanie (jak przycisk w zamówieniu), bez zamawiania kuriera — paczki nadajesz sam w paczkomacie.",
            eligible.len()
        );
        if skipped > 0 {
            text.push_str(&format!("\n\nPominięte: {skipped} (zagraniczne — nadaj ręcznie z wyborem kuriera, nieopłacone albo już nadane)."));
        }
        self.pending = Some(Pending::Ship(eligible.iter().map(|o| (o.id.clone(), o.order_number.clone())).collect()));
        self.confirm.open("Nadać paczki InPost?", &text, "Nadaj (płatne)", false, "ship");
    }

    fn open_status_confirm(&mut self) {
        let sel = self.selected_orders();
        let (key, label) = STATUS_TARGETS[self.status_target];
        let text = format!(
            "Zmienić status realizacji {} zamówień na „{label}”?\n\nKażdy klient dostanie maila o zmianie statusu (tak jak przy zmianie ręcznej).",
            sel.len()
        );
        self.pending = Some(Pending::Status(key, sel.iter().map(|o| (o.id.clone(), o.order_number.clone())).collect()));
        self.confirm.open("Zmienić status realizacji?", &text, "Zmień status", false, "status");
    }

    fn start_labels(&mut self, ctx: &egui::Context, api: Api) {
        let sel = self.selected_orders();
        let over = sel.len().saturating_sub(LABELS_LIMIT);
        let used: Vec<Order> = sel.into_iter().take(LABELS_LIMIT).collect();
        let ids: Vec<String> = used.iter().map(|o| o.id.clone()).collect();
        self.report = None;
        self.labels.start(ctx, move || {
            let d = api.post_bytes("/api/admin/orders/labels", &json!({ "ids": ids }))?;
            let mut skipped: Vec<String> = d
                .header("x-skipped")
                .map(kalkmate_core::api::percent_decode)
                .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
                .unwrap_or_default();
            let ok = used
                .iter()
                .filter(|o| !skipped.iter().any(|s| s.starts_with(&o.order_number)))
                .map(|o| o.order_number.clone())
                .collect();
            if over > 0 {
                skipped.push(format!("{over} zamówień ponad limit {LABELS_LIMIT} na jeden PDF — wygeneruj osobno"));
            }
            Ok(LabelsOut { pdf: d.bytes, ok, skipped })
        });
    }

    fn start_packing(&mut self, ctx: &egui::Context) {
        let mut sel = self.selected_orders();
        sel.truncate(PACKING_LIMIT);
        self.packing.start(ctx, move || {
            let html = export::packing_html(&sel);
            desktop::open_bytes("lista-kompletacji", "html", html.as_bytes()).map_err(ApiError::Decode)
        });
    }

    fn start_csv(&mut self, ctx: &egui::Context) {
        let sel = self.selected_orders();
        self.csv.start(ctx, move || {
            let csv = export::csv(&sel);
            let name = format!("zamowienia-{}.csv", chrono::Local::now().format("%Y-%m-%d"));
            desktop::save_dialog(&name, "Plik CSV", &["csv"], csv.as_bytes()).map_err(ApiError::Decode)
        });
    }
}

impl Page for OrdersPage {
    fn on_enter(&mut self, route: &kalkmate_core::Route) {
        if *route == kalkmate_core::Route::OrdersToShip {
            self.view = View::ToShip;
            self.reset_list();
        } else if !self.orders.is_empty() {
            // Powrót (np. ze szczegółów zamówienia): zostaw listę i przewinięcie,
            // tylko odśwież te same wiersze w tle.
            self.refresh_limit = self.orders.len();
            self.reload();
        } else {
            self.reset_list();
        }
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // 1) Dane: najpierw przyjmij wynik, potem ewentualnie zleć kolejne żądanie.
        if self.list.just_loaded()
            && let Some(resp) = self.list.take()
            && self.req.0 == self.view
            && self.req.1 == self.query
            && self.req.2 == self.want_offset
        {
            if self.req.2 == 0 {
                self.orders = resp.orders;
            } else {
                for o in resp.orders {
                    if !self.orders.iter().any(|x| x.id == o.id) {
                        self.orders.push(o);
                    }
                }
            }
            self.counts = resp.counts;
            self.has_more = resp.has_more;
            self.next_offset = resp.next_offset.max(0) as usize;
            let ids: std::collections::HashSet<&str> = self.orders.iter().map(|o| o.id.as_str()).collect();
            self.selected.retain(|id| ids.contains(id.as_str()));
        }
        if self.list.needs_load() {
            let api = cx.api.clone();
            self.req = (self.view, self.query.clone(), self.want_offset);
            let limit = if self.want_offset == 0 { PAGE_SIZE.max(self.refresh_limit).min(200) } else { PAGE_SIZE };
            self.refresh_limit = 0;
            let mut path = format!("/api/admin/orders?limit={limit}&offset={}&view={}", self.want_offset, self.view.key());
            if !self.query.is_empty() {
                path.push_str(&format!("&q={}", enc(&self.query)));
            }
            self.list.request(ui.ctx(), move || api.get(&path));
        }

        // 2) Debounce wyszukiwarki (300 ms).
        if let Some(t) = self.search_edit {
            let el = t.elapsed();
            if el >= Duration::from_millis(300) {
                self.search_edit = None;
                let q = self.search.trim().to_string();
                if q != self.query {
                    self.query = q;
                    self.reset_list();
                }
            } else {
                ui.ctx().request_repaint_after(Duration::from_millis(300) - el);
            }
        }

        // 3) Wyniki zadań i potwierdzenie.
        self.poll_tasks(cx);
        if let Some(yes) = self.confirm.show(ui.ctx()) {
            let pending = self.pending.take();
            if yes {
                match pending {
                    Some(Pending::Ship(items)) => {
                        let api = cx.api.clone();
                        self.start_job(ui.ctx(), api, "Nadanie InPost".into(), items, |api, id| {
                            let v: Value = api.post(&format!("/api/admin/orders/{}/basecourier", enc(id)), &json!({})).map_err(|e| e.to_string())?;
                            if v.get("ok").and_then(Value::as_bool) == Some(true) {
                                Ok(())
                            } else {
                                Err(v.get("error").and_then(Value::as_str).unwrap_or("nieznany błąd").to_string())
                            }
                        });
                    }
                    Some(Pending::Status(key, items)) => {
                        let api = cx.api.clone();
                        let label = STATUS_TARGETS.iter().find(|(k, _)| *k == key).map(|(_, l)| *l).unwrap_or(key);
                        self.start_job(ui.ctx(), api, format!("Status: {label}"), items, move |api, id| {
                            api.patch::<Value, _>(&format!("/api/admin/orders/{}", enc(id)), &json!({ "fulfillment_status": key }))
                                .map(|_| ())
                                .map_err(|e| e.to_string())
                        });
                    }
                    None => {}
                }
            }
        }

        let loading = self.list.is_loading();
        let list_error = self.list.error().map(str::to_string);
        let busy = self.job.is_some();

        ui::page(ui, |ui| {
            ui::page_header(ui, "Zamówienia", "Realizacja, wysyłka i etykiety zamówień ze sklepu", |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.reload();
                }
                if ui::search(ui, &mut self.search, "Szukaj: KM-…, nazwisko, e-mail, telefon…", 300.0) {
                    self.search_edit = Some(Instant::now());
                }
            });

            // Zakładki widoków z licznikami
            let labels: Vec<String> = View::ALL
                .iter()
                .map(|v| match self.counts.get(*v) {
                    Some(n) => format!("{}  {}", v.label(), fmt::int(n)),
                    None => v.label().to_string(),
                })
                .collect();
            let options: Vec<(View, &str)> = View::ALL.iter().zip(labels.iter()).map(|(v, l)| (*v, l.as_str())).collect();
            ui.horizontal(|ui| {
                if ui::tabs(ui, &mut self.view, &options) {
                    self.reset_list();
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            if let Some(err) = list_error
                && ui::error_retry(ui, &err)
            {
                self.reload();
            }

            self.bulk_bar(ui, cx, busy);

            ui::card(ui, |ui| {
                if self.orders.is_empty() {
                    if loading {
                        ui::spinner_row(ui, "Ładowanie zamówień…");
                    } else {
                        ui::empty(ui, icons::PACKAGE, "Brak zamówień", "Zmień widok lub kryteria wyszukiwania.");
                    }
                    return;
                }
                self.table(ui, cx);
                ui.add_space(8.0);
                ui.horizontal(|ui| {
                    ui::faint(ui, format!("Wyświetlono {}", fmt::int(self.orders.len() as i64)));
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

impl OrdersPage {
    fn table(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        let mut toggle: Option<String> = None;
        let mut open: Option<String> = None;
        let mut toggle_all = false;
        let all_selected = !self.orders.is_empty() && self.orders.iter().all(|o| self.selected.contains(&o.id));
        let orders = &self.orders;
        let selected = &self.selected;
        ui::table(ui, "orders")
            .sense(egui::Sense::click())
            .column(egui_extras::Column::exact(28.0))
            .column(egui_extras::Column::exact(150.0))
            .column(egui_extras::Column::exact(125.0))
            .column(egui_extras::Column::remainder().at_least(170.0).clip(true))
            .column(egui_extras::Column::exact(80.0))
            .column(egui_extras::Column::exact(110.0))
            .column(egui_extras::Column::exact(95.0))
            .column(egui_extras::Column::exact(100.0))
            .column(egui_extras::Column::exact(125.0))
            .header(ui::HEADER_HEIGHT, |mut h| {
                h.col(|ui| {
                    let mut v = all_selected;
                    if ui.checkbox(&mut v, "").on_hover_text("Zaznacz wszystkie widoczne").changed() {
                        toggle_all = true;
                    }
                });
                h.col(|ui| ui::th(ui, "Numer"));
                h.col(|ui| ui::th(ui, "Data"));
                h.col(|ui| ui::th(ui, "Klient"));
                h.col(|ui| ui::th(ui, "Paczkomat"));
                h.col(|ui| ui::th(ui, "Personalizacja"));
                h.col(|ui| ui::th(ui, "Kwota"));
                h.col(|ui| ui::th(ui, "Płatność"));
                h.col(|ui| ui::th(ui, "Realizacja"));
            })
            .body(|body| {
                body.rows(ROW_H, orders.len(), |mut row| {
                    let o = &orders[row.index()];
                    let is_sel = selected.contains(&o.id);
                    row.set_selected(is_sel);
                    row.col(|ui| {
                        let mut v = is_sel;
                        if ui.checkbox(&mut v, "").changed() {
                            toggle = Some(o.id.clone());
                        }
                    });
                    row.col(|ui| {
                        ui.label(theme::mono(&o.order_number).color(p.text));
                    });
                    row.col(|ui| {
                        ui.label(RichText::new(fmt::datetime(&Value::from(o.created))).color(p.text_muted));
                    });
                    row.col(|ui| {
                        ui.vertical(|ui| {
                            ui.spacing_mut().item_spacing.y = 0.0;
                            let name = if o.customer_name.is_empty() { "—" } else { o.customer_name.as_str() };
                            ui.add(egui::Label::new(theme::strong(name).color(p.text)).truncate());
                            let mail = if o.customer_email.is_empty() { "—" } else { o.customer_email.as_str() };
                            ui.add(egui::Label::new(theme::small(mail).color(p.text_faint)).truncate());
                        });
                    });
                    row.col(|ui| {
                        let t = if o.pickup_point.is_empty() { "—" } else { o.pickup_point.as_str() };
                        ui.label(theme::mono(t).color(p.text_muted));
                    });
                    row.col(|ui| match &o.personalized_code {
                        Some(code) => {
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 0.0;
                                ui.label(theme::mono(format!("Kod: {code}")).color(p.text));
                                if let Some(n) = &o.personalized_name {
                                    ui.add(egui::Label::new(theme::small(n).color(p.text_faint)).truncate());
                                }
                            });
                        }
                        None => {
                            ui.label(RichText::new("—").color(p.text_faint));
                        }
                    });
                    row.col(|ui| {
                        ui.label(theme::mono(fmt::money(o.amount, &o.currency)).color(p.text));
                    });
                    row.col(|ui| {
                        let (t, tone) = model::payment_badge(&o.status);
                        ui::badge(ui, &t, tone);
                    });
                    row.col(|ui| {
                        let (t, tone) = model::fulfillment_badge(&o.fulfillment_status);
                        ui::badge(ui, &t, tone);
                    });
                    if row.response().clicked() && toggle.is_none() {
                        open = Some(o.id.clone());
                    }
                });
            });
        if toggle_all {
            if all_selected {
                self.selected.clear();
            } else {
                self.selected = self.orders.iter().map(|o| o.id.clone()).collect();
            }
        }
        if let Some(id) = toggle
            && !self.selected.remove(&id)
        {
            self.selected.insert(id);
        }
        if let Some(id) = open {
            cx.navigate(kalkmate_core::Route::OrderDetail(id));
        }
    }

    /// Pasek akcji zbiorczych, postęp i raport.
    fn bulk_bar(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, busy: bool) {
        let n = self.selected.len();
        let working = busy || self.labels.is_running();
        if n == 0 && !working && self.report.is_none() {
            return;
        }
        let p = pal(ui);
        ui::card(ui, |ui| {
            if let Some(job) = &self.job {
                let g = lock(&job.prog);
                ui.label(theme::strong(format!("{}… {}/{}", g.label, g.done, g.total)).color(p.text));
                let frac = if g.total > 0 { g.done as f32 / g.total as f32 } else { 0.0 };
                ui.add(egui::ProgressBar::new(frac).animate(false).desired_width(ui.available_width()));
            } else if self.labels.is_running() {
                ui::spinner_row(ui, "Pobieranie etykiet…");
            } else if n > 0 {
                ui.horizontal_wrapped(|ui| {
                    ui.label(theme::strong(format!("Zaznaczono: {n}")).color(p.text));
                    ui.add_space(8.0);
                    if ui::button_primary(ui, icons::PACKAGE, "Nadaj InPost").clicked() {
                        self.open_ship_confirm();
                    }
                    if ui::button(ui, icons::TAG, "Etykiety").on_hover_text("Etykiety wszystkich zaznaczonych w jednym PDF").clicked() {
                        let api = cx.api.clone();
                        self.start_labels(ui.ctx(), api);
                    }
                    if ui::button(ui, icons::CLIPBOARD_TEXT, "Kompletacja").on_hover_text("Lista kompletacji (do spakowania)").clicked() {
                        self.start_packing(ui.ctx());
                    }
                    if ui::button(ui, icons::DOWNLOAD_SIMPLE, "CSV").on_hover_text("Eksport zaznaczonych do CSV").clicked() {
                        self.start_csv(ui.ctx());
                    }
                    ui.add_space(8.0);
                    egui::ComboBox::from_id_salt("orders_status_target")
                        .selected_text(STATUS_TARGETS[self.status_target].1)
                        .show_ui(ui, |ui| {
                            for (i, (_, l)) in STATUS_TARGETS.iter().enumerate() {
                                ui.selectable_value(&mut self.status_target, i, *l);
                            }
                        });
                    if ui::button(ui, icons::CHECK, "Ustaw status").clicked() {
                        self.open_status_confirm();
                    }
                    if ui::button_ghost(ui, icons::X, "Odznacz").clicked() {
                        self.selected.clear();
                    }
                });
            }

            if self.report.is_some() && !working {
                if n > 0 {
                    ui.add_space(6.0);
                    ui::divider(ui);
                    ui.add_space(6.0);
                }
                self.report_ui(ui, cx);
            }
        });
    }

    fn report_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        let mut close = false;
        let mut print: Option<Arc<Vec<u8>>> = None;
        let mut open_pdf: Option<Arc<Vec<u8>>> = None;
        if let Some(r) = &self.report {
            ui.horizontal(|ui| {
                let summary = if r.errors.is_empty() { format!("{}: {} OK", r.title, r.ok.len()) } else { format!("{}: {} OK, {} problemów", r.title, r.ok.len(), r.errors.len()) };
                ui.label(theme::strong(summary).color(p.text));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui::icon_button(ui, icons::X, "Zamknij raport").clicked() {
                        close = true;
                    }
                });
            });
            if let Some(pdf) = &r.pdf {
                ui.horizontal(|ui| {
                    let printing = self.file_action.is_running();
                    if ui.add_enabled_ui(!printing, |ui| ui::button_primary(ui, icons::PRINTER, "Drukuj")).inner.clicked() {
                        print = Some(pdf.clone());
                    }
                    if ui::button(ui, icons::FILE_PDF, "Otwórz PDF").clicked() {
                        open_pdf = Some(pdf.clone());
                    }
                    ui::faint(ui, format!("Drukarka: {}", cx.settings.label_printer));
                });
            }
            if !r.ok.is_empty() {
                ui.label(RichText::new(format!("{}  {}", icons::CHECK, r.ok.join(", "))).color(p.success));
            }
            for e in &r.errors {
                ui.label(RichText::new(format!("{}  {e}", icons::WARNING)).color(p.danger));
            }
        }
        if let Some(pdf) = print {
            let printer = cx.settings.label_printer.clone();
            self.file_action.start(ui.ctx(), move || {
                desktop::print_pdf(&pdf, &printer).map(|_| format!("Wysłano na drukarkę {printer}")).map_err(ApiError::Decode)
            });
        }
        if let Some(pdf) = open_pdf {
            self.file_action.start(ui.ctx(), move || {
                desktop::open_bytes("etykiety", "pdf", &pdf).map(|_| String::new()).map_err(ApiError::Decode)
            });
        }
        if close {
            self.report = None;
        }
    }
}
