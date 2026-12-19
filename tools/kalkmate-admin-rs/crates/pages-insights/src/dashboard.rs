//! Dashboard — jedno spojrzenie na sklep. Trzy pytania, w tej kolejności:
//! 1. Co wymaga mojej uwagi teraz? (wysyłki, płatności, kopia bazy, stany)
//! 2. Jak idzie sprzedaż? (4 liczby z ostatnich 30 dni)
//! 3. Co się ostatnio działo? (wykres 30 dni + ostatnie zamówienia)
//!
//! Wszystko inne (generator licencji, AI, użytkownicy, szczegółowa analityka)
//! ma swoje ekrany — tu są tylko skróty do nich.
//! API: /api/admin/{analytics,visits,stats,stock,backups,orders}

use kalkmate_core::egui::{self, Align, CornerRadius, Layout, RichText, Sense, Shape, Stroke, StrokeKind, Ui, Vec2};
use kalkmate_core::egui_plot::{Bar, BarChart, HoverPosition};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::Value;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Ctx, Page, Remote, Route, Tone};

use crate::common::{self, date_axis, int_y_axis, load, nearest, plot, Refresh};

/// Poniżej tylu sztuk na stanie pokazujemy ostrzeżenie.
const LOW_STOCK: i64 = 5;
/// Poniżej tylu wolnych licencji pokazujemy ostrzeżenie.
const LOW_LICENSES: i64 = 10;
/// Kopia bazy starsza niż tyle godzin = ostrzeżenie.
const BACKUP_MAX_AGE_H: f64 = 30.0;
/// Ile ostatnich zamówień pokazać.
const RECENT: usize = 6;

