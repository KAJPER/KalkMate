//! „Z zamówienia” — wybór kodu AI klienta z zamówienia zamiast ręcznego wpisywania.
//!
//! Dane: `GET /api/admin/orders?view=to_ship&limit=50`, z czego lista pokazuje tylko zamówienia
//! „W realizacji” (`fulfillment_status = in_progress`); `?q=KM-…` szuka wśród wszystkich. Każde zamówienie ma `quantity` sztuk i `personalizations: [{code, name}]`
//! (stara para `personalized_code` / `personalized_name` = 1 sztuka).
//!
//! Po udanym programowaniu z kodem z zamówienia dopisujemy do notatek admina zamówienia
//! (`PATCH /api/admin/orders/<id>` z `notes`) linię „Zaprogramowano sztukę i/n: MAC …” —
//! BEZ kodu AI. Notatki są najpierw pobierane i DOPISYWANE (nie nadpisujemy).
//!
//! Kod jest wrażliwy: nigdy nie trafia do logów (`Debug` go maskuje), w interfejsie jest
//! domyślnie zasłonięty (podgląd po najechaniu).

use std::fmt;
use std::time::{SystemTime, UNIX_EPOCH};

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt as kfmt, icons, ui, Action, Api, Remote, Tone};

const LIMIT: u32 = 50;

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

#[derive(Debug, Clone, Default, PartialEq)]
pub struct PickOrder {
    pub id: String,
    pub number: String,
    pub customer: String,
    pub country: String,
    /// `fulfillment_status` z API (`unfulfilled`, `in_progress`, `shipped`, …).
    pub fulfillment: String,
    pub quantity: usize,
    /// Zawsze `max(quantity, liczba personalizacji)` pozycji (brakujące = puste).
    pub units: Vec<PickUnit>,
}

impl PickOrder {
    pub fn from_value(v: &Value) -> PickOrder {
        let mut list: Vec<PickUnit> = v
            .get("personalizations")
            .and_then(Value::as_array)
            .map(|a| a.iter().map(|p| PickUnit { code: vs(p, "code"), name: vs(p, "name") }).collect())
            .unwrap_or_default();
        if list.is_empty() {
            let (code, name) = (vs(v, "personalized_code"), vs(v, "personalized_name"));
            if !code.is_empty() || !name.is_empty() {
                list.push(PickUnit { code, name });
            }
        }
        let quantity = vf(v, "quantity").floor().max(1.0) as usize;
        let n = quantity.max(list.len());
        list.resize(n, PickUnit::default());
        PickOrder {
            id: vs(v, "id"),
            number: vs(v, "order_number"),
            customer: vs(v, "customer_name"),
            country: vs(v, "customer_country"),
            fulfillment: vs(v, "fulfillment_status"),
            quantity,
            units: list,
        }
    }

    /// Opis do listy: „KM-… · Jan Kowalski · 3 szt.”
    pub fn label(&self) -> String {
        let who = if self.customer.is_empty() { "—" } else { self.customer.as_str() };
        format!("{} · {} · {} szt.", self.number, who, self.units.len())
    }
}

/// Lista zamówień z odpowiedzi API (`{ "orders": [...] }`); wpisy bez id/numeru pomijane.
pub fn parse_orders(v: &Value) -> Vec<PickOrder> {
    v.get("orders")
        .and_then(Value::as_array)
        .map(|a| a.iter().map(PickOrder::from_value).filter(|o| !o.id.is_empty() && !o.number.is_empty()).collect())
        .unwrap_or_default()
}

/// Domyślna lista programatora: tylko zamówienia „W realizacji”.
pub fn in_progress_only(orders: Vec<PickOrder>) -> Vec<PickOrder> {
    orders.into_iter().filter(|o| o.fulfillment == "in_progress").collect()
}

