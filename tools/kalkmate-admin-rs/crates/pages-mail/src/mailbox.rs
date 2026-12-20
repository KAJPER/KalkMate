//! Poczta (kontakt@kalkmate.pl): lista wiadomości po lewej, podgląd wątku i odpowiedź po prawej.
//! API: /api/admin/mailbox (+ /{uid}, /{uid}/thread, /{uid}/attachment/{i}, /{uid}/reply,
//! /{uid}/draft-reply, /send, /draft-new, /translate).

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use egui_extras::{Size, StripBuilder};
use kalkmate_core::egui::{self, Align2, CornerRadius, FontId, Margin, Rect, RichText, Sense, Stroke, Vec2};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal, Palette};
use kalkmate_core::{desktop, enc, fmt, icons, ui, Action, ApiError, Ctx, Page, Remote, Route, Tone};

use kalkmate_pages_orders::model::{fulfillment_badge, payment_badge, ListResponse as OrdersResp, Order};

use crate::editor::{Editor, Mode};
use crate::util::{check_ok, file_ext, html_to_text, open_html, wrap_email_html};

const FOLDERS: [(&str, &str); 6] = [
    ("INBOX", "Odebrane"),
    ("Sent", "Wysłane"),
    ("Junk", "Spam"),
    ("INBOX.spam", "Spam (stary)"),
    ("Drafts", "Robocze"),
    ("Trash", "Kosz"),
];
const LIST_WIDTH: f32 = 400.0;
const MAIL_ROW: f32 = 56.0;

const OUR_ADDRESS: &str = "kontakt@kalkmate.pl";
const ORDERS_LIMIT: usize = 10;

#[derive(Debug, Clone, Default)]
struct CustomerOrders {
    /// Czym szukano (e-mail albo imię i nazwisko) — do podpisu sekcji.
    query: String,
    by_name: bool,
    orders: Vec<Order>,
    has_more: bool,
}

/// Klient tej wiadomości: nadawca, a w „Wysłanych” (nadawcą jesteśmy my) — pierwszy odbiorca.
fn customer_of(msg: &MessageFull) -> Option<&Addr> {
    let ours = |a: &&Addr| a.address.eq_ignore_ascii_case(OUR_ADDRESS);
    match msg.from.as_ref() {
        Some(a) if !ours(&a) && !a.address.is_empty() => Some(a),
        _ => msg.to.iter().find(|a| !ours(a) && !a.address.is_empty()),
    }
}

// --- dane z API -------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct Addr {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    address: String,
}

impl Addr {
    /// „Imię <adres>” albo sam adres.
    fn full(&self) -> String {
        match self.name.as_deref().filter(|n| !n.is_empty()) {
            Some(n) => format!("{n} <{}>", self.address),
            None => self.address.clone(),
        }
    }
    /// Na liście wystarczy nazwa (adres tylko gdy brak nazwy).
    fn short(&self) -> String {
        self.name.clone().filter(|n| !n.is_empty()).unwrap_or_else(|| self.address.clone())
    }
}

fn full_opt(a: &Option<Addr>) -> String {
    a.as_ref().map(Addr::full).unwrap_or_else(|| "(brak nadawcy)".into())
}

