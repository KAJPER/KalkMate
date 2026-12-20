//! Wspólne kawałki kolejki realizacji: filtry, formatowanie czasu oczekiwania, komórki tabeli
//! i cicha flaga „Zrobione — zostało wysłać” (`ready_to_ship_at`).
//! Używane przez zakładkę Realizacja (`queue.rs`) i programator (pages-flasher, „Z zamówienia”).
//!
//! Flaga: `PATCH /api/admin/orders/{id}` z `{ "ready_to_ship": true|false }` → odpowiedź
//! `{ …, "ready_to_ship_at": <unix s> | null }`. Bez maila do klienta, bez zmiany statusu.

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt, icons, spawn, ui, Api, ApiError, Task, Tone};

use crate::model::{self, Order};

pub const HOUR: i64 = 3600;
pub const DAY: i64 = 24 * HOUR;

/// Etykieta przełącznika flagi.
pub const READY_LABEL: &str = "Zrobione — zostało wysłać";
/// Odznaka dla oznaczonych.
pub const READY_BADGE: &str = "Gotowe do wysyłki";
const READY_TIP: &str = "Zrobione — zostało tylko wysłać.\nWewnętrzny znacznik: bez maila do klienta i bez zmiany statusu.";

// --- filtry ----------------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Filter {
    All,
    Unfulfilled,
    InProgress,
    Packing,
    /// Oznaczone „Zrobione — zostało wysłać” (niezależnie od statusu).
    Ready,
}

impl Filter {
    pub fn matches(self, o: &Order) -> bool {
        match self {
            Filter::All => true,
            Filter::Unfulfilled => stage(o) == "unfulfilled",
            Filter::InProgress => stage(o) == "in_progress",
            Filter::Packing => stage(o) == "packing",
            Filter::Ready => o.is_ready(),
        }
    }

    pub fn count(self, orders: &[Order]) -> usize {
        orders.iter().filter(|o| self.matches(o)).count()
    }
}

/// Zakładki filtrów z licznikami (jak w Realizacji). Zwraca `true` przy zmianie.
pub fn filter_tabs(ui: &mut egui::Ui, filter: &mut Filter, orders: &[Order]) -> bool {
    let labels = [
        (Filter::All, format!("Wszystkie  {}", orders.len())),
        (Filter::Unfulfilled, format!("Nieruszone  {}", Filter::Unfulfilled.count(orders))),
        (Filter::InProgress, format!("W realizacji  {}", Filter::InProgress.count(orders))),
        (Filter::Packing, format!("Pakujemy  {}", Filter::Packing.count(orders))),
        (Filter::Ready, format!("Gotowe do wysyłki  {}", Filter::Ready.count(orders))),
    ];
    let options: Vec<(Filter, &str)> = labels.iter().map(|(f, l)| (*f, l.as_str())).collect();
    ui::tabs(ui, filter, &options)
}

// --- formatowanie ----------------------------------------------------------------------------

/// Status realizacji (puste = nieruszone, jak w API).
pub fn stage(o: &Order) -> &str {
    if o.fulfillment_status.is_empty() { "unfulfilled" } else { o.fulfillment_status.as_str() }
}

