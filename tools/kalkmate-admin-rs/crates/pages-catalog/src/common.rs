//! Wspólne helpery stron katalogu: odczyt pól JSON, okno „wpisz tekst, by potwierdzić”.

use kalkmate_core::egui::{self, Align, Layout};
use kalkmate_core::serde_json::Value;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::ui;

/// Pole tekstowe (string albo liczba) — `null`/brak = pusty tekst.
pub fn str_of(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub fn opt_str(v: &Value, key: &str) -> Option<String> {
    let s = str_of(v, key);
    if s.is_empty() { None } else { Some(s) }
}

/// Liczba całkowita (number albo tekst z liczbą).
pub fn i64_of(v: &Value, key: &str) -> i64 {
    match v.get(key) {
        Some(Value::Number(n)) => n
            .as_i64()
            .or_else(|| n.as_f64().map(|f| f as i64))
            .unwrap_or(0),
        Some(Value::String(s)) => s.trim().parse::<f64>().map(|f| f as i64).unwrap_or(0),
        _ => 0,
    }
}

/// Bool z JSON-a (bool, 0/1 albo "0"/"1"/"true").
pub fn bool_of(v: &Value, key: &str) -> bool {
    match v.get(key) {
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().unwrap_or(0.0) != 0.0,
        Some(Value::String(s)) => matches!(s.as_str(), "1" | "true"),
        _ => false,
    }
}

/// Okno potwierdzenia przez przepisanie tekstu (np. ID urządzenia).
#[derive(Default)]
pub struct TypedConfirm {
    open: bool,
    title: String,
    text: String,
    expected: String,
    confirm_label: String,
    input: String,
    /// Dowolny klucz do rozpoznania, czego dotyczy potwierdzenie.
    pub tag: String,
}

impl TypedConfirm {
    pub fn open(
        &mut self,
        title: &str,
        text: &str,
        expected: &str,
        confirm_label: &str,
        tag: impl Into<String>,
    ) {
        *self = Self {
            open: true,
            title: title.into(),
            text: text.into(),
            expected: expected.into(),
            confirm_label: confirm_label.into(),
            input: String::new(),
            tag: tag.into(),
        };
    }

    /// `Some(true)` po zatwierdzeniu (tekst zgodny), `Some(false)` po anulowaniu.
    pub fn show(&mut self, ctx: &egui::Context) -> Option<bool> {
        if !self.open {
            return None;
        }
        let mut result = None;
        let modal = egui::Modal::new(egui::Id::unique("catalog_typed_confirm")).show(ctx, |ui| {
            ui.set_width(440.0);
            let p = pal(ui);
            ui.label(theme::h2(&self.title).color(p.text));
            ui.add_space(6.0);
            ui.label(egui::RichText::new(&self.text).color(p.text_muted));
            ui.add_space(10.0);
            ui::field(
                ui,
                &format!("Aby potwierdzić, wpisz dokładnie: {}", self.expected),
                |ui| {
                    ui.add(
                        egui::TextEdit::singleline(&mut self.input)
                            .desired_width(f32::INFINITY)
                            .font(egui::TextStyle::Monospace),
                    );
                },
            );
            let matches = self.input.trim().eq_ignore_ascii_case(self.expected.trim());
            ui.add_space(10.0);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let ok = ui
                    .add_enabled_ui(matches, |ui| ui::button_danger(ui, "", &self.confirm_label))
                    .inner;
                if ok.clicked() {
                    result = Some(true);
                }
                if ui::button(ui, "", "Anuluj").clicked() {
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
