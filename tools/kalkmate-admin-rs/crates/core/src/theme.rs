//! Design system panelu: kolory (jasny/ciemny), typografia, odstępy.
//!
//! Zasady (żeby panel był czytelny i spójny):
//! - Kolor niesie znaczenie: akcent = akcja/aktywne, zielony = OK, bursztyn = uwaga,
//!   czerwony = błąd/destrukcyjne, niebieski = informacja. Nie dekorujemy kolorem.
//! - Tekst: `text` dla treści, `text_muted` dla etykiet/opisów, `text_faint` dla
//!   metadanych. Kontrast treści ≥ 7:1, etykiet ≥ 4.5:1 w obu motywach.
//! - Rytm odstępów 4/8/12/16/24/32 px. Karty: promień 12, kontrolki: 8.
//! - Liczby, kwoty i identyfikatory: krój mono (`theme::mono`) — wyrównane kolumny.

use egui::{Color32, CornerRadius, FontData, FontDefinitions, FontFamily, FontId, Margin, Stroke, TextStyle, Theme, Visuals};
use std::sync::Arc;

#[derive(Debug, Clone, Copy)]
pub struct Palette {
    pub bg: Color32,
    pub surface: Color32,
    pub surface_alt: Color32,
    pub sidebar: Color32,
    pub border: Color32,
    pub border_strong: Color32,
    pub text: Color32,
    pub text_muted: Color32,
    pub text_faint: Color32,
    pub accent: Color32,
    pub accent_hover: Color32,
    pub accent_soft: Color32,
    pub on_accent: Color32,
    pub success: Color32,
    pub success_soft: Color32,
    pub warning: Color32,
    pub warning_soft: Color32,
    pub danger: Color32,
    pub danger_soft: Color32,
    pub info: Color32,
    pub info_soft: Color32,
    /// Znak marki (limonka KalkMate) — tylko logo, nie interfejs.
    pub brand: Color32,
}

const fn hex(rgb: u32) -> Color32 {
    Color32::from_rgb((rgb >> 16) as u8, (rgb >> 8) as u8, rgb as u8)
}

pub const LIGHT: Palette = Palette {
    bg: hex(0xF5F6F8),
    surface: hex(0xFFFFFF),
    surface_alt: hex(0xF0F2F5),
    sidebar: hex(0xFBFBFC),
    border: hex(0xE2E5EA),
    border_strong: hex(0xCBD0D8),
    text: hex(0x111827),
    text_muted: hex(0x4B5563),
    text_faint: hex(0x7B8494),
    accent: hex(0x4F46E5),
    accent_hover: hex(0x4338CA),
    accent_soft: hex(0xEEF0FE),
    on_accent: hex(0xFFFFFF),
    success: hex(0x15803D),
    success_soft: hex(0xE7F6EC),
    warning: hex(0xB45309),
    warning_soft: hex(0xFDF3E1),
    danger: hex(0xDC2626),
    danger_soft: hex(0xFDECEC),
    info: hex(0x1D4ED8),
    info_soft: hex(0xE8F0FE),
    brand: hex(0xD8FF3D),
};

pub const DARK: Palette = Palette {
    bg: hex(0x0E1014),
    surface: hex(0x16191F),
    surface_alt: hex(0x1D2128),
    sidebar: hex(0x121419),
    border: hex(0x272C34),
    border_strong: hex(0x363C46),
    text: hex(0xE8EAEF),
    text_muted: hex(0xA4ABB7),
    text_faint: hex(0x737B88),
    accent: hex(0x8B93FF),
    accent_hover: hex(0xA9AFFF),
    accent_soft: hex(0x242748),
    on_accent: hex(0x0E1014),
    success: hex(0x4ADE80),
    success_soft: hex(0x14271C),
    warning: hex(0xFBBF24),
    warning_soft: hex(0x2D2412),
    danger: hex(0xF87171),
    danger_soft: hex(0x331A1B),
    info: hex(0x60A5FA),
    info_soft: hex(0x172338),
    brand: hex(0xD8FF3D),
};

/// Paleta bieżącego motywu.
pub fn pal(ui: &egui::Ui) -> &'static Palette {
    if ui.visuals().dark_mode { &DARK } else { &LIGHT }
}