// --- typy odpowiedzi ----------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Daily {
    date: String,
    count: i64,
    revenue: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Analytics {
    /// Od początku działalności (PLN, grosze).
    total_revenue: i64,
    /// Ostatnie 30 dni (czas warszawski).
    daily_orders: Vec<Daily>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Visits {
    page_visits: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Lics {
    available: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Stats {
    licenses: Lics,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Stock {
    stock: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct BackupInfo {
    last_at: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct RecentOrder {
    id: String,
    order_number: String,
    amount: i64,
    currency: String,
    status: String,
    created: i64,
    customer_name: String,
    fulfillment_status: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Counts {
    to_ship: i64,
    unpaid: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct OrdersList {
    orders: Vec<RecentOrder>,
    counts: Counts,
}

// --- strona ---------------------------------------------------------------------------------

#[derive(Default)]
pub struct DashboardPage {
    analytics: Remote<Analytics>,
    visits: Remote<Visits>,
    stats: Remote<Stats>,
    stock: Remote<Stock>,
    backups: Remote<BackupInfo>,
    orders: Remote<OrdersList>,
    refresh: Refresh,
}

impl DashboardPage {
    fn invalidate_all(&mut self) {
        self.analytics.invalidate();
        self.visits.invalidate();
        self.stats.invalidate();
        self.stock.invalidate();
        self.backups.invalidate();
        self.orders.invalidate();
        self.refresh.reset();
    }

    fn any_loading(&mut self) -> bool {
        let r = [
            self.analytics.is_loading(),
            self.visits.is_loading(),
            self.stats.is_loading(),
            self.stock.is_loading(),
            self.backups.is_loading(),
            self.orders.is_loading(),
        ];
        r.into_iter().any(|x| x)
    }

    fn load_all(&mut self, ui: &Ui, cx: &Ctx) {
        let ctx = ui.ctx();
        load(&mut self.analytics, ctx, cx.api, "/api/admin/analytics");
        load(&mut self.visits, ctx, cx.api, "/api/admin/visits");
        load(&mut self.stats, ctx, cx.api, "/api/admin/stats");
        load(&mut self.stock, ctx, cx.api, "/api/admin/stock");
        load(&mut self.backups, ctx, cx.api, "/api/admin/backups");
        load(&mut self.orders, ctx, cx.api, &format!("/api/admin/orders?limit={RECENT}"));
    }

    /// Lista spraw do załatwienia — tylko te, które naprawdę czekają.
    fn attention(&mut self) -> Vec<Alert> {
        let mut out = Vec::new();
        if let Some(o) = self.orders.data() {
            let n = o.counts.to_ship;
            if n > 0 {
                out.push(Alert {
                    tone: Tone::Warning,
                    icon: icons::PACKAGE,
                    title: format!("{} do wysłania", plural(n, "zamówienie", "zamówienia", "zamówień")),
                    detail: "Opłacone — czekają na spakowanie i nadanie".into(),
                    action: "Otwórz",
                    route: Route::OrdersToShip,
                });
            }
            let n = o.counts.unpaid;
            if n > 0 {
                out.push(Alert {
                    tone: Tone::Info,
                    icon: icons::CLOCK,
                    title: format!("{} bez płatności", plural(n, "zamówienie", "zamówienia", "zamówień")),
                    detail: "Klient nie dokończył płatności — można wysłać przypomnienie".into(),
                    action: "Zamówienia",
                    route: Route::Orders,
                });
            }
        }
        if let Some(b) = self.backups.data() {
            let age_h = b
                .last_at
                .as_deref()
                .and_then(|s| fmt::parse_dt(&common::date_value(s)))
                .map(|d| (now_secs() - d.timestamp()) as f64 / 3600.0);
            if age_h.is_none_or(|h| h > BACKUP_MAX_AGE_H) {
                let (title, detail) = match &b.last_at {
                    Some(s) => ("Kopia bazy jest nieaktualna".to_string(), format!("Ostatnia: {}", fmt::relative(&common::date_value(s)))),
                    None => ("Brak kopii bazy".to_string(), "Zamówienia i konta nie są zabezpieczone".to_string()),
                };
                out.push(Alert { tone: Tone::Danger, icon: icons::DATABASE, title, detail, action: "Kopie bazy", route: Route::Backups });
            }
        }
        if let Some(s) = self.stock.data()
            && s.stock <= LOW_STOCK
        {
            out.push(Alert {
                tone: if s.stock <= 0 { Tone::Danger } else { Tone::Warning },
                icon: icons::PACKAGE,
                title: if s.stock <= 0 { "Brak towaru na stanie".into() } else { format!("Na stanie zostało {} szt.", s.stock) },
                detail: "Liczba widoczna w sklepie jako „dostępne”".into(),
                action: "Magazyn",
                route: Route::Inventory,
            });
        }
        if let Some(s) = self.stats.data()
            && s.licenses.available < LOW_LICENSES
        {
            out.push(Alert {
                tone: Tone::Warning,
                icon: icons::KEY,
                title: format!("Zostało {} wolnych licencji", s.licenses.available),
                detail: "Wygeneruj nowe, zanim się skończą".into(),
                action: "Licencje",
                route: Route::Licenses,
            });
        }
        out
    }
}

struct Alert {
    tone: Tone,
    icon: &'static str,
    title: String,
    detail: String,
    action: &'static str,
    route: Route,
}

impl Page for DashboardPage {
    fn on_enter(&mut self, _route: &Route) {
        self.invalidate_all();
    }

    fn ui(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        if self.refresh.due(ui) {
            self.invalidate_all();
        }
        self.load_all(ui, cx);
        for e in [self.stats.poll_error(), self.orders.poll_error()].into_iter().flatten() {
            cx.toasts.error(e);
        }

        let loading = self.any_loading();
        let mut nav: Option<Route> = None;
        let mut refresh_clicked = false;

        ui::page(ui, |ui| {
            let today = fmt::date(&Value::from(now_secs()));
            ui::page_header(ui, "Dashboard", &format!("Stan sklepu na dziś · {today}"), |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    refresh_clicked = true;
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            let analytics = self.analytics.data().cloned();
            if let Some(err) = self.analytics.error().map(str::to_string)
                && analytics.is_none()
                && ui::error_retry(ui, &err)
            {
                refresh_clicked = true;
            }
            let Some(an) = analytics else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie danych…"));
                }
                return;
            };

            // 1) Wymaga uwagi
            attention_card(ui, &self.attention(), &mut nav);

            // 2) Cztery liczby z ostatnich 30 dni
            let rev30: i64 = an.daily_orders.iter().map(|d| d.revenue).sum();
            let cnt30: i64 = an.daily_orders.iter().map(|d| d.count).sum();
            let stock = self.stock.data().map(|s| s.stock);
            let visits = self.visits.data().map(|v| v.page_visits);
            let dash = || "—".to_string();
            ui::columns(ui, 4, |c| {
                ui::stat(&mut c[0], "Przychód · 30 dni", &fmt::money(rev30, "pln"), &format!("od początku {}", fmt::money(an.total_revenue, "pln")), Tone::Success);
                if link_stat(&mut c[1], "Zamówienia · 30 dni", &fmt::int(cnt30), "opłacone, wszystkie waluty") {
                    nav = Some(Route::Orders);
                }
                if link_stat(&mut c[2], "Na stanie", &stock.map(|n| format!("{n} szt.")).unwrap_or_else(dash), "dostępne w sklepie") {
                    nav = Some(Route::Inventory);
                }
                if link_stat(&mut c[3], "Wizyty", &visits.map(fmt::int).unwrap_or_else(dash), "wejścia na stronę") {
                    nav = Some(Route::Analytics);
                }
            });

            // 3) Wykres + ostatnie zamówienia
            ui::columns(ui, 2, |c| {
                ui::section(&mut c[0], "Sprzedaż · 30 dni", |_| {}, |ui| {
                    if cnt30 == 0 {
                        ui::empty(ui, icons::CHART_BAR, "Brak sprzedaży w ostatnich 30 dniach", "");
                    } else {
                        revenue_chart(ui, &an.daily_orders);
                    }
                });
                let orders = self.orders.data().map(|o| o.orders.clone()).unwrap_or_default();
                recent_orders(&mut c[1], &orders, &mut nav);
            });
        });

        if refresh_clicked {
            self.invalidate_all();
        }
        if let Some(r) = nav {
            cx.navigate(r);
        }
    }
}

// --- elementy -------------------------------------------------------------------------------

fn attention_card(ui: &mut Ui, alerts: &[Alert], nav: &mut Option<Route>) {
    let p = pal(ui);
    if alerts.is_empty() {
        ui::card_frame(ui).inner_margin(egui::Margin::symmetric(20, 14)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal(|ui| {
                ui.label(RichText::new(icons::CHECK_CIRCLE).size(20.0).color(p.success));
                ui.label(theme::strong("Wszystko w porządku").color(p.text));
                ui::muted(ui, "— nic nie czeka na Ciebie.");
            });
        });
        return;
    }
    ui::section(ui, "Wymaga uwagi", |_| {}, |ui| {
        for (i, a) in alerts.iter().enumerate() {
            if i > 0 {
                ui::divider(ui);
            }
            ui.horizontal(|ui| {
                let (fg, bg) = a.tone.colors(p);
                let (rect, _) = ui.allocate_exact_size(Vec2::splat(36.0), Sense::hover());
                ui.painter().rect_filled(rect, CornerRadius::same(10), bg);
                ui.painter().text(rect.center(), egui::Align2::CENTER_CENTER, a.icon, egui::FontId::proportional(18.0), fg);
                ui.add_space(6.0);
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 2.0;
                    ui.label(theme::strong(&a.title).color(p.text));
                    ui::faint(ui, &a.detail);
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if ui::button(ui, icons::ARROW_RIGHT, a.action).clicked() {
                        *nav = Some(a.route.clone());
                    }
                });
            });
        }
    });
}

/// Kafelek liczby, który prowadzi do ekranu ze szczegółami.
fn link_stat(ui: &mut Ui, label: &str, value: &str, hint: &str) -> bool {
    let p = pal(ui);
    let rect = ui.scope(|ui| ui::stat(ui, label, value, hint, Tone::Neutral)).response.rect;
    let resp = ui.interact(rect, ui.scope_id().with(("dash_stat", label)), Sense::click()).on_hover_cursor(egui::CursorIcon::PointingHand);
    if resp.hovered() {
        ui.painter().rect_stroke(rect, CornerRadius::same(ui::CARD_RADIUS), Stroke::new(1.5, p.accent), StrokeKind::Inside);
    }
    resp.clicked()
}

/// Jeden status zamówienia zamiast dwóch: najpierw płatność, potem realizacja.
fn order_badge(ui: &mut Ui, o: &RecentOrder) {
    let (text, tone) = match (o.status.as_str(), o.fulfillment_status.as_str()) {
        ("succeeded", "shipped") => ("Wysłane", Tone::Info),
        ("succeeded", "fulfilled") => ("Zrealizowane", Tone::Success),
        ("succeeded", "in_progress") => ("W realizacji", Tone::Accent),
        ("succeeded", "packing") => ("Pakujemy", Tone::Warning),
        ("succeeded", "cancelled") | ("canceled", _) => ("Anulowane", Tone::Danger),
        ("succeeded", _) => ("Do wysyłki", Tone::Warning),
        ("refunded", _) => ("Zwrócone", Tone::Neutral),
        _ => ("Bez płatności", Tone::Neutral),
    };
    ui::badge(ui, text, tone);
}

fn recent_orders(ui: &mut Ui, orders: &[RecentOrder], nav: &mut Option<Route>) {
    let p = pal(ui);
    let mut go_all = false;
    ui::section(
        ui,
        "Ostatnie zamówienia",
        |ui| {
            if ui::button_ghost(ui, icons::ARROW_RIGHT, "Wszystkie").clicked() {
                go_all = true;
            }
        },
        |ui| {
            if orders.is_empty() {
                ui::empty(ui, icons::RECEIPT, "Brak zamówień", "");
                return;
            }
            ui.spacing_mut().item_spacing.y = 0.0;
            for o in orders.iter().take(RECENT) {
                // Tło wiersza rysowane pod treścią (podświetlenie po najechaniu).
                let bg = ui.painter().add(Shape::Noop);
                let inner = ui.scope(|ui| {
                    ui.set_width(ui.available_width());
                    egui::Frame::new().inner_margin(egui::Margin::symmetric(8, 8)).show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 2.0;
                                let name = if o.customer_name.trim().is_empty() { "—" } else { o.customer_name.as_str() };
                                ui.label(theme::strong(name).color(p.text));
                                ui.label(theme::small(format!("{} · {}", o.order_number, fmt::relative(&Value::from(o.created)))).color(p.text_faint));
                            });
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                order_badge(ui, o);
                                ui.add_space(8.0);
                                ui.label(theme::mono(fmt::money(o.amount, &o.currency)).color(p.text));
                            });
                        });
                    });
                });
                let rect = inner.response.rect;
                let resp = ui.interact(rect, ui.scope_id().with(("dash_order", &o.id)), Sense::click()).on_hover_cursor(egui::CursorIcon::PointingHand);
                if resp.hovered() {
                    ui.painter().set(bg, Shape::rect_filled(rect, CornerRadius::same(8), p.surface_alt));
                }
                if resp.clicked() {
                    *nav = Some(Route::OrderDetail(o.id.clone()));
                }
            }
        },
    );
    if go_all {
        *nav = Some(Route::Orders);
    }
}

