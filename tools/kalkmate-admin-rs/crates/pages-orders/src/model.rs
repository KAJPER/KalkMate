//! Typy odpowiedzi API zamówień i mapowanie statusów na odznaki.

use kalkmate_core::serde::{Deserialize, Deserializer};
use kalkmate_core::serde_json::Value;
use kalkmate_core::Tone;

fn de_str<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::String(s) => s,
        Value::Null => String::new(),
        other => other.to_string(),
    })
}

fn de_opt<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::Null => None,
        Value::String(s) if s.is_empty() => None,
        Value::String(s) => Some(s),
        other => Some(other.to_string()),
    })
}

fn de_i64<'de, D: Deserializer<'de>>(d: D) -> Result<i64, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::Number(n) => n.as_i64().or_else(|| n.as_f64().map(|f| f.round() as i64)).unwrap_or(0),
        Value::String(s) => s.trim().parse::<f64>().map(|f| f.round() as i64).unwrap_or(0),
        _ => 0,
    })
}

fn de_opt_i64<'de, D: Deserializer<'de>>(d: D) -> Result<Option<i64>, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::Number(n) => n.as_i64().or_else(|| n.as_f64().map(|f| f.round() as i64)),
        Value::String(s) => s.trim().parse::<f64>().ok().map(|f| f.round() as i64),
        _ => None,
    })
}

#[derive(Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
pub struct Order {
    #[serde(default, deserialize_with = "de_str")]
    pub id: String,
    #[serde(default, deserialize_with = "de_str")]
    pub order_number: String,
    #[serde(default, deserialize_with = "de_i64")]
    pub amount: i64,
    #[serde(default, deserialize_with = "de_str")]
    pub currency: String,
    #[serde(default, deserialize_with = "de_str")]
    pub status: String,
    #[serde(default, deserialize_with = "de_i64")]
    pub created: i64,
    #[serde(default, deserialize_with = "de_str")]
    pub customer_name: String,
    #[serde(default, deserialize_with = "de_str")]
    pub customer_email: String,
    #[serde(default, deserialize_with = "de_str")]
    pub customer_phone: String,
    #[serde(default, deserialize_with = "de_str")]
    pub customer_country: String,
    #[serde(default, deserialize_with = "de_str")]
    pub customer_address: String,
    #[serde(default, deserialize_with = "de_str")]
    pub pickup_point: String,
    #[serde(default, deserialize_with = "de_str")]
    pub pickup_point_address: String,
    #[serde(default, deserialize_with = "de_str")]
    pub fulfillment_status: String,
    #[serde(default, deserialize_with = "de_str")]
    pub tracking_number: String,
    #[serde(default, deserialize_with = "de_opt")]
    pub personalized_code: Option<String>,
    #[serde(default, deserialize_with = "de_opt")]
    pub personalized_name: Option<String>,
    #[serde(default)]
    pub has_shipment: bool,
    /// Nadanie Base Courier w toku / niepewne — nie nadawać ponownie z listy.
    #[serde(default)]
    pub shipment_uncertain: bool,
    /// Unix (s) opłacenia; `None` dla starych zamówień bez `paidAt` (i nieopłaconych).
    #[serde(default, deserialize_with = "de_opt_i64")]
    pub paid_at: Option<i64>,
    #[serde(default, deserialize_with = "de_str")]
    pub admin_notes: String,
    /// Liczba sztuk (0 = brak pola w starszym API → traktuj jak 1).
    #[serde(default, deserialize_with = "de_i64")]
    pub quantity: i64,
    #[serde(default)]
    pub personalizations: Vec<Unit>,
    /// Unix (s) cichego oznaczenia „Zrobione — zostało wysłać” (bez maila, bez zmiany statusu);
    /// `None` = nieoznaczone albo starszy serwer bez tego pola.
    #[serde(default, deserialize_with = "de_opt_i64")]
    pub ready_to_ship_at: Option<i64>,
}

// Ręczne `Debug`: kody AI (personalizacje) nie mogą wyciec przez `{:?}` do logów.
impl std::fmt::Debug for Order {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Order")
            .field("id", &self.id)
            .field("order_number", &self.order_number)
            .field("fulfillment_status", &self.fulfillment_status)
            .field("quantity", &self.quantity)
            .field("ready_to_ship_at", &self.ready_to_ship_at)
            .finish_non_exhaustive()
    }
}

/// Personalizacja jednej sztuki (kod AI + imię na etykietę).
#[derive(Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
pub struct Unit {
    #[serde(default, deserialize_with = "de_str")]
    pub code: String,
    #[serde(default, deserialize_with = "de_str")]
    pub name: String,
}

impl std::fmt::Debug for Unit {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Unit").field("code", &"••••").field("name", &self.name).finish()
    }
}

