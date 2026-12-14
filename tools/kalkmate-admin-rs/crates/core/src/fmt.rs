//! Formatowanie kwot, dat i liczb tak jak w panelu WWW.

use chrono::{DateTime, Local, TimeZone, Utc};
use serde_json::Value;

/// Kwota z groszy/centów w walucie zamówienia: `699,00 zł`, `204,00 €`.
pub fn money(cents: i64, currency: &str) -> String {
    let neg = cents < 0;
    let c = cents.unsigned_abs();
    let whole = c / 100;
    let frac = c % 100;
    let mut s = String::new();
    let digits = whole.to_string();
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            s.push('\u{a0}');
        }
        s.push(ch);
    }
    let sym = match currency.to_ascii_lowercase().as_str() {
        "pln" | "" => "zł".to_string(),
        "eur" => "€".to_string(),
        "usd" => "$".to_string(),
        other => other.to_uppercase(),
    };
    format!("{}{s},{frac:02}\u{a0}{sym}", if neg { "-" } else { "" })
}

/// Data i godzina z wartości z API: liczba ms, sekundy albo tekst ISO.
pub fn datetime(v: &Value) -> String {
    parse_dt(v).map(|d| d.format("%d.%m.%Y, %H:%M").to_string()).unwrap_or_else(|| "—".into())
}

pub fn date(v: &Value) -> String {
    parse_dt(v).map(|d| d.format("%d.%m.%Y").to_string()).unwrap_or_else(|| "—".into())
}

/// „5 min temu”, „wczoraj”…
pub fn relative(v: &Value) -> String {
    let Some(d) = parse_dt(v) else { return "—".into() };
    let secs = (Local::now() - d).num_seconds();
    match secs {
        s if s < 60 => "przed chwilą".into(),
        s if s < 3600 => format!("{} min temu", s / 60),
        s if s < 86_400 => format!("{} godz. temu", s / 3600),
        s if s < 172_800 => "wczoraj".into(),
        s if s < 30 * 86_400 => format!("{} dni temu", s / 86_400),
        _ => d.format("%d.%m.%Y").to_string(),
    }
}

pub fn parse_dt(v: &Value) -> Option<DateTime<Local>> {
    match v {
        Value::Number(n) => {
            let x = n.as_f64()?;
            let ms = if x > 1e11 { x as i64 } else { (x * 1000.0) as i64 };
            Some(Utc.timestamp_millis_opt(ms).single()?.with_timezone(&Local))
        }
        Value::String(s) => {
            if let Ok(d) = DateTime::parse_from_rfc3339(s) {
                return Some(d.with_timezone(&Local));
            }
            if let Ok(n) = s.parse::<i64>() {
                return parse_dt(&Value::from(n));
            }
            chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S")
                .ok()
                .map(|n| Utc.from_utc_datetime(&n).with_timezone(&Local))
        }
        _ => None,
    }
}

/// Liczba z separatorem tysięcy: `12 345`.
pub fn int(n: i64) -> String {
    let neg = n < 0;
    let digits = n.unsigned_abs().to_string();
    let mut s = String::new();
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            s.push('\u{a0}');
        }
        s.push(ch);
    }
    if neg { format!("-{s}") } else { s }
}

/// Rozmiar pliku: `1,4 MB`.
pub fn bytes(n: u64) -> String {
    const U: [&str; 4] = ["B", "KB", "MB", "GB"];
    let mut v = n as f64;
    let mut i = 0;
    while v >= 1024.0 && i < U.len() - 1 {
        v /= 1024.0;
        i += 1;
    }
    if i == 0 { format!("{n} B") } else { format!("{v:.1} {}", U[i]).replace('.', ",") }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn formats() {
        assert_eq!(money(69900, "pln"), "699,00\u{a0}zł");
        assert_eq!(money(20400, "EUR"), "204,00\u{a0}€");
        assert_eq!(money(123456789, "pln"), "1\u{a0}234\u{a0}567,89\u{a0}zł");
        assert_eq!(int(12345), "12\u{a0}345");
        assert_eq!(bytes(1536), "1,5 KB");
    }
}
