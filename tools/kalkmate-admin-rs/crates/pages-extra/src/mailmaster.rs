//! Pocztamaster — odpowiednik `/admin/pocztamaster` w panelu WWW (website/src/app/admin/pocztamaster).

use kalkmate_core::egui;
use kalkmate_core::{icons, ui, Ctx, Page};

#[derive(Default)]
pub struct MailMasterPage;

impl Page for MailMasterPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| {
            ui::page_header(ui, "Pocztamaster", "", |_| {});
            ui::card(ui, |ui| ui::empty(ui, icons::HOURGLASS, "W przygotowaniu", ""));
        });
    }
}
