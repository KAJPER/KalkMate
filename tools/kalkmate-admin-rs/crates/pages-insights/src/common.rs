//! Wspólne pomocniki stron: ładowanie, auto-odświeżanie, paski, wykresy.

use std::ops::RangeInclusive;
use std::time::{Duration, Instant};

use kalkmate_core::egui::{self, Color32, Pos2, Sense, Shape, Stroke, Ui, Vec2};
use kalkmate_core::egui_plot::{GridInput, GridMark, Legend, Plot};
use kalkmate_core::serde::de::DeserializeOwned;
use kalkmate_core::serde_json::Value;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, Api, Remote};

/// Odstęp automatycznego odświeżania (sekundy) — najwyżej co 30 s.
pub const AUTO_REFRESH_SECS: f32 = 30.0;

/// Zegar auto-odświeżania. `due()` zwraca `true` co `AUTO_REFRESH_SECS`,
/// ale tylko gdy strona jest rysowana (wołane z `ui()`).
#[derive(Default)]
pub struct Refresh {
    last: Option<Instant>,
}

impl Refresh {
    pub fn due(&mut self, ui: &Ui) -> bool {
        ui.ctx().request_repaint_after(Duration::from_secs_f32(AUTO_REFRESH_SECS + 0.5));
        match self.last {
            None => {
                self.last = Some(Instant::now());
                false
            }
            Some(t) if t.elapsed().as_secs_f32() >= AUTO_REFRESH_SECS => {
                self.last = Some(Instant::now());
                true
            }
            _ => false,
        }
    }

    pub fn reset(&mut self) {
        self.last = Some(Instant::now());
    }
}

/// Uruchamia ładowanie `path` do `remote`, jeśli trzeba.
pub fn load<T: DeserializeOwned + Send + 'static>(remote: &mut Remote<T>, ctx: &egui::Context, api: &Api, path: &str) {
    if remote.needs_load() {
        let api = api.clone();
        let path = path.to_string();
        remote.request(ctx, move || api.get(&path));
    }
}

// --- liczby -----------------------------------------------------------------------------

/// Tokeny: `1,25M`, `12,3K`, `800`.
pub fn tokens(n: f64) -> String {
    let s = if n.abs() >= 1_000_000.0 {
        format!("{:.2}M", n / 1_000_000.0)
    } else if n.abs() >= 1_000.0 {
        format!("{:.1}K", n / 1_000.0)
    } else {
        format!("{}", n.round() as i64)
    };
    s.replace('.', ",")
}

/// Dolary z przecinkiem dziesiętnym: `$1,23`.
pub fn usd(v: f64, decimals: usize) -> String {
    format!("${v:.decimals$}").replace('.', ",")
}

/// Liczba zmiennoprzecinkowa z przecinkiem.
pub fn dec(v: f64, decimals: usize) -> String {
    format!("{v:.decimals$}").replace('.', ",")
}

pub fn pct(part: i64, total: i64) -> i64 {
    if total <= 0 { 0 } else { ((part as f64 / total as f64) * 100.0).round() as i64 }
}

pub fn date_value(s: &str) -> Value {
    Value::String(s.to_string())
}

/// „2026-12-13” -> „13.12”.
pub fn short_day(iso: &str) -> String {
    let mut it = iso.split('-').skip(1);
    match (it.next(), it.next()) {
        (Some(m), Some(d)) => format!("{d}.{m}"),
        _ => iso.to_string(),
    }
}

/// „2026-12-13” -> „13.12.2026”.
pub fn full_day(iso: &str) -> String {
    let parts: Vec<&str> = iso.split('-').collect();
    if parts.len() == 3 { format!("{}.{}.{}", parts[2], parts[1], parts[0]) } else { iso.to_string() }
}

// --- elementy rysowane ------------------------------------------------------------------

/// Poziomy pasek postępu (0..=1) w danym kolorze.
pub fn bar(ui: &mut Ui, frac: f32, color: Color32) {
    let p = pal(ui);
    let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 6.0), Sense::hover());
    ui.painter().rect_filled(rect, 3.0, p.surface_alt);
    let w = (rect.width() * frac.clamp(0.0, 1.0)).max(if frac > 0.0 { 3.0 } else { 0.0 });
    if w > 0.0 {
        ui.painter().rect_filled(egui::Rect::from_min_size(rect.min, Vec2::new(w, rect.height())), 3.0, color);
    }
}

/// Kolorowa kropka legendy + podpis.
pub fn legend_dot(ui: &mut Ui, color: Color32, text: &str) {
    let p = pal(ui);
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(10.0), Sense::hover());
    ui.painter().circle_filled(rect.center(), 5.0, color);
    ui.label(egui::RichText::new(text).color(p.text_muted));
}

