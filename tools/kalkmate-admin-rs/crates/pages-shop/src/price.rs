//! Sekcja „Cena” — aktualna cena kalkulatora (PLN i EUR), edycja w zł/€
//! (zamiana na grosze), podgląd zmiany (stara → nowa, % różnicy), okno
//! potwierdzenia i historia zmian. Tylko właściciel panelu (serwer: 403 dla moderatora).

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde::{Deserialize, Serialize};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Action, Ctx, Remote, Tone};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, Default)]
#[serde(crate = "kalkmate_core::serde")]
pub struct Cents {
    #[serde(default)]
    pub pln: i64,
    #[serde(default)]
    pub eur: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct HistoryEntry {
    #[serde(rename = "changedAt", default)]
    changed_at: i64,
    #[serde(default)]
    old: Cents,
    #[serde(default)]
    new: Cents,
    #[serde(default)]
    actor: String,
    #[serde(default)]
    reason: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct PriceData {
    cents: Cents,
    #[serde(default)]
    defaults: Cents,
    #[serde(default = "default_min")]
    min: i64,
    #[serde(default = "default_max")]
    max: i64,
    #[serde(default)]
    history: Vec<HistoryEntry>,
    #[serde(default)]
    changed: bool,
}

fn default_min() -> i64 {
    100
}
fn default_max() -> i64 {
    1_000_000
}

#[derive(Serialize)]
#[serde(crate = "kalkmate_core::serde")]
struct PutBody {
    pln: i64,
    eur: i64,
    reason: String,
}

#[derive(Default)]
pub struct PriceSection {
    data: Remote<PriceData>,
    save: Action<PriceData>,
    pln: String,
    eur: String,
    reason: String,
    /// Pola wypełnione aktualną ceną (po pierwszym załadowaniu / zapisie).
    filled: bool,
    confirm: ui::Confirm,
    pending: Option<Cents>,
}

/// „649,99”, „649.99”, „649 zł”, „1 299” → grosze. Najwyżej 2 miejsca po przecinku.
pub fn parse_amount(s: &str) -> Option<i64> {
    let t: String = s
        .trim()
        .trim_end_matches("zł")
        .trim_end_matches('€')
        .trim_end_matches("EUR")
        .trim_end_matches("PLN")
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '\u{a0}')
        .map(|c| if c == ',' { '.' } else { c })
        .collect();
    if t.is_empty() || t.len() > 12 {
        return None;
    }
    let (whole, frac) = match t.split_once('.') {
        Some((w, f)) => (w, f),
        None => (t.as_str(), ""),
    };
    if whole.is_empty() || !whole.chars().all(|c| c.is_ascii_digit()) || frac.len() > 2 || !frac.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let w: i64 = whole.parse().ok()?;
    let f: i64 = if frac.is_empty() { 0 } else { format!("{frac:0<2}").parse().ok()? };
    w.checked_mul(100)?.checked_add(f)
}

/// Kwota do pola edycji: „699” albo „649,50”.
pub fn amount_text(cents: i64) -> String {
    if cents % 100 == 0 { (cents / 100).to_string() } else { format!("{},{:02}", cents / 100, cents % 100) }
}

/// Różnica procentowa „+5,0%” / „−7,2%”.
pub fn pct_diff(old: i64, new: i64) -> String {
    if old == 0 {
        return String::new();
    }
    let pct = (new - old) as f64 * 100.0 / old as f64;
    let sign = if pct > 0.0 { "+" } else if pct < 0.0 { "−" } else { "" };
    format!("{sign}{:.1}%", pct.abs()).replace('.', ",")
}

impl PriceSection {
    pub fn invalidate(&mut self) {
        self.data.invalidate();
        self.filled = false;
    }

