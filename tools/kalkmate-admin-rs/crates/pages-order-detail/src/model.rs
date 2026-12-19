//! Modele odpowiedzi API (czytane ręcznie z `serde_json::Value` — API bywa
//! niekonsekwentne: liczby jako teksty, `null` zamiast pustego tekstu).

use kalkmate_core::serde_json::Value;
use kalkmate_core::Tone;

pub fn vs(v: &Value, k: &str) -> String {
    match v.get(k) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub fn vo(v: &Value, k: &str) -> Option<String> {
    match v.get(k) {
        Some(Value::Null) | None => None,
        _ => {
            let s = vs(v, k);
            if s.is_empty() { None } else { Some(s) }
        }
    }
}

pub fn vb(v: &Value, k: &str) -> bool {
    v.get(k).and_then(Value::as_bool).unwrap_or(false)
}

pub fn vf(v: &Value, k: &str) -> f64 {
    match v.get(k) {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(0.0),
        Some(Value::String(s)) => s.replace(',', ".").trim().parse().unwrap_or(0.0),
        _ => 0.0,
    }
}

// --- zamówienie -------------------------------------------------------------------------

#[derive(Debug, Clone, Default)]
pub struct Touch {
    pub channel: String,
    pub source: Option<String>,
    pub campaign: Option<String>,
    pub landing: Option<String>,
}

impl Touch {
    fn from_value(v: &Value) -> Option<Touch> {
        if !v.is_object() {
            return None;
        }
        Some(Touch { channel: vs(v, "channel"), source: vo(v, "source"), campaign: vo(v, "campaign"), landing: vo(v, "landing") })
    }

    /// „Wyszukiwarka · google · kampania · /en”
    pub fn describe(t: &Option<Touch>) -> String {
        let Some(t) = t else { return "—".into() };
        let mut parts: Vec<String> = Vec::new();
        for s in [Some(t.channel.clone()), t.source.clone(), t.campaign.clone(), t.landing.clone()].into_iter().flatten() {
            if !s.is_empty() {
                parts.push(s);
            }
        }
        if parts.is_empty() { "—".into() } else { parts.join(" · ") }
    }
}

#[derive(Debug, Clone, Default)]
pub struct Attribution {
    pub method: String,
    pub first: Option<Touch>,
    pub last: Option<Touch>,
}

#[derive(Debug, Clone, Default)]
pub struct Order {
    pub id: String,
    pub order_number: String,
    pub amount: i64,
    pub currency: String,
    pub status: String,
    pub created: Value,
    pub customer_name: String,
    pub customer_email: String,
    pub customer_phone: String,
    pub street: String,
    pub postcode: String,
    pub city: String,
    pub country: String,
    pub pickup_point: String,
    pub pickup_point_address: String,
    pub product: String,
    pub fulfillment_status: String,
    pub shipped_at: Option<String>,
    pub tracking_number: String,
    pub admin_notes: String,
    pub furgonetka_package_id: String,
    pub furgonetka_status: String,
    pub invoice_sent_at: Option<String>,
    pub invoice_filename: String,
    pub payment_provider: String,
    pub stripe_payment_intent_id: Option<String>,
    pub p24_session_id: Option<String>,
    pub personalized_code: Option<String>,
    pub personalized_name: Option<String>,
    /// Liczba sztuk w zamówieniu (min. 1 po wczytaniu z API).
    pub quantity: usize,
    /// Personalizacje poszczególnych sztuk: (kod AI, imię/nick).
    pub personalizations: Vec<(String, String)>,
    pub attribution: Option<Attribution>,
}

impl Order {
    pub fn from_value(v: &Value) -> Order {
        let attribution = v.get("attribution").filter(|a| a.is_object()).map(|a| Attribution {
            method: vs(a, "method"),
            first: a.get("first").and_then(Touch::from_value),
            last: a.get("last").and_then(Touch::from_value),
        });
        Order {
            id: vs(v, "id"),
            order_number: vs(v, "order_number"),
            amount: vf(v, "amount").round() as i64,
            currency: vs(v, "currency"),
            status: vs(v, "status"),
            created: v.get("created").cloned().unwrap_or(Value::Null),
            customer_name: vs(v, "customer_name"),
            customer_email: vs(v, "customer_email"),
            customer_phone: vs(v, "customer_phone"),
            street: vs(v, "customer_address_street"),
            postcode: vs(v, "customer_address_postcode"),
            city: vs(v, "customer_address_city"),
            country: vs(v, "customer_country"),
            pickup_point: vs(v, "pickup_point"),
            pickup_point_address: vs(v, "pickup_point_address"),
            product: vs(v, "product"),
            fulfillment_status: {
                let s = vs(v, "fulfillment_status");
                if s.is_empty() { "unfulfilled".into() } else { s }
            },
            shipped_at: vo(v, "shipped_at"),
            tracking_number: vs(v, "tracking_number"),
            admin_notes: vs(v, "admin_notes"),
            furgonetka_package_id: vs(v, "furgonetka_package_id"),
            furgonetka_status: vs(v, "furgonetka_status"),
            invoice_sent_at: vo(v, "invoice_sent_at"),
            invoice_filename: vs(v, "invoice_filename"),
            payment_provider: vs(v, "payment_provider"),
            stripe_payment_intent_id: vo(v, "stripe_payment_intent_id"),
            p24_session_id: vo(v, "p24_session_id"),
            personalized_code: vo(v, "personalized_code"),
            personalized_name: vo(v, "personalized_name"),
            quantity: (vf(v, "quantity").floor().max(1.0)) as usize,
            personalizations: v
                .get("personalizations")
                .and_then(Value::as_array)
                .map(|a| a.iter().map(|p| (vs(p, "code"), vs(p, "name"))).collect())
                .unwrap_or_default(),
            attribution,
        }
    }

    /// Imiona/nicki do etykiet — po jednym na sztukę (jak `unitNames()` w etykieta/page.tsx):
    /// lista z API albo stara para pól (1 szt.); brak = pusty tekst.
    pub fn unit_names(&self) -> Vec<String> {
        let list: Vec<(String, String)> = if !self.personalizations.is_empty() {
            self.personalizations.clone()
        } else if self.personalized_code.is_some() || self.personalized_name.is_some() {
            vec![(self.personalized_code.clone().unwrap_or_default(), self.personalized_name.clone().unwrap_or_default())]
        } else {
            Vec::new()
        };
        let n = self.quantity.max(1).max(list.len());
        (0..n).map(|i| list.get(i).map(|p| p.1.clone()).unwrap_or_default()).collect()
    }

    /// Kraj dostawy; puste = Polska.
    pub fn country_code(&self) -> String {
        let c = self.country.trim().to_uppercase();
        if c.is_empty() { "PL".into() } else { c }
    }
}

// --- statusy -----------------------------------------------------------------------------

pub const FULFILLMENT: [(&str, &str); 6] = [
    ("unfulfilled", "Niezrealizowane"),
    ("in_progress", "W realizacji"),
    ("packing", "Pakujemy"),
    ("shipped", "Wysłane"),
    ("fulfilled", "Zrealizowane"),
    ("cancelled", "Anulowane"),
];

pub fn fulfillment_label(s: &str) -> String {
    FULFILLMENT.iter().find(|(k, _)| *k == s).map(|(_, l)| l.to_string()).unwrap_or_else(|| s.to_string())
}

pub fn fulfillment_tone(s: &str) -> Tone {
    match s {
        "in_progress" => Tone::Warning,
        // Etykieta wygenerowana, czeka na kuriera.
        "packing" => Tone::Accent,
        "shipped" => Tone::Info,
        "fulfilled" => Tone::Success,
        "cancelled" => Tone::Danger,
        _ => Tone::Neutral,
    }
}

pub fn payment_label(s: &str) -> String {
    match s {
        "paid" | "succeeded" => "Opłacone",
        "pending" | "requires_payment_method" | "requires_confirmation" => "Oczekuje",
        "cancelled" | "canceled" => "Anulowane",
        "failed" => "Nieudana",
        "processing" => "Przetwarzanie",
        "requires_action" => "Wymaga akcji",
        "refunded" => "Zwrócone",
        "partially_refunded" => "Częściowy zwrot",
        other => other,
    }
    .to_string()
}

pub fn payment_tone(s: &str) -> Tone {
    match s {
        "paid" | "succeeded" => Tone::Success,
        "pending" | "processing" | "requires_payment_method" | "requires_confirmation" | "requires_action" | "partially_refunded" => Tone::Warning,
        "cancelled" | "canceled" | "failed" | "refunded" => Tone::Danger,
        _ => Tone::Neutral,
    }
}

// --- Base Courier --------------------------------------------------------------------------

#[derive(Debug, Clone, Default)]
pub struct Receiver {
    pub name: String,
    pub email: String,
    pub phone: String,
    pub locker_code: String,
    pub street: String,
    pub postal: String,
    pub city: String,
    pub state: String,
}

#[derive(Debug, Clone, Default)]
pub struct Price {
    pub value: String,
    pub netto: String,
}

impl Price {
    fn from_value(v: &Value) -> Option<Price> {
        if !v.is_object() {
            return None;
        }
        Some(Price { value: vs(v, "value"), netto: vs(v, "netto") })
    }
}

#[derive(Debug, Clone, Default)]
pub struct Quote {
    pub code: String,
    pub name: String,
    pub price: Price,
}

#[derive(Debug, Clone, Default)]
pub struct PickupOpts {
    /// (klucz, opis)
    pub addresses: Vec<(String, String)>,
    pub min_date: String,
    pub default_date: String,
}

#[derive(Debug, Clone, Default)]
pub struct BcPreview {
    pub international: bool,
    pub country: String,
    pub receiver: Receiver,
    pub needs_state: bool,
    pub valuation: Option<Price>,
    pub quotes: Vec<Quote>,
    pub pickup: Option<PickupOpts>,
    pub needs_customs_docs: bool,
    pub customs_value: Option<f64>,
    pub customs_currency: String,
}

impl BcPreview {
    pub fn from_value(v: &Value) -> BcPreview {
        let r = v.get("receiver").cloned().unwrap_or(Value::Null);
        let quotes = v
            .get("quotes")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .map(|q| Quote {
                        code: vs(q, "courierCode"),
                        name: vs(q, "courierName"),
                        price: q.get("price").and_then(Price::from_value).unwrap_or_default(),
                    })
                    .collect()
            })
            .unwrap_or_default();
        let pickup = v.get("pickup").filter(|p| p.is_object()).map(|p| PickupOpts {
            addresses: p
                .get("addresses")
                .and_then(Value::as_array)
                .map(|a| a.iter().map(|x| (vs(x, "key"), vs(x, "label"))).collect())
                .unwrap_or_default(),
            min_date: vs(p, "minDate"),
            default_date: vs(p, "defaultDate"),
        });
        let cd = v.get("customsDefaults").filter(|c| c.is_object());
        BcPreview {
            international: vb(v, "international"),
            country: vs(v, "country"),
            receiver: Receiver {
                name: vs(&r, "name"),
                email: vs(&r, "email"),
                phone: vs(&r, "phone"),
                locker_code: vs(&r, "lockerCode"),
                street: vs(&r, "street"),
                postal: vs(&r, "postal"),
                city: vs(&r, "city"),
                state: vs(&r, "state"),
            },
            needs_state: vb(v, "needsState"),
            valuation: v.get("valuation").and_then(|x| x.get("price")).and_then(Price::from_value),
            quotes,
            pickup,
            needs_customs_docs: vb(v, "needsCustomsDocs"),
            customs_value: cd.map(|c| vf(c, "value")),
            customs_currency: cd.map(|c| vs(c, "currency")).unwrap_or_default(),
        }
    }
}

