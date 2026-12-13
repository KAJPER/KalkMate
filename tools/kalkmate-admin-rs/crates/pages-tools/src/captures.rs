//! Galeria zdjęć z kalkulatorów.
//! API: GET /api/admin/captures[?device=ID] → { items, stats }, GET /api/admin/captures/{plik} → JPEG.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use kalkmate_core::egui::{self, vec2, Align2, Sense};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::Value;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, fmt, icons, ui, Action, Api, ApiError, Ctx, Page, Remote, Task, Tone};

const MAX_INFLIGHT: usize = 4;

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct Capture {
    filename: String,
    #[serde(rename = "deviceId", default)]
    device_id: String,
    #[serde(default)]
    timestamp: String,
    #[serde(rename = "sizeKB", default)]
    size_kb: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct DeviceStat {
    #[serde(rename = "deviceId", default)]
    device_id: String,
    #[serde(default)]
    count: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct Stats {
    #[serde(default)]
    total: i64,
    #[serde(default)]
    filtered: i64,
    #[serde(rename = "totalSizeKB", default)]
    total_size_kb: f64,
    #[serde(rename = "uniqueDevices", default)]
    unique_devices: i64,
    #[serde(rename = "byDevice", default)]
    by_device: Vec<DeviceStat>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct Data {
    #[serde(default)]
    items: Vec<Capture>,
    #[serde(default)]
    stats: Stats,
}

enum Thumb {
    Ready(Arc<[u8]>),
    Failed,
}

type Fetch = Task<Result<Arc<[u8]>, ApiError>>;

#[derive(Default)]
pub struct CapturesPage {
    data: Remote<Data>,
    /// Filtr po urządzeniu ("" = wszystkie) — filtruje serwer.
    device: String,
    thumbs: HashMap<String, Thumb>,
    inflight: Vec<(String, Fetch)>,
    opened: Option<String>,
    save: Action<Option<PathBuf>>,
}

fn uri(filename: &str) -> String {
    format!("bytes://capture/{filename}")
}

fn fetch(api: &Api, filename: &str) -> Result<Arc<[u8]>, ApiError> {
    let d = api.get_bytes(&format!("/api/admin/captures/{}", enc(filename)))?;
    Ok(Arc::from(d.bytes))
}

impl Page for CapturesPage {
    fn on_enter(&mut self, _route: &kalkmate_core::Route) {
        self.data.invalidate();
        self.opened = None;
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.data.needs_load() {
            let api = cx.api.clone();
            let dev = self.device.clone();
            self.data.request(ui.ctx(), move || {
                let path = if dev.is_empty() { "/api/admin/captures".to_string() } else { format!("/api/admin/captures?device={}", enc(&dev)) };
                api.get(&path)
            });
        }
        if let Some(err) = self.data.poll_error() {
            cx.toasts.error(err);
        }
        if let Some(res) = self.save.poll() {
            match res {
                Ok(Some(path)) => cx.toasts.success(format!("Zapisano {}", path.display())),
                Ok(None) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        // Odbiór pobranych miniatur
        let mut i = 0;
        while i < self.inflight.len() {
            if let Some(res) = self.inflight[i].1.poll() {
                let (name, _) = self.inflight.swap_remove(i);
                self.thumbs.insert(name, res.map_or(Thumb::Failed, Thumb::Ready));
            } else {
                i += 1;
            }
        }

        let loading = self.data.is_loading();
        let err = self.data.error().map(str::to_string);
        let p = pal(ui);
        let mut want: Vec<String> = Vec::new();
        let mut refresh = false;
        let mut new_device: Option<String> = None;
        let mut open_req: Option<String> = None;

        ui::page(ui, |ui| {
            ui::page_header(ui, "Galeria zdjęć", "Zdjęcia zadań wysłane do AI przez urządzenia", |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    refresh = true;
                }
            });

            if let Some(err) = &err
                && ui::error_retry(ui, err) {
                    refresh = true;
                }

            let Some(data) = self.data.data() else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie zdjęć…"));
                }
                return;
            };

            ui::columns(ui, 4, |c| {
                ui::stat(&mut c[0], "Wszystkie zdjęcia", &fmt::int(data.stats.total), "", Tone::Info);
                ui::stat(&mut c[1], if self.device.is_empty() { "Pokazane" } else { "Po filtrze" }, &fmt::int(data.stats.filtered), "", Tone::Success);
                ui::stat(&mut c[2], "Urządzenia", &fmt::int(data.stats.unique_devices), "", Tone::Warning);
                ui::stat(&mut c[3], "Całkowity rozmiar", &format!("{:.1} MB", data.stats.total_size_kb / 1024.0), "", Tone::Neutral);
            });

            ui::card(ui, |ui| {
                ui::field(ui, "Filtruj po urządzeniu", |ui| {
                    let selected = if self.device.is_empty() {
                        format!("Wszystkie ({})", data.stats.total)
                    } else {
                        let n = data.stats.by_device.iter().find(|d| d.device_id.eq_ignore_ascii_case(&self.device)).map_or(0, |d| d.count);
                        format!("{} ({})", self.device, n)
                    };
                    egui::ComboBox::from_id_salt("captures_device").selected_text(selected).width(320.0).show_ui(ui, |ui| {
                        if ui.selectable_label(self.device.is_empty(), format!("Wszystkie ({})", data.stats.total)).clicked() {
                            new_device = Some(String::new());
                        }
                        for d in &data.stats.by_device {
                            let on = self.device.eq_ignore_ascii_case(&d.device_id);
                            if ui.selectable_label(on, format!("{} ({})", d.device_id, d.count)).clicked() {
                                new_device = Some(d.device_id.clone());
                            }
                        }
                    });
                });
            });

            ui::section(ui, "Zdjęcia", |ui| {
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            }, |ui| {
                if data.items.is_empty() {
                    ui::empty(ui, icons::IMAGES, "Brak zdjęć", "Brak zdjęć w wybranej kategorii.");
                    return;
                }
                let gap = 12.0;
                let avail = ui.available_width();
                let cols = (((avail + gap) / (200.0 + gap)).floor() as usize).max(1);
                let w = (avail - gap * (cols as f32 - 1.0)) / cols as f32;
                let h = w * 0.75;
                for chunk in data.items.chunks(cols) {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = gap;
                        for c in chunk {
                            let (rect, resp) = ui.allocate_exact_size(vec2(w, h), Sense::click());
                            if ui.is_rect_visible(rect) {
                                ui.painter().rect_filled(rect, 8, p.surface_alt);
                                match self.thumbs.get(&c.filename) {
                                    Some(Thumb::Ready(bytes)) => {
                                        egui::Image::from_bytes(uri(&c.filename), egui::load::Bytes::Shared(bytes.clone()))
                                            .fit_to_exact_size(rect.size())
                                            .corner_radius(8)
                                            .paint_at(ui, rect);
                                    }
                                    Some(Thumb::Failed) => {
                                        ui.painter().text(rect.center(), Align2::CENTER_CENTER, "Błąd pobierania", egui::TextStyle::Small.resolve(ui.style()), p.danger);
                                    }
                                    None => {
                                        want.push(c.filename.clone());
                                        ui.painter().text(rect.center(), Align2::CENTER_CENTER, "…", egui::TextStyle::Small.resolve(ui.style()), p.text_faint);
                                    }
                                }
                                // Podpis na dole kafelka
                                let strip = egui::Rect::from_min_max(egui::pos2(rect.left(), rect.bottom() - 34.0), rect.max);
                                ui.painter().rect_filled(strip, egui::CornerRadius { nw: 0, ne: 0, sw: 8, se: 8 }, p.surface.gamma_multiply(0.85));
                                ui.painter().text(strip.left_top() + vec2(8.0, 4.0), Align2::LEFT_TOP, &c.device_id, egui::TextStyle::Monospace.resolve(ui.style()), p.text);
                                ui.painter().text(
                                    strip.left_top() + vec2(8.0, 19.0),
                                    Align2::LEFT_TOP,
                                    fmt::datetime(&Value::String(c.timestamp.clone())),
                                    egui::TextStyle::Small.resolve(ui.style()),
                                    p.text_muted,
                                );
                                let stroke = if resp.hovered() { egui::Stroke::new(2.0, p.accent) } else { egui::Stroke::new(1.0, p.border) };
                                ui.painter().rect_stroke(rect, 8, stroke, egui::StrokeKind::Inside);
                            }
                            if resp.on_hover_cursor(egui::CursorIcon::PointingHand).clicked() {
                                open_req = Some(c.filename.clone());
                            }
                        }
                    });
                }
            });
        });

        // Zmiany z interfejsu
        if let Some(d) = new_device
            && d != self.device {
                self.device = d;
                refresh = true;
            }
        if refresh {
            self.data.invalidate();
        }
        if let Some(f) = open_req {
            self.opened = Some(f);
        }

        // Podgląd w oknie modalnym
        if let Some(name) = self.opened.clone() {
            self.show_modal(ui.ctx(), cx, &name, &mut want);
        }

        // Start pobierania brakujących miniatur (max kilka naraz)
        for name in want {
            if self.inflight.len() >= MAX_INFLIGHT {
                break;
            }
            if self.thumbs.contains_key(&name) || self.inflight.iter().any(|(n, _)| *n == name) {
                continue;
            }
            let api = cx.api.clone();
            let n = name.clone();
            self.inflight.push((name, kalkmate_core::spawn(ui.ctx(), move || fetch(&api, &n))));
        }
    }
}