    pub fn poll(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.data.needs_load() {
            let api = cx.api.clone();
            self.data.request(ui.ctx(), move || api.get("/api/admin/shop/price"));
        }
        if let Some(res) = self.save.poll() {
            match res {
                Ok(d) => {
                    if d.changed {
                        cx.toasts.success(format!("Nowa cena: {} / {}", fmt::money(d.cents.pln, "pln"), fmt::money(d.cents.eur, "eur")));
                    } else {
                        cx.toasts.info("Cena bez zmian");
                    }
                    self.reason.clear();
                    self.filled = false;
                    self.data.set(d);
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if !self.filled
            && let Some(d) = self.data.data()
        {
            self.pln = amount_text(d.cents.pln);
            self.eur = amount_text(d.cents.eur);
            self.filled = true;
        }
        if self.confirm.show(ui.ctx()) == Some(true)
            && let Some(next) = self.pending.take()
        {
            let api = cx.api.clone();
            let body = PutBody { pln: next.pln, eur: next.eur, reason: self.reason.trim().to_string() };
            self.save.start(ui.ctx(), move || api.put("/api/admin/shop/price", &body));
        }
    }

    pub fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        let loading = self.data.is_loading();
        let saving = self.save.is_running();
        let error = self.data.error().map(str::to_string);
        let data = self.data.data().cloned();
        let p = pal(ui);

        let mut refresh = false;
        ui::section(ui, "Cena", |ui| {
            ui::icon_button(
                ui,
                icons::INFO,
                "Cena jednej sztuki na stronie, w koszyku i przy płatności. Płatności rozpoczęte przed zmianą \
                 zachowują starą cenę (serwer zamraża ją przy tworzeniu płatności i sprawdza z historią). \
                 Kupony liczą rabat od nowej ceny. Zmienić może tylko właściciel panelu.",
            );
            if loading {
                ui.add(egui::Spinner::new().size(14.0));
            }
            if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                refresh = true;
            }
        }, |ui| {
            if let Some(err) = error {
                let msg = if err.contains("właściciela") { "Cenę może zmieniać tylko właściciel panelu.".to_string() } else { err };
                if ui::error_retry(ui, &msg) {
                    self.invalidate();
                }
                return;
            }
            let Some(d) = data else {
                if loading {
                    ui::spinner_row(ui, "Ładowanie ceny…");
                }
                return;
            };

            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing.x = 28.0;
                ui.vertical(|ui| {
                    ui.label(theme::label("POLSKA (PLN)").color(p.text_faint));
                    ui.label(RichText::new(fmt::money(d.cents.pln, "pln")).size(theme::SIZE_STAT).family(theme::semibold()).color(p.text));
                });
                ui.vertical(|ui| {
                    ui.label(theme::label("ZAGRANICA (EUR)").color(p.text_faint));
                    ui.label(RichText::new(fmt::money(d.cents.eur, "eur")).size(theme::SIZE_STAT).family(theme::semibold()).color(p.text));
                });
                if d.cents != d.defaults && d.defaults != Cents::default() {
                    ui.vertical(|ui| {
                        ui.label(theme::label("DOMYŚLNA").color(p.text_faint));
                        ui.label(theme::mono(format!("{} / {}", fmt::money(d.defaults.pln, "pln"), fmt::money(d.defaults.eur, "eur"))).color(p.text_muted));
                    });
                }
            });

            ui.add_space(4.0);
            ui::divider(ui);
            ui.add_space(4.0);

            let new_pln = parse_amount(&self.pln);
            let new_eur = parse_amount(&self.eur);
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing.x = 16.0;
                ui::field(ui, "Nowa cena PLN (zł)", |ui| {
                    ui.add_enabled(!saving, egui::TextEdit::singleline(&mut self.pln).hint_text("699").desired_width(120.0).font(egui::TextStyle::Monospace));
                });
                ui::field(ui, "Nowa cena EUR (€)", |ui| {
                    ui.add_enabled(!saving, egui::TextEdit::singleline(&mut self.eur).hint_text("169").desired_width(120.0).font(egui::TextStyle::Monospace));
                });
                ui::field(ui, "Powód (opcjonalnie)", |ui| {
                    ui.add_enabled(!saving, egui::TextEdit::singleline(&mut self.reason).hint_text("np. Święta, nowa partia").char_limit(300).desired_width(280.0));
                });
            });

            // Walidacja + podgląd zmiany.
            let (min, max) = (d.min, d.max);
            let check = |v: Option<i64>, cur: &str| -> Result<i64, String> {
                match v {
                    None => Err(format!("{cur}: wpisz kwotę, np. 649 albo 649,99")),
                    Some(c) if c < min || c > max => Err(format!("{cur}: od {} do {}", fmt::money(min, cur), fmt::money(max, cur))),
                    Some(c) => Ok(c),
                }
            };
            let pln_ok = check(new_pln, "pln");
            let eur_ok = check(new_eur, "eur");
            let mut errors = Vec::new();
            if let Err(e) = &pln_ok {
                errors.push(e.clone());
            }
            if let Err(e) = &eur_ok {
                errors.push(e.clone());
            }
            let next = match (pln_ok, eur_ok) {
                (Ok(pln), Ok(eur)) => Some(Cents { pln, eur }),
                _ => None,
            };
            let changed = next.is_some_and(|n| n != d.cents);

            for e in &errors {
                ui::callout(ui, Tone::Danger, e);
            }
            if let Some(n) = next.filter(|_| changed) {
                ui.horizontal_wrapped(|ui| {
                    diff_row(ui, "PLN", d.cents.pln, n.pln, "pln");
                    ui.add_space(18.0);
                    diff_row(ui, "EUR", d.cents.eur, n.eur, "eur");
                });
                if n.pln > d.cents.pln * 2 || n.pln * 2 < d.cents.pln || n.eur > d.cents.eur * 2 || n.eur * 2 < d.cents.eur {
                    ui::callout(ui, Tone::Warning, "Duża zmiana ceny (ponad dwukrotna) — sprawdź, czy nie ma literówki (kwoty są w zł / €, nie w groszach).");
                }
            }

