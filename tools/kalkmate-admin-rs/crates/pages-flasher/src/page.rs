//! Programator — wgrywanie firmware na kalkulatory (ESP32-S3) wprost z aplikacji.
//!
//! Ekran jest tylko interfejsem: całą robotę (esptool/espefuse, klucz Flash Encryption,
//! eFuse, KALKPROV, production_log.csv) wykonuje sprawdzony silnik Pythona
//! `tools/flasher` uruchomiony jako `--worker` (patrz `worker.rs`, `proto.rs`).
//! Walidacja i potwierdzenia też są po stronie silnika: `preflight` zwraca listę
//! potwierdzeń, a `flash` odmawia, jeśli któregoś brakuje.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

use kalkmate_core::egui::{self, Align, CornerRadius, Layout, Margin, RichText, Sense, Stroke, Vec2};
use kalkmate_core::theme::{self, pal, Palette};
use kalkmate_core::{desktop, icons, Api, spawn, ui, Ctx, Page, Route, Task, Toasts, Tone};
use serde_json::{json, Map, Value};

use crate::confirm::ConfirmDialog;
use crate::order_pick::{self, OrderPicker, Source};
use crate::box_link::BoxLinks;
use crate::proto::{self, ConfirmReq, Device, Event, Firmware, Hello, JobDone, JobStarted, KeyInfo, ProdLog, Reply};
use crate::worker::{Msg, Worker};

const LOG_CAP: usize = 5000;
const MAX_AUTO_RESTARTS: u32 = 3;
const PROD_LOG_LIMIT: u32 = 50;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
enum Mode {
    #[default]
    Dev,
    ProdDev,
    ProdRel,
}

impl Mode {
    const ALL: [Mode; 3] = [Mode::Dev, Mode::ProdDev, Mode::ProdRel];