fn join_addrs(list: &[Addr]) -> String {
    list.iter().map(Addr::full).collect::<Vec<_>>().join(", ")
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct MsgSummary {
    uid: i64,
    #[serde(default)]
    subject: Option<String>,
    #[serde(default)]
    from: Option<Addr>,
    #[serde(default)]
    date: Option<String>,
    #[serde(default)]
    seen: bool,
    #[serde(default)]
    answered: bool,
}

#[derive(Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct ListResp {
    #[serde(default)]
    messages: Vec<MsgSummary>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase")]
struct Att {
    index: i64,
    #[serde(default)]
    filename: String,
    #[serde(default)]
    size: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase")]
struct MessageFull {
    uid: i64,
    #[serde(default)]
    subject: Option<String>,
    #[serde(default)]
    from: Option<Addr>,
    #[serde(default)]
    to: Vec<Addr>,
    #[serde(default)]
    cc: Vec<Addr>,
    #[serde(default)]
    date: Option<String>,
    #[serde(default)]
    html: Option<String>,
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    attachments: Vec<Att>,
}

#[derive(Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct MessageResp {
    message: MessageFull,
}

/// Wiadomość + treść gotowa do pokazania (HTML zamieniony na tekst w wątku tła).
struct MessageView {
    msg: MessageFull,
    /// To, co widać na ekranie.
    body: String,
    /// Czysty tekst do tłumaczenia/cytowania (preferuje wersję tekstową).
    plain: String,
    subject: String,
}

impl MessageView {
    fn new(msg: MessageFull) -> Self {
        let html = msg.html.as_deref().filter(|h| !h.trim().is_empty());
        let text = msg.text.as_deref().filter(|t| !t.trim().is_empty());
        let body = match (html, text) {
            (Some(h), _) => html_to_text(h),
            (None, Some(t)) => t.to_string(),
            _ => String::new(),
        };
        let plain = match (text, html) {
            (Some(t), _) => t.to_string(),
            (None, Some(_)) => body.clone(),
            _ => String::new(),
        };
        let subject = msg.subject.clone().unwrap_or_default();
        Self { msg, body, plain, subject }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct ThreadMsg {
    #[serde(default)]
    direction: String,
    #[serde(default)]
    from: Option<Addr>,
    #[serde(default)]
    to: Vec<Addr>,
    #[serde(default)]
    date: Option<String>,
    #[serde(default)]
    text: String,
}

#[derive(Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct ThreadResp {
    #[serde(default)]
    messages: Vec<ThreadMsg>,
}

// --- strona ------------------------------------------------------------------------------------

#[derive(Default, PartialEq, Clone, Copy)]
enum View {
    #[default]
    None,
    Message(i64),
    Compose,
}

#[derive(Default)]
pub struct MailboxPage {
    folder: usize,
    list: Remote<Vec<MsgSummary>>,
    search: String,
    view: View,
    message: Remote<Arc<MessageView>>,
    thread: Remote<Vec<ThreadMsg>>,
    /// Zamówienia klienta (po e-mailu nadawcy; gdy brak — po imieniu i nazwisku).
    orders: Remote<CustomerOrders>,
    translated: Option<String>,
    show_translation: bool,
    translate: Action<String>,
    reply: Option<Editor>,
    compose: Option<Editor>,
    attachment: Action<Option<PathBuf>>,
    browser: Action<()>,
}

fn short_date(date: &Option<String>) -> String {
    let Some(d) = date.as_ref().and_then(|s| fmt::parse_dt(&Value::String(s.clone()))) else { return String::new() };
    if d.date_naive() == chrono::Local::now().date_naive() { d.format("%H:%M").to_string() } else { d.format("%d.%m.%y").to_string() }
}

fn paint_row(ui: &mut egui::Ui, m: &MsgSummary, selected: bool, p: &Palette) -> egui::Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), MAIL_ROW), Sense::click());
    if !ui.is_rect_visible(rect) {
        return resp;
    }
    let bg = if selected {
        p.accent_soft
    } else if resp.hovered() {
        p.surface_alt
    } else {
        egui::Color32::TRANSPARENT
    };
    ui.painter().rect_filled(rect, CornerRadius::same(8), bg);
    let inner = rect.shrink2(Vec2::new(12.0, 8.0));
    let sender = m.from.as_ref().map(Addr::short).unwrap_or_else(|| "(brak nadawcy)".into());
    let date = short_date(&m.date);
    let date_g = ui.painter().layout_no_wrap(date, FontId::proportional(12.0), p.text_faint);
    let date_w = date_g.size().x;
    let top = Rect::from_min_max(inner.min, egui::pos2(inner.max.x - date_w - 8.0, inner.min.y + 20.0));
    let (sender_font, sender_color) = if m.seen { (FontId::proportional(14.0), p.text_muted) } else { (FontId::new(14.0, theme::semibold()), p.text) };
    let mut x = top.min.x;
    if !m.seen {
        ui.painter().circle_filled(egui::pos2(x + 3.0, top.center().y), 3.0, p.accent);
        x += 12.0;
    }
    let sender_painter = ui.painter().with_clip_rect(Rect::from_min_max(egui::pos2(x, top.min.y), top.max));
    sender_painter.text(egui::pos2(x, top.center().y), Align2::LEFT_CENTER, sender, sender_font, sender_color);
    ui.painter().galley(egui::pos2(inner.max.x - date_w, top.min.y + 3.0), date_g, p.text_faint);
    let subject = m.subject.clone().unwrap_or_else(|| "(bez tematu)".into());
    let subject = if m.answered { format!("{}  {subject}", icons::ARROW_BEND_UP_LEFT) } else { subject };
    let sub_rect = Rect::from_min_max(egui::pos2(inner.min.x, inner.min.y + 22.0), inner.max);
    ui.painter().with_clip_rect(sub_rect).text(
        egui::pos2(sub_rect.min.x, sub_rect.center().y),
        Align2::LEFT_CENTER,
        subject,
        FontId::proportional(13.0),
        if m.seen { p.text_faint } else { p.text_muted },
    );
    resp.on_hover_cursor(egui::CursorIcon::PointingHand)
}