fn vs(v: &Value, k: &str) -> String {
    match v.get(k) {
        Some(Value::String(s)) => s.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn vf(v: &Value, k: &str) -> f64 {
    match v.get(k) {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(1.0),
        Some(Value::String(s)) => s.trim().parse().unwrap_or(1.0),
        _ => 1.0,
    }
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

pub struct OrderPicker {
    orders: Remote<Vec<PickOrder>>,
    /// Zapytanie, dla którego załadowano `orders` (puste = „W realizacji”).
    loaded_q: String,
    query: String,
    selected: Option<PickOrder>,
    /// Dopisz notatkę do zamówienia po udanym programowaniu (domyślnie włączone).
    pub add_note: bool,
    note_action: Action<bool>,
    pub note: Option<NoteJob>,
}

impl Default for OrderPicker {
    fn default() -> Self {
        Self {
            orders: Remote::default(),
            loaded_q: String::new(),
            query: String::new(),
            selected: None,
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
            format!("/api/admin/orders?view=to_ship&limit={LIMIT}")
        } else {
            format!("/api/admin/orders?view=all&limit={LIMIT}&q={}", enc(&q))
        };
        self.loaded_q = q.clone();
        self.orders.request(ctx, move || {
            let v: Value = api.get(&path)?;
            let list = parse_orders(&v);
            Ok(if q.is_empty() { in_progress_only(list) } else { list })
        });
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

    /// Karta „Z zamówienia”. `langs` — kody języków obsługiwanych przez silnik (tylko informacyjnie
    /// dla podpowiedzi). `locked` — trwa programowanie / potwierdzenia.
    pub fn show(&mut self, ui: &mut egui::Ui, api: &Api, locked: bool) -> Option<Picked> {
        let p = pal(ui);
        if self.orders.needs_load() {
            let ctx = ui.ctx().clone();
            self.reload(&ctx, api);
        }
        let mut picked = None;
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
                        if self.orders.is_loading() {
                            ui.add(egui::Spinner::new().size(14.0));
                        }
                    });
                });
                ui.with_layout(egui::Layout::left_to_right(egui::Align::Center), |ui| {
                    ui::search(ui, &mut self.query, "Numer zamówienia (KM-…)", 260.0);
                    let enter = ui.input(|i| i.key_pressed(egui::Key::Enter));
                    let go = ui::button(ui, icons::MAGNIFYING_GLASS, "Szukaj").on_hover_text("Szuka wśród wszystkich zamówień (puste pole = tylko w realizacji)").clicked();
                    if (go || enter && self.query.trim() != self.loaded_q) && !locked {
                        reload = true;
                    }
                });
                if let Some(err) = self.orders.error() {
                    ui::callout(ui, Tone::Danger, &format!("Nie udało się wczytać zamówień: {err}"));
                }
                let list: Vec<PickOrder> = self.orders.data().cloned().unwrap_or_default();
                let scope = if self.loaded_q.is_empty() { "w realizacji".to_string() } else { format!("wyniki dla „{}”", self.loaded_q) };
                ui.add_enabled_ui(!locked, |ui| {
                    let cur = self.selected.as_ref().map(PickOrder::label).unwrap_or_else(|| format!("Wybierz zamówienie ({}: {})", scope, list.len()));
                    egui::ComboBox::from_id_salt("flasher_order_pick").width(ui.available_width()).selected_text(cur).height(320.0).show_ui(ui, |ui| {
                        if list.is_empty() {
                            let empty = if self.loaded_q.is_empty() { "Brak zamówień w realizacji (wyszukaj numer KM-…, żeby wybrać inne)" } else { "Brak zamówień" };
                            ui.label(RichText::new(empty).color(p.text_faint));
                        }
                        for o in &list {
                            let sel = self.selected.as_ref().is_some_and(|s| s.id == o.id);
                            if ui.selectable_label(sel, o.label()).clicked() {
                                self.selected = Some(o.clone());
                            }
                        }
                    });
                    if let Some(o) = self.selected.clone() {
                        picked = self.units_ui(ui, &o);
                    }
                });
            });
        if reload {
            let ctx = ui.ctx().clone();
            self.reload(&ctx, api);
        }
        picked
    }

    fn units_ui(&self, ui: &mut egui::Ui, o: &PickOrder) -> Option<Picked> {
        let p = pal(ui);
        let mut picked = None;
        let total = o.units.len();
        egui::Grid::new("flasher_order_units").num_columns(4).spacing([14.0, 6.0]).show(ui, |ui| {
            for (i, u) in o.units.iter().enumerate() {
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
                    picked = Some(Picked {
                        code: u.code.clone(),
                        country: o.country.clone(),
                        source: Source { order_id: o.id.clone(), number: o.number.clone(), unit: i, total, name: u.name.clone(), code: u.code.clone() },
                    });
                }
                ui.end_row();
            }
        });
        picked
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_units_from_personalizations() {
        let v = json!({"orders": [{
            "id": "o1", "order_number": "KM-1", "customer_name": "Jan K", "customer_country": "PL",
            "quantity": 3,
            "personalizations": [{"code": "1234", "name": "Jan"}, {"code": "5678", "name": "Ola"}]
        }]});
        let o = &parse_orders(&v)[0];
        assert_eq!(o.units.len(), 3);
        assert_eq!(o.units[1], PickUnit { code: "5678".into(), name: "Ola".into() });
        assert!(!o.units[2].code_ok());
        assert_eq!(o.label(), "KM-1 · Jan K · 3 szt.");
    }

    #[test]
    fn falls_back_to_legacy_pair_and_string_quantity() {
        let o = PickOrder::from_value(&json!({"id":"a","order_number":"KM-2","quantity":"1","personalized_code":"0042","personalized_name":null}));
        assert_eq!(o.units, vec![PickUnit { code: "0042".into(), name: "".into() }]);
        let none = PickOrder::from_value(&json!({"id":"a","order_number":"KM-3"}));
        assert_eq!(none.units.len(), 1);
        assert!(!none.units[0].code_ok());
    }

    #[test]
    fn default_list_keeps_only_in_progress() {
        let v = json!({"orders": [
            {"id": "a", "order_number": "KM-1", "fulfillment_status": "unfulfilled"},
            {"id": "b", "order_number": "KM-2", "fulfillment_status": "in_progress"},
            {"id": "c", "order_number": "KM-3"}
        ]});
        let list = in_progress_only(parse_orders(&v));
        assert_eq!(list.iter().map(|o| o.number.as_str()).collect::<Vec<_>>(), vec!["KM-2"]);
    }

    #[test]
    fn skips_rows_without_identity_and_validates_codes() {
        assert!(parse_orders(&json!({"orders":[{"quantity":1}]})).is_empty());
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
    }
}
