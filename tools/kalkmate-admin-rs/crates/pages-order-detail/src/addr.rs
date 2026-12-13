//! Rozbicie adresu i stanu/prowincji — port `website/src/lib/address.ts`.

#[derive(Debug, Default, Clone)]
pub struct SplitAddress {
    pub street: String,
    pub building: String,
    pub apartment: String,
}

const NUMBER_FIRST: [&str; 6] = ["US", "CA", "GB", "IE", "AU", "NZ"];
const UNIT_WORDS: [&str; 9] = ["apartment", "suite", "unit", "apt", "ste", "flat", "room", "rm", "#"];

fn is_sep(c: char) -> bool {
    c.is_whitespace() || c == ','
}

/// Wykrywa „, unit 5B-3” / „ #4” na końcu. Zwraca (reszta adresu, numer lokalu).
fn strip_unit(s: &str) -> Option<(String, String)> {
    let chars: Vec<char> = s.chars().collect();
    let n = chars.len();
    // początek ciągłego ogona [A-Za-z0-9-]
    let mut run = n;
    while run > 0 && (chars[run - 1].is_ascii_alphanumeric() || chars[run - 1] == '-') {
        run -= 1;
    }
    for id_start in run..n {
        if !chars[id_start].is_ascii_alphanumeric() {
            continue;
        }
        let id: String = chars[id_start..].iter().collect();
        let before: String = chars[..id_start].iter().collect();
        let mut b = before.trim_end().to_string();
        if let Some(x) = b.strip_suffix('.') {
            b = x.trim_end().to_string();
        }
        let lower = b.to_lowercase();
        for w in UNIT_WORDS {
            let Some(rest) = lower.strip_suffix(w) else { continue };
            // opcjonalna kropka po słowie kluczowym („apt.”)
            let rest_len = rest.chars().count();
            let head: String = b.chars().take(rest_len).collect();
            let sep_len = head.chars().rev().take_while(|c| is_sep(*c)).count();
            if sep_len == 0 {
                continue;
            }
            let prefix: String = head.chars().take(rest_len - sep_len).collect();
            if prefix.is_empty() {
                continue;
            }
            let prefix = prefix.trim_end_matches(is_sep).to_string();
            return Some((prefix, id));
        }
    }
    None
}

