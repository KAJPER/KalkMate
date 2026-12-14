//! Pocztamaster — odpowiednik `/admin/pocztamaster` w panelu WWW (website/src/app/admin/pocztamaster).
//!
//! Nieodpowiedziane maile z kontakt@kalkmate.pl jako karty ze szkicem odpowiedzi od AI:
//! „Wyślij” = wyślij (po potwierdzeniu), „Pomiń” = pomiń, „Zmień” = instrukcja dla AI.
//! API (`/api/admin/mailbox/pocztamaster`): `GET` kolejka, `POST /card` (karta / regeneracja),
//! `POST /send`, `POST /skip` (z `undo:true` cofa pominięcie).
//!
//! Skróty: → wyślij (z potwierdzeniem), ← pomiń, E zmień, Z cofnij pominięcie.
//! Treść maila pokazujemy wyłącznie jako zwykły tekst — nigdy jako HTML.

use std::collections::HashMap;

use kalkmate_core::egui::{self, Key, Margin, Modifiers, RichText};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{self, json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Action, ApiError, Ctx, Page, Remote, Route, Tone};

const API: &str = "/api/admin/mailbox/pocztamaster";
/// Tyle kolejnych kart AI przygotowuje z wyprzedzeniem, żeby przejście do następnej było natychmiastowe.
const PREFETCH: usize = 3;
const MAX_REPLY_CHARS: usize = 50_000;
const CARD_WIDTH: f32 = 780.0;

// --- dane z API -------------------------------------------------------------------------------

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct MailAddress {
    name: Option<String>,
    address: String,
}

impl MailAddress {
    fn full(&self) -> String {
        match self.name.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
            Some(n) => format!("{n} <{}>", self.address),
            None => self.address.clone(),
        }
    }
}

