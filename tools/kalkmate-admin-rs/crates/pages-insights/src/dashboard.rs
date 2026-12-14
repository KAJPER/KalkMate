//! Panel główny — odpowiednik `/admin` (kafelki, magazyn, generator licencji,
//! OpenRouter AI, nowi użytkownicy, wykresy sprzedaży).
//! API: /api/admin/{analytics,visits,stats,gemini-stats,users,stock,backups,orders,licenses}

use kalkmate_core::egui_extras::Column;
use kalkmate_core::egui::{self, CornerRadius, RichText, Sense, Stroke, StrokeKind, Ui};
use kalkmate_core::egui_plot::{Bar, BarChart, HoverPosition, Line, PlotPoints};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Action, Ctx, Page, Remote, Route, Tone};

use crate::common::{self, date_axis, donut, int_y_axis, legend_dot, load, nearest, pct, plot, Refresh};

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
    stock_dirty: bool,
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
            stock_dirty: false,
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
                    self.stock_dirty = false;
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
        let _ = self.analytics.poll_error();
        for e in [self.stats.poll_error(), self.ai.poll_error(), self.users.poll_error(), self.orders.poll_error()].into_iter().flatten() {
            cx.toasts.error(e);
        }
        if self.stock.just_loaded() && !self.stock_dirty
            && let Some(s) = self.stock.data() {
                self.stock_text = s.stock.to_string();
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
            if let Some(err) = self.analytics.error().map(str::to_string)
                && analytics.is_none() && ui::error_retry(ui, &err) {
                    refresh_clicked = true;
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
                    nav = Some(Route::OrdersToShip);
                }
                ui::stat(&mut c[4], "Wizyty", &visits.map(fmt::int).unwrap_or_else(|| "—".into()), "Wejścia na stronę", Tone::Accent);
            });

            // Generator licencji + magazyn
            ui::columns(ui, 2, |c| {
                self.license_generator(&mut c[0], cx, &mut nav);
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
    let resp = ui.interact(rect, ui.scope_id().with(("stat", label)), Sense::click()).on_hover_cursor(egui::CursorIcon::PointingHand);
    if resp.hovered() {
        ui.painter().rect_stroke(rect, CornerRadius::same(ui::CARD_RADIUS), Stroke::new(1.5, p.accent), StrokeKind::Inside);
    }
    resp.clicked()
}

// --- karty --------------------------------------------------------------------------------------

impl DashboardPage {
    fn license_generator(&mut self, ui: &mut Ui, cx: &mut Ctx, nav: &mut Option<Route>) {
        let p = pal(ui);
        let busy = self.generate.is_running();
        let mut to_generate: Option<u32> = None;
        let mut copy: Option<String> = None;
        let mut go_licenses = false;
        let ctx = ui.ctx().clone();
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
                    ui::spinner_row(ui, "Generowanie…");
                }
            });
            if !self.codes.is_empty() {
                ui::divider(ui);
                ui.horizontal(|ui| {
                    ui.label(theme::strong(format!("Wygenerowane ({})", self.codes.len())).color(p.text));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui::button_ghost(ui, icons::COPY, "Kopiuj wszystkie").clicked() {
                            copy = Some(self.codes.join("\n"));
                        }
                    });
                });
                egui::ScrollArea::vertical().max_height(220.0).auto_shrink([false, true]).show(ui, |ui| {
                    for code in &self.codes {
                        ui.horizontal(|ui| {
                            ui.label(theme::mono(code).color(p.success));
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui::button_ghost(ui, icons::COPY, "Kopiuj").clicked() {
                                    copy = Some(code.clone());
                                }
                            });
                        });
                    }
                });
            }
            ui::divider(ui);
            if ui::button_ghost(ui, icons::LIST, "Zarządzaj licencjami").clicked() {
                go_licenses = true;
            }
        });
        if let Some(n) = to_generate {
            let api = cx.api.clone();
            let days = self.duration_days;
            self.codes.clear();
            self.generate.start(&ctx, move || api.post("/api/admin/licenses", &json!({ "count": n, "durationDays": days })));
        }
        if let Some(text) = copy {
            let n = text.lines().count();
            ctx.copy_text(text);
            cx.toasts.info(if n > 1 { "Skopiowano wszystkie licencje" } else { "Skopiowano licencję" });
        }
        if go_licenses {
            *nav = Some(Route::Licenses);
        }
    }

    fn stock_card(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        let p = pal(ui);
        let saving = self.stock_save.is_running();
        let loaded = self.stock.data().is_some();
        let parsed = self.stock_text.trim().parse::<i64>().ok().filter(|n| (0..=9999).contains(n));
        let mut save = false;
        ui::section(ui, "Stan magazynowy", |_| {}, |ui| {
            ui::muted(ui, "Liczba „szt. dostępnych” na stronie głównej sklepu.");
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                let r = ui.add_enabled(
                    loaded && !saving,
                    egui::TextEdit::singleline(&mut self.stock_text).desired_width(110.0).align(egui::Align2::CENTER_CENTER).font(theme::ts_stat()).hint_text("11"),
                );
                if r.changed() {
                    self.stock_dirty = true;
                }
                if r.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) && parsed.is_some() {
                    save = true;
                }
                ui.label(RichText::new("szt. dostępnych").color(p.text_muted));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    let label = if saving { "Zapisuję…" } else { "Zapisz" };
                    if ui.add_enabled_ui(parsed.is_some() && !saving && loaded, |ui| ui::button_primary(ui, icons::FLOPPY_DISK, label)).inner.clicked() {
                        save = true;
                    }
                });
            });
            if !self.stock_text.trim().is_empty() && parsed.is_none() {
                ui::faint(ui, "Podaj liczbę całkowitą od 0 do 9999.");
            }
        });
        if save
            && let Some(n) = parsed {
                let api = cx.api.clone();
                self.stock_save.start(ui.ctx(), move || {
                    let _: Value = api.post("/api/admin/stock", &json!({ "stock": n }))?;
                    Ok(n)
                });
            }
    }
}

