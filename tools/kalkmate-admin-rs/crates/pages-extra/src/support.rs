//! Czat klientów — odpowiednik `/admin/support` w panelu WWW (website/src/app/admin/support).
//!
//! Rozmowy klientów z asystentem AI na stronie (SupportWidget).
//! API: `GET /api/admin/support` (lista, odświeżana co 30 s), `GET /api/admin/support/{id}`
//! (rozmowa + przebieg wizyty; serwer oznacza ją jako przeczytaną), `DELETE /api/admin/support/{id}`.

use std::time::Duration;

use egui_extras::{Size, StripBuilder};
use kalkmate_core::egui::{self, Align, Align2, CornerRadius, FontId, Layout, Margin, Rect, RichText, Sense, Vec2};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::Value;
use kalkmate_core::theme::{self, pal, Palette};
use kalkmate_core::{desktop, enc, fmt, icons, ui, Action, ApiError, Ctx, Page, Remote, Route, Tone};

const LIST_WIDTH: f32 = 360.0;
const ROW_H: f32 = 72.0;
/// Poniżej tej szerokości pokazujemy albo listę, albo rozmowę (jak w WWW na telefonie).
const NARROW: f32 = 900.0;
const CLARITY_URL: &str = "https://clarity.microsoft.com/projects/view/xnarb47w07/impressions";

