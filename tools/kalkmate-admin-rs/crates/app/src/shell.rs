//! Powłoka aplikacji: logowanie, menu boczne, routing, ustawienia.

use kalkmate_core::desktop::{self, Settings};
use kalkmate_core::egui::{self, Align, CornerRadius, Layout, Margin, RichText, Stroke, Vec2};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{icons, ui, Action, Api, Ctx, Page, Route, Toasts, Tone};

use kalkmate_pages_blog::BlogPage;
use kalkmate_pages_catalog::{CouponsPage, DevicesPage, InventoryPage, LicensesPage};
use kalkmate_pages_flasher::FlasherPage;
use kalkmate_pages_insights::{AiPage, AnalyticsPage, DashboardPage, UsersPage};
use kalkmate_pages_mail::{MailboxPage, MailingPage, NewsletterPage};
use kalkmate_pages_order_detail::OrderDetailPage;
use kalkmate_pages_orders::{FulfillmentPage, OrdersPage};
use kalkmate_pages_shop::ShopPage;
use kalkmate_pages_extra::{RentalsPage, AffiliatesPage, ReviewsPage, SupportPage, AssistantPage, MailMasterPage, FwUpdatePage, ModeratorsPage};
use kalkmate_pages_tools::{BackupsPage, CapturesPage, LabelsPage, RemotePage};

struct NavItem {
    route: Route,
    icon: &'static str,
    label: &'static str,
}

const fn item(route: Route, icon: &'static str, label: &'static str) -> NavItem {
    NavItem { route, icon, label }
}

fn nav_groups() -> Vec<(&'static str, Vec<NavItem>)> {
    vec![
        ("Sprzedaż", vec![
            item(Route::Dashboard, icons::SQUARES_FOUR, "Dashboard"),
            item(Route::Orders, icons::SHOPPING_CART, "Zamówienia"),
            item(Route::Fulfillment, icons::LIST_CHECKS, "Realizacja"),
            item(Route::Rentals, icons::CALENDAR_CHECK, "Wypożyczenia"),
            item(Route::Coupons, icons::TICKET, "Kupony"),
            item(Route::Affiliates, icons::HANDSHAKE, "Program partnerski"),
            item(Route::Shop, icons::STOREFRONT, "Sklep"),
        ]),
        ("Marketing", vec![
            item(Route::Analytics, icons::CHART_LINE_UP, "Analityka"),
            item(Route::Blog, icons::NEWSPAPER, "Blog"),
            item(Route::Newsletter, icons::MEGAPHONE, "Newsletter"),
            item(Route::Mailing, icons::PAPER_PLANE_TILT, "Mailing"),
            item(Route::Reviews, icons::STAR, "Opinie"),
        ]),
        ("Klienci", vec![
            item(Route::Users, icons::USERS, "Użytkownicy"),
            item(Route::Mailbox, icons::ENVELOPE_SIMPLE, "Poczta"),
            item(Route::MailMaster, icons::CARDS, "Pocztamaster"),
            item(Route::Support, icons::CHATS_CIRCLE, "Czat klientów"),
            item(Route::Assistant, icons::SPARKLE, "Asystent AI"),
        ]),
        ("Urządzenia", vec![
            item(Route::Devices, icons::CALCULATOR, "Urządzenia"),
            item(Route::Licenses, icons::KEY, "Licencje"),
            item(Route::FwUpdate, icons::CLOUD_ARROW_UP, "Aktualizacje firmware"),
            item(Route::Remote, icons::MONITOR, "Zdalna pomoc"),
            item(Route::Captures, icons::IMAGES, "Galeria zdjęć"),
        ]),
        ("Magazyn", vec![
            item(Route::Inventory, icons::PACKAGE, "Magazyn"),
            item(Route::Labels, icons::SCISSORS, "Krajalnica etykiet"),
        ]),
        ("System", vec![
            item(Route::Ai, icons::ROBOT, "OpenRouter AI"),
            item(Route::Backups, icons::DATABASE, "Kopie bazy"),
            item(Route::Moderators, icons::USER_GEAR, "Moderatorzy"),
        ]),
    ]
}

