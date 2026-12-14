//! Edytor wiadomości (odpowiedź i nowa wiadomość): treść, załączniki, AI, tłumaczenie, wysyłka.

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::pal;
use kalkmate_core::{fmt, icons, ui, Action, ApiError, Ctx, Tone};

use crate::util::{attachments_json, check_ok, esc, map_send_err, pick_attachments, Attachment, MAX_FILES, MAX_TOTAL};

pub enum Mode {
    Reply { uid: i64, folder: String, reference: String },
    New,
}

#[derive(Default)]
pub struct EditorOut {
    pub sent: bool,
    pub cancel: bool,
}

pub struct Editor {
    pub mode: Mode,
    pub to: String,
    pub cc: String,
    pub show_cc: bool,
    pub subject: String,
    pub text: String,
    pub attachments: Vec<Attachment>,
    send: Action<()>,
    ai: Action<(String, i64)>,
    translate: Action<String>,
    pick: Action<Vec<Attachment>>,
    status: Option<(Tone, String)>,
    orders_found: Option<i64>,
    just_opened: bool,
}

fn to_html(text: &str) -> String {
    format!("<div style=\"font-family:sans-serif;font-size:14px;white-space:pre-wrap;\">{}</div>", esc(text))
}

impl Editor {
    pub fn new(mode: Mode, to: String, subject: String) -> Self {
        Self {
            mode,
            to,
            cc: String::new(),
            show_cc: false,
            subject,
            text: String::new(),
            attachments: Vec::new(),
            send: Action::default(),
            ai: Action::default(),
            translate: Action::default(),
            pick: Action::default(),
            status: None,
            orders_found: None,
            just_opened: true,
        }
    }

    fn busy(&self) -> bool {
        self.send.is_running() || self.ai.is_running() || self.translate.is_running()
    }

    /// Szkic AI: to, co w polu, idzie jako kontekst (puste pole = zwykła odpowiedź).
    pub fn start_ai(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let api = cx.api.clone();
        let instruction = self.text.trim().to_string();
        match &self.mode {
            Mode::Reply { uid, folder, .. } => {
                let (uid, folder) = (*uid, folder.clone());
                self.ai.start(ctx, move || {
                    let v: Value = check_ok(api.post(&format!("/api/admin/mailbox/{uid}/draft-reply"), &json!({ "folder": folder, "instruction": instruction }))?)?;
                    Ok((v["draft"].as_str().unwrap_or_default().to_string(), v["ordersFound"].as_i64().unwrap_or(0)))
                });
            }
            Mode::New => {
                if self.subject.trim().is_empty() && instruction.is_empty() {
                    self.status = Some((Tone::Danger, "Wpisz temat albo kilka słów w treści — AI zrobi z tego maila.".into()));
                    return;
                }
                let body = json!({ "to": self.to, "subject": self.subject, "instruction": self.text });
                self.ai.start(ctx, move || {
                    let v: Value = check_ok(api.post("/api/admin/mailbox/draft-new", &body)?)?;
                    Ok((v["draft"].as_str().unwrap_or_default().to_string(), v["ordersFound"].as_i64().unwrap_or(0)))
                });
            }
        }
        self.status = None;
        self.orders_found = None;
    }

    fn can_send(&self) -> bool {
        let has_body = !self.text.trim().is_empty() || !self.attachments.is_empty();
        match self.mode {
            Mode::Reply { .. } => has_body && !self.to.trim().is_empty(),
            Mode::New => has_body && !self.to.trim().is_empty() && !self.subject.trim().is_empty(),
        }
    }

    fn start_send(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let api = cx.api.clone();
        let html = to_html(&self.text);
        let atts = attachments_json(&self.attachments);
        self.status = None;
        match &self.mode {
            Mode::Reply { uid, folder, .. } => {
                let body = json!({ "folder": folder, "toAddress": self.to.trim(), "subject": self.subject, "html": html, "attachments": atts });
                let uid = *uid;
                self.send.start(ctx, move || {
                    let _: Value = check_ok(api.post(&format!("/api/admin/mailbox/{uid}/reply"), &body).map_err(map_send_err)?)?;
                    Ok(())
                });
            }
            Mode::New => {
                let body = json!({ "to": self.to, "cc": self.cc, "subject": self.subject, "html": html, "attachments": atts });
                self.send.start(ctx, move || {
                    let _: Value = check_ok(api.post("/api/admin/mailbox/send", &body).map_err(map_send_err)?)?;
                    Ok(())
                });
            }
        }
    }