impl CapturesPage {
    fn show_modal(&mut self, ctx: &egui::Context, cx: &mut Ctx, name: &str, want: &mut Vec<String>) {
        let Some(data) = self.data.data() else {
            self.opened = None;
            return;
        };
        let Some(idx) = data.items.iter().position(|c| c.filename == name) else {
            self.opened = None;
            return;
        };
        let item = data.items[idx].clone();
        let prev = idx.checked_sub(1).map(|i| data.items[i].filename.clone());
        let next = data.items.get(idx + 1).map(|c| c.filename.clone());
        let thumb = self.thumbs.get(name);
        if thumb.is_none() {
            want.push(name.to_string());
        }
        let p = theme::pal_ctx(ctx);
        let screen = ctx.content_rect().size();
        let img_size = vec2((screen.x * 0.7).clamp(320.0, 1000.0), (screen.y * 0.6).clamp(240.0, 760.0));

        let mut goto: Option<String> = None;
        let mut download = false;
        let modal = egui::Modal::new(egui::Id::unique("capture_modal")).show(ctx, |ui| {
            ui.set_max_width(img_size.x + 8.0);
            ui.label(theme::mono(&item.filename).color(p.text));
            ui.add_space(8.0);
            let (rect, _) = ui.allocate_exact_size(img_size, Sense::hover());
            ui.painter().rect_filled(rect, 8, p.surface_alt);
            match thumb {
                Some(Thumb::Ready(bytes)) => {
                    egui::Image::from_bytes(uri(&item.filename), egui::load::Bytes::Shared(bytes.clone())).fit_to_exact_size(rect.size()).corner_radius(8).paint_at(ui, rect);
                }
                Some(Thumb::Failed) => {
                    ui.painter().text(rect.center(), Align2::CENTER_CENTER, "Nie udało się pobrać zdjęcia", egui::TextStyle::Body.resolve(ui.style()), p.danger);
                }
                None => {
                    ui.painter().text(rect.center(), Align2::CENTER_CENTER, "Ładowanie…", egui::TextStyle::Body.resolve(ui.style()), p.text_faint);
                }
            }
            ui.add_space(8.0);
            ui::kv_grid(ui, "capture_kv", |ui| {
                ui::kv(ui, "Urządzenie", theme::mono(&item.device_id).color(p.text));
                ui::kv(ui, "Rozmiar", egui::RichText::new(format!("{} kB", item.size_kb.round() as i64)).color(p.text));
                ui::kv(ui, "Czas", egui::RichText::new(fmt::datetime(&Value::String(item.timestamp.clone()))).color(p.text));
            });
            ui.add_space(10.0);
            ui.horizontal(|ui| {
                if ui.add_enabled_ui(prev.is_some(), |ui| ui::button(ui, icons::CARET_LEFT, "Nowsze")).inner.clicked() {
                    goto = prev.clone();
                }
                if ui.add_enabled_ui(next.is_some(), |ui| ui::button(ui, icons::CARET_RIGHT, "Starsze")).inner.clicked() {
                    goto = next.clone();
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui::button(ui, icons::X, "Zamknij").clicked() {
                        ui.close();
                    }
                    if ui.add_enabled_ui(!self.save.is_running(), |ui| ui::button_primary(ui, icons::DOWNLOAD_SIMPLE, "Pobierz")).inner.clicked() {
                        download = true;
                    }
                });
            });
        });
        let (left, right) = ctx.input(|i| (i.key_pressed(egui::Key::ArrowLeft), i.key_pressed(egui::Key::ArrowRight)));
        if left && prev.is_some() {
            goto = prev.clone();
        }
        if right && next.is_some() {
            goto = next.clone();
        }
        if download {
            let api = cx.api.clone();
            let cached = if let Some(Thumb::Ready(b)) = self.thumbs.get(name) { Some(b.clone()) } else { None };
            let fname = item.filename.clone();
            self.save.start(ctx, move || {
                let bytes = match cached {
                    Some(b) => b,
                    None => fetch(&api, &fname)?,
                };
                desktop::save_dialog(&fname, "Zdjęcie JPEG", &["jpg"], &bytes).map_err(ApiError::Decode)
            });
        }
        if let Some(g) = goto {
            self.opened = Some(g);
        } else if modal.should_close() {
            self.opened = None;
        }
    }
}
