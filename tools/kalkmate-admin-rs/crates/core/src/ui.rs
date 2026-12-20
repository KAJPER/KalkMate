//! Komponenty interfejsu — składaj z nich strony, nie stylizuj ręcznie.
//!
//! Struktura każdej strony:
//! ```ignore
//! ui::page(ui, |ui| {
//!     ui::page_header(ui, "Zamówienia", "Wszystkie zamówienia ze sklepu", |ui| {
//!         if ui::button_primary(ui, icons::PLUS, "Nowe").clicked() { … }
//!     });
//!     ui::card(ui, |ui| { … tabela … });
//! });
//! ```

use egui::{Align, Color32, CornerRadius, Layout, Margin, Response, RichText, Sense, Stroke, Ui, Vec2};

use crate::icons;
use crate::theme::{self, pal, Palette};

pub const CARD_RADIUS: u8 = 12;
pub const PAGE_MAX_WIDTH: f32 = 1440.0;

/// Ton koloru dla odznak, ramek i przycisków.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tone {
    Neutral,
    Accent,
    Info,
    Success,
    Warning,
    Danger,
}

impl Tone {
    pub fn colors(self, p: &Palette) -> (Color32, Color32) {
        match self {
            Tone::Neutral => (p.text_muted, p.surface_alt),
            Tone::Accent => (p.accent, p.accent_soft),
            Tone::Info => (p.info, p.info_soft),
            Tone::Success => (p.success, p.success_soft),
            Tone::Warning => (p.warning, p.warning_soft),
            Tone::Danger => (p.danger, p.danger_soft),
        }
    }
}

// --- układ strony ----------------------------------------------------------------------

/// Przewijany obszar strony z marginesami i maks. szerokością treści.
pub fn page<R>(ui: &mut Ui, add: impl FnOnce(&mut Ui) -> R) -> R {
    // `both`: przy wąskim oknie szeroka tabela przewija się w poziomie zamiast wychodzić poza ekran.
    egui::ScrollArea::both()
        .auto_shrink([false, false])
        .show(ui, |ui| {
            egui::Frame::new().inner_margin(Margin { left: 32, right: 32, top: 28, bottom: 40 }).show(ui, |ui| {
                ui.set_max_width(ui.available_width().min(PAGE_MAX_WIDTH));
                ui.spacing_mut().item_spacing.y = 16.0;
                add(ui)
            })
            .inner
        })
        .inner
}

/// Nagłówek strony: tytuł, opis i akcje po prawej.
pub fn page_header(ui: &mut Ui, title: &str, subtitle: &str, actions: impl FnOnce(&mut Ui)) {
    let p = pal(ui);
    ui.horizontal(|ui| {
        ui.vertical(|ui| {
            ui.spacing_mut().item_spacing.y = 4.0;
            ui.label(theme::h1(title).color(p.text));
            if !subtitle.is_empty() {
                ui.label(RichText::new(subtitle).color(p.text_muted));
            }
        });
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| actions(ui));
    });
}

/// Karta — biała (ciemna) powierzchnia z obramowaniem.
pub fn card<R>(ui: &mut Ui, add: impl FnOnce(&mut Ui) -> R) -> R {
    card_frame(ui).show(ui, |ui| {
        ui.set_width(ui.available_width());
        add(ui)
    })
    .inner
}

pub fn card_frame(ui: &Ui) -> egui::Frame {
    let p = pal(ui);
    egui::Frame::new()
        .fill(p.surface)
        .stroke(Stroke::new(1.0, p.border))
        .corner_radius(CornerRadius::same(CARD_RADIUS))
        .inner_margin(Margin::same(20))
}

/// Karta z tytułem sekcji (i opcjonalnymi akcjami po prawej).
pub fn section<R>(ui: &mut Ui, title: &str, actions: impl FnOnce(&mut Ui), add: impl FnOnce(&mut Ui) -> R) -> R {
    card(ui, |ui| {
        ui.horizontal(|ui| {
            ui.label(theme::h2(title).color(pal(ui).text));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| actions(ui));
        });
        ui.add_space(4.0);
        add(ui)
    })
}

/// Kafelek ze statystyką (liczba + etykieta + podpowiedź).
pub fn stat(ui: &mut Ui, label: &str, value: &str, hint: &str, tone: Tone) -> Response {
    let p = pal(ui);
    card_frame(ui).show(ui, |ui| {
        ui.set_width(ui.available_width());
        ui.spacing_mut().item_spacing.y = 6.0;
        ui.label(theme::label(label).color(p.text_muted));
        let color = if tone == Tone::Neutral { p.text } else { tone.colors(p).0 };
        ui.label(RichText::new(value).text_style(theme::ts_stat()).color(color));
        if !hint.is_empty() {
            ui.label(theme::small(hint).color(p.text_faint));
        }
    })
    .response
}

