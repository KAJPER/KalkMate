//! Strony: DashboardPage AnalyticsPage AiPage UsersPage
use kalkmate_core::{Ctx, Page, egui, ui, icons};

#[derive(Default)]
pub struct DashboardPage;

impl Page for DashboardPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "DashboardPage", "W budowie"));
    }
}

#[derive(Default)]
pub struct AnalyticsPage;

impl Page for AnalyticsPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "AnalyticsPage", "W budowie"));
    }
}

#[derive(Default)]
pub struct AiPage;

impl Page for AiPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "AiPage", "W budowie"));
    }
}

#[derive(Default)]
pub struct UsersPage;

impl Page for UsersPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "UsersPage", "W budowie"));
    }
}