pub struct App {
    api: Api,
    toasts: Toasts,
    settings: Settings,
    route: Route,
    pending_nav: Option<Route>,
    login: LoginState,
    printers: Vec<String>,

    dashboard: DashboardPage,
    orders: OrdersPage,
    fulfillment: FulfillmentPage,
    /// Szczegóły zamówienia otwarte z kolejki realizacji (powrót i podświetlenie menu → Realizacja).
    detail_from_queue: bool,
    order_detail: OrderDetailPage,
    licenses: LicensesPage,
    coupons: CouponsPage,
    mailbox: MailboxPage,
    newsletter: NewsletterPage,
    mailing: MailingPage,
    ai: AiPage,
    devices: DevicesPage,
    captures: CapturesPage,
    users: UsersPage,
    inventory: InventoryPage,
    labels: LabelsPage,
    remote: RemotePage,
    backups: BackupsPage,
    analytics: AnalyticsPage,
    blog: BlogPage,
    shop: ShopPage,
    rentals: RentalsPage,
    affiliates: AffiliatesPage,
    reviews: ReviewsPage,
    support: SupportPage,
    assistant: AssistantPage,
    mailmaster: MailMasterPage,
    fw_update: FwUpdatePage,
    moderators: ModeratorsPage,
    collapsed: std::collections::HashSet<&'static str>,
    flasher: FlasherPage,
}

#[derive(Default)]
struct LoginState {
    code: String,
    action: Action<()>,
    error: Option<String>,
}