impl MailboxPage {
    fn folder_path(&self) -> &'static str {
        FOLDERS[self.folder].0
    }

    fn change_folder(&mut self, idx: usize) {
        self.folder = idx;
        self.list = Remote::default();
        self.close_message();
    }

    fn close_message(&mut self) {
        self.view = View::None;
        self.message = Remote::default();
        self.thread = Remote::default();
        self.orders = Remote::default();
        self.translated = None;
        self.show_translation = false;
        self.reply = None;
    }

    fn open_message(&mut self, ctx: &egui::Context, cx: &Ctx, uid: i64) {
        self.close_message();
        self.compose = None;
        self.view = View::Message(uid);
        let api = cx.api.clone();
        let folder = self.folder_path();
        self.message.request(ctx, move || {
            let r: MessageResp = api.get(&format!("/api/admin/mailbox/{uid}?folder={}", enc(folder)))?;
            Ok(Arc::new(MessageView::new(r.message)))
        });
    }

    fn start_reply(&mut self, mv: &MessageView) {
        let subject = mv.subject.clone();
        let subject = if subject.to_lowercase().starts_with("re:") { subject } else { format!("Re: {subject}") };
        let to = mv.msg.from.as_ref().map(|a| a.address.clone()).unwrap_or_default();
        self.reply = Some(Editor::new(Mode::Reply { uid: mv.msg.uid, folder: self.folder_path().into(), reference: mv.plain.clone() }, to, subject));
    }

    fn start_compose(&mut self) {
        self.close_message();
        self.view = View::Compose;
        self.compose = Some(Editor::new(Mode::New, String::new(), String::new()));
    }

    fn drive(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        // lista: pierwsze ładowanie + odświeżanie co 30 s (strona widoczna, bo ui() jest wołane)
        let stale = self.list.data().is_some() && !self.list.is_loading() && self.list.older_than(30.0);
        if self.list.needs_load() || stale {
            let api = cx.api.clone();
            let folder = self.folder_path();
            self.list.request(ctx, move || {
                let r: ListResp = api.get(&format!("/api/admin/mailbox?folder={}&limit=150", enc(folder)))?;
                Ok(r.messages)
            });
        }
        ctx.request_repaint_after(Duration::from_secs(30));

        // wiadomość otwarta -> oznacz jako przeczytaną + dociągnij rozmowę
        if self.message.just_loaded()
            && let (View::Message(uid), Some(list)) = (self.view, self.list.data_mut())
            && let Some(m) = list.iter_mut().find(|m| m.uid == uid)
        {
            m.seen = true;
        }
        if let View::Message(uid) = self.view
            && self.message.data().is_some()
            && self.thread.needs_load()
        {
            let api = cx.api.clone();
            let folder = self.folder_path();
            self.thread.request(ctx, move || {
                let r: ThreadResp = api.get(&format!("/api/admin/mailbox/{uid}/thread?folder={}", enc(folder)))?;
                Ok(r.messages)
            });
        }

        if self.message.data().is_some() && self.orders.needs_load()
            && let Some(cust) = self.message.data().and_then(|mv| customer_of(&mv.msg)).cloned()
        {
            let api = cx.api.clone();
            self.orders.request(ctx, move || {
                let get = |q: &str| -> Result<OrdersResp, ApiError> {
                    api.get(&format!("/api/admin/orders?view=all&limit={ORDERS_LIMIT}&q={}", enc(q)))
                };
                let email = cust.address.trim().to_lowercase();
                let r = get(&email)?;
                if !r.orders.is_empty() {
                    return Ok(CustomerOrders { query: email, by_name: false, orders: r.orders, has_more: r.has_more });
                }
                // inny adres przy zamówieniu niż w mailu — spróbuj po imieniu i nazwisku (min. 2 słowa)
                let name = cust.name.as_deref().unwrap_or_default().trim().to_string();
                if name.split_whitespace().count() >= 2 {
                    let r = get(&name)?;
                    return Ok(CustomerOrders { query: name, by_name: true, orders: r.orders, has_more: r.has_more });
                }
                Ok(CustomerOrders { query: email, ..Default::default() })
            });
        }

        if let Some(res) = self.translate.poll() {
            match res {
                Ok(t) => {
                    self.translated = Some(t);
                    self.show_translation = true;
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.attachment.poll() {
            match res {
                Ok(Some(path)) => cx.toasts.success(format!("Zapisano {}", path.display())),
                Ok(None) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(Err(e)) = self.browser.poll() {
            cx.toasts.error(e.to_string());
        }
    }

    // --- lewa kolumna: lista ---------------------------------------------------------------

    fn list_pane(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        ui::card_frame(ui).inner_margin(Margin::same(12)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.set_height(ui.available_height());
            ui::search(ui, &mut self.search, "Szukaj nadawcy lub tematu…", ui.available_width() - 24.0);
            ui.add_space(6.0);
            if let Some(err) = self.list.error().map(str::to_string) {
                if ui::error_retry(ui, &err) {
                    self.list.invalidate();
                }
                return;
            }
            let loading = self.list.is_loading();
            let Some(all) = self.list.data() else {
                ui::spinner_row(ui, "Ładowanie wiadomości…");
                return;
            };
            let q = self.search.trim().to_lowercase();
            let filtered: Vec<&MsgSummary> = all
                .iter()
                .filter(|m| {
                    q.is_empty()
                        || m.subject.as_deref().unwrap_or_default().to_lowercase().contains(&q)
                        || m.from.as_ref().is_some_and(|a| a.address.to_lowercase().contains(&q) || a.name.as_deref().unwrap_or_default().to_lowercase().contains(&q))
                })
                .collect();
            let unread = all.iter().filter(|m| !m.seen).count();
            ui.horizontal(|ui| {
                ui::faint(ui, format!("{} wiadomości · {} nieprzeczytanych", fmt::int(filtered.len() as i64), unread));
                if loading {
                    ui.add(egui::Spinner::new().size(12.0));
                }
            });
            ui.add_space(2.0);
            if filtered.is_empty() {
                ui::empty(ui, icons::ENVELOPE_SIMPLE, "Brak wiadomości", if q.is_empty() { "Ten folder jest pusty." } else { "Nic nie pasuje do wyszukiwania." });
                return;
            }
            let selected = if let View::Message(uid) = self.view { Some(uid) } else { None };
            let mut open = None;
            egui::ScrollArea::vertical().id_salt("mail_list").auto_shrink([false, false]).show_rows(ui, MAIL_ROW, filtered.len(), |ui, range| {
                for m in &filtered[range] {
                    if paint_row(ui, m, selected == Some(m.uid), p).clicked() {
                        open = Some(m.uid);
                    }
                }
            });
            if let Some(uid) = open {
                self.open_message(ui.ctx(), cx, uid);
            }
        });
    }

    // --- prawa kolumna: podgląd --------------------------------------------------------------

    fn detail_pane(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        ui::card_frame(ui).inner_margin(Margin::same(16)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.set_height(ui.available_height());
            match self.view {
                View::None => {
                    ui::empty(ui, icons::ENVELOPE_SIMPLE_OPEN, "Wybierz wiadomość z listy", "albo napisz nową („Nowa wiadomość”).");
                }
                View::Compose => {
                    let mut out = Default::default();
                    if let Some(ed) = &mut self.compose {
                        egui::ScrollArea::vertical().id_salt("mail_compose").auto_shrink([false, false]).show(ui, |ui| out = ed.ui(ui, cx));
                    }
                    let out: crate::editor::EditorOut = out;
                    if out.sent || out.cancel {
                        self.compose = None;
                        self.view = View::None;
                        if out.sent && self.folder_path() == "Sent" {
                            self.list.invalidate();
                        }
                    }
                }
                View::Message(uid) => self.message_ui(ui, cx, uid),
            }
        });
    }

    fn message_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, uid: i64) {
        if let Some(err) = self.message.error().map(str::to_string) {
            ui::callout(ui, Tone::Danger, &err);
            if ui::button(ui, icons::ARROW_CLOCKWISE, "Spróbuj ponownie").clicked() {
                self.open_message(ui.ctx(), cx, uid);
            }
            return;
        }
        let Some(mv) = self.message.data().cloned() else {
            ui::spinner_row(ui, "Ładowanie wiadomości…");
            return;
        };
        let p = pal(ui);
        let msg = &mv.msg;
        let mut sent_reply = false;
        let mut cancel_reply = false;
        egui::ScrollArea::vertical().id_salt(("mail_msg", uid)).auto_shrink([false, false]).show(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 10.0;
            ui.add(egui::Label::new(theme::h2(if mv.subject.is_empty() { "(bez tematu)" } else { &mv.subject }).color(p.text)).wrap().selectable(true));
            // wiersz adresu: tekst do zaznaczenia + przycisk kopiujący same adresy e-mail
            let addr_row = |ui: &mut egui::Ui, key: &str, shown: String, emails: String, toasts: &mut _| {
                ui.label(RichText::new(key).color(p.text_muted));
                ui.horizontal(|ui| {
                    ui.add(egui::Label::new(RichText::new(shown).color(p.text)).selectable(true));
                    if !emails.is_empty() && ui::icon_button(ui, icons::COPY, "Kopiuj adres e-mail").clicked() {
                        ui.ctx().copy_text(emails.clone());
                        crate::util::copied_toast(toasts, &emails);
                    }
                });
                ui.end_row();
            };
            ui::kv_grid(ui, "mail_hdr", |ui| {
                let from_addr = msg.from.as_ref().map(|a| a.address.clone()).unwrap_or_default();
                addr_row(ui, "Od", full_opt(&msg.from), from_addr, &mut cx.toasts);
                addr_row(ui, "Do", join_addrs(&msg.to), msg.to.iter().map(|a| a.address.as_str()).collect::<Vec<_>>().join(", "), &mut cx.toasts);
                if !msg.cc.is_empty() {
                    addr_row(ui, "DW", join_addrs(&msg.cc), msg.cc.iter().map(|a| a.address.as_str()).collect::<Vec<_>>().join(", "), &mut cx.toasts);
                }
                let date = msg.date.as_ref().map(|d| fmt::datetime(&Value::String(d.clone()))).unwrap_or_default();
                ui::kv(ui, "Data", RichText::new(date));
            });

            // akcje
            ui.horizontal_wrapped(|ui| {
                if self.reply.is_none() {
                    if ui::button_primary(ui, icons::ARROW_BEND_UP_LEFT, "Odpowiedz").clicked() {
                        self.start_reply(&mv);
                    }
                    if ui::button(ui, icons::SPARKLE, "Odpowiedź AI").on_hover_text("AI napisze szkic odpowiedzi na podstawie maila i zamówień klienta — do przejrzenia przed wysłaniem").clicked() {
                        self.start_reply(&mv);
                        if let Some(ed) = &mut self.reply {
                            ed.start_ai(ui.ctx(), cx);
                        }
                    }
                }
                let translating = self.translate.is_running();
                let label = if translating {
                    "Tłumaczę…"
                } else if self.translated.is_some() {
                    if self.show_translation { "Pokaż oryginał" } else { "Pokaż tłumaczenie" }
                } else {
                    "Przetłumacz na polski"
                };
                if ui.add_enabled_ui(!translating && !mv.plain.trim().is_empty(), |ui| ui::button(ui, icons::TRANSLATE, label)).inner.clicked() {
                    if self.translated.is_some() {
                        self.show_translation = !self.show_translation;
                    } else {
                        let api = cx.api.clone();
                        let body = json!({ "mode": "to-polish", "text": mv.plain });
                        self.translate.start(ui.ctx(), move || {
                            let v: Value = check_ok(api.post("/api/admin/mailbox/translate", &body)?)?;
                            Ok(v["translated"].as_str().unwrap_or_default().to_string())
                        });
                    }
                }
                let body_now = if self.show_translation { self.translated.clone().unwrap_or_else(|| mv.body.clone()) } else { mv.body.clone() };
                if !body_now.trim().is_empty() && ui::button(ui, icons::COPY, "Kopiuj treść").on_hover_text("Kopiuje treść maila do schowka").clicked() {
                    ui.ctx().copy_text(body_now);
                    cx.toasts.success("Skopiowano treść maila");
                }
                if let Some(html) = msg.html.as_deref().filter(|h| !h.trim().is_empty())
                    && ui.add_enabled_ui(!self.browser.is_running(), |ui| ui::button(ui, icons::ARROW_SQUARE_OUT, "Otwórz w przeglądarce")).inner.clicked()
                {
                    open_html(&mut self.browser, ui.ctx(), "poczta", wrap_email_html(html));
                }
            });

            // załączniki
            if !msg.attachments.is_empty() {
                ui.horizontal_wrapped(|ui| {
                    for a in &msg.attachments {
                        let busy = self.attachment.is_running();
                        let name = if a.filename.is_empty() { format!("załącznik-{}", a.index + 1) } else { a.filename.clone() };
                        let label = format!("{name} ({})", fmt::bytes(a.size));
                        if ui.add_enabled_ui(!busy, |ui| ui::button(ui, icons::PAPERCLIP, &label)).inner.on_hover_text("Otwórz w domyślnym programie").clicked() {
                            let (api, folder, index, name) = (cx.api.clone(), self.folder_path(), a.index, name.clone());
                            self.attachment.start(ui.ctx(), move || {
                                let file = api.get_bytes(&format!("/api/admin/mailbox/{uid}/attachment/{index}?folder={}", enc(folder)))?;
                                let ext = file_ext(&name);
                                if !desktop::SAFE_ATTACHMENT_EXT.contains(&ext.as_str()) {
                                    return Err(ApiError::Message(format!("Załącznika .{ext} nie otwieram bezpośrednio (może być niebezpieczny) — użyj „Zapisz jako…”")));
                                }
                                desktop::open_bytes("zalacznik", &ext, &file.bytes).map_err(ApiError::Decode)?;
                                Ok(None)
                            });
                        }
                        if ui.add_enabled_ui(!busy, |ui| ui::icon_button(ui, icons::DOWNLOAD_SIMPLE, "Zapisz jako…")).inner.clicked() {
                            let (api, folder, index, name) = (cx.api.clone(), self.folder_path(), a.index, name.clone());
                            self.attachment.start(ui.ctx(), move || {
                                let file = api.get_bytes(&format!("/api/admin/mailbox/{uid}/attachment/{index}?folder={}", enc(folder)))?;
                                let ext = file_ext(&name);
                                desktop::save_dialog(&name, "Załącznik", &[ext.as_str()], &file.bytes).map_err(ApiError::Decode)
                            });
                        }
                    }
                });
            }
            self.orders_ui(ui, cx, p);
            ui::divider(ui);

            // treść
            let showing_tr = self.show_translation && self.translated.is_some();
            egui::Frame::new().fill(p.surface_alt).corner_radius(CornerRadius::same(8)).inner_margin(Margin::same(12)).show(ui, |ui| {
                ui.set_width(ui.available_width());
                if showing_tr {
                    ui.label(theme::label("Tłumaczenie (AI)").color(p.accent));
                    ui.add(egui::Label::new(RichText::new(self.translated.as_deref().unwrap_or_default()).color(p.text)).wrap().selectable(true));
                } else if mv.body.trim().is_empty() {
                    ui::faint(ui, "(pusta wiadomość)");
                } else {
                    ui.add(egui::Label::new(RichText::new(&mv.body).color(p.text)).wrap().selectable(true));
                }
            });

            // rozmowa
            self.thread_ui(ui, p);

            // odpowiedź
            if let Some(ed) = &mut self.reply {
                let out = ed.ui(ui, cx);
                sent_reply = out.sent;
                cancel_reply = out.cancel;
            }
        });
        if sent_reply || cancel_reply {
            self.reply = None;
        }
        if sent_reply {
            if let Some(list) = self.list.data_mut()
                && let Some(m) = list.iter_mut().find(|m| m.uid == uid)
            {
                m.answered = true;
            }
            self.thread.invalidate(); // nowa odpowiedź jest już w „Wysłane”
        }
    }

    /// Sekcja „Zamówienia klienta” nad treścią maila; klik w numer otwiera szczegóły zamówienia.
    fn orders_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, p: &'static Palette) {
        if let Some(e) = self.orders.error().map(str::to_string) {
            ui::faint(ui, format!("Nie udało się wyszukać zamówień: {e}"));
            return;
        }
        let Some(co) = self.orders.data().cloned() else {
            if self.orders.is_loading() {
                ui::spinner_row(ui, "Szukam zamówień klienta…");
            }
            return;
        };
        if co.orders.is_empty() {
            ui::faint(ui, format!("Brak zamówień dla {}", co.query));
            return;
        }
        egui::Frame::new().fill(p.surface_alt).corner_radius(CornerRadius::same(8)).inner_margin(Margin::same(10)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            let more = if co.has_more { "+" } else { "" };
            let how = if co.by_name { format!("po nazwisku „{}” — sprawdź, czy to ta osoba", co.query) } else { co.query.clone() };
            ui.label(theme::label(format!("Zamówienia klienta ({}{more}) · {how}", co.orders.len())).color(if co.by_name { p.warning } else { p.text_muted }));
            egui::Grid::new("mail_customer_orders").num_columns(5).spacing([14.0, 6.0]).show(ui, |ui| {
                for o in &co.orders {
                    let num = if o.order_number.is_empty() { &o.id } else { &o.order_number };
                    if ui.link(RichText::new(num).family(theme::medium())).on_hover_text("Otwórz zamówienie").clicked() {
                        cx.navigate(Route::OrderDetail(o.id.clone()));
                    }
                    ui.label(RichText::new(fmt::datetime(&Value::from(o.created))).color(p.text_muted));
                    ui.label(RichText::new(fmt::money(o.amount, &o.currency)).color(p.text));
                    let (t, tone) = payment_badge(&o.status);
                    ui::badge(ui, &t, tone);
                    let (t, tone) = fulfillment_badge(&o.fulfillment_status);
                    ui::badge(ui, &t, tone);
                    ui.end_row();
                }
            });
        });
    }

    fn thread_ui(&mut self, ui: &mut egui::Ui, p: &'static Palette) {
        let loading = self.thread.is_loading();
        let Some(list) = self.thread.data() else {
            if loading {
                ui::spinner_row(ui, "Szukam powiązanych wiadomości…");
            }
            return;
        };
        if list.is_empty() {
            return;
        }
        ui.label(theme::label(format!("Rozmowa ({})", list.len())).color(p.text_faint));
        for t in list {
            let out = t.direction == "out";
            let who = if out {
                format!("{}  Twoja wiadomość{}", icons::ARROW_BEND_UP_LEFT, t.to.first().map(|a| format!(" do {}", a.short())).unwrap_or_default())
            } else {
                format!("{}  {}", icons::ENVELOPE_SIMPLE, t.from.as_ref().map(Addr::short).unwrap_or_else(|| "Klient".into()))
            };
            egui::Frame::new()
                .fill(if out { p.accent_soft } else { p.surface_alt })
                .stroke(Stroke::new(1.0, p.border))
                .corner_radius(CornerRadius::same(8))
                .inner_margin(Margin::same(12))
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.horizontal(|ui| {
                        ui.label(RichText::new(who).family(theme::medium()).color(if out { p.accent } else { p.text }));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui::faint(ui, t.date.as_ref().map(|d| fmt::datetime(&Value::String(d.clone()))).unwrap_or_default());
                        });
                    });
                    ui.add_space(4.0);
                    let text = if t.text.trim().is_empty() { "(brak treści)" } else { t.text.trim() };
                    ui.add(egui::Label::new(RichText::new(text).color(p.text)).wrap().selectable(true));
                });
        }
    }
}

