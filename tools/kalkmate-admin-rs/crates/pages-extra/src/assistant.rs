//! Asystent AI — odpowiednik `/admin/asystent` w panelu WWW (website/src/app/admin/asystent).
//!
//! Czat z bazą wiedzy KalkMate do odpowiadania na maile z adresów spoza panelu Poczta.
//! API: `POST /api/admin/assistant` z `{messages:[{role,content}]}` → `{ok, reply, lookups}`.
//! Serwer niczego nie wysyła ani nie zmienia — tylko dociąga dane (zamówienie, konto, kalkulator)
//! i pyta model. Historia rozmowy żyje w pamięci i jest zapisywana w pliku
//! `assistant-history.json` w katalogu ustawień aplikacji (jak localStorage w WWW).

use egui_extras::{Size, StripBuilder};
use kalkmate_core::egui::{self, text::LayoutJob, Align, CornerRadius, FontId, Key, Layout, Margin, Modifiers, RichText, Stroke, TextFormat};
use kalkmate_core::serde::{Deserialize, Serialize};
use kalkmate_core::serde_json::{self, json, Value};
use kalkmate_core::theme::{self, pal, Palette};
use kalkmate_core::{desktop, icons, ui, Action, ApiError, Ctx, Page, Remote, Route, Tone};

const HISTORY_FILE: &str = "assistant-history.json";
/// Tyle ostatnich wiadomości zapisujemy w pliku (jak w WWW).
const KEEP: usize = 40;

const STARTERS: [(&str, &str); 4] = [
    ("Odpisz na maila", "Napisz odpowiedź na tego maila:\n\n"),
    ("Status zamówienia", "Co się dzieje z zamówieniem "),
    ("Wysyłka za granicę", "Ile kosztuje i ile trwa wysyłka do Niemiec?"),
    ("Tokeny", "Jak działają tokeny i ile kosztuje doładowanie?"),
];

// --- dane --------------------------------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Lookup {
    /// "order" | "account" | "device" | "missing"
    kind: String,
    label: String,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Msg {
    /// "user" | "assistant"
    role: String,
    content: String,
    lookups: Vec<Lookup>,
    error: bool,
}

#[derive(Deserialize, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Reply {
    reply: String,
    lookups: Vec<Lookup>,
}

fn history_path() -> std::path::PathBuf {
    desktop::config_dir().join(HISTORY_FILE)
}

/// Szkic odpowiedzi model zwraca między liniami `---` — wyciągamy go, żeby „Kopiuj odpowiedź”
/// brało sam mail, bez uwag. Zwraca (przed, szkic, po).
fn split_draft(text: &str) -> (String, Option<String>, String) {
    let lines: Vec<&str> = text.lines().collect();
    let is_sep = |l: &&str| l.trim() == "---";
    if let Some(a) = lines.iter().position(is_sep)
        && let Some(off) = lines[a + 1..].iter().position(is_sep)
    {
        let b = a + 1 + off;
        let draft = lines[a + 1..b].join("\n").trim().to_string();
        if !draft.is_empty() {
            return (lines[..a].join("\n").trim().to_string(), Some(draft), lines[b + 1..].join("\n").trim().to_string());
        }
    }
    (text.to_string(), None, String::new())
}

/// Tekst z `**pogrubieniami**` (model je lubi) — bez pełnego Markdown, reszta zwykły tekst.
fn rich_job(ui: &egui::Ui, text: &str, color: egui::Color32, width: f32) -> LayoutJob {
    let font = FontId::proportional(14.0);
    let bold = FontId::new(14.0, theme::semibold());
    let mut job = LayoutJob::default();
    job.wrap.max_width = width;
    let mut rest = text;
    let mut is_bold = false;
    // parzyste fragmenty = zwykłe, nieparzyste = między ** **; niedomknięte ** zostaje dosłownie
    while !rest.is_empty() {
        match rest.find("**") {
            Some(i) if is_bold && rest[..i].contains('\n') => {
                // `**` bez pary w tej linii — traktuj jak zwykły tekst
                job.append(&rest[..i + 2], 0.0, TextFormat::simple(font.clone(), color));
                rest = &rest[i + 2..];
                is_bold = false;
            }
            Some(i) => {
                let font_now = if is_bold { bold.clone() } else { font.clone() };
                job.append(&rest[..i], 0.0, TextFormat::simple(font_now, color));
                rest = &rest[i + 2..];
                is_bold = !is_bold;
            }
            None => {
                let font_now = if is_bold { FontId::proportional(14.0) } else { font.clone() };
                let prefix = if is_bold { "**" } else { "" };
                job.append(&format!("{prefix}{rest}"), 0.0, TextFormat::simple(font_now, color));
                break;
            }
        }
    }
    let _ = ui;
    job
}