impl App {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        theme::install(&cc.egui_ctx);
        std::thread::spawn(desktop::purge_temp_files);
        egui_extras::install_image_loaders(&cc.egui_ctx);
        let settings = Settings::load();
        apply_theme(&cc.egui_ctx, &settings.theme);
        let base = std::env::var("KALKMATE_URL").unwrap_or_else(|_| kalkmate_core::api::DEFAULT_BASE_URL.to_string());
        // Osobny plik sesji dla każdego serwera — sesja produkcyjna nie trafi na inny adres.
        let session_name = if base.trim_end_matches('/') == kalkmate_core::api::DEFAULT_BASE_URL.trim_end_matches('/') {
            "session.txt".to_string()
        } else {
            let host: String = base.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
            format!("session-{host}.txt")
        };
        let session_file = desktop::config_dir().join(session_name);
        let api = Api::new(base, Some(session_file));
        let mut app = Self {
            api,
            toasts: Toasts::default(),
            settings,
            route: Route::Dashboard,
            pending_nav: None,
            login: LoginState::default(),
            printers: Vec::new(),
            dashboard: Default::default(),
            orders: Default::default(),
            fulfillment: Default::default(),
            detail_from_queue: false,
            order_detail: Default::default(),
            licenses: Default::default(),
            coupons: Default::default(),
            mailbox: Default::default(),
            newsletter: Default::default(),
            mailing: Default::default(),
            ai: Default::default(),
            devices: Default::default(),
            captures: Default::default(),
            users: Default::default(),
            inventory: Default::default(),
            labels: Default::default(),
            remote: Default::default(),
            backups: Default::default(),
            analytics: Default::default(),
            blog: Default::default(),
            shop: Default::default(),
            rentals: Default::default(),
            affiliates: Default::default(),
            reviews: Default::default(),
            support: Default::default(),
            assistant: Default::default(),
            mailmaster: Default::default(),
            fw_update: Default::default(),
            moderators: Default::default(),
            collapsed: Default::default(),
            flasher: Default::default(),
        };
        if let Ok(start) = std::env::var("KALKMATE_START")
            && let Some(r) = route_from_str(&start) {
                app.go(r);
            }
        app
    }

    fn page_mut(&mut self, route: &Route) -> Option<&mut dyn Page> {
        Some(match route {
            Route::Dashboard => &mut self.dashboard,
            Route::Orders | Route::OrdersToShip => &mut self.orders,
            Route::Fulfillment => &mut self.fulfillment,
            Route::OrderDetail(_) => &mut self.order_detail,
            Route::Licenses => &mut self.licenses,
            Route::Coupons => &mut self.coupons,
            Route::Mailbox => &mut self.mailbox,
            Route::Newsletter => &mut self.newsletter,
            Route::Mailing => &mut self.mailing,
            Route::Ai => &mut self.ai,
            Route::Devices => &mut self.devices,
            Route::Captures => &mut self.captures,
            Route::Users => &mut self.users,
            Route::Inventory => &mut self.inventory,
            Route::Labels => &mut self.labels,
            Route::Remote => &mut self.remote,
            Route::Backups => &mut self.backups,
            Route::Analytics => &mut self.analytics,
            Route::Blog => &mut self.blog,
            Route::Shop => &mut self.shop,
            Route::Rentals => &mut self.rentals,
            Route::Affiliates => &mut self.affiliates,
            Route::Reviews => &mut self.reviews,
            Route::Support => &mut self.support,
            Route::Assistant => &mut self.assistant,
            Route::MailMaster => &mut self.mailmaster,
            Route::FwUpdate => &mut self.fw_update,
            Route::Moderators => &mut self.moderators,
            Route::Flasher => &mut self.flasher,
            Route::Settings => return None,
        })
    }

    fn go(&mut self, route: Route) {
        // Szczegóły otwarte z kolejki realizacji pamiętają, skąd przyszły.
        match (&self.route, &route) {
            (Route::Fulfillment, Route::OrderDetail(_)) => self.detail_from_queue = true,
            (Route::OrderDetail(_), Route::OrderDetail(_)) => {}
            _ => self.detail_from_queue = false,
        }
        if route != self.route {
            let old = self.route.clone();
            if let Some(page) = self.page_mut(&old) {
                page.on_leave();
            }
        }
        if let Some(page) = self.page_mut(&route) {
            page.on_enter(&route);
        }
        self.route = route;
    }

    /// Czy pozycja menu jest podświetlona dla bieżącego ekranu.
    fn nav_active(&self, item: &Route) -> bool {
        match (&self.route, item) {
            (Route::OrderDetail(_), Route::Fulfillment) => self.detail_from_queue,
            (Route::OrderDetail(_), Route::Orders) => !self.detail_from_queue,
            (Route::OrdersToShip, Route::Orders) => true,
            (a, b) => a == b,
        }
    }

    // --- logowanie ---------------------------------------------------------------------

    fn login_ui(&mut self, ui: &mut egui::Ui) {
        if let Some(res) = self.login.action.poll() {
            match res {
                Ok(()) => {
                    self.login = LoginState::default();
                    let r = self.route.clone();
                    self.go(r);
                }
                Err(e) => self.login.error = Some(e.to_string()),
            }
        }
        let p = pal(ui);
        egui::CentralPanel::default().frame(egui::Frame::new().fill(p.bg)).show(ui, |ui| {
            ui.vertical_centered(|ui| {
                ui.add_space((ui.available_height() * 0.22).max(40.0));
                ui::card_frame(ui).inner_margin(Margin::same(32)).show(ui, |ui| {
                    ui.set_width(360.0);
                    ui.vertical_centered(|ui| {
                        brand(ui, 40.0);
                        ui.add_space(14.0);
                        ui.label(theme::h1("Zaloguj się").color(p.text));
                        ui.label(RichText::new("Wpisz 6-cyfrowy kod z aplikacji Google Authenticator").color(p.text_muted));
                    });
                    ui.add_space(18.0);
                    let busy = self.login.action.is_running();
                    let edit = egui::TextEdit::singleline(&mut self.login.code)
                        .hint_text("000 000")
                        .font(egui::FontId::new(22.0, egui::FontFamily::Monospace))
                        .align(egui::Align2::CENTER_CENTER)
                        .char_limit(6)
                        .desired_width(f32::INFINITY)
                        .margin(Margin::symmetric(12, 10));
                    let r = ui.add_enabled(!busy, edit);
                    self.login.code.retain(|c| c.is_ascii_digit());
                    if !busy && !r.has_focus() && self.login.code.is_empty() {
                        r.request_focus();
                    }
                    ui.add_space(10.0);
                    let ready = self.login.code.len() == 6 && !busy;
                    let enter = r.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                    ui.vertical_centered_justified(|ui| {
                        let btn = ui.add_enabled_ui(ready, |ui| ui::button_primary(ui, icons::SIGN_IN, if busy { "Logowanie…" } else { "Zaloguj" })).inner;
                        if ready && (btn.clicked() || enter || self.login.code.len() == 6 && r.changed()) {
                            let api = self.api.clone();
                            let code = self.login.code.clone();
                            self.login.error = None;
                            self.login.action.start(ui.ctx(), move || api.login(&code));
                        }
                    });
                    if let Some(err) = &self.login.error {
                        ui.add_space(8.0);
                        ui::callout(ui, Tone::Danger, err);
                    }
                    ui.add_space(6.0);
                    ui.vertical_centered(|ui| ui::faint(ui, self.api.base_url()));
                });
            });
        });
    }

    // --- menu boczne -------------------------------------------------------------------------

    fn sidebar(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        egui::Panel::left("sidebar")
            .exact_size(232.0)
            .resizable(false)
            .frame(egui::Frame::new().fill(p.sidebar).stroke(Stroke::new(1.0, p.border)).inner_margin(Margin { left: 12, right: 12, top: 18, bottom: 12 }))
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.add_space(6.0);
                    brand(ui, 28.0);
                    ui.label(theme::strong("KalkMate").size(16.0).color(p.text));
                    ui.label(theme::small("Admin").color(p.text_faint));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        let dark = ui.visuals().dark_mode;
                        let (ti, tip) = if dark { (icons::SUN, "Jasny motyw") } else { (icons::MOON, "Ciemny motyw") };
                        if ui::icon_button(ui, ti, tip).clicked() {
                            self.settings.theme = if dark { "light".into() } else { "dark".into() };
                            self.settings.save();
                            apply_theme(ui.ctx(), &self.settings.theme);
                        }
                    });
                });
                ui.add_space(14.0);
                // Tryb kompaktowy: gdy pełne menu nie mieści się w oknie (np. 900 px
                // wysokości), niższe pozycje i mniejsze odstępy zamiast przewijania.
                let groups = nav_groups();
                let list_h = ui.available_height() - 118.0;
                let n_items: usize = groups.iter().map(|(_, items)| items.len()).sum();
                let full_h = groups.len() as f32 * 42.0 + n_items as f32 * (NAV_ROW_H + 2.0);
                let (row_h, group_gap) = if full_h > list_h { (NAV_ROW_H_COMPACT, 2.0) } else { (NAV_ROW_H, 6.0) };
                egui::ScrollArea::vertical().auto_shrink([false, false]).max_height(list_h).show(ui, |ui| {
                    ui.spacing_mut().item_spacing.y = 2.0;
                    for (group, items) in groups {
                        ui.add_space(group_gap);
                        // Grupy da się zwinąć (kliknięcie nagłówka); grupa z aktywnym ekranem zawsze otwarta.
                        let has_active = items.iter().any(|it| self.nav_active(&it.route));
                        let collapsed = self.collapsed.contains(group) && !has_active;
                        let header = ui.horizontal(|ui| {
                            ui.add_space(10.0);
                            ui.label(theme::label(group).color(p.text_faint));
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                ui.add_space(8.0);
                                let caret = if collapsed { icons::CARET_RIGHT } else { icons::CARET_DOWN };
                                ui.label(egui::RichText::new(caret).size(11.0).color(p.text_faint));
                            });
                        }).response;
                        let hdr = ui.interact(header.rect, ui.scope_id().with(("navgrp", group)), egui::Sense::click())
                            .on_hover_cursor(egui::CursorIcon::PointingHand);
                        if hdr.clicked() && !has_active && !self.collapsed.remove(group) {
                            self.collapsed.insert(group);
                        }
                        ui.add_space(2.0);
                        if collapsed {
                            continue;
                        }
                        for it in items {
                            let active = self.nav_active(&it.route);
                            if nav_button_h(ui, it.icon, it.label, active, row_h).clicked() {
                                self.pending_nav = Some(it.route.clone());
                            }
                        }
                    }
                });
                ui.with_layout(Layout::bottom_up(Align::LEFT), |ui| {
                    if nav_button(ui, icons::SIGN_OUT, "Wyloguj", false).clicked() {
                        let api = self.api.clone();
                        std::thread::spawn(move || api.logout());
                    }
                    if nav_button(ui, icons::GEAR_SIX, "Ustawienia", self.route == Route::Settings).clicked() {
                        self.pending_nav = Some(Route::Settings);
                    }
                    let busy = self.flasher.is_busy();
                    let fl = nav_button(ui, icons::CPU, if busy { "Programator (programuje…)" } else { "Programator" }, self.route == Route::Flasher)
                        .on_hover_text("Wgrywanie firmware na kalkulatory (Ctrl+Shift+P)");
                    if fl.clicked() {
                        self.pending_nav = Some(Route::Flasher);
                    }
                    ui.add_space(4.0);
                    ui::divider(ui);
                });
            });
    }

    // --- ustawienia ----------------------------------------------------------------------------

    fn settings_ui(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        ui::page(ui, |ui| {
            ui::page_header(ui, "Ustawienia", "Ustawienia tej aplikacji na tym komputerze", |_| {});
            ui::section(ui, "Wygląd", |_| {}, |ui| {
                let mut sel: &str = match self.settings.theme.as_str() {
                    "light" => "light",
                    "dark" => "dark",
                    _ => "system",
                };
                if ui::tabs(ui, &mut sel, &[("system", "Jak system"), ("light", "Jasny"), ("dark", "Ciemny")]) {
                    self.settings.theme = sel.to_string();
                    self.settings.save();
                    apply_theme(ui.ctx(), &self.settings.theme);
                }
            });
            ui::section(ui, "Drukarka etykiet", |_| {}, |ui| {
                ui::muted(ui, "Etykiety kurierskie 100×150 mm drukują się po cichu (bez okna dialogu) na tej drukarce.");
                ui.horizontal(|ui| {
                    let current = self.settings.label_printer.clone();
                    egui::ComboBox::from_id_salt("label_printer").width(320.0).selected_text(&current).show_ui(ui, |ui| {
                        for name in &self.printers {
                            if ui.selectable_label(*name == current, name).clicked() {
                                self.settings.label_printer = name.clone();
                                self.settings.save();
                            }
                        }
                        if self.printers.is_empty() {
                            ui.label(RichText::new("Kliknij „Odśwież listę”").color(p.text_muted));
                        }
                    });
                    if ui::button(ui, icons::ARROW_CLOCKWISE, "Odśwież listę").clicked() {
                        self.printers = desktop::printers();
                        if self.printers.is_empty() {
                            self.toasts.error("Nie znaleziono drukarek w systemie");
                        }
                    }
                });
            });
            ui::section(ui, "Konto", |_| {}, |ui| {
                ui::kv_grid(ui, "acct", |ui| {
                    ui::kv(ui, "Serwer", theme::mono(self.api.base_url()));
                    ui::kv(ui, "Wersja aplikacji", theme::mono(env!("CARGO_PKG_VERSION")));
                    ui::kv(ui, "Dane aplikacji", theme::mono(desktop::config_dir().display().to_string()));
                });
                ui.add_space(6.0);
                if ui::button_danger(ui, icons::SIGN_OUT, "Wyloguj i wyczyść sesję").clicked() {
                    let api = self.api.clone();
                    std::thread::spawn(move || api.logout());
                }
            });
        });
    }
}