pub fn pal_ctx(ctx: &egui::Context) -> &'static Palette {
    if ctx.global_style().visuals.dark_mode { &DARK } else { &LIGHT }
}

// --- typografia --------------------------------------------------------------------

pub const FAMILY_MEDIUM: &str = "medium";
pub const FAMILY_SEMIBOLD: &str = "semibold";

pub fn medium() -> FontFamily {
    FontFamily::Name(FAMILY_MEDIUM.into())
}
pub fn semibold() -> FontFamily {
    FontFamily::Name(FAMILY_SEMIBOLD.into())
}

/// Style tekstu poza wbudowanymi (Small/Body/Button/Heading/Monospace).
pub fn ts_h2() -> TextStyle {
    TextStyle::Name("h2".into())
}
pub fn ts_label() -> TextStyle {
    TextStyle::Name("label".into())
}
pub fn ts_stat() -> TextStyle {
    TextStyle::Name("stat".into())
}

pub const SIZE_SMALL: f32 = 12.0;
pub const SIZE_BODY: f32 = 14.0;
pub const SIZE_H2: f32 = 16.5;
pub const SIZE_H1: f32 = 22.0;
pub const SIZE_STAT: f32 = 26.0;
pub const SIZE_MONO: f32 = 13.0;

/// Gotowe RichTexty — używaj zamiast ręcznego ustawiania rozmiarów.
pub fn h1(t: impl Into<String>) -> egui::RichText {
    egui::RichText::new(t).text_style(TextStyle::Heading)
}
pub fn h2(t: impl Into<String>) -> egui::RichText {
    egui::RichText::new(t).text_style(ts_h2())
}
/// Mała etykieta sekcji / kolumny (WIELKIMI literami, przygaszona).
pub fn label(t: impl Into<String>) -> egui::RichText {
    egui::RichText::new(t.into().to_uppercase()).text_style(ts_label())
}
pub fn strong(t: impl Into<String>) -> egui::RichText {
    egui::RichText::new(t).family(semibold())
}
pub fn mono(t: impl Into<String>) -> egui::RichText {
    egui::RichText::new(t).text_style(TextStyle::Monospace)
}
pub fn small(t: impl Into<String>) -> egui::RichText {
    egui::RichText::new(t).text_style(TextStyle::Small)
}

// --- instalacja ----------------------------------------------------------------------

fn fonts() -> FontDefinitions {
    let mut f = FontDefinitions::default();
    let add = |f: &mut FontDefinitions, name: &str, bytes: &'static [u8]| {
        f.font_data.insert(name.to_owned(), Arc::new(FontData::from_static(bytes)));
    };
    add(&mut f, "inter", include_bytes!("../../../assets/fonts/Inter-Regular.ttf"));
    add(&mut f, "inter-medium", include_bytes!("../../../assets/fonts/Inter-Medium.ttf"));
    add(&mut f, "inter-semibold", include_bytes!("../../../assets/fonts/Inter-SemiBold.ttf"));
    add(&mut f, "jbmono", include_bytes!("../../../assets/fonts/JetBrainsMono-Regular.ttf"));

    let fallback: Vec<String> = f.families.get(&FontFamily::Proportional).cloned().unwrap_or_default();
    let with = |first: &str| {
        let mut v = vec![first.to_owned()];
        v.extend(fallback.iter().cloned());
        v
    };
    f.families.insert(FontFamily::Proportional, with("inter"));
    f.families.insert(medium(), with("inter-medium"));
    f.families.insert(semibold(), with("inter-semibold"));
    let mut mono_fams = vec!["jbmono".to_owned()];
    mono_fams.extend(f.families.get(&FontFamily::Monospace).cloned().unwrap_or_default());
    f.families.insert(FontFamily::Monospace, mono_fams);

    // Ikony Phosphor jako fallback we wszystkich rodzinach tekstowych.
    egui_phosphor::add_to_fonts(&mut f, egui_phosphor::Variant::Regular);
    for fam in [medium(), semibold()] {
        if let Some(v) = f.families.get_mut(&fam) {
            v.insert(1, "phosphor".into());
        }
    }
    f
}