/// Edytowalne dane odbiorcy (przed nadaniem).
#[derive(Debug, Clone, Default)]
pub struct RecvEdit {
    pub name: String,
    pub phone: String,
    pub email: String,
    pub street: String,
    pub postal: String,
    pub city: String,
    pub state: String,
}

impl RecvEdit {
    pub fn from_receiver(r: &Receiver) -> RecvEdit {
        RecvEdit {
            name: r.name.clone(),
            phone: r.phone.clone(),
            email: r.email.clone(),
            street: r.street.clone(),
            postal: r.postal.clone(),
            city: r.city.clone(),
            state: r.state.clone(),
        }
    }

    pub fn phone_clean(&self) -> String {
        clean_phone(&self.phone)
    }

    /// Te same reguły co API Base Courier.
    pub fn error(&self, p: &BcPreview) -> String {
        let phone = self.phone_clean();
        if self.name.trim().is_empty() {
            return "Podaj imię i nazwisko odbiorcy.".into();
        }
        let digits = phone.strip_prefix('+').unwrap_or(&phone);
        if !(9..=15).contains(&digits.len()) || !digits.chars().all(|c| c.is_ascii_digit()) {
            return "Telefon odbiorcy: min. 9 cyfr, opcjonalny + tylko na początku (bez innych znaków).".into();
        }
        if !valid_email(self.email.trim()) {
            return "Nieprawidłowy e-mail odbiorcy.".into();
        }
        if p.international && (self.street.trim().is_empty() || self.postal.trim().is_empty() || self.city.trim().is_empty()) {
            return "Uzupełnij adres odbiorcy (ulica, kod pocztowy, miasto).".into();
        }
        let st = self.state.trim();
        if p.international && p.needs_state && !(st.chars().count() == 2 && st.chars().all(|c| c.is_ascii_alphabetic())) {
            return "Podaj 2-literowy kod stanu (USA: np. NY, CA, TX; Kanada: ON, QC…) — UPS go wymaga.".into();
        }
        String::new()
    }

