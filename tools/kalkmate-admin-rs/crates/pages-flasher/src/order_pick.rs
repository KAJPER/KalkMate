//! „Z zamówienia” — wybór kodu AI klienta z zamówienia zamiast ręcznego wpisywania.
//!
//! Lista wygląda i działa jak zakładka Realizacja (pages-orders, `queue.rs`): te same dane
//! (`GET /api/admin/orders?view=to_ship&sort=oldest` — opłacone, niewysłane, od najstarszego),
//! te same zakładki filtrów i kolumny (wspólne komórki z `kalkmate_pages_orders::cells`), a zamiast
//! „Akcji” — przyciski „użyj kodu” dla każdej sztuki. `?q=KM-…` szuka wśród wszystkich zamówień.
//! Lista otwiera się w szerokim oknie (przycisk „Wybierz z zamówień…”); wybrane zamówienie
//! zostaje w karcie z przyciskami sztuk (kolejne sztuki bez ponownego otwierania listy).
//!
//! Każde zamówienie ma `quantity` sztuk i `personalizations: [{code, name}]`
//! (stara para `personalized_code` / `personalized_name` = 1 sztuka).
//!
//! Znacznik „Zrobione — zostało wysłać” (`ready_to_ship_at`) można przełączać w wierszu
//! i przy wybranym zamówieniu — cichy (bez maila, bez zmiany statusu), patrz `cells.rs`.
//!
//! Po udanym programowaniu z kodem z zamówienia dopisujemy do notatek admina zamówienia
//! (`PATCH /api/admin/orders/<id>` z `notes`) linię „Zaprogramowano sztukę i/n: MAC …” —
//! BEZ kodu AI. Notatki są najpierw pobierane i DOPISYWANE (nie nadpisujemy).
//!
//! Kod jest wrażliwy: nigdy nie trafia do logów (`Debug` go maskuje — także w `model::Order`),
//! w interfejsie jest domyślnie zasłonięty (podgląd po najechaniu).

use std::fmt;
use std::time::{SystemTime, UNIX_EPOCH};

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::egui_extras;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt as kfmt, icons, ui, Action, Api, Remote, Tone};
use kalkmate_pages_orders::cells::{self, Filter, ReadyToggles};
use kalkmate_pages_orders::model::{ListResponse, Order};

/// Jak w Realizacji — jedna strona = maksimum API (kolejka jest mała).
const LIMIT: u32 = 200;
/// Przyciski sztuk w jednym wierszu tabeli.
const UNITS_PER_LINE: usize = 3;
const ROW_H: f32 = 52.0;
const UNIT_LINE_H: f32 = 26.0;

// --- model -------------------------------------------------------------------------------

#[derive(Clone, Default, PartialEq)]
pub struct PickUnit {
    pub code: String,
    pub name: String,
}

impl PickUnit {
    /// Kod nadaje się do wgrania (dokładnie 4 cyfry).
    pub fn code_ok(&self) -> bool {
        is_valid_code(&self.code)
    }
}

// Ręczne `Debug`: kod AI nie może wyciec przez `{:?}` do logów.
impl fmt::Debug for PickUnit {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PickUnit").field("code", &"••••").field("name", &self.name).finish()
    }
}

/// Sztuki zamówienia: zawsze `max(quantity, liczba personalizacji)` pozycji (brakujące = puste);
/// bez `personalizations` — stara para `personalized_code` / `personalized_name`.
pub fn units_of(o: &Order) -> Vec<PickUnit> {
    let mut list: Vec<PickUnit> =
        o.personalizations.iter().map(|u| PickUnit { code: u.code.trim().to_string(), name: u.name.trim().to_string() }).collect();
    if list.is_empty() {
        let code = o.personalized_code.as_deref().unwrap_or_default().trim().to_string();
        let name = o.personalized_name.as_deref().unwrap_or_default().trim().to_string();
        if !code.is_empty() || !name.is_empty() {
            list.push(PickUnit { code, name });
        }
    }
    let quantity = o.quantity.max(1) as usize;
    let n = quantity.max(list.len());
    list.resize(n, PickUnit::default());
    list
}

