//! Czat klientów — odpowiednik `/admin/support` w panelu WWW (website/src/app/admin/support).

use kalkmate_core::egui;
use kalkmate_core::{icons, ui, Ctx, Page};

#[derive(Default)]
pub struct SupportPage;

impl Page for SupportPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| {
            ui::page_header(ui, "Czat klientów", "", |_| {});
            ui::card(ui, |ui| ui::empty(ui, icons::HOURGLASS, "W przygotowaniu", ""));
        });
    }
}
