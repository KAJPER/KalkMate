//! Faktura (PDF → e-mail do klienta) i wiadomość do klienta ze szkicem AI.

use kalkmate_core::egui::{self};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::pal;
use kalkmate_core::{desktop, fmt, icons, ui, Ctx, Tone};
use reqwest::blocking::multipart::{Form, Part};

use crate::model::Order;
use crate::ux::{err_msg, gated, inner_box, show_msg, Msg};
use crate::OrderDetailPage;

const MAX_INVOICE: usize = 10 * 1024 * 1024;

fn html_body(text: &str) -> String {
    let esc = text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    format!("<div style=\"font-family:sans-serif;font-size:14px;white-space:pre-wrap;\">{esc}</div>")
}

impl OrderDetailPage {
    pub(crate) fn invoice_section(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        let p = pal(ui);
        let ctx = ui.ctx().clone();
        ui::section(ui, "Faktura", |_| {}, |ui| {
            ui::faint(ui, "Wyślij PDF faktury na e-mail klienta.");
            if let Some(at) = &o.invoice_sent_at {
                ui::callout(
                    ui,
                    Tone::Success,
                    &format!(
                        "Wysłano: {}{}",
                        fmt::datetime(&Value::String(at.clone())),
                        if o.invoice_filename.is_empty() { String::new() } else { format!(" · {}", o.invoice_filename) }
                    ),
                );
            }
            inner_box(ui, |ui| {
                ui.horizontal(|ui| {
                    let picking = self.invoice_pick.is_running();
                    if gated(ui, !picking, |ui| ui::button(ui, icons::UPLOAD_SIMPLE, "Wybierz plik PDF…")) {
                        self.invoice_pick.start(&ctx, || Ok(desktop::open_dialog("Faktura PDF", &["pdf"])));
                    }
                    match &self.invoice_file {
                        Some((name, bytes)) => {
                            ui.label(kalkmate_core::theme::mono(name).color(p.text));
                            ui::faint(ui, fmt::bytes(bytes.len() as u64));
                        }
                        None => {
                            ui::muted(ui, "Nie wybrano pliku");
                        }
                    }
                });
            });
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                let sending = self.invoice_send.is_running();
                if gated(ui, self.invoice_file.is_some() && !sending, |ui| {
                    ui::button_primary(ui, icons::PAPER_PLANE_TILT, if sending { "Wysyłanie…" } else { "Wyślij fakturę" })
                }) {
                    self.send_invoice(&ctx, cx);
                }
                if sending {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });
            show_msg(ui, &self.invoice_msg);
            ui::faint(ui, format!("E-mail zostanie wysłany na: {}", o.customer_email));
        });
    }

    fn send_invoice(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        let Some((name, bytes)) = self.invoice_file.clone() else { return };
        if !name.to_lowercase().ends_with(".pdf") {
            self.invoice_msg = Msg::err("Błąd: tylko pliki PDF są obsługiwane");
            return;
        }
        if bytes.len() > MAX_INVOICE {
            self.invoice_msg = Msg::err("Błąd: plik zbyt duży (max 10 MB)");
            return;
        }
        self.invoice_msg = None;
        let api = cx.api.clone();
        let path = self.path("/invoice");
        self.invoice_send.start(ctx, move || {
            let part = Part::bytes(bytes).file_name(name).mime_str("application/pdf").map_err(|e| err_msg(e.to_string()))?;
            api.post_multipart::<Value>(&path, Form::new().part("invoice", part))
        });
    }

    pub(crate) fn mail_section(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        let ctx = ui.ctx().clone();
        ui::section(ui, "Napisz maila do klienta", |_| {}, |ui| {
            ui::faint(ui, "Wysyłane z kontakt@kalkmate.pl, tak jak w Poczcie.");
            ui::field(ui, "Temat", |ui| ui.add(egui::TextEdit::singleline(&mut self.email_subject).desired_width(f32::INFINITY)));
            ui.add_space(4.0);
            ui::field(ui, "Instrukcja dla AI (opcjonalnie)", |ui| {
                ui.horizontal(|ui| {
                    let w = (ui.available_width() - 170.0).max(120.0);
                    ui.add(
                        egui::TextEdit::singleline(&mut self.email_instruction)
                            .desired_width(w)
                            .hint_text("np. poinformuj o opóźnieniu wysyłki…"),
                    );
                    let gen_busy = self.email_gen.is_running();
                    if gated(ui, !gen_busy, |ui| ui::button(ui, icons::SPARKLE, if gen_busy { "Generuję…" } else { "Wygeneruj AI" })) {
                        self.email_gen_err = None;
                        let api = cx.api.clone();
                        let path = self.path("/email-draft");
                        let body = json!({ "instruction": self.email_instruction });
                        self.email_gen.start(&ctx, move || api.post::<Value, Value>(&path, &body));
                    }
                });
            });
            if let Some(e) = &self.email_gen_err {
                ui::callout(ui, Tone::Danger, e);
            }
            ui.add_space(4.0);
            ui::field(ui, "Treść", |ui| {
                ui.add(
                    egui::TextEdit::multiline(&mut self.email_body)
                        .desired_rows(9)
                        .desired_width(f32::INFINITY)
                        .hint_text("Treść wiadomości…"),
                )
            });
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                let sending = self.email_send.is_running();
                let ready = !self.email_subject.trim().is_empty() && !self.email_body.trim().is_empty() && !sending;
                if gated(ui, ready, |ui| ui::button_primary(ui, icons::PAPER_PLANE_TILT, if sending { "Wysyłanie…" } else { "Wyślij" })) {
                    self.email_msg = None;
                    let api = cx.api.clone();
                    let path = self.path("/send-email");
                    let body = json!({ "subject": self.email_subject, "html": html_body(&self.email_body) });
                    self.email_send.start(&ctx, move || api.post::<Value, Value>(&path, &body));
                }
                if sending {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });
            show_msg(ui, &self.email_msg);
            ui::faint(ui, format!("Odbiorca: {}", o.customer_email));
        });
    }
}