/// Opis wybranego zamówienia: „KM-… · Jan Kowalski · 3 szt.”
pub fn order_label(o: &Order) -> String {
    let who = if o.customer_name.is_empty() { "—" } else { o.customer_name.as_str() };
    format!("{} · {} · {} szt.", o.order_number, who, units_of(o).len())
}

/// Wpis nadaje się do listy (ma id i numer).
fn usable(o: &Order) -> bool {
    !o.id.is_empty() && !o.order_number.is_empty()
}

pub fn is_valid_code(c: &str) -> bool {
    c.len() == 4 && c.chars().all(|ch| ch.is_ascii_digit())
}

/// Kraj dostawy → kod języka kalkulatora (lista języków silnika: pl en de cs sk lt be es pt fr it ko).
/// `None` = brak pewnego odpowiednika (język zostaje bez zmian).
pub fn lang_for_country(country: &str) -> Option<&'static str> {
    Some(match country.trim().to_ascii_uppercase().as_str() {
        "PL" => "pl",
        "DE" | "AT" => "de",
        "CZ" => "cs",
        "SK" => "sk",
        "LT" => "lt",
        "BY" => "be",
        "ES" => "es",
        "PT" => "pt",
        "FR" => "fr",
        "IT" => "it",
        "GB" | "UK" | "IE" | "US" => "en",
        _ => return None,
    })
}

// --- notatka -----------------------------------------------------------------------------

/// Skąd pochodzi kod w polu „Kod AI” (bez samego kodu w logach).
#[derive(Clone, PartialEq)]
pub struct Source {
    pub order_id: String,
    pub number: String,
    /// Indeks sztuki liczony od 0.
    pub unit: usize,
    pub total: usize,
    pub name: String,
    /// Kod, który został wstawiony — gdy operator go zmieni ręcznie, źródło przestaje obowiązywać.
    code: String,
}

impl fmt::Debug for Source {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Source").field("number", &self.number).field("unit", &self.unit).finish_non_exhaustive()
    }
}

impl Source {
    pub fn matches_code(&self, code: &str) -> bool {
        self.code == code
    }

    /// „KM-…, sztuka 2/3, Jan”
    pub fn label(&self) -> String {
        let mut s = format!("{}, sztuka {}/{}", self.number, self.unit + 1, self.total);
        if !self.name.is_empty() {
            s.push_str(", ");
            s.push_str(&self.name);
        }
        s
    }
}

/// „Zaprogramowano sztukę i/n: MAC <mac>, fw <ver>, <data>” — bez kodu AI.
pub fn format_note(unit: usize, total: usize, mac: &str, fw: &str, date: &str) -> String {
    format!("Zaprogramowano sztukę {}/{}: MAC {}, fw {}, {}", unit + 1, total, mac, fw, date)
}

/// Dopisuje linię do istniejących notatek (nigdy nie nadpisuje). `None` = taka sama sztuka
/// z tym samym MAC jest już odnotowana (ponowienie nie dubluje wpisu).
pub fn append_note(existing: &str, line: &str, marker: &str) -> Option<String> {
    if !marker.is_empty() && existing.contains(marker) {
        return None;
    }
    let base = existing.trim_end();
    Some(if base.is_empty() { line.to_string() } else { format!("{base}\n{line}") })
}

/// Fragment, po którym rozpoznajemy już zapisaną notatkę („sztukę 2/3: MAC AA:…”).
fn note_marker(unit: usize, total: usize, mac: &str) -> String {
    format!("sztukę {}/{}: MAC {}", unit + 1, total, mac)
}

pub fn today() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    kfmt::date(&json!(secs))
}

/// Zadanie w tle: pobierz aktualne notatki, dopisz linię, zapisz PATCH-em.
fn save_note_blocking(api: &Api, order_id: &str, unit: usize, total: usize, line: &str, mac: &str) -> Result<bool, kalkmate_core::ApiError> {
    let path = format!("/api/admin/orders/{}", enc(order_id));
    let v: Value = api.get(&path)?;
    let existing = v.get("order").and_then(|o| o.get("admin_notes")).and_then(Value::as_str).unwrap_or_default();
    match append_note(existing, line, &note_marker(unit, total, mac)) {
        Some(notes) => {
            let _: Value = api.patch(&path, &json!({ "notes": notes }))?;
            Ok(true)
        }
        None => Ok(false),
    }
}