impl Order {
    /// Kwalifikuje się do hurtowego nadania InPost (jak w WWW).
    pub fn can_ship_inpost(&self) -> bool {
        let country = if self.customer_country.is_empty() { "PL" } else { self.customer_country.as_str() };
        self.status == "succeeded" && !self.has_shipment && country.eq_ignore_ascii_case("PL") && !self.pickup_point.is_empty()
    }

    /// Oznaczone „Zrobione — zostało wysłać”.
    pub fn is_ready(&self) -> bool {
        self.ready_to_ship_at.is_some()
    }
}

#[derive(Debug, Clone, Copy, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
pub struct Counts {
    pub to_ship: Option<i64>,
    pub unpaid: Option<i64>,
    pub packing: Option<i64>,
    pub shipped: Option<i64>,
    pub all: Option<i64>,
}

impl Counts {
    pub fn get(&self, v: View) -> Option<i64> {
        match v {
            View::ToShip => self.to_ship,
            View::Unpaid => self.unpaid,
            View::Packing => self.packing,
            View::Shipped => self.shipped,
            View::All => self.all,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
pub struct ListResponse {
    #[serde(default)]
    pub orders: Vec<Order>,
    #[serde(default)]
    pub counts: Counts,
    #[serde(default)]
    pub has_more: bool,
    #[serde(default, deserialize_with = "de_i64")]
    pub next_offset: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum View {
    ToShip,
    Unpaid,
    Packing,
    Shipped,
    All,
}

impl View {
    pub const ALL: [View; 5] = [View::ToShip, View::Unpaid, View::Packing, View::Shipped, View::All];

    pub fn key(self) -> &'static str {
        match self {
            View::ToShip => "to_ship",
            View::Unpaid => "unpaid",
            View::Packing => "packing",
            View::Shipped => "shipped",
            View::All => "all",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            View::ToShip => "Do wysłania",
            View::Unpaid => "Nieopłacone",
            View::Packing => "Pakujemy",
            View::Shipped => "W drodze",
            View::All => "Wszystkie",
        }
    }
}

pub fn payment_badge(status: &str) -> (String, Tone) {
    let (t, tone) = match status {
        "paid" | "succeeded" => ("Opłacone", Tone::Success),
        "pending" | "requires_payment_method" | "requires_confirmation" => ("Oczekuje", Tone::Warning),
        "processing" => ("Przetwarzanie", Tone::Warning),
        "requires_action" => ("Wymaga akcji", Tone::Warning),
        "cancelled" | "canceled" => ("Anulowane", Tone::Danger),
        "failed" => ("Nieudana", Tone::Danger),
        "refunded" => ("Zwrócone", Tone::Danger),
        "partially_refunded" => ("Częściowy zwrot", Tone::Warning),
        other => return (if other.is_empty() { "—".into() } else { other.to_string() }, Tone::Neutral),
    };
    (t.into(), tone)
}

pub fn fulfillment_badge(status: &str) -> (String, Tone) {
    let (t, tone) = match status {
        "unfulfilled" => ("Niezrealizowane", Tone::Neutral),
        "in_progress" => ("W realizacji", Tone::Info),
        // Etykieta wygenerowana, czeka na kuriera — bursztynowy (Warning).
        "packing" => ("Pakujemy", Tone::Warning),
        "shipped" => ("Wysłane", Tone::Success),
        "fulfilled" => ("Zrealizowane", Tone::Success),
        "cancelled" => ("Anulowane", Tone::Danger),
        other => return (if other.is_empty() { "—".into() } else { other.to_string() }, Tone::Neutral),
    };
    (t.into(), tone)
}

#[cfg(test)]
mod tests {
    use super::*;
    use kalkmate_core::serde_json::{self, json};

    #[test]
    fn ready_flag_defaults_to_none_on_old_server() {
        let o: Order = serde_json::from_value(json!({"id": "a", "order_number": "KM-1"})).unwrap();
        assert_eq!(o.ready_to_ship_at, None);
        assert!(!o.is_ready());
        let o: Order = serde_json::from_value(json!({"id": "a", "ready_to_ship_at": 1_700_000_000})).unwrap();
        assert_eq!(o.ready_to_ship_at, Some(1_700_000_000));
        let o: Order = serde_json::from_value(json!({"id": "a", "ready_to_ship_at": null})).unwrap();
        assert!(!o.is_ready());
    }

    #[test]
    fn debug_masks_codes() {
        let o: Order = serde_json::from_value(json!({
            "id": "a", "personalized_code": "9876", "personalizations": [{"code": "9876", "name": "Jan"}]
        }))
        .unwrap();
        assert!(!format!("{o:?}").contains("9876"));
        assert!(!format!("{:?}", o.personalizations[0]).contains("9876"));
    }
}
