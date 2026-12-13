//! Strony: OrderDetailPage
use kalkmate_core::{Ctx, Page, egui, ui, icons};

#[derive(Default)]
pub struct OrderDetailPage;

impl Page for OrderDetailPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "OrderDetailPage", "W budowie"));
    }
}