fn subscription_badge(ui: &mut Ui, sub: &Option<SubInfo>) {
    match sub {
        None => {
            ui::badge(ui, "Brak", Tone::Neutral);
        }
        Some(s) => {
            let (text, tone) = match s.status.as_str() {
                "active" => ("Aktywna", Tone::Success),
                "trial" => ("Trial", Tone::Info),
                "cancelled" => ("Anulowana", Tone::Warning),
                "expired" => ("Wygasła", Tone::Neutral),
                other => (other, Tone::Neutral),
            };
            ui::badge(ui, text, tone);
        }
    }
}

fn recent_users(ui: &mut Ui, users: &[RecentUser], total: i64, nav: &mut Option<Route>) {
    let p = pal(ui);
    let mut go = false;
    ui::section(ui, &format!("Ostatnio zarejestrowani użytkownicy ({} kont)", fmt::int(total)), |ui| {
        if ui::button_ghost(ui, icons::ARROW_RIGHT, "Zobacz wszystkich").clicked() {
            go = true;
        }
    }, |ui| {
        if users.is_empty() {
            ui::empty(ui, icons::USERS, "Brak użytkowników", "");
            return;
        }
        ui::table(ui, "dash_users").id_salt("dash_users")
            .column(Column::remainder().at_least(160.0))
            .column(Column::remainder().at_least(200.0))
            .column(Column::exact(110.0))
            .column(Column::exact(110.0))
            .column(Column::exact(90.0))
            .header(ui::HEADER_HEIGHT, |mut h| {
                h.col(|ui| ui::th(ui, "Imię"));
                h.col(|ui| ui::th(ui, "E-mail"));
                h.col(|ui| ui::th(ui, "Subskrypcja"));
                h.col(|ui| ui::th(ui, "Dołączył"));
                h.col(|ui| ui::th(ui, "Licencje"));
            })
            .body(|body| {
                body.rows(ui::ROW_HEIGHT, users.len(), |mut row| {
                    let u = &users[row.index()];
                    row.col(|ui| {
                        ui.label(RichText::new(u.name.as_deref().filter(|n| !n.is_empty()).unwrap_or("Brak imienia")).color(p.text));
                    });
                    row.col(|ui| {
                        ui.label(RichText::new(&u.email).color(p.text_muted));
                    });
                    row.col(|ui| subscription_badge(ui, &u.subscription));
                    row.col(|ui| {
                        ui.label(RichText::new(fmt::date(&common::date_value(&u.created_at))).color(p.text_muted));
                    });
                    row.col(|ui| {
                        ui.label(theme::mono(u.licenses_used.to_string()).color(if u.licenses_used > 0 { p.accent } else { p.text_faint }));
                    });
                });
            });
    });
    if go {
        *nav = Some(Route::Users);
    }
}

fn payment_badge(ui: &mut Ui, status: &str) {
    let (text, tone) = match status {
        "succeeded" => ("Opłacone", Tone::Success),
        "requires_payment_method" => ("Oczekuje na płatność", Tone::Warning),
        "canceled" => ("Anulowane", Tone::Danger),
        "refunded" => ("Zwrócone", Tone::Neutral),
        other => (other, Tone::Neutral),
    };
    ui::badge(ui, text, tone);
}

fn fulfillment_badge(ui: &mut Ui, status: &str, payment: &str) {
    if payment != "succeeded" {
        return;
    }
    let (text, tone) = match status {
        "shipped" | "fulfilled" => ("Wysłane", Tone::Success),
        "in_progress" => ("W realizacji", Tone::Info),
        "cancelled" => ("Anulowane", Tone::Danger),
        _ => ("Do wysyłki", Tone::Warning),
    };
    ui::badge(ui, text, tone);
}

