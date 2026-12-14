//! Moderatorzy — odpowiednik `/admin/moderators` w panelu WWW (website/src/app/admin/moderators).

use kalkmate_core::egui;
use kalkmate_core::{icons, ui, Ctx, Page};

#[derive(Default)]
pub struct ModeratorsPage;

impl Page for ModeratorsPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| {
            ui::page_header(ui, "Moderatorzy", "", |_| {});
            ui::card(ui, |ui| ui::empty(ui, icons::HOURGLASS, "W przygotowaniu", ""));
        });
    }
}
