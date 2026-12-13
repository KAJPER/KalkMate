//! Newsletter: edytor treści PL, tłumaczenie EN/DE z ręczną poprawką, odbiorcy z filtrami,
//! test, wysyłka kampanii z postępem i historia.
//! API: /api/admin/newsletter/{recipients,translate,test,campaigns,campaigns/{id},unsubscribe}.

use std::time::Duration;

use egui_extras::Column;
use kalkmate_core::egui::{self, CornerRadius, Margin, RichText};
use kalkmate_core::serde_json::{self, json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, fmt, icons, ui, Action, Api, ApiError, Ctx, Page, Remote, Route, Tone};
use serde::{Deserialize, Serialize};

use crate::nl_html::{self, Block, Mail};
use crate::util::{check_ok, open_html, pick_newsletter_image, Attachment};

// --- model -------------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Texts {
    subject: String,
    preheader: String,
    eyebrow: String,
    title: String,
    body: String,
    cta_text: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Translations {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    en: Option<Texts>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    de: Option<Texts>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Draft {
    subject: String,
    preheader: String,
    eyebrow: String,
    title: String,
    body: String,
    cta_text: String,
    cta_url: String,
}

impl Default for Draft {
    fn default() -> Self {
        Self {
            subject: String::new(),
            preheader: String::new(),
            eyebrow: String::new(),
            title: String::new(),
            body: "Cześć {{imie}},\n\n".into(),
            cta_text: String::new(),
            cta_url: "https://kalkmate.pl".into(),
        }
    }
}

impl Draft {
    fn texts(&self) -> Texts {
        Texts {
            subject: self.subject.clone(),
            preheader: self.preheader.clone(),
            eyebrow: self.eyebrow.clone(),
            title: self.title.clone(),
            body: self.body.clone(),
            cta_text: self.cta_text.clone(),
        }
    }
    /// Klucz treści źródłowej — gdy polski tekst się zmieni, tłumaczenia są nieaktualne.
    fn source_key(&self) -> String {
        serde_json::to_string(&[&self.subject, &self.preheader, &self.eyebrow, &self.title, &self.body, &self.cta_text]).unwrap_or_default()
    }
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Saved {
    draft: Draft,
    translations: Translations,
    from: Option<String>,
}

fn saved_path() -> std::path::PathBuf {
    desktop::config_dir().join("newsletter-draft.json")
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Lang {
    Pl,
    En,
    De,
}

impl Lang {
    fn code(self) -> &'static str {
        match self {
            Lang::Pl => "pl",
            Lang::En => "en",
            Lang::De => "de",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Country {
    All,
    Pl,
    Foreign,
}

impl Country {
    fn code(self) -> &'static str {
        match self {
            Country::All => "all",
            Country::Pl => "PL",
            Country::Foreign => "foreign",
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
struct Recipient {
    email: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    registered: bool,
    #[serde(default)]
    buyer: bool,
    #[serde(default)]
    country: Option<String>,
    #[serde(default)]
    unsubscribed: bool,
    #[serde(default)]
    consent: bool,
    #[serde(default)]
    lang: String,
}

#[derive(Deserialize)]
struct RecipientsResp {
    #[serde(default)]
    recipients: Vec<Recipient>,
}

#[derive(Debug, Clone, Deserialize)]
struct Campaign {
    id: String,
    #[serde(default)]
    subject: String,
    #[serde(default)]
    status: String,
    #[serde(default)]
    total: Value,
    #[serde(default)]
    sent: Value,
    #[serde(default)]
    failed: Value,
    #[serde(default, rename = "createdAt")]
    created_at: Value,
    #[serde(default)]
    running: bool,
}

fn num(v: &Value) -> i64 {
    v.as_i64().or_else(|| v.as_str().and_then(|s| s.parse().ok())).unwrap_or(0)
}

#[derive(Deserialize)]
struct CampaignsResp {
    #[serde(default)]
    campaigns: Vec<Campaign>,
}

#[derive(Debug, Clone)]
struct Failure {
    email: String,
    error: String,
}

struct Reuse {
    draft: Draft,
    translations: Translations,
    from: Option<String>,
    image: Option<Attachment>,
}

struct SendOut {
    translated: Option<Translations>,
    total: i64,
}

#[derive(Default)]
struct Stats {
    active: usize,
    unsub: usize,
    pl: usize,
    en: usize,
    de: usize,
}

// --- wywołania API (blokujące — tylko w wątku tła) -----------------------------------------------

fn content_json(draft: &Draft, tr: &Translations, image: &Option<Attachment>) -> Value {
    json!({
        "subject": draft.subject, "preheader": draft.preheader, "eyebrow": draft.eyebrow, "title": draft.title,
        "body": draft.body, "ctaText": draft.cta_text, "ctaUrl": draft.cta_url, "lang": "pl",
        "translations": tr,
        "image": image.as_ref().map(|i| json!({ "filename": i.filename, "contentType": i.content_type, "data": i.data })),
    })
}

fn translate_call(api: &Api, draft: &Draft) -> Result<Translations, ApiError> {
    let v: Value = check_ok(api.post("/api/admin/newsletter/translate", &json!({ "content": content_json(draft, &Translations::default(), &None) }))?)?;
    serde_json::from_value(v["translations"].clone()).map_err(|e| ApiError::Decode(e.to_string()))
}

// --- strona --------------------------------------------------------------------------------------

pub struct NewsletterPage {
    draft: Draft,
    image: Option<Attachment>,
    translations: Translations,
    translated_from: Option<String>,
    pending_key: String,
    preview_lang: Lang,
    edit_translation: bool,
    preview_cache: Option<(Lang, String, Vec<Block>)>,
    dirty: bool,

    registered: bool,
    verified_only: bool,
    buyers: bool,
    country: Country,
    consent_only: bool,
    recipients: Remote<Vec<Recipient>>,
    stats: Stats,
    filtered: Vec<usize>,
    rec_search: String,
    rec_search_applied: String,
    show_list: bool,

    test_to: String,
    translate: Action<Translations>,
    test: Action<SendOut>,
    send: Action<SendOut>,
    pick_image: Action<Option<Attachment>>,
    browser: Action<()>,
    msg: Option<(Tone, String)>,
    tr_err: Option<String>,

    campaigns: Remote<Vec<Campaign>>,
    camp_action: Action<()>,
    reuse: Action<Reuse>,
    failures_load: Action<(String, Vec<Failure>)>,
    failures: Option<(String, Vec<Failure>)>,
    unsub: Action<(String, bool)>,
    pending_email: String,
    confirm: ui::Confirm,
}

impl Default for NewsletterPage {
    fn default() -> Self {
        let saved: Saved = std::fs::read_to_string(saved_path()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        Self {
            draft: saved.draft,
            image: None,
            translations: saved.translations,
            translated_from: saved.from,
            pending_key: String::new(),
            preview_lang: Lang::Pl,
            edit_translation: false,
            preview_cache: None,
            dirty: false,
            registered: true,
            verified_only: false,
            buyers: true,
            country: Country::All,
            consent_only: true,
            recipients: Remote::default(),
            stats: Stats::default(),
            filtered: Vec::new(),
            rec_search: String::new(),
            rec_search_applied: String::new(),
            show_list: false,
            test_to: "kontakt@kalkmate.pl".into(),
            translate: Action::default(),
            test: Action::default(),
            send: Action::default(),
            pick_image: Action::default(),
            browser: Action::default(),
            msg: None,
            tr_err: None,
            campaigns: Remote::default(),
            camp_action: Action::default(),
            reuse: Action::default(),
            failures_load: Action::default(),
            failures: None,
            unsub: Action::default(),
            pending_email: String::new(),
            confirm: ui::Confirm::default(),
        }
    }
}

fn edit_line(ui: &mut egui::Ui, value: &mut String, hint: &str, dirty: &mut bool) {
    if ui.add(egui::TextEdit::singleline(value).hint_text(hint).desired_width(f32::INFINITY)).changed() {
        *dirty = true;
    }
}

fn body_id() -> egui::Id {
    egui::Id::unique("newsletter_body_editor")
}

impl NewsletterPage {
    fn tr_fresh(&self) -> bool {
        self.translated_from.as_deref() == Some(self.draft.source_key().as_str())
            && self.translations.en.as_ref().is_some_and(|t| !t.body.trim().is_empty())
            && self.translations.de.as_ref().is_some_and(|t| !t.body.trim().is_empty())
    }

    fn can_send(&self) -> bool {
        !self.draft.subject.trim().is_empty() && !self.draft.body.trim().is_empty()
    }

    fn busy(&self) -> bool {
        self.translate.is_running() || self.test.is_running() || self.send.is_running()
    }

    fn persist(&mut self) {
        self.dirty = false;
        let saved = Saved { draft: self.draft.clone(), translations: self.translations.clone(), from: self.translated_from.clone() };
        std::thread::spawn(move || {
            let _ = std::fs::create_dir_all(desktop::config_dir());
            let _ = std::fs::write(saved_path(), serde_json::to_string(&saved).unwrap_or_default());
        });
    }

    fn recompute(&mut self) {
        let Some(list) = self.recipients.data() else { return };
        let mut s = Stats::default();
        for r in list {
            if r.unsubscribed {
                s.unsub += 1;
            } else {
                s.active += 1;
                match r.lang.as_str() {
                    "en" => s.en += 1,
                    "de" => s.de += 1,
                    _ => s.pl += 1,
                }
            }
        }
        let q = self.rec_search.trim().to_lowercase();
        self.filtered = list
            .iter()
            .enumerate()
            .filter(|(_, r)| q.is_empty() || r.email.to_lowercase().contains(&q) || r.name.as_deref().unwrap_or_default().to_lowercase().contains(&q))
            .map(|(i, _)| i)
            .collect();
        self.rec_search_applied = self.rec_search.clone();
        self.stats = s;
    }

    fn drive(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        // odbiorcy (przy zmianie filtrów: invalidate)
        if self.recipients.needs_load() {
            let api = cx.api.clone();
            let q = format!(
                "registered={}&verifiedOnly={}&buyers={}&country={}&consentOnly={}",
                self.registered as u8,
                self.verified_only as u8,
                self.buyers as u8,
                enc(self.country.code()),
                self.consent_only as u8
            );
            self.recipients.request(ctx, move || {
                let r: RecipientsResp = api.get(&format!("/api/admin/newsletter/recipients?{q}"))?;
                Ok(r.recipients)
            });
        }
        if self.recipients.just_loaded() {
            self.recompute();
        }

        // kampanie: pierwsze ładowanie + co 3 s tylko, gdy któraś trwa (jak w WWW)
        let running = self.campaigns.data().is_some_and(|c| c.iter().any(|x| x.running));
        let stale = running && !self.campaigns.is_loading() && self.campaigns.older_than(3.0);
        if self.campaigns.needs_load() || stale {
            let api = cx.api.clone();
            self.campaigns.request(ctx, move || {
                let r: CampaignsResp = api.get("/api/admin/newsletter/campaigns")?;
                Ok(r.campaigns)
            });
        }
        if running {
            ctx.request_repaint_after(Duration::from_secs(3));
        }

        // wyniki akcji
        if let Some(res) = self.translate.poll() {
            match res {
                Ok(t) => {
                    self.translations = t;
                    self.translated_from = Some(std::mem::take(&mut self.pending_key));
                    self.tr_err = None;
                    self.dirty = true;
                }
                Err(e) => self.tr_err = Some(e.to_string()),
            }
        }
        if let Some(res) = self.test.poll() {
            match res {
                Ok(out) => {
                    self.apply_translated(out.translated);
                    self.msg = Some((Tone::Success, format!("Wysłano 3 testy (PL, EN, DE) na {}.", self.test_to)));
                }
                Err(e) => self.msg = Some((Tone::Danger, e.to_string())),
            }
        }
        if let Some(res) = self.send.poll() {
            match res {
                Ok(out) => {
                    self.apply_translated(out.translated);
                    self.msg = Some((Tone::Success, format!("Wysyłka ruszyła: {} odbiorców. Postęp w historii poniżej.", out.total)));
                    self.campaigns.invalidate();
                }
                Err(e) => self.msg = Some((Tone::Danger, e.to_string())),
            }
        }
        if let Some(res) = self.pick_image.poll() {
            match res {
                Ok(Some(img)) => self.image = Some(img),
                Ok(None) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(Err(e)) = self.browser.poll() {
            cx.toasts.error(e.to_string());
        }
        if let Some(res) = self.camp_action.poll() {
            match res {
                Ok(()) => self.campaigns.invalidate(),
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.reuse.poll() {
            match res {
                Ok(r) => {
                    self.draft = r.draft;
                    self.translations = r.translations;
                    self.translated_from = r.from;
                    self.image = r.image;
                    self.dirty = true;
                    cx.toasts.success("Wczytano treść kampanii do edytora");
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.failures_load.poll() {
            match res {
                Ok(f) => self.failures = Some(f),
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.unsub.poll() {
            match res {
                Ok((email, unsubscribed)) => {
                    if let Some(list) = self.recipients.data_mut() {
                        for r in list.iter_mut().filter(|r| r.email == email) {
                            r.unsubscribed = unsubscribed;
                        }
                    }
                    self.recompute();
                    cx.toasts.success(if unsubscribed { "Wypisano z newslettera" } else { "Przywrócono do newslettera" });
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }

        // potwierdzenia
        if let Some(yes) = self.confirm.show(ctx) {
            let tag = self.confirm.tag.clone();
            if yes {
                match tag.as_str() {
                    "send" => self.start_send(ctx, cx),
                    "clear" => {
                        self.draft = Draft::default();
                        self.image = None;
                        self.dirty = true;
                    }
                    "unsub" | "resub" => {
                        let (api, email, flag) = (cx.api.clone(), self.pending_email.clone(), tag == "unsub");
                        self.unsub.start(ctx, move || {
                            let _: Value = check_ok(api.post("/api/admin/newsletter/unsubscribe", &json!({ "email": email, "unsubscribed": flag }))?)?;
                            Ok((email, flag))
                        });
                    }
                    _ => {}
                }
            }
        }
    }

    fn apply_translated(&mut self, t: Option<Translations>) {
        if let Some(t) = t {
            self.translations = t;
            self.translated_from = Some(std::mem::take(&mut self.pending_key));
            self.dirty = true;
        }
    }

    fn start_translate(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let (api, draft) = (cx.api.clone(), self.draft.clone());
        self.pending_key = draft.source_key();
        self.tr_err = None;
        self.translate.start(ctx, move || translate_call(&api, &draft));
    }

    fn start_test(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let (api, draft, image, to) = (cx.api.clone(), self.draft.clone(), self.image.clone(), self.test_to.trim().to_string());
        let fresh = self.tr_fresh().then(|| self.translations.clone());
        self.pending_key = draft.source_key();
        self.msg = None;
        self.test.start(ctx, move || {
            let (tr, new) = match fresh {
                Some(t) => (t, None),
                None => {
                    let t = translate_call(&api, &draft)?;
                    (t.clone(), Some(t))
                }
            };
            let _: Value = check_ok(api.post("/api/admin/newsletter/test", &json!({ "content": content_json(&draft, &tr, &image), "to": to }))?)?;
            Ok(SendOut { translated: new, total: 0 })
        });
    }

    fn start_send(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let (api, draft, image) = (cx.api.clone(), self.draft.clone(), self.image.clone());
        let fresh = self.tr_fresh().then(|| self.translations.clone());
        let filter = json!({
            "registered": self.registered, "verifiedOnly": self.verified_only, "buyers": self.buyers,
            "country": self.country.code(), "consentOnly": self.consent_only,
        });
        self.pending_key = draft.source_key();
        self.msg = None;
        self.send.start(ctx, move || {
            let (tr, new) = match fresh {
                Some(t) => (t, None),
                None => {
                    let t = translate_call(&api, &draft)?;
                    (t.clone(), Some(t))
                }
            };
            let v: Value = check_ok(api.post("/api/admin/newsletter/campaigns", &json!({ "content": content_json(&draft, &tr, &image), "filter": filter }))?)?;
            Ok(SendOut { translated: new, total: num(&v["total"]) })
        });
    }

    /// Tekst do podglądu wybranego języka (PL = szkic, EN/DE = tłumaczenie, jeśli jest).
    fn preview_texts(&self) -> Option<Texts> {
        match self.preview_lang {
            Lang::Pl => Some(self.draft.texts()),
            Lang::En => self.translations.en.clone(),
            Lang::De => self.translations.de.clone(),
        }
    }

    fn preview_html(&self, t: &Texts) -> String {
        let (title, body) = (nl_html::personalize(&t.title), nl_html::personalize(&t.body));
        let image = self.image.as_ref().map(|i| (i.content_type.as_str(), i.data.as_str()));
        nl_html::newsletter_html(&Mail {
            preheader: &t.preheader,
            eyebrow: &t.eyebrow,
            title: &title,
            body: &body,
            cta_text: &t.cta_text,
            cta_url: &self.draft.cta_url,
            lang: self.preview_lang.code(),
            image,
        })
    }

    // --- pasek formatowania ------------------------------------------------------------------

    fn selection(&self, ctx: &egui::Context) -> (usize, usize) {
        let len = self.draft.body.chars().count();
        egui::text_edit::TextEditState::load(ctx, body_id())
            .and_then(|s| s.cursor.char_range())
            .map(|r| {
                let [a, b] = r.sorted_cursors();
                (a.index.0.min(len), b.index.0.min(len))
            })
            .unwrap_or((len, len))
    }

    fn set_selection(&self, ctx: &egui::Context, from: usize, to: usize) {
        let mut state = egui::text_edit::TextEditState::load(ctx, body_id()).unwrap_or_default();
        state.cursor.set_char_range(Some(egui::text::CCursorRange::two(egui::text::CCursor::new(from), egui::text::CCursor::new(to))));
        state.store(ctx, body_id());
        ctx.memory_mut(|m| m.request_focus(body_id()));
    }

    fn wrap(&mut self, ctx: &egui::Context, before: &str, after: &str, placeholder: &str) {
        let (a, b) = self.selection(ctx);
        let byte = |s: &str, i: usize| s.char_indices().nth(i).map(|(p, _)| p).unwrap_or(s.len());
        let (ba, bb) = (byte(&self.draft.body, a), byte(&self.draft.body, b));
        let sel = if ba == bb { placeholder.to_string() } else { self.draft.body[ba..bb].to_string() };
        let next = format!("{}{before}{sel}{after}{}", &self.draft.body[..ba], &self.draft.body[bb..]);
        let start = a + before.chars().count();
        self.draft.body = next;
        self.dirty = true;
        self.set_selection(ctx, start, start + sel.chars().count());
    }

    fn line_prefix(&mut self, ctx: &egui::Context, prefix: &str) {
        let (a, b) = self.selection(ctx);
        let chars: Vec<char> = self.draft.body.chars().collect();
        let line_start = chars[..a].iter().rposition(|c| *c == '\n').map(|p| p + 1).unwrap_or(0);
        let chunk: String = chars[line_start..b.max(line_start)].iter().collect();
        let replaced = if chunk.is_empty() { " ".to_string() } else { chunk }
            .split('\n')
            .map(|l| format!("{prefix}{}", l.strip_prefix("## ").or_else(|| l.strip_prefix("- ")).unwrap_or(l)))
            .collect::<Vec<_>>()
            .join("\n");
        let head: String = chars[..line_start].iter().collect();
        let tail: String = chars[b.max(line_start)..].iter().collect();
        self.draft.body = format!("{head}{replaced}{tail}");
        self.dirty = true;
        self.set_selection(ctx, line_start, line_start + replaced.chars().count());
    }

    // --- karty ----------------------------------------------------------------------------------

    fn content_card(&mut self, ui: &mut egui::Ui) {
        let mut dirty = false;
        ui::section(ui, "Treść (PL)", |_| {}, |ui| {
            ui.spacing_mut().item_spacing.y = 10.0;
            ui::field(ui, "Temat maila *", |ui| edit_line(ui, &mut self.draft.subject, "np. Nowa aktualizacja KalkMate 1.8", &mut dirty));
            ui::field(ui, "Zajawka w skrzynce (szary tekst obok tematu)", |ui| edit_line(ui, &mut self.draft.preheader, "np. Szybsze AI i tryb ciemny notatek", &mut dirty));
            ui.columns(2, |c| {
                ui::field(&mut c[0], "Nadtytuł (mały)", |ui| edit_line(ui, &mut self.draft.eyebrow, "Nowość", &mut dirty));
                ui::field(&mut c[1], "Tytuł (duży nagłówek)", |ui| edit_line(ui, &mut self.draft.title, "KalkMate jest jeszcze szybszy", &mut dirty));
            });

            ui::field(ui, "Zdjęcie (nad tytułem)", |ui| {
                ui.horizontal(|ui| {
                    let picking = self.pick_image.is_running();
                    if let Some(img) = &self.image {
                        ui::muted(ui, format!("{} ({})", img.filename, fmt::bytes(img.size as u64)));
                    }
                    let label = if picking { "Przetwarzam…" } else if self.image.is_some() { "Zmień" } else { "Dodaj zdjęcie" };
                    if ui.add_enabled_ui(!picking, |ui| ui::button(ui, icons::IMAGE, label)).inner.clicked() {
                        self.pick_image.start(ui.ctx(), || pick_newsletter_image().map_err(ApiError::Decode));
                    }
                    if self.image.is_some() && ui::button_ghost(ui, icons::TRASH, "Usuń").clicked() {
                        self.image = None;
                    }
                });
            });

            ui::field(ui, "Treść *", |ui| {
                let ctx = ui.ctx().clone();
                ui.horizontal_wrapped(|ui| {
                    if ui::button(ui, "", "B").on_hover_text("Pogrubienie").clicked() {
                        self.wrap(&ctx, "**", "**", "pogrubienie");
                    }
                    if ui::button(ui, "", "I").on_hover_text("Kursywa").clicked() {
                        self.wrap(&ctx, "*", "*", "kursywa");
                    }
                    if ui::button(ui, icons::LINK, "Link").clicked() {
                        self.wrap(&ctx, "[", "](https://kalkmate.pl)", "tekst linku");
                    }
                    if ui::button(ui, "", "Śródtytuł").clicked() {
                        self.line_prefix(&ctx, "## ");
                    }
                    if ui::button(ui, icons::LIST_BULLETS, "Lista").clicked() {
                        self.line_prefix(&ctx, "- ");
                    }
                    if ui::button(ui, "", "{{imie}}").on_hover_text("Imię odbiorcy (gdy brak — znika)").clicked() {
                        self.wrap(&ctx, "{{imie}}", "", "");
                    }
                });
                let r = ui.add(
                    egui::TextEdit::multiline(&mut self.draft.body)
                        .id(body_id())
                        .font(egui::TextStyle::Monospace)
                        .desired_rows(14)
                        .desired_width(f32::INFINITY),
                );
                if r.changed() {
                    dirty = true;
                }
                ui::faint(ui, "Pusta linia = nowy akapit · „## ” śródtytuł · „- ” lista · **pogrubienie** · {{imie}} = imię odbiorcy (gdy brak — znika)");
            });

            ui.columns(2, |c| {
                ui::field(&mut c[0], "Przycisk — tekst", |ui| edit_line(ui, &mut self.draft.cta_text, "Zobacz nowości", &mut dirty));
                ui::field(&mut c[1], "Przycisk — link", |ui| edit_line(ui, &mut self.draft.cta_url, "https://kalkmate.pl/panel", &mut dirty));
            });
            ui.horizontal_wrapped(|ui| {
                ui::faint(ui, "Piszesz po polsku. Odbiorcy dostają mail w swoim języku: PL — Polska, DE — Niemcy, Austria, Szwajcaria, Liechtenstein, Luksemburg, EN — reszta świata.");
            });
            if ui::button_ghost(ui, icons::ERASER, "Wyczyść szkic").clicked() {
                self.confirm.open("Wyczyścić cały szkic?", "Treść, zdjęcie i przycisk zostaną usunięte. Tłumaczenia wygasną.", "Wyczyść", true, "clear");
            }
        });
        if dirty {
            self.dirty = true;
        }
    }

    fn preview_card(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        ui::section(ui, "Podgląd", |_| {}, |ui| {
            ui.spacing_mut().item_spacing.y = 10.0;
            let busy = self.busy();
            let fresh = self.tr_fresh();
            ui.horizontal_wrapped(|ui| {
                let mut lang = self.preview_lang;
                if ui::tabs(ui, &mut lang, &[(Lang::Pl, "PL"), (Lang::En, "EN"), (Lang::De, "DE")]) {
                    self.preview_lang = lang;
                    self.edit_translation = false;
                }
                let label = if self.translate.is_running() {
                    "Tłumaczę…"
                } else if fresh {
                    "Przetłumacz ponownie"
                } else {
                    "Przetłumacz na EN i DE"
                };
                if ui.add_enabled_ui(!busy && self.can_send(), |ui| ui::button(ui, icons::TRANSLATE, label)).inner.clicked() {
                    self.start_translate(ui.ctx(), cx);
                }
            });
            if let Some(err) = &self.tr_err {
                ui::callout(ui, Tone::Danger, err);
            }
            let texts = self.preview_texts();
            if self.preview_lang != Lang::Pl && !fresh && !self.translate.is_running() {
                ui::callout(
                    ui,
                    Tone::Warning,
                    if texts.is_some() {
                        "Polski tekst zmienił się po tłumaczeniu — kliknij „Przetłumacz ponownie” (przed wysyłką zrobi się to samo)."
                    } else {
                        "Brak tłumaczenia — kliknij „Przetłumacz na EN i DE”."
                    },
                );
            }
            let Some(t) = texts else { return };

            ui.horizontal_wrapped(|ui| {
                ui::faint(ui, "Temat:");
                ui.label(RichText::new(if t.subject.is_empty() { "—" } else { &t.subject }).color(p.text));
                if !t.preheader.is_empty() {
                    ui::faint(ui, format!("— {}", t.preheader));
                }
            });

            // bloki podglądu z pamięci podręcznej (regexy tylko przy zmianie treści)
            let body = nl_html::personalize(&t.body);
            let stale = !matches!(&self.preview_cache, Some((l, b, _)) if *l == self.preview_lang && *b == body);
            if stale {
                self.preview_cache = Some((self.preview_lang, body.clone(), nl_html::blocks(&body)));
            }
            if let Some((_, _, blocks)) = &self.preview_cache {
                egui::Frame::new().fill(p.surface_alt).corner_radius(CornerRadius::same(8)).inner_margin(Margin::same(16)).show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.spacing_mut().item_spacing.y = 8.0;
                    if !t.eyebrow.is_empty() {
                        ui.label(theme::label(&t.eyebrow).color(p.accent));
                    }
                    if let Some(img) = &self.image {
                        ui::faint(ui, format!("{}  Zdjęcie: {}", icons::IMAGE, img.filename));
                    }
                    if !t.title.is_empty() {
                        ui.label(theme::h1(nl_html::personalize(&t.title)).color(p.text));
                    }
                    for b in blocks {
                        match b {
                            Block::Heading(h) => {
                                ui.label(theme::h2(h).color(p.text));
                            }
                            Block::List(items) => {
                                for it in items {
                                    ui.label(RichText::new(format!("•  {it}")).color(p.text_muted));
                                }
                            }
                            Block::Para(para) => {
                                ui.label(RichText::new(para).color(p.text_muted));
                            }
                        }
                    }
                    if !t.cta_text.is_empty() && self.draft.cta_url.starts_with("http") {
                        ui.add_enabled_ui(false, |ui| ui::button_primary(ui, icons::ARROW_RIGHT, &t.cta_text));
                    }
                });
            }
            ui.horizontal_wrapped(|ui| {
                if ui.add_enabled_ui(!self.browser.is_running(), |ui| ui::button(ui, icons::ARROW_SQUARE_OUT, "Otwórz podgląd w przeglądarce")).inner.clicked() {
                    let html = self.preview_html(&t);
                    open_html(&mut self.browser, ui.ctx(), "newsletter", html);
                }
                if self.preview_lang != Lang::Pl {
                    let label = if self.edit_translation { "Ukryj poprawki" } else { "Popraw tłumaczenie" };
                    if ui::button(ui, icons::PENCIL_SIMPLE, label).clicked() {
                        self.edit_translation = !self.edit_translation;
                    }
                }
            });

            if self.preview_lang != Lang::Pl && self.edit_translation {
                let lang = self.preview_lang;
                let tr = if lang == Lang::En { self.translations.en.as_mut() } else { self.translations.de.as_mut() };
                if let Some(tr) = tr {
                    let mut changed = false;
                    ui::field(ui, "Temat", |ui| edit_line(ui, &mut tr.subject, "Temat", &mut changed));
                    ui::field(ui, "Zajawka", |ui| edit_line(ui, &mut tr.preheader, "Zajawka", &mut changed));
                    ui.columns(2, |c| {
                        ui::field(&mut c[0], "Nadtytuł", |ui| edit_line(ui, &mut tr.eyebrow, "Nadtytuł", &mut changed));
                        ui::field(&mut c[1], "Tytuł", |ui| edit_line(ui, &mut tr.title, "Tytuł", &mut changed));
                    });
                    ui::field(ui, "Treść", |ui| {
                        let r = ui.add(
                            egui::TextEdit::multiline(&mut tr.body)
                                .id_salt(("tr_body", lang.code()))
                                .font(egui::TextStyle::Monospace)
                                .desired_rows(8)
                                .desired_width(f32::INFINITY),
                        );
                        changed |= r.changed();
                    });
                    ui::field(ui, "Tekst przycisku", |ui| edit_line(ui, &mut tr.cta_text, "Tekst przycisku", &mut changed));
                    ui::faint(ui, "Poprawki zostają, dopóki nie zmienisz polskiego tekstu.");
                    if changed {
                        self.dirty = true;
                    }
                }
            }
        });
    }

    fn recipients_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        ui::section(ui, "Odbiorcy", |_| {}, |ui| {
            ui.spacing_mut().item_spacing.y = 10.0;
            let mut changed = false;
            ui.horizontal_wrapped(|ui| {
                changed |= ui.checkbox(&mut self.registered, "Zarejestrowani").changed();
                let reg = self.registered;
                ui.add_enabled_ui(reg, |ui| changed |= ui.checkbox(&mut self.verified_only, "tylko z potwierdzonym e-mailem").changed());
                changed |= ui.checkbox(&mut self.buyers, "Kupujący (urządzenie / tokeny)").changed();
            });
            egui::Frame::new().fill(p.surface_alt).corner_radius(CornerRadius::same(8)).inner_margin(Margin::same(10)).show(ui, |ui| {
                ui.set_width(ui.available_width());
                changed |= ui.checkbox(&mut self.consent_only, "Tylko ze zgodą marketingową").changed();
                ui::faint(
                    ui,
                    if self.consent_only {
                        "Bezpieczne dla promocji, rabatów i kuponów."
                    } else {
                        "Uwaga: wysyłasz też do osób bez zgody — wolno tylko z informacjami o produkcie, który mają (aktualizacje, zmiany w usłudze), bez reklamy."
                    },
                );
            });
            ui.horizontal_wrapped(|ui| {
                ui::muted(ui, "Kraj zamówienia:");
                changed |= ui::tabs(ui, &mut self.country, &[(Country::All, "Wszyscy"), (Country::Pl, "Polska"), (Country::Foreign, "Zagranica")]);
            });
            if self.country != Country::All {
                ui::faint(ui, "Filtr kraju bierze tylko osoby z zamówieniem (konta bez zamówienia nie mają kraju).");
            }
            if changed {
                self.recipients.invalidate();
            }

            // licznik
            let loading = self.recipients.is_loading();
            let err = self.recipients.error().map(str::to_string);
            egui::Frame::new().fill(p.surface_alt).corner_radius(CornerRadius::same(8)).inner_margin(Margin::same(12)).show(ui, |ui| {
                ui.set_width(ui.available_width());
                if let Some(e) = err {
                    ui::callout(ui, Tone::Danger, &e);
                } else if self.recipients.data().is_none() {
                    ui::spinner_row(ui, "Liczę…");
                } else {
                    ui.horizontal(|ui| {
                        ui.label(RichText::new(fmt::int(self.stats.active as i64)).text_style(theme::ts_stat()).color(p.accent));
                        ui::muted(ui, "odbiorców");
                        if self.stats.unsub > 0 {
                            ui::faint(ui, format!("· {} wypisanych (pominięci)", fmt::int(self.stats.unsub as i64)));
                        }
                        if loading {
                            ui.add(egui::Spinner::new().size(12.0));
                        }
                    });
                    if self.stats.active > 0 {
                        ui::faint(ui, format!("Języki: PL {} · EN {} · DE {}", self.stats.pl, self.stats.en, self.stats.de));
                    }
                }
            });

            if ui::button_ghost(ui, if self.show_list { icons::CARET_UP } else { icons::CARET_DOWN }, if self.show_list { "Ukryj listę" } else { "Pokaż listę" }).clicked() {
                self.show_list = !self.show_list;
            }
            if !self.show_list {
                return;
            }
            if ui::search(ui, &mut self.rec_search, "Szukaj adresu / imienia", ui.available_width() - 24.0) || self.rec_search != self.rec_search_applied {
                self.recompute();
            }
            let Some(list) = self.recipients.data() else { return };
            if self.filtered.is_empty() {
                ui::faint(ui, "Brak.");
                return;
            }
            let filtered = &self.filtered;
            let mut toggle: Option<(String, bool)> = None;
            ui::table(ui, "nl_recipients")
                .max_scroll_height(380.0)
                .column(Column::remainder().at_least(180.0))
                .column(Column::exact(210.0))
                .column(Column::exact(40.0))
                .column(Column::exact(100.0))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "Adres"));
                    h.col(|ui| ui::th(ui, "Znaczniki"));
                    h.col(|ui| ui::th(ui, "Jęz."));
                    h.col(|_| {});
                })
                .body(|body| {
                    body.rows(36.0, filtered.len(), |mut row| {
                        let r = &list[filtered[row.index()]];
                        row.col(|ui| {
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 0.0;
                                ui.label(RichText::new(&r.email).color(if r.unsubscribed { p.text_faint } else { p.text }));
                                if let Some(n) = r.name.as_deref().filter(|n| !n.is_empty()) {
                                    ui::faint(ui, n);
                                }
                            });
                        });
                        row.col(|ui| {
                            if r.registered {
                                ui::badge(ui, "konto", Tone::Info);
                            }
                            if r.buyer {
                                ui::badge(ui, "kupił", Tone::Success);
                            }
                            if r.consent {
                                ui::badge(ui, "zgoda", Tone::Accent);
                            }
                            if let Some(c) = r.country.as_deref().filter(|c| !c.is_empty()) {
                                ui::faint(ui, c);
                            }
                        });
                        row.col(|ui| {
                            ui::badge(ui, &r.lang.to_uppercase(), Tone::Neutral);
                        });
                        row.col(|ui| {
                            let (icon, label, tip) = if r.unsubscribed {
                                (icons::ARROW_COUNTER_CLOCKWISE, "Przywróć", "Przywróć do newslettera")
                            } else {
                                (icons::USER_MINUS, "Wypisz", "Wypisz z newslettera")
                            };
                            if ui::button_ghost(ui, icon, label).on_hover_text(tip).clicked() {
                                toggle = Some((r.email.clone(), r.unsubscribed));
                            }
                        });
                    });
                });
            if let Some((email, was_unsub)) = toggle {
                if was_unsub {
                    self.confirm.open("Przywrócić do newslettera?", &format!("Przywrócić {email}? Rób to tylko, jeśli ta osoba sama o to poprosiła."), "Przywróć", false, "resub");
                } else {
                    self.confirm.open("Wypisać z newslettera?", &format!("Wypisać {email} z newslettera?"), "Wypisz", true, "unsub");
                }
                self.pending_email = email;
            }
        });
    }

    fn send_card(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        ui::section(ui, "Wysyłka", |_| {}, |ui| {
            ui.spacing_mut().item_spacing.y = 12.0;
            let busy = self.busy();
            ui::field(ui, "1. Wyślij test do siebie", |ui| {
                ui.horizontal(|ui| {
                    ui.add(egui::TextEdit::singleline(&mut self.test_to).desired_width(ui.available_width() - 220.0));
                    let label = if self.test.is_running() { "Wysyłam…" } else { "Wyślij test (PL, EN, DE)" };
                    let ok = !busy && self.can_send() && self.test_to.contains('@');
                    if ui.add_enabled_ui(ok, |ui| ui::button(ui, icons::PAPER_PLANE_TILT, label)).inner.clicked() {
                        self.start_test(ui.ctx(), cx);
                    }
                });
            });
            ui::field(ui, "2. Wyślij do wszystkich", |ui| {
                let active = self.stats.active;
                let ok = !busy && self.can_send() && active > 0 && !self.recipients.is_loading();
                let label = if self.send.is_running() { "Uruchamiam…".to_string() } else { format!("Wyślij do {} odbiorców", fmt::int(active as i64)) };
                if ui.add_enabled_ui(ok, |ui| ui::button_primary(ui, icons::ROCKET_LAUNCH, &label)).inner.clicked() {
                    let text = format!(
                        "Wysłać „{}” do {} odbiorców (PL {} · EN {} · DE {})?\n\nTego nie da się cofnąć. Najpierw wyślij test do siebie i sprawdź tłumaczenia w podglądzie.",
                        self.draft.subject.trim(),
                        fmt::int(active as i64),
                        self.stats.pl,
                        self.stats.en,
                        self.stats.de
                    );
                    self.confirm.open("Wysłać kampanię?", &text, "Wyślij kampanię", true, "send");
                }
                ui::faint(
                    ui,
                    "Maile idą po kolei w tle (kilka sekund przerwy, żeby serwer pocztowy nie zablokował konta) — możesz zamknąć tę stronę. Każdy mail ma link „Wypisz się”; wypisani są pomijani automatycznie.",
                );
            });
            if let Some((tone, msg)) = &self.msg {
                ui::callout(ui, *tone, msg);
            }
            if !self.consent_only {
                ui::callout(
                    ui,
                    Tone::Warning,
                    "Wysyłasz też do osób bez zgody marketingowej. Promocji, rabatów i kuponów wolno wysyłać tylko osobom ze zgodą (art. 398 Prawa komunikacji elektronicznej, RODO) — do pozostałych wyłącznie informacje o produkcie, który już mają (aktualizacje, zmiany w usłudze).",
                );
            }
        });
    }

    fn history_card(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        ui::section(ui, "Historia wysyłek", |_| {}, |ui| {
            ui.horizontal(|ui| {
                if ui::button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.campaigns.invalidate();
                }
                if self.campaigns.is_loading() {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });
            if let Some(err) = self.campaigns.error().map(str::to_string) {
                ui::callout(ui, Tone::Danger, &err);
            }
            let Some(list) = self.campaigns.data() else {
                return;
            };
            if list.is_empty() {
                ui::empty(ui, icons::ENVELOPE_SIMPLE, "Jeszcze nic nie wysłano", "");
                return;
            }
            let mut act: Option<(String, &'static str)> = None;
            ui::table(ui, "nl_campaigns")
                .max_scroll_height(420.0)
                .column(Column::remainder().at_least(200.0))
                .column(Column::exact(140.0))
                .column(Column::exact(190.0))
                .column(Column::exact(210.0))
                .column(Column::exact(390.0))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "Temat"));
                    h.col(|ui| ui::th(ui, "Utworzono"));
                    h.col(|ui| ui::th(ui, "Status"));
                    h.col(|ui| ui::th(ui, "Postęp"));
                    h.col(|_| {});
                })
                .body(|body| {
                    body.rows(52.0, list.len(), |mut row| {
                        let c = &list[row.index()];
                        let (total, sent, failed) = (num(&c.total), num(&c.sent), num(&c.failed));
                        let stalled = c.status == "sending" && !c.running;
                        row.col(|ui| {
                            ui.label(theme::strong(&c.subject).color(p.text));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(fmt::datetime(&c.created_at)).color(p.text_muted));
                        });
                        row.col(|ui| {
                            let (label, tone) = match c.status.as_str() {
                                "done" => ("wysłano", Tone::Success),
                                "stopped" => ("zatrzymano", Tone::Warning),
                                _ if stalled => ("przerwana (restart serwera)", Tone::Warning),
                                _ => ("wysyłam…", Tone::Info),
                            };
                            ui::badge(ui, label, tone);
                        });
                        row.col(|ui| {
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 3.0;
                                let frac = if total > 0 { ((sent + failed) as f32 / total as f32).clamp(0.0, 1.0) } else { 0.0 };
                                ui.add(egui::ProgressBar::new(frac).desired_height(8.0).fill(p.accent));
                                let fail = if failed > 0 { format!(" · {failed} nieudanych") } else { String::new() };
                                ui::faint(ui, format!("{sent} / {total} wysłanych{fail}"));
                            });
                        });
                        row.col(|ui| {
                            if c.running && ui::button_ghost(ui, icons::PAUSE, "Zatrzymaj").clicked() {
                                act = Some((c.id.clone(), "stop"));
                            }
                            if !c.running && c.status != "done" && ui::button_ghost(ui, icons::PLAY, "Wznów").clicked() {
                                act = Some((c.id.clone(), "resume"));
                            }
                            if failed > 0 && ui::button_ghost(ui, icons::WARNING, &format!("Błędy ({failed})")).clicked() {
                                act = Some((c.id.clone(), "failures"));
                            }
                            if ui::button_ghost(ui, icons::COPY, "Użyj ponownie").on_hover_text("Wczytaj treść tej kampanii do edytora").clicked() {
                                act = Some((c.id.clone(), "reuse"));
                            }
                        });
                    });
                });
            if let Some((id, kind)) = act {
                self.campaign_act(ui.ctx(), cx, id, kind);
            }

            if let Some((id, list)) = &self.failures {
                ui.add_space(6.0);
                ui::faint(ui, format!("Nieudane adresy kampanii {id}:"));
                egui::ScrollArea::vertical().id_salt("nl_failures").max_height(160.0).auto_shrink([false, true]).show(ui, |ui| {
                    if list.is_empty() {
                        ui::faint(ui, "Brak szczegółów błędów.");
                    }
                    for f in list {
                        ui.label(theme::mono(format!("{} — {}", f.email, f.error)).color(p.danger));
                    }
                });
            }
        });
    }

    fn campaign_act(&mut self, ctx: &egui::Context, cx: &Ctx, id: String, kind: &'static str) {
        let api = cx.api.clone();
        match kind {
            "stop" | "resume" => {
                self.camp_action.start(ctx, move || {
                    let _: Value = check_ok(api.post(&format!("/api/admin/newsletter/campaigns/{}", enc(&id)), &json!({ "action": kind }))?)?;
                    Ok(())
                });
            }
            "failures" => {
                if self.failures.as_ref().is_some_and(|(fid, _)| *fid == id) {
                    self.failures = None;
                    return;
                }
                self.failures_load.start(ctx, move || {
                    let v: Value = check_ok(api.get(&format!("/api/admin/newsletter/campaigns/{}", enc(&id)))?)?;
                    let list = v["failures"]
                        .as_array()
                        .map(|a| {
                            a.iter()
                                .map(|f| Failure {
                                    email: f["email"].as_str().unwrap_or_default().to_string(),
                                    error: f["error"].as_str().unwrap_or("nieznany błąd").to_string(),
                                })
                                .collect()
                        })
                        .unwrap_or_default();
                    Ok((id, list))
                });
            }
            _ => {
                self.reuse.start(ctx, move || {
                    let v: Value = check_ok(api.get(&format!("/api/admin/newsletter/campaigns/{}", enc(&id)))?)?;
                    let c = &v["content"];
                    let s = |k: &str| c[k].as_str().unwrap_or_default().to_string();
                    let draft = Draft {
                        subject: s("subject"),
                        preheader: s("preheader"),
                        eyebrow: s("eyebrow"),
                        title: s("title"),
                        body: s("body"),
                        cta_text: s("ctaText"),
                        cta_url: s("ctaUrl"),
                    };
                    let translations: Translations = serde_json::from_value(c["translations"].clone()).unwrap_or_default();
                    let from = (translations.en.is_some() && translations.de.is_some()).then(|| draft.source_key());
                    let image = c["image"].as_object().map(|i| {
                        let data = i.get("data").and_then(Value::as_str).unwrap_or_default().to_string();
                        Attachment {
                            filename: i.get("filename").and_then(Value::as_str).unwrap_or("image.jpg").to_string(),
                            content_type: i.get("contentType").and_then(Value::as_str).unwrap_or("image/jpeg").to_string(),
                            size: data.len() * 3 / 4,
                            data,
                        }
                    });
                    Ok(Reuse { draft, translations, from, image })
                });
            }
        }
    }
}

impl Page for NewsletterPage {
    fn on_enter(&mut self, _route: &Route) {
        self.recipients.invalidate();
        self.campaigns.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let ctx = ui.ctx().clone();
        self.drive(&ctx, cx);
        ui::page(ui, |ui| {
            ui::page_header(ui, "Newsletter", "Wiadomość do zarejestrowanych użytkowników i kupujących · wysyłka z noreply@kalkmate.pl", |_| {});
            if ui.available_width() >= 1100.0 {
                ui.columns(2, |c| {
                    self.content_card(&mut c[0]);
                    self.preview_card(&mut c[1], cx);
                });
                ui.columns(2, |c| {
                    self.recipients_card(&mut c[0]);
                    self.send_card(&mut c[1], cx);
                });
            } else {
                self.content_card(ui);
                self.preview_card(ui, cx);
                self.recipients_card(ui);
                self.send_card(ui, cx);
            }
            self.history_card(ui, cx);
        });
        if self.dirty {
            self.persist();
        }
    }
}
