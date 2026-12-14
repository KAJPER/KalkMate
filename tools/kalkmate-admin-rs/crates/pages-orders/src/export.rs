//! Eksport zaznaczonych zamówień: CSV (Excel PL) i lista kompletacji A4 (HTML).

use crate::model::Order;

/// Komórka CSV dla Excela PL. Dane klienta (imię, adres) są niezaufane: wartość
/// wyglądająca na formułę dostaje apostrof z przodu (Excel pokaże ją jako tekst).
fn csv_cell(v: &str) -> String {
    let v = if looks_like_formula(v) { format!("'{v}") } else { v.to_string() };
    if v.contains(['"', ';', '\n', '\r']) { format!("\"{}\"", v.replace('"', "\"\"")) } else { v }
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


fn amount_pl(cents: i64) -> String {
    format!("{}{},{:02}", if cents < 0 { "-" } else { "" }, cents.abs() / 100, cents.abs() % 100)
}

/// Średniki + BOM, polskie nagłówki — jak w WWW.
pub fn csv(orders: &[Order]) -> String {
    let head = [
        "Numer", "Data", "Klient", "E-mail", "Telefon", "Kraj", "Paczkomat", "Adres", "Kwota", "Waluta", "Płatność", "Realizacja", "Nr przesyłki", "Kod AI",
        "Imię na etykietę",
    ];
    let mut out = String::from("\u{feff}");
    out.push_str(&head.join(";"));
    for o in orders {
        let date = chrono::DateTime::from_timestamp(o.created, 0).map(|d| d.format("%Y-%m-%d %H:%M").to_string()).unwrap_or_default();
        let currency = if o.currency.is_empty() { "PLN".to_string() } else { o.currency.to_uppercase() };
        let cells = [
            o.order_number.clone(),
            date,
            o.customer_name.clone(),
            o.customer_email.clone(),
            o.customer_phone.clone(),
            o.customer_country.clone(),
            o.pickup_point.clone(),
            o.customer_address.clone(),
            amount_pl(o.amount),
            currency,
            o.status.clone(),
            o.fulfillment_status.clone(),
            o.tracking_number.clone(),
            o.personalized_code.clone().unwrap_or_default(),
            o.personalized_name.clone().unwrap_or_default(),
        ];
        out.push('\n');
        out.push_str(&cells.iter().map(|c| csv_cell(c)).collect::<Vec<_>>().join(";"));
    }
    out
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

fn dash(s: Option<&str>) -> String {
    match s {
        Some(v) if !v.is_empty() => esc(v),
        _ => "—".into(),
    }
}

/// Lista kompletacji do druku (A4) — odpowiednik `/admin/orders/packing`.
pub fn packing_html(orders: &[Order]) -> String {
    let now = chrono::Local::now().format("%d.%m.%Y, %H:%M");
    let mut rows = String::new();
    for o in orders {
        let date = chrono::DateTime::from_timestamp(o.created, 0)
            .map(|d| d.with_timezone(&chrono::Local).format("%d.%m.%Y").to_string())
            .unwrap_or_default();
        let delivery = if o.pickup_point.is_empty() {
            format!("<b>{}</b> · {}", esc(&o.customer_country), esc(&o.customer_address))
        } else {
            format!("<b>Paczkomat {}</b><br>{}", esc(&o.pickup_point), esc(&o.pickup_point_address))
        };
        rows.push_str(&format!(
            "<tr><td class=\"num\">{num}<div class=\"sub\">{date}</div></td>\
             <td>{name}<div class=\"sub\">{phone}</div></td>\
             <td class=\"small\">{delivery}</td>\
             <td class=\"code\">{code}</td>\
             <td class=\"pname\">{pname}</td>\
             <td class=\"small chk\"><span class=\"box\"></span>kod wgrany<br><span class=\"box\"></span>etykieta z imieniem<br><span class=\"box\"></span>test + spakowane</td></tr>\n",
            num = esc(&o.order_number),
            name = esc(&o.customer_name),
            phone = esc(&o.customer_phone),
            code = dash(o.personalized_code.as_deref()),
            pname = dash(o.personalized_name.as_deref()),
        ));
    }
    format!(
        "<!doctype html><html lang=\"pl\"><head><meta charset=\"utf-8\"><title>Lista kompletacji — KalkMate</title><style>\
         @page {{ size: A4; margin: 12mm; }}\
         body {{ font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; margin: 24px; font-size: 14px; }}\
         h1 {{ font-size: 20px; margin: 0 0 4px; }} .meta {{ color: #555; font-size: 13px; margin-bottom: 16px; }}\
         table {{ width: 100%; border-collapse: collapse; }}\
         th {{ text-align: left; border-bottom: 2px solid #000; padding: 6px 8px 6px 0; }}\
         td {{ border-bottom: 1px solid #999; padding: 8px 8px 8px 0; vertical-align: top; }}\
         tr {{ break-inside: avoid; }}\
         .num {{ font-family: Consolas, monospace; font-weight: bold; white-space: nowrap; }}\
         .sub {{ font-family: Arial, sans-serif; font-weight: normal; font-size: 12px; color: #555; }}\
         .small {{ font-size: 12px; }} .code {{ font-family: Consolas, monospace; font-size: 18px; font-weight: bold; }}\
         .pname {{ font-weight: bold; }} .chk {{ line-height: 1.9; white-space: nowrap; }}\
         .box {{ display: inline-block; width: 13px; height: 13px; border: 2px solid #000; vertical-align: middle; margin-right: 6px; }}\
         .bar {{ margin-bottom: 14px; }} button {{ padding: 8px 16px; font-size: 14px; cursor: pointer; }}\
         @media print {{ .bar {{ display: none; }} body {{ margin: 0; }} }}\
         </style></head><body>\
         <div class=\"bar\"><button onclick=\"window.print()\">Drukuj</button></div>\
         <h1>Lista kompletacji — KalkMate</h1><div class=\"meta\">{now} · {n} zamówień</div>\
         <table><thead><tr><th>Zamówienie</th><th>Klient</th><th>Dostawa</th><th>Kod AI</th><th>Imię na etykietę</th><th>Kontrola</th></tr></thead>\
         <tbody>\n{rows}</tbody></table></body></html>",
        n = orders.len(),
    )
}

#[cfg(test)]
mod csv_tests {
    use super::csv_cell;

    #[test]
    fn formuly_neutralizowane() {
        assert_eq!(csv_cell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
        assert_eq!(csv_cell("@SUM(A1)"), "'@SUM(A1)");
        assert_eq!(csv_cell("+48 600 100 200"), "+48 600 100 200");
        assert_eq!(csv_cell("-cmd|' /C calc'!A0"), "'-cmd|' /C calc'!A0");
        assert_eq!(csv_cell("Jan Kowalski"), "Jan Kowalski");
    }
}