/// Siatka równych kolumn (np. kafelki statystyk).
/// Zawsze dokładnie `n` kolumn — wywołujący indeksują `c[0..n]` na sztywno.
/// (Do 2026-12-18 przy oknie < 720 pt zwracało 2 kolumny i strony z 3–4 kafelkami
/// wywracały się „index out of bounds" — np. pulpit od razu po starcie na laptopie
/// z powiększeniem 125–150 % w Windows.)
pub fn columns(ui: &mut Ui, n: usize, add: impl FnOnce(&mut [Ui])) {
    ui.columns(n.max(1), add);
}

// --- tekst ------------------------------------------------------------------------------

pub fn muted(ui: &mut Ui, text: impl Into<String>) -> Response {
    let c = pal(ui).text_muted;
    ui.label(RichText::new(text).color(c))
}

pub fn faint(ui: &mut Ui, text: impl Into<String>) -> Response {
    let c = pal(ui).text_faint;
    ui.label(theme::small(text).color(c))
}

/// Wiersz „etykieta: wartość” (szczegóły rekordu). Używaj w `egui::Grid`.
pub fn kv(ui: &mut Ui, key: &str, value: impl Into<RichText>) {
    let p = pal(ui);
    ui.label(RichText::new(key).color(p.text_muted));
    // wartości (e-maile, numery zamówień, adresy…) można zaznaczyć i skopiować
    ui.add(egui::Label::new(value.into().color(p.text)).selectable(true));
    ui.end_row();
}

/// Siatka klucz–wartość z ustawionymi odstępami.
pub fn kv_grid(ui: &mut Ui, id: impl std::hash::Hash + std::fmt::Debug, add: impl FnOnce(&mut Ui)) {
    egui::Grid::new(id).num_columns(2).spacing([24.0, 10.0]).min_col_width(140.0).show(ui, add);
}

// --- odznaki ------------------------------------------------------------------------------

pub fn badge(ui: &mut Ui, text: &str, tone: Tone) -> Response {
    let (fg, bg) = tone.colors(pal(ui));
    let font = egui::FontId::new(ui.style().text_styles[&egui::TextStyle::Small].size, theme::medium());
    let galley = ui.painter().layout_no_wrap(text.to_string(), font, fg);
    let pad = Vec2::new(8.0, 3.0);
    let (rect, resp) = ui.allocate_exact_size(galley.size() + pad * 2.0, Sense::hover());
    if ui.is_rect_visible(rect) {
        ui.painter().rect_filled(rect, CornerRadius::same(255), bg);
        ui.painter().galley(rect.min + pad, galley, fg);
    }
    resp
}

// --- przyciski --------------------------------------------------------------------------

fn text_with_icon(icon: &str, text: &str) -> String {
    match (icon.is_empty(), text.is_empty()) {
        (true, _) => text.to_string(),
        (false, true) => icon.to_string(),
        (false, false) => format!("{icon}  {text}"),
    }
}

/// Główna akcja na ekranie (jedna na sekcję).
pub fn button_primary(ui: &mut Ui, icon: &str, text: &str) -> Response {
    let p = pal(ui);
    ui.add(
        egui::Button::new(RichText::new(text_with_icon(icon, text)).color(p.on_accent).family(theme::medium()))
            .fill(p.accent)
            .stroke(Stroke::NONE)
            .corner_radius(CornerRadius::same(8))
            .min_size(Vec2::new(0.0, 32.0)),
    )
    .on_hover_cursor(egui::CursorIcon::PointingHand)
}

/// Zwykła akcja (obramowana).
pub fn button(ui: &mut Ui, icon: &str, text: &str) -> Response {
    let p = pal(ui);
    ui.add(
        egui::Button::new(RichText::new(text_with_icon(icon, text)).color(p.text))
            .fill(p.surface)
            .stroke(Stroke::new(1.0, p.border_strong))
            .corner_radius(CornerRadius::same(8))
            .min_size(Vec2::new(0.0, 32.0)),
    )
    .on_hover_cursor(egui::CursorIcon::PointingHand)
}

/// Akcja nieodwracalna (usuń, anuluj zamówienie…). Zawsze z potwierdzeniem.
pub fn button_danger(ui: &mut Ui, icon: &str, text: &str) -> Response {
    let p = pal(ui);
    ui.add(
        egui::Button::new(RichText::new(text_with_icon(icon, text)).color(p.danger))
            .fill(p.danger_soft)
            .stroke(Stroke::NONE)
            .corner_radius(CornerRadius::same(8))
            .min_size(Vec2::new(0.0, 32.0)),
    )
    .on_hover_cursor(egui::CursorIcon::PointingHand)
}