    fn as_str(self) -> &'static str {
        match self {
            Mode::Dev => "DEV",
            Mode::ProdDev => "PROD_DEV",
            Mode::ProdRel => "PROD_REL",
        }
    }

    fn title(self) -> &'static str {
        match self {
            Mode::Dev => "DEV — tylko firmware",
            Mode::ProdDev => "PROD_DEV — firmware + Flash Encryption",
            Mode::ProdRel => "PROD_REL — Flash Encryption Release",
        }
    }

    fn desc(self) -> &'static str {
        match self {
            Mode::Dev => "Prototypy i testy. Bez szyfrowania; odmawia na chipie z włączonym Flash Encryption.",
            Mode::ProdDev => "Linia montażowa: szyfrowanie w trybie Development — można jeszcze przeflashować podczas QC.",
            Mode::ProdRel => "PERMANENTNIE blokuje urządzenie (eFuse), przy pakowaniu do klienta. Świeży chip: w jednym przebiegu klucz FE + szyfrowanie (jak PROD_DEV), start, kod/język i test kamery (skieruj ją na oświetloną, zadrukowaną kartkę) — Release dopiero po ich powodzeniu. Chip po PROD_DEV też działa.",
        }
    }

    fn badge(self) -> (&'static str, Tone) {
        match self {
            Mode::Dev => ("odwracalne", Tone::Neutral),
            Mode::ProdDev => ("eFuse: szyfrowanie", Tone::Warning),
            Mode::ProdRel => ("NIEODWRACALNE", Tone::Danger),
        }
    }

    fn is_prod(self) -> bool {
        self != Mode::Dev
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Level {
    Info,
    Ok,
    Step,
    Warn,
    Err,
    Cmd,
    Tool,
    Dev,
}

impl Level {
    fn parse(s: &str) -> Self {
        match s {
            "ok" => Level::Ok,
            "step" => Level::Step,
            "warn" => Level::Warn,
            "err" => Level::Err,
            "cmd" => Level::Cmd,
            "tool" => Level::Tool,
            "dev" => Level::Dev,
            _ => Level::Info,
        }
    }

    fn color(self, p: &Palette) -> egui::Color32 {
        match self {
            Level::Info => p.text,
            Level::Ok => p.success,
            Level::Step => p.accent,
            Level::Warn => p.warning,
            Level::Err => p.danger,
            Level::Cmd => p.info,
            Level::Tool => p.text_faint,
            Level::Dev => p.text_muted,
        }
    }
}

struct LogLine {
    text: String,
    level: Level,
}

#[derive(Debug, Clone)]
struct FlashReq {
    mode: Mode,
    code: String,
    lang: Option<String>,
    wipe_rel: bool,
}

impl FlashReq {
    fn args(&self) -> Map<String, Value> {
        let mut m = Map::new();
        m.insert("mode".into(), json!(self.mode.as_str()));
        m.insert("code".into(), json!(self.code));
        m.insert("lang".into(), json!(self.lang));
        m.insert("wipe_rel".into(), json!(self.wipe_rel));
        m
    }
}

/// Łańcuch potwierdzeń po udanym `preflight`.
struct Pending {
    req: FlashReq,
    port: String,
    mac: String,
    queue: VecDeque<ConfirmReq>,
    accepted: Map<String, Value>,
}

#[derive(Default)]
pub struct FlasherPage {
    worker: Option<Worker>,
    worker_error: Option<String>,
    restarts: u32,
    respawn_at: Option<Instant>,
    visible: bool,
    /// Ostatnie linie stderr / nie-JSON ze stdout (diagnoza, gdy silnik padnie).
    tail: VecDeque<String>,
    notices: Vec<(Tone, String)>,

    hello: Option<Hello>,
    config: Map<String, Value>,
    bauds: Vec<u32>,
    firmware: Option<Firmware>,
    key: Option<KeyInfo>,
    device: Device,
    status: (String, String),
    busy: bool,
    step: Option<(u32, u32, String)>,
    job: Option<JobStarted>,
    result: Option<JobDone>,
    /// Podgląd zdjęć z testu kamery (tylko ostatnie urządzenie — tekstury zwalniane przy następnym).
    shots: Vec<Shot>,
    shots_pending: Option<proto::CameraResult>,
    shots_task: Option<Task<Vec<(Shot, Option<egui::ColorImage>)>>>,
    log: VecDeque<LogLine>,
    label_ports: Vec<String>,
    prod_log: Option<ProdLog>,

    // formularz
    mode: Mode,
    code: String,
    lang: Option<String>,
    lang_init: bool,
    wipe_rel: bool,
    label_id: String,
    label_id_mac: Option<String>,
    label_printing: bool,
    label_feed: Option<f64>,

    // kod AI z zamówienia
    picker: OrderPicker,
    /// Skąd pochodzi kod w polu (ustawiane przez „Użyj”, kasowane po ręcznej zmianie kodu).
    source: Option<Source>,
    /// Źródło zamrożone w chwili startu programowania — do notatki po sukcesie.
    flash_source: Option<Source>,
    /// Do zapisania w `ui()` (tam jest `Api`): źródło, MAC, wersja firmware.
    note_todo: Option<(Source, String, String)>,
    /// Tokeny z pudełka: powiązania licencji z zaprogramowanymi kalkulatorami.
    box_links: BoxLinks,
    /// Do powiązania w `ui()`: źródło, MAC.
    box_todo: Option<(Source, String)>,
    api: Option<Api>,
    reveal_code: bool,

    // ustawienia (edytowane lokalnie, zapis przyciskiem)
    set_esptool: String,
    set_espefuse: String,
    set_espsecure: String,
    set_baud: u32,
    settings_loaded: bool,

    // potwierdzenia
    awaiting_preflight: Option<FlashReq>,
    pending: Option<Pending>,
    dialog: ConfirmDialog,
    key_dialog: ConfirmDialog,
    folder_task: Option<Task<Option<std::path::PathBuf>>>,
    new_key: Option<(String, String)>,
}

/// Szerokość podglądu zdjęcia z testu kamery (px).
const PHOTO_W: f32 = 640.0;

/// Jedno zdjęcie z testu kamery w karcie wyniku.
struct Shot {
    path: String,
    caption: String,
    ok: bool,
    texture: Option<egui::TextureHandle>,
}

/// Wczytaj i zmniejsz zdjęcia (wątek tła).
fn load_shots(cam: &proto::CameraResult) -> Vec<(Shot, Option<egui::ColorImage>)> {
    cam.photos
        .iter()
        .map(|path| {
            // „…_tryb3.jpg” -> „tryb 3”
            let mode = path.rsplit_once("_tryb").and_then(|(_, m)| m.strip_suffix(".jpg")).unwrap_or("?");
            let check = cam.photo_checks.iter().find(|c| &c.path == path);
            let caption = match check {
                Some(c) => format!("Zdjęcie (tryb {mode}) — {}", c.text),
                None => format!("Zdjęcie (tryb {mode})"),
            };
            let img = image::open(path).ok().map(|i| {
                let t = i.thumbnail(PHOTO_W as u32 * 2, PHOTO_W as u32 * 2).to_rgba8();
                egui::ColorImage::from_rgba_unmultiplied([t.width() as usize, t.height() as usize], t.as_raw())
            });
            let ok = check.is_none_or(|c| c.verdict == "OK");
            (Shot { path: path.clone(), caption, ok, texture: None }, img)
        })
        .collect()
}

impl FlasherPage {
    /// Trwa programowanie (np. do etykiety w menu bocznym).
    pub fn is_busy(&self) -> bool {
        self.busy
    }

    /// Obsługa zdarzeń, gdy ekran jest niewidoczny (programowanie trwa dalej,
    /// wynik pojawia się jako powiadomienie). Wołaj co klatkę z powłoki aplikacji.
    pub fn background(&mut self, toasts: &mut Toasts) {
        if self.worker.is_some() {
            self.pump(toasts);
        }
    }

    // --- proces silnika ---------------------------------------------------------------

    fn ensure_worker(&mut self, ctx: &egui::Context) {
        if self.worker.is_some() {
            return;
        }
        if let Some(at) = self.respawn_at {
            if Instant::now() < at {
                ctx.request_repaint_after(Duration::from_millis(300));
                return;
            }
        } else if self.worker_error.is_some() {
            return; // czeka na „Uruchom ponownie”
        }
        self.respawn_at = None;
        match Worker::spawn(ctx) {
            Ok(w) => {
                self.worker = Some(w);
                self.worker_error = None;
                self.tail.clear();
                self.send("set_detect", json!({"on": self.visible}));
                self.send("production_log", json!({"limit": PROD_LOG_LIMIT}));
            }
            Err(e) => {
                self.worker_error = Some(e);
                self.respawn_at = None;
            }
        }
    }

    fn restart_worker(&mut self) {
        self.worker = None;
        self.worker_error = None;
        self.respawn_at = None;
        self.restarts = 0;
        self.settings_loaded = false;
    }

    fn send(&mut self, cmd: &str, args: Value) {
        let res = match &mut self.worker {
            Some(w) => w.send(cmd, args),
            None => Err("Programator nie działa".into()),
        };
        if let Err(e) = res {
            self.notices.push((Tone::Danger, e));
        }
    }

    fn pump(&mut self, toasts: &mut Toasts) {
        let msgs = match &mut self.worker {
            Some(w) => w.poll(),
            None => Vec::new(),
        };
        for m in msgs {
            match m {
                Msg::Event(ev) => self.on_event(*ev),
                Msg::Text(t) => {
                    self.push_log(t.clone(), Level::Err);
                    self.push_tail(t);
                }
                Msg::Stderr(t) => {
                    self.push_log(format!("[stderr] {t}"), Level::Dev);
                    self.push_tail(t);
                }
                Msg::Exited => self.on_exit(),
            }
        }
        for (tone, text) in self.notices.drain(..) {
            match tone {
                Tone::Success => toasts.success(text),
                Tone::Danger => toasts.error(text),
                _ => toasts.info(text),
            }
        }
    }

    fn push_tail(&mut self, t: String) {
        self.tail.push_back(t);
        while self.tail.len() > 6 {
            self.tail.pop_front();
        }
    }

    fn on_exit(&mut self) {
        let code = self.worker.as_mut().and_then(Worker::exit_code);
        self.worker = None;
        self.awaiting_preflight = None;
        self.pending = None;
        if self.busy {
            self.busy = false;
            self.step = None;
            self.result = Some(JobDone {
                ok: false,
                error: "Proces programatora zakończył się w trakcie programowania — sprawdź urządzenie i production_log.csv, NIE WYSYŁAJ".into(),
                mac: self.job.as_ref().map(|j| j.mac.clone()).unwrap_or_default(),
                mode: self.job.as_ref().map(|j| j.mode.clone()).unwrap_or_default(),
                ..Default::default()
            });
            self.notices.push((Tone::Danger, "Programator przerwał pracę w trakcie programowania".into()));
        }
        self.device = Device::default();
        let mut msg = format!("Silnik programatora zakończył działanie{}", code.map(|c| format!(" (kod {c})")).unwrap_or_default());
        if !self.tail.is_empty() {
            msg.push_str(":\n");
            msg.push_str(&self.tail.iter().cloned().collect::<Vec<_>>().join("\n"));
        }
        self.push_log(msg.clone(), Level::Err);
        if self.restarts < MAX_AUTO_RESTARTS {
            self.restarts += 1;
            self.respawn_at = Some(Instant::now() + Duration::from_secs(2));
            self.worker_error = Some(msg);
        } else {
            self.respawn_at = None;
            self.worker_error = Some(msg);
        }
    }

    fn push_log(&mut self, text: String, level: Level) {
        self.log.push_back(LogLine { text, level });
        while self.log.len() > LOG_CAP {
            self.log.pop_front();
        }
    }

    fn on_event(&mut self, ev: Event) {
        match ev {
            Event::Hello(h) => {
                if !self.lang_init {
                    self.lang = (!h.default_lang.is_empty()).then(|| h.default_lang.clone());
                    self.lang_init = true;
                }
                if h.protocol != proto::PROTOCOL {
                    self.notices.push((Tone::Danger, format!("Niezgodna wersja programatora (protokół {}, oczekiwano {})", h.protocol, proto::PROTOCOL)));
                }
                self.hello = Some(h);
            }
            Event::Config { values, bauds } => {
                self.config = values;
                if !bauds.is_empty() {
                    self.bauds = bauds;
                }
                if !self.settings_loaded {
                    self.load_settings_form();
                }
            }
            Event::Firmware(f) => self.firmware = Some(f),
            Event::Key(k) => self.key = Some(k),
            Event::Device(d) => {
                if d.state == "ready" && d.mac != self.label_id_mac {
                    // pole etykiety podąża za podłączonym urządzeniem
                    self.label_id = d.mac.clone().unwrap_or_default();
                    self.label_id_mac = d.mac.clone();
                }
                if d.state == "reading" {
                    // nowe urządzenie — stary wynik już nie dotyczy
                    self.result = None;
                    self.step = None;
                }
                self.device = d;
            }
            Event::Status { text, tone } => self.status = (text, tone),
            Event::Busy { busy } => {
                self.busy = busy;
                if let Some(w) = &mut self.worker {
                    w.job_running = busy;
                }
            }
            Event::Log { text, level } => self.push_log(text, Level::parse(&level)),
            Event::Step { index, total, text } => self.step = Some((index, total.max(1), text)),
            Event::JobStarted(j) => {
                self.result = None;
                self.step = Some((0, 6, "Start".into()));
                self.job = Some(j);
            }
            Event::JobDone(d) => {
                if d.ok
                    && d.code
                    && let Some(src) = self.flash_source.take()
                {
                    self.box_todo = Some((src.clone(), d.mac.clone()));
                    if self.picker.add_note {
                        self.note_todo = Some((src, d.mac.clone(), d.fw_version.clone().unwrap_or_else(|| "?".into())));
                    }
                }
                if d.ok {
                    self.notices.push((Tone::Success, format!("Zaprogramowano {} ({})", d.mac, d.mode)));
                } else {
                    self.notices.push((Tone::Danger, format!("Programowanie {} nieudane: {}", d.mac, d.error)));
                }
                if !d.ok {
                    self.step = None;
                }
                self.shots.clear();
                self.shots_task = None;
                self.shots_pending = d.camera.as_ref().filter(|c| !c.photos.is_empty()).cloned();
                self.result = Some(d);
            }
            Event::LabelPorts { ports, selected } => {
                self.label_ports = ports;
                if !selected.is_empty() {
                    self.config.insert("label_printer_port".into(), json!(selected));
                }
            }
            Event::LabelResult { ok, device_id, error } => {
                self.label_printing = false;
                let device_id = if device_id.is_empty() { "testowa".to_string() } else { device_id };
                if ok {
                    self.notices.push((Tone::Success, format!("Etykieta {device_id}: wydrukowana")));
                } else {
                    self.notices.push((Tone::Danger, format!("Etykieta {device_id}: {error}")));
                }
            }
            Event::ProductionLog(l) => self.prod_log = Some(l),
            Event::Reply(r) => self.on_reply(r),
            Event::Fatal { error } => {
                self.restarts = MAX_AUTO_RESTARTS; // błąd konfiguracji — bez automatycznych restartów
                self.push_tail(error.clone());
                self.push_log(format!("BŁĄD silnika: {error}"), Level::Err);
            }
            Event::Unknown => {}
        }
    }

    fn on_reply(&mut self, r: Reply) {
        let cmd = r.cmd.clone().unwrap_or_default();
        if !r.ok {
            match cmd.as_str() {
                "preflight" => {
                    self.awaiting_preflight = None;
                    self.push_log(format!("[!] Nie zaczynam: {}", r.error), Level::Err);
                }
                "flash" => {
                    self.pending = None;
                    self.push_log(format!("[!] Odmowa programowania: {}", r.error), Level::Err);
                }
                "print_label" | "print_test_label" => self.label_printing = false,
                _ => {}
            }
            if cmd != "shutdown" {
                self.notices.push((Tone::Danger, r.error));
            }
            return;
        }
        match cmd.as_str() {
            "preflight" => {
                let Some(req) = self.awaiting_preflight.take() else { return };
                let queue: VecDeque<ConfirmReq> = r.confirms().into();
                self.pending = Some(Pending {
                    req,
                    port: r.str("port").unwrap_or_default().to_string(),
                    mac: r.str("mac").unwrap_or_default().to_string(),
                    queue,
                    accepted: Map::new(),
                });
                self.advance_confirms();
            }
            "flash" => self.pending = None,
            "generate_key" => {
                let sha = r.str("sha256").unwrap_or_default().to_string();
                let path = r.str("path").unwrap_or_default().to_string();
                self.notices.push((Tone::Success, "Wygenerowano nowy klucz FE — zrób backup offline".into()));
                self.new_key = Some((sha, path));
            }
            "set_config" => {
                self.settings_loaded = false;
                self.notices.push((Tone::Success, "Zapisano ustawienia programatora".into()));
            }
            "set_firmware_dir" => self.notices.push((Tone::Success, format!("Firmware: {}", r.str("dir").unwrap_or_default()))),
            "print_label" => {}
            _ => {}
        }
    }

    fn load_settings_form(&mut self) {
        let s = |k: &str| self.config.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
        self.set_esptool = s("esptool");
        self.set_espefuse = s("espefuse");
        self.set_espsecure = s("espsecure");
        self.set_baud = self.config.get("baud").and_then(Value::as_u64).unwrap_or(921_600) as u32;
        self.settings_loaded = true;
    }

    // --- flashowanie ------------------------------------------------------------------

    fn start_flash(&mut self) {
        let req = FlashReq { mode: self.mode, code: self.code.trim().to_string(), lang: self.lang.clone(), wipe_rel: self.wipe_rel };
        self.result = None;
        self.picker.note = None;
        self.flash_source = self.source.clone().filter(|s| s.matches_code(&req.code));
        self.send("preflight", Value::Object(req.args()));
        self.awaiting_preflight = Some(req);
    }

    fn advance_confirms(&mut self) {
        let Some(p) = &mut self.pending else { return };
        if let Some(next) = p.queue.pop_front() {
            let label = match next.kind.as_str() {
                "prod_rel" => "Programuj PROD_REL",
                "prod_rel_wipe" => "Wyczyść NVS i kontynuuj",
                "pin_key" => "Przypnij odcisk",
                "fw_warnings" => "Kontynuuj mimo to",
                _ => "Kontynuuj",
            };
            self.dialog.open(next, label);
            return;
        }
        let mut args = p.req.args();
        args.insert("port".into(), json!(p.port));
        args.insert("mac".into(), json!(p.mac));
        args.insert("confirmed".into(), Value::Object(p.accepted.clone()));
        self.send("flash", Value::Object(args));
    }

    fn flash_block_reason(&self) -> Option<String> {
        if self.worker.is_none() {
            return Some("Silnik programatora nie działa".into());
        }
        if self.busy {
            return Some("Trwa programowanie…".into());
        }
        if self.awaiting_preflight.is_some() || self.pending.is_some() {
            return Some("Czekam na potwierdzenie…".into());
        }
        match self.device.state.as_str() {
            "ready" => {}
            "reading" => return Some("Odczytuję MAC urządzenia…".into()),
            "error" => return Some(format!("Nie odczytano urządzenia: {}", self.device.msg)),
            "done" => return Some("To urządzenie jest już zaprogramowane — odłącz je i podłącz następne (albo „Odśwież”).".into()),
            _ => return Some("Podłącz kalkulator przez USB-C".into()),
        }
        if self.firmware.as_ref().is_some_and(|f| !f.ok) {
            return Some("Brak plików firmware — wybierz folder z binarkami".into());
        }
        let code = self.code.trim();
        if !code.is_empty() && !(code.len() == 4 && code.chars().all(|c| c.is_ascii_digit())) {
            return Some("Kod AI musi mieć dokładnie 4 cyfry (albo zostaw puste)".into());
        }
        if self.mode.is_prod()
            && let Some(k) = &self.key
            && !matches!(k.status.as_str(), "OK" | "NO_FP")
        {
            return Some(format!("{} wymaga poprawnego klucza Flash Encryption", self.mode.as_str()));
        }
        None
    }

    // --- rysowanie ------------------------------------------------------------------------

    fn hero(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let (tone, icon) = match self.status.1.as_str() {
            "ok" => (Tone::Success, icons::CHECK_CIRCLE),
            "err" => (Tone::Danger, icons::WARNING_OCTAGON),
            "warn" => (Tone::Warning, icons::WARNING_OCTAGON),
            "busy" => (Tone::Info, icons::LIGHTNING),
            "info" => (Tone::Accent, icons::PLUGS_CONNECTED),
            _ => (Tone::Neutral, icons::PLUG),
        };
        let (fg, bg) = tone.colors(p);
        ui::card(ui, |ui| {
            ui.horizontal(|ui| {
                let (rect, _) = ui.allocate_exact_size(Vec2::splat(52.0), Sense::hover());
                ui.painter().rect_filled(rect, CornerRadius::same(12), bg);
                ui.painter().text(rect.center(), egui::Align2::CENTER_CENTER, icon, egui::FontId::proportional(26.0), fg);
                ui.add_space(6.0);
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 4.0;
                    ui.label(theme::label("Status").color(p.text_faint));
                    let text = if self.worker.is_none() && self.worker_error.is_some() { "Programator nie działa".to_string() } else { status_text(&self.status.0) };
                    ui.label(RichText::new(text).text_style(egui::TextStyle::Heading).color(if tone == Tone::Neutral { p.text } else { fg }));
                    let sub = match (&self.job, self.busy) {
                        (Some(j), true) => format!(
                            "{} · {} · {}{}{}{}",
                            j.mode,
                            j.mac,
                            j.port,
                            if j.code { " · kod AI" } else { "" },
                            j.lang.as_ref().map(|l| format!(" · język {l}")).unwrap_or_default(),
                            if j.camera_test { " · test kamery" } else { "" }
                        ),
                        _ => match self.device.state.as_str() {
                            "none" | "" => "Podłącz kalkulator przez USB-C — wykrywam automatycznie (VID 303A)".into(),
                            _ => format!(
                                "{} · {}",
                                self.device.port.clone().unwrap_or_default(),
                                self.device.mac.clone().unwrap_or_else(|| "odczyt MAC…".into())
                            ),
                        },
                    };
                    ui.label(RichText::new(sub).color(p.text_muted));
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if self.busy {
                        ui.add(egui::Spinner::new().size(22.0));
                    }
                });
            });
            if let Some((i, total, text)) = &self.step {
                ui.add_space(10.0);
                let frac = *i as f32 / *total as f32;
                ui::progress(ui, frac, &format!("krok {i}/{total}"));
                ui.label(RichText::new(text).color(p.text_muted));
            }
            if let Some(r) = &self.result {
                ui.add_space(8.0);
                if r.ok {
                    let mut t = format!(
                        "Sukces: {} ({}, firmware v{}){}{}",
                        r.mac,
                        r.mode,
                        r.fw_version.clone().unwrap_or_else(|| "?".into()),
                        if r.code { ", kod AI wgrany" } else { "" },
                        r.lang.as_ref().map(|l| format!(", język {l}")).unwrap_or_default()
                    );
                    match r.label_printed {
                        Some(true) => t.push_str(", etykieta wydrukowana"),
                        Some(false) => t.push_str(", etykiety NIE wydrukowano (patrz log)"),
                        None => {}
                    }
                    t.push_str(". Odłącz urządzenie.");
                    ui::callout(ui, Tone::Success, &t);
                    if r.nvs_erased {
                        ui::callout(
                            ui,
                            Tone::Warning,
                            &format!("NVS wyczyszczony. Jeśli to urządzenie zwrócone od klienta / było już sparowane: Urządzenia → {} → „Reset tokenu”.", r.mac),
                        );
                    }
                } else {
                    ui::callout(ui, Tone::Danger, &format!("BŁĄD — NIE WYSYŁAJ. {}", r.error));
                    if r.mode == "PROD_REL" && !r.released {
                        ui::faint(ui, "Release NIE został spalony — urządzenie można przeflashować (np. po wymianie kamery / taśmy albo poprawieniu kadru).");
                    }
                }
                if let Some((tone, text)) = r.camera.as_ref().and_then(proto::camera_display) {
                    ui::callout(ui, cam_tone(tone), &text);
                }
                for shot in &self.shots {
                    let ok = shot.ok;
                    ui.add_space(4.0);
                    ui.label(RichText::new(&shot.caption).color(if ok { p.text_muted } else { p.danger }));
                    match &shot.texture {
                        Some(tex) => {
                            let w = ui.available_width().min(PHOTO_W);
                            let img = egui::Image::new(tex).max_width(w).corner_radius(CornerRadius::same(8)).sense(Sense::click());
                            if ui.add(img).on_hover_cursor(egui::CursorIcon::PointingHand).on_hover_text("Otwórz w pełnym rozmiarze").clicked() {
                                desktop::open_url(&shot.path);
                            }
                        }
                        None => {
                            ui::faint(ui, "Nie udało się wczytać podglądu.");
                        }
                    }
                }
                if self.shots_task.is_some() {
                    ui::spinner_row(ui, "Wczytuję zdjęcie…");
                }
            }
            let api = self.api.clone();
            self.box_links.show(ui, api.as_ref());
            self.picker.note_status(ui, api.as_ref());
        });
    }

    fn device_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let mut refresh = false;
        ui::section(
            ui,
            "Urządzenie",
            |ui| {
                if ui.add_enabled_ui(!self.busy && self.worker.is_some(), |ui| ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież (odczytaj MAC jeszcze raz)")).inner.clicked() {
                    refresh = true;
                }
                let (txt, tone) = match self.device.state.as_str() {
                    "ready" => ("Gotowe", Tone::Success),
                    "reading" => ("Odczyt MAC…", Tone::Info),
                    "error" => ("Błąd odczytu", Tone::Danger),
                    "done" => ("Zaprogramowane", Tone::Success),
                    _ => ("Brak", Tone::Neutral),
                };
                ui::badge(ui, if self.busy { "Programowanie" } else { txt }, if self.busy { Tone::Info } else { tone });
            },
            |ui| {
                let d = &self.device;
                let dash = || "—".to_string();
                ui::kv_grid(ui, "flasher_dev", |ui| {
                    ui::kv(ui, "Port", theme::mono(d.port.clone().unwrap_or_else(dash)));
                    ui.label(RichText::new("MAC / Device ID").color(p.text_muted));
                    ui.horizontal(|ui| {
                        ui.label(theme::mono(d.mac.clone().unwrap_or_else(dash)).size(15.0).color(p.text));
                        if let Some(mac) = &d.mac
                            && ui::icon_button(ui, icons::COPY, "Kopiuj ID").clicked()
                        {
                            ui.ctx().copy_text(mac.clone());
                        }
                    });
                    ui.end_row();
                    ui::kv(ui, "Chip", RichText::new(d.chip.clone().unwrap_or_else(dash)));
                    let vp = match (d.vid, d.pid) {
                        (Some(v), Some(p)) => format!("{v:04X}:{p:04X}"),
                        _ => dash(),
                    };
                    ui::kv(ui, "VID:PID", theme::mono(vp));
                });
                if self.device.state == "error" && !self.device.msg.is_empty() {
                    ui::callout(ui, Tone::Danger, &self.device.msg);
                }
                if self.device.others > 0 {
                    ui::callout(ui, Tone::Warning, &format!("Podłączonych jest więcej urządzeń ESP32 (+{}) — programuję pierwsze. Odłącz pozostałe.", self.device.others));
                }
                if self.device.state.is_empty() || self.device.state == "none" {
                    ui::faint(ui, "Pierwszy flash świeżej płytki: przytrzymaj BOOT, naciśnij RESET, puść RESET, puść BOOT.");
                }
            },
        );
        if refresh {
            self.result = None;
            self.step = None;
            self.send("refresh_device", Value::Null);
        }
    }

    fn program_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let mut go = false;
        ui::section(ui, "Programowanie", |_| {}, |ui| {
            let locked = self.busy || self.pending.is_some() || self.awaiting_preflight.is_some();
            ui.add_enabled_ui(!locked, |ui| {
                ui.spacing_mut().item_spacing.y = 6.0;
                for m in Mode::ALL {
                    if mode_option(ui, m, self.mode == m).clicked() {
                        self.mode = m;
                    }
                }
                ui.add_space(6.0);
                // Silnik czyści NVS + otadata w KAŻDYM trybie: test kamery (i kod AI / język)
                // działa tylko w oknie prowizjonowania na świeżym NVS. wipe_rel zostaje w
                // protokole dla zgodności (silnik go ignoruje).
                self.wipe_rel = true;
                let mut always = true;
                ui.add_enabled(false, egui::Checkbox::new(&mut always, "NVS + otadata czyszczone zawsze + test kamery (jedno zdjęcie)"));
                ui::faint(ui, "Na czas testu skieruj kamerę na dobrze oświetloną, zadrukowaną kartkę — firmware ocenia treść zdjęcia.");
                ui::callout(
                    ui,
                    Tone::Warning,
                    "Każdy tryb (także PROD_REL) ZAWSZE czyści NVS + otadata (token urządzenia, WiFi z QC, kod AI, historia, powiązanie z kontem) — test kamery i kod AI działają tylko na świeżym NVS. Brak zdjęcia albo złe zdjęcie (pasy, czarne, puste) = FAIL (w PROD_REL przed Release). Reflash urządzenia ZWRÓCONEGO od klienta / zarejestrowanego w QC: po programowaniu kliknij „Reset tokenu” dla tego MAC w Urządzeniach, inaczej serwer odrzuci nowy token.",
                );
                ui.add_space(4.0);
                if let Some(api) = self.api.clone()
                    && let Some(pk) = self.picker.show(ui, &api, locked)
                {
                    self.code = pk.code;
                    let mut msg = format!("Kod AI z zamówienia {}", pk.source.label());
                    match order_pick::lang_for_country(&pk.country) {
                        Some(l) if self.hello.as_ref().is_some_and(|h| h.langs.iter().any(|x| x.code == l)) => {
                            self.lang = Some(l.to_string());
                            msg.push_str(&format!("; język: {l} (kraj {})", pk.country.to_uppercase()));
                        }
                        _ => msg.push_str("; język bez zmian"),
                    }
                    self.source = Some(pk.source);
                    self.reveal_code = false;
                    self.notices.push((Tone::Info, msg));
                }
                ui.add_space(4.0);
                ui.horizontal(|ui| {
                    ui::field(ui, "Kod AI klienta (4 cyfry)", |ui| {
                        ui.add(
                            egui::TextEdit::singleline(&mut self.code)
                                .password(self.source.is_some() && !self.reveal_code)
                                .char_limit(4)
                                .hint_text("puste")
                                .font(egui::FontId::new(17.0, egui::FontFamily::Monospace))
                                .align(egui::Align2::CENTER_CENTER)
                                .desired_width(90.0),
                        );
                    });
                    self.code.retain(|c| c.is_ascii_digit());
                    if self.source.as_ref().is_some_and(|s| !s.matches_code(&self.code)) {
                        self.source = None; // kod zmieniony ręcznie — nie pochodzi już z zamówienia
                    }
                    if self.source.is_some() {
                        let (icon, tip) = if self.reveal_code { (icons::EYE_SLASH, "Zasłoń kod") } else { (icons::EYE, "Pokaż kod") };
                        if ui::icon_button(ui, icon, tip).clicked() {
                            self.reveal_code = !self.reveal_code;
                        }
                    }
                    ui.add_space(12.0);
                    ui::field(ui, "Język kalkulatora", |ui| {
                        let langs = self.hello.as_ref().map(|h| h.langs.clone()).unwrap_or_default();
                        let cur = self
                            .lang
                            .as_ref()
                            .and_then(|c| langs.iter().find(|l| &l.code == c).map(|l| l.name.clone()))
                            .unwrap_or_else(|| "bez zmian (domyślny EN)".into());
                        egui::ComboBox::from_id_salt("flasher_lang").width(220.0).selected_text(cur).show_ui(ui, |ui| {
                            if ui.selectable_label(self.lang.is_none(), "bez zmian (domyślny EN)").clicked() {
                                self.lang = None;
                            }
                            for l in &langs {
                                if ui.selectable_label(self.lang.as_deref() == Some(l.code.as_str()), &l.name).clicked() {
                                    self.lang = Some(l.code.clone());
                                }
                            }
                        });
                    });
                });
                ui::faint(ui, "Puste pole = zostaje domyślny kod 1111. Podany kod i język muszą się wgrać (KALKPROV), inaczej FAIL. Kod nie trafia do logów.");
            });

            ui.add_space(8.0);
            if let Some(src) = self.source.clone() {
                ui.horizontal(|ui| {
                    ui.label(RichText::new(icons::LINK).color(p.accent));
                    ui.label(theme::strong(format!("Kod z: {}", src.label())).color(p.text));
                    if ui::icon_button(ui, icons::X, "Odłącz kod od zamówienia (kod zostaje w polu)").clicked() {
                        self.source = None;
                    }
                });
                ui.checkbox(&mut self.picker.add_note, "Po udanym programowaniu dopisz notatkę do zamówienia (bez kodu AI)");
                ui.add_space(4.0);
            }
            let block = self.flash_block_reason();
            let danger = self.mode == Mode::ProdRel;
            let text = if self.busy {
                format!("{}  Programuję…", icons::HOURGLASS)
            } else if danger {
                format!("{}  Programuj PROD_REL (nieodwracalne)", icons::LOCK_KEY)
            } else {
                format!("{}  Programuj ({})", icons::LIGHTNING, self.mode.as_str())
            };
            let (fill, fg) = if danger { (p.danger, p.surface) } else { (p.accent, p.on_accent) };
            let btn = egui::Button::new(RichText::new(text).size(17.0).family(theme::semibold()).color(fg))
                .fill(fill)
                .stroke(Stroke::NONE)
                .corner_radius(CornerRadius::same(10))
                .min_size(Vec2::new(ui.available_width(), 48.0));
            if ui.add_enabled(block.is_none(), btn).on_hover_cursor(egui::CursorIcon::PointingHand).clicked() {
                go = true;
            }
            if let Some(reason) = block {
                ui.vertical_centered(|ui| ui.label(RichText::new(reason).color(p.text_muted)));
            }
        });
        if go {
            self.start_flash();
        }
    }

    fn log_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let mut copy = false;
        let mut clear = false;
        ui::section(
            ui,
            "Log",
            |ui| {
                if ui::icon_button(ui, icons::TRASH, "Wyczyść log").clicked() {
                    clear = true;
                }
                if ui::icon_button(ui, icons::COPY, "Kopiuj cały log").clicked() {
                    copy = true;
                }
            },
            |ui| {
                egui::Frame::new()
                    .fill(p.surface_alt)
                    .corner_radius(CornerRadius::same(8))
                    .inner_margin(Margin::symmetric(10, 8))
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        let row_h = ui.text_style_height(&egui::TextStyle::Monospace) + 2.0;
                        let n = self.log.len();
                        egui::ScrollArea::both()
                            .id_salt("flasher_log")
                            .max_height(640.0)
                            .min_scrolled_height(640.0)
                            .auto_shrink([false, false])
                            .stick_to_bottom(true)
                            .show_rows(ui, row_h, n, |ui, range| {
                                ui.spacing_mut().item_spacing.y = 2.0;
                                for line in self.log.range(range) {
                                    ui.add(egui::Label::new(theme::mono(&line.text).color(line.level.color(p))).wrap_mode(egui::TextWrapMode::Extend));
                                }
                            });
                        if n == 0 {
                            ui.label(theme::mono("(pusto)").color(p.text_faint));
                        }
                    });
            },
        );
        if copy {
            let all = self.log.iter().map(|l| l.text.as_str()).collect::<Vec<_>>().join("\n");
            ui.ctx().copy_text(all);
            self.notices.push((Tone::Info, "Skopiowano log do schowka".into()));
        }
        if clear {
            self.log.clear();
        }
    }

    fn firmware_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let mut pick = false;
        ui::section(
            ui,
            "Firmware",
            |ui| {
                if ui.add_enabled_ui(!self.busy && self.folder_task.is_none() && self.worker.is_some(), |ui| ui::button(ui, icons::FOLDER_OPEN, "Zmień folder…")).inner.clicked() {
                    pick = true;
                }
            },
            |ui| {
                let Some(f) = &self.firmware else {
                    ui::spinner_row(ui, "Wczytuję…");
                    return;
                };
                ui.horizontal(|ui| {
                    ui.label(RichText::new(format!("v{}", f.version.clone().unwrap_or_else(|| "?".into()))).text_style(theme::ts_stat()).color(if f.ok { p.text } else { p.text_faint }));
                    if f.in_image == Some(true) {
                        ui::badge(ui, "potwierdzona w obrazie", Tone::Success);
                    } else if f.version.is_some() && f.ok {
                        ui::badge(ui, "niepotwierdzona", Tone::Warning);
                    }
                });
                if let Some(src) = &f.version_source {
                    ui::faint(ui, format!("Źródło wersji: {src}"));
                }
                if !f.missing.is_empty() {
                    let names: Vec<String> = f.missing.iter().map(|m| m.rsplit(['/', '\\']).next().unwrap_or(m).to_string()).collect();
                    ui::callout(ui, Tone::Danger, &format!("Brak plików: {}", names.join(", ")));
                }
                for w in &f.warnings {
                    ui::callout(ui, Tone::Warning, w);
                }
                if !f.files.is_empty() {
                    egui::Grid::new("flasher_fw_files").num_columns(3).spacing([12.0, 4.0]).show(ui, |ui| {
                        for name in ["bootloader", "partitions", "firmware"] {
                            if let Some(file) = f.files.get(name) {
                                ui.label(RichText::new(format!("{name}.bin")).color(p.text_muted));
                                ui.label(theme::mono(kalkmate_core::fmt::bytes(file.size)).color(p.text));
                                ui.label(theme::mono(short(&file.sha256, 12)).color(p.text_faint)).on_hover_text(format!("SHA-256 {}\n{}", file.sha256, file.path));
                                ui.end_row();
                            }
                        }
                    });
                }
                ui::faint(ui, &f.dir);
            },
        );
        if pick {
            let start = self.firmware.as_ref().map(|f| f.dir.clone()).unwrap_or_default();
            self.folder_task = Some(spawn(ui.ctx(), move || {
                let mut d = rfd::FileDialog::new().set_title("Folder z firmware (bootloader.bin, partitions.bin, firmware.bin)");
                if std::path::Path::new(&start).is_dir() {
                    d = d.set_directory(&start);
                }
                d.pick_folder()
            }));
        }
    }

    fn key_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let mut generate = false;
        ui::section(ui, "Klucz Flash Encryption", |_| {}, |ui| {
            let Some(k) = &self.key else {
                ui::spinner_row(ui, "Wczytuję…");
                return;
            };
            let (txt, tone) = match k.status.as_str() {
                "OK" => ("Odcisk zgodny", Tone::Success),
                "NO_FP" => ("Odcisk nieprzypięty", Tone::Warning),
                "NO_KEY" => ("Brak klucza", Tone::Warning),
                "BAD_LEN" => ("Zły rozmiar", Tone::Danger),
                "MISMATCH" => ("NIEZGODNY", Tone::Danger),
                _ => ("Błąd", Tone::Danger),
            };
            ui.horizontal(|ui| {
                ui::badge(ui, txt, tone);
                ui.label(RichText::new("dla PROD_DEV / PROD_REL").color(p.text_faint));
            });
            match k.status.as_str() {
                "OK" | "NO_FP" => {
                    ui.label(theme::mono(format!("64 B · SHA-256 {}", short(k.sha256.as_deref().unwrap_or(""), 16))).color(p.text))
                        .on_hover_text(k.sha256.clone().unwrap_or_default());
                    if k.status == "NO_FP" {
                        ui::faint(ui, "Przy pierwszym programowaniu PROD zapytam o przypięcie odcisku (porównaj SHA-256 z backupem).");
                    }
                }
                "NO_KEY" => {
                    ui.label(RichText::new("DEV działa bez klucza. PROD wymaga produkcyjnego klucza 64 B z OFFLINE backupu (pendrive w sejfie) — skopiuj go do folderu kluczy. NIE używaj pliku z „Klucze kalkmate” (stary, skompromitowany klucz 32 B).").color(p.text_muted));
                }
                _ => ui::callout(ui, Tone::Danger, &k.msg),
            }
            ui::faint(ui, &k.path);
            if let Some((sha, path)) = &self.new_key {
                ui::callout(
                    ui,
                    Tone::Danger,
                    &format!("ZRÓB BACKUP TERAZ: {path}\nSHA-256: {sha}\nSkopiuj plik na nośnik OFFLINE (pendrive w sejfie, 2 kopie) i sprawdź SHA-256 kopii. Nie trzymaj go w repo, w chmurze ani w „Klucze kalkmate”."),
                );
            }
            if k.can_generate {
                ui.add_space(4.0);
                if ui.add_enabled_ui(!self.busy, |ui| ui::button_danger(ui, icons::KEY, "Wygeneruj nowy klucz FE…")).inner.clicked() {
                    generate = true;
                }
            }
        });
        if generate {
            let typed = self.hello.as_ref().map(|h| h.typed_new_key.clone()).filter(|s| !s.is_empty()).unwrap_or_else(|| "NOWY KLUCZ".into());
            self.key_dialog.open(
                ConfirmReq {
                    kind: "generate_key".into(),
                    title: "Nowy klucz Flash Encryption = NOWA SERIA".into(),
                    text: "Generujesz NOWY klucz FE (64 B, XTS-AES-256).\n\n\
                           • Urządzeń zaszyfrowanych innym kluczem NIE sflashujesz tym kluczem.\n\
                           • Jeśli masz produkcyjny klucz na backupie — PRZERWIJ i skopiuj go zamiast tego.\n\
                           • Utrata tego pliku = żadnej płytki tej serii nie sflashujesz już po USB."
                        .into(),
                    typed: Some(typed),
                    danger: true,
                },
                "Wygeneruj klucz",
            );
        }
    }

    fn label_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let mut cfg_change: Option<(&str, Value)> = None;
        let mut refresh_ports = false;
        let mut print = false;
        let mut test: Option<f64> = None;
        ui::section(ui, "Etykieta ID (Niimbot)", |_| {}, |ui| {
            if !self.hello.as_ref().is_some_and(|h| h.label_support) {
                ui::callout(ui, Tone::Warning, "Brak modułu etykiet (Pillow) w programatorze — druk niedostępny.");
                return;
            }
            let mut after = self.config.get("label_print_after_flash").and_then(Value::as_bool).unwrap_or(true);
            if ui.checkbox(&mut after, "Drukuj po udanym programowaniu").changed() {
                cfg_change = Some(("label_print_after_flash", json!(after)));
            }
            ui.horizontal(|ui| {
                let cur = self.config.get("label_printer_port").and_then(Value::as_str).unwrap_or_default().to_string();
                egui::ComboBox::from_id_salt("flasher_label_port")
                    .width(150.0)
                    .selected_text(if cur.is_empty() { "(wybierz port)".to_string() } else { cur.clone() })
                    .show_ui(ui, |ui| {
                        if self.label_ports.is_empty() {
                            ui.label(RichText::new("Brak portów Bluetooth").color(p.text_muted));
                        }
                        for port in &self.label_ports {
                            if ui.selectable_label(*port == cur, port).clicked() {
                                cfg_change = Some(("label_printer_port", json!(port)));
                            }
                        }
                    });
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież porty Bluetooth").clicked() {
                    refresh_ports = true;
                }
            });
            ui.horizontal(|ui| {
                ui.label("Wysuw po wydruku");
                let mut mm = self.label_feed.unwrap_or_else(|| self.config.get("label_feed_mm").and_then(Value::as_f64).unwrap_or(0.0));
                let r = ui.add(egui::DragValue::new(&mut mm).range(0.0..=5.0).speed(0.02).fixed_decimals(1).suffix(" mm")
                    .custom_parser(|s| s.trim().trim_end_matches("mm").trim().replace(',', ".").parse().ok()));
                if r.changed() {
                    self.label_feed = Some(mm);
                }
                // zapis dopiero po skończeniu, nie przy każdym ruchu myszy
                if !r.dragged() && !r.has_focus()
                    && let Some(mm) = self.label_feed.take()
                {
                    cfg_change = Some(("label_feed_mm", json!((mm * 10.0).round() / 10.0)));
                }
                if ui.add_enabled_ui(!self.label_printing && self.worker.is_some(), |ui| ui::button(ui, icons::PRINTER, "Etykieta testowa")).inner.clicked() {
                    test = Some((mm * 10.0).round() / 10.0);
                }
            });
            ui.horizontal(|ui| {
                ui.add(egui::TextEdit::singleline(&mut self.label_id).hint_text("ID / MAC (12 znaków hex)").font(egui::TextStyle::Monospace).desired_width(150.0));
                let ok_id = self.label_id.chars().filter(|c| c.is_ascii_hexdigit()).count() == 12;
                if ui.add_enabled_ui(ok_id && !self.label_printing && self.worker.is_some(), |ui| ui::button(ui, icons::PRINTER, "Drukuj")).inner.clicked() {
                    print = true;
                }
            });
            ui::faint(ui, "Code 128 z ID = MAC bez dwukropków (jak w panelu). Drukarka po Bluetooth (port COM „przez link Bluetooth”); błąd druku nie psuje programowania.");
        });
        if let Some((k, v)) = cfg_change {
            self.config.insert(k.into(), v.clone());
            self.send("set_config", json!({ "values": { k: v } }));
        }
        if refresh_ports {
            self.send("label_ports", Value::Null);
        }
        if let Some(mm) = test {
            self.label_printing = true;
            self.send("print_test_label", json!({ "feed_mm": mm }));
        }
        if print {
            self.label_printing = true;
            let id = self.label_id.clone();
            self.send("print_label", json!({ "device_id": id }));
        }
    }

    fn prod_log_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let mut refresh = false;
        let mut open: Option<String> = None;
        ui::section(
            ui,
            "Ostatnie programowania",
            |ui| {
                if let Some(l) = &self.prod_log
                    && l.exists
                    && ui::button(ui, icons::FILE_CSV, "Otwórz production_log.csv").clicked()
                {
                    open = Some(l.path.clone());
                }
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    refresh = true;
                }
            },
            |ui| {
                let Some(l) = &self.prod_log else {
                    ui::spinner_row(ui, "Wczytuję…");
                    return;
                };
                if let Some(pp) = &l.pending_path {
                    ui::callout(ui, Tone::Warning, &format!("Część wpisów trafiła do {pp} (production_log.csv był zablokowany, np. otwarty w Excelu)."));
                }
                if l.rows.is_empty() {
                    ui::empty(ui, icons::CPU, "Brak wpisów", "Każde programowanie (udane i nieudane) zapisuje się w production_log.csv.");
                    return;
                }
                ui::table(ui, "flasher_prod_log")
                    .column(egui_extras::Column::exact(140.0))
                    .column(egui_extras::Column::exact(130.0))
                    .column(egui_extras::Column::exact(100.0))
                    .column(egui_extras::Column::exact(70.0))
                    .column(egui_extras::Column::exact(80.0))
                    .column(egui_extras::Column::exact(80.0))
                    .column(egui_extras::Column::remainder().at_least(200.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        for t in ["Czas", "Urządzenie", "Tryb", "Wynik", "Wersja", "Kamera", "Szczegóły"] {
                            h.col(|ui| ui::th(ui, t));
                        }
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, l.rows.len(), |mut row| {
                            let r = &l.rows[row.index()];
                            row.col(|ui| {
                                ui.label(RichText::new(r.timestamp.replace('T', " ")).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(&r.mac).color(p.text));
                            });
                            row.col(|ui| {
                                let tone = match r.mode.as_str() {
                                    "PROD_REL" => Tone::Danger,
                                    "PROD_DEV" => Tone::Warning,
                                    _ => Tone::Neutral,
                                };
                                ui::badge(ui, &r.mode, tone);
                            });
                            row.col(|ui| {
                                let ok = r.result == "OK";
                                ui::badge(ui, &r.result, if ok { Tone::Success } else { Tone::Danger });
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(if r.fw_version.is_empty() { "—" } else { &r.fw_version }).color(p.text_muted));
                            });
                            row.col(|ui| match proto::camera_log_tone(&r.camera_test) {
                                Some(t) => {
                                    ui::badge(ui, proto::camera_log_label(&r.camera_test, t), cam_tone(t)).on_hover_text(&r.camera_test);
                                }
                                None => {
                                    ui.label(RichText::new("—").color(p.text_faint));
                                }
                            });
                            row.col(|ui| {
                                let detail = if !r.error.is_empty() {
                                    r.error.clone()
                                } else {
                                    let mut parts = vec![format!("start {}", if r.boot_check.is_empty() { "—" } else { &r.boot_check })];
                                    if !r.prov_result.is_empty() && r.prov_result != "SKIPPED" {
                                        parts.push(format!("kod/język {}", r.prov_result));
                                    }
                                    if r.nvs_erased == "yes" {
                                        parts.push("NVS wyczyszczony".into());
                                    }
                                    if !r.tool.is_empty() {
                                        parts.push(r.tool.clone());
                                    }
                                    parts.join(" · ")
                                };
                                let color = if r.result == "OK" { p.text_muted } else { p.danger };
                                ui.add(egui::Label::new(RichText::new(&detail).color(color)).truncate()).on_hover_text(&detail);
                            });
                        });
                    });
                ui.add_space(4.0);
                ui::faint(ui, format!("{} wpisów łącznie · {}", l.total, l.path));
            },
        );
        if refresh {
            self.send("production_log", json!({ "limit": PROD_LOG_LIMIT }));
        }
        if let Some(path) = open {
            desktop::open_url(&path);
        }
    }

    fn settings_card(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let mut save = false;
        let mut open_dir: Option<String> = None;
        let data_dir = self.hello.as_ref().map(|h| h.data_dir.clone());
        ui::section(
            ui,
            "Ustawienia programatora",
            |ui| {
                if let Some(d) = &data_dir
                    && ui::button(ui, icons::FOLDER_OPEN, "Folder danych").clicked()
                {
                    open_dir = Some(d.clone());
                }
            },
            |ui| {
                let frozen = self.hello.as_ref().is_some_and(|h| h.frozen);
                if frozen {
                    ui::callout(ui, Tone::Info, "Wersja z instalatora: esptool/espefuse/espsecure są wbudowane w programator (<frozen>) — zmieniaj ścieżki tylko, jeśli wiesz, po co.");
                }
                ui.add_enabled_ui(!self.busy, |ui| {
                    egui::Grid::new("flasher_settings").num_columns(2).spacing([16.0, 10.0]).show(ui, |ui| {
                        for (label, val, hint) in [
                            ("esptool", &mut self.set_esptool, "esptool.py"),
                            ("espefuse", &mut self.set_espefuse, "espefuse.py"),
                            ("espsecure", &mut self.set_espsecure, "domyślnie obok espefuse"),
                        ] {
                            ui.label(RichText::new(label).color(p.text_muted));
                            ui.add(egui::TextEdit::singleline(val).hint_text(hint).font(egui::TextStyle::Monospace).desired_width(f32::INFINITY));
                            ui.end_row();
                        }
                        ui.label(RichText::new("Prędkość zapisu (baud)").color(p.text_muted));
                        let bauds = if self.bauds.is_empty() { vec![921_600] } else { self.bauds.clone() };
                        egui::ComboBox::from_id_salt("flasher_baud").selected_text(self.set_baud.to_string()).show_ui(ui, |ui| {
                            for b in bauds {
                                ui.selectable_value(&mut self.set_baud, b, b.to_string());
                            }
                        });
                        ui.end_row();
                    });
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        if ui::button_primary(ui, icons::FLOPPY_DISK, "Zapisz").clicked() {
                            save = true;
                        }
                        if ui::button_ghost(ui, "", "Przywróć").clicked() {
                            self.load_settings_form();
                        }
                    });
                });
                if let Some(h) = &self.hello {
                    ui.add_space(6.0);
                    ui::kv_grid(ui, "flasher_paths", |ui| {
                        ui::kv(ui, "Tryb", RichText::new(if h.frozen { "paczka (KalkMateFlasher)" } else { "deweloperski (python flasher.py)" }));
                        ui::kv(ui, "config.json", theme::mono(&h.config_path));
                        ui::kv(ui, "production_log.csv", theme::mono(&h.log_path));
                        ui::kv(ui, "Klucze", theme::mono(&h.keys_dir));
                    });
                }
            },
        );
        if save {
            let values = json!({
                "esptool": self.set_esptool.trim(),
                "espefuse": self.set_espefuse.trim(),
                "espsecure": self.set_espsecure.trim(),
                "baud": self.set_baud,
            });
            self.send("set_config", json!({ "values": values }));
        }
        if let Some(d) = open_dir {
            desktop::open_url(&d);
        }
    }

    fn content(&mut self, ui: &mut egui::Ui) {
        let mut restart = false;
        ui::page_header(ui, "Programator", "Wgrywanie firmware na kalkulatory ESP32-S3 — tryby DEV, PROD_DEV i PROD_REL", |ui| {
            if ui.add_enabled_ui(!self.busy, |ui| ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Uruchom silnik programatora ponownie")).inner.clicked() {
                restart = true;
            }
        });
        if let Some(err) = self.worker_error.clone()
            && self.worker.is_none()
        {
            if self.respawn_at.is_some() {
                ui::callout(ui, Tone::Warning, &format!("{err}\nPonowne uruchomienie za chwilę…"));
            } else if ui::error_retry(ui, &err) {
                restart = true;
            }
        }
        if restart {
            self.restart_worker();
            ui.ctx().request_repaint();
        }

        self.hero(ui);
        let wide = ui.available_width() >= 980.0;
        if wide {
            // `vertical`: kolumny egui są „justified” — bez tego zawijany tekst byłby justowany.
            ui.columns(2, |c| {
                c[0].vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 16.0;
                    self.device_card(ui);
                    self.program_card(ui);
                });
                c[1].vertical(|ui| self.log_card(ui));
            });
            ui.columns(3, |c| {
                c[0].vertical(|ui| self.firmware_card(ui));
                c[1].vertical(|ui| self.key_card(ui));
                c[2].vertical(|ui| self.label_card(ui));
            });
        } else {
            self.device_card(ui);
            self.program_card(ui);
            self.log_card(ui);
            self.firmware_card(ui);
            self.key_card(ui);
            self.label_card(ui);
        }
        self.prod_log_card(ui);
        self.settings_card(ui);
    }
}