// --- dane z API ---------------------------------------------------------------------------------

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Chat {
    id: String,
    email: String,
    lang: String,
    created_at: String,
    last_message_at: String,
    first_page: Option<String>,
    tracking_consent: bool,
    user_messages: i64,
    admin_read_at: Option<String>,
    last_message: Option<String>,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct ChatList {
    chats: Vec<Chat>,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct JourneyEntry {
    t: Value,
    kind: String,
    path: String,
    section: Option<String>,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct ChatDetail {
    id: String,
    email: String,
    lang: String,
    created_at: String,
    first_page: Option<String>,
    user_agent: Option<String>,
    tracking_consent: bool,
    journey: Vec<JourneyEntry>,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Message {
    id: i64,
    role: String,
    content: String,
    page: Option<String>,
    created_at: String,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct DetailResp {
    chat: ChatDetail,
    messages: Vec<Message>,
}

// --- strona -----------------------------------------------------------------------------------------

#[derive(Default)]
pub struct SupportPage {
    list: Remote<ChatList>,
    detail: Remote<DetailResp>,
    selected: Option<String>,
    search: String,
    delete: Action<String>,
    confirm: ui::Confirm,
    /// Id rozmów, które otworzyliśmy w tej sesji — lista ma je od razu jako przeczytane,
    /// zanim wróci świeża lista z serwera.
    read_local: Vec<String>,
    /// „Spróbuj ponownie” przy błędzie wczytania rozmowy.
    retry: bool,
}

fn dt_str(s: &str) -> String {
    fmt::datetime(&Value::String(s.to_string()))
}

fn short_when(s: &str) -> String {
    let Some(d) = fmt::parse_dt(&Value::String(s.to_string())) else { return String::new() };
    let now = fmt::parse_dt(&Value::from(now_ms())).unwrap_or(d);
    if d.date_naive() == now.date_naive() { d.format("%H:%M").to_string() } else { d.format("%d.%m.%y").to_string() }
}

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn time_of(v: &Value) -> String {
    fmt::parse_dt(v).map(|d| d.format("%H:%M:%S").to_string()).unwrap_or_else(|| "—".into())
}

fn is_unread(c: &Chat, read_local: &[String]) -> bool {
    c.admin_read_at.is_none() && !read_local.contains(&c.id)
}

fn paint_row(ui: &mut egui::Ui, c: &Chat, unread: bool, selected: bool, p: &Palette) -> egui::Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), ROW_H), Sense::click());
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
    let when = short_when(&c.last_message_at);
    let when_g = ui.painter().layout_no_wrap(when, FontId::proportional(12.0), p.text_faint);
    let when_w = when_g.size().x;
    let top = Rect::from_min_max(inner.min, egui::pos2(inner.max.x - when_w - 8.0, inner.min.y + 20.0));
    let mut x = top.min.x;
    if unread {
        ui.painter().circle_filled(egui::pos2(x + 3.0, top.center().y), 3.0, p.accent);
        x += 12.0;
    }
    let (font, color) = if unread { (FontId::new(14.0, theme::semibold()), p.text) } else { (FontId::proportional(14.0), p.text_muted) };
    ui.painter()
        .with_clip_rect(Rect::from_min_max(egui::pos2(x, top.min.y), top.max))
        .text(egui::pos2(x, top.center().y), Align2::LEFT_CENTER, &c.email, font, color);
    ui.painter().galley(egui::pos2(inner.max.x - when_w, top.min.y + 3.0), when_g, p.text_faint);

    let line = |y: f32| Rect::from_min_max(egui::pos2(inner.min.x, inner.min.y + y), egui::pos2(inner.max.x, inner.min.y + y + 18.0));
    let last = c.last_message.clone().unwrap_or_else(|| "—".into()).replace('\n', " ");
    let r2 = line(22.0);
    ui.painter().with_clip_rect(r2).text(
        egui::pos2(r2.min.x, r2.center().y),
        Align2::LEFT_CENTER,
        last,
        FontId::proportional(13.0),
        if unread { p.text_muted } else { p.text_faint },
    );
    let mut meta = format!("{} · {} wiad.", c.lang.to_uppercase(), c.user_messages);
    if c.tracking_consent {
        meta.push_str(" · przebieg wizyty");
    }
    let r3 = line(42.0);
    ui.painter().with_clip_rect(r3).text(egui::pos2(r3.min.x, r3.center().y), Align2::LEFT_CENTER, meta, FontId::proportional(11.5), p.text_faint);
    resp.on_hover_cursor(egui::CursorIcon::PointingHand)
}

/// Adres do `mailto:` — tylko znaki bezpieczne, reszta zakodowana (adres pochodzi od klienta).
fn mailto(email: &str) -> String {
    let subject = "KalkMate — odpowiedź na Twoje pytanie z czatu";
    format!("mailto:{}?subject={}", enc(email), enc(subject))
}

impl SupportPage {
    fn drive(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        // lista: pierwsze ładowanie + auto-odświeżanie co 30 s (ui() woła się tylko na widocznej stronie)
        let stale = self.list.data().is_some() && !self.list.is_loading() && self.list.older_than(30.0);
        if self.list.needs_load() || stale {
            let api = cx.api.clone();
            self.list.request(ctx, move || api.get::<ChatList>("/api/admin/support"));
        }
        ctx.request_repaint_after(Duration::from_secs(30));
        if let Some(err) = self.list.poll_error() {
            cx.toasts.error(format!("Czat klientów: {err}"));
        }

        // otwarta rozmowa też dociąga nowe wiadomości co 30 s
        if let Some(id) = self.selected.clone()
            && self.detail.data().is_some()
            && !self.detail.is_loading()
            && self.detail.older_than(30.0)
        {
            self.load_detail(ctx, cx, &id);
        }
        if let Some(err) = self.detail.poll_error() {
            cx.toasts.error(format!("Nie udało się wczytać rozmowy: {err}"));
        }

        if let Some(res) = self.delete.poll() {
            match res {
                Ok(_) => {
                    cx.toasts.success("Rozmowa usunięta");
                    self.selected = None;
                    self.detail = Remote::default();
                    self.list.invalidate();
                }
                Err(e) => cx.toasts.error(format!("Nie udało się usunąć: {e}")),
            }
        }
        if let Some(true) = self.confirm.show(ctx) {
            let id = self.confirm.tag.clone();
            let api = cx.api.clone();
            self.delete.start(ctx, move || {
                let v: Value = api.delete(&format!("/api/admin/support/{}", enc(&id)))?;
                if v.get("ok").and_then(Value::as_bool) == Some(false) {
                    let message = v.get("error").and_then(Value::as_str).unwrap_or("Nie ma takiej rozmowy.").to_string();
                    return Err(ApiError::Http { status: 200, message });
                }
                Ok(id)
            });
        }
    }

    fn load_detail(&mut self, ctx: &egui::Context, cx: &Ctx, id: &str) {
        let api = cx.api.clone();
        let id = id.to_string();
        self.detail.request(ctx, move || {
            let v: Value = api.get(&format!("/api/admin/support/{}", enc(&id)))?;
            if v.get("ok").and_then(Value::as_bool) == Some(false) {
                let message = v.get("error").and_then(Value::as_str).unwrap_or("Błąd").to_string();
                return Err(ApiError::Http { status: 200, message });
            }
            kalkmate_core::serde_json::from_value::<DetailResp>(v).map_err(|e| ApiError::Decode(e.to_string()))
        });
    }

    fn open_chat(&mut self, ctx: &egui::Context, cx: &Ctx, id: &str) {
        self.selected = Some(id.to_string());
        self.detail = Remote::default();
        if !self.read_local.iter().any(|x| x == id) {
            self.read_local.push(id.to_string());
        }
        self.load_detail(ctx, cx, id);
    }

    // --- lista -----------------------------------------------------------------------------------

    fn list_pane(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        ui::card_frame(ui).inner_margin(Margin::same(10)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.set_height(ui.available_height());
            if let Some(err) = self.list.error().map(str::to_string)
                && self.list.data().is_none()
            {
                if ui::error_retry(ui, &err) {
                    self.list.invalidate();
                }
                return;
            }
            let loading = self.list.is_loading();
            let Some(all) = self.list.data().map(|l| l.chats.clone()) else {
                ui::spinner_row(ui, "Ładowanie rozmów…");
                return;
            };
            let q = self.search.trim().to_lowercase();
            let filtered: Vec<&Chat> = all
                .iter()
                .filter(|c| q.is_empty() || c.email.to_lowercase().contains(&q) || c.last_message.as_deref().unwrap_or_default().to_lowercase().contains(&q))
                .collect();
            ui.horizontal(|ui| {
                ui::faint(ui, format!("{} rozmów", filtered.len()));
                if loading {
                    ui.add(egui::Spinner::new().size(12.0));
                }
            });
            ui.add_space(2.0);
            if filtered.is_empty() {
                ui::empty(ui, icons::CHATS, "Brak rozmów", if q.is_empty() { "Nikt jeszcze nie pisał na czacie." } else { "Nic nie pasuje do wyszukiwania." });
                return;
            }
            let mut open = None;
            egui::ScrollArea::vertical().id_salt("support_list").auto_shrink([false, false]).show_rows(ui, ROW_H, filtered.len(), |ui, range| {
                for c in &filtered[range] {
                    let unread = is_unread(c, &self.read_local);
                    if paint_row(ui, c, unread, self.selected.as_deref() == Some(c.id.as_str()), p).clicked() {
                        open = Some(c.id.clone());
                    }
                }
            });
            if let Some(id) = open {
                self.open_chat(ui.ctx(), cx, &id);
            }
        });
    }

    // --- rozmowa ---------------------------------------------------------------------------------

    fn detail_pane(&mut self, ui: &mut egui::Ui, narrow: bool) {
        ui::card_frame(ui).inner_margin(Margin::same(16)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.set_height(ui.available_height());
            if self.selected.is_none() {
                ui::empty(ui, icons::CHAT_CIRCLE_TEXT, "Wybierz rozmowę z listy", "");
                return;
            }
            if let Some(err) = self.detail.error().map(str::to_string)
                && self.detail.data().is_none()
            {
                if narrow && ui::button(ui, icons::ARROW_LEFT, "Lista").clicked() {
                    self.selected = None;
                    return;
                }
                ui::callout(ui, Tone::Danger, &err);
                if ui::button(ui, icons::ARROW_CLOCKWISE, "Spróbuj ponownie").clicked() {
                    self.retry = true;
                }
                return;
            }
            let Some(d) = self.detail.data().cloned() else {
                ui::spinner_row(ui, "Ładowanie rozmowy…");
                return;
            };
            self.detail_body(ui, &d, narrow);
        });
    }

    fn detail_body(&mut self, ui: &mut egui::Ui, d: &DetailResp, narrow: bool) {
        let p = pal(ui);
        let chat = &d.chat;
        egui::ScrollArea::vertical().id_salt(("support_detail", &chat.id)).auto_shrink([false, false]).show(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 10.0;
            ui.horizontal_wrapped(|ui| {
                if narrow && ui::button(ui, icons::ARROW_LEFT, "Lista").clicked() {
                    self.selected = None;
                }
                ui.label(theme::h2(&chat.email).color(p.text));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if ui::button_danger(ui, icons::TRASH, "Usuń").on_hover_text("Usuwa całą rozmowę (np. na prośbę klienta o usunięcie danych)").clicked() {
                        self.confirm.open(
                            "Usunąć rozmowę?",
                            "Cała rozmowa zostanie trwale usunięta (np. na prośbę klienta o usunięcie danych). Tej operacji nie można cofnąć.",
                            "Usuń",
                            true,
                            chat.id.clone(),
                        );
                    }
                    if ui::button_primary(ui, icons::ENVELOPE_SIMPLE, "Odpisz mailem").clicked() {
                        desktop::open_url(&mailto(&chat.email));
                    }
                });
            });
            let mut meta = format!(
                "Start: {} · język {} · pierwsza strona {}",
                dt_str(&chat.created_at),
                chat.lang.to_uppercase(),
                chat.first_page.as_deref().unwrap_or("—")
            );
            if let Some(ua) = chat.user_agent.as_deref().filter(|u| !u.is_empty()) {
                meta.push_str(" · ");
                meta.extend(ua.chars().take(90));
            }
            ui::faint(ui, meta);
            ui.add_space(4.0);

            if d.messages.is_empty() {
                ui::muted(ui, "Klient otworzył czat, ale nic nie napisał.");
            }
            for m in &d.messages {
                bubble(ui, m, p);
            }

            ui.add_space(6.0);
            ui::divider(ui);
            ui.label(theme::strong("Przebieg wizyty").color(p.text));
            if !chat.tracking_consent {
                ui::muted(ui, "Klient nie zgodził się na cookies analityczne — przebieg wizyty nie jest zbierany.");
                return;
            }
            if chat.journey.is_empty() {
                ui::muted(ui, "Brak zapisanych odsłon.");
            }
            egui::Grid::new(("journey", &chat.id)).num_columns(2).spacing([14.0, 4.0]).show(ui, |ui| {
                for e in &chat.journey {
                    ui.label(theme::mono(time_of(&e.t)).color(p.text_faint));
                    let what = if e.kind == "page" {
                        format!("strona {}", e.path)
                    } else {
                        format!("sekcja #{}", e.section.as_deref().unwrap_or_default())
                    };
                    ui.label(theme::mono(what).color(p.text_muted));
                    ui.end_row();
                }
            });
            ui.add_space(4.0);
            ui.horizontal_wrapped(|ui| {
                ui::faint(ui, "Nagranie sesji: Microsoft Clarity, filtr „Custom tags” → support_chat =");
                ui.label(theme::mono(&chat.id).color(p.text_muted));
                if ui::icon_button(ui, icons::COPY, "Kopiuj id rozmowy").clicked() {
                    ui.ctx().copy_text(chat.id.clone());
                }
                if ui::button_ghost(ui, icons::ARROW_SQUARE_OUT, "Otwórz Clarity").clicked() {
                    desktop::open_url(CLARITY_URL);
                }
            });
        });
    }
}