// --- stan i interfejs --------------------------------------------------------------------

/// Wynik kliknięcia „Użyj”.
pub struct Picked {
    pub code: String,
    pub country: String,
    pub source: Source,
}

pub enum NoteState {
    Saving,
    Saved(bool),
    Failed(String),
}

pub struct NoteJob {
    pub label: String,
    pub state: NoteState,
    order_id: String,
    unit: usize,
    total: usize,
    line: String,
    mac: String,
}

/// Klik w wierszu listy / przy wybranym zamówieniu.
enum PickAct {
    /// Wybierz zamówienie (bez sztuki) i zamknij listę.
    Select(String),
    /// Użyj kodu sztuki (id zamówienia, indeks sztuki).
    Use(String, usize),
    /// Przełącz znacznik „Zrobione — zostało wysłać”.
    Ready(String, bool),
}

pub struct OrderPicker {
    list: Remote<ListResponse>,
    /// Załadowane zamówienia (kolejka albo wyniki wyszukiwania).
    orders: Vec<Order>,
    /// Liczba w kolejce z API (`counts.to_ship`), gdy lista = kolejka.
    total: Option<i64>,
    has_more: bool,
    /// Zapytanie, dla którego załadowano `orders` (puste = kolejka realizacji).
    loaded_q: String,
    query: String,
    filter: Filter,
    /// Okno z listą zamówień.
    open: bool,
    selected: Option<Order>,
    ready: ReadyToggles,
    /// Ostatni błąd zapisu znacznika (strona programatora nie ma tu toastów).
    ready_error: Option<String>,
    /// Dopisz notatkę do zamówienia po udanym programowaniu (domyślnie włączone).
    pub add_note: bool,
    note_action: Action<bool>,
    pub note: Option<NoteJob>,
}

impl Default for OrderPicker {
    fn default() -> Self {
        Self {
            list: Remote::default(),
            orders: Vec::new(),
            total: None,
            has_more: false,
            loaded_q: String::new(),
            query: String::new(),
            filter: Filter::All,
            open: false,
            selected: None,
            ready: ReadyToggles::default(),
            ready_error: None,
            add_note: true,
            note_action: Action::default(),
            note: None,
        }
    }
}

impl OrderPicker {
    fn reload(&mut self, ctx: &egui::Context, api: &Api) {
        let q = self.query.trim().to_string();
        let api = api.clone();
        let path = if q.is_empty() {
            format!("/api/admin/orders?view=to_ship&sort=oldest&limit={LIMIT}")
        } else {
            format!("/api/admin/orders?view=all&limit={LIMIT}&q={}", enc(&q))
        };
        self.loaded_q = q;
        self.list.request(ctx, move || api.get(&path));
    }

    /// Rozpoczyna zapis notatki (wołane z `ui()`, bo potrzebuje `Api`).
    pub fn start_note(&mut self, ctx: &egui::Context, api: &Api, source: &Source, mac: &str, fw: &str) {
        let line = format_note(source.unit, source.total, mac, fw, &today());
        self.note = Some(NoteJob {
            label: source.label(),
            state: NoteState::Saving,
            order_id: source.order_id.clone(),
            unit: source.unit,
            total: source.total,
            line,
            mac: mac.to_string(),
        });
        self.run_note(ctx, api);
    }

    fn run_note(&mut self, ctx: &egui::Context, api: &Api) {
        let Some(job) = &mut self.note else { return };
        job.state = NoteState::Saving;
        let (api, id, unit, total, line, mac) = (api.clone(), job.order_id.clone(), job.unit, job.total, job.line.clone(), job.mac.clone());
        self.note_action.start(ctx, move || save_note_blocking(&api, &id, unit, total, &line, &mac));
    }

    /// Odbiera wynik zapisu notatki; zwraca komunikat do powiadomienia.
    pub fn poll_note(&mut self) -> Option<(Tone, String)> {
        let res = self.note_action.poll()?;
        let job = self.note.as_mut()?;
        Some(match res {
            Ok(added) => {
                job.state = NoteState::Saved(added);
                (Tone::Success, format!("Notatka w zamówieniu {}", job.label))
            }
            Err(e) => {
                job.state = NoteState::Failed(e.to_string());
                (Tone::Danger, format!("Nie zapisano notatki w zamówieniu: {e}"))
            }
        })
    }