fn match_number_first(s: &str) -> Option<(String, String)> {
    let c: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < c.len() && c[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 {
        return None;
    }
    if i < c.len() && c[i].is_ascii_alphabetic() {
        i += 1;
    }
    if i + 1 < c.len() && c[i] == '-' && c[i + 1].is_ascii_digit() {
        let mut j = i + 1;
        while j < c.len() && c[j].is_ascii_digit() {
            j += 1;
        }
        if j < c.len() && c[j].is_ascii_alphabetic() {
            j += 1;
        }
        i = j;
    }
    let mut k = i;
    while k < c.len() && is_sep(c[k]) {
        k += 1;
    }
    if k == i || k >= c.len() {
        return None;
    }
    Some((c[..i].iter().collect(), c[k..].iter().collect::<String>().trim().to_string()))
}

/// `\d+[A-Za-z]?(\/\d+[A-Za-z]?)?` na całym tekście.
fn is_building(s: &str) -> bool {
    let c: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < c.len() && c[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 {
        return false;
    }
    if i < c.len() && c[i].is_ascii_alphabetic() {
        i += 1;
    }
    if i == c.len() {
        return true;
    }
    if c[i] != '/' {
        return false;
    }
    i += 1;
    let st = i;
    while i < c.len() && c[i].is_ascii_digit() {
        i += 1;
    }
    if i == st {
        return false;
    }
    if i < c.len() && c[i].is_ascii_alphabetic() {
        i += 1;
    }
    i == c.len()
}

fn match_number_last(s: &str) -> Option<(String, String)> {
    let c: Vec<char> = s.chars().collect();
    for i in 0..c.len() {
        if !is_sep(c[i]) {
            continue;
        }
        let mut k = i;
        while k < c.len() && is_sep(c[k]) {
            k += 1;
        }
        let rest: String = c[k..].iter().collect();
        if k < c.len() && is_building(&rest) {
            let street: String = c[..i].iter().collect();
            return Some((street, rest));
        }
    }
    None
}

pub fn split_address(full: &str, country: &str) -> SplitAddress {
    let mut s = full.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.is_empty() {
        return SplitAddress::default();
    }
    let mut apartment = String::new();
    if let Some((rest, unit)) = strip_unit(&s) {
        if !rest.is_empty() {
            apartment = unit;
            s = rest;
        }
    }
    let c = country.to_uppercase();
    if NUMBER_FIRST.contains(&c.as_str()) || c == "OTHER" {
        if let Some((building, street)) = match_number_first(&s) {
            return SplitAddress { street, building, apartment };
        }
    }
    if let Some((street, building)) = match_number_last(&s) {
        if !street.trim().is_empty() {
            return SplitAddress { street: street.trim().to_string(), building, apartment };
        }
    }
    SplitAddress { street: s, building: String::new(), apartment }
}

// --- stan / prowincja ---------------------------------------------------------------------

const US_STATES: [(&str, &str); 51] = [
    ("alabama", "AL"), ("alaska", "AK"), ("arizona", "AZ"), ("arkansas", "AR"), ("california", "CA"), ("colorado", "CO"),
    ("connecticut", "CT"), ("delaware", "DE"), ("district of columbia", "DC"), ("florida", "FL"), ("georgia", "GA"),
    ("hawaii", "HI"), ("idaho", "ID"), ("illinois", "IL"), ("indiana", "IN"), ("iowa", "IA"), ("kansas", "KS"),
    ("kentucky", "KY"), ("louisiana", "LA"), ("maine", "ME"), ("maryland", "MD"), ("massachusetts", "MA"),
    ("michigan", "MI"), ("minnesota", "MN"), ("mississippi", "MS"), ("missouri", "MO"), ("montana", "MT"),
    ("nebraska", "NE"), ("nevada", "NV"), ("new hampshire", "NH"), ("new jersey", "NJ"), ("new mexico", "NM"),
    ("new york", "NY"), ("north carolina", "NC"), ("north dakota", "ND"), ("ohio", "OH"), ("oklahoma", "OK"),
    ("oregon", "OR"), ("pennsylvania", "PA"), ("rhode island", "RI"), ("south carolina", "SC"), ("south dakota", "SD"),
    ("tennessee", "TN"), ("texas", "TX"), ("utah", "UT"), ("vermont", "VT"), ("virginia", "VA"), ("washington", "WA"),
    ("west virginia", "WV"), ("wisconsin", "WI"), ("wyoming", "WY"),
];

const CA_PROVINCES: [(&str, &str); 13] = [
    ("alberta", "AB"), ("british columbia", "BC"), ("manitoba", "MB"), ("new brunswick", "NB"),
    ("newfoundland and labrador", "NL"), ("nova scotia", "NS"), ("ontario", "ON"), ("prince edward island", "PE"),
    ("quebec", "QC"), ("saskatchewan", "SK"), ("northwest territories", "NT"), ("nunavut", "NU"), ("yukon", "YT"),
];

fn state_table(country: &str) -> Option<&'static [(&'static str, &'static str)]> {
    let c = country.trim().to_uppercase();
    let c = if c == "OTHER" { "US".to_string() } else { c };
    match c.as_str() {
        "US" => Some(&US_STATES),
        "CA" => Some(&CA_PROVINCES),
        _ => None,
    }
}

/// Kraje, w których UPS wymaga kodu stanu/prowincji (USA, Kanada).
pub fn needs_state_code(country: &str) -> bool {
    state_table(country).is_some()
}

/// „New York, new york” -> („New York”, „NY”); „Austin TX” -> („Austin”, „TX”).
pub fn split_city_state(city: &str, country: &str) -> (String, String) {
    let raw = city.trim().to_string();
    let Some(table) = state_table(country) else { return (raw, String::new()) };
    if raw.is_empty() {
        return (raw, String::new());
    }
    let no_dot = raw.strip_suffix('.').unwrap_or(&raw);
    let chars: Vec<char> = no_dot.chars().collect();
    if chars.len() > 3 {
        let code: String = chars[chars.len() - 2..].iter().collect();
        let sep_before = is_sep(chars[chars.len() - 3]);
        if sep_before && code.chars().all(|c| c.is_ascii_alphabetic()) && table.iter().any(|(_, c)| *c == code.to_uppercase()) {
            let prefix: String = chars[..chars.len() - 2].iter().collect();
            let prefix = prefix.trim().trim_end_matches(is_sep).to_string();
            if !prefix.is_empty() {
                return (prefix, code.to_uppercase());
            }
        }
    }
    let lower = raw.to_lowercase();
    if lower.len() == raw.len() {
        let mut sorted: Vec<&(&str, &str)> = table.iter().collect();
        sorted.sort_by_key(|(n, _)| std::cmp::Reverse(n.len()));
        for (name, code) in sorted {
            if lower.ends_with(name) {
                let before = raw[..raw.len() - name.len()].trim_end_matches(is_sep).trim().to_string();
                if !before.is_empty() {
                    return (before, code.to_string());
                }
            }
        }
    }
    (raw, String::new())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits() {
        let a = split_address("217 Manhattan Avenue, unit 5B-3", "US");
        assert_eq!((a.street.as_str(), a.building.as_str(), a.apartment.as_str()), ("Manhattan Avenue", "217", "5B-3"));
        let a = split_address("Marszalkowska 1/2", "PL");
        assert_eq!((a.street.as_str(), a.building.as_str()), ("Marszalkowska", "1/2"));
        let a = split_address("Musterstrasse 12a", "DE");
        assert_eq!((a.street.as_str(), a.building.as_str()), ("Musterstrasse", "12a"));
        let a = split_address("Main St #5B", "US");
        assert_eq!(a.apartment, "5B");
    }

    #[test]
    fn states() {
        assert_eq!(split_city_state("New York, new york", "US"), ("New York".into(), "NY".into()));
        assert_eq!(split_city_state("Austin TX", "US"), ("Austin".into(), "TX".into()));
        assert_eq!(split_city_state("New York", "US"), ("New York".into(), String::new()));
        assert_eq!(split_city_state("Berlin", "DE"), ("Berlin".into(), String::new()));
    }
}
