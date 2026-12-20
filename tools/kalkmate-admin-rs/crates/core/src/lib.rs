//! Rdzeń natywnego panelu KalkMate Admin: API, zadania w tle, design system,
//! komponenty i funkcje desktopowe. Strony (crate'y `pages-*`) korzystają
//! wyłącznie z tego, co jest tutaj.

pub mod api;
pub mod desktop;
pub mod fmt;
pub mod task;
pub mod theme;
pub mod toast;
pub mod ui;

pub use egui;
pub use egui_extras;
pub use egui_phosphor::regular as icons;
pub use egui_plot;
pub use serde;
pub use serde_json;

pub use api::{enc, Api, ApiError, ApiResult, Download};
pub use task::{spawn, Action, Remote, Task};
pub use toast::Toasts;
pub use ui::Tone;

/// Ekrany aplikacji.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Route {
    Dashboard,
    Orders,
    /// Zamówienia od razu w widoku „Do wysłania” (np. z kafelka na dashboardzie).
    OrdersToShip,
    /// Realizacja: kolejka opłaconych, niewysłanych zamówień od najstarszego.
    Fulfillment,
    /// Szczegóły zamówienia (id z bazy).
    OrderDetail(String),
    Licenses,
    Coupons,
    Mailbox,
    Newsletter,
    Ai,
    Devices,
    Captures,
    Users,
    Inventory,
    Labels,
    Remote,
    Backups,
    Analytics,
    /// Blog (SEO): lista wpisów i edytor Markdown.
    Blog,
    /// Programator kalkulatorów (wgrywanie firmware, Flash Encryption).
    Flasher,
    /// Sklep: cena kalkulatora (PLN/EUR) i banery promocyjne na stronie.
    Shop,
    /// Wypożyczenia kalkulatorów (najem, zwroty, obciążenia).
    Rentals,
    /// Program partnerski (afilianci, prowizje, wypłaty).
    Affiliates,
    /// Opinie klientów (moderacja, prośby o opinię).
    Reviews,
    /// Czat klientów ze strony (rozmowy z asystentem AI).
    Support,
    /// Asystent AI do odpowiadania na maile spoza panelu Poczta.
    Assistant,
    /// Pocztamaster — nieodpowiedziane maile jako karty ze szkicem AI.
    MailMaster,
    /// Aktualizacje firmware (OTA) kalkulatorów.
    FwUpdate,
    /// Moderatorzy panelu (tylko właściciel).
    Moderators,
    /// Automatyczne maile (flow), szkice newslettera z MCP, połączenia MCP.
    Mailing,
    Settings,
}

/// Kontekst przekazywany stronom co klatkę.
pub struct Ctx<'a> {
    pub api: &'a Api,
    pub toasts: &'a mut Toasts,
    pub settings: &'a mut desktop::Settings,
    nav: &'a mut Option<Route>,
}

impl<'a> Ctx<'a> {
    pub fn new(
        api: &'a Api,
        toasts: &'a mut Toasts,
        settings: &'a mut desktop::Settings,
        nav: &'a mut Option<Route>,
    ) -> Self {
        Self { api, toasts, settings, nav }
    }

    /// Przejście do innego ekranu (wykonane po bieżącej klatce).
    pub fn navigate(&mut self, route: Route) {
        *self.nav = Some(route);
    }
}

/// Każda strona panelu.
pub trait Page {
    /// Rysuje stronę (cały obszar treści). Nie blokuj: sieć tylko przez `Remote`/`Action`.
    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx);

    /// Wołane przy wejściu na stronę (np. by odświeżyć dane albo przyjąć id z `Route`).
    fn on_enter(&mut self, _route: &Route) {}

    /// Wołane przy wyjściu ze strony (np. by zakończyć sesję zdalnej pomocy).
    fn on_leave(&mut self) {}
}
