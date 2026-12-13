//! Strony: DashboardPage AnalyticsPage AiPage UsersPage
use kalkmate_core::{Ctx, Page, egui, ui, icons};

mod ai;
mod analytics;
mod common;
mod dashboard;
pub use ai::AiPage;
pub use analytics::AnalyticsPage;
pub use dashboard::DashboardPage;

#[derive(Default)]
pub struct UsersPage;

impl Page for UsersPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "UsersPage", "W budowie"));
    }
}
