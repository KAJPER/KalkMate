//! Strony: CapturesPage RemotePage LabelsPage BackupsPage
use kalkmate_core::{Ctx, Page, egui, ui, icons};

mod backups;
pub use backups::BackupsPage;

#[derive(Default)]
pub struct CapturesPage;

impl Page for CapturesPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "CapturesPage", "W budowie"));
    }
}

#[derive(Default)]
pub struct RemotePage;

impl Page for RemotePage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "RemotePage", "W budowie"));
    }
}

#[derive(Default)]
pub struct LabelsPage;

impl Page for LabelsPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "LabelsPage", "W budowie"));
    }
}

