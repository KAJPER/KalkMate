//! Strony: MailboxPage NewsletterPage
use kalkmate_core::{Ctx, Page, egui, ui, icons};

#[derive(Default)]
pub struct MailboxPage;

impl Page for MailboxPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "MailboxPage", "W budowie"));
    }
}

#[derive(Default)]
pub struct NewsletterPage;

impl Page for NewsletterPage {
    fn ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx) {
        ui::page(ui, |ui| ui::empty(ui, icons::HAMMER, "NewsletterPage", "W budowie"));
    }
}
