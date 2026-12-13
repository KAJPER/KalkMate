//! Panel główny — odpowiednik `/admin` (kafelki, magazyn, generator licencji,
//! OpenRouter AI, nowi użytkownicy, wykresy sprzedaży).
//! API: /api/admin/{analytics,visits,stats,gemini-stats,users,stock,backups,orders,licenses}

use kalkmate_core::egui::{self, CornerRadius, RichText, Sense, Stroke, StrokeKind, Ui};
use kalkmate_core::egui_plot::{Bar, BarChart, HoverPosition, Line, PlotPoints};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Action, Ctx, Page, Remote, Route, Tone};

use crate::common::{self, bar, date_axis, donut, int_y_axis, legend_dot, load, nearest, pct, plot, Refresh};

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
    total_revenue: i64,
    total_refunded: i64,
    refunded_orders: i64,
    total_orders: i64,
    succeeded_orders: i64,
    pending_orders: i64,
    canceled_orders: i64,
    fulfilled_orders: i64,
    unfulfilled_orders: i64,
    daily_orders: Vec<Daily>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Visits {
    page_visits: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Users {
    total: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Subs {
    total: i64,
    active: i64,
    trial: i64,
    expired: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Lics {
    used: i64,
    available: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Stats {
    users: Users,
    subscriptions: Subs,
    licenses: Lics,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct AiOverview {
    total_requests: i64,
    total_messages: i64,
    unique_users_using_chat: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct AiTokens {
    total_estimated: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct AiCost {
    total_estimated: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct AiTopUser {
    email: String,
    name: Option<String>,
    message_count: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct AiDay {
    date: String,
    user_messages: i64,
    assistant_messages: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct AiStats {
    overview: AiOverview,
    tokens: AiTokens,
    cost: AiCost,
    top_users: Vec<AiTopUser>,
    daily_activity: Vec<AiDay>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct SubInfo {
    status: String,
    trial_ends_at: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct RecentUser {
    id: String,
    email: String,
    name: Option<String>,
    created_at: String,
    subscription: Option<SubInfo>,
    licenses_used: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct UsersList {
    users: Vec<RecentUser>,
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
struct OrdersList {
    orders: Vec<RecentOrder>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Generated {
    codes: Vec<String>,
}

// --- strona ---------------------------------------------------------------------------------

pub struct DashboardPage {
    analytics: Remote<Analytics>,
    visits: Remote<Visits>,
    stats: Remote<Stats>,
    ai: Remote<AiStats>,
    users: Remote<UsersList>,
    stock: Remote<Stock>,
    backups: Remote<BackupInfo>,
    orders: Remote<OrdersList>,
    refresh: Refresh,
    // magazyn
    stock_text: String,
    stock_save: Action<i64>,
    // generator licencji
    duration_days: u32,
    generate: Action<Generated>,
    codes: Vec<String>,
}

impl Default for DashboardPage {
    fn default() -> Self {
        Self {
            analytics: Remote::default(),
            visits: Remote::default(),
            stats: Remote::default(),
            ai: Remote::default(),
            users: Remote::default(),
            stock: Remote::default(),
            backups: Remote::default(),
            orders: Remote::default(),
            refresh: Refresh::default(),
            stock_text: String::new(),
            stock_save: Action::default(),
            duration_days: 30,
            generate: Action::default(),
            codes: Vec::new(),
        }
    }
}

impl DashboardPage {
    fn invalidate_all(&mut self) {
        self.analytics.invalidate();
        self.visits.invalidate();
        self.stats.invalidate();
        self.ai.invalidate();
        self.users.invalidate();
        self.stock.invalidate();
        self.backups.invalidate();
        self.orders.invalidate();
        self.refresh.reset();
    }

    fn any_loading(&mut self) -> bool {
        let a = self.analytics.is_loading();
        let b = self.visits.is_loading();
        let c = self.stats.is_loading();
        let d = self.ai.is_loading();
        let e = self.users.is_loading();
        let f = self.stock.is_loading();
        let g = self.backups.is_loading();
        let h = self.orders.is_loading();
        a || b || c || d || e || f || g || h
    }

    fn load_all(&mut self, ui: &Ui, cx: &Ctx) {
        let ctx = ui.ctx();
        load(&mut self.analytics, ctx, cx.api, "/api/admin/analytics");
        load(&mut self.visits, ctx, cx.api, "/api/admin/visits");
        load(&mut self.stats, ctx, cx.api, "/api/admin/stats");
        load(&mut self.ai, ctx, cx.api, "/api/admin/gemini-stats");
        load(&mut self.users, ctx, cx.api, "/api/admin/users?limit=10");
        load(&mut self.stock, ctx, cx.api, "/api/admin/stock");
        load(&mut self.backups, ctx, cx.api, "/api/admin/backups");
        load(&mut self.orders, ctx, cx.api, "/api/admin/orders?limit=8");
    }

    fn poll_actions(&mut self, cx: &mut Ctx) {
        if let Some(res) = self.stock_save.poll() {
            match res {
                Ok(n) => {
                    cx.toasts.success(format!("Zapisano stan magazynowy: {n} szt."));
                    self.stock.invalidate();
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.generate.poll() {
            match res {
                Ok(g) => {
                    cx.toasts.success(format!("Wygenerowano licencje: {}", g.codes.len()));
                    self.codes = g.codes;
                    self.stats.invalidate();
                }
                Err(e) => cx.toasts.error(format!("Nie udało się wygenerować licencji: {e}")),
            }
        }
        // Tylko pierwsze ładowanie głównych danych pokazuje błąd jako toast.
        for e in [self.analytics.poll_error(), self.stats.poll_error(), self.ai.poll_error(), self.users.poll_error(), self.orders.poll_error()].into_iter().flatten() {
            cx.toasts.error(e);
        }
        if self.stock.just_loaded() {
            if let Some(s) = self.stock.data() {
                self.stock_text = s.stock.to_string();
            }
        }
    }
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
        self.poll_actions(cx);

        let loading = self.any_loading();
        let mut nav: Option<Route> = None;
        let mut refresh_clicked = false;

        ui::page(ui, |ui| {
            ui::page_header(ui, "Panel", "Zarządzanie KalkMate — sprzedaż, licencje, AI i użytkownicy", |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    refresh_clicked = true;
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            let analytics = self.analytics.data().cloned();
            if let Some(err) = self.analytics.error().map(str::to_string) {
                if analytics.is_none() {
                    ui::callout(ui, Tone::Danger, &format!("Nie udało się załadować danych: {err}"));
                }
            }
            let Some(an) = analytics else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie danych…"));
                }
                return;
            };

            // Ostrzeżenie o starej kopii bazy
            if let Some(b) = self.backups.data().cloned() {
                let age_h = b
                    .last_at
                    .as_deref()
                    .and_then(|s| fmt::parse_dt(&common::date_value(s)))
                    .map(|d| (now_secs() - d.timestamp()) as f64 / 3600.0);
                let stale = age_h.is_none_or(|h| h > 30.0);
                if stale {
                    let text = if b.last_at.is_some() { "Ostatnia kopia bazy ma ponad dobę" } else { "Nie ma jeszcze żadnej kopii bazy" };
                    ui::callout(ui, Tone::Danger, &format!("{text} — sprawdź kopie albo zrób kopię teraz."));
                    if ui::button(ui, icons::DATABASE, "Przejdź do kopii bazy").clicked() {
                        nav = Some(Route::Backups);
                    }
                }
            }

            // Kafelki sprzedaży
            let visits = self.visits.data().map(|v| v.page_visits);
            ui::columns(ui, 5, |c| {
                ui::stat(&mut c[0], "Przychód", &fmt::money(an.total_revenue, "pln"), &format!("{} opłaconych · przeliczone na PLN", an.succeeded_orders), Tone::Success);
                ui::stat(&mut c[1], "Zwrócono", &fmt::money(an.total_refunded, "pln"), &format!("{} anulowanych — pieniądze oddane", an.refunded_orders), Tone::Danger);
                ui::stat(&mut c[2], "Zamówienia", &fmt::int(an.total_orders), &format!("{} oczekujących", an.pending_orders), Tone::Info);
                if clickable_stat(&mut c[3], "Do wysyłki", &fmt::int(an.unfulfilled_orders), &format!("{} wysłanych · kliknij, aby otworzyć", an.fulfilled_orders), Tone::Warning) {
                    nav = Some(Route::Orders);
                }
                ui::stat(&mut c[4], "Wizyty", &visits.map(fmt::int).unwrap_or_else(|| "—".into()), "Wejścia na stronę", Tone::Accent);
            });

            // Generator licencji + magazyn
            ui::columns(ui, 2, |c| {
                self.license_generator(&mut c[0], &mut nav);
                self.stock_card(&mut c[1], cx);
            });

            // Statystyki kont
            if let Some(st) = self.stats.data().cloned() {
                ui::columns(ui, 4, |c| {
                    ui::stat(&mut c[0], "Użytkownicy", &fmt::int(st.users.total), "Zarejestrowanych kont", Tone::Neutral);
                    ui::stat(&mut c[1], "Subskrypcje", &fmt::int(st.subscriptions.total), &format!("{} aktywnych", st.subscriptions.active), Tone::Neutral);
                    ui::stat(&mut c[2], "Triale", &fmt::int(st.subscriptions.trial), &format!("{} wygasłych", st.subscriptions.expired), Tone::Neutral);
                    ui::stat(&mut c[3], "Licencje wolne", &fmt::int(st.licenses.available), &format!("{} użytych", st.licenses.used), Tone::Neutral);
                });
            }

            // Ostatnie zamówienia
            if let Some(o) = self.orders.data().cloned() {
                recent_orders(ui, &o.orders, &mut nav);
            }

            // OpenRouter AI
            if let Some(ai) = self.ai.data().cloned() {
                ai_card(ui, &ai, &mut nav);
            }

            // Nowi użytkownicy
            if let Some(u) = self.users.data().cloned() {
                let total = self.stats.data().map(|s| s.users.total).unwrap_or(0);
                recent_users(ui, &u.users, total, &mut nav);
            }

            // Wykresy
            ui::section(ui, "Przychód ze sprzedaży (30 dni)", |_| {}, |ui| {
                ui::muted(ui, "Dzienny przychód w PLN (zamówienia opłacone, przeliczone po kursie orientacyjnym)");
                revenue_chart(ui, &an.daily_orders);
            });
            ui::columns(ui, 3, |c| {
                ui::section(&mut c[0], "Sprzedane sztuki (30 dni)", |_| {}, |ui| {
                    ui::muted(ui, "Dzienna liczba zamówień");
                    orders_chart(ui, &an.daily_orders);
                });
                ui::section(&mut c[1], "Status zamówień", |_| {}, |ui| {
                    ui::muted(ui, "Proporcja wszystkich transakcji");
                    status_chart(ui, &an);
                });
                ui::section(&mut c[2], "Ruch AI (7 dni)", |_| {}, |ui| {
                    ui::muted(ui, "Wiadomości od AI i użytkowników");
                    if ai_has_data(&self.ai.data().cloned()) {
                        if let Some(ai) = self.ai.data().cloned() {
                            ai_chart(ui, &ai.daily_activity);
                        }
                    } else {
                        ui::empty(ui, icons::CHART_LINE, "Brak danych AI", "");
                    }
                });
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

fn ai_has_data(ai: &Option<AiStats>) -> bool {
    ai.as_ref().is_some_and(|a| !a.daily_activity.is_empty())
}

fn now_secs() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// Kafelek statystyki, który reaguje na kliknięcie (obramowanie w kolorze akcentu przy najechaniu).
fn clickable_stat(ui: &mut Ui, label: &str, value: &str, hint: &str, tone: Tone) -> bool {
    let p = pal(ui);
    let rect = ui.scope(|ui| ui::stat(ui, label, value, hint, tone)).response.rect;
    let resp = ui.interact(rect, ui.id().with(("stat", label)), Sense::click()).on_hover_cursor(egui::CursorIcon::PointingHand);
    if resp.hovered() {
        ui.painter().rect_stroke(rect, CornerRadius::same(ui::CARD_RADIUS), Stroke::new(1.5, p.accent), StrokeKind::Inside);
    }
    resp.clicked()
}

// --- karty --------------------------------------------------------------------------------------

impl DashboardPage {
    fn license_generator(&mut self, ui: &mut Ui, nav: &mut Option<Route>) {
        let p = pal(ui);
        let busy = self.generate.is_running();
        let mut to_generate: Option<u32> = None;
        let mut copy_all = false;
        let mut copy_one: Option<String> = None;
        let mut go_licenses = false;
        ui::section(ui, "Generator licencji", |_| {}, |ui| {
            ui::muted(ui, "Kody dostępu do AI Chat. Format: 16 znaków (a-z, 1-9, -+=%).");
            ui::field(ui, "Okres dostępu", |ui| {
                ui::tabs(ui, &mut self.duration_days, &[(7, "Tydzień · 7 dni"), (30, "Miesiąc · 30 dni"), (90, "3 miesiące · 90 dni")]);
            });
            ui.horizontal(|ui| {
                for n in [1u32, 5, 10] {
                    let label = format!("Generuj {n}");
                    let r = ui.add_enabled_ui(!busy, |ui| if n == 1 { ui::button_primary(ui, icons::KEY, &label) } else { ui::button(ui, icons::KEY, &label) }).inner;
                    if r.clicked() {
                        to_generate = Some(n);
                    }
                }
                if busy {
                    ui::spinner_row(ui, "Generowanie licencji…");
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui::button_ghost(ui, icons::LIST, "Wszystkie licencje").clicked() {
                        go_licenses = true;
                    }
                });
            });
            if !self.codes.is_empty() {
                ui::divider(ui);
                ui.horizontal(|ui| {
                    ui.label(theme::strong(format!("Wygenerowane ({})", self.codes.len())).color(p.text));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui::button_ghost(ui, icons::COPY, "Kopiuj wszystkie").clicked() {
                            copy_all = true;
                        }
                    });
                });
                egui::ScrollArea::vertical().max_height(220.0).auto_shrink([false, true]).show(ui, |ui| {
                    for code in &self.codes {
                        ui.horizontal(|ui| {
                            ui.label(theme::mono(code).color(p.success));
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui::button_ghost(ui, icons::COPY, "Kopiuj").clicked() {
                                    copy_one = Some(code.clone());
                                }
                            });
                        });
                    }
                });
            }
        });
        if let Some(n) = to_generate {
            let api = self.api_for_actions.clone();
            let days = self.duration_days;
            let _ = (api, days, n);
        }
        let _ = (copy_all, copy_one, go_licenses, nav);
    }

    fn stock_card(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        let _ = (ui, cx);
    }
}