    pub fn changed(&self, p: &BcPreview) -> bool {
        let o = &p.receiver;
        let same = |a: &str, b: &str| squash(a) == squash(b);
        !same(&self.name, &o.name)
            || self.phone_clean() != clean_phone(&o.phone)
            || !same(&self.email, &o.email)
            || (p.international
                && (!same(&self.street, &o.street) || !same(&self.postal, &o.postal) || !same(&self.city, &o.city) || !same(&self.state, &o.state)))
    }
}

fn squash(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn clean_phone(s: &str) -> String {
    s.chars().filter(|c| !c.is_whitespace() && !matches!(c, '-' | '(' | ')' | '.')).collect()
}

fn valid_email(s: &str) -> bool {
    if s.chars().any(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = s.split_once('@') else { return false };
    !local.is_empty() && !domain.contains('@') && domain.contains('.') && !domain.starts_with('.') && !domain.ends_with('.')
}

/// Zdarzenie śledzenia (InPost albo Base Courier).
#[derive(Debug, Clone, Default)]
pub struct TrackEvent {
    pub when: String,
    pub text: String,
}

#[derive(Debug, Clone, Default)]
pub struct TrackingInfo {
    pub courier: String,
    pub courier_name: String,
    pub status: String,
    pub target_machine: String,
    pub updated_at: Option<String>,
    pub events: Vec<TrackEvent>,
}

impl TrackingInfo {
    pub fn from_value(courier: &str, v: &Value) -> Option<TrackingInfo> {
        if !v.is_object() {
            return None;
        }
        let events = v
            .get("events")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .map(|e| {
                        let raw = vo(e, "datetime").or_else(|| vo(e, "eventTime")).unwrap_or_default();
                        let text = vo(e, "statusDesc").or_else(|| vo(e, "status")).unwrap_or_default();
                        TrackEvent { when: event_time(&raw), text }
                    })
                    .collect()
            })
            .unwrap_or_default();
        Some(TrackingInfo {
            courier: courier.to_string(),
            courier_name: vs(v, "courierName"),
            status: vs(v, "status"),
            target_machine: vs(v, "targetMachineId"),
            updated_at: vo(v, "updatedAt"),
            events,
        })
    }
}

/// Base Courier zwraca „YYYY-MM-DD HH:MM:SS” (czas lokalny), InPost — ISO.
fn event_time(raw: &str) -> String {
    if raw.is_empty() {
        return "—".into();
    }
    if let Ok(n) = chrono::NaiveDateTime::parse_from_str(raw, "%Y-%m-%d %H:%M:%S") {
        return n.format("%d.%m %H:%M").to_string();
    }
    if let Ok(d) = chrono::DateTime::parse_from_rfc3339(raw) {
        return d.with_timezone(&chrono::Local).format("%d.%m %H:%M").to_string();
    }
    raw.to_string()
}