fn addr_or_unknown(a: &Option<MailAddress>) -> String {
    a.as_ref().map(MailAddress::full).unwrap_or_else(|| "(nieznany nadawca)".into())
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct QueueItem {
    uid: i64,
    key: String,
    subject: String,
    from: Option<MailAddress>,
    date: Option<String>,
    has_card: bool,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct QueueResp {
    items: Vec<QueueItem>,
    skipped: i64,
    provider: String,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct OrderCtx {
    order_number: String,
    status: String,
    fulfillment_status: String,
    tracking_number: Option<String>,
    created_at: String,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct CardAi {
    language: String,
    language_name: String,
    translation_pl: String,
    summary_pl: String,
    needs_reply: bool,
    no_reply_reason: String,
    reply_draft: String,
    reply_draft_pl: String,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Card {
    subject: String,
    from: Option<MailAddress>,
    reply_to: Option<MailAddress>,
    date: Option<String>,
    body_text: String,
    orders: Vec<OrderCtx>,
    ai: CardAi,
}

impl Card {
    /// Do kogo pójdzie odpowiedź (jak `preferredReplyAddress` na serwerze: Reply-To albo From).
    fn recipient(&self) -> String {
        self.reply_to
            .as_ref()
            .filter(|a| !a.address.is_empty())
            .or(self.from.as_ref())
            .map(|a| a.address.clone())
            .unwrap_or_default()
    }

    fn lang_label(&self) -> &str {
        if self.ai.language_name.is_empty() { &self.ai.language } else { &self.ai.language_name }
    }

    /// Dla maili po polsku/angielsku nie pokazujemy tłumaczenia (jak w WWW).
    fn translated(&self) -> bool {
        !is_pl_or_en(&self.ai.language) && !self.ai.translation_pl.trim().is_empty()
    }
}

fn is_pl_or_en(lang: &str) -> bool {
    let l: String = lang.to_lowercase().chars().take(2).collect();
    l == "pl" || l == "en"
}

// --- tekst ------------------------------------------------------------------------------------

/// Treść maila -> bezpieczny zwykły tekst: serwer zwykle zwraca już tekst, ale gdyby trafił
/// się HTML, zamieniamy go na tekst (html2text); znaki sterujące wycinamy, puste linie zwijamy.
fn plain(s: &str) -> String {
    let lower = s.to_ascii_lowercase();
    let looks_html = ["<html", "<body", "<div", "<p>", "<p ", "<br", "<table", "<span"].iter().any(|t| lower.contains(t));
    let text = if looks_html {
        std::panic::catch_unwind(|| html2text::from_read(s.as_bytes(), 100))
            .ok()
            .and_then(Result::ok)
            .filter(|t| !t.trim().is_empty())
            .unwrap_or_else(|| strip_tags(s))
    } else {
        s.to_string()
    };
    let cleaned: String = text.replace("\r\n", "\n").replace('\r', "\n").chars().filter(|c| *c == '\n' || *c == '\t' || !c.is_control()).collect();
    let mut out = String::with_capacity(cleaned.len());
    let mut blank = 0;
    for line in cleaned.lines() {
        if line.trim().is_empty() {
            blank += 1;
            if blank > 1 {
                continue;
            }
        } else {
            blank = 0;
        }
        out.push_str(line.trim_end());
        out.push('\n');
    }
    out.trim().to_string()
}

fn strip_tags(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                out.push(' ');
            }
            c if !in_tag => out.push(c),
            _ => {}
        }
    }
    out
}

fn payment_label(s: &str) -> (&str, Tone) {
    match s {
        "pending" => ("czeka na płatność", Tone::Warning),
        "paid" => ("opłacone", Tone::Success),
        "cancelled" => ("anulowane", Tone::Danger),
        "failed" => ("płatność nieudana", Tone::Danger),
        other => (other, Tone::Neutral),
    }
}

fn fulfillment_label(s: &str) -> (&str, Tone) {
    match s {
        "unfulfilled" => ("nieopracowane", Tone::Neutral),
        "in_progress" => ("w realizacji", Tone::Info),
        "shipped" => ("wysłane", Tone::Success),
        "fulfilled" => ("dostarczone", Tone::Success),
        "cancelled" => ("anulowane", Tone::Danger),
        other => (other, Tone::Neutral),
    }
}

fn ok_or_err(v: Value) -> Result<Value, ApiError> {
    if v.get("ok").and_then(Value::as_bool) == Some(false) {
        let message = v.get("error").and_then(Value::as_str).unwrap_or("Błąd serwera").to_string();
        return Err(ApiError::Http { status: 200, message });
    }
    Ok(v)
}

// --- strona -----------------------------------------------------------------------------------

/// Wynik wysyłki / pominięcia / cofnięcia pominięcia.
enum Outcome {
    Sent { key: String, to: String },
    Skipped(QueueItem),
    Unskipped(QueueItem),
}

/// Żądanie z interfejsu, wykonywane po narysowaniu klatki.
enum Req {
    Skip,
    Send,
    ToggleEdit,
    Retry,
    Regenerate(Option<String>),
    UndoSkip,
}

#[derive(Default)]
pub struct MailMasterPage {
    source: Remote<QueueResp>,
    queue: Vec<QueueItem>,
    skipped: i64,
    provider: String,
    cards: HashMap<String, Remote<Card>>,
    /// Poprawki szkicu wprowadzone ręcznie (klucz maila -> tekst).
    edits: HashMap<String, String>,
    shown_key: String,
    show_original: bool,
    edit_open: bool,
    focus_instruction: bool,
    instruction: String,
    regen: Action<(String, Card)>,
    act: Action<Outcome>,
    confirm: ui::Confirm,
    last_skipped: Option<QueueItem>,
    done: usize,
}

impl MailMasterPage {
    fn current_key(&self) -> Option<&str> {
        self.queue.first().map(|i| i.key.as_str())
    }

    fn current_card(&mut self) -> Option<Card> {
        let key = self.queue.first()?.key.clone();
        self.cards.get_mut(&key)?.data().cloned()
    }

    fn draft_for(&mut self, key: &str, card: &Card) -> String {
        self.edits.get(key).cloned().unwrap_or_else(|| card.ai.reply_draft.clone())
    }

    fn busy(&self) -> bool {
        self.act.is_running() || self.regen.is_running()
    }

    // --- sieć ------------------------------------------------------------------------------------

    fn drive(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        if self.source.needs_load() {
            let api = cx.api.clone();
            self.source.request(ctx, move || {
                let v: Value = ok_or_err(api.get(API)?)?;
                serde_json::from_value::<QueueResp>(v).map_err(|e| ApiError::Decode(e.to_string()))
            });
        }
        if self.source.just_loaded()
            && let Some(d) = self.source.data().cloned()
        {
            self.queue = d.items;
            self.skipped = d.skipped;
            self.provider = d.provider;
            let keys: Vec<&str> = self.queue.iter().map(|i| i.key.as_str()).collect();
            self.cards.retain(|k, _| keys.contains(&k.as_str()));
        }

        // karty AI dla kilku pierwszych maili (błędy nie są ponawiane same — jest przycisk)
        let wanted: Vec<(i64, String)> = self.queue.iter().take(PREFETCH).map(|i| (i.uid, i.key.clone())).collect();
        for (uid, key) in wanted {
            let remote = self.cards.entry(key.clone()).or_default();
            if remote.needs_load() {
                let api = cx.api.clone();
                remote.request(ctx, move || fetch_card(&api, uid, &key, &json!({})));
            }
        }

        if let Some(res) = self.act.poll() {
            match res {
                Ok(Outcome::Sent { key, to }) => {
                    self.queue.retain(|i| i.key != key);
                    self.cards.remove(&key);
                    self.edits.remove(&key);
                    self.done += 1;
                    self.last_skipped = None;
                    cx.toasts.success(format!("Wysłano do {to}"));
                }
                Ok(Outcome::Skipped(item)) => {
                    self.queue.retain(|i| i.key != item.key);
                    self.cards.remove(&item.key);
                    self.done += 1;
                    self.skipped += 1;
                    self.last_skipped = Some(item);
                }
                Ok(Outcome::Unskipped(item)) => {
                    self.queue.retain(|i| i.key != item.key);
                    self.queue.insert(0, item);
                    self.done = self.done.saturating_sub(1);
                    self.skipped = (self.skipped - 1).max(0);
                    self.last_skipped = None;
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.regen.poll() {
            match res {
                Ok((key, card)) => {
                    let mut r = Remote::default();
                    r.set(card);
                    self.cards.insert(key.clone(), r);
                    self.edits.remove(&key);
                    self.edit_open = false;
                    self.instruction.clear();
                }
                Err(e) => cx.toasts.error(format!("AI: {e}")),
            }
        }

        // potwierdzone wysłanie
        if let Some(true) = self.confirm.show(ctx) {
            let key = self.confirm.tag.clone();
            self.start_send(ctx, cx, &key);
        }
    }

    fn start_send(&mut self, ctx: &egui::Context, cx: &Ctx, key: &str) {
        let Some(item) = self.queue.iter().find(|i| i.key == key).cloned() else { return };
        let Some(card) = self.cards.get_mut(key).and_then(|r| r.data().cloned()) else { return };
        let text = self.draft_for(key, &card);
        let api = cx.api.clone();
        let subject = item.subject.clone();
        self.act.start(ctx, move || {
            let body = json!({ "uid": item.uid, "key": item.key, "text": text });
            let v: Value = ok_or_err(api.post(&format!("{API}/send"), &body).map_err(|e| prefix(e, &subject, "Nie wysłano"))?)
                .map_err(|e| prefix(e, &subject, "Nie wysłano"))?;
            let to = v.get("to").and_then(Value::as_str).unwrap_or("klienta").to_string();
            Ok(Outcome::Sent { key: item.key, to })
        });
    }

    fn start_skip(&mut self, ctx: &egui::Context, cx: &Ctx, item: QueueItem, undo: bool) {
        let api = cx.api.clone();
        self.act.start(ctx, move || {
            let from = item.from.as_ref().map(|a| a.address.clone()).unwrap_or_default();
            let body = json!({ "uid": item.uid, "key": item.key, "subject": item.subject, "fromAddress": from, "undo": undo });
            let what = if undo { "Nie udało się cofnąć" } else { "Nie udało się pominąć" };
            let subject = item.subject.clone();
            let v: Value = api.post(&format!("{API}/skip"), &body).map_err(|e| prefix(e, &subject, what))?;
            ok_or_err(v).map_err(|e| prefix(e, &subject, what))?;
            Ok(if undo { Outcome::Unskipped(item) } else { Outcome::Skipped(item) })
        });
    }

    fn start_regen(&mut self, ctx: &egui::Context, cx: &Ctx, instruction: Option<String>) {
        let Some(item) = self.queue.first().cloned() else { return };
        let api = cx.api.clone();
        self.regen.start(ctx, move || {
            let extra = match &instruction {
                Some(t) => json!({ "instruction": t }),
                None => json!({ "regenerate": true }),
            };
            let card = fetch_card(&api, item.uid, &item.key, &extra)?;
            Ok((item.key, card))
        });
    }

    // --- żądania z UI -------------------------------------------------------------------------------

    fn handle(&mut self, ctx: &egui::Context, cx: &mut Ctx, req: Req) {
        match req {
            Req::Skip => {
                if self.busy() {
                    return;
                }
                if let Some(item) = self.queue.first().cloned() {
                    self.start_skip(ctx, cx, item, false);
                }
            }
            Req::UndoSkip => {
                if self.busy() {
                    return;
                }
                if let Some(item) = self.last_skipped.clone() {
                    self.start_skip(ctx, cx, item, true);
                }
            }
            Req::Send => self.ask_send(cx),
            Req::ToggleEdit => {
                self.edit_open = !self.edit_open;
                self.focus_instruction = self.edit_open;
            }
            Req::Retry => {
                if let Some(r) = self.queue.first().and_then(|i| self.cards.get_mut(&i.key)) {
                    r.invalidate();
                }
            }
            Req::Regenerate(instruction) => self.start_regen(ctx, cx, instruction),
        }
    }

    /// Wysyłka zawsze przez okno potwierdzenia — to prawdziwy mail do klienta.
    fn ask_send(&mut self, cx: &mut Ctx) {
        if self.busy() || self.confirm.is_open() {
            return;
        }
        let Some(item) = self.queue.first().cloned() else { return };
        let Some(card) = self.current_card() else { return };
        let draft = self.draft_for(&item.key, &card);
        if draft.trim().is_empty() {
            cx.toasts.error("Szkic odpowiedzi jest pusty — dopisz treść albo pomiń.");
            return;
        }
        if draft.chars().count() > MAX_REPLY_CHARS {
            cx.toasts.error("Odpowiedź jest za długa (limit 50 000 znaków).");
            return;
        }
        let preview: String = draft.chars().take(500).collect();
        let dots = if draft.chars().count() > 500 { "…" } else { "" };
        let subject = if card.subject.to_lowercase().starts_with("re:") { card.subject.clone() } else { format!("Re: {}", card.subject) };
        let text = format!("Wyślesz prawdziwego maila do {}.\nTemat: {subject}\n\n{preview}{dots}", card.recipient());
        self.confirm.open("Wysłać odpowiedź do klienta?", &text, "Wyślij do klienta", false, item.key);
    }

    fn shortcuts(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        if self.confirm.is_open() || ctx.egui_wants_keyboard_input() {
            return;
        }
        let (right, left, edit, undo) = ctx.input_mut(|i| {
            (
                i.consume_key(Modifiers::NONE, Key::ArrowRight),
                i.consume_key(Modifiers::NONE, Key::ArrowLeft),
                i.consume_key(Modifiers::NONE, Key::E),
                i.consume_key(Modifiers::NONE, Key::Z),
            )
        });
        if right {
            self.handle(ctx, cx, Req::Send);
        } else if left {
            self.handle(ctx, cx, Req::Skip);
        } else if edit && self.current_card().is_some() && !self.busy() {
            self.edit_open = true;
            self.focus_instruction = true;
        } else if undo && self.last_skipped.is_some() {
            self.handle(ctx, cx, Req::UndoSkip);
        }
    }
}

fn prefix(e: ApiError, subject: &str, what: &str) -> ApiError {
    ApiError::Message(format!("{what} „{subject}”: {e}"))
}

fn fetch_card(api: &kalkmate_core::Api, uid: i64, key: &str, extra: &Value) -> Result<Card, ApiError> {
    let mut body = json!({ "uid": uid, "key": key });
    if let (Some(b), Some(x)) = (body.as_object_mut(), extra.as_object()) {
        b.extend(x.clone());
    }
    let v: Value = ok_or_err(api.post(&format!("{API}/card"), &body)?)?;
    let card = v.get("card").cloned().unwrap_or(Value::Null);
    serde_json::from_value::<Card>(card).map_err(|e| ApiError::Decode(e.to_string()))
}

impl Page for MailMasterPage {
    fn on_enter(&mut self, _route: &Route) {
        self.source.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let ctx = ui.ctx().clone();
        self.drive(&ctx, cx);
        // nowa karta na wierzchu -> wyczyść stan widoku
        let key = self.current_key().unwrap_or_default().to_string();
        if key != self.shown_key {
            self.shown_key = key;
            self.show_original = false;
            self.edit_open = false;
            self.instruction.clear();
        }
        self.shortcuts(&ctx, cx);

        let mut req: Option<Req> = None;
        let mut refresh = false;
        ui::page(ui, |ui| {
            let loading = self.source.is_loading();
            let mut sub = if loading && self.queue.is_empty() {
                "Nieodpowiedziane maile z kontakt@kalkmate.pl · …".to_string()
            } else {
                format!("Nieodpowiedziane maile z kontakt@kalkmate.pl · {} do przejrzenia", self.queue.len())
            };
            if self.done > 0 {
                sub.push_str(&format!(" · załatwione w tej sesji: {}", self.done));
            }
            if self.skipped > 0 {
                sub.push_str(&format!(" · pominięte wcześniej: {}", self.skipped));
            }
            if !self.provider.is_empty() {
                sub.push_str(&format!(" · AI: {}", self.provider));
            }
            ui::page_header(ui, "Pocztamaster", &sub, |ui| {
                if ui::button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    refresh = true;
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            if let Some(err) = self.source.error().map(str::to_string)
                && self.queue.is_empty()
            {
                ui::callout(ui, Tone::Danger, &err);
                if ui::button(ui, icons::ARROW_CLOCKWISE, "Spróbuj ponownie").clicked() {
                    refresh = true;
                }
                return;
            }
            if self.source.data().is_none() {
                ui::spinner_row(ui, "Ładowanie skrzynki…");
                return;
            }

            let width = ui.available_width().min(CARD_WIDTH);
            let pad = ((ui.available_width() - width) / 2.0).max(0.0);
            ui.horizontal_top(|ui| {
                ui.add_space(pad);
                ui.vertical(|ui| {
                    ui.set_width(width);
                    ui.spacing_mut().item_spacing.y = 14.0;
                    if let Some(item) = self.last_skipped.clone() {
                        skipped_banner(ui, &item, self.act.is_running(), &mut req);
                    }
                    if self.queue.is_empty() {
                        ui::card(ui, |ui| ui::empty(ui, icons::CHECK_CIRCLE, "Wszystko załatwione", "Brak nieodpowiedzianych maili do przejrzenia."));
                    } else {
                        self.mail_card(ui, &mut req);
                    }
                });
            });
        });

        if refresh {
            self.source.invalidate();
        }
        if let Some(r) = req {
            self.handle(&ctx, cx, r);
        }
    }
}

fn skipped_banner(ui: &mut egui::Ui, item: &QueueItem, busy: bool, req: &mut Option<Req>) {
    let p = pal(ui);
    ui::card_frame(ui).inner_margin(Margin::symmetric(16, 10)).show(ui, |ui| {
        ui.set_width(ui.available_width());
        ui.horizontal(|ui| {
            ui.label(RichText::new(icons::SKIP_FORWARD).color(p.text_muted));
            ui.add(egui::Label::new(RichText::new(format!("Pominięto „{}”", item.subject)).color(p.text_muted)).truncate());
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.add_enabled_ui(!busy, |ui| {
                    if ui::button(ui, icons::ARROW_COUNTER_CLOCKWISE, "Cofnij (Z)").clicked() {
                        *req = Some(Req::UndoSkip);
                    }
                });
            });
        });
    });
}

impl MailMasterPage {
    fn mail_card(&mut self, ui: &mut egui::Ui, req: &mut Option<Req>) {
        let p = pal(ui);
        let Some(item) = self.queue.first().cloned() else { return };
        let card = self.current_card();
        let state_err = self.cards.get_mut(&item.key).and_then(|r| r.error().map(str::to_string));
        let busy = self.busy();
        let n = self.queue.len();

        ui::card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 8.0;
            // nagłówek maila
            ui.horizontal_top(|ui| {
                ui.vertical(|ui| {
                    ui.set_width(ui.available_width() - 100.0);
                    ui.add(egui::Label::new(theme::h2(if item.subject.is_empty() { "(bez tematu)" } else { &item.subject }).color(p.text)).wrap());
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Min), |ui| {
                    ui::badge(ui, &format!("{n} w kolejce"), Tone::Neutral);
                });
            });
            let from = card.as_ref().map(|c| addr_or_unknown(&c.from)).unwrap_or_else(|| addr_or_unknown(&item.from));
            ui.label(RichText::new(from).color(p.text_muted));
            if let Some(c) = &card
                && let Some(rt) = &c.reply_to
                && !rt.address.is_empty()
                && Some(rt.address.as_str()) != c.from.as_ref().map(|f| f.address.as_str())
            {
                ui::faint(ui, format!("Odpowiedź pójdzie do: {}", rt.address));
            }
            let date = card.as_ref().and_then(|c| c.date.clone()).or(item.date.clone());
            if let Some(d) = date {
                ui::faint(ui, fmt::datetime(&Value::String(d)));
            }
            ui::divider(ui);

            let Some(card) = card else {
                match state_err {
                    Some(e) => {
                        ui::callout(ui, Tone::Danger, &format!("AI nie przygotowało karty: {e}"));
                        if ui::button_primary(ui, icons::ARROW_CLOCKWISE, "Spróbuj ponownie").clicked() {
                            *req = Some(Req::Retry);
                        }
                    }
                    None => ui::spinner_row(ui, "AI czyta maila i przygotowuje odpowiedź…"),
                }
                ui.add_space(4.0);
                // pominąć można nawet bez karty
                ui.add_enabled_ui(!busy, |ui| {
                    if ui::button(ui, icons::ARROW_LEFT, "Pomiń").clicked() {
                        *req = Some(Req::Skip);
                    }
                });
                return;
            };
            self.card_body(ui, &item, &card, req);
        });
        ui.horizontal(|ui| {
            ui::faint(ui, "Klawiatura: → wyślij (z potwierdzeniem) · ← pomiń · E zmień · Z cofnij pominięcie");
        });
    }

    fn card_body(&mut self, ui: &mut egui::Ui, item: &QueueItem, card: &Card, req: &mut Option<Req>) {
        let p = pal(ui);
        let busy = self.busy();
        let regenerating = self.regen.is_running();

        if !card.ai.needs_reply {
            let reason = if card.ai.no_reply_reason.is_empty() { String::new() } else { format!(" {}", card.ai.no_reply_reason) };
            ui::callout(ui, Tone::Warning, &format!("Wygląda na spam / automat — raczej pomiń.{reason}"));
        }

        // streszczenie
        ui.label(theme::label(format!("O CO CHODZI · JĘZYK: {}", card.lang_label().to_uppercase())).color(p.text_faint));
        ui.add(egui::Label::new(RichText::new(&card.ai.summary_pl).color(p.text)).wrap());
        ui.add_space(4.0);

        // treść (tłumaczenie albo oryginał)
        let translated = card.translated();
        ui.horizontal(|ui| {
            let title = if translated && !self.show_original { "TREŚĆ (TŁUMACZENIE NA POLSKI)" } else { "TREŚĆ MAILA" };
            ui.label(theme::label(title).color(p.text_faint));
            if translated {
                let label = if self.show_original { "Pokaż tłumaczenie" } else { "Pokaż oryginał" };
                if ui::button_ghost(ui, icons::TRANSLATE, label).clicked() {
                    self.show_original = !self.show_original;
                }
            }
        });
        let body = if translated && !self.show_original { plain(&card.ai.translation_pl) } else { plain(&card.body_text) };
        egui::Frame::new().fill(p.surface_alt).corner_radius(egui::CornerRadius::same(8)).inner_margin(Margin::same(12)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            egui::ScrollArea::vertical().id_salt(("mm_body", &item.key)).max_height(240.0).auto_shrink([false, true]).show(ui, |ui| {
                ui.add(egui::Label::new(RichText::new(if body.is_empty() { "(pusta treść)".to_string() } else { body }).color(p.text)).wrap().selectable(true));
            });
        });
        ui.add_space(4.0);

        // kontekst zamówień
        ui.label(theme::label("ZAMÓWIENIA KLIENTA").color(p.text_faint));
        if card.orders.is_empty() {
            ui::muted(ui, "Brak zamówień na ten adres.");
        }
        for o in &card.orders {
            ui.horizontal_wrapped(|ui| {
                ui.label(theme::mono(&o.order_number).color(p.text));
                ui::faint(ui, o.created_at.chars().take(10).collect::<String>());
                let (pl, pt) = payment_label(&o.status);
                ui::badge(ui, pl, pt);
                let (fl, ft) = fulfillment_label(&o.fulfillment_status);
                ui::badge(ui, fl, ft);
                if let Some(t) = o.tracking_number.as_deref().filter(|t| !t.is_empty()) {
                    ui.label(theme::mono(t).color(p.text_muted));
                }
            });
        }
        ui.add_space(4.0);

        // szkic odpowiedzi
        ui.label(theme::label(format!("ODPOWIEDŹ ({}) — MOŻESZ POPRAWIĆ", card.lang_label().to_uppercase())).color(p.text_faint));
        let draft_edited = self.edits.get(&item.key).is_some_and(|e| *e != card.ai.reply_draft);
        {
            let draft = self.edits.entry(item.key.clone()).or_insert_with(|| card.ai.reply_draft.clone());
            ui.add_enabled(
                !regenerating,
                egui::TextEdit::multiline(draft).id_salt(("mm_draft", &item.key)).desired_rows(10).desired_width(f32::INFINITY).hint_text("Treść odpowiedzi do klienta"),
            );
        }
        if !is_pl_or_en(&card.ai.language) && !card.ai.reply_draft_pl.trim().is_empty() {
            let suffix = if draft_edited { " (tłumaczenie szkicu AI, bez Twoich zmian)" } else { "" };
            ui.label(theme::label(format!("PO POLSKU{}", suffix.to_uppercase())).color(p.text_faint));
            egui::Frame::new().fill(p.surface_alt).corner_radius(egui::CornerRadius::same(8)).inner_margin(Margin::same(12)).show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.add(egui::Label::new(RichText::new(plain(&card.ai.reply_draft_pl)).color(p.text_muted)).wrap().selectable(true));
            });
        }

        // panel „Zmień”
        if self.edit_open {
            self.edit_panel(ui, regenerating, req);
        }

        // przyciski
        ui.add_space(6.0);
        let draft_empty = self.edits.get(&item.key).is_none_or(|d| d.trim().is_empty());
        ui.horizontal(|ui| {
            ui.add_enabled_ui(!busy, |ui| {
                if ui::button(ui, icons::ARROW_LEFT, "Pomiń").on_hover_text("Skrót: ←").clicked() {
                    *req = Some(Req::Skip);
                }
            });
            ui.add_enabled_ui(!busy, |ui| {
                if ui::button(ui, icons::PENCIL_SIMPLE, "Zmień").on_hover_text("Skrót: E — poproś AI o inną wersję").clicked() {
                    *req = Some(Req::ToggleEdit);
                }
            });
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if self.act.is_running() {
                    ui.add(egui::Spinner::new().size(16.0));
                    ui::muted(ui, "Wysyłam…");
                } else {
                    ui.add_enabled_ui(!busy && !draft_empty, |ui| {
                        if ui::button_primary(ui, icons::PAPER_PLANE_TILT, "Wyślij").on_hover_text("Skrót: → (przed wysłaniem poprosimy o potwierdzenie)").clicked() {
                            *req = Some(Req::Send);
                        }
                    });
                }
            });
        });
    }

    fn edit_panel(&mut self, ui: &mut egui::Ui, regenerating: bool, req: &mut Option<Req>) {
        let p = pal(ui);
        egui::Frame::new()
            .fill(p.accent_soft)
            .corner_radius(egui::CornerRadius::same(10))
            .inner_margin(Margin::same(14))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.label(RichText::new("Co zmienić? (po polsku — AI przepisze odpowiedź w języku klienta)").color(p.text));
                let out = ui.add_enabled(
                    !regenerating,
                    egui::TextEdit::multiline(&mut self.instruction)
                        .id_salt("mm_instruction")
                        .desired_rows(3)
                        .desired_width(f32::INFINITY)
                        .hint_text("np. napisz, że wysyłamy jutro i dodaj numer przesyłki; krócej; bez przeprosin"),
                );
                if self.focus_instruction {
                    self.focus_instruction = false;
                    out.request_focus();
                }
                let has_text = !self.instruction.trim().is_empty();
                // Ctrl+Enter = nowy szkic, Esc = zamknij
                let (submit, esc) = if out.has_focus() {
                    ui.input_mut(|i| (i.consume_key(Modifiers::COMMAND, Key::Enter), i.consume_key(Modifiers::NONE, Key::Escape)))
                } else {
                    (false, false)
                };
                if esc {
                    self.edit_open = false;
                }
                ui.horizontal(|ui| {
                    ui.add_enabled_ui(!regenerating && has_text, |ui| {
                        if ui::button_primary(ui, icons::SPARKLE, if regenerating { "AI pisze…" } else { "Nowy szkic" }).on_hover_text("Ctrl+Enter").clicked() || (submit && has_text && !regenerating) {
                            *req = Some(Req::Regenerate(Some(self.instruction.trim().to_string())));
                        }
                    });
                    ui.add_enabled_ui(!regenerating, |ui| {
                        if ui::button(ui, icons::ARROW_CLOCKWISE, "Wygeneruj od nowa").on_hover_text("Nowy szkic bez dodatkowych wskazówek").clicked() {
                            *req = Some(Req::Regenerate(None));
                        }
                    });
                    if regenerating {
                        ui.add(egui::Spinner::new().size(16.0));
                    }
                    if ui::button_ghost(ui, "", "Anuluj").clicked() {
                        self.edit_open = false;
                    }
                });
            });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn html_w_tresci_staje_sie_tekstem() {
        let t = plain("<div>Dzień <b>dobry</b></div><script>alert(1)</script><p>Pytanie</p>");
        assert!(t.contains("Dzień"));
        assert!(!t.contains('<'));
    }

    #[test]
    fn zwija_puste_linie_i_znaki_sterujace() {
        assert_eq!(plain("a\r\n\r\n\r\n\r\nb\u{0}c"), "a\n\nbc");
    }

    #[test]
    fn jezyk_pl_en() {
        assert!(is_pl_or_en("pl-PL"));
        assert!(is_pl_or_en("EN"));
        assert!(!is_pl_or_en("de"));
    }

    #[test]
    fn odbiorca_to_reply_to_albo_from() {
        let mut c = Card { from: Some(MailAddress { name: None, address: "a@x.pl".into() }), ..Default::default() };
        assert_eq!(c.recipient(), "a@x.pl");
        c.reply_to = Some(MailAddress { name: None, address: "b@x.pl".into() });
        assert_eq!(c.recipient(), "b@x.pl");
    }
}