/// Dymek wiadomości: klient po prawej (akcent), AI po lewej.
/// Szerokość liczymy z rozłożonego tekstu, żeby krótkie wiadomości nie rozciągały dymka.
fn bubble(ui: &mut egui::Ui, m: &Message, p: &Palette) {
    let user = m.role == "user";
    let max_w = (ui.available_width() * 0.85).max(200.0) - 24.0;
    let mut meta = format!("{} · {}", if user { "Klient" } else { "AI" }, dt_str(&m.created_at));
    if let Some(page) = m.page.as_deref().filter(|s| !s.is_empty()) {
        meta.push_str(" · ");
        meta.push_str(page);
    }
    let body = egui::TextStyle::Body.resolve(ui.style());
    let small = egui::TextStyle::Small.resolve(ui.style());
    let text_w = ui.painter().layout(m.content.clone(), body, p.text, max_w).size().x;
    let meta_w = ui.painter().layout_no_wrap(meta.clone(), small, p.text_faint).size().x;
    let width = text_w.max(meta_w).min(max_w) + 1.0;
    let layout = if user { Layout::right_to_left(Align::Min) } else { Layout::left_to_right(Align::Min) };
    ui.with_layout(layout, |ui| {
        egui::Frame::new()
            .fill(if user { p.accent_soft } else { p.surface_alt })
            .corner_radius(CornerRadius::same(10))
            .inner_margin(Margin::symmetric(12, 8))
            .show(ui, |ui| {
                ui.set_width(width);
                // układ rodzica (prawo-lewo) nie może wpływać na wnętrze dymka
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 4.0;
                    ui.add(egui::Label::new(RichText::new(&m.content).color(p.text)).wrap());
                    ui::faint(ui, meta);
                });
            });
    });
}