impl eframe::App for App {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        if ctx.input_mut(|i| i.consume_key(egui::Modifiers::COMMAND | egui::Modifiers::SHIFT, egui::Key::P)) {
            self.pending_nav = Some(Route::Flasher);
        }

        if self.api.needs_login() {
            self.login_ui(ui);
            self.toasts.show(&ctx);
            return;
        }

        self.sidebar(ui);
        // Nawigacja z menu/skrótów — odłożona, żeby odróżnić ją od nawigacji ze strony.
        let menu_nav = self.pending_nav.take();
        let p = pal(ui);
        egui::CentralPanel::default().frame(egui::Frame::new().fill(p.bg)).show(ui, |ui| {
            if self.route == Route::Settings {
                self.settings_ui(ui);
                return;
            }
            let route = self.route.clone();
            let (api, toasts, settings, nav) = (&self.api, &mut self.toasts, &mut self.settings, &mut self.pending_nav);
            let mut cx = Ctx::new(api, toasts, settings, nav);
            let page: &mut dyn Page = match &route {
                Route::Dashboard => &mut self.dashboard,
                Route::Orders | Route::OrdersToShip => &mut self.orders,
            Route::Fulfillment => &mut self.fulfillment,
                Route::OrderDetail(_) => &mut self.order_detail,
                Route::Licenses => &mut self.licenses,
                Route::Coupons => &mut self.coupons,
                Route::Mailbox => &mut self.mailbox,
                Route::Newsletter => &mut self.newsletter,
            Route::Mailing => &mut self.mailing,
                Route::Ai => &mut self.ai,
                Route::Devices => &mut self.devices,
                Route::Captures => &mut self.captures,
                Route::Users => &mut self.users,
                Route::Inventory => &mut self.inventory,
                Route::Labels => &mut self.labels,
                Route::Remote => &mut self.remote,
                Route::Backups => &mut self.backups,
                Route::Analytics => &mut self.analytics,
                Route::Blog => &mut self.blog,
                Route::Shop => &mut self.shop,
                Route::Rentals => &mut self.rentals,
                Route::Affiliates => &mut self.affiliates,
                Route::Reviews => &mut self.reviews,
                Route::Support => &mut self.support,
                Route::Assistant => &mut self.assistant,
                Route::MailMaster => &mut self.mailmaster,
                Route::FwUpdate => &mut self.fw_update,
                Route::Moderators => &mut self.moderators,
                Route::Flasher => &mut self.flasher,
                Route::Settings => unreachable!(),
            };
            // Osobne ID przewijania dla każdego ekranu: powrót ze szczegółów zamówienia
            // przywraca listę w tym samym miejscu, a każde zamówienie zaczyna od góry.
            let scroll_key = match &route {
                Route::Orders | Route::OrdersToShip => "orders".to_string(),
                Route::OrderDetail(id) => format!("order:{id}"),
                other => format!("{other:?}"),
            };
            ui.push_id(scroll_key, |ui| page.ui(ui, &mut cx));
        });