    /// Status zapisu notatki (do karty wyniku) + przycisk ponowienia.
    pub fn note_status(&mut self, ui: &mut egui::Ui, ctx_api: Option<&Api>) {
        let Some(job) = &self.note else { return };
        match &job.state {
            NoteState::Saving => ui::spinner_row(ui, "Dopisuję notatkę do zamówienia…"),
            NoteState::Saved(added) => {
                let t = if *added { "Notatka dopisana do zamówienia" } else { "Notatka już była w zamówieniu" };
                ui::callout(ui, Tone::Success, &format!("{t} ({}).", job.label));
            }
            NoteState::Failed(e) => {
                ui::callout(ui, Tone::Warning, &format!("Nie zapisano notatki w zamówieniu: {e}"));
                if let Some(api) = ctx_api
                    && ui::button(ui, icons::ARROW_CLOCKWISE, "Ponów zapis notatki").clicked()
                {
                    let ctx = ui.ctx().clone();
                    self.run_note(&ctx, api);
                }
            }
        }
    }

    /// Odbiera dane listy i wyniki zapisów znacznika.
    fn poll(&mut self) {
        if self.list.just_loaded()
            && let Some(resp) = self.list.take()
        {
            self.orders = resp.orders.into_iter().filter(usable).collect();
            self.total = if self.loaded_q.is_empty() { resp.counts.to_ship } else { None };
            self.has_more = resp.has_more;
            self.ready.overlay(&mut self.orders);
            // Odśwież kopię wybranego zamówienia (status, znacznik, notatki).
            if let Some(sel) = &mut self.selected
                && let Some(fresh) = self.orders.iter().find(|o| o.id == sel.id)
            {
                *sel = fresh.clone();
            }
        }
        for done in self.ready.poll() {
            done.apply(&mut self.orders);
            if let Some(sel) = &mut self.selected {
                done.apply(std::slice::from_mut(sel));
            }
            if let Some(e) = done.error {
                self.ready_error = Some(e);
            }
        }
    }

    fn handle(&mut self, ctx: &egui::Context, api: &Api, act: PickAct) -> Option<Picked> {
        match act {
            PickAct::Select(id) => {
                self.selected = self.orders.iter().find(|o| o.id == id).cloned().or_else(|| self.selected.take());
                self.open = false;
                None
            }
            PickAct::Ready(id, ready) => {
                self.ready_error = None;
                if let Some(o) = self.orders.iter_mut().find(|o| o.id == id) {
                    self.ready.start(ctx, api, o, ready);
                    let v = o.ready_to_ship_at;
                    if let Some(sel) = self.selected.as_mut().filter(|s| s.id == id) {
                        sel.ready_to_ship_at = v;
                    }
                } else if let Some(sel) = self.selected.as_mut().filter(|s| s.id == id) {
                    self.ready.start(ctx, api, sel, ready);
                }
                None
            }
            PickAct::Use(id, unit) => {
                let o = self.orders.iter().find(|o| o.id == id).or(self.selected.as_ref().filter(|s| s.id == id))?.clone();
                let units = units_of(&o);
                let u = units.get(unit).filter(|u| u.code_ok())?.clone();
                let total = units.len();
                let picked = Picked {
                    code: u.code.clone(),
                    country: o.customer_country.clone(),
                    source: Source { order_id: o.id.clone(), number: o.order_number.clone(), unit, total, name: u.name, code: u.code },
                };
                self.selected = Some(o);
                self.open = false;
                Some(picked)
            }
        }
    }