impl Page for FlasherPage {
    fn on_enter(&mut self, _route: &Route) {
        self.visible = true;
        if self.worker.is_some() {
            self.send("set_detect", json!({"on": true}));
            self.send("production_log", json!({ "limit": PROD_LOG_LIMIT }));
        } else if self.respawn_at.is_none() {
            // po wcześniejszym błędzie spróbuj od nowa przy każdym wejściu
            self.worker_error = None;
            self.restarts = 0;
        }
    }

    fn on_leave(&mut self) {
        self.visible = false;
        // Wykrywanie portu (esptool chip_id) tylko, gdy ekran jest widoczny.
        // Trwające programowanie NIE jest przerywane.
        if self.worker.is_some() {
            self.send("set_detect", json!({"on": false}));
        }
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        self.visible = true;
        let ctx = ui.ctx().clone();
        self.api = Some(cx.api.clone());
        self.ensure_worker(&ctx);
        self.pump(cx.toasts);
        if let Some((src, mac, fw)) = self.note_todo.take() {
            self.picker.start_note(&ctx, cx.api, &src, &mac, &fw);
        }
        if let Some((src, mac)) = self.box_todo.take() {
            self.box_links.start(&ctx, cx.api, &src, &mac);
        }
        self.notices.extend(self.box_links.poll());
        if let Some((tone, text)) = self.picker.poll_note() {
            self.notices.push((tone, text));
        }

        if let Some(cam) = self.shots_pending.take() {
            self.shots_task = Some(spawn(ui.ctx(), move || load_shots(&cam)));
        }
        if let Some(loaded) = self.shots_task.as_mut().and_then(Task::poll) {
            self.shots_task = None;
            self.shots = loaded
                .into_iter()
                .map(|(mut s, img)| {
                    s.texture = img.map(|i| ui.ctx().load_texture(&s.path, i, egui::TextureOptions::LINEAR));
                    s
                })
                .collect();
        }
        if let Some(task) = &mut self.folder_task
            && let Some(res) = task.poll()
        {
            self.folder_task = None;
            if let Some(dir) = res {
                self.send("set_firmware_dir", json!({ "dir": dir.display().to_string() }));
            }
        }

        if let Some((ok, req)) = self.dialog.show(&ctx) {
            if ok {
                if let Some(p) = &mut self.pending {
                    let v = match &req.typed {
                        Some(t) => json!(t),
                        None => json!(true),
                    };
                    p.accepted.insert(req.kind.clone(), v);
                }
                self.advance_confirms();
            } else {
                self.pending = None;
                self.push_log("[i] Programowanie anulowane".into(), Level::Info);
            }
        }
        if let Some((ok, req)) = self.key_dialog.show(&ctx)
            && ok
        {
            self.send("generate_key", json!({ "confirm": req.typed.unwrap_or_default() }));
        }

        ui::page(ui, |ui| self.content(ui));

        // komunikaty z tej klatki (np. błąd wysłania komendy)
        for (tone, text) in self.notices.drain(..) {
            match tone {
                Tone::Success => cx.toasts.success(text),
                Tone::Danger => cx.toasts.error(text),
                _ => cx.toasts.info(text),
            }
        }
    }
}

