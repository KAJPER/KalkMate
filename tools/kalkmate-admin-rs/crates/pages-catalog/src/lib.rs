//! Strony: LicensesPage CouponsPage DevicesPage InventoryPage
use kalkmate_core::{Ctx, Page, egui, ui, icons};

#[derive(Default)]
pub struct LicensesPage;

impl Page for LicensesPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "LicensesPage", "W budowie"));
    }
}

#[derive(Default)]
pub struct CouponsPage;

impl Page for CouponsPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "CouponsPage", "W budowie"));
    }
}

#[derive(Default)]
pub struct DevicesPage;

impl Page for DevicesPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "DevicesPage", "W budowie"));
    }
}

#[derive(Default)]
pub struct InventoryPage;

impl Page for InventoryPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "InventoryPage", "W budowie"));
    }
}
