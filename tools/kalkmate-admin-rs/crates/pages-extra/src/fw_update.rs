//! Aktualizacje firmware — odpowiednik `/admin/aktualizacje` w panelu WWW (website/src/app/admin/aktualizacje).

use kalkmate_core::egui;
use kalkmate_core::{icons, ui, Ctx, Page};

#[derive(Default)]
pub struct FwUpdatePage;

impl Page for FwUpdatePage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| {
            ui::page_header(ui, "Aktualizacje firmware", "", |_| {});
            ui::card(ui, |ui| ui::empty(ui, icons::HOURGLASS, "W przygotowaniu", ""));
        });
    }
}