    fn start_translate(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let Mode::Reply { reference, .. } = &self.mode else { return };
        let api = cx.api.clone();
        let body = json!({ "mode": "match-language", "text": self.text, "referenceText": reference });
        self.status = None;
        self.translate.start(ctx, move || {
            let v: Value = check_ok(api.post("/api/admin/mailbox/translate", &body)?)?;
            Ok(v["translated"].as_str().unwrap_or_default().to_string())
        });
    }

    fn poll(&mut self, cx: &mut Ctx) -> bool {
        let mut sent = false;
        if let Some(res) = self.send.poll() {
            match res {
                Ok(()) => {
                    cx.toasts.success("Wysłano wiadomość");
                    self.text.clear();
                    self.attachments.clear();
                    sent = true;
                }
                Err(e) => self.status = Some((Tone::Danger, e.to_string())),
            }
        }
        if let Some(res) = self.ai.poll() {
            match res {
                Ok((draft, orders)) => {
                    self.text = draft;
                    self.orders_found = matches!(self.mode, Mode::Reply { .. }).then_some(orders);
                }
                Err(e) => self.status = Some((Tone::Danger, e.to_string())),
            }
        }
        if let Some(res) = self.translate.poll() {
            match res {
                Ok(t) => self.text = t,
                Err(e) => self.status = Some((Tone::Danger, e.to_string())),
            }
        }
        if let Some(res) = self.pick.poll() {
            match res {
                Ok(added) => self.add_attachments(added),
                Err(e) => self.status = Some((Tone::Danger, e.to_string())),
            }
        }
        sent
    }

    fn add_attachments(&mut self, added: Vec<Attachment>) {
        if added.is_empty() {
            return;
        }
        if self.attachments.len() + added.len() > MAX_FILES {
            self.status = Some((Tone::Danger, format!("Maksymalnie {MAX_FILES} załączników.")));
            return;
        }
        let total: usize = self.attachments.iter().chain(added.iter()).map(|a| a.size).sum();
        if total > MAX_TOTAL {
            self.status = Some((Tone::Danger, "Załączniki są za duże (max 15 MB łącznie).".into()));
            return;
        }
        self.attachments.extend(added);
    }