/// Pierścień (donut) z podpisem sumy w środku.
pub fn donut(ui: &mut Ui, parts: &[(i64, Color32)], size: f32) {
    let p = pal(ui);
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(size), Sense::hover());
    let center = rect.center();
    let thick = 16.0;
    let r = size / 2.0 - thick / 2.0 - 2.0;
    let total: i64 = parts.iter().map(|(v, _)| *v).sum();
    let painter = ui.painter();
    if total <= 0 {
        painter.circle_stroke(center, r, Stroke::new(thick, p.surface_alt));
    } else {
        let used = parts.iter().filter(|(v, _)| *v > 0).count();
        let gap = if used > 1 { 0.04 } else { 0.0 };
        let mut a0 = -std::f32::consts::FRAC_PI_2;
        for (v, color) in parts.iter().filter(|(v, _)| *v > 0) {
            let sweep = *v as f32 / total as f32 * std::f32::consts::TAU;
            let steps = ((sweep / 0.05).ceil() as usize).max(2);
            let pts: Vec<Pos2> = (0..=steps)
                .map(|i| {
                    let a = a0 + gap / 2.0 + (sweep - gap) * i as f32 / steps as f32;
                    center + Vec2::new(a.cos(), a.sin()) * r
                })
                .collect();
            painter.add(Shape::line(pts, Stroke::new(thick, *color)));
            a0 += sweep;
        }
    }
    painter.text(center, egui::Align2::CENTER_CENTER, fmt::int(total), theme::ts_stat().resolve(ui.style()), p.text);
}

// --- wykresy ------------------------------------------------------------------------------

/// Wykres tylko do podglądu (bez przesuwania/zoomu — nie przechwytuje przewijania strony).
pub fn plot(ui: &Ui, id: &str, height: f32) -> Plot<'static> {
    let p = pal(ui);
    Plot::new(id.to_string())
        .height(height)
        .allow_zoom(false)
        .allow_drag(false)
        .allow_scroll(false)
        .allow_boxed_zoom(false)
        .allow_double_click_reset(false)
        .show_crosshair(false)
        .grid_color(p.border)
        .legend(Legend::default().position(kalkmate_core::egui_plot::Corner::LeftTop))
        .include_y(0.0)
        .set_margin_fraction(Vec2::new(0.03, 0.12))
}

/// Oś X z datami (`dd.mm`) dla serii indeksowanej 0..n; etykiety co kilka dni.
pub fn date_axis(plot: Plot<'static>, days: &[String]) -> Plot<'static> {
    let n = days.len();
    let step = n.div_ceil(8).max(1);
    let labels: Vec<String> = days.iter().map(|d| short_day(d)).collect();
    plot.x_grid_spacer(move |_input: GridInput| {
        (0..n).step_by(step).map(|i| GridMark { value: i as f64, step_size: step as f64 }).collect()
    })
    .x_axis_formatter(move |mark: GridMark, _range: &RangeInclusive<f64>| {
        let v = mark.value;
        if v < -0.01 || (v - v.round()).abs() > 0.01 {
            return String::new();
        }
        labels.get(v.round() as usize).cloned().unwrap_or_default()
    })
    .x_axis_label("Data")
}

/// Indeks najbliższej kategorii dla pozycji kursora.
pub fn nearest(x: f64, len: usize) -> usize {
    if len == 0 { 0 } else { (x.round().max(0.0) as usize).min(len - 1) }
}

/// Oś Y z liczbami całkowitymi (bez ułamków).
pub fn int_y_axis(plot: Plot<'static>, unit: &str) -> Plot<'static> {
    let unit = unit.to_string();
    plot.y_axis_formatter(move |mark: GridMark, _range: &RangeInclusive<f64>| {
        if (mark.value - mark.value.round()).abs() > 0.01 {
            return String::new();
        }
        if unit.is_empty() { fmt::int(mark.value.round() as i64) } else { format!("{} {unit}", fmt::int(mark.value.round() as i64)) }
    })
    .y_axis_label(unit_label(&unit))
}

fn unit_label(unit: &str) -> String {
    unit.to_string()
}

/// Wiersz pomocniczy: etykieta z lewej, wartość z prawej.
pub fn kv_row(ui: &mut Ui, left: impl Into<egui::WidgetText>, right: impl Into<egui::WidgetText>) {
    ui.horizontal(|ui| {
        ui.label(left);
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            ui.label(right);
        });
    });
}