        // „← Zamówienia" w szczegółach otwartych z kolejki realizacji wraca do kolejki.
        if self.detail_from_queue && matches!(self.route, Route::OrderDetail(_)) && self.pending_nav == Some(Route::Orders) {
            self.pending_nav = Some(Route::Fulfillment);
        }
        if menu_nav.is_some() {
            self.pending_nav = menu_nav;
        }

        // Programowanie trwa także na innych ekranach — wynik jako powiadomienie.
        if self.route != Route::Flasher {
            self.flasher.background(&mut self.toasts);
        }
        if let Some(r) = self.pending_nav.take() {
            self.go(r);
        }
        self.toasts.show(&ctx);
    }
}

fn apply_theme(ctx: &egui::Context, theme: &str) {
    ctx.set_theme(match theme {
        "light" => egui::ThemePreference::Light,
        "dark" => egui::ThemePreference::Dark,
        _ => egui::ThemePreference::System,
    });
}

/// Znak marki: ciemny kafelek z limonkowym „K”.
fn brand(ui: &mut egui::Ui, size: f32) {
    let p = pal(ui);
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(size), egui::Sense::hover());
    ui.painter().rect_filled(rect, CornerRadius::same((size * 0.25) as u8), egui::Color32::from_rgb(0x0B, 0x0B, 0x0B));
    ui.painter().text(rect.center(), egui::Align2::CENTER_CENTER, "K", egui::FontId::new(size * 0.6, theme::semibold()), p.brand);
}