impl Page for MailboxPage {
    fn on_enter(&mut self, _route: &Route) {
        self.list.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let ctx = ui.ctx().clone();
        self.drive(&ctx, cx);
        egui::Frame::new().inner_margin(Margin { left: 32, right: 32, top: 28, bottom: 24 }).show(ui, |ui| {
            ui.set_max_width(ui.available_width().min(ui::PAGE_MAX_WIDTH));
            ui.spacing_mut().item_spacing.y = 12.0;
            ui::page_header(ui, "Poczta", "kontakt@kalkmate.pl", |ui| {
                if ui::button_primary(ui, icons::PENCIL_SIMPLE, "Nowa wiadomość").clicked() {
                    self.start_compose();
                }
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież listę").clicked() {
                    self.list.invalidate();
                }
            });
            let mut folder = self.folder;
            let opts: Vec<(usize, &str)> = FOLDERS.iter().enumerate().map(|(i, f)| (i, f.1)).collect();
            if ui::tabs(ui, &mut folder, &opts) {
                self.change_folder(folder);
            }
            StripBuilder::new(ui).size(Size::exact(LIST_WIDTH)).size(Size::exact(12.0)).size(Size::remainder()).horizontal(|mut strip| {
                strip.cell(|ui| self.list_pane(ui, cx));
                strip.empty();
                strip.cell(|ui| self.detail_pane(ui, cx));
            });
        });
    }
}
