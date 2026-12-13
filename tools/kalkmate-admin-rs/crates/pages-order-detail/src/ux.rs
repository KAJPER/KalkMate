//! Drobne wspólne elementy interfejsu tej strony (na bazie `ui::*` i `pal`).

use kalkmate_core::egui::{self, CornerRadius, Margin, Response, Stroke, Ui};
use kalkmate_core::theme::pal;
use kalkmate_core::{ui, ApiError, Tone};

/// Komunikat wyniku akcji pokazywany na stronie.
#[derive(Debug, Clone)]
pub struct Msg {
    pub tone: Tone,
    pub text: String,
}

impl Msg {
    pub fn ok(text: impl Into<String>) -> Option<Msg> {
        Some(Msg { tone: Tone::Success, text: text.into() })
    }
    pub fn err(text: impl Into<String>) -> Option<Msg> {
        Some(Msg { tone: Tone::Danger, text: text.into() })
    }
    pub fn warn(text: impl Into<String>) -> Option<Msg> {
        Some(Msg { tone: Tone::Warning, text: text.into() })
    }
    pub fn info(text: impl Into<String>) -> Option<Msg> {
        Some(Msg { tone: Tone::Info, text: text.into() })
    }
}

pub fn show_msg(ui: &mut Ui, m: &Option<Msg>) {
    if let Some(m) = m {
        ui::callout(ui, m.tone, &m.text);
    }
}

/// Błąd z tekstem do pokazania wprost (bez prefiksów z `ApiError`).
pub fn err_msg(s: impl Into<String>) -> ApiError {
    ApiError::Http { status: 0, message: s.into() }
}

/// Wewnętrzne, przygaszone pole w sekcji (np. podgląd wyceny, edytor odbiorcy).
pub fn inner_box<R>(ui: &mut Ui, add: impl FnOnce(&mut Ui) -> R) -> R {
    let p = pal(ui);
    egui::Frame::new()
        .fill(p.surface_alt)
        .stroke(Stroke::new(1.0, p.border))
        .corner_radius(CornerRadius::same(8))
        .inner_margin(Margin::same(12))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add(ui)
        })
        .inner
}

/// Podtytuł grupy w obrębie sekcji (małe litery kapitalikami, przygaszone).
pub fn group_label(ui: &mut Ui, text: &str) {
    let c = pal(ui).text_muted;
    ui.label(kalkmate_core::theme::label(text).color(c));
}

pub fn edit(ui: &mut Ui, value: &mut String, width: f32) -> Response {
    ui.add(egui::TextEdit::singleline(value).desired_width(width))
}

pub fn edit_hint(ui: &mut Ui, value: &mut String, width: f32, hint: &str) -> Response {
    ui.add(egui::TextEdit::singleline(value).desired_width(width).hint_text(hint))
}

/// Przycisk aktywny tylko, gdy `enabled`.
pub fn gated(ui: &mut Ui, enabled: bool, add: impl FnOnce(&mut Ui) -> Response) -> bool {
    ui.add_enabled_ui(enabled, add).inner.clicked()
}
