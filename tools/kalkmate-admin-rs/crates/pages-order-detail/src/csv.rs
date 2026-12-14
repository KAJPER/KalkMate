//! Eksport CSV do importu zamówień w panelu kuriera (40 kolumn — 1:1 jak w WWW).

use crate::addr::{split_address, split_city_state};
use crate::model::{clean_phone, Order, RecvEdit};

const HEADERS: [&str; 40] = [
    "rodzaj przesylki", "dlugosc", "szerokosc", "wysokosc", "waga", "ksztalt i rodzaj opakowania", "zawartosc przesylki",
    "sposob nadania", "sposob doreczenia", "imie i nazwisko odbiorcy", "nazwa firmy odbiorcy", "ulica odbiorcy",
    "numer budynku odbiorcy", "numer mieszkania odbiorcy", "kraj odbiorcy", "kod pocztowy odbiorcy", "miasto odbiorcy",
    "adres e-mail odbiorcy", "numer telefonu odbiorcy", "kurier", "imie i nazwisko nadawcy", "nazwa firmy nadawcy",
    "ulica nadawcy", "numer budynku nadawcy", "numer mieszkania nadawcy", "kod pocztowy nadawcy", "miasto nadawcy",
    "adres e-mail nadawcy", "numer telefonu nadawcy", "data odbioru", "godzina odbioru od", "godzina odbioru do",
    "kod punktu odbioru", "ubezpieczenie", "pobranie", "paczka w weekend", "ostroznie", "wniesienie",
    "wniesienie i rozpakowanie", "zwrot palet",
];

/// Pole CSV do importu w panelu kuriera. Dane klienta są niezaufane: znaki, od
/// których Excel zaczyna formułę, są usuwane z początku (apostrof zepsułby import).
fn field(v: &str) -> String {
    let mut v = v.to_string();
    while looks_like_formula(&v) {
        v.remove(0);
    }
    if v.contains([';', '"', '\n', '\r']) { format!("\"{}\"", v.replace('"', "\"\"")) } else { v }
}

/// Czy komórka zostałaby potraktowana przez Excela jako formuła (CSV injection)?
/// `+48 600…` (telefon) i `-5` to liczby — nie formuły.
fn looks_like_formula(v: &str) -> bool {
    match v.chars().next() {
        Some('=' | '@' | '\t' | '\r') => true,
        Some('+' | '-') => !v[1..].chars().all(|c| c.is_ascii_digit() || c == ' ' || c == ',' || c == '.'),
        _ => false,
    }
}


/// Nazwa pliku: `furgonetka-<ostatnie 8 znaków id>.csv`.
pub fn file_name(order: &Order) -> String {
    let n = order.id.chars().count();
    let tail: String = order.id.chars().skip(n.saturating_sub(8)).collect();
    format!("furgonetka-{tail}.csv")
}

/// Dane odbiorcy: poprawione w edytorze Base Courier (jeśli otwarty), inaczej z zamówienia.
pub fn build(order: &Order, edited: Option<&RecvEdit>) -> String {
    let country = order.country_code();
    let r = edited.cloned().unwrap_or_else(|| RecvEdit {
        name: order.customer_name.clone(),
        phone: order.customer_phone.clone(),
        email: order.customer_email.clone(),
        street: order.street.clone(),
        postal: order.postcode.clone(),
        city: order.city.clone(),
        state: String::new(),
    });
    let addr = split_address(&r.street, &country);
    let (city, _) = split_city_state(&r.city, &country);
    let locker = !order.pickup_point.is_empty();
    let s = |x: &str| x.to_string();
    let row: Vec<String> = vec![
        s("paczka"), s("18"), s("12"), s("4"), s("1"), s("standardowa"), s("Kalkulator elektroniczny"),
        s("dostarcze przesylke do punktu"),
        s(if locker { "punkt odbioru" } else { "kurier" }),
        r.name.clone(), String::new(), addr.street, addr.building, addr.apartment, country, r.postal.clone(), city,
        r.email.clone(), clean_phone(&r.phone), s(if locker { "paczkomaty" } else { "" }),
        s("Kacper Popko"), s("KAJPA Kacper Popko"), s("ul. Zastawie I"), s("37"), String::new(), s("16-070"), s("Choroszcz"),
        s("kacper@kajpa.pl"), s("600580888"), String::new(), String::new(), String::new(),
        if locker { order.pickup_point.clone() } else { String::new() },
        String::new(), String::new(), String::new(), String::new(), String::new(), String::new(), String::new(),
    ];
    debug_assert_eq!(row.len(), HEADERS.len());
    let head = HEADERS.iter().map(|h| field(h)).collect::<Vec<_>>().join(";");
    let body = row.iter().map(|v| field(v)).collect::<Vec<_>>().join(";");
    // Bez BOM — szablon platformy go nie toleruje.
    format!("{head}\r\n{body}")
}
