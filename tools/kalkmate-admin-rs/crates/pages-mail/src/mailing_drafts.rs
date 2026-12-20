//! Mailing → „Szkice z MCP”: szkice newslettera przygotowane przez konektor MCP
//! (Claude, kalendarz sezonowy). Podgląd, poprawki PL, Zatwierdź i wyślij / Odrzuć.
//! API: GET /api/admin/mcp/newsletter-drafts?status=…,
//!      POST /api/admin/mcp/newsletter-drafts/{id} {action: preview|edit|approve|reject}.

use std::collections::BTreeMap;

use egui_extras::Column;
use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt, icons, ui, Action, ApiError, Ctx, Remote, Tone};
use serde::Deserialize;

use crate::mailing::{locale_name, LOCALES};
use crate::util::{check_ok, html_to_text, open_html};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Content {
    subject: String,
    title: String,
    preheader: Option<String>,
    eyebrow: Option<String>,
    body: String,
    cta_text: Option<String>,
    cta_url: Option<String>,
    translations: Option<BTreeMap<String, Value>>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Audience {
    registered: bool,
    buyers: bool,
    verified_only: bool,
    country: String,
    consent_only: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Draft {
    id: String,
    subject: String,
    status: String,
    audience: Audience,
    languages: Vec<String>,
    created_at: Option<String>,
    updated_at: Option<String>,
    requested_at: Option<String>,
    decided_at: Option<String>,
    campaign_id: Option<String>,
    note: Option<String>,
    content: Content,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct DraftsResp {
    drafts: Vec<Draft>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Recipients {
    total: i64,
    by_lang: BTreeMap<String, i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct DPreview {
    subject: String,
    html: String,
    translated: bool,
    lang: String,
    recipients: Recipients,
    #[serde(skip)]
    text: String,
    #[serde(skip)]
    draft_id: String,
}

/// Formularz poprawek (wersja PL + link).
#[derive(Debug, Clone, Default)]
struct EditForm {
    id: String,
    subject: String,
    title: String,
    preheader: String,
    eyebrow: String,
    body: String,
    cta_text: String,
    cta_url: String,
    drop_translations: bool,
    has_translations: bool,
}

impl EditForm {
    fn from(d: &Draft) -> Self {
        let c = &d.content;
        Self {
            id: d.id.clone(),
            subject: c.subject.clone(),
            title: c.title.clone(),
            preheader: c.preheader.clone().unwrap_or_default(),
            eyebrow: c.eyebrow.clone().unwrap_or_default(),
            body: c.body.clone(),
            cta_text: c.cta_text.clone().unwrap_or_default(),
            cta_url: c.cta_url.clone().unwrap_or_default(),
            drop_translations: false,
            has_translations: c.translations.as_ref().is_some_and(|t| !t.is_empty()),
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum Filter {
    #[default]
    Awaiting,
    Draft,
    Approved,
    Rejected,
    All,
}

impl Filter {
    fn query(self) -> &'static str {
        match self {
            Filter::Awaiting => "?status=awaiting_approval",
            Filter::Draft => "?status=draft",
            Filter::Approved => "?status=approved",
            Filter::Rejected => "?status=rejected",
            Filter::All => "",
        }
    }
}

fn status_badge(ui: &mut egui::Ui, status: &str) {
    let (t, tone) = match status {
        "awaiting_approval" => ("czeka na akceptację", Tone::Warning),
        "approved" => ("zatwierdzony", Tone::Success),
        "rejected" => ("odrzucony", Tone::Danger),
        "draft" => ("szkic", Tone::Neutral),
        other => (other, Tone::Neutral),
    };
    ui::badge(ui, t, tone);
}

fn audience_text(a: &Audience) -> String {
    let mut who = Vec::new();
    if a.registered {
        who.push(if a.verified_only { "konta z potwierdzonym e-mailem" } else { "zarejestrowani" });
    }
    if a.buyers {
        who.push("kupujący");
    }
    let country = match a.country.as_str() {
        "PL" => ", tylko Polska",
        "foreign" => ", tylko zagranica",
        _ => "",
    };
    let consent = if a.consent_only { " — wyłącznie ze zgodą marketingową" } else { "" };
    format!("{}{country}{consent}", if who.is_empty() { "nikt".to_string() } else { who.join(" + ") })
}

pub struct DraftsTab {
    filter: Filter,
    list: Remote<DraftsResp>,
    selected: Option<String>,
    lang: String,
    preview: Remote<DPreview>,
    edit: Option<EditForm>,
    save: Action<Draft>,
    decide: Action<(String, Value)>,
    browser: Action<()>,
    confirm: ui::Confirm,
}

impl Default for DraftsTab {
    fn default() -> Self {
        Self {
            filter: Filter::default(),
            list: Remote::default(),
            selected: None,
            lang: "pl".into(),
            preview: Remote::default(),
            edit: None,
            save: Action::default(),
            decide: Action::default(),
            browser: Action::default(),
            confirm: ui::Confirm::default(),
        }
    }
}

impl DraftsTab {
    pub fn invalidate(&mut self) {
        self.list.invalidate();
        if self.selected.is_some() {
            self.preview.invalidate();
        }
    }

    fn load_preview(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let Some(id) = self.selected.clone() else { return };
        let api = cx.api.clone();
        let lang = self.lang.clone();
        self.preview.request(ctx, move || {
            let mut p: DPreview = api.post(&format!("/api/admin/mcp/newsletter-drafts/{}", enc(&id)), &json!({ "action": "preview", "lang": lang }))?;
            p.text = html_to_text(&p.html);
            p.draft_id = id;
            Ok(p)
        });
    }

    pub fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.list.needs_load() {
            let api = cx.api.clone();
            let q = self.filter.query();
            self.list.request(ui.ctx(), move || api.get(&format!("/api/admin/mcp/newsletter-drafts{q}")));
        }
        if self.selected.is_some() && self.preview.needs_load() {
            self.load_preview(ui.ctx(), cx);
        }
        if let Some(res) = self.save.poll() {
            match res {
                Ok(d) => {
                    cx.toasts.success("Szkic zapisany");
                    if let Some(list) = self.list.data_mut()
                        && let Some(x) = list.drafts.iter_mut().find(|x| x.id == d.id) {
                            *x = d;
                        }
                    self.edit = None;
                    self.list.invalidate();
                    self.load_preview(ui.ctx(), cx);
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.decide.poll() {
            match res {
                Ok((action, v)) => {
                    if action == "approve" {
                        let total = v.pointer("/campaign/total").and_then(Value::as_i64).unwrap_or(0);
                        cx.toasts.success(format!("Wysyłka ruszyła — {total} odbiorców. Postęp w zakładce Newsletter."));
                    } else {
                        cx.toasts.info("Szkic odrzucony");
                    }
                    self.list.invalidate();
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(Err(e)) = self.browser.poll() {
            cx.toasts.error(e.to_string());
        }
        if self.confirm.show(ui.ctx()) == Some(true) {
            let tag = self.confirm.tag.clone();
            if let Some((action, id)) = tag.split_once(':') {
                let api = cx.api.clone();
                let (action, id) = (action.to_string(), id.to_string());
                self.decide.start(ui.ctx(), move || {
                    let v = check_ok(api.post(&format!("/api/admin/mcp/newsletter-drafts/{}", enc(&id)), &json!({ "action": action }))?)?;
                    Ok((action, v))
                });
            }
        }

        let p = pal(ui);
        ui.horizontal(|ui| {
            if ui::tabs(ui, &mut self.filter, &[
                (Filter::Awaiting, "Czekają na akceptację"),
                (Filter::Draft, "Szkice"),
                (Filter::Approved, "Zatwierdzone"),
                (Filter::Rejected, "Odrzucone"),
                (Filter::All, "Wszystkie"),
            ]) {
                self.list.invalidate();
            }
        });

        if let Some(err) = self.list.error().map(str::to_string) {
            if err.contains("HTTP 404") {
                ui::callout(ui, Tone::Warning, "Konektor MCP jest wyłączony na serwerze (MCP_ENABLED) albo serwer nie ma jeszcze tej funkcji.");
                return;
            }
            if ui::error_retry(ui, &err) {
                self.list.invalidate();
            }
        }
        let loading = self.list.is_loading();
        let Some(data) = self.list.data().cloned() else {
            if loading {
                ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie szkiców…"));
            }
            return;
        };

        let mut clicked: Option<String> = None;
        ui::section(ui, "Szkice newslettera", |ui| {
            if loading {
                ui.add(egui::Spinner::new().size(14.0));
            }
        }, |ui| {
            if data.drafts.is_empty() {
                ui::empty(ui, icons::ENVELOPE_OPEN, "Brak szkiców", "Szkice powstają, gdy Claude przygotuje newsletter przez konektor MCP i poprosi o akceptację.");
                return;
            }
            ui::table(ui, "mcp_drafts")
                .sense(egui::Sense::click())
                .column(Column::remainder().at_least(240.0).clip(true))
                .column(Column::exact(150.0))
                .column(Column::exact(110.0))
                .column(Column::exact(140.0))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "Temat"));
                    h.col(|ui| ui::th(ui, "Status"));
                    h.col(|ui| ui::th(ui, "Języki"));
                    h.col(|ui| ui::th(ui, "Zmieniony"));
                })
                .body(|body| {
                    body.rows(ui::ROW_HEIGHT, data.drafts.len(), |mut row| {
                        let d = &data.drafts[row.index()];
                        row.set_selected(self.selected.as_deref() == Some(d.id.as_str()));
                        row.col(|ui| {
                            ui.label(RichText::new(&d.subject).color(p.text).family(theme::medium()));
                        });
                        row.col(|ui| status_badge(ui, &d.status));
                        row.col(|ui| {
                            ui.label(theme::mono(d.languages.join(", ").to_uppercase()).color(p.text_muted));
                        });
                        row.col(|ui| {
                            let v = d.updated_at.clone().map(Value::from).unwrap_or(Value::Null);
                            ui.label(RichText::new(fmt::relative(&v)).color(p.text_muted)).on_hover_text(fmt::datetime(&v));
                        });
                        if row.response().clicked() {
                            clicked = Some(d.id.clone());
                        }
                    });
                });
        });
        if let Some(id) = clicked
            && self.selected.as_deref() != Some(id.as_str()) {
                self.selected = Some(id);
                self.edit = None;
                self.load_preview(ui.ctx(), cx);
            }

        let Some(sel) = self.selected.clone() else { return };
        let Some(draft) = data.drafts.iter().find(|d| d.id == sel).cloned() else { return };
        self.detail_ui(ui, cx, &draft);
    }

    fn detail_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, d: &Draft) {
        let p = pal(ui);
        let editable = d.status != "approved";
        let busy = self.decide.is_running() || self.save.is_running();
        let mut close = false;
        ui::section(ui, &d.subject, |ui| {
            if ui::icon_button(ui, icons::X, "Zamknij").clicked() {
                close = true;
            }
            status_badge(ui, &d.status);
        }, |ui| {
            let recipients = self.preview.data().filter(|pv| pv.draft_id == d.id).map(|pv| pv.recipients.clone());
            ui::kv_grid(ui, ("mcp_draft_kv", &d.id), |ui| {
                ui::kv(ui, "Odbiorcy", audience_text(&d.audience));
                if let Some(r) = &recipients {
                    let by: Vec<String> = r.by_lang.iter().map(|(l, n)| format!("{} {n}", l.to_uppercase())).collect();
                    ui::kv(ui, "Liczba odbiorców", RichText::new(format!("{}{}", fmt::int(r.total), if by.is_empty() { String::new() } else { format!("  ({})", by.join(", ")) })).color(p.text).family(theme::medium()));
                }
                ui::kv(ui, "Wersje językowe", d.languages.join(", ").to_uppercase());
                if let Some(n) = d.note.as_deref().filter(|n| !n.is_empty()) {
                    ui::kv(ui, "Notka od Claude", RichText::new(n).color(p.text));
                }
                ui::kv(ui, "Utworzony", fmt::datetime(&d.created_at.clone().map(Value::from).unwrap_or(Value::Null)));
                if let Some(r) = &d.requested_at {
                    ui::kv(ui, "Prośba o wysyłkę", fmt::datetime(&Value::from(r.clone())));
                }
                if let Some(r) = &d.decided_at {
                    ui::kv(ui, "Decyzja", fmt::datetime(&Value::from(r.clone())));
                }
                if let Some(c) = &d.campaign_id {
                    ui::kv(ui, "Kampania", theme::mono(c));
                }
                if let Some(u) = d.content.cta_url.as_deref().filter(|u| !u.is_empty()) {
                    ui::kv(ui, "Link przycisku", theme::mono(u));
                }
            });

            // Akcje
            ui.horizontal(|ui| {
                if d.status == "awaiting_approval" {
                    if ui.add_enabled_ui(!busy && self.edit.is_none(), |ui| ui::button_primary(ui, icons::PAPER_PLANE_TILT, "Zatwierdź i wyślij")).inner.clicked() {
                        let who = match &recipients {
                            Some(r) => format!("do {} odbiorców", fmt::int(r.total)),
                            None => "do wszystkich odbiorców".to_string(),
                        };
                        self.confirm.open(
                            "Wysłać newsletter do klientów?",
                            &format!("„{}” pójdzie {who} z aktywną zgodą marketingową (brakujące języki przetłumaczy AI). Wysyłki nie da się cofnąć.", d.subject),
                            "Wyślij do klientów",
                            true,
                            format!("approve:{}", d.id),
                        );
                    }
                } else if d.status == "draft" {
                    ui::faint(ui, "Szkic jeszcze nie czeka na akceptację — Claude musi najpierw poprosić o wysyłkę (request_newsletter_send).");
                }
                if editable {
                    if self.edit.is_none() && ui.add_enabled_ui(!busy, |ui| ui::button(ui, icons::PENCIL_SIMPLE, "Popraw treść")).inner.clicked() {
                        self.edit = Some(EditForm::from(d));
                    }
                    if d.status != "rejected" && ui.add_enabled_ui(!busy, |ui| ui::button_danger(ui, icons::PROHIBIT, "Odrzuć")).inner.clicked() {
                        self.confirm.open("Odrzucić szkic?", &format!("„{}” nie zostanie wysłany. Claude może go potem poprawić i poprosić ponownie.", d.subject), "Odrzuć", true, format!("reject:{}", d.id));
                    }
                }
            });

            if self.edit.as_ref().is_some_and(|e| e.id == d.id) {
                self.edit_ui(ui, cx);
                return;
            }

            // Podgląd
            ui::divider(ui);
            ui.horizontal(|ui| {
                ui.label(theme::label("Podgląd").color(p.text_muted));
                let before = self.lang.clone();
                egui::ComboBox::from_id_salt("mcp_draft_lang").width(160.0).selected_text(locale_name(&self.lang)).show_ui(ui, |ui| {
                    for (code, name) in LOCALES {
                        ui.selectable_value(&mut self.lang, code.to_string(), format!("{name} ({code})"));
                    }
                });
                if before != self.lang {
                    self.load_preview(ui.ctx(), cx);
                }
                let html = self.preview.data().filter(|pv| pv.draft_id == d.id).map(|pv| pv.html.clone());
                if ui.add_enabled_ui(html.is_some() && !self.browser.is_running(), |ui| ui::button(ui, icons::ARROW_SQUARE_OUT, "Otwórz w przeglądarce")).inner.clicked()
                    && let Some(html) = html {
                        open_html(&mut self.browser, ui.ctx(), "newsletter-szkic", html);
                    }
                if self.preview.is_loading() {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });
            if let Some(err) = self.preview.error().map(str::to_string) {
                ui::callout(ui, Tone::Danger, &err);
            }
            if let Some(pv) = self.preview.data().filter(|pv| pv.draft_id == d.id).cloned() {
                if !pv.translated {
                    ui::callout(ui, Tone::Info, &format!("Brak wersji {} — pokazano treść PL. Przy wysyłce brakujący język przetłumaczy AI.", pv.lang.to_uppercase()));
                }
                ui::kv_grid(ui, ("mcp_draft_subject", &d.id), |ui| {
                    ui::kv(ui, "Temat", RichText::new(&pv.subject).color(p.text).family(theme::medium()));
                });
                egui::Frame::new()
                    .fill(p.surface_alt)
                    .corner_radius(egui::CornerRadius::same(8))
                    .inner_margin(egui::Margin::same(12))
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        egui::ScrollArea::vertical().id_salt("mcp_draft_text").max_height(460.0).auto_shrink([false, true]).show(ui, |ui| {
                            ui.add(egui::Label::new(RichText::new(&pv.text).color(p.text)).wrap().selectable(true));
                        });
                    });
            }
        });
        if close {
            self.selected = None;
            self.edit = None;
        }
    }

    fn edit_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let saving = self.save.is_running();
        let Some(f) = self.edit.as_mut() else { return };
        ui::divider(ui);
        ui::callout(ui, Tone::Info, "Poprawiasz wersję polską. Status szkicu się nie zmienia — po zapisaniu możesz od razu zatwierdzić wysyłkę.");
        let line = |ui: &mut egui::Ui, label: &str, v: &mut String, hint: &str| {
            ui::field(ui, label, |ui| ui.add(egui::TextEdit::singleline(v).hint_text(hint).desired_width(f32::INFINITY)));
        };
        line(ui, "Temat", &mut f.subject, "Temat maila");
        line(ui, "Podgląd w skrzynce (preheader)", &mut f.preheader, "Szary tekst obok tematu");
        line(ui, "Napis nad nagłówkiem", &mut f.eyebrow, "np. Mikołajki");
        line(ui, "Nagłówek", &mut f.title, "Duży nagłówek w treści");
        ui::field(ui, "Treść", |ui| {
            ui.add(egui::TextEdit::multiline(&mut f.body).desired_rows(14).desired_width(f32::INFINITY));
        });
        ui::faint(ui, "Format: pusta linia = akapit, „## ” = śródtytuł, „- ” = lista, **pogrubienie**, [tekst](https://link), {{imie}} = imię odbiorcy.");
        line(ui, "Tekst przycisku", &mut f.cta_text, "np. Kup teraz");
        line(ui, "Link przycisku", &mut f.cta_url, "https://kalkmate.pl/#kup");
        if f.has_translations {
            ui.checkbox(&mut f.drop_translations, "Usuń tłumaczenia (po zmianie treści byłyby nieaktualne — AI przetłumaczy przy wysyłce)");
        }
        let valid = !f.subject.trim().is_empty() && !f.body.trim().is_empty() && (f.cta_url.trim().is_empty() || f.cta_url.trim().starts_with("https://"));
        let mut cancel = false;
        let mut submit = None;
        ui.horizontal(|ui| {
            if ui.add_enabled_ui(valid && !saving, |ui| ui::button_primary(ui, icons::FLOPPY_DISK, if saving { "Zapisuję…" } else { "Zapisz poprawki" })).inner.clicked() {
                submit = Some(f.clone());
            }
            if ui::button(ui, "", "Anuluj").clicked() {
                cancel = true;
            }
            if !valid {
                ui::faint(ui, "Temat i treść są wymagane, link musi zaczynać się od https://");
            }
        });
        if cancel {
            self.edit = None;
        }
        if let Some(f) = submit {
            let api = cx.api.clone();
            let body = json!({
                "action": "edit",
                "subject": f.subject.trim(), "title": f.title.trim(), "preheader": f.preheader.trim(), "eyebrow": f.eyebrow.trim(),
                "body": f.body, "ctaText": f.cta_text.trim(), "ctaUrl": f.cta_url.trim(), "dropTranslations": f.drop_translations,
            });
            self.save.start(ui.ctx(), move || {
                let v = check_ok(api.post(&format!("/api/admin/mcp/newsletter-drafts/{}", enc(&f.id)), &body)?)?;
                let d = v.get("draft").cloned().ok_or_else(|| ApiError::Decode("brak pola draft".into()))?;
                kalkmate_core::serde_json::from_value::<Draft>(d).map_err(|e| ApiError::Decode(e.to_string()))
            });
        }
    }
}
