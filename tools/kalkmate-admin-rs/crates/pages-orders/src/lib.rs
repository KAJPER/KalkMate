//! Strony: OrdersPage
use kalkmate_core::{Ctx, Page, egui, ui, icons};

#[derive(Default)]
pub struct OrdersPage;

impl Page for OrdersPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "OrdersPage", "W budowie"));
    }
}