fn hover_x(hp: &HoverPosition<'_>) -> f64 {
    match hp {
        HoverPosition::NearDataPoint { position, .. } => position.x,
        HoverPosition::Elsewhere { position } => position.x,
    }
}

/// Dzienny przychód (słupki) — przy kilku zamówieniach dziennie czytelniejsze niż linia.
fn revenue_chart(ui: &mut Ui, daily: &[Daily]) {
    let p = pal(ui);
    let days: Vec<String> = daily.iter().map(|d| d.date.clone()).collect();
    let bars: Vec<Bar> = daily
        .iter()
        .enumerate()
        .map(|(i, d)| Bar::new(i as f64, d.revenue as f64 / 100.0).width(0.7).fill(p.accent).stroke(Stroke::NONE))
        .collect();
    let rows = daily.to_vec();
    let pl = date_axis(int_y_axis(plot(ui, "dash_revenue", 260.0), "zł"), &days)
        .label_formatter(move |hp| {
            let d = rows.get(nearest(hover_x(hp), rows.len()))?;
            Some(format!("{}\n{} · {}", common::full_day(&d.date), fmt::money(d.revenue, "pln"), plural(d.count, "zamówienie", "zamówienia", "zamówień")))
        });
    pl.show(ui, |pu| {
        pu.bar_chart(BarChart::new("", bars) /* bez nazwy = bez legendy */);
    });
}

// --- pomocnicze -----------------------------------------------------------------------------

fn now_secs() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// Polska odmiana liczebnika: 1 zamówienie, 2 zamówienia, 5 zamówień, 22 zamówienia.
fn plural(n: i64, one: &str, few: &str, many: &str) -> String {
    let m10 = n % 10;
    let m100 = n % 100;
    let w = if n == 1 {
        one
    } else if (2..=4).contains(&m10) && !(12..=14).contains(&m100) {
        few
    } else {
        many
    };
    format!("{n} {w}")
}

#[cfg(test)]
mod tests {
    use super::plural;

    #[test]
    fn odmiana() {
        assert_eq!(plural(1, "a", "b", "c"), "1 a");
        assert_eq!(plural(3, "a", "b", "c"), "3 b");
        assert_eq!(plural(5, "a", "b", "c"), "5 c");
        assert_eq!(plural(12, "a", "b", "c"), "12 c");
        assert_eq!(plural(22, "a", "b", "c"), "22 b");
        assert_eq!(plural(0, "a", "b", "c"), "0 c");
    }
}
