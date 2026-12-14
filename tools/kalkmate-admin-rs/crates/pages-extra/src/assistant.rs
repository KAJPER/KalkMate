//! Asystent AI — odpowiednik `/admin/asystent` w panelu WWW (website/src/app/admin/asystent).

use kalkmate_core::egui;
use kalkmate_core::{icons, ui, Ctx, Page};

#[derive(Default)]
pub struct AssistantPage;

impl Page for AssistantPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| {
            ui::page_header(ui, "Asystent AI", "", |_| {});
            ui::card(ui, |ui| ui::empty(ui, icons::HOURGLASS, "W przygotowaniu", ""));
        });
    }
}
