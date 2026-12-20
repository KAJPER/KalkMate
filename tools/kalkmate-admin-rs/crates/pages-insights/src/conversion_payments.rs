//! Sekcja „Płatności i odzyskiwanie” na zakładce Konwersja: co dzieje się między startem płatności
//! a opłaceniem, ile odzyskują przypomnienia (P24 / Stripe) i skąd przychodzą płatności
//! (kampanie, maile automatyczne, kanały).
//! API: pole `payments` i `paymentsBySource` w GET /api/admin/conversion?days=…
//! (website/src/lib/paymentRecovery.ts, website/src/lib/conversion.ts).

use kalkmate_core::egui::{self, RichText, Ui};
use kalkmate_core::egui_extras::Column;
use kalkmate_core::serde::Deserialize;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Tone};

use crate::common::dec;

// --- typy odpowiedzi -----------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
pub struct Money {
    pln: i64,
    eur: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
pub struct ProviderRow {
    provider: String,
    label: String,
    payment_starts: i64,
    orders_created: i64,
    paid: i64,
    paid_without_reminder: i64,
    abandoned: i64,
    reminders_sent: i64,
    recovered: i64,
    recovered_revenue: Money,
    auto_settled: i64,
    start_to_paid_pct: Option<f64>,
    abandon_pct: Option<f64>,
    recovery_pct: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
pub struct ReturnRow {
    provider: String,
    paid: i64,
    pending: i64,
    failed: i64,
    total: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
pub struct Coupons {
    issued: i64,
    used: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
pub struct Payments {
    days: u32,
    providers: Vec<ProviderRow>,
    total: ProviderRow,
    returns: Vec<ReturnRow>,
    reminder_coupons: Coupons,
    p24_median_minutes_to_pay: Option<f64>,
    stripe_retention_days: u32,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
pub struct PaySource {
    key: String,
    kind: String,
    channel: String,
    payment_start: i64,
    payment_start_p24: i64,
    payment_start_stripe: i64,
    paid: i64,
    revenue_pln: i64,
    revenue_eur: i64,
    start_to_paid: Option<f64>,
}

// --- formatowanie ----------------------------------------------------------------------------------

fn pct_text(v: Option<f64>) -> String {
    v.map(|v| format!("{}%", dec(v, 1))).unwrap_or_else(|| "—".into())
}

/// „1 234,00 zł + 56,00 €” (pomija zerowe waluty; same zera = „—”).
pub(crate) fn money_text(pln: i64, eur: i64) -> String {
    match (pln != 0, eur != 0) {
        (true, true) => format!("{} + {}", fmt::money(pln, "pln"), fmt::money(eur, "eur")),
        (true, false) => fmt::money(pln, "pln"),
        (false, true) => fmt::money(eur, "eur"),
        (false, false) => "—".into(),
    }
}

fn provider_label(key: &str) -> &str {
    match key {
        "p24" => "Przelewy24",
        "stripe" => "Stripe",
        "all" => "Łącznie",
        other => other,
    }
}

fn kind_badge(kind: &str) -> (&'static str, Tone) {
    match kind {
        "flow" => ("mail automatyczny", Tone::Success),
        "campaign" => ("kampania", Tone::Accent),
        _ => ("kanał", Tone::Neutral),
    }
}

fn channel_label(key: &str) -> &str {
    match key {
        "search" => "Wyszukiwarka",
        "paid" => "Reklamy płatne",
        "social" => "Social media",
        "email" => "E-mail",
        "ai" => "Asystenci AI",
        "referral" => "Strony polecające",
        "direct" => "Wejście bezpośrednie",
        "unknown" => "Nieznane",
        other => other,
    }
}

fn info(ui: &mut Ui, tip: &str) {
    ui::icon_button(ui, icons::INFO, tip);
}

const TIP: &str = "Kohorta: zamówienia P24 i próby Stripe UTWORZONE w okresie (opłacone mogą być później).\n\
Odzyskane = opłacone po wysłaniu przypomnienia (P24: „dokończ płatność”, Stripe: przypomnienie / kod −5%).\n\
Porzucone = P24: zamówienie nieopłacone; Stripe: próba bez wpłaty (bez prób zastąpionych nowszą).\n\
Domknięte automatycznie = cron znalazł wpłatę w API P24, bo webhook nie dotarł.\n\
Rozpoczęte płatności to anonimowe zdarzenia (każde kliknięcie „zapłać”), więc start → opłacone bywa niższe niż odsetek zamówień.";

// --- widok -------------------------------------------------------------------------------------------

pub(crate) fn payments_section(ui: &mut Ui, pm: &Payments) {
    let p = pal(ui);
    ui.horizontal(|ui| {
        ui.label(theme::h2("Płatności i odzyskiwanie").color(p.text));
        info(ui, TIP);
    });
    let t = &pm.total;
    ui::columns(ui, 5, |c| {
        ui::stat(&mut c[0], "Rozpoczęte płatności", &fmt::int(t.payment_starts), &format!("→ opłacone {}", pct_text(t.start_to_paid_pct)), Tone::Neutral);
        ui::stat(&mut c[1], "Opłacone", &fmt::int(t.paid), &format!("{} bez przypomnienia", fmt::int(t.paid_without_reminder)), Tone::Success);
        ui::stat(&mut c[2], "Porzucone", &fmt::int(t.abandoned), &format!("{} zamówień / prób", pct_text(t.abandon_pct)), Tone::Warning);
        ui::stat(
            &mut c[3],
            "Odzyskane przypomnieniami",
            &fmt::int(t.recovered),
            &format!("{} · {} z {} przypomnień", money_text(t.recovered_revenue.pln, t.recovered_revenue.eur), pct_text(t.recovery_pct), fmt::int(t.reminders_sent)),
            Tone::Accent,
        );
        ui::stat(&mut c[4], "Domknięte automatycznie", &fmt::int(t.auto_settled), "zgubiony webhook P24", Tone::Info);
    });

    ui::section(ui, "Per dostawca", |ui| info(ui, TIP), |ui| providers_table(ui, pm));

    ui::columns(ui, 2, |c| {
        ui::section(&mut c[0], "Powroty z bramki płatności", |ui| info(ui, "Co strona zobaczyła po powrocie klienta z P24 / Stripe (raz na odsłonę).\n\
„Oczekuje” przy P24 obejmuje też anulowanie i błąd — bramka nie mówi, dlaczego klient wrócił; P24 nie potwierdził wpłaty w ~30 s.\n\
Zbierane od wdrożenia tej wersji strony."), |ui| returns_table(ui, &pm.returns));
        ui::section(&mut c[1], "Szczegóły", |_| {}, |ui| {
            ui::kv_grid(ui, "pay_details", |ui| {
                ui::kv(ui, "Mediana P24: zamówienie → wpłata", match pm.p24_median_minutes_to_pay {
                    Some(m) if m >= 120.0 => format!("{} godz.", dec(m / 60.0, 1)),
                    Some(m) => format!("{} min", dec(m, 0)),
                    None => "—".into(),
                });
                ui::kv(ui, "Kody −5% z przypomnień", format!("{} wydanych · {} użytych", fmt::int(pm.reminder_coupons.issued), fmt::int(pm.reminder_coupons.used)));
                ui::kv(ui, "Przypomnienia wysłane", fmt::int(t.reminders_sent));
            });
            if pm.days > pm.stripe_retention_days && pm.stripe_retention_days > 0 {
                ui.add_space(6.0);
                ui::faint(ui, format!("Próby Stripe są przechowywane {} dni — dane Stripe dla {} dni są niepełne.", pm.stripe_retention_days, pm.days));
            }
        });
    });
}

fn right(ui: &mut Ui, add: impl FnOnce(&mut Ui)) {
    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), add);
}

fn providers_table(ui: &mut Ui, pm: &Payments) {
    let p = pal(ui);
    let rows: Vec<&ProviderRow> = pm.providers.iter().chain(std::iter::once(&pm.total)).collect();
    let mut t = ui::table(ui, "pay_providers").column(Column::remainder().at_least(120.0).clip(true));
    for _ in 0..8 {
        t = t.column(Column::exact(78.0));
    }
    t = t.column(Column::exact(150.0));
    for _ in 0..3 {
        t = t.column(Column::exact(78.0));
    }
    t.header(ui::HEADER_HEIGHT, |mut h| {
        h.col(|ui| ui::th(ui, "Dostawca"));
        for name in ["Starty", "Zamów./próby", "Opłacone", "Bez przyp.", "Porzucone", "Przypomn.", "Odzyskane", "Auto", "Kwota odzyskana", "Start → opł.", "Porzuc.", "Odzysk"] {
            h.col(|ui| right(ui, |ui| ui::th(ui, name)));
        }
    })
    .body(|body| {
        body.rows(ui::ROW_HEIGHT, rows.len(), |mut row| {
            let r = rows[row.index()];
            let is_total = r.provider == "all";
            row.col(|ui| {
                let name = if r.label.is_empty() { provider_label(&r.provider).to_string() } else { r.label.clone() };
                let text = RichText::new(&name).color(p.text);
                ui.add(egui::Label::new(if is_total { text.family(theme::medium()) } else { text }).truncate()).on_hover_text(&name);
            });
            let counts = [r.payment_starts, r.orders_created, r.paid, r.paid_without_reminder, r.abandoned, r.reminders_sent, r.recovered, r.auto_settled];
            for (i, n) in counts.into_iter().enumerate() {
                let color = match i {
                    _ if n == 0 => p.text_faint,
                    6 => p.success,
                    4 => p.warning,
                    _ => p.text,
                };
                row.col(|ui| right(ui, |ui| { ui.label(theme::mono(fmt::int(n)).color(color)); }));
            }
            row.col(|ui| right(ui, |ui| {
                ui.label(theme::mono(money_text(r.recovered_revenue.pln, r.recovered_revenue.eur)).color(p.text_muted));
            }));
            for v in [r.start_to_paid_pct, r.abandon_pct, r.recovery_pct] {
                row.col(|ui| right(ui, |ui| {
                    ui.label(theme::mono(pct_text(v)).color(if v.is_some() { p.text_muted } else { p.text_faint }));
                }));
            }
        });
    });
}

fn returns_table(ui: &mut Ui, rows: &[ReturnRow]) {
    let p = pal(ui);
    if rows.iter().all(|r| r.total == 0) {
        ui::faint(ui, "Brak danych w tym okresie");
        return;
    }
    let mut t = ui::table(ui, "pay_returns").column(Column::remainder().at_least(90.0).clip(true));
    for _ in 0..4 {
        t = t.column(Column::exact(86.0));
    }
    t.header(ui::HEADER_HEIGHT, |mut h| {
        h.col(|ui| ui::th(ui, "Bramka"));
        for name in ["Zapłacone", "Oczekuje", "Błąd/anul.", "Razem"] {
            h.col(|ui| right(ui, |ui| ui::th(ui, name)));
        }
    })
    .body(|body| {
        body.rows(ui::ROW_HEIGHT, rows.len(), |mut row| {
            let r = &rows[row.index()];
            row.col(|ui| { ui.label(RichText::new(provider_label(&r.provider)).color(p.text)); });
            let share = |n: i64| if r.total > 0 { format!("{} ({}%)", fmt::int(n), (n as f64 / r.total as f64 * 100.0).round() as i64) } else { fmt::int(n) };
            for (n, color) in [(r.paid, p.success), (r.pending, p.warning), (r.failed, p.danger)] {
                let text = share(n);
                row.col(|ui| right(ui, |ui| { ui.label(theme::mono(text).color(if n > 0 { color } else { p.text_faint })); }));
            }
            row.col(|ui| right(ui, |ui| { ui.label(theme::mono(fmt::int(r.total)).color(p.text)); }));
        });
    });
}

/// Starty płatności i opłacone wg źródła — kampanie UTM, maile automatyczne (utm_medium=flow) i kanały.
pub(crate) fn sources_section(ui: &mut Ui, rows: &[PaySource]) {
    ui::section(ui, "Płatności wg źródła — kampanie i maile automatyczne", |ui| info(ui, "Start płatności (anonimowe zdarzenie, źródło tej odsłony) i opłacone zamówienia (ostatnie źródło przed zakupem) \
w podziale na kampanię UTM. „Mail automatyczny” = linki z maili flow (utm_medium=flow, kampania = id flow). Wejścia bez kampanii — wg kanału. \
Przychód bez przeliczania walut."), |ui| {
        let p = pal(ui);
        if rows.is_empty() {
            ui::faint(ui, "Brak danych w tym okresie");
            return;
        }
        let mut t = ui::table(ui, "pay_sources").column(Column::remainder().at_least(140.0).clip(true)).column(Column::exact(130.0));
        for _ in 0..4 {
            t = t.column(Column::exact(72.0));
        }
        t = t.column(Column::exact(170.0)).column(Column::exact(90.0));
        t.header(ui::HEADER_HEIGHT, |mut h| {
            h.col(|ui| ui::th(ui, "Źródło"));
            h.col(|ui| ui::th(ui, "Typ"));
            for name in ["Starty", "P24", "Stripe", "Opłacone", "Przychód", "Start → opł."] {
                h.col(|ui| right(ui, |ui| ui::th(ui, name)));
            }
        })
        .body(|body| {
            body.rows(ui::ROW_HEIGHT, rows.len(), |mut row| {
                let r = &rows[row.index()];
                row.col(|ui| {
                    let name = if r.kind == "channel" { channel_label(&r.key).to_string() } else { r.key.clone() };
                    let hover = if r.kind == "channel" { name.clone() } else { format!("{name} · kanał: {}", channel_label(&r.channel)) };
                    ui.add(egui::Label::new(RichText::new(&name).color(p.text)).truncate()).on_hover_text(hover);
                });
                row.col(|ui| {
                    let (text, tone) = kind_badge(&r.kind);
                    ui::badge(ui, text, tone);
                });
                for n in [r.payment_start, r.payment_start_p24, r.payment_start_stripe, r.paid] {
                    row.col(|ui| right(ui, |ui| { ui.label(theme::mono(fmt::int(n)).color(if n > 0 { p.text } else { p.text_faint })); }));
                }
                row.col(|ui| right(ui, |ui| { ui.label(theme::mono(money_text(r.revenue_pln, r.revenue_eur)).color(p.text_muted)); }));
                row.col(|ui| right(ui, |ui| { ui.label(theme::mono(pct_text(r.start_to_paid)).color(p.text_muted)); }));
            });
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn money_text_skips_zero_currencies() {
        assert_eq!(money_text(0, 0), "—");
        assert_eq!(money_text(0, 2490), fmt::money(2490, "eur"));
        assert_eq!(money_text(100, 200), format!("{} + {}", fmt::money(100, "pln"), fmt::money(200, "eur")));
    }

    #[test]
    fn payments_deserialize_from_api() {
        let json = r#"{"days":30,"providers":[{"provider":"p24","label":"Przelewy24","paymentStarts":6,"recoveredRevenue":{"pln":89900,"eur":0},"recoveryPct":50}],
            "total":{"provider":"all","recovered":2},"returns":[{"provider":"p24","paid":1,"pending":1,"failed":0,"total":2}],
            "reminderCoupons":{"issued":2,"used":1},"p24MedianMinutesToPay":180,"stripeRetentionDays":30}"#;
        let p: Payments = kalkmate_core::serde_json::from_str(json).unwrap();
        assert_eq!(p.providers[0].payment_starts, 6);
        assert_eq!(p.providers[0].recovered_revenue.pln, 89900);
        assert_eq!(p.providers[0].recovery_pct, Some(50.0));
        assert_eq!(p.total.recovered, 2);
        assert_eq!(p.returns[0].total, 2);
        assert_eq!(p.reminder_coupons.used, 1);
        let s: PaySource = kalkmate_core::serde_json::from_str(r#"{"key":"welcome","kind":"flow","channel":"email","paymentStart":4,"paid":1,"revenuePln":99900,"startToPaid":25}"#).unwrap();
        assert_eq!((s.kind.as_str(), s.paid, s.start_to_paid), ("flow", 1, Some(25.0)));
    }
}