const NAV_ROW_H: f32 = 29.0;
const NAV_ROW_H_COMPACT: f32 = 26.0;

fn nav_button(ui: &mut egui::Ui, icon: &str, label: &str, active: bool) -> egui::Response {
    nav_button_h(ui, icon, label, active, NAV_ROW_H)
}

fn nav_button_h(ui: &mut egui::Ui, icon: &str, label: &str, active: bool, height: f32) -> egui::Response {
    let p = pal(ui);
    let (fg, bg) = if active { (p.accent, p.accent_soft) } else { (p.text_muted, egui::Color32::TRANSPARENT) };
    let w = ui.available_width();
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(w, height), egui::Sense::click());
    // Pozycja menu widoczna dla czytników ekranu / UI Automation (rysowana ręcznie, więc trzeba ją opisać).
    resp.widget_info(|| egui::WidgetInfo::selected(egui::Role::Tab, true, active, label));
    let hovered = resp.hovered();
    let fill = if active { bg } else if hovered { p.surface_alt } else { egui::Color32::TRANSPARENT };
    ui.painter().rect_filled(rect, CornerRadius::same(8), fill);
    let color = if active { fg } else if hovered { p.text } else { p.text_muted };
    let font = egui::FontId::new(theme::SIZE_BODY, if active { theme::semibold() } else { theme::medium() });
    ui.painter().text(rect.left_center() + Vec2::new(12.0, 0.0), egui::Align2::LEFT_CENTER, icon, egui::FontId::new(17.0, egui::FontFamily::Proportional), color);
    ui.painter().text(rect.left_center() + Vec2::new(40.0, 0.0), egui::Align2::LEFT_CENTER, label, font, color);
    resp.on_hover_cursor(egui::CursorIcon::PointingHand)
}