fn lookup_chip(ui: &mut egui::Ui, l: &Lookup) {
    let (tone, prefix) = match l.kind.as_str() {
        "order" => (Tone::Success, "Zamówienie"),
        "account" => (Tone::Info, "Konto"),
        "device" => (Tone::Accent, "Kalkulator"),
        _ => (Tone::Warning, "Brak w bazie:"),
    };
    ui::badge(ui, &format!("{prefix} {}", l.label), tone);
}

// --- strona ------------------------------------------------------------------------------------

#[derive(Default)]
pub struct AssistantPage {
    messages: Vec<Msg>,
    input: String,
    ask: Action<Reply>,
    /// Wczytanie historii z pliku (raz, przy pierwszym wyświetleniu).
    history: Remote<Vec<Msg>>,
    save: Action<()>,
    dirty: bool,
    scroll_down: bool,
    focus_input: bool,
    cursor_end: bool,
}

impl AssistantPage {
    fn send(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let content = self.input.trim().to_string();
        if content.is_empty() || self.ask.is_running() {
            return;
        }
        self.messages.push(Msg { role: "user".into(), content, ..Default::default() });
        self.input.clear();
        self.dirty = true;
        self.scroll_down = true;
        self.focus_input = true;
        // Błędne odpowiedzi nie idą do modelu jako historia.
        let payload: Vec<Value> = self
            .messages
            .iter()
            .filter(|m| !m.error)
            .map(|m| json!({ "role": m.role, "content": m.content }))
            .collect();
        let api = cx.api.clone();
        self.ask.start(ctx, move || {
            let v: Value = api.post("/api/admin/assistant", &json!({ "messages": payload }))?;
            if v.get("ok").and_then(Value::as_bool) == Some(false) {
                let message = v.get("error").and_then(Value::as_str).unwrap_or("Błąd serwera").to_string();
                return Err(ApiError::Http { status: 200, message });
            }
            serde_json::from_value::<Reply>(v).map_err(|e| ApiError::Decode(e.to_string()))
        });
    }

    fn drive(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        if self.history.needs_load() {
            self.history.request(ctx, || {
                let list = std::fs::read_to_string(history_path())
                    .ok()
                    .and_then(|s| serde_json::from_str::<Vec<Msg>>(&s).ok())
                    .unwrap_or_default();
                Ok(list)
            });
        }
        if self.history.just_loaded()
            && self.messages.is_empty()
            && let Some(h) = self.history.take()
        {
            self.messages = h;
            self.scroll_down = true;
        }
        if let Some(res) = self.ask.poll() {
            match res {
                Ok(r) => self.messages.push(Msg { role: "assistant".into(), content: r.reply, lookups: r.lookups, error: false }),
                Err(e) => self.messages.push(Msg { role: "assistant".into(), content: format!("Błąd: {e}"), error: true, ..Default::default() }),
            }
            self.dirty = true;
            self.scroll_down = true;
            self.focus_input = true;
        }
        // zapis historii w tle (pojedynczy zapis naraz; brudny stan dopisze się następnym)
        if let Some(Err(e)) = self.save.poll() {
            cx.toasts.error(format!("Nie udało się zapisać historii asystenta: {e}"));
        }
        if self.dirty && !self.save.is_running() {
            self.dirty = false;
            let skip = self.messages.len().saturating_sub(KEEP);
            let snapshot: Vec<Msg> = self.messages[skip..].to_vec();
            self.save.start(ctx, move || {
                let path = history_path();
                if snapshot.is_empty() {
                    let _ = std::fs::remove_file(&path);
                    return Ok(());
                }
                if let Some(dir) = path.parent() {
                    std::fs::create_dir_all(dir).map_err(|e| ApiError::Message(e.to_string()))?;
                }
                let json = serde_json::to_string(&snapshot).map_err(|e| ApiError::Message(e.to_string()))?;
                std::fs::write(&path, json).map_err(|e| ApiError::Message(e.to_string()))
            });
        }
    }

    fn new_conversation(&mut self) {
        self.messages.clear();
        self.dirty = true;
    }
}

