//! Sekcja „Realizacja”: status, numer przesyłki, śledzenie, notatki, zapis.

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::Value;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Ctx};

use crate::model::{fulfillment_label, Order, FULFILLMENT};
use crate::ux::{gated, inner_box, show_msg};
use crate::OrderDetailPage;

impl OrderDetailPage {
    pub(crate) fn fulfil_section(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        let p = pal(ui);
        let ctx = ui.ctx().clone();
        ui::section(ui, "Realizacja", |_| {}, |ui| {
            ui::field(ui, "Status realizacji", |ui| {
                egui::ComboBox::from_id_salt("fulfillment_status")
                    .width(240.0)
                    .selected_text(fulfillment_label(&self.fulfillment))
                    .show_ui(ui, |ui| {
                        for (key, label) in FULFILLMENT {
                            ui.selectable_value(&mut self.fulfillment, key.to_string(), label);
                        }
                    });
            });

            ui.add_space(4.0);
            ui::field(ui, "Numer przesyłki", |ui| {
                ui.horizontal(|ui| {
                    let w = (ui.available_width() - 220.0).max(160.0);
                    ui.add(egui::TextEdit::singleline(&mut self.tracking).desired_width(w).hint_text("np. 620012345678901234"));
                    let running = self.track_sync.is_running();
                    let can = !o.tracking_number.is_empty() && !running;
                    let label = if running { "Sprawdzam…" } else { "Sprawdź status przesyłki" };
                    let resp = ui.add_enabled_ui(can, |ui| ui::button(ui, icons::TRUCK, label)).inner;
                    let resp = if o.tracking_number.is_empty() {
                        resp.on_hover_text("Najpierw zapisz numer przesyłki")
                    } else {
                        resp.on_hover_text("Sprawdź status u przewoźnika (InPost albo Base Courier) i zaktualizuj status zamówienia")
                    };
                    if resp.clicked() && can {
                        self.track_msg = None;
                        let api = cx.api.clone();
                        let path = self.path("/tracking-sync");
                        self.track_sync.start(&ctx, move || api.post::<Value, ()>(&path, &()));
                    }
                });
            });
            ui::faint(
                ui,
                "Numery InPost są sprawdzane automatycznie co godzinę (status „Wysłane” po odbiorze przez kuriera, „Zrealizowane” gdy paczka jest w Paczkomacie) — tak samo przesyłki zagraniczne (DPD, GLS, UPS) nadane przez Base Courier.",
            );
            if self.track_msg.is_some() || self.track_sync.is_running() {
                ui.add_space(4.0);
            }
            show_msg(ui, &self.track_msg);

            if let Some(t) = &self.track_info {
                ui.add_space(4.0);
                inner_box(ui, |ui| {
                    ui.horizontal(|ui| {
                        if t.courier == "basecourier" {
                            let name = if t.courier_name.is_empty() { "Base Courier" } else { t.courier_name.as_str() };
                            ui.label(theme::mono(name).color(p.text));
                        } else {
                            ui.label(theme::mono("InPost:").color(p.text));
                            ui.label(theme::mono(&t.status).color(p.warning));
                            if !t.target_machine.is_empty() {
                                ui.label(theme::mono(format!("· {}", t.target_machine)).color(p.text_muted));
                            }
                        }
                        if let Some(u) = &t.updated_at {
                            ui::faint(ui, fmt::datetime(&Value::String(u.clone())));
                        }
                    });
                    ui.add_space(4.0);
                    if t.events.is_empty() {
                        ui::faint(ui, "Brak zdarzeń śledzenia.");
                    }
                    egui::ScrollArea::vertical().max_height(180.0).id_salt("tracking_events").show(ui, |ui| {
                        for ev in &t.events {
                            ui.horizontal(|ui| {
                                ui.label(theme::mono(&ev.when).color(p.text_faint));
                                ui.label(RichText::new(&ev.text).color(p.text_muted));
                            });
                        }
                    });
                });
            } else if self.track_sync.is_running() {
                ui::spinner_row(ui, "Pytam przewoźnika…");
            }

            ui.add_space(8.0);
            ui::field(ui, "Notatki", |ui| {
                ui.add(
                    egui::TextEdit::multiline(&mut self.notes)
                        .desired_rows(4)
                        .desired_width(f32::INFINITY)
                        .hint_text("Notatki wewnętrzne..."),
                );
            });

            if let Some(s) = &o.shipped_at {
                ui.add_space(4.0);
                ui::faint(ui, format!("Wysłano: {}", fmt::datetime(&Value::String(s.clone()))));
            }

            ui.add_space(8.0);
            ui.horizontal(|ui| {
                let saving = self.save.is_running();
                if gated(ui, !saving, |ui| ui::button_primary(ui, icons::FLOPPY_DISK, if saving { "Zapisywanie…" } else { "Zapisz" })) {
                    if self.fulfillment == "cancelled" && o.fulfillment_status != "cancelled" {
                        self.confirm.open(
                            "Anulować zamówienie?",
                            "Zamówienie dostanie status „Anulowane”, a klient otrzyma automatyczny e-mail o anulowaniu.",
                            "Anuluj zamówienie",
                            true,
                            "save_cancel",
                        );
                    } else {
                        self.start_save(&ctx, cx);
                    }
                }
                if self.fulfillment != o.fulfillment_status {
                    ui::faint(ui, "Zmiana statusu wyśle klientowi e-mail.");
                }
            });
        });
    }
}