            ui.horizontal(|ui| {
                let label = if saving { "Zapisywanie…" } else { "Zapisz cenę…" };
                let can = changed && !saving;
                if ui.add_enabled_ui(can, |ui| ui::button_primary(ui, icons::FLOPPY_DISK, label)).inner.clicked()
                    && let Some(n) = next
                {
                    let text = format!(
                        "PLN: {} → {} ({})\nEUR: {} → {} ({})\n\nNowa cena od razu na stronie, w koszyku i przy nowych płatnościach. \
                         Płatności już rozpoczęte zostaną rozliczone po starej cenie.",
                        fmt::money(d.cents.pln, "pln"), fmt::money(n.pln, "pln"), pct_diff(d.cents.pln, n.pln),
                        fmt::money(d.cents.eur, "eur"), fmt::money(n.eur, "eur"), pct_diff(d.cents.eur, n.eur),
                    );
                    self.pending = Some(n);
                    self.confirm.open("Zmienić cenę kalkulatora?", &text, "Zmień cenę", false, "price");
                }
                if changed && ui::button_ghost(ui, icons::X, "Przywróć bieżącą").clicked() {
                    self.filled = false;
                }
            });

            ui.add_space(6.0);
            ui.label(theme::h2("Historia zmian").color(p.text));
            if d.history.is_empty() {
                ui::muted(ui, "Cena nie była jeszcze zmieniana z panelu (obowiązuje domyślna).");
                return;
            }
            ui::table(ui, "price_history")
                .column(egui_extras::Column::exact(150.0))
                .column(egui_extras::Column::exact(230.0))
                .column(egui_extras::Column::exact(210.0))
                .column(egui_extras::Column::exact(190.0))
                .column(egui_extras::Column::remainder().at_least(140.0).clip(true))
                .max_scroll_height(260.0)
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "Kiedy"));
                    h.col(|ui| ui::th(ui, "PLN (stara → nowa)"));
                    h.col(|ui| ui::th(ui, "EUR (stara → nowa)"));
                    h.col(|ui| ui::th(ui, "Kto"));
                    h.col(|ui| ui::th(ui, "Powód"));
                })
                .body(|body| {
                    body.rows(ui::ROW_HEIGHT, d.history.len(), |mut row| {
                        let e = &d.history[row.index()];
                        row.col(|ui| {
                            ui.label(RichText::new(fmt::datetime(&e.changed_at.into())).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(theme::mono(format!("{} → {}", fmt::money(e.old.pln, "pln"), fmt::money(e.new.pln, "pln"))).color(p.text));
                        });
                        row.col(|ui| {
                            ui.label(theme::mono(format!("{} → {}", fmt::money(e.old.eur, "eur"), fmt::money(e.new.eur, "eur"))).color(p.text));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(&e.actor).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(if e.reason.is_empty() { "—" } else { &e.reason }).color(p.text_muted));
                        });
                    });
                });
        });
        if refresh {
            self.invalidate();
        }
    }
}

fn diff_row(ui: &mut egui::Ui, label: &str, old: i64, new: i64, cur: &str) {
    let p = pal(ui);
    ui.label(theme::label(label).color(p.text_faint));
    ui.label(theme::mono(fmt::money(old, cur)).color(p.text_muted));
    ui.label(RichText::new("→").color(p.text_faint));
    ui.label(theme::mono(fmt::money(new, cur)).color(p.text));
    if old != new {
        let tone = if new > old { Tone::Warning } else { Tone::Info };
        ui::badge(ui, &pct_diff(old, new), tone);
    } else {
        ui::badge(ui, "bez zmian", Tone::Neutral);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_amounts() {
        assert_eq!(parse_amount("699"), Some(69900));
        assert_eq!(parse_amount("649,99"), Some(64999));
        assert_eq!(parse_amount("649.5"), Some(64950));
        assert_eq!(parse_amount(" 1 299 zł"), Some(129900));
        assert_eq!(parse_amount("169 €"), Some(16900));
        assert_eq!(parse_amount("12,345"), None);
        assert_eq!(parse_amount("-5"), None);
        assert_eq!(parse_amount("abc"), None);
        assert_eq!(parse_amount(""), None);
        assert_eq!(parse_amount(",50"), None);
    }

    #[test]
    fn formats_amounts_and_diff() {
        assert_eq!(amount_text(69900), "699");
        assert_eq!(amount_text(64950), "649,50");
        assert_eq!(pct_diff(69900, 64900), "−7,2%");
        assert_eq!(pct_diff(16900, 17900), "+5,9%");
        assert_eq!(pct_diff(100, 100), "0,0%");
    }
}