fn cam_tone(t: proto::CamTone) -> Tone {
    match t {
        proto::CamTone::Ok => Tone::Success,
        proto::CamTone::Warn => Tone::Warning,
        proto::CamTone::Fail => Tone::Danger,
    }
}

/// Opcja trybu: karta z „radiem”, tytułem, odznaką i opisem. PROD_REL na czerwono.
fn mode_option(ui: &mut egui::Ui, mode: Mode, selected: bool) -> egui::Response {
    let p = pal(ui);
    let danger = mode == Mode::ProdRel;
    let (stroke, fill) = match (selected, danger) {
        (true, true) => (Stroke::new(1.5, p.danger), p.danger_soft),
        (true, false) => (Stroke::new(1.5, p.accent), p.accent_soft),
        (false, _) => (Stroke::new(1.0, p.border), p.surface),
    };
    let inner = egui::Frame::new()
        .fill(fill)
        .stroke(stroke)
        .corner_radius(CornerRadius::same(8))
        .inner_margin(Margin::symmetric(12, 9))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.spacing_mut().item_spacing.y = 2.0;
            ui.horizontal(|ui| {
                let accent = if danger { p.danger } else { p.accent };
                let icon = if selected { icons::RADIO_BUTTON } else { icons::CIRCLE };
                ui.label(RichText::new(icon).size(17.0).color(if selected { accent } else { p.text_faint }));
                ui.label(theme::strong(mode.title()).color(if danger && selected { p.danger } else { p.text }));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let (b, tone) = mode.badge();
                    ui::badge(ui, b, tone);
                });
            });
            egui::Frame::new().inner_margin(Margin { left: 27, ..Default::default() }).show(ui, |ui| {
                ui.add(egui::Label::new(theme::small(mode.desc()).color(if danger { p.danger } else { p.text_muted })).wrap());
            });
        });
    let resp = ui.interact(inner.response.rect, egui::Id::unique(("flasher_mode", mode.as_str())), Sense::click());
    resp.on_hover_cursor(egui::CursorIcon::PointingHand)
}