fn recent_orders(ui: &mut Ui, orders: &[RecentOrder], nav: &mut Option<Route>) {
    let p = pal(ui);
    let mut go_all = false;
    let mut open: Option<String> = None;
    ui::section(ui, "Ostatnie zamówienia", |ui| {
        if ui::button_ghost(ui, icons::ARROW_RIGHT, "Wszystkie zamówienia").clicked() {
            go_all = true;
        }
    }, |ui| {
        if orders.is_empty() {
            ui::empty(ui, icons::RECEIPT, "Brak zamówień", "");
            return;
        }
        ui::table(ui, "dash_orders").id_salt("dash_orders")
            .column(Column::exact(130.0))
            .column(Column::remainder().at_least(160.0))
            .column(Column::exact(120.0))
            .column(Column::exact(170.0))
            .column(Column::exact(110.0))
            .column(Column::exact(140.0))
            .header(ui::HEADER_HEIGHT, |mut h| {
                h.col(|ui| ui::th(ui, "Numer"));
                h.col(|ui| ui::th(ui, "Klient"));
                h.col(|ui| ui::th(ui, "Kwota"));
                h.col(|ui| ui::th(ui, "Płatność"));
                h.col(|ui| ui::th(ui, "Realizacja"));
                h.col(|ui| ui::th(ui, "Data"));
            })
            .body(|body| {
                body.rows(ui::ROW_HEIGHT, orders.len(), |mut row| {
                    let o = &orders[row.index()];
                    row.col(|ui| {
                        if ui.add(egui::Button::new(theme::mono(&o.order_number).color(p.accent)).frame(false)).on_hover_cursor(egui::CursorIcon::PointingHand).clicked() {
                            open = Some(o.id.clone());
                        }
                    });
                    row.col(|ui| {
                        ui.label(RichText::new(&o.customer_name).color(p.text));
                    });
                    row.col(|ui| {
                        ui.label(theme::mono(fmt::money(o.amount, &o.currency)).color(p.text));
                    });
                    row.col(|ui| payment_badge(ui, &o.status));
                    row.col(|ui| fulfillment_badge(ui, &o.fulfillment_status, &o.status));
                    row.col(|ui| {
                        ui.label(RichText::new(fmt::datetime(&Value::from(o.created))).color(p.text_muted));
                    });
                });
            });
    });
    if go_all {
        *nav = Some(Route::Orders);
    }
    if let Some(id) = open {
        *nav = Some(Route::OrderDetail(id));
    }
}

fn ai_card(ui: &mut Ui, ai: &AiStats, nav: &mut Option<Route>) {
    let p = pal(ui);
    let mut go = false;
    ui::section(ui, "OpenRouter AI", |ui| {
        if ui::button_ghost(ui, icons::ARROW_RIGHT, "Szczegóły i koszty").clicked() {
            go = true;
        }
    }, |ui| {
        ui::muted(ui, "Statystyki zużycia i szacowane koszty (rozmowy AI Chat)");
        ui::columns(ui, 5, |c| {
            ui::stat(&mut c[0], "Zapytania", &fmt::int(ai.overview.total_requests), "", Tone::Accent);
            ui::stat(&mut c[1], "Wiadomości", &fmt::int(ai.overview.total_messages), "", Tone::Accent);
            ui::stat(&mut c[2], "Użytkownicy", &fmt::int(ai.overview.unique_users_using_chat), "korzystających z czatu", Tone::Accent);
            ui::stat(&mut c[3], "Tokeny (szac.)", &common::tokens(ai.tokens.total_estimated), "", Tone::Accent);
            ui::stat(&mut c[4], "Koszt (szac.)", &common::usd(ai.cost.total_estimated, 2), "", Tone::Accent);
        });
        if !ai.top_users.is_empty() {
            ui.add_space(4.0);
            ui.label(theme::strong("Top użytkownicy AI Chat").color(p.text));
            let top: Vec<&AiTopUser> = ai.top_users.iter().take(5).collect();
            ui::table(ui, "dash_ai_top").id_salt("dash_ai_top")
                .column(Column::exact(40.0))
                .column(Column::remainder().at_least(160.0))
                .column(Column::remainder().at_least(200.0))
                .column(Column::exact(110.0))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "#"));
                    h.col(|ui| ui::th(ui, "Imię"));
                    h.col(|ui| ui::th(ui, "E-mail"));
                    h.col(|ui| ui::th(ui, "Wiadomości"));
                })
                .body(|body| {
                    body.rows(ui::ROW_HEIGHT, top.len(), |mut row| {
                        let u = top[row.index()];
                        let rank = row.index() + 1;
                        row.col(|ui| {
                            ui.label(theme::mono(rank.to_string()).color(p.text_faint));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(u.name.as_deref().filter(|n| !n.is_empty()).unwrap_or("Brak imienia")).color(p.text));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(&u.email).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(theme::mono(u.message_count.to_string()).color(p.accent));
                        });
                    });
                });
        }
    });
    if go {
        *nav = Some(Route::Ai);
    }
}

