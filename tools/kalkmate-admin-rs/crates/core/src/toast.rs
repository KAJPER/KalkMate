//! Powiadomienia w prawym dolnym rogu (zamiast okienek alert).

use std::time::{Duration, Instant};

use egui::{Align2, CornerRadius, Margin, RichText, Stroke};

use crate::icons;
use crate::theme::pal_ctx;
use crate::ui::Tone;

struct Toast {
    text: String,
    tone: Tone,
    until: Instant,
}

#[derive(Default)]
pub struct Toasts {
    items: Vec<Toast>,
}

impl Toasts {
    fn push(&mut self, text: impl Into<String>, tone: Tone, secs: u64) {
        self.items.push(Toast { text: text.into(), tone, until: Instant::now() + Duration::from_secs(secs) });
        if self.items.len() > 5 {
            self.items.remove(0);
        }
    }
    pub fn success(&mut self, text: impl Into<String>) {
        self.push(text, Tone::Success, 4);
    }
    pub fn info(&mut self, text: impl Into<String>) {
        self.push(text, Tone::Info, 4);
    }
    pub fn error(&mut self, text: impl Into<String>) {
        self.push(text, Tone::Danger, 8);
    }

    pub fn show(&mut self, ctx: &egui::Context) {
        let now = Instant::now();
        self.items.retain(|t| t.until > now);
        if self.items.is_empty() {
            return;
        }
        let p = pal_ctx(ctx);
        let mut close = None;
        egui::Area::new(egui::Id::unique("toasts"))
            .anchor(Align2::RIGHT_BOTTOM, [-20.0, -20.0])
            .order(egui::Order::Foreground)
            .show(ctx, |ui| {
                ui.spacing_mut().item_spacing.y = 8.0;
                for (i, t) in self.items.iter().enumerate() {
                    let (fg, _) = t.tone.colors(p);
                    let icon = match t.tone {
                        Tone::Danger => icons::WARNING_CIRCLE,
                        Tone::Success => icons::CHECK_CIRCLE,
                        _ => icons::INFO,
                    };
                    egui::Frame::new()
                        .fill(p.surface)
                        .stroke(Stroke::new(1.0, p.border))
                        .corner_radius(CornerRadius::same(10))
                        .inner_margin(Margin::symmetric(14, 10))
                        .shadow(ctx.global_style().visuals.popup_shadow)
                        .show(ui, |ui| {
                            ui.set_max_width(380.0);
                            ui.horizontal(|ui| {
                                ui.label(RichText::new(icon).size(16.0).color(fg));
                                ui.add(egui::Label::new(RichText::new(&t.text).color(p.text)).wrap());
                                if ui.add(egui::Button::new(RichText::new(icons::X).color(p.text_faint)).frame(false)).clicked() {
                                    close = Some(i);
                                }
                            });
                        });
                }
            });
        if let Some(i) = close {
            self.items.remove(i);
        }
        ctx.request_repaint_after(Duration::from_millis(500));
    }
}