/// Komunikaty statusu z silnika (ASCII, WIELKIE LITERY) → czytelny tekst.
fn status_text(raw: &str) -> String {
    let t = match raw {
        "" | "OCZEKUJE NA URZADZENIE..." => "Czekam na urządzenie",
        "WYKRYTO URZADZENIE" => "Wykryto urządzenie",
        "FLASHUJE..." => "Programuję…",
        "SPRAWDZAM eFuse..." => "Sprawdzam eFuse…",
        "ZAPIS FLASH..." => "Zapis pamięci flash…",
        "START / PROWIZJONOWANIE..." => "Weryfikacja startu i wgrywanie kodu AI / języka…",
        "WERYFIKACJA STARTU..." => "Weryfikacja startu firmware…",
        "RELEASE (eFuse)..." => "Release — palenie eFuse…",
        "SUKCES — odlacz urzadzenie" => "Sukces — odłącz urządzenie",
        "SUKCES, ale SPRAWDZ KAMERE — patrz log" => "Sukces, ale sprawdź kamerę przed wysyłką",
        "BLAD! — patrz log, NIE WYSYLAJ" => "Błąd! Patrz log — NIE WYSYŁAJ",
        "BLAD KLUCZA FE!" => "Błąd klucza Flash Encryption!",
        other => return other.to_string(),
    };
    t.to_string()
}