// --- wykresy -------------------------------------------------------------------------------------

fn hover_x(hp: &HoverPosition<'_>) -> f64 {
    match hp {
        HoverPosition::NearDataPoint { position, .. } => position.x,
        HoverPosition::Elsewhere { position } => position.x,
    }
}

fn revenue_chart(ui: &mut Ui, daily: &[Daily]) {
    let p = pal(ui);
    let days: Vec<String> = daily.iter().map(|d| d.date.clone()).collect();
    let pts: Vec<[f64; 2]> = daily.iter().enumerate().map(|(i, d)| [i as f64, d.revenue as f64 / 100.0]).collect();
    let rows = daily.to_vec();
    let pl = date_axis(int_y_axis(plot(ui, "dash_revenue", 300.0), "zł"), &days).label_formatter(move |hp| {
        let d = rows.get(nearest(hover_x(hp), rows.len()))?;
        Some(format!("{}\nPrzychód: {}\nZamówienia: {}", common::full_day(&d.date), fmt::money(d.revenue, "pln"), d.count))
    });
    pl.show(ui, |pu| {
        pu.line(Line::new("Przychód (zł)", PlotPoints::new(pts)).color(p.accent).width(2.5).fill(0.0).fill_alpha(0.12));
    });
}

fn orders_chart(ui: &mut Ui, daily: &[Daily]) {
    let p = pal(ui);
    let days: Vec<String> = daily.iter().map(|d| d.date.clone()).collect();
    let bars: Vec<Bar> = daily.iter().enumerate().map(|(i, d)| Bar::new(i as f64, d.count as f64).fill(p.info)).collect();
    let rows = daily.to_vec();
    let pl = date_axis(int_y_axis(plot(ui, "dash_orders", 250.0), "szt."), &days).label_formatter(move |hp| {
        let d = rows.get(nearest(hover_x(hp), rows.len()))?;
        Some(format!("{}\nZamówienia: {}", common::full_day(&d.date), d.count))
    });
    pl.show(ui, |pu| {
        pu.bar_chart(BarChart::new("Zamówienia", bars).color(p.info).width(0.7));
    });
}

fn status_chart(ui: &mut Ui, an: &Analytics) {
    let p = pal(ui);
    let parts = [(an.succeeded_orders, p.success, "Opłacone"), (an.pending_orders, p.warning, "Oczekujące"), (an.canceled_orders, p.danger, "Anulowane")];
    let total: i64 = parts.iter().map(|x| x.0).sum();
    ui.vertical_centered(|ui| {
        ui.add_space(8.0);
        donut(ui, &parts.map(|(v, c, _)| (v, c)), 160.0);
    });
    if total == 0 {
        ui::faint(ui, "Brak danych do wyświetlenia");
    }
    for (v, color, name) in parts {
        ui.horizontal(|ui| {
            legend_dot(ui, color, name);
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.label(theme::mono(format!("{} ({}%)", fmt::int(v), pct(v, total))).color(p.text));
            });
        });
    }
    ui.add_space(6.0);
}

fn ai_chart(ui: &mut Ui, daily: &[AiDay]) {
    let p = pal(ui);
    let days: Vec<String> = daily.iter().map(|d| d.date.clone()).collect();
    let assistant: Vec<[f64; 2]> = daily.iter().enumerate().map(|(i, d)| [i as f64, d.assistant_messages as f64]).collect();
    let user: Vec<[f64; 2]> = daily.iter().enumerate().map(|(i, d)| [i as f64, d.user_messages as f64]).collect();
    let rows = daily.to_vec();
    let pl = date_axis(int_y_axis(plot(ui, "dash_ai", 250.0), "wiad."), &days).label_formatter(move |hp| {
        let d = rows.get(nearest(hover_x(hp), rows.len()))?;
        Some(format!(
            "{}\nOdpowiedzi AI: {}\nPytania użytkowników: {}\nŁącznie: {}",
            common::full_day(&d.date),
            d.assistant_messages,
            d.user_messages,
            d.assistant_messages + d.user_messages
        ))
    });
    pl.show(ui, |pu| {
        pu.line(Line::new("Odpowiedzi AI", PlotPoints::new(assistant)).color(p.accent).width(2.5));
        pu.line(Line::new("Pytania użytkowników", PlotPoints::new(user)).color(p.info).width(2.0));
    });
}