    /// Karta „Z zamówienia” (+ okno z listą). `locked` — trwa programowanie / potwierdzenia
    /// (wtedy nie da się wybrać kodu; znacznik „Zrobione” można przełączać).
    pub fn show(&mut self, ui: &mut egui::Ui, api: &Api, locked: bool) -> Option<Picked> {
        let p = pal(ui);
        let ctx = ui.ctx().clone();
        if self.list.needs_load() {
            self.reload(&ctx, api);
        }
        self.poll();
        let loading = self.list.is_loading();
        let mut act: Option<PickAct> = None;
        let mut reload = false;
        egui::Frame::new()
            .fill(p.surface_alt)
            .stroke(egui::Stroke::new(1.0, p.border))
            .corner_radius(egui::CornerRadius::same(8))
            .inner_margin(egui::Margin::symmetric(12, 10))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.spacing_mut().item_spacing.y = 6.0;
                ui.horizontal(|ui| {
                    ui.label(theme::strong("Z zamówienia").color(p.text));
                    ui.label(theme::small("kod AI z personalizacji sztuki").color(p.text_faint));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież listę zamówień").clicked() {
                            reload = true;
                        }
                        if loading {
                            ui.add(egui::Spinner::new().size(14.0));
                        }
                    });
                });
                ui.horizontal(|ui| {
                    let r = ui.add_enabled_ui(!locked, |ui| ui::button_primary(ui, icons::LIST_CHECKS, "Wybierz z zamówień…")).inner;
                    if r.on_hover_text("Kolejka realizacji: opłacone, niewysłane — od najdłużej czekającego").clicked() {
                        self.open = true;
                        if self.list.older_than(30.0) && !loading {
                            reload = true;
                        }
                    }
                    ui::faint(ui, self.summary());
                });
                if let Some(err) = self.list.error() {
                    ui::callout(ui, Tone::Danger, &format!("Nie udało się wczytać zamówień: {err}"));
                }
                self.ready_error_ui(ui);
                if let Some(o) = self.selected.clone() {
                    ui.separator();
                    if let Some(a) = self.selected_ui(ui, &o, locked) {
                        act = Some(a);
                    }
                }
            });
        if self.open {
            if let Some(a) = self.modal(&ctx, locked, &mut reload) {
                act = Some(a);
            }
        }
        if reload {
            self.reload(&ctx, api);
        }
        act.and_then(|a| self.handle(&ctx, api, a))
    }

    /// „W kolejce 7 · w realizacji 3 · gotowe do wysyłki 2”
    fn summary(&self) -> String {
        if !self.loaded_q.is_empty() {
            return format!("Wyniki dla „{}”: {}", self.loaded_q, self.orders.len());
        }
        let total = self.total.unwrap_or(self.orders.len() as i64);
        format!(
            "W kolejce {} · w realizacji {} · gotowe do wysyłki {}",
            total,
            Filter::InProgress.count(&self.orders),
            Filter::Ready.count(&self.orders)
        )
    }

    fn ready_error_ui(&mut self, ui: &mut egui::Ui) {
        let Some(e) = self.ready_error.clone() else { return };
        ui.horizontal(|ui| {
            ui::callout(ui, Tone::Danger, &e);
            if ui::icon_button(ui, icons::X, "Ukryj").clicked() {
                self.ready_error = None;
            }
        });
    }

    /// Wybrane zamówienie: opis, status, znacznik i przyciski sztuk.
    fn selected_ui(&self, ui: &mut egui::Ui, o: &Order, locked: bool) -> Option<PickAct> {
        let p = pal(ui);
        let mut act = None;
        ui.horizontal(|ui| {
            ui.label(theme::strong(order_label(o)).color(p.text));
            let country = if o.customer_country.is_empty() { "PL" } else { o.customer_country.as_str() };
            ui.label(theme::small(country).color(p.text_faint));
            let (t, tone) = kalkmate_pages_orders::model::fulfillment_badge(cells::stage(o));
            ui::badge(ui, &t, tone);
            if o.is_ready() {
                cells::ready_badge(ui, o);
            }
        });
        if let Some(v) = cells::ready_checkbox(ui, o, self.ready.is_saving(&o.id), true) {
            act = Some(PickAct::Ready(o.id.clone(), v));
        }
        let units = units_of(o);
        let total = units.len();
        ui.add_enabled_ui(!locked, |ui| {
            egui::Grid::new("flasher_order_units").num_columns(4).spacing([14.0, 6.0]).show(ui, |ui| {
                for (i, u) in units.iter().enumerate() {
                    ui.label(theme::mono(format!("Sztuka {}/{}", i + 1, total)).color(p.text));
                    if u.code_ok() {
                        // zasłonięty kod; pełny po najechaniu
                        ui.label(theme::mono("kod ••••").color(p.text_muted)).on_hover_text(format!("Kod AI: {}", u.code));
                    } else {
                        ui.label(theme::mono("brak kodu").color(p.text_faint));
                    }
                    ui.label(RichText::new(if u.name.is_empty() { "(bez imienia)".to_string() } else { u.name.clone() }).color(if u.name.is_empty() { p.text_faint } else { p.text }));
                    let r = ui.add_enabled(u.code_ok(), egui::Button::new("Użyj"));
                    if r.on_disabled_hover_text("Ta sztuka nie ma poprawnego 4-cyfrowego kodu").clicked() {
                        act = Some(PickAct::Use(o.id.clone(), i));
                    }
                    ui.end_row();
                }
            });
        });
        act
    }

    /// Szerokie okno z listą jak w Realizacji.
    fn modal(&mut self, ctx: &egui::Context, locked: bool, reload: &mut bool) -> Option<PickAct> {
        let screen = ctx.content_rect().size();
        let width = (screen.x - 80.0).clamp(640.0, 1240.0);
        let max_h = (screen.y - 300.0).max(200.0);
        let now = chrono::Utc::now().timestamp();
        let loading = self.list.is_loading();
        let list_error = self.list.error().map(str::to_string);
        let mut act: Option<PickAct> = None;
        let mut close = false;
        let modal = egui::Modal::new(egui::Id::unique("flasher_order_pick_modal")).show(ctx, |ui| {
            ui.set_width(width);
            let p = pal(ui);
            ui.horizontal(|ui| {
                ui.label(theme::h2("Wybierz zamówienie").color(p.text));
                ui.label(theme::small("opłacone, niewysłane — od najdłużej czekającego").color(p.text_faint));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui::icon_button(ui, icons::X, "Zamknij").clicked() {
                        close = true;
                    }
                    if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                        *reload = true;
                    }
                    if loading {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                });
            });
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                ui::search(ui, &mut self.query, "Numer, nazwisko, e-mail… (puste = kolejka)", 300.0);
                let enter = ui.input(|i| i.key_pressed(egui::Key::Enter));
                let go = ui::button(ui, icons::MAGNIFYING_GLASS, "Szukaj").on_hover_text("Szuka wśród wszystkich zamówień (puste pole = kolejka realizacji)").clicked();
                if go || enter && self.query.trim() != self.loaded_q {
                    *reload = true;
                }
                if !self.loaded_q.is_empty() && ui::button_ghost(ui, icons::X, "Wróć do kolejki").clicked() {
                    self.query.clear();
                    *reload = true;
                }
                ui::faint(ui, self.summary());
            });
            ui.add_space(4.0);
            cells::filter_tabs(ui, &mut self.filter, &self.orders);
            ui.add_space(4.0);
            if let Some(err) = &list_error {
                ui::callout(ui, Tone::Danger, &format!("Nie udało się wczytać zamówień: {err}"));
            }
            self.ready_error_ui(ui);
            if locked {
                ui::callout(ui, Tone::Info, "Trwa programowanie — wybór kodu będzie możliwy po zakończeniu.");
            }
            let visible: Vec<(usize, &Order)> = self.orders.iter().enumerate().filter(|(_, o)| self.filter.matches(o)).collect();
            if visible.is_empty() {
                if loading && self.orders.is_empty() {
                    ui::spinner_row(ui, "Ładowanie zamówień…");
                } else if self.orders.is_empty() {
                    let (t, d) = if self.loaded_q.is_empty() {
                        ("Wszystko wysłane", "Brak opłaconych zamówień czekających na realizację (wyszukaj numer KM-…, żeby wybrać inne).")
                    } else {
                        ("Brak wyników", "Nic nie pasuje do wyszukiwania.")
                    };
                    ui::empty(ui, icons::CHECK_CIRCLE, t, d);
                } else {
                    ui::empty(ui, icons::FUNNEL, "Nic w tym filtrze", "Wybierz inny filtr.");
                }
                return;
            }
            egui::ScrollArea::horizontal().id_salt("flasher_pick_hscroll").show(ui, |ui| {
                if let Some(a) = pick_table(ui, &visible, now, &self.ready, locked, max_h) {
                    act = Some(a);
                }
            });
            if self.has_more {
                ui::faint(ui, format!("Pokazano pierwsze {} — zawęź wyszukiwaniem.", self.orders.len()));
            }
        });
        if close || modal.should_close() {
            self.open = false;
        }
        act
    }
}

