//! Zdalna pomoc — podgląd ekranu kalkulatora na żywo + wirtualna klawiatura.
//! API: POST /api/admin/remote/{start,stop,key}, GET /api/admin/remote/frame?deviceId=…
//! Klatka to bufor u8g2 „vertical_top_lsb” 256×64 (2048 B) w base64, obrócony o 180°.

use std::time::{Duration, Instant};

use base64::Engine;
use kalkmate_core::egui::{self, vec2, Align2, Color32, ColorImage, Sense, TextureHandle, TextureOptions};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Action, Api, ApiError, Ctx, Page, Route, Task, Tone};

const SCREEN_W: usize = 256;
const SCREEN_H: usize = 64;
const MAX_SCALE: f32 = 3.0;
const POLL_EVERY: Duration = Duration::from_millis(500);

/// Wartości enuma KalkKey z src/input.h — muszą zgadzać się 1:1 z urządzeniem.
const KEYPAD: &[&[(&str, u8)]] = &[
    &[("MC", 20), ("MR", 21), ("M-", 22), ("M+", 23), ("÷", 24)],
    &[("+/-", 15), ("7", 16), ("8", 17), ("9", 18), ("×", 19)],
    &[(icons::CARET_RIGHT, 10), ("4", 11), ("5", 12), ("6", 13), ("−", 14)],
    &[("C/CE", 6), ("1", 7), ("2", 8), ("3", 9), ("+", 5)],
    &[("0", 1), ("00", 2), (".", 3), ("√", 25), ("%", 26)],
    &[("=", 4), ("MU", 27)],
];

#[derive(Debug, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct FrameResp {
    #[serde(default)]
    active: bool,
    #[serde(default)]
    frame: Option<String>,
    #[serde(rename = "frameAt", default)]
    frame_at: Option<String>,
    #[serde(rename = "waitingForDevice", default)]
    waiting_for_device: bool,
}

/// Odpowiedź zdekodowana w wątku tła.
struct Frame {
    active: bool,
    waiting: bool,
    frame_at: Option<String>,
    /// Skala szarości 256×64 (już po korekcie obrotu).
    pixels: Option<Vec<u8>>,
}

#[derive(Default, PartialEq, Clone, Copy)]
enum Session {
    #[default]
    Idle,
    Starting,
    Live,
}

#[derive(Default)]
pub struct RemotePage {
    device_id: String,
    active_id: String,
    session: Session,
    waiting: bool,
    frame_at: Option<String>,
    texture: Option<TextureHandle>,
    start: Action<()>,
    poll: Action<Frame>,
    last_poll: Option<Instant>,
    keys: Vec<Task<Result<(), ApiError>>>,
    sending: Option<(u8, Instant)>,
    api: Option<Api>,
    error: Option<String>,
}

fn decode_frame(b64: &str) -> Option<Vec<u8>> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64.trim()).ok()?;
    if bytes.len() < SCREEN_W * SCREEN_H / 8 {
        return None;
    }
    // byte = buf[(y >> 3) * 256 + x], bit = y & 7; panel zamontowany „do góry nogami” → lustro x i y.
    let mut out = vec![0u8; SCREEN_W * SCREEN_H];
    for y in 0..SCREEN_H {
        for x in 0..SCREEN_W {
            let on = (bytes[(y >> 3) * SCREEN_W + x] >> (y & 7)) & 1 == 1;
            if on {
                out[(SCREEN_H - 1 - y) * SCREEN_W + (SCREEN_W - 1 - x)] = 255;
            }
        }
    }
    Some(out)
}

fn stop_in_background(api: &Api, id: &str) {
    let api = api.clone();
    let id = id.to_string();
    std::thread::spawn(move || {
        let _: Result<Value, _> = api.post("/api/admin/remote/stop", &json!({ "deviceId": id }));
    });
}

impl RemotePage {
    fn reset(&mut self) {
        self.session = Session::Idle;
        self.waiting = false;
        self.frame_at = None;
        self.texture = None;
        self.last_poll = None;
        self.sending = None;
    }

    fn stop(&mut self) {
        if self.session != Session::Idle
            && let Some(api) = &self.api {
                stop_in_background(api, &self.active_id);
            }
        self.reset();
    }
}

impl Drop for RemotePage {
    fn drop(&mut self) {
        self.stop();
    }
}

impl Page for RemotePage {
    fn on_leave(&mut self) {
        // Jak odmontowanie strony w WWW: wyjście ze strony kończy sesję od razu.
        self.stop();
    }

