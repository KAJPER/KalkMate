//! Pocztamaster — odpowiednik `/admin/pocztamaster` w panelu WWW (website/src/app/admin/pocztamaster).
//!
//! Nieodpowiedziane maile z kontakt@kalkmate.pl jako karty ze szkicem odpowiedzi od AI:
//! Jak w panelu WWW: przeciągnij kartę w prawo = wyślij, w lewo = pomiń (próg 110 px),
//! potem 5 s na „Cofnij” zanim akcja naprawdę pójdzie do serwera. „Zmień” = instrukcja dla AI.
//! API (`/api/admin/mailbox/pocztamaster`): `GET` kolejka, `POST /card` (karta / regeneracja),
//! `POST /send`, `POST /skip` (z `undo:true` cofa pominięcie).
//!
//! Skróty: → wyślij, ← pomiń, E zmień, Z cofnij (oczekującą akcję albo ostatnie pominięcie).
//! Treść maila pokazujemy wyłącznie jako zwykły tekst — nigdy jako HTML.

use std::collections::HashMap;
use std::time::{Duration, Instant};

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
/// Czas na „Cofnij” po przeciągnięciu / skrócie (jak UNDO_MS w panelu WWW).
const UNDO: Duration = Duration::from_secs(5);
/// Przeciągnięcie karty dalej niż tyle pikseli = akcja (jak SWIPE_PX w panelu WWW).
const SWIPE_PX: f32 = 110.0;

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
    /// Wysyłka / pominięcie nie powiodły się — mail wraca na początek kolejki.
    Failed { item: QueueItem, msg: String },
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Send,
    Skip,
}

/// Akcja czekająca 5 s na „Cofnij” (karta zniknęła już z kolejki).
struct Pending {
    kind: Kind,
    item: QueueItem,
    text: String,
    /// Adres, na który pójdzie odpowiedź (do paska „Cofnij”).
    to: String,
    deadline: Instant,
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
    /// Cofnięcie pominięcia (po stronie serwera).
    act: Action<Outcome>,
    /// Zatwierdzone wysyłki / pominięcia w toku (może ich być kilka naraz).
    commits: Vec<Action<Outcome>>,
    pending: Option<Pending>,
    drag_x: f32,
    card_rect: Option<egui::Rect>,
    /// Kopia klienta API — do wysłania oczekującej akcji przy zamykaniu aplikacji.
    api: Option<kalkmate_core::Api>,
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