/// Tabela jak w Realizacji; zamiast „Akcji” — przyciski kodów sztuk.
fn pick_table(ui: &mut egui::Ui, visible: &[(usize, &Order)], now: i64, ready: &ReadyToggles, locked: bool, max_h: f32) -> Option<PickAct> {
    let mut out: Option<PickAct> = None;
    let heights: Vec<f32> = visible
        .iter()
        .map(|(_, o)| {
            let lines = units_of(o).len().div_ceil(UNITS_PER_LINE);
            ROW_H.max(10.0 + lines as f32 * UNIT_LINE_H)
        })
        .collect();
    ui::table(ui, "flasher_pick_queue")
        .vscroll(true)
        .max_scroll_height(max_h)
        .sense(egui::Sense::click())
        .column(egui_extras::Column::exact(40.0))
        .column(egui_extras::Column::exact(130.0))
        .column(egui_extras::Column::remainder().at_least(140.0).clip(true))
        .column(egui_extras::Column::exact(140.0).clip(true))
        .column(egui_extras::Column::exact(130.0))
        .column(egui_extras::Column::exact(85.0))
        .column(egui_extras::Column::exact(70.0))
        .column(egui_extras::Column::exact(UNITS_PER_LINE as f32 * 100.0 + 10.0))
        .header(ui::HEADER_HEIGHT, |mut h| {
            h.col(|ui| ui::th(ui, "#"));
            h.col(|ui| ui::th(ui, "Numer"));
            h.col(|ui| ui::th(ui, "Klient"));
            h.col(|ui| ui::th(ui, "Dostawa"));
            h.col(|ui| ui::th(ui, "Status"));
            h.col(|ui| ui::th(ui, "Czeka"));
            h.col(|ui| {
                ui::th(ui, "Zrobione");
            })
            .1
            .on_hover_text(cells::READY_LABEL);
            h.col(|ui| ui::th(ui, "Sztuki — użyj kodu"));
        })
        .body(|body| {
            body.heterogeneous_rows(heights.into_iter(), |mut row| {
                let (pos, o) = visible[row.index()];
                let mut clicked_btn = false;
                row.col(|ui| cells::pos_cell(ui, pos));
                row.col(|ui| cells::number_cell(ui, o));
                row.col(|ui| cells::client_cell(ui, o));
                row.col(|ui| cells::delivery_cell(ui, o));
                row.col(|ui| cells::status_cell(ui, o));
                row.col(|ui| cells::wait_cell(ui, o, now));
                row.col(|ui| {
                    if let Some(v) = cells::ready_checkbox(ui, o, ready.is_saving(&o.id), false) {
                        out = Some(PickAct::Ready(o.id.clone(), v));
                        clicked_btn = true;
                    }
                });
                row.col(|ui| {
                    if let Some(i) = unit_buttons(ui, o, locked) {
                        out = Some(PickAct::Use(o.id.clone(), i));
                        clicked_btn = true;
                    }
                });
                if !locked && row.response().clicked() && !clicked_btn && out.is_none() {
                    out = Some(PickAct::Select(o.id.clone()));
                }
            });
        });
    out
}