    pub fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) -> EditorOut {
        let mut out = EditorOut::default();
        if self.poll(cx) {
            out.sent = true;
        }
        let p = pal(ui);
        let busy = self.busy();
        let is_reply = matches!(self.mode, Mode::Reply { .. });
        let frame = egui::Frame::new()
            .fill(p.surface_alt)
            .corner_radius(egui::CornerRadius::same(10))
            .inner_margin(egui::Margin::same(14))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.spacing_mut().item_spacing.y = 10.0;
                ui.label(kalkmate_core::theme::h2(if is_reply { "Odpowiedź" } else { "Nowa wiadomość" }).color(p.text));
                if !is_reply {
                    ui::faint(ui, "Od: KalkMate <kontakt@kalkmate.pl>");
                }
                ui.horizontal(|ui| {
                    ui.add(
                        egui::TextEdit::singleline(&mut self.to)
                            .hint_text(if is_reply { "Do" } else { "Do (kilka adresów po przecinku)" })
                            .desired_width(if is_reply { ui.available_width() * 0.5 } else { ui.available_width() - 90.0 }),
                    );
                    if is_reply {
                        ui.add(egui::TextEdit::singleline(&mut self.subject).hint_text("Temat").desired_width(f32::INFINITY));
                    } else if !self.show_cc && ui::button(ui, icons::PLUS, "DW").clicked() {
                        self.show_cc = true;
                    }
                });
                if !is_reply {
                    if self.show_cc {
                        ui.add(egui::TextEdit::singleline(&mut self.cc).hint_text("DW (kopia)").desired_width(f32::INFINITY));
                    }
                    ui.add(egui::TextEdit::singleline(&mut self.subject).hint_text("Temat").desired_width(f32::INFINITY));
                }
                ui.add(
                    egui::TextEdit::multiline(&mut self.text)
                        .hint_text(if is_reply {
                            "Treść odpowiedzi… (albo notatki dla AI, np. „wysyłka w piątek, przeproś za opóźnienie”)"
                        } else {
                            "Treść wiadomości… (albo luźne notatki — „Napisz z AI” zrobi z nich maila)"
                        })
                        .desired_rows(if is_reply { 8 } else { 12 })
                        .desired_width(f32::INFINITY),
                );

                // załączniki
                if !self.attachments.is_empty() {
                    let mut remove = None;
                    for (i, a) in self.attachments.iter().enumerate() {
                        ui.horizontal(|ui| {
                            ui.label(RichText::new(icons::PAPERCLIP).color(p.text_faint));
                            ui.label(RichText::new(&a.filename).color(p.text));
                            ui::faint(ui, fmt::bytes(a.size as u64));
                            if ui::icon_button(ui, icons::X, "Usuń załącznik").clicked() {
                                remove = Some(i);
                            }
                        });
                    }
                    if let Some(i) = remove {
                        self.attachments.remove(i);
                    }
                }

                ui.horizontal_wrapped(|ui| {
                    let can_send = self.can_send() && !busy;
                    let label = if self.send.is_running() { "Wysyłam…" } else { "Wyślij" };
                    if ui.add_enabled_ui(can_send, |ui| ui::button_primary(ui, icons::PAPER_PLANE_TILT, label)).inner.clicked() {
                        self.start_send(ui.ctx(), cx);
                    }
                    if ui::button(ui, "", "Anuluj").clicked() {
                        out.cancel = true;
                    }
                    ui.add_space(8.0);
                    let ai_label = if self.ai.is_running() {
                        "Generuję…"
                    } else if !self.text.trim().is_empty() {
                        "AI z moich notatek"
                    } else if is_reply {
                        "Wygeneruj odpowiedź AI"
                    } else {
                        "Napisz z AI"
                    };
                    let ai_tip = if is_reply {
                        "AI napisze odpowiedź na podstawie maila, zamówień klienta z bazy i tego, co wpisano w polu (notatki). Wynik zastępuje pole — przejrzyj przed wysłaniem."
                    } else {
                        "AI napisze maila na podstawie tematu i tego, co wpisano w treść (notatki). Wynik zastępuje treść — przejrzyj przed wysłaniem."
                    };
                    if ui.add_enabled_ui(!busy, |ui| ui::button(ui, icons::SPARKLE, ai_label)).inner.on_hover_text(ai_tip).clicked() {
                        self.start_ai(ui.ctx(), cx);
                    }
                    if is_reply {
                        let can = !busy && !self.text.trim().is_empty();
                        let label = if self.translate.is_running() { "Tłumaczę…" } else { "Przetłumacz na język klienta" };
                        if ui.add_enabled_ui(can, |ui| ui::button(ui, icons::TRANSLATE, label)).inner.on_hover_text("Tłumaczy treść na język oryginalnego maila klienta").clicked() {
                            self.start_translate(ui.ctx(), cx);
                        }
                    }
                    let picking = self.pick.is_running();
                    if ui.add_enabled_ui(!picking && !self.send.is_running(), |ui| ui::button(ui, icons::PAPERCLIP, if picking { "Dodaję…" } else { "Dodaj zdjęcie / plik" })).inner.clicked() {
                        self.pick.start(ui.ctx(), || pick_attachments().map_err(ApiError::Decode));
                    }
                });

                if let Some((tone, msg)) = &self.status {
                    ui::callout(ui, *tone, msg);
                }
                if let Some(n) = self.orders_found {
                    ui::faint(
                        ui,
                        if n > 0 { format!("AI widziało zamówienia tego klienta: {n}") } else { "AI nie znalazło żadnego zamówienia tego adresu e-mail w bazie".to_string() },
                    );
                }
            });
        if std::mem::take(&mut self.just_opened) {
            frame.response.scroll_to_me(Some(egui::Align::TOP));
        }
        out
    }
}
