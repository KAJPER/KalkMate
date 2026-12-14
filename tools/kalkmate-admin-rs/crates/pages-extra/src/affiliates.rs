//! Program partnerski — odpowiednik `/admin/partnerzy` w panelu WWW (website/src/app/admin/partnerzy).

use kalkmate_core::egui;
use kalkmate_core::{icons, ui, Ctx, Page};

#[derive(Default)]
pub struct AffiliatesPage;

impl Page for AffiliatesPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| {
            ui::page_header(ui, "Program partnerski", "", |_| {});
            ui::card(ui, |ui| ui::empty(ui, icons::HOURGLASS, "W przygotowaniu", ""));
        });
    }
}