/// Przycisk na każdą sztukę: „1 · Jan”. Kod zasłonięty, pełny w podpowiedzi.
fn unit_buttons(ui: &mut egui::Ui, o: &Order, locked: bool) -> Option<usize> {
    let units = units_of(o);
    let total = units.len();
    let mut picked = None;
    ui.vertical(|ui| {
        ui.spacing_mut().item_spacing = egui::vec2(4.0, 4.0);
        for (line, chunk) in units.chunks(UNITS_PER_LINE).enumerate() {
            ui.horizontal(|ui| {
                for (j, u) in chunk.iter().enumerate() {
                    let i = line * UNITS_PER_LINE + j;
                    let name = if u.name.is_empty() { "—".to_string() } else { cells::short(&u.name, 9) };
                    let text = format!("{}  {} · {}", icons::LIGHTNING, i + 1, name);
                    let btn = egui::Button::new(theme::small(text)).min_size(egui::vec2(96.0, 22.0));
                    let r = ui.add_enabled(!locked && u.code_ok(), btn);
                    let r = if u.code_ok() {
                        r.on_hover_text(format!("Użyj kodu sztuki {}/{}{} — kod AI: {}", i + 1, total, if u.name.is_empty() { String::new() } else { format!(" ({})", u.name) }, u.code))
                    } else {
                        r.on_disabled_hover_text(format!("Sztuka {}/{} nie ma poprawnego 4-cyfrowego kodu", i + 1, total))
                    };
                    if r.clicked() {
                        picked = Some(i);
                    }
                }
            });
        }
    });
    picked
}