fn short(h: &str, n: usize) -> String {
    if h.len() > n { format!("{}…", &h[..n]) } else if h.is_empty() { "—".into() } else { h.to_string() }
}

#[cfg(test)]
mod tests {
    #[test]
    fn loads_photo_previews_with_captions() {
        let dir = std::env::temp_dir().join(format!("kalk-shots-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let good = dir.join("AA_1_tryb3.jpg").display().to_string();
        image::RgbImage::from_pixel(2048, 1536, image::Rgb([90, 90, 90])).save(&good).unwrap();
        let bad = dir.join("AA_1_tryb0.jpg").display().to_string();
        std::fs::write(&bad, b"to nie jest jpg").unwrap();
        let check = |path: &str, verdict: &str| super::proto::PhotoCheck { path: path.into(), verdict: verdict.into(), text: "opis".into() };
        let cam = super::proto::CameraResult {
            photos: vec![good.clone(), bad.clone()],
            photo_checks: vec![check(&good, "OK"), check(&bad, "DECODE")],
            ..Default::default()
        };
        let out = super::load_shots(&cam);
        std::fs::remove_dir_all(&dir).ok();
        assert_eq!(out[0].0.caption, "Zdjęcie (tryb 3) — opis");
        assert!(out[0].0.ok && !out[1].0.ok);
        assert_eq!(out[0].1.as_ref().unwrap().size(), [1280, 960]);
        assert!(out[1].1.is_none());
    }

    use super::*;

    #[test]
    fn status_texts() {
        assert_eq!(status_text("FLASHUJE..."), "Programuję…");
        assert_eq!(status_text("SUKCES, ale SPRAWDZ KAMERE — patrz log"), "Sukces, ale sprawdź kamerę przed wysyłką");
        assert_eq!(status_text("nieznany"), "nieznany");
    }

    #[test]
    fn short_hash() {
        assert_eq!(short("abcdef", 4), "abcd…");
        assert_eq!(short("", 4), "—");
        assert_eq!(short("ab", 4), "ab");
    }

    #[test]
    fn request_args() {
        let r = FlashReq { mode: Mode::ProdRel, code: "1234".into(), lang: Some("pl".into()), wipe_rel: true };
        let a = r.args();
        assert_eq!(a["mode"], "PROD_REL");
        assert_eq!(a["lang"], "pl");
        assert_eq!(a["wipe_rel"], true);
    }

    #[test]
    fn block_reasons() {
        let mut p = FlasherPage::default();
        assert!(p.flash_block_reason().unwrap().contains("nie działa"));
        p.device.state = "done".into();
        // bez procesu zawsze „nie działa” — reszta logiki testowana przez silnik (preflight)
        assert!(p.flash_block_reason().is_some());
        p.mode = Mode::ProdRel;
        assert!(p.mode.is_prod());
    }
}