impl Page for AssistantPage {
    fn on_enter(&mut self, _route: &Route) {
        self.focus_input = true;
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let ctx = ui.ctx().clone();
        self.drive(&ctx, cx);
        let mut copy: Option<String> = None;
        let mut starter: Option<&str> = None;
        let mut reset = false;
        let mut send = false;

        egui::Frame::new().inner_margin(Margin { left: 32, right: 32, top: 28, bottom: 24 }).show(ui, |ui| {
            ui.set_max_width(ui.available_width().min(960.0));
            ui.spacing_mut().item_spacing.y = 12.0;
            ui::page_header(
                ui,
                "Asystent AI",
                "Wklej maila klienta albo zapytaj o KalkMate — e-maile, numery KM-… i Device ID są sprawdzane w bazie.",
                |ui| {
                    if !self.messages.is_empty() && ui.add_enabled_ui(!self.ask.is_running(), |ui| ui::button(ui, icons::PLUS, "Nowa rozmowa")).inner.clicked() {
                        reset = true;
                    }
                },
            );

            let rows = self.input.lines().count().clamp(2, 10) as f32;
            let input_h = rows * 19.0 + 34.0;
            StripBuilder::new(ui).size(Size::remainder()).size(Size::exact(12.0)).size(Size::exact(input_h)).vertical(|mut strip| {
                strip.cell(|ui| {
                    ui::card_frame(ui).inner_margin(Margin::same(16)).show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        ui.set_height(ui.available_height());
                        self.chat_area(ui, &mut copy, &mut starter);
                    });
                });
                strip.empty();
                strip.cell(|ui| send = self.input_row(ui));
            });
        });

        if let Some(s) = starter {
            self.input = s.to_string();
            self.focus_input = true;
            self.cursor_end = true;
        }
        if let Some(t) = copy {
            ctx.copy_text(t);
            cx.toasts.success("Skopiowano do schowka");
        }
        if reset {
            self.new_conversation();
        }
        if send {
            self.send(&ctx, cx);
        }
    }
}

impl AssistantPage {
    fn chat_area(&mut self, ui: &mut egui::Ui, copy: &mut Option<String>, starter: &mut Option<&'static str>) {
        let p = pal(ui);
        let scroll_down = std::mem::take(&mut self.scroll_down);
        egui::ScrollArea::vertical().id_salt("assistant_chat").auto_shrink([false, false]).stick_to_bottom(true).show(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 14.0;
            if self.messages.is_empty() && !self.ask.is_running() {
                ui.vertical_centered(|ui| {
                    ui.add_space(ui.available_height().min(400.0) * 0.18);
                    ui.label(RichText::new(icons::ROBOT).size(34.0).color(p.accent));
                    ui.label(theme::h2("W czym pomóc?").color(p.text));
                    ui.add(egui::Label::new(
                        RichText::new("Wklej całego maila razem z adresem nadawcy — dostaniesz gotową odpowiedź w języku klienta, opartą na prawdziwych danych z zamówień.")
                            .color(p.text_muted),
                    ));
                    ui.add_space(6.0);
                    ui.horizontal_wrapped(|ui| {
                        for (label, text) in STARTERS {
                            if ui::button(ui, "", label).clicked() {
                                *starter = Some(text);
                            }
                        }
                    });
                });
            }
            for m in &self.messages {
                if m.role == "user" {
                    user_bubble(ui, m, p);
                } else {
                    assistant_bubble(ui, m, p, copy);
                }
            }
            if self.ask.is_running() {
                ui.horizontal(|ui| {
                    ui.add(egui::Spinner::new().size(16.0));
                    ui::muted(ui, "Asystent sprawdza dane i pisze odpowiedź…");
                });
            }
            let end = ui.allocate_space(egui::vec2(1.0, 1.0)).1;
            if scroll_down {
                ui.scroll_to_rect(end, Some(Align::BOTTOM));
            }
        });
    }

    /// Pole wpisywania + „Wyślij”. Zwraca `true`, gdy trzeba wysłać.
    fn input_row(&mut self, ui: &mut egui::Ui) -> bool {
        let p = pal(ui);
        let id = egui::Id::unique("assistant_input");
        let mut send = false;
        let busy = self.ask.is_running();
        // Enter = wyślij, Shift+Enter = nowa linia (konsumujemy zanim zobaczy go TextEdit)
        if ui.memory(|m| m.has_focus(id)) && ui.input_mut(|i| i.consume_key(Modifiers::NONE, Key::Enter)) {
            send = true;
        }
        ui.horizontal_top(|ui| {
            let btn_w = 96.0;
            let w = (ui.available_width() - btn_w - ui.spacing().item_spacing.x).max(200.0);
            egui::Frame::new()
                .fill(p.surface)
                .stroke(Stroke::new(1.0, p.border_strong))
                .corner_radius(CornerRadius::same(10))
                .inner_margin(Margin::symmetric(10, 8))
                .show(ui, |ui| {
                    ui.set_width(w - 20.0);
                    let rows = self.input.lines().count().clamp(2, 10);
                    let out = egui::TextEdit::multiline(&mut self.input)
                        .id(id)
                        .frame(egui::Frame::NONE)
                        .desired_rows(rows)
                        .desired_width(f32::INFINITY)
                        .hint_text("Wklej maila albo zadaj pytanie… (Enter = wyślij, Shift+Enter = nowa linia)")
                        .show(ui);
                    if self.cursor_end {
                        self.cursor_end = false;
                        let mut st = out.state.clone();
                        let end = egui::text::CCursor::new(self.input.chars().count());
                        st.cursor.set_char_range(Some(egui::text::CCursorRange::one(end)));
                        st.store(ui.ctx(), id);
                    }
                });
            ui.with_layout(Layout::top_down(Align::Min), |ui| {
                ui.add_enabled_ui(!busy && !self.input.trim().is_empty(), |ui| {
                    if ui::button_primary(ui, icons::PAPER_PLANE_TILT, "Wyślij").clicked() {
                        send = true;
                    }
                });
            });
        });
        if self.focus_input {
            self.focus_input = false;
            ui.memory_mut(|m| m.request_focus(id));
        }
        send
    }
}