/// Przycisk bez tła (akcje w wierszach tabel).
pub fn button_ghost(ui: &mut Ui, icon: &str, text: &str) -> Response {
    let p = pal(ui);
    ui.add(
        egui::Button::new(RichText::new(text_with_icon(icon, text)).color(p.text_muted))
            .frame(false)
            .min_size(Vec2::new(0.0, 28.0)),
    )
    .on_hover_cursor(egui::CursorIcon::PointingHand)
}

/// Przycisk z samą ikoną + podpowiedź.
pub fn icon_button(ui: &mut Ui, icon: &str, tooltip: &str) -> Response {
    let p = pal(ui);
    let resp = ui
        .add(egui::Button::new(RichText::new(icon).size(16.0).color(p.text_muted)).frame(false).min_size(Vec2::splat(28.0)))
        .on_hover_text(tooltip)
        .on_hover_cursor(egui::CursorIcon::PointingHand);
    // Czytniki ekranu / UI Automation: nazwa przycisku = podpowiedź (sama ikona nic nie mówi).
    let enabled = resp.enabled();
    resp.widget_info(|| egui::WidgetInfo::labeled(egui::Role::Button, enabled, tooltip));
    resp
}

// --- pola ---------------------------------------------------------------------------------

/// Pole wyszukiwania z ikoną lupy. Zwraca `true`, gdy tekst się zmienił.
pub fn search(ui: &mut Ui, value: &mut String, hint: &str, width: f32) -> bool {
    let p = pal(ui);
    let mut changed = false;
    egui::Frame::new()
        .fill(p.surface)
        .stroke(Stroke::new(1.0, p.border_strong))
        .corner_radius(CornerRadius::same(8))
        .inner_margin(Margin::symmetric(10, 4))
        .show(ui, |ui| {
            ui.set_width(width);
            ui.horizontal(|ui| {
                ui.label(RichText::new(icons::MAGNIFYING_GLASS).color(p.text_faint));
                let r = ui.add(egui::TextEdit::singleline(value).hint_text(hint).frame(egui::Frame::NONE).desired_width(f32::INFINITY));
                changed = r.changed();
            });
        });
    changed
}

/// Pole formularza z etykietą nad spodem.
pub fn field<R>(ui: &mut Ui, label: &str, add: impl FnOnce(&mut Ui) -> R) -> R {
    ui.vertical(|ui| {
        ui.spacing_mut().item_spacing.y = 4.0;
        ui.label(RichText::new(label).color(pal(ui).text_muted).family(theme::medium()));
        add(ui)
    })
    .inner
}

/// Zakładki (segmenty) — zwraca `true`, gdy zmieniono wybór.
pub fn tabs<T: PartialEq + Copy>(ui: &mut Ui, current: &mut T, options: &[(T, &str)]) -> bool {
    let p = pal(ui);
    let mut changed = false;
    egui::Frame::new()
        .fill(p.surface_alt)
        .corner_radius(CornerRadius::same(10))
        .inner_margin(Margin::same(3))
        .show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 2.0;
                for (value, text) in options {
                    let selected = *current == *value;
                    let (fg, bg) = if selected { (p.text, p.surface) } else { (p.text_muted, Color32::TRANSPARENT) };
                    let btn = egui::Button::new(RichText::new(*text).color(fg).family(theme::medium()))
                        .fill(bg)
                        .stroke(if selected { Stroke::new(1.0, p.border) } else { Stroke::NONE })
                        .corner_radius(CornerRadius::same(8))
                        .min_size(Vec2::new(0.0, 28.0));
                    if ui.add(btn).on_hover_cursor(egui::CursorIcon::PointingHand).clicked() && !selected {
                        *current = *value;
                        changed = true;
                    }
                }
            });
        });
    changed
}

// --- stany ---------------------------------------------------------------------------------

pub fn spinner_row(ui: &mut Ui, text: &str) {
    ui.horizontal(|ui| {
        ui.add(egui::Spinner::new().size(16.0));
        muted(ui, text);
    });
}

/// Pusty stan (brak danych) — wyśrodkowany, z ikoną.
pub fn empty(ui: &mut Ui, icon: &str, title: &str, text: &str) {
    let p = pal(ui);
    ui.vertical_centered(|ui| {
        ui.add_space(28.0);
        ui.label(RichText::new(icon).size(30.0).color(p.text_faint));
        ui.label(theme::h2(title).color(p.text));
        if !text.is_empty() {
            ui.label(RichText::new(text).color(p.text_muted));
        }
        ui.add_space(28.0);
    });
}