fn style_for(p: &Palette, dark: bool) -> egui::Style {
    let mut s = egui::Style {
        text_styles: [
        (TextStyle::Small, FontId::new(SIZE_SMALL, FontFamily::Proportional)),
        (TextStyle::Body, FontId::new(SIZE_BODY, FontFamily::Proportional)),
        (TextStyle::Button, FontId::new(SIZE_BODY, medium())),
        (TextStyle::Heading, FontId::new(SIZE_H1, semibold())),
        (TextStyle::Monospace, FontId::new(SIZE_MONO, FontFamily::Monospace)),
        (ts_h2(), FontId::new(SIZE_H2, semibold())),
        (ts_label(), FontId::new(11.0, medium())),
        (ts_stat(), FontId::new(SIZE_STAT, semibold())),
        ]
        .into(),
        ..Default::default()
    };

    let sp = &mut s.spacing;
    sp.item_spacing = egui::vec2(8.0, 8.0);
    sp.button_padding = egui::vec2(12.0, 6.0);
    sp.interact_size = egui::vec2(40.0, 30.0);
    sp.window_margin = Margin::same(16);
    sp.menu_margin = Margin::same(6);
    sp.indent = 16.0;
    sp.combo_height = 280.0;
    sp.scroll.bar_width = 8.0;
    sp.text_edit_width = 240.0;

    let mut v = if dark { Visuals::dark() } else { Visuals::light() };
    v.panel_fill = p.bg;
    v.window_fill = p.surface;
    v.extreme_bg_color = p.surface;
    v.faint_bg_color = p.surface_alt;
    v.window_stroke = Stroke::new(1.0, p.border);
    v.window_corner_radius = CornerRadius::same(12);
    v.menu_corner_radius = CornerRadius::same(10);
    v.window_shadow = egui::Shadow { offset: [0, 8], blur: 24, spread: 0, color: Color32::from_black_alpha(if dark { 90 } else { 28 }) };
    v.popup_shadow = egui::Shadow { offset: [0, 4], blur: 14, spread: 0, color: Color32::from_black_alpha(if dark { 80 } else { 22 }) };
    v.hyperlink_color = p.accent;
    v.warn_fg_color = p.warning;
    v.error_fg_color = p.danger;
    v.selection.bg_fill = p.accent_soft;
    v.selection.stroke = Stroke::new(1.0, p.accent);
    v.override_text_color = None;

    let r = CornerRadius::same(8);
    let w = &mut v.widgets;
    w.noninteractive.bg_fill = p.surface;
    w.noninteractive.weak_bg_fill = p.surface;
    w.noninteractive.bg_stroke = Stroke::new(1.0, p.border);
    w.noninteractive.fg_stroke = Stroke::new(1.0, p.text);
    w.noninteractive.corner_radius = r;

    w.inactive.bg_fill = p.surface_alt;
    w.inactive.weak_bg_fill = p.surface;
    w.inactive.bg_stroke = Stroke::new(1.0, p.border_strong);
    w.inactive.fg_stroke = Stroke::new(1.0, p.text);
    w.inactive.corner_radius = r;

    w.hovered.bg_fill = p.surface_alt;
    w.hovered.weak_bg_fill = p.surface_alt;
    w.hovered.bg_stroke = Stroke::new(1.0, p.accent);
    w.hovered.fg_stroke = Stroke::new(1.5, p.text);
    w.hovered.corner_radius = r;
    w.hovered.expansion = 0.0;

    w.active.bg_fill = p.accent_soft;
    w.active.weak_bg_fill = p.accent_soft;
    w.active.bg_stroke = Stroke::new(1.0, p.accent);
    w.active.fg_stroke = Stroke::new(1.5, p.text);
    w.active.corner_radius = r;
    w.active.expansion = 0.0;

    w.open.bg_fill = p.surface_alt;
    w.open.weak_bg_fill = p.surface_alt;
    w.open.bg_stroke = Stroke::new(1.0, p.accent);
    w.open.fg_stroke = Stroke::new(1.0, p.text);
    w.open.corner_radius = r;

    s.visuals = v;
    s.interaction.selectable_labels = false;
    s
}

/// Ustawia fonty i oba motywy. Wołaj raz przy starcie.
pub fn install(ctx: &egui::Context) {
    ctx.set_fonts(fonts());
    ctx.set_style_of(Theme::Light, style_for(&LIGHT, false));
    ctx.set_style_of(Theme::Dark, style_for(&DARK, true));
}