fn route_from_str(s: &str) -> Option<Route> {
    Some(match s {
        "dashboard" => Route::Dashboard,
        "orders" => Route::Orders,
        "fulfillment" => Route::Fulfillment,
        "licenses" => Route::Licenses,
        "coupons" => Route::Coupons,
        "mailbox" => Route::Mailbox,
        "newsletter" => Route::Newsletter,
        "mailing" => Route::Mailing,
        "ai" => Route::Ai,
        "devices" => Route::Devices,
        "captures" => Route::Captures,
        "users" => Route::Users,
        "inventory" => Route::Inventory,
        "labels" => Route::Labels,
        "remote" => Route::Remote,
        "backups" => Route::Backups,
        "analytics" => Route::Analytics,
        "blog" => Route::Blog,
        "shop" => Route::Shop,
        "rentals" => Route::Rentals,
        "affiliates" => Route::Affiliates,
        "reviews" => Route::Reviews,
        "support" => Route::Support,
        "assistant" => Route::Assistant,
        "mailmaster" => Route::MailMaster,
        "fw-update" => Route::FwUpdate,
        "moderators" => Route::Moderators,
        "settings" => Route::Settings,
        "flasher" => Route::Flasher,
        s if s.starts_with("order:") => Route::OrderDetail(s[6..].to_string()),
        _ => return None,
    })
}