/// Od kiedy zamówienie czeka: opłacenie, a dla starych bez `paidAt` — utworzenie.
pub fn waiting_since(o: &Order) -> i64 {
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

/// Ilość + imiona z personalizacji (do kolumny „Sztuki").
pub fn units_text(o: &Order) -> (String, String) {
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

pub fn short(s: &str, max: usize) -> String {
    let one_line = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if one_line.chars().count() <= max {
        one_line
    } else {
        format!("{}…", one_line.chars().take(max).collect::<String>())
    }
}

// --- komórki tabeli (wspólny wygląd Realizacji i programatora) ---------------------------------

/// „#3” — pozycja w kolejce liczona od 0.
pub fn pos_cell(ui: &mut egui::Ui, pos: usize) {
    let p = pal(ui);
    ui.label(theme::mono(format!("#{}", pos + 1)).color(p.text_faint));
}

/// Numer + „opł. <data>”.
pub fn number_cell(ui: &mut egui::Ui, o: &Order) {
    let p = pal(ui);
    ui.vertical(|ui| {
        ui.spacing_mut().item_spacing.y = 0.0;
        ui.label(theme::mono(&o.order_number).color(p.text));
        let since = Value::from(waiting_since(o));
        let what = if o.paid_at.is_some() { "opł." } else { "utw." };
        ui.label(theme::small(format!("{what} {}", fmt::datetime(&since))).color(p.text_faint));
    });
}

/// Klient + „kraj · notatka/e-mail”.
pub fn client_cell(ui: &mut egui::Ui, o: &Order) {
    let p = pal(ui);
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
}

/// Ilość sztuk + imiona.
pub fn units_cell(ui: &mut egui::Ui, o: &Order) {
    let p = pal(ui);
    let (q, names) = units_text(o);
    ui.vertical(|ui| {
        ui.spacing_mut().item_spacing.y = 0.0;
        ui.label(theme::strong(q).color(p.text));
        if !names.is_empty() {
            ui.add(egui::Label::new(theme::small(&names).color(p.text_faint)).truncate()).on_hover_text(&names);
        }
    });
}

/// Paczkomat + adres albo „Kurier” + adres.
pub fn delivery_cell(ui: &mut egui::Ui, o: &Order) {
    let p = pal(ui);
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
}

/// Odznaka statusu realizacji, pod nią „Gotowe do wysyłki”, gdy oznaczone.
pub fn status_cell(ui: &mut egui::Ui, o: &Order) {
    ui.vertical(|ui| {
        ui.spacing_mut().item_spacing.y = 3.0;
        let (t, tone) = model::fulfillment_badge(stage(o));
        ui::badge(ui, &t, tone);
        if o.is_ready() {
            ready_badge(ui, o);
        }
    });
}

/// Zielona odznaka „Gotowe do wysyłki” (z datą oznaczenia w podpowiedzi).
pub fn ready_badge(ui: &mut egui::Ui, o: &Order) {
    let r = ui::badge(ui, READY_BADGE, Tone::Success);
    if let Some(at) = o.ready_to_ship_at {
        r.on_hover_text(format!("{READY_LABEL}\noznaczono {}", fmt::datetime(&Value::from(at))));
    }
}

/// Czas oczekiwania (pomarańczowy po dobie, czerwony po 3 dniach).
pub fn wait_cell(ui: &mut egui::Ui, o: &Order, now: i64) {
    let p = pal(ui);
    let secs = now - waiting_since(o);
    let tone = wait_tone(secs);
    let color = if tone == Tone::Neutral { p.text_muted } else { tone.colors(p).0 };
    ui.label(theme::strong(wait_text(secs)).color(color));
}

/// Pole wyboru flagi w wierszu. `Some(nowa_wartość)` po kliknięciu; spinner, gdy zapis trwa.
pub fn ready_checkbox(ui: &mut egui::Ui, o: &Order, saving: bool, with_text: bool) -> Option<bool> {
    if saving {
        ui.add(egui::Spinner::new().size(14.0));
        return None;
    }
    let mut v = o.is_ready();
    let cb = if with_text { egui::Checkbox::new(&mut v, READY_LABEL) } else { egui::Checkbox::without_text(&mut v) };
    let r = ui.add(cb).on_hover_text(READY_TIP);
    r.clicked().then_some(v)
}

// --- zapis flagi (optymistycznie, z wycofaniem przy błędzie) ------------------------------------

/// `PATCH … { ready_to_ship }` → wartość `ready_to_ship_at` z serwera.
/// Stary serwer (bez flagi) zignorowałby pole — wtedy błąd, a nie cichy „sukces”.
pub fn patch_ready(api: &Api, id: &str, ready: bool) -> Result<Option<i64>, ApiError> {
    let v: Value = api.patch(&format!("/api/admin/orders/{}", enc(id)), &json!({ "ready_to_ship": ready }))?;
    parse_ready_response(&v)
}

fn parse_ready_response(v: &Value) -> Result<Option<i64>, ApiError> {
    match v.get("ready_to_ship_at") {
        None => Err(ApiError::Message("Serwer nie obsługuje jeszcze znacznika „Zrobione — zostało wysłać” (zaktualizuj stronę)".into())),
        Some(Value::Null) => Ok(None),
        Some(x) => x
            .as_i64()
            .or_else(|| x.as_f64().map(|f| f.round() as i64))
            .map(Some)
            .ok_or_else(|| ApiError::Decode("nieprawidłowe ready_to_ship_at".into())),
    }
}

struct InFlight {
    id: String,
    number: String,
    prev: Option<i64>,
    want: Option<i64>,
    task: Task<Result<Option<i64>, ApiError>>,
}

/// Wynik jednego zapisu flagi.
pub struct ReadyDone {
    pub id: String,
    /// Wartość do ustawienia w wierszu (z serwera, a przy błędzie — sprzed kliknięcia).
    pub value: Option<i64>,
    /// Komunikat błędu (do toastu), `None` = zapisano.
    pub error: Option<String>,
}

impl ReadyDone {
    pub fn apply(&self, orders: &mut [Order]) {
        for o in orders.iter_mut().filter(|o| o.id == self.id) {
            o.ready_to_ship_at = self.value;
        }
    }
}

/// Trwające zapisy flagi (kilka naraz — po jednym na zamówienie).
#[derive(Default)]
pub struct ReadyToggles {
    inflight: Vec<InFlight>,
}

impl ReadyToggles {
    pub fn is_saving(&self, id: &str) -> bool {
        self.inflight.iter().any(|f| f.id == id)
    }

    pub fn is_busy(&self) -> bool {
        !self.inflight.is_empty()
    }

    /// Ustawia flagę od razu w `o` (optymistycznie) i wysyła PATCH w tle.
    pub fn start(&mut self, ctx: &egui::Context, api: &Api, o: &mut Order, ready: bool) {
        if self.is_saving(&o.id) || o.is_ready() == ready {
            return;
        }
        let prev = o.ready_to_ship_at;
        let now = chrono::Utc::now().timestamp();
        o.ready_to_ship_at = if ready { Some(now) } else { None };
        let (api, id) = (api.clone(), o.id.clone());
        let task = spawn(ctx, move || patch_ready(&api, &id, ready));
        self.inflight.push(InFlight { id: o.id.clone(), number: o.order_number.clone(), prev, want: o.ready_to_ship_at, task });
    }

    /// Zakończone zapisy — zastosuj każdy `ReadyDone::apply` do swoich list.
    pub fn poll(&mut self) -> Vec<ReadyDone> {
        let mut done = Vec::new();
        self.inflight.retain_mut(|f| match f.task.poll() {
            None => true,
            Some(Ok(value)) => {
                done.push(ReadyDone { id: f.id.clone(), value, error: None });
                false
            }
            Some(Err(e)) => {
                done.push(ReadyDone { id: f.id.clone(), value: f.prev, error: Some(format!("{}: nie zapisano znacznika — {e}", f.number)) });
                false
            }
        });
        done
    }

    /// Po przeładowaniu listy w trakcie zapisu — przywróć optymistyczne wartości.
    pub fn overlay(&self, orders: &mut [Order]) {
        for f in &self.inflight {
            for o in orders.iter_mut().filter(|o| o.id == f.id) {
                o.ready_to_ship_at = f.want;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use kalkmate_core::serde_json;

    fn order(v: Value) -> Order {
        serde_json::from_value(v).unwrap()
    }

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

    #[test]
    fn filters() {
        let list = vec![
            order(json!({"id": "a", "fulfillment_status": "unfulfilled"})),
            order(json!({"id": "b", "fulfillment_status": "in_progress", "ready_to_ship_at": 5})),
            order(json!({"id": "c"})),
            order(json!({"id": "d", "fulfillment_status": "packing"})),
        ];
        assert_eq!(Filter::All.count(&list), 4);
        assert_eq!(Filter::Unfulfilled.count(&list), 2);
        assert_eq!(Filter::InProgress.count(&list), 1);
        assert_eq!(Filter::Packing.count(&list), 1);
        assert_eq!(Filter::Ready.count(&list), 1);
    }

    #[test]
    fn ready_response_parsing() {
        assert_eq!(parse_ready_response(&json!({"ready_to_ship_at": 1700000000})).unwrap(), Some(1700000000));
        assert_eq!(parse_ready_response(&json!({"ready_to_ship_at": null})).unwrap(), None);
        // stary serwer — brak pola = błąd (wycofanie), nie cichy sukces
        assert!(parse_ready_response(&json!({"order": {}})).is_err());
    }

    #[test]
    fn done_applies_to_matching_rows() {
        let mut list = vec![order(json!({"id": "a"})), order(json!({"id": "b"}))];
        ReadyDone { id: "b".into(), value: Some(9), error: None }.apply(&mut list);
        assert_eq!(list[0].ready_to_ship_at, None);
        assert_eq!(list[1].ready_to_ship_at, Some(9));
    }
}
