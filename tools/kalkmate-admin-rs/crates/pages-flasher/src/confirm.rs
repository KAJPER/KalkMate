//! Okno potwierdzenia przed flashowaniem: zwykłe „Tak/Anuluj” albo — dla operacji
//! nieodwracalnych (PROD_REL, nowy klucz FE) — z przepisaniem podanego tekstu.
//! Na wzór `TypedConfirm` z `pages-catalog/src/common.rs`.

use kalkmate_core::egui::{self, Align, Layout, RichText};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{icons, ui, Tone};

use crate::proto::ConfirmReq;

#[derive(Default)]
pub struct ConfirmDialog {
    req: Option<ConfirmReq>,
    confirm_label: String,
    input: String,
}

impl ConfirmDialog {
    pub fn open(&mut self, req: ConfirmReq, confirm_label: &str) {
        *self = Self { req: Some(req), confirm_label: confirm_label.into(), input: String::new() };
    }

    /// `Some((true, wpisany_tekst))` po zatwierdzeniu, `Some((false, _))` po anulowaniu.
    pub fn show(&mut self, ctx: &egui::Context) -> Option<(bool, ConfirmReq)> {
        let req = self.req.as_ref()?;
        let mut result = None;
        let modal = egui::Modal::new(egui::Id::unique("flasher_confirm")).show(ctx, |ui| {
            ui.set_width(500.0);
            let p = pal(ui);
            ui.horizontal(|ui| {
                let (icon, color) = if req.danger { (icons::WARNING_OCTAGON, p.danger) } else { (icons::INFO, p.accent) };
                ui.label(RichText::new(icon).size(22.0).color(color));
                ui.label(theme::h2(&req.title).color(p.text));
            });
            ui.add_space(8.0);
            ui.label(RichText::new(&req.text).color(p.text));
            let mut matches = true;
            if let Some(expected) = &req.typed {
                ui.add_space(12.0);
                ui::callout(ui, Tone::Danger, "Tej operacji nie da się cofnąć.");
                ui.add_space(4.0);
                ui::field(ui, &format!("Aby potwierdzić, wpisz dokładnie: {expected}"), |ui| {
                    let r = ui.add(
                        egui::TextEdit::singleline(&mut self.input)
                            .desired_width(f32::INFINITY)
                            .font(egui::TextStyle::Monospace)
                            .hint_text(expected.as_str()),
                    );
                    if self.input.is_empty() && !r.has_focus() {
                        r.request_focus();
                    }
                });
                matches = self.input.trim().eq_ignore_ascii_case(expected.trim());
            }
            ui.add_space(14.0);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let ok = ui
                    .add_enabled_ui(matches, |ui| {
                        if req.danger {
                            ui::button_danger(ui, "", &self.confirm_label)
                        } else {
                            ui::button_primary(ui, "", &self.confirm_label)
                        }
                    })
                    .inner;
                if ok.clicked() {
                    result = Some(true);
                }
                if ui::button(ui, "", "Anuluj").clicked() {
                    result = Some(false);
                }
            });
        });
        if modal.should_close() && result.is_none() {
            result = Some(false);
        }
        let ok = result?;
        let mut req = self.req.take()?;
        if req.typed.is_some() {
            req.typed = Some(self.input.trim().to_string());
        }
        Some((ok, req))
    }
}