impl Page for SupportPage {
    fn on_enter(&mut self, _route: &Route) {
        self.list.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let ctx = ui.ctx().clone();
        self.drive(&ctx, cx);
        if std::mem::take(&mut self.retry)
            && let Some(id) = self.selected.clone()
        {
            self.open_chat(&ctx, cx, &id);
        }
        let unread = self.list.data().map(|l| l.chats.iter().filter(|c| is_unread(c, &self.read_local)).count()).unwrap_or(0);
        let total = self.list.data().map(|l| l.chats.len()).unwrap_or(0);

        egui::Frame::new().inner_margin(Margin { left: 32, right: 32, top: 28, bottom: 24 }).show(ui, |ui| {
            ui.set_max_width(ui.available_width().min(ui::PAGE_MAX_WIDTH));
            ui.spacing_mut().item_spacing.y = 12.0;
            let mut sub = format!("Rozmowy z asystentem AI na stronie · {total} rozmów");
            if unread > 0 {
                sub.push_str(&format!(" · {unread} nowych"));
            }
            sub.push_str(" · usuwane automatycznie po 12 mies. od ostatniej wiadomości");
            ui::page_header(ui, "Czat klientów", &sub, |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież listę").clicked() {
                    self.list.invalidate();
                }
                ui::search(ui, &mut self.search, "Szukaj e-maila / treści", 240.0);
            });
            let narrow = ui.available_width() < NARROW;
            if narrow {
                if self.selected.is_some() {
                    self.detail_pane(ui, true);
                } else {
                    self.list_pane(ui, cx);
                }
            } else {
                StripBuilder::new(ui).size(Size::exact(LIST_WIDTH)).size(Size::exact(12.0)).size(Size::remainder()).horizontal(|mut strip| {
                    strip.cell(|ui| self.list_pane(ui, cx));
                    strip.empty();
                    strip.cell(|ui| self.detail_pane(ui, false));
                });
            }
        });
    }
}