#[cfg(test)]
mod tests {
    use super::*;
    use kalkmate_core::serde_json;

    fn order(v: Value) -> Order {
        serde_json::from_value(v).unwrap()
    }

    #[test]
    fn parses_units_from_personalizations() {
        let o = order(json!({
            "id": "o1", "order_number": "KM-1", "customer_name": "Jan K", "customer_country": "PL",
            "quantity": 3,
            "personalizations": [{"code": "1234", "name": "Jan"}, {"code": "5678", "name": "Ola"}]
        }));
        let units = units_of(&o);
        assert_eq!(units.len(), 3);
        assert_eq!(units[1], PickUnit { code: "5678".into(), name: "Ola".into() });
        assert!(!units[2].code_ok());
        assert_eq!(order_label(&o), "KM-1 · Jan K · 3 szt.");
    }

    #[test]
    fn falls_back_to_legacy_pair_and_string_quantity() {
        let o = order(json!({"id":"a","order_number":"KM-2","quantity":"1","personalized_code":"0042","personalized_name":null}));
        assert_eq!(units_of(&o), vec![PickUnit { code: "0042".into(), name: "".into() }]);
        let none = order(json!({"id":"a","order_number":"KM-3"}));
        let units = units_of(&none);
        assert_eq!(units.len(), 1);
        assert!(!units[0].code_ok());
    }

    #[test]
    fn more_personalizations_than_quantity_keeps_all() {
        let o = order(json!({"id":"a","order_number":"KM-4","quantity":1,
            "personalizations":[{"code":"1111","name":"A"},{"code":"2222","name":"B"}]}));
        assert_eq!(units_of(&o).len(), 2);
    }

    #[test]
    fn skips_rows_without_identity_and_validates_codes() {
        assert!(!usable(&order(json!({"quantity": 1}))));
        assert!(usable(&order(json!({"id": "a", "order_number": "KM-1"}))));
        assert!(is_valid_code("0123"));
        assert!(!is_valid_code("123"));
        assert!(!is_valid_code("12a4"));
    }

    #[test]
    fn language_mapping() {
        assert_eq!(lang_for_country("pl"), Some("pl"));
        assert_eq!(lang_for_country("DE"), Some("de"));
        assert_eq!(lang_for_country("JP"), None);
        assert_eq!(lang_for_country(""), None);
    }

    #[test]
    fn note_format_has_no_code_and_appends() {
        let line = format_note(1, 3, "AA:BB", "2.0.1", "14.12.2026");
        assert_eq!(line, "Zaprogramowano sztukę 2/3: MAC AA:BB, fw 2.0.1, 14.12.2026");
        let marker = note_marker(1, 3, "AA:BB");
        assert_eq!(append_note("", &line, &marker).unwrap(), line);
        assert_eq!(append_note("Stara\n", &line, &marker).unwrap(), format!("Stara\n{line}"));
        // ponowienie nie dubluje wpisu
        let once = append_note("Stara", &line, &marker).unwrap();
        assert_eq!(append_note(&once, &line, &marker), None);
    }

    #[test]
    fn debug_masks_code() {
        let u = PickUnit { code: "9876".into(), name: "Jan".into() };
        assert!(!format!("{u:?}").contains("9876"));
        let s = Source { order_id: "i".into(), number: "KM-1".into(), unit: 0, total: 1, name: "".into(), code: "9876".into() };
        assert!(!format!("{s:?}").contains("9876"));
        assert_eq!(s.label(), "KM-1, sztuka 1/1");
        let o = order(json!({"id":"a","order_number":"KM-1","personalizations":[{"code":"9876","name":"Jan"}]}));
        assert!(!format!("{o:?}").contains("9876"));
    }
}