    fn on_enter(&mut self, _route: &Route) {
        // Po powrocie na stronę zawsze zaczynamy od czystej sesji (jak odmontowanie strony w WWW).
        self.stop();
        self.error = None;
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        self.api = Some(cx.api.clone());
        let ctx = ui.ctx().clone();

        // --- start sesji ---
        if let Some(res) = self.start.poll() {
            match res {
                Ok(()) => {
                    self.session = Session::Starting;
                    self.last_poll = None;
                }
                Err(e) => {
                    self.error = Some(e.to_string());
                    self.session = Session::Idle;
                }
            }
        }
        // --- odbiór klatki ---
        if let Some(res) = self.poll.poll()
            && let Ok(f) = res
                && self.session != Session::Idle {
                    if f.active {
                        self.session = Session::Live;
                    } else if self.session == Session::Live {
                        cx.toasts.info("Sesja zdalnej pomocy wygasła");
                        self.reset();
                    }
                    self.waiting = f.waiting;
                    self.frame_at = f.frame_at;
                    if let Some(px) = f.pixels {
                        let img = ColorImage::from_gray([SCREEN_W, SCREEN_H], &px);
                        match &mut self.texture {
                            Some(t) => t.set(img, TextureOptions::NEAREST),
                            None => self.texture = Some(ctx.load_texture("remote_screen", img, TextureOptions::NEAREST)),
                        }
                    }
                }
        // --- wyniki klawiszy ---
        let mut i = 0;
        while i < self.keys.len() {
            if let Some(res) = self.keys[i].poll() {
                self.keys.swap_remove(i);
                if let Err(e) = res {
                    cx.toasts.error(e.to_string());
                }
            } else {
                i += 1;
            }
        }
        if self.sending.is_some_and(|(_, t)| t.elapsed() > Duration::from_millis(150)) {
            self.sending = None;
        }

        // --- odpytywanie (tylko gdy sesja aktywna i strona widoczna — ui() jest wołane tylko wtedy) ---
        if self.session != Session::Idle {
            if !self.poll.is_running() && self.last_poll.is_none_or(|t| t.elapsed() >= POLL_EVERY) {
                let api = cx.api.clone();
                let id = self.active_id.clone();
                self.last_poll = Some(Instant::now());
                self.poll.start(&ctx, move || {
                    let r: FrameResp = api.get(&format!("/api/admin/remote/frame?deviceId={}", kalkmate_core::enc(&id)))?;
                    let pixels = r.frame.as_deref().and_then(decode_frame);
                    Ok(Frame { active: r.active, waiting: r.waiting_for_device, frame_at: r.frame_at, pixels })
                });
            }
            ctx.request_repaint_after(POLL_EVERY);
        }

        let p = pal(ui);
        let session = self.session;
        let mut do_start = false;
        let mut do_stop = false;
        let mut key_press: Option<u8> = None;

        ui::page(ui, |ui| {
            ui::page_header(ui, "Zdalna pomoc", "Podgląd ekranu kalkulatora na żywo i zdalne sterowanie klawiaturą", |_| {});

            ui::callout(ui, Tone::Info, "Użytkownik musi włączyć na kalkulatorze: Ustawienia → Zdalna pomoc (aktywną sesję widać na jego ekranie).");

            ui::card(ui, |ui| {
                ui.horizontal(|ui| {
                    ui::field(ui, "Device ID", |ui| {
                        let r = ui.add_enabled(
                            session == Session::Idle,
                            egui::TextEdit::singleline(&mut self.device_id).hint_text("np. 44B176CCEDD8").font(egui::TextStyle::Monospace).desired_width(260.0),
                        );
                        if r.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) && !self.device_id.trim().is_empty() {
                            do_start = true;
                        }
                    });
                    ui.add_space(8.0);
                    ui.vertical(|ui| {
                        ui.add_space(21.0);
                        ui.horizontal(|ui| match session {
                            Session::Idle => {
                                let can = !self.device_id.trim().is_empty() && !self.start.is_running();
                                let label = if self.start.is_running() { "Uruchamiam…" } else { "Start sesji" };
                                if ui.add_enabled_ui(can, |ui| ui::button_primary(ui, icons::PLAY, label)).inner.clicked() {
                                    do_start = true;
                                }
                            }
                            _ => {
                                if ui::button_danger(ui, icons::STOP, "Zatrzymaj").clicked() {
                                    do_stop = true;
                                }
                            }
                        });
                    });
                    ui.add_space(8.0);
                    ui.vertical(|ui| {
                        ui.add_space(21.0);
                        match session {
                            Session::Idle => {
                                ui::badge(ui, "Rozłączono", Tone::Neutral);
                            }
                            Session::Starting => {
                                ui::badge(ui, "Uruchamiam…", Tone::Info);
                            }
                            Session::Live if self.waiting => {
                                ui::badge(ui, "Czekam, aż urządzenie wejdzie w tryb Zdalna pomoc…", Tone::Warning);
                            }
                            Session::Live => {
                                let at = self.frame_at.as_ref().map(|s| format!("Połączono · {}", fmt::datetime(&Value::String(s.clone())))).unwrap_or_else(|| "Połączono".into());
                                ui::badge(ui, &at, Tone::Success);
                            }
                        }
                    });
                });
                if let Some(e) = &self.error {
                    ui.add_space(6.0);
                    ui::callout(ui, Tone::Danger, e);
                }
            });

            // Ekran i klawiatura obok siebie (przy wąskim oknie jedno pod drugim).
            const KB_CARD_W: f32 = 5.0 * 54.0 + 4.0 * 8.0 + 42.0;
            let avail = ui.available_width();
            let side = avail > 900.0;
            let screen_card_w = if side { avail - KB_CARD_W - 20.0 } else { avail };
            let scale = ((screen_card_w - 62.0) / SCREEN_W as f32).clamp(1.0, MAX_SCALE).floor();
            let screen_ui = |this: &mut Self, ui: &mut egui::Ui| {
                ui::section(ui, "Ekran", |_| {}, |ui| {
                    let size = vec2(SCREEN_W as f32 * scale, SCREEN_H as f32 * scale);
                    egui::Frame::new().fill(Color32::BLACK).stroke(egui::Stroke::new(1.0, p.border_strong)).corner_radius(6).inner_margin(8).show(ui, |ui| {
                        let signal = session == Session::Live && !this.waiting;
                        match (&this.texture, signal) {
                            (Some(tex), true) => {
                                ui.add(egui::Image::from_texture((tex.id(), size)).fit_to_exact_size(size));
                            }
                            _ => {
                                let (rect, _) = ui.allocate_exact_size(size, Sense::hover());
                                ui.painter().text(rect.center(), Align2::CENTER_CENTER, "brak sygnału", egui::TextStyle::Monospace.resolve(ui.style()), p.text_faint);
                            }
                        }
                    });
                });
            };
            let sending = self.sending;
            let keypad_ui = |ui: &mut egui::Ui, key_press: &mut Option<u8>| {
                ui::section(ui, "Wirtualna klawiatura", |_| {}, |ui| {
                    ui.spacing_mut().item_spacing = vec2(8.0, 8.0);
                    for row in KEYPAD {
                        ui.horizontal(|ui| {
                            for (label, key) in *row {
                                let pressed = sending.is_some_and(|(k, _)| k == *key);
                                let (fill, fg) = if pressed { (p.accent, p.on_accent) } else { (p.surface_alt, p.text) };
                                let btn = egui::Button::new(theme::mono(*label).color(fg)).fill(fill).stroke(egui::Stroke::new(1.0, p.border)).min_size(vec2(54.0, 40.0));
                                if ui.add_enabled(session == Session::Live, btn).clicked() {
                                    *key_press = Some(*key);
                                }
                            }
                        });
                    }
                });
            };
            if side {
                ui.horizontal_top(|ui| {
                    ui.spacing_mut().item_spacing.x = 20.0;
                    let top_down = egui::Layout::top_down(egui::Align::Min);
                    ui.allocate_ui_with_layout(vec2(screen_card_w, 0.0), top_down, |ui| screen_ui(self, ui));
                    ui.allocate_ui_with_layout(vec2(KB_CARD_W, 0.0), top_down, |ui| keypad_ui(ui, &mut key_press));
                });
            } else {
                screen_ui(self, ui);
                keypad_ui(ui, &mut key_press);
            }
        });

        if do_stop {
            self.stop();
        }
        if do_start {
            let id = self.device_id.trim().to_uppercase();
            if !id.is_empty() && self.session == Session::Idle && !self.start.is_running() {
                self.error = None;
                self.device_id = id.clone();
                self.active_id = id.clone();
                let api = cx.api.clone();
                self.start.start(&ctx, move || {
                    let _: Value = api.post("/api/admin/remote/start", &json!({ "deviceId": id }))?;
                    Ok(())
                });
            }
        }
        if let Some(key) = key_press
            && self.session == Session::Live {
                self.sending = Some((key, Instant::now()));
                ctx.request_repaint_after(Duration::from_millis(160));
                let api = cx.api.clone();
                let id = self.active_id.clone();
                self.keys.push(kalkmate_core::spawn(&ctx, move || {
                    let _: Value = api.post("/api/admin/remote/key", &json!({ "deviceId": id, "key": key }))?;
                    Ok(())
                }));
            }
    }
}