fn user_bubble(ui: &mut egui::Ui, m: &Msg, p: &Palette) {
    let max_w = (ui.available_width() * 0.85).max(240.0);
    ui.with_layout(Layout::right_to_left(Align::Min), |ui| {
        egui::Frame::new()
            .fill(p.accent_soft)
            .stroke(Stroke::new(1.0, p.border))
            .corner_radius(CornerRadius::same(12))
            .inner_margin(Margin::symmetric(14, 10))
            .show(ui, |ui| {
                ui.set_max_width(max_w);
                let label = egui::Label::new(RichText::new(&m.content).color(p.text)).wrap();
                // wklejone maile bywają długie — przewijany podgląd jak max-h-80 w WWW
                if m.content.lines().count() > 14 || m.content.len() > 1500 {
                    egui::ScrollArea::vertical()
                        .max_height(320.0)
                        .id_salt(("user_msg", m.content.len(), m.content.chars().take(24).collect::<String>()))
                        .show(ui, |ui| ui.add(label));
                } else {
                    ui.add(label);
                }
            });
    });
}

fn assistant_bubble(ui: &mut egui::Ui, m: &Msg, p: &Palette, copy: &mut Option<String>) {
    let max_w = (ui.available_width() * 0.88).max(240.0);
    ui.with_layout(Layout::left_to_right(Align::Min), |ui| {
        ui.vertical(|ui| {
            ui.set_max_width(max_w);
            ui.spacing_mut().item_spacing.y = 8.0;
            let (fill, stroke, fg) = if m.error { (p.danger_soft, p.danger, p.danger) } else { (p.surface_alt, p.border, p.text) };
            egui::Frame::new()
                .fill(fill)
                .stroke(Stroke::new(1.0, stroke))
                .corner_radius(CornerRadius::same(12))
                .inner_margin(Margin::symmetric(14, 10))
                .show(ui, |ui| {
                    let inner_w = max_w - 30.0;
                    ui.set_max_width(inner_w);
                    if m.error {
                        ui.add(egui::Label::new(RichText::new(&m.content).color(fg)).wrap());
                        return;
                    }
                    let (before, draft, after) = split_draft(&m.content);
                    if !before.is_empty() {
                        ui.label(rich_job(ui, &before, fg, inner_w));
                    }
                    if let Some(d) = &draft {
                        egui::Frame::new()
                            .fill(p.surface)
                            .stroke(Stroke::new(1.0, p.accent))
                            .corner_radius(CornerRadius::same(10))
                            .inner_margin(Margin::same(12))
                            .show(ui, |ui| {
                                ui.set_width(inner_w - 26.0);
                                ui.horizontal(|ui| {
                                    ui.label(theme::label("ODPOWIEDŹ DO WYSŁANIA").color(p.accent));
                                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                        if ui::button(ui, icons::COPY, "Kopiuj odpowiedź").clicked() {
                                            *copy = Some(d.clone());
                                        }
                                    });
                                });
                                ui.add(egui::Label::new(RichText::new(d).color(p.text)).wrap());
                            });
                    }
                    if !after.is_empty() {
                        ui.label(rich_job(ui, &after, p.text_muted, inner_w));
                    }
                });
            if !m.error {
                ui.horizontal_wrapped(|ui| {
                    for l in &m.lookups {
                        lookup_chip(ui, l);
                    }
                    if ui::button_ghost(ui, icons::COPY, "Kopiuj całość").clicked() {
                        *copy = Some(m.content.clone());
                    }
                });
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn szkic_miedzy_kreskami() {
        let (b, d, a) = split_draft("Uwaga\n---\nDzień dobry,\n\nPozdrawiam\n---\nDodatkowo X");
        assert_eq!(b, "Uwaga");
        assert_eq!(d.as_deref(), Some("Dzień dobry,\n\nPozdrawiam"));
        assert_eq!(a, "Dodatkowo X");
    }

    #[test]
    fn brak_drugiej_kreski_to_zwykly_tekst() {
        let (b, d, _) = split_draft("a\n---\nb");
        assert!(d.is_none());
        assert_eq!(b, "a\n---\nb");
    }

    #[test]
    fn pusty_szkic_ignorowany() {
        assert!(split_draft("a\n---\n  \n---\nb").1.is_none());
    }
}
