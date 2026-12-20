//! Zakładka „Konwersja” na stronie Analityka — lejek zamówienia, miejsca odpadania,
//! podziały (urządzenie / język / źródło / kampania) i zaangażowanie na landingu.
//! API: GET /api/admin/conversion?days=7|30|90 (opis: website/docs/analityka-konwersji.md, rozdz. 6).
//!
//! Wskaźniki to stosunki liczników (bez śledzenia osób) — mogą przekraczać 100%.

use kalkmate_core::egui::{self, Align2, Color32, RichText, Sense, TextStyle, Ui, Vec2};
use kalkmate_core::egui_extras::Column;
use kalkmate_core::egui_plot::{Line, Plot, PlotPoints};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui};

use crate::common::{self, date_axis, dec, int_y_axis, nearest};
use crate::conversion_payments::{payments_section, sources_section, PaySource, Payments};

// --- typy odpowiedzi -----------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
pub struct Period {
    from: String,
    to: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Step {
    key: String,
    label: String,
    count: i64,
    prev: i64,
    delta_pct: Option<f64>,
    rate_from_prev: Option<f64>,
    prev_rate_from_prev: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Overall {
    landing_to_paid: Option<f64>,
    prev_landing_to_paid: Option<f64>,
    landing_to_payment: Option<f64>,
    prev_landing_to_payment: Option<f64>,
    payment_to_paid: Option<f64>,
    prev_payment_to_paid: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Rates {
    view_to_open: Option<f64>,
    landing_to_payment: Option<f64>,
    landing_to_paid: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Breakdown {
    key: String,
    landing_view: i64,
    view_buy: i64,
    form_open: i64,
    form_submit: i64,
    payment_start: i64,
    paid: i64,
    rates: Rates,
}

/// Pozycja rankingu — każdy ranking ma inne pole „% z …”, więc trzymamy je wszystkie jako opcjonalne.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Rank {
    key: String,
    count: i64,
    pct_of_landing: Option<f64>,
    pct_of_form_open: Option<f64>,
    pct_of_coupon_attempts: Option<f64>,
    pct_of_errors: Option<f64>,
    per_form_open: Option<f64>,
    pct_of_closes: Option<f64>,
    pct_of_paid: Option<f64>,
}

impl Rank {
    fn pct(&self) -> Option<f64> {
        self.pct_of_landing
            .or(self.pct_of_form_open)
            .or(self.pct_of_coupon_attempts)
            .or(self.pct_of_errors)
            .or(self.pct_of_closes)
            .or(self.pct_of_paid)
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct TimeToAction {
    view_buy: Vec<Rank>,
    form_open: Vec<Rank>,
    form_submit: Vec<Rank>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct DailyRow {
    day: String,
    landing_view: i64,
    view_buy: i64,
    form_open: i64,
    form_submit: i64,
    payment_start: i64,
    paid: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
pub struct Conversion {
    period: Period,
    previous: Period,
    steps: Vec<Step>,
    overall: Overall,
    by_device: Vec<Breakdown>,
    by_lang: Vec<Breakdown>,
    by_source: Vec<Breakdown>,
    by_campaign: Vec<Breakdown>,
    scroll_depth: Vec<Rank>,
    sections: Vec<Rank>,
    cta_clicks: Vec<Rank>,
    faq_opens: Vec<Rank>,
    plan_interactions: Vec<Rank>,
    coupon: Vec<Rank>,
    checkout_errors: Vec<Rank>,
    checkout_close: Vec<Rank>,
    time_to_action: TimeToAction,
    time_to_pay: Vec<Rank>,
    daily: Vec<DailyRow>,
    /// „Płatności i odzyskiwanie” (null, gdy raport się nie policzył).
    payments: Option<Payments>,
    payments_by_source: Vec<PaySource>,
}

// --- stan widoku ------------------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum Split {
    #[default]
    Device,
    Lang,
    Source,
    Campaign,
}

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum TimeTab {
    #[default]
    Buy,
    Open,
    Submit,
}

#[derive(Default)]
pub struct ConversionView {
    split: Split,
    time: TimeTab,
}

const CAVEAT: &str = "Wskaźniki to stosunki liczników (licznik kroku / licznik poprzedniego kroku w tym samym okresie), \
bez śledzenia osób — mogą przekraczać 100% (np. zamówienia z koszyka nie mają otwarcia okna zamówienia).\n\
Wejścia na landing (landing_view) są zbierane dopiero od wdrożenia, więc w pierwszych okresach wskaźniki „od landingu” \
są zaniżone lub zawyżone. Przy < ok. 30 zdarzeniach w kroku traktuj wynik jako szum.";

// --- etykiety ------------------------------------------------------------------------------------------

fn step_label(s: &Step) -> &str {
    match s.key.as_str() {
        "landing_view" => "Wejście na landing",
        "view_buy" => "Sekcja zakupu w widoku",
        "form_open" => "Okno zamówienia otwarte",
        "form_submit" => "Formularz wysłany",
        "payment_start" => "Płatność rozpoczęta",
        "paid" => "Zamówienie opłacone",
        _ if !s.label.is_empty() => &s.label,
        _ => &s.key,
    }
}

fn map_label(map: &[(&str, &str)], key: &str) -> String {
    map.iter().find(|(k, _)| *k == key).map(|(_, v)| v.to_string()).unwrap_or_else(|| key.to_string())
}

const SECTIONS: &[(&str, &str)] = &[
    ("jak-dziala", "Jak to działa"),
    ("przedmioty", "Przedmioty"),
    ("hardware", "Parametry urządzenia"),
    ("galeria", "Galeria"),
    ("opinie", "Opinie"),
    ("wypozyczenie", "Wypożyczenie"),
    ("faq", "FAQ"),
];
const CTAS: &[(&str, &str)] = &[
    ("hero_buy", "Hero — Zamów"),
    ("hero_how", "Hero — Jak to działa"),
    ("hero_rent", "Hero — Wypożycz"),
    ("nav_rent", "Menu — Wypożycz"),
    ("rental_go", "Wypożyczenie — przejdź"),
    ("rental_buy", "Wypożyczenie — kup"),
    ("footer_buy", "Stopka — Zamów"),
    ("buy_order", "Sekcja zakupu — Zamów"),
    ("buy_cart", "Sekcja zakupu — do koszyka"),
    ("sticky", "Pasek „Zamów” (mobile)"),
];
const ERRORS: &[(&str, &str)] = &[
    ("pickup_point", "Paczkomat nie wybrany"),
    ("address", "Błędny lub niepełny adres"),
    ("region", "Region / województwo"),
    ("personalize_code", "Kod AI (personalizacja)"),
    ("personalize_name", "Imię na etykiecie"),
    ("personalize_consent", "Brak zgody na personalizację"),
    ("server", "Błąd serwera"),
    ("connection", "Błąd połączenia"),
    ("coupon_rejected", "Kupon odrzucony"),
    ("payment_failed", "Płatność nieudana"),
];
const CLOSES: &[(&str, &str)] = &[
    ("form", "Na formularzu"),
    ("map", "Na mapie punktów odbioru"),
    ("payment", "Na wyborze płatności"),
    ("processing", "W trakcie przetwarzania"),
    ("error", "Na ekranie błędu"),
    ("success", "Po zakupie (sukces)"),
    ("pending", "Płatność oczekuje"),
];
const COUPONS: &[(&str, &str)] = &[
    ("ok", "Kod poprawny"),
    ("invalid", "Kod nieprawidłowy"),
    ("rejected", "Odrzucony przy płatności"),
    ("error", "Błąd połączenia"),
];
const TIMES: &[(&str, &str)] = &[
    ("lt10s", "< 10 s"),
    ("10-30s", "10–30 s"),
    ("30-60s", "30–60 s"),
    ("1-3m", "1–3 min"),
    ("3-10m", "3–10 min"),
    ("gt10m", "> 10 min"),
    ("lt5m", "< 5 min"),
    ("5-30m", "5–30 min"),
    ("30m-2h", "30 min – 2 h"),
    ("2-24h", "2–24 godz."),
    ("gt24h", "> 24 godz."),
];
const DEVICES: &[(&str, &str)] = &[("mobile", "Telefon"), ("desktop", "Komputer"), ("unknown", "Nieznane")];
const CHANNELS: &[(&str, &str)] = &[
    ("search", "Wyszukiwarka"),
    ("paid", "Reklamy płatne"),
    ("social", "Social media"),
    ("email", "E-mail"),
    ("ai", "Asystenci AI"),
    ("referral", "Strony polecające"),
    ("direct", "Wejście bezpośrednie"),
    ("unknown", "Nieznane"),
];
const LANGS: &[(&str, &str)] = &[
    ("pl", "Polski"),
    ("en", "Angielski"),
    ("de", "Niemiecki"),
    ("cs", "Czeski"),
    ("sk", "Słowacki"),
    ("lt", "Litewski"),
    ("be", "Białoruski"),
    ("es", "Hiszpański"),
    ("pt", "Portugalski"),
    ("fr", "Francuski"),
    ("it", "Włoski"),
    ("?", "Brak języka"),
];

fn plan_label(key: &str) -> String {
    if let Some(n) = key.strip_prefix("qty_") {
        return format!("Ilość: {n} szt.");
    }
    match key {
        "country_pl" => "Kraj dostawy: Polska".into(),
        "country_intl" => "Kraj dostawy: zagranica".into(),
        "coupon_toggle" => "Otwarcie pola kuponu".into(),
        other => other.to_string(),
    }
}

// --- formatowanie ---------------------------------------------------------------------------------------

fn pct_text(v: Option<f64>) -> String {
    v.map(|v| format!("{}%", dec(v, 1))).unwrap_or_else(|| "—".into())
}

/// Zmiana w punktach procentowych: (tekst, kolor). Wyższy wskaźnik = lepiej.
fn pp_delta(ui: &Ui, cur: Option<f64>, prev: Option<f64>) -> (String, Color32) {
    let p = pal(ui);
    match (cur, prev) {
        (Some(c), Some(pr)) => signed(ui, c - pr, " pp"),
        _ => ("—".into(), p.text_faint),
    }
}

fn pct_delta(ui: &Ui, v: Option<f64>) -> (String, Color32) {
    match v {
        Some(v) => signed(ui, v, "%"),
        None => ("—".into(), pal(ui).text_faint),
    }
}

fn signed(ui: &Ui, v: f64, unit: &str) -> (String, Color32) {
    let p = pal(ui);
    if v.abs() < 0.05 {
        return (format!("= 0{unit}"), p.text_faint);
    }
    let (arrow, color) = if v > 0.0 { ("▲", p.success) } else { ("▼", p.danger) };
    (format!("{arrow} {}{}{unit}", if v > 0.0 { "+" } else { "" }, dec(v, 1)), color)
}

fn info(ui: &mut Ui, tip: &str) {
    ui::icon_button(ui, icons::INFO, tip);
}

// --- widok -------------------------------------------------------------------------------------------------

impl ConversionView {
    pub fn ui(&mut self, ui: &mut Ui, d: &Conversion, days: u32) {
        let p = pal(ui);
        ui.horizontal(|ui| {
            ui::faint(ui, format!(
                "Okres {}–{} · porównanie z {}–{}",
                common::short_day(&d.period.from),
                common::full_day(&d.period.to),
                common::short_day(&d.previous.from),
                common::full_day(&d.previous.to)
            ));
            info(ui, CAVEAT);
        });

        let landing = d.steps.first().map(|s| s.count).unwrap_or(0);
        if landing == 0 && d.steps.iter().all(|s| s.count == 0) {
            ui::card(ui, |ui| ui::empty(ui, icons::FUNNEL, "Brak danych konwersji", "W tym okresie nie zebrano jeszcze zdarzeń lejka."));
            return;
        }

        self.headline(ui, &d.overall, days);
        ui::section(ui, "Lejek zamówienia", |ui| info(ui, "Słupki są proporcjonalne do liczby zdarzeń. „% z kroku” to licznik / licznik poprzedniego kroku. \
Strzałki porównują z poprzednim okresem o tej samej długości (zielona = lepiej, czerwona = gorzej). Najedź na wiersz, by zobaczyć poprzedni okres."), |ui| funnel(ui, &d.steps));

        if let Some(pm) = &d.payments {
            payments_section(ui, pm);
        }
        sources_section(ui, &d.payments_by_source);

        ui::columns(ui, 2, |c| {
            ui::section(&mut c[0], "Gdzie odpadają — błędy w zamówieniu", |ui| info(ui, "Błędy walidacji i płatności w oknie zamówienia. Procent po prawej to udział w błędach; w podpowiedzi także odsetek otwarć okna zamówienia."), |ui| {
                let rows: Vec<RankRow> = d.checkout_errors.iter().map(|r| {
                    let mut row = RankRow::new(map_label(ERRORS, &r.key), r.count, r.pct());
                    if let Some(per) = r.per_form_open {
                        row.tip = Some(format!("{} zdarzeń = {}% otwarć okna zamówienia", fmt::int(r.count), dec(per, 1)));
                    }
                    row
                }).collect();
                ranked(ui, &rows, p.danger, 8);
            });
            ui::section(&mut c[1], "Gdzie zamykają okno zamówienia", |ui| info(ui, "Na którym kroku ktoś zamknął okno zamówienia. „Po zakupie” to zamknięcie po udanym zamówieniu, nie odpadnięcie."), |ui| {
                let rows: Vec<RankRow> = d.checkout_close.iter().map(|r| {
                    let mut row = RankRow::new(map_label(CLOSES, &r.key), r.count, r.pct());
                    if r.key == "success" {
                        row.color = Some(p.success);
                    }
                    row
                }).collect();
                ranked(ui, &rows, p.warning, 8);
            });
        });

        self.breakdown(ui, d);

        ui.label(theme::h2("Zaangażowanie na stronie").color(p.text));
        ui::columns(ui, 2, |c| {
            ui::section(&mut c[0], "Głębokość przewijania", |ui| info(ui, "Odsetek wejść na landing, które dotarły do 25 / 50 / 75 / 100% wysokości strony. Sekcja zakupu jest na samym końcu."), |ui| {
                let rows: Vec<RankRow> = d.scroll_depth.iter().map(|r| RankRow::new(format!("{}% strony", r.key), r.count, r.pct())).collect();
                ranked(ui, &rows, p.accent, 8);
            });
            ui::section(&mut c[1], "Obejrzane sekcje", |ui| info(ui, "Sekcja widoczna w co najmniej 35%; w kolejności na stronie. Procent = udział wejść na landing."), |ui| {
                let rows: Vec<RankRow> = d.sections.iter().map(|r| RankRow::new(map_label(SECTIONS, &r.key), r.count, r.pct())).collect();
                ranked(ui, &rows, p.info, 10);
            });
        });
        ui::columns(ui, 2, |c| {
            ui::section(&mut c[0], "Kliknięcia w przyciski (CTA)", |ui| info(ui, "Które przyciski działają. Procent = udział wejść na landing."), |ui| {
                let rows: Vec<RankRow> = d.cta_clicks.iter().map(|r| RankRow::new(map_label(CTAS, &r.key), r.count, r.pct())).collect();
                ranked(ui, &rows, p.accent, 10);
            });
            ui::section(&mut c[1], "Otwarte pytania FAQ", |ui| info(ui, "Numer pytania z listy FAQ; najczęściej otwierane pokazują obiekcje kupujących."), |ui| {
                let rows: Vec<RankRow> = d.faq_opens.iter().map(|r| RankRow::new(format!("Pytanie nr {}", r.key), r.count, r.pct())).collect();
                ranked(ui, &rows, p.info, 8);
            });
        });
        ui::columns(ui, 2, |c| {
            ui::section(&mut c[0], "Interakcje w formularzu", |ui| info(ui, "Zmiana ilości / kraju i otwarcie pola kuponu. Procent = udział otwarć okna zamówienia."), |ui| {
                let rows: Vec<RankRow> = d.plan_interactions.iter().map(|r| RankRow::new(plan_label(&r.key), r.count, r.pct())).collect();
                ranked(ui, &rows, p.accent, 8);
            });
            ui::section(&mut c[1], "Kody rabatowe", |ui| info(ui, "Wynik sprawdzenia kodu (bez treści kodu). Procent = udział prób."), |ui| {
                let rows: Vec<RankRow> = d.coupon.iter().map(|r| {
                    let mut row = RankRow::new(map_label(COUPONS, &r.key), r.count, r.pct());
                    if r.key == "ok" {
                        row.color = Some(p.success);
                    }
                    row
                }).collect();
                ranked(ui, &rows, p.warning, 6);
            });
        });
        ui::columns(ui, 2, |c| {
            ui::section(&mut c[0], "Czas od wczytania strony do…", |ui| info(ui, "Czas od załadowania strony (nie od pierwszej wizyty osoby) do danego kroku."), |ui| {
                let c0 = &mut *ui;
                ui::tabs(c0, &mut self.time, &[(TimeTab::Buy, "sekcji zakupu"), (TimeTab::Open, "otwarcia okna"), (TimeTab::Submit, "wysłania")]);
                let list = match self.time {
                    TimeTab::Buy => &d.time_to_action.view_buy,
                    TimeTab::Open => &d.time_to_action.form_open,
                    TimeTab::Submit => &d.time_to_action.form_submit,
                };
                let total: i64 = list.iter().map(|r| r.count).sum();
                let rows: Vec<RankRow> = list.iter().map(|r| RankRow::new(map_label(TIMES, &r.key), r.count, (total > 0).then(|| r.count as f64 / total as f64 * 100.0))).collect();
                ranked(ui, &rows, p.info, 8);
            });
            ui::section(&mut c[1], "Czas od startu płatności do opłacenia", |ui| info(ui, "Od utworzenia zamówienia do opłacenia (nie od pierwszej wizyty — tego celowo nie mierzymy)."), |ui| {
                let rows: Vec<RankRow> = d.time_to_pay.iter().map(|r| RankRow::new(map_label(TIMES, &r.key), r.count, r.pct())).collect();
                ranked(ui, &rows, p.success, 8);
            });
        });

        ui::section(ui, &format!("Przebieg dzienny — ostatnie {days} dni"), |ui| info(ui, "Liczba zdarzeń każdego kroku lejka w danym dniu. Kliknij nazwę w legendzie, by ukryć serię."), |ui| daily_chart(ui, &d.daily));
    }

    fn headline(&self, ui: &mut Ui, o: &Overall, days: u32) {
        let vs = format!("vs poprzednie {days} dni");
        ui::columns(ui, 3, |c| {
            tile(&mut c[0], "Landing → opłacone", "Jaka część wejść na landing kończy się opłaconym zamówieniem.", o.landing_to_paid, o.prev_landing_to_paid, &vs);
            tile(&mut c[1], "Landing → płatność", "Jaka część wejść na landing dochodzi do utworzenia płatności.", o.landing_to_payment, o.prev_landing_to_payment, &vs);
            tile(&mut c[2], "Płatność → opłacone", "Jaka część rozpoczętych płatności kończy się opłaceniem (problemy z bramką, porzucone płatności).", o.payment_to_paid, o.prev_payment_to_paid, &vs);
        });
    }

    fn breakdown(&mut self, ui: &mut Ui, d: &Conversion) {
        ui::section(ui, "Podział", |ui| info(ui, "Kroki lejka w podziale. Urządzenie i język nie mają kroku „opłacone” (zamówienie nie zna urządzenia ani języka) — tam porównuj „→ płatność”. Kanał „Nieznane” to wejścia bez źródła (np. z innej strony kalkmate.pl)."), |ui| {
            ui::tabs(ui, &mut self.split, &[
                (Split::Device, "Urządzenie"),
                (Split::Lang, "Język"),
                (Split::Source, "Źródło"),
                (Split::Campaign, "Kampania"),
            ]);
            let (rows, first, labels, has_paid): (&[Breakdown], &str, &[(&str, &str)], bool) = match self.split {
                Split::Device => (&d.by_device, "Urządzenie", DEVICES, false),
                Split::Lang => (&d.by_lang, "Język", LANGS, false),
                Split::Source => (&d.by_source, "Źródło", CHANNELS, true),
                Split::Campaign => (&d.by_campaign, "Kampania", &[], true),
            };
            breakdown_table(ui, rows, first, labels, has_paid);
        });
    }
}

// --- kafelek z liczbą i porównaniem --------------------------------------------------------------------

fn tile(ui: &mut Ui, label: &str, tip: &str, cur: Option<f64>, prev: Option<f64>, vs: &str) {
    let p = pal(ui);
    ui::card_frame(ui).show(ui, |ui| {
        ui.set_width(ui.available_width());
        ui.spacing_mut().item_spacing.y = 6.0;
        ui.horizontal(|ui| {
            ui.label(theme::label(label).color(p.text_muted));
            info(ui, tip);
        });
        ui.label(RichText::new(pct_text(cur)).text_style(theme::ts_stat()).color(p.text));
        let (text, color) = pp_delta(ui, cur, prev);
        ui.horizontal(|ui| {
            ui.label(RichText::new(text).color(color).family(theme::medium()));
            ui.label(theme::small(format!("{vs} ({})", pct_text(prev))).color(p.text_faint));
        });
    });
}

// --- lejek -------------------------------------------------------------------------------------------------------

fn funnel(ui: &mut Ui, steps: &[Step]) {
    if steps.is_empty() {
        ui::faint(ui, "Brak danych w tym okresie");
        return;
    }
    let p = pal(ui);
    let max = steps.iter().map(|s| s.count).max().unwrap_or(1).max(1);
    let body = TextStyle::Body.resolve(ui.style());
    let mono = TextStyle::Monospace.resolve(ui.style());
    let small = TextStyle::Small.resolve(ui.style());
    let w = ui.available_width();
    // kolumny po prawej: liczba | zmiana | % z kroku | zmiana
    let cols = [64.0_f32, 92.0, 70.0, 92.0];
    let right_w: f32 = cols.iter().sum::<f32>() + 12.0;
    let label_w = (w * 0.24).clamp(150.0, 210.0);
    let bar_w = (w - label_w - right_w - 12.0).max(60.0);

    // nagłówek
    let (hr, _) = ui.allocate_exact_size(Vec2::new(w, 18.0), Sense::hover());
    let mut x = hr.right();
    for (i, name) in ["Liczba", "vs poprz.", "% z kroku", "vs poprz."].iter().enumerate().rev() {
        ui.painter().text(egui::pos2(x, hr.center().y), Align2::RIGHT_CENTER, *name, small.clone(), p.text_faint);
        x -= cols[i];
    }

    for (i, s) in steps.iter().enumerate() {
        let (rect, resp) = ui.allocate_exact_size(Vec2::new(w, 34.0), Sense::hover());
        if resp.hovered() {
            ui.painter().rect_filled(rect.expand2(Vec2::new(6.0, 0.0)), 6.0, p.surface_alt);
        }
        let cy = rect.center().y;
        ui.painter().text(egui::pos2(rect.left(), cy), Align2::LEFT_CENTER, step_label(s), body.clone(), p.text);
        // słupek
        let bar_rect = egui::Rect::from_min_size(egui::pos2(rect.left() + label_w, cy - 9.0), Vec2::new(bar_w, 18.0));
        ui.painter().rect_filled(bar_rect, 4.0, p.surface_alt);
        let frac = (s.count as f32 / max as f32).clamp(0.0, 1.0);
        let fw = if s.count > 0 { (bar_w * frac).max(4.0) } else { 0.0 };
        if fw > 0.0 {
            let color = if s.key == "paid" { p.success } else { p.accent };
            ui.painter().rect_filled(egui::Rect::from_min_size(bar_rect.min, Vec2::new(fw, 18.0)), 4.0, color);
        }
        // prawa strona (od prawej): zmiana %, % z kroku, zmiana count, liczba
        let (cnt_delta, cnt_color) = pct_delta(ui, s.delta_pct);
        let (rate_delta, rate_color) = pp_delta(ui, s.rate_from_prev, s.prev_rate_from_prev);
        let mut rx = rect.right();
        let cells: [(String, Color32, bool); 4] = [
            (rate_delta, rate_color, false),
            (pct_text(if i == 0 { None } else { s.rate_from_prev }), p.text, true),
            (cnt_delta, cnt_color, false),
            (fmt::int(s.count), p.text, true),
        ];
        for (idx, (text, color, is_mono)) in cells.into_iter().enumerate() {
            let col_w = cols[3 - idx];
            let font = if is_mono { mono.clone() } else { body.clone() };
            ui.painter().text(egui::pos2(rx, cy), Align2::RIGHT_CENTER, text, font, color);
            rx -= col_w;
        }
        let prev_rate = if i == 0 { "—".to_string() } else { pct_text(s.prev_rate_from_prev) };
        resp.on_hover_text(format!("Poprzedni okres: {} · % z kroku: {}", fmt::int(s.prev), prev_rate));
    }
}

// --- rankingi z paskami ----------------------------------------------------------------------------------------

struct RankRow {
    label: String,
    count: i64,
    pct: Option<f64>,
    color: Option<Color32>,
    tip: Option<String>,
}

impl RankRow {
    fn new(label: String, count: i64, pct: Option<f64>) -> Self {
        Self { label, count, pct, color: None, tip: None }
    }
}

fn ranked(ui: &mut Ui, rows: &[RankRow], color: Color32, limit: usize) {
    let p = pal(ui);
    if rows.is_empty() || rows.iter().all(|r| r.count == 0) {
        ui::faint(ui, "Brak danych w tym okresie");
        return;
    }
    let max = rows.iter().map(|r| r.count).max().unwrap_or(1).max(1);
    let mono = TextStyle::Monospace.resolve(ui.style());
    let w = ui.available_width();
    let label_w = (w * 0.40).clamp(110.0, 200.0);
    let nums_w = 108.0;
    let bar_w = (w - label_w - nums_w - 8.0).max(30.0);
    ui.spacing_mut().item_spacing.y = 2.0;
    for r in rows.iter().take(limit) {
        let (rect, resp) = ui.allocate_exact_size(Vec2::new(w, 24.0), Sense::hover());
        let cy = rect.center().y;
        let label_rect = egui::Rect::from_min_size(egui::pos2(rect.left(), rect.top()), Vec2::new(label_w - 8.0, 24.0));
        ui.scope_builder(
            egui::UiBuilder::new().max_rect(label_rect).layout(egui::Layout::left_to_right(egui::Align::Center)),
            |ui| {
                ui.add(egui::Label::new(RichText::new(&r.label).color(p.text)).truncate());
            },
        );
        let bar_rect = egui::Rect::from_min_size(egui::pos2(rect.left() + label_w, cy - 4.0), Vec2::new(bar_w, 8.0));
        ui.painter().rect_filled(bar_rect, 4.0, p.surface_alt);
        if r.count > 0 {
            let fw = (bar_w * (r.count as f32 / max as f32)).max(3.0);
            ui.painter().rect_filled(egui::Rect::from_min_size(bar_rect.min, Vec2::new(fw, 8.0)), 4.0, r.color.unwrap_or(color));
        }
        ui.painter().text(egui::pos2(rect.right() - 58.0, cy), Align2::RIGHT_CENTER, fmt::int(r.count), mono.clone(), p.text);
        ui.painter().text(egui::pos2(rect.right(), cy), Align2::RIGHT_CENTER, pct_text(r.pct), mono.clone(), p.text_muted);
        if let Some(tip) = &r.tip {
            resp.on_hover_text(tip);
        }
    }
    if rows.len() > limit {
        ui::faint(ui, format!("+ {} kolejnych pozycji", rows.len() - limit));
    }
}

// --- podział (tabela) ------------------------------------------------------------------------------------------------

fn breakdown_table(ui: &mut Ui, rows: &[Breakdown], first: &str, labels: &[(&str, &str)], has_paid: bool) {
    let p = pal(ui);
    if rows.is_empty() {
        ui::faint(ui, "Brak danych w tym okresie");
        return;
    }
    let right = |ui: &mut Ui, add: &dyn Fn(&mut Ui)| {
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| add(ui));
    };
    let mut t = ui::table(ui, "conv_breakdown").id_salt("conv_breakdown").column(Column::remainder().at_least(130.0).clip(true));
    for _ in 0..6 {
        t = t.column(Column::exact(78.0));
    }
    for w in [112.0, 132.0, 132.0] {
        t = t.column(Column::exact(w));
    }
    t.header(ui::HEADER_HEIGHT, |mut h| {
        h.col(|ui| ui::th(ui, first));
        for name in ["Wejścia", "Sekcja", "Okno", "Wysłane", "Płatność", "Opłacone", "Sekcja → okno", "Landing → płatność", "Landing → opłacone"] {
            h.col(|ui| right(ui, &|ui| ui::th(ui, name)));
        }
    })
    .body(|body| {
        body.rows(ui::ROW_HEIGHT, rows.len(), |mut row| {
            let r = &rows[row.index()];
            row.col(|ui| {
                let name = if labels.is_empty() { r.key.clone() } else { map_label(labels, &r.key) };
                ui.add(egui::Label::new(RichText::new(&name).color(p.text)).truncate()).on_hover_text(&name);
            });
            let counts = [r.landing_view, r.view_buy, r.form_open, r.form_submit, r.payment_start, r.paid];
            for (i, n) in counts.into_iter().enumerate() {
                row.col(|ui| right(ui, &|ui| {
                    if i == 5 && !has_paid {
                        ui.label(RichText::new("—").color(p.text_faint));
                    } else {
                        ui.label(theme::mono(fmt::int(n)).color(if n > 0 { p.text } else { p.text_faint }));
                    }
                }));
            }
            let rates = [r.rates.view_to_open, r.rates.landing_to_payment, if has_paid { r.rates.landing_to_paid } else { None }];
            for v in rates {
                row.col(|ui| right(ui, &|ui| {
                    ui.label(theme::mono(pct_text(v)).color(if v.is_some() { p.text_muted } else { p.text_faint }));
                }));
            }
        });
    });
}

// --- wykres dzienny -----------------------------------------------------------------------------------------------------

fn daily_chart(ui: &mut Ui, daily: &[DailyRow]) {
    let p = pal(ui);
    if daily.is_empty() {
        ui::faint(ui, "Brak danych w tym okresie");
        return;
    }
    let days: Vec<String> = daily.iter().map(|d| d.day.clone()).collect();
    type Series = (&'static str, Color32, f32, fn(&DailyRow) -> i64);
    let series: [Series; 6] = [
        ("Wejścia na landing", p.text_faint, 2.0, |d| d.landing_view),
        ("Sekcja zakupu", p.info, 2.0, |d| d.view_buy),
        ("Okno zamówienia", p.accent, 2.0, |d| d.form_open),
        ("Formularz wysłany", p.warning, 2.0, |d| d.form_submit),
        ("Płatność rozpoczęta", p.text_muted, 2.0, |d| d.payment_start),
        ("Opłacone", p.success, 3.0, |d| d.paid),
    ];
    ui.horizontal_wrapped(|ui| {
        for (name, color, _, _) in &series {
            common::legend_dot(ui, *color, name);
            ui.add_space(10.0);
        }
    });
    let rows = daily.to_vec();
    let base = Plot::new("conv_daily")
        .height(240.0)
        .allow_zoom(false)
        .allow_drag(false)
        .allow_scroll(false)
        .allow_boxed_zoom(false)
        .allow_double_click_reset(false)
        .show_crosshair(false)
        .grid_color(p.border)
        .include_y(0.0)
        .include_y(1.0)
        .set_margin_fraction(Vec2::new(0.03, 0.12));
    let pl = date_axis(int_y_axis(base, "zdarzeń"), &days).label_formatter(move |hp| {
        let x = match hp {
            kalkmate_core::egui_plot::HoverPosition::NearDataPoint { position, .. } => position.x,
            kalkmate_core::egui_plot::HoverPosition::Elsewhere { position } => position.x,
        };
        let d = rows.get(nearest(x, rows.len()))?;
        Some(format!(
            "{}\nWejścia: {}\nSekcja zakupu: {}\nOkno zamówienia: {}\nWysłane: {}\nPłatność: {}\nOpłacone: {}",
            common::full_day(&d.day), d.landing_view, d.view_buy, d.form_open, d.form_submit, d.payment_start, d.paid
        ))
    });
    pl.show(ui, |pu| {
        for (name, color, width, get) in series {
            let pts: Vec<[f64; 2]> = daily.iter().enumerate().map(|(i, d)| [i as f64, get(d) as f64]).collect();
            pu.line(Line::new(name, PlotPoints::new(pts)).color(color).width(width));
        }
    });
}