        let mut results: Vec<Result<Outcome, ApiError>> = Vec::new();
        if let Some(res) = self.act.poll() {
            results.push(res);
        }
        for a in &mut self.commits {
            if let Some(res) = a.poll() {
                results.push(res);
            }
        }
        self.commits.retain(|a| a.is_running());
        for res in results {
            match res {
                Ok(Outcome::Sent { key, to }) => {
                    self.queue.retain(|i| i.key != key);
                    self.cards.remove(&key);
                    self.edits.remove(&key);
                    self.done += 1;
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
                Ok(Outcome::Failed { item, msg }) => {
                    self.queue.retain(|i| i.key != item.key);
                    self.queue.insert(0, item);
                    cx.toasts.error(msg);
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

        // minął czas na „Cofnij” -> akcja idzie do serwera
        if self.pending.as_ref().is_some_and(|p| Instant::now() >= p.deadline) {
            self.flush_pending(ctx, cx);
        }
        if self.pending.is_some() {
            ctx.request_repaint_after(Duration::from_millis(250));
        }
    }

    /// Wysyłka / pominięcie po upływie czasu na „Cofnij”.
    fn commit(&mut self, ctx: &egui::Context, cx: &Ctx, p: Pending) {
        let api = cx.api.clone();
        let mut a = Action::default();
        a.start(ctx, move || Ok(commit_blocking(&api, p.kind, p.item, p.text)));
        self.commits.push(a);
    }

    fn flush_pending(&mut self, ctx: &egui::Context, cx: &Ctx) {
        if let Some(p) = self.pending.take() {
            self.commit(ctx, cx, p);
        }
    }

    /// Przeciągnięcie / skrót / przycisk: karta znika, akcja czeka 5 s na „Cofnij”.
    fn act(&mut self, ctx: &egui::Context, cx: &mut Ctx, kind: Kind) {
        let Some(item) = self.queue.first().cloned() else { return };
        let mut text = String::new();
        let mut to = String::new();
        if kind == Kind::Send {
            let Some(card) = self.current_card() else { return };
            to = card.recipient();
            text = self.draft_for(&item.key, &card);
            if text.trim().is_empty() {
                cx.toasts.error("Szkic odpowiedzi jest pusty — dopisz treść albo pomiń.");
                return;
            }
            if text.chars().count() > MAX_REPLY_CHARS {
                cx.toasts.error("Odpowiedź jest za długa (limit 50 000 znaków).");
                return;
            }
        }
        self.flush_pending(ctx, cx); // poprzednia akcja idzie od razu
        self.api = Some(cx.api.clone());
        self.queue.remove(0);
        self.edit_open = false;
        self.instruction.clear();
        self.show_original = false;
        self.pending = Some(Pending { kind, item, text, to, deadline: Instant::now() + UNDO });
    }

    /// „Cofnij” w trakcie odliczania: karta wraca na wierzch (z Twoimi poprawkami szkicu).
    fn undo_pending(&mut self) -> bool {
        let Some(p) = self.pending.take() else { return false };
        self.queue.retain(|i| i.key != p.item.key);
        if p.kind == Kind::Send {
            self.edits.insert(p.item.key.clone(), p.text);
        }
        self.queue.insert(0, p.item);
        true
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
                if !self.regen.is_running() {
                    self.act(ctx, cx, Kind::Skip);
                }
            }
            Req::UndoSkip => {
                if self.undo_pending() || self.busy() {
                    return;
                }
                if let Some(item) = self.last_skipped.clone() {
                    self.start_skip(ctx, cx, item, true);
                }
            }
            Req::Send => {
                if !self.regen.is_running() {
                    self.act(ctx, cx, Kind::Send);
                }
            }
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

    fn shortcuts(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        if ctx.egui_wants_keyboard_input() {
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
        } else if undo && (self.pending.is_some() || self.last_skipped.is_some()) {
            self.handle(ctx, cx, Req::UndoSkip);
        }
    }
}

/// Wysyłka / pominięcie (blokujące — wołane w wątku tła albo przy zamykaniu aplikacji).
fn commit_blocking(api: &kalkmate_core::Api, kind: Kind, item: QueueItem, text: String) -> Outcome {
    let subject = item.subject.clone();
    match kind {
        Kind::Send => {
            let body = json!({ "uid": item.uid, "key": item.key, "text": text });
            match api.post::<Value, _>(&format!("{API}/send"), &body).and_then(ok_or_err) {
                Ok(v) => {
                    let to = v.get("to").and_then(Value::as_str).unwrap_or("klienta").to_string();
                    Outcome::Sent { key: item.key, to }
                }
                Err(e) => Outcome::Failed { msg: format!("Nie wysłano „{subject}”: {e}"), item },
            }
        }
        Kind::Skip => {
            let from = item.from.as_ref().map(|a| a.address.clone()).unwrap_or_default();
            let body = json!({ "uid": item.uid, "key": item.key, "subject": item.subject, "fromAddress": from });
            match api.post::<Value, _>(&format!("{API}/skip"), &body).and_then(ok_or_err) {
                Ok(_) => Outcome::Skipped(item),
                Err(e) => Outcome::Failed { msg: format!("Nie udało się pominąć „{subject}”: {e}"), item },
            }
        }
    }
}

/// Zamknięcie aplikacji / wyjście z ekranu z odliczającą akcją — wykonaj ją (nie może przepaść).
impl Drop for MailMasterPage {
    fn drop(&mut self) {
        if let (Some(p), Some(api)) = (self.pending.take(), self.api.clone()) {
            let _ = commit_blocking(&api, p.kind, p.item, p.text);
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

    /// Wyjście z ekranu w trakcie odliczania: akcja idzie od razu, w tle.
    fn on_leave(&mut self) {
        if let (Some(p), Some(api)) = (self.pending.take(), self.api.clone()) {
            std::thread::spawn(move || {
                if let Outcome::Failed { msg, .. } = commit_blocking(&api, p.kind, p.item, p.text) {
                    eprintln!("[pocztamaster] {msg}");
                }
            });
        }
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
            let pad_x = (pad + self.drag_x).max(0.0);
            ui.horizontal_top(|ui| {
                ui.add_space(pad_x);
                ui.vertical(|ui| {
                    ui.set_width(width);
                    ui.spacing_mut().item_spacing.y = 14.0;
                    if let Some(item) = self.last_skipped.clone() {
                        skipped_banner(ui, &item, self.act.is_running(), &mut req);
                    }
                    if self.queue.is_empty() {
                        self.card_rect = None;
                        ui::card(ui, |ui| ui::empty(ui, icons::CHECK_CIRCLE, "Wszystko załatwione", "Brak nieodpowiedzianych maili do przejrzenia."));
                    } else {
                        self.swipe_card(ui, pad, &mut req);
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
        self.pending_bar(&ctx);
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
    /// Karta z przeciąganiem: w prawo = wyślij, w lewo = pomiń (jak swipe w panelu WWW).
    /// Przeciąga się tło karty — pola tekstowe i przyciski działają normalnie.
    fn swipe_card(&mut self, ui: &mut egui::Ui, pad: f32, req: &mut Option<Req>) {
        let p = pal(ui);
        let can_send = self.current_card().is_some();
        if let Some(rect) = self.card_rect
            && !self.regen.is_running()
        {
            let resp = ui
                .interact(rect, ui.make_persistent_id("mm_swipe"), egui::Sense::drag())
                .on_hover_cursor(egui::CursorIcon::Grab);
            if resp.dragged() {
                // nie dalej niż margines po lewej (karta nie wyjeżdża poza okno)
                self.drag_x = (self.drag_x + resp.drag_delta().x).clamp(-pad.max(SWIPE_PX * 1.6), SWIPE_PX * 3.0);
                ui.ctx().set_cursor_icon(egui::CursorIcon::Grabbing);
            }
            if resp.drag_stopped() {
                if self.drag_x > SWIPE_PX && can_send {
                    *req = Some(Req::Send);
                } else if self.drag_x < -SWIPE_PX {
                    *req = Some(Req::Skip);
                }
                self.drag_x = 0.0;
            }
        }
        let rect = ui.scope(|ui| self.mail_card(ui, req)).response.rect;
        self.card_rect = Some(rect.translate(egui::vec2(-self.drag_x, 0.0)));

        // pieczątki „WYŚLIJ” / „POMIŃ” jak na kartach w panelu WWW
        let send_a = (self.drag_x / SWIPE_PX).clamp(0.0, 1.0);
        let skip_a = (-self.drag_x / SWIPE_PX).clamp(0.0, 1.0);
        let painter = ui.painter();
        for (alpha, text, color, left) in [(send_a, "WYŚLIJ", p.success, true), (skip_a, "POMIŃ", p.danger, false)] {
            if alpha <= 0.01 || (left && !can_send) {
                continue;
            }
            let c = color.gamma_multiply(alpha);
            painter.rect_stroke(rect, egui::CornerRadius::same(ui::CARD_RADIUS), egui::Stroke::new(3.0, c), egui::StrokeKind::Inside);
            let galley = painter.layout_no_wrap(text.into(), egui::FontId::new(26.0, theme::semibold()), c);
            let pos = if left { rect.left_top() + egui::vec2(24.0, 22.0) } else { rect.right_top() + egui::vec2(-24.0 - galley.size().x, 22.0) };
            let frame = egui::Rect::from_min_size(pos - egui::vec2(10.0, 4.0), galley.size() + egui::vec2(20.0, 8.0));
            painter.rect_filled(frame, egui::CornerRadius::same(8), p.surface.gamma_multiply(alpha));
            painter.rect_stroke(frame, egui::CornerRadius::same(8), egui::Stroke::new(2.5, c), egui::StrokeKind::Inside);
            painter.galley(pos, galley, c);
        }
    }

    /// Pasek na dole: „Wysyłam „…” za N s · Cofnij” (jak w panelu WWW).
    fn pending_bar(&mut self, ctx: &egui::Context) {
        let Some(pend) = &self.pending else { return };
        let left = pend.deadline.saturating_duration_since(Instant::now()).as_secs_f32().ceil() as u64;
        let text = if pend.kind == Kind::Send {
            format!("Wysyłam do {} za {left} s", pend.to)
        } else {
            format!("Pomijam „{}” za {left} s", pend.item.subject)
        };
        let mut undo = false;
        egui::Area::new(egui::Id::unique("mm_pending_bar"))
            .anchor(egui::Align2::CENTER_BOTTOM, egui::vec2(0.0, -20.0))
            .order(egui::Order::Foreground)
            .show(ctx, |ui| {
                let p = pal(ui);
                ui::card_frame(ui).inner_margin(Margin::symmetric(16, 10)).shadow(ui.style().visuals.popup_shadow).show(ui, |ui| {
                    ui.set_max_width(460.0);
                    ui.horizontal(|ui| {
                        ui.add(egui::Label::new(RichText::new(text).color(p.text)).truncate());
                        if ui::button_primary(ui, icons::ARROW_COUNTER_CLOCKWISE, "Cofnij (Z)").clicked() {
                            undo = true;
                        }
                    });
                });
            });
        if undo {
            self.undo_pending();
        }
    }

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
            ui::faint(ui, "Przeciągnij kartę: w prawo = wyślij, w lewo = pomiń · klawiatura: → wyślij · ← pomiń · E zmień · Z cofnij");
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
                ui.add_enabled_ui(!busy && !draft_empty, |ui| {
                    if ui::button_primary(ui, icons::PAPER_PLANE_TILT, "Wyślij").on_hover_text("Skrót: → (5 s na „Cofnij”)").clicked() {
                        *req = Some(Req::Send);
                    }
                });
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