/// Ramka z komunikatem (informacja, ostrzeżenie, błąd).
pub fn callout(ui: &mut Ui, tone: Tone, text: &str) {
    let p = pal(ui);
    let (fg, bg) = tone.colors(p);
    let icon = match tone {
        Tone::Danger => icons::WARNING_OCTAGON,
        Tone::Warning => icons::WARNING,
        Tone::Success => icons::CHECK_CIRCLE,
        _ => icons::INFO,
    };
    egui::Frame::new()
        .fill(bg)
        .corner_radius(CornerRadius::same(8))
        .inner_margin(Margin::symmetric(12, 10))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal_wrapped(|ui| {
                ui.label(RichText::new(icon).color(fg));
                ui.label(RichText::new(text).color(if tone == Tone::Neutral { p.text } else { fg }));
            });
        });
}

/// Błąd ładowania z przyciskiem „Spróbuj ponownie”. Zwraca `true` po kliknięciu.
pub fn error_retry(ui: &mut Ui, message: &str) -> bool {
    let mut retry = false;
    callout(ui, Tone::Danger, message);
    if button(ui, icons::ARROW_CLOCKWISE, "Spróbuj ponownie").clicked() {
        retry = true;
    }
    retry
}

pub fn divider(ui: &mut Ui) {
    let p = pal(ui);
    let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 1.0), Sense::hover());
    ui.painter().rect_filled(rect, 0.0, p.border);
}

// --- tabele ---------------------------------------------------------------------------------

/// Gotowy `TableBuilder` w stylu panelu (paski, wysokość wierszy, przewijanie).
/// Nagłówki pisz przez [`th`]. Przykład w `pages` → Kopie bazy.
pub fn table(ui: &mut Ui, id: impl std::hash::Hash + std::fmt::Debug) -> egui_extras::TableBuilder<'_> {
    egui_extras::TableBuilder::new(ui)
        .id_salt(id)
        .vscroll(false)
        .striped(true)
        .resizable(false)
        .cell_layout(Layout::left_to_right(Align::Center))
        .auto_shrink([false, true])
        .min_scrolled_height(0.0)
        .max_scroll_height(f32::INFINITY)
}

/// Komórka nagłówka tabeli.
pub fn th(ui: &mut Ui, text: &str) {
    let c = pal(ui).text_muted;
    ui.label(theme::label(text).color(c));
}

pub const ROW_HEIGHT: f32 = 40.0;

/// Pasek postępu (0.0–1.0) z opcjonalnym opisem po prawej, np. „12 / 40”.
pub fn progress(ui: &mut Ui, fraction: f32, text: &str) {
    let p = pal(ui);
    ui.horizontal(|ui| {
        let w = (ui.available_width() - if text.is_empty() { 0.0 } else { 90.0 }).max(60.0);
        let (rect, _) = ui.allocate_exact_size(Vec2::new(w, 8.0), Sense::hover());
        ui.painter().rect_filled(rect, CornerRadius::same(4), p.surface_alt);
        let mut fill = rect;
        fill.set_width(rect.width() * fraction.clamp(0.0, 1.0));
        ui.painter().rect_filled(fill, CornerRadius::same(4), p.accent);
        if !text.is_empty() {
            ui.label(theme::mono(text).color(p.text_muted));
        }
    });
}
pub const HEADER_HEIGHT: f32 = 30.0;

// --- okna dialogowe ---------------------------------------------------------------------------

/// Potwierdzenie akcji. Trzymaj w stanie strony; `open()` przy kliknięciu,
/// `show()` co klatkę — zwraca `Some(true)` po zatwierdzeniu.
#[derive(Default)]
pub struct Confirm {
    open: bool,
    title: String,
    text: String,
    confirm_label: String,
    danger: bool,
    /// Dowolny klucz, by wiedzieć, czego dotyczyło potwierdzenie.
    pub tag: String,
}

impl Confirm {
    pub fn open(&mut self, title: &str, text: &str, confirm_label: &str, danger: bool, tag: impl Into<String>) {
        *self = Self { open: true, title: title.into(), text: text.into(), confirm_label: confirm_label.into(), danger, tag: tag.into() };
    }

    pub fn is_open(&self) -> bool {
        self.open
    }

    pub fn show(&mut self, ctx: &egui::Context) -> Option<bool> {
        if !self.open {
            return None;
        }
        let mut result = None;
        let modal = egui::Modal::new(egui::Id::unique("confirm_dialog")).show(ctx, |ui| {
            ui.set_width(420.0);
            let p = pal(ui);
            ui.label(theme::h2(&self.title).color(p.text));
            ui.add_space(6.0);
            ui.label(RichText::new(&self.text).color(p.text_muted));
            ui.add_space(14.0);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let ok = if self.danger { button_danger(ui, "", &self.confirm_label) } else { button_primary(ui, "", &self.confirm_label) };
                if ok.clicked() {
                    result = Some(true);
                }
                if button(ui, "", "Anuluj").clicked() {
                    result = Some(false);
                }
            });
        });
        if modal.should_close() && result.is_none() {
            result = Some(false);
        }
        if result.is_some() {
            self.open = false;
        }
        result
    }
}
