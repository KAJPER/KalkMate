//! Protokół silnika programatora (`flasher.py --worker`, plik `tools/flasher/flasher_worker.py`).
//!
//! JSON lines: do stdin idą komendy `{"cmd": "...", "id": n, ...}`, ze stdout przychodzą
//! zdarzenia `{"ev": "...", ...}`. Każda komenda dostaje jedną odpowiedź `{"ev": "reply", ...}`.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{Map, Value};

/// Wersja protokołu, którą rozumie ten ekran.
pub const PROTOCOL: u32 = 1;

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "ev", rename_all = "snake_case")]
pub enum Event {
    Hello(Hello),
    Config {
        values: Map<String, Value>,
        #[serde(default)]
        bauds: Vec<u32>,
    },
    Firmware(Firmware),
    Key(KeyInfo),
    Device(Device),
    Status {
        text: String,
        #[serde(default)]
        tone: String,
    },
    Busy {
        busy: bool,
    },
    Log {
        text: String,
        #[serde(default)]
        level: String,
    },
    Step {
        index: u32,
        total: u32,
        #[serde(default)]
        text: String,
    },
    JobStarted(JobStarted),
    JobDone(JobDone),
    LabelPorts {
        #[serde(default)]
        ports: Vec<String>,
        #[serde(default)]
        selected: String,
    },
    LabelResult {
        ok: bool,
        #[serde(default)]
        device_id: String,
        #[serde(default)]
        error: String,
    },
    ProductionLog(ProdLog),
    Reply(Reply),
    Fatal {
        error: String,
    },
    /// Zdarzenie z nowszej wersji silnika — ignorowane.
    #[serde(other)]
    Unknown,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Hello {
    pub protocol: u32,
    pub frozen: bool,
    pub data_dir: String,
    pub config_path: String,
    pub log_path: String,
    pub keys_dir: String,
    pub default_fw_dir: String,
    pub label_support: bool,
    pub modes: Vec<String>,
    pub langs: Vec<Lang>,
    pub default_lang: String,
    pub typed_prod_rel: String,
    pub typed_new_key: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Lang {
    pub code: String,
    pub name: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct FwFile {
    pub path: String,
    pub size: u64,
    pub mtime: f64,
    pub sha256: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Firmware {
    pub dir: String,
    pub default_dir: String,
    pub ok: bool,
    pub files: BTreeMap<String, FwFile>,
    pub missing: Vec<String>,
    pub version: Option<String>,
    pub version_source: Option<String>,
    pub in_image: Option<bool>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct KeyInfo {
    /// OK | NO_KEY | BAD_LEN | NO_FP | MISMATCH | BAD_FP
    pub status: String,
    pub sha256: Option<String>,
    pub size: Option<u64>,
    pub path: String,
    pub fp_path: String,
    pub msg: String,
    pub can_generate: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Device {
    /// none | reading | ready | error | done
    pub state: String,
    pub port: Option<String>,
    pub vid: Option<u32>,
    pub pid: Option<u32>,
    pub mac: Option<String>,
    pub chip: Option<String>,
    pub others: u32,
    pub msg: String,
    pub can_flash: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct JobStarted {
    pub mode: String,
    pub port: String,
    pub mac: String,
    pub code: bool,
    pub lang: Option<String>,
    pub wipe: bool,
    /// Silnik zrobi test kamery (KALKPROV:CAMTEST) w oknie prowizjonowania.
    pub camera_test: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct JobDone {
    pub ok: bool,
    pub error: String,
    pub mac: String,
    pub port: String,
    pub mode: String,
    pub fw_version: Option<String>,
    pub nvs_erased: bool,
    pub code: bool,
    pub lang: Option<String>,
    pub prov: String,
    pub log_file: Option<String>,
    pub label_printed: Option<bool>,
    /// Wynik testu kamery (`None` = starszy silnik bez testu).
    pub camera: Option<CameraResult>,
    /// W tym zadaniu spalono klucz FE / włączono szyfrowanie (PROD_DEV, PROD_REL na świeżym chipie).
    pub fe_setup: bool,
    /// W tym zadaniu spalono Release (DIS_DOWNLOAD_MANUAL_ENCRYPT).
    pub released: bool,
}

/// Test kamery z `job_done.camera` (flasher_common.FlashResult.camera_payload).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct CameraResult {
    /// OK | FAIL | TIMEOUT | NO_SUPPORT | NO_RESPONSE | NO_WINDOW | NO_PORT | NO_BOOT | NOT_RUN | SKIPPED
    pub status: String,
    /// ok | fail | warn | skip — polityka silnika (FAIL = zadanie nieudane).
    pub verdict: String,
    /// Gotowy opis po polsku, np. „Kamera: OK 2048x1536, 305 KB (OV5640)”.
    pub text: String,
    /// Krótko, jak w production_log.csv (kolumna camera_test).
    pub summary: String,
    pub reason: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub bytes: Option<u64>,
    pub mode: Option<u32>,
    pub model: Option<String>,
    /// Kody ostrzeżeń z analizy obrazu (NOFOCUS, COLOR, DARK); opisane już w `text`.
    pub warnings: Vec<String>,
    /// Zdjęcia z testu pobrane kablem (ścieżki JPG na tym komputerze).
    pub photos: Vec<String>,
    /// Wynik analizy każdego zdjęcia na komputerze (photo_check.py).
    pub photo_checks: Vec<PhotoCheck>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct PhotoCheck {
    pub path: String,
    /// OK | DECODE | STRIPES | ROWS | BLACK | WHITE | FLAT
    pub verdict: String,
    pub text: String,
}

/// Tekst silnika bez wiodącego „Kamera: ” / „Kamera ” i z małej litery — dokleja się
/// po własnym prefiksie, więc słowo nie może się powtórzyć.
fn camera_text_body(text: &str) -> String {
    let t = text.strip_prefix("Kamera: ").or_else(|| text.strip_prefix("Kamera ")).unwrap_or(text);
    // „OK …” i inne skróty zostają wielkimi literami.
    let mut it = t.chars();
    match (it.next(), it.clone().next()) {
        (Some(a), Some(b)) if a.is_uppercase() && b.is_lowercase() => a.to_lowercase().chain(it).collect(),
        _ => t.to_string(),
    }
}

/// Jak pokazać wynik testu kamery: `(ton, tekst)`; `None` = nic do pokazania.
pub fn camera_display(c: &CameraResult) -> Option<(CamTone, String)> {
    match c.verdict.as_str() {
        "ok" => Some((CamTone::Ok, c.text.clone())),
        "fail" => Some((CamTone::Fail, format!("Kamera: FAIL — {}", camera_text_body(&c.text)))),
        "warn" => Some((CamTone::Warn, format!("Kamera: {}", camera_text_body(&c.text)))),
        _ => None,
    }
}

/// Kolumna camera_test z production_log.csv -> ton odznaki.
pub fn camera_log_tone(v: &str) -> Option<CamTone> {
    if v.is_empty() || v == "SKIPPED" || v == "NOT_RUN" {
        None
    } else if v.starts_with("OK") {
        // Ostrzeżenia z analizy obrazu albo tryb awaryjny 3–5 = ktoś ma obejrzeć zdjęcie.
        let look = v.split_whitespace().any(|t| t.starts_with("W=") || t == "tryb3" || t == "tryb4" || t == "tryb5");
        Some(if look { CamTone::Warn } else { CamTone::Ok })
    } else if v.starts_with("FAIL") || v == "TIMEOUT" {
        Some(CamTone::Fail)
    } else {
        Some(CamTone::Warn)
    }
}

/// Napis na odznace w dzienniku produkcji (pełna wartość jest w podpowiedzi).
pub fn camera_log_label(v: &str, tone: CamTone) -> &'static str {
    match tone {
        CamTone::Ok => "OK",
        CamTone::Fail => "FAIL",
        CamTone::Warn if v.starts_with("OK") => "OK, sprawdź",
        CamTone::Warn => "brak testu",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CamTone {
    Ok,
    Warn,
    Fail,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct ProdLog {
    pub path: String,
    pub rows: Vec<LogRow>,
    pub total: u64,
    pub exists: bool,
    pub pending_path: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct LogRow {
    pub timestamp: String,
    pub mac: String,
    pub port: String,
    pub mode: String,
    pub result: String,
    pub error: String,
    pub fw_version: String,
    pub nvs_erased: String,
    pub boot_check: String,
    pub prov_result: String,
    pub tool: String,
    /// Wynik testu kamery („OK 2048x1536 312345B tryb0 OV5640[ W=NOFOCUS]”, „FAIL:NOFRAME:4”, „NO_SUPPORT”…);
    /// pusty w starszych wpisach.
    pub camera_test: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Reply {
    #[serde(default)]
    pub cmd: Option<String>,
    pub ok: bool,
    #[serde(default)]
    pub error: String,
    /// Dane odpowiedzi (np. `confirms` dla preflight).
    #[serde(flatten)]
    pub data: Map<String, Value>,
}

/// Potwierdzenie wymagane przed flashowaniem (z odpowiedzi na `preflight`).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct ConfirmReq {
    pub kind: String,
    pub title: String,
    pub text: String,
    /// Tekst do przepisania (np. „PROD_REL”); `None` = zwykłe Tak/Anuluj.
    pub typed: Option<String>,
    pub danger: bool,
}

impl Reply {
    pub fn confirms(&self) -> Vec<ConfirmReq> {
        self.data.get("confirms").and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default()
    }
    pub fn str(&self, key: &str) -> Option<&str> {
        self.data.get(key).and_then(Value::as_str)
    }
}

/// Jedna linia stdout silnika.
pub fn parse_line(line: &str) -> Result<Event, String> {
    serde_json::from_str(line.trim()).map_err(|e| e.to_string())
}

/// Komenda jako linia JSON (bez znaku nowej linii).
pub fn command_line(cmd: &str, id: u64, args: Value) -> String {
    let mut obj = match args {
        Value::Object(m) => m,
        _ => Map::new(),
    };
    obj.insert("cmd".into(), Value::String(cmd.into()));
    obj.insert("id".into(), Value::from(id));
    Value::Object(obj).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_hello_and_device() {
        let ev = parse_line(r#"{"ev":"hello","protocol":1,"frozen":false,"modes":["DEV","PROD_DEV","PROD_REL"],"langs":[{"code":"pl","name":"Polski"}],"label_support":true,"extra":5}"#).unwrap();
        let Event::Hello(h) = ev else { panic!("{ev:?}") };
        assert_eq!(h.protocol, 1);
        assert_eq!(h.modes.len(), 3);
        assert_eq!(h.langs[0].name, "Polski");

        let ev = parse_line(r#"{"ev":"device","state":"ready","port":"COM7","vid":12346,"pid":4097,"mac":"68EE8F6056A4","chip":"ESP32-S3","others":0,"msg":"","can_flash":true}"#).unwrap();
        let Event::Device(d) = ev else { panic!() };
        assert_eq!(d.mac.as_deref(), Some("68EE8F6056A4"));
        assert!(d.can_flash);
        let ev = parse_line(r#"{"ev":"device","state":"none","port":null,"mac":null}"#).unwrap();
        assert!(matches!(ev, Event::Device(Device { port: None, .. })));
    }

    #[test]
    fn parses_reply_with_confirms() {
        let line = r#"{"ev":"reply","id":3,"cmd":"preflight","ok":true,"confirms":[{"kind":"prod_rel","title":"T","text":"x","typed":"PROD_REL","danger":true},{"kind":"fw_warnings","title":"F","text":"y","typed":null,"danger":false}],"port":"COM7","mac":"AA","mode":"PROD_REL","wipe":true}"#;
        let Event::Reply(r) = parse_line(line).unwrap() else { panic!() };
        assert!(r.ok);
        assert_eq!(r.cmd.as_deref(), Some("preflight"));
        let c = r.confirms();
        assert_eq!(c.len(), 2);
        assert_eq!(c[0].typed.as_deref(), Some("PROD_REL"));
        assert!(c[1].typed.is_none());
        assert_eq!(r.str("mac"), Some("AA"));

        let Event::Reply(r) = parse_line(r#"{"ev":"reply","id":null,"cmd":null,"ok":false,"error":"zly JSON"}"#).unwrap() else { panic!() };
        assert!(!r.ok);
        assert_eq!(r.error, "zly JSON");
    }

    #[test]
    fn parses_job_and_log() {
        let Event::JobDone(j) = parse_line(r#"{"ev":"job_done","ok":false,"error":"[efuse] esptool exit 2","mac":"AA","port":"COM7","mode":"DEV","fw_version":null,"nvs_erased":true,"label_printed":null}"#).unwrap() else { panic!() };
        assert!(!j.ok);
        assert!(j.label_printed.is_none());
        let Event::ProductionLog(l) = parse_line(r#"{"ev":"production_log","path":"p","rows":[{"timestamp":"2026-01-01T10:00:00","mac":"AA","result":"OK"}],"total":1,"exists":true,"pending_path":null}"#).unwrap() else { panic!() };
        assert_eq!(l.rows[0].result, "OK");
        assert!(matches!(parse_line(r#"{"ev":"step","index":3,"total":6,"text":"x"}"#).unwrap(), Event::Step { index: 3, total: 6, .. }));
        assert!(matches!(parse_line(r#"{"ev":"something_new","a":1}"#).unwrap(), Event::Unknown));
        assert!(parse_line("BLAD: brak pyserial").is_err());
    }

    #[test]
    fn camera_display_does_not_repeat_words() {
        let show = |verdict: &str, text: &str| {
            camera_display(&CameraResult { verdict: verdict.into(), text: text.into(), ..Default::default() }).unwrap()
        };
        // zdjęcie jest, ale złe — nie „brak zdjęcia”
        assert_eq!(
            show("fail", "Zdjecie w pionowe pasy (STRIPES:0.97) - matryca. NIE WYSYLAJ"),
            (CamTone::Fail, "Kamera: FAIL — zdjecie w pionowe pasy (STRIPES:0.97) - matryca. NIE WYSYLAJ".into())
        );
        assert_eq!(
            show("warn", "Kamera: OK 2048x1536, 305 KB (OV5640) - UWAGA: x"),
            (CamTone::Warn, "Kamera: OK 2048x1536, 305 KB (OV5640) - UWAGA: x".into())
        );
        assert_eq!(show("warn", "brak testu kamery (stary firmware)").1, "Kamera: brak testu kamery (stary firmware)");
        assert_eq!(show("fail", "").1, "Kamera: FAIL — ");
    }

    #[test]
    fn parses_camera_warnings() {
        let line = r#"{"ev":"job_done","ok":true,"camera":{"status":"OK","verdict":"warn","text":"Kamera: OK 2048x1536 - UWAGA: y","analysed":true,"mean":120,"contrast":40,"warnings":["NOFOCUS","DARK"]}}"#;
        let Event::JobDone(j) = parse_line(line).unwrap() else { panic!() };
        assert!(j.ok);
        assert_eq!(j.camera.unwrap().warnings, ["NOFOCUS", "DARK"]);
    }

    #[test]
    fn parses_camera_result() {
        let line = r#"{"ev":"job_done","ok":true,"error":"","mac":"AA","port":"COM7","mode":"PROD_REL","fw_version":"2.3.9","nvs_erased":true,"camera":{"status":"OK","verdict":"ok","text":"Kamera: OK 2048x1536, 305 KB (OV5640)","summary":"OK 2048x1536 312345B tryb0 OV5640","width":2048,"height":1536,"bytes":312345,"mode":0,"model":"OV5640","raw":"OK:2048x1536:312345:0:OV5640"},"fe_setup":true,"released":true}"#;
        let Event::JobDone(j) = parse_line(line).unwrap() else { panic!() };
        let c = j.camera.clone().unwrap();
        assert_eq!((c.width, c.height, c.bytes), (Some(2048), Some(1536), Some(312345)));
        assert!(j.fe_setup && j.released);
        assert_eq!(camera_display(&c), Some((CamTone::Ok, "Kamera: OK 2048x1536, 305 KB (OV5640)".into())));

        let line = r#"{"ev":"job_done","ok":false,"error":"[kamera] x","camera":{"status":"FAIL","verdict":"fail","text":"Kamera nie robi zdjecia (NOSENSOR)","reason":"NOSENSOR","summary":"FAIL:NOSENSOR"}}"#;
        let Event::JobDone(j) = parse_line(line).unwrap() else { panic!() };
        let (tone, text) = camera_display(j.camera.as_ref().unwrap()).unwrap();
        assert_eq!(tone, CamTone::Fail);
        assert_eq!(text, "Kamera: FAIL — nie robi zdjecia (NOSENSOR)");
        assert!(!j.released);

        // starszy silnik: bez pola camera
        let Event::JobDone(j) = parse_line(r#"{"ev":"job_done","ok":true}"#).unwrap() else { panic!() };
        assert!(j.camera.is_none());
        let skip = CameraResult { verdict: "skip".into(), ..Default::default() };
        assert!(camera_display(&skip).is_none());

        assert_eq!(camera_log_tone("OK 2048x1536 312345B tryb0 OV5640"), Some(CamTone::Ok));
        assert_eq!(camera_log_tone("FAIL:NOFRAME:4"), Some(CamTone::Fail));
        assert_eq!(camera_log_tone("TIMEOUT"), Some(CamTone::Fail));
        assert_eq!(camera_log_tone("NO_SUPPORT"), Some(CamTone::Warn));
        assert_eq!(camera_log_tone("OK 2048x1536 312345B tryb2 OV5640"), Some(CamTone::Ok));
        assert_eq!(camera_log_tone("OK 2048x1536 312345B tryb3 OV5640"), Some(CamTone::Warn));
        assert_eq!(camera_log_tone("OK 1600x1200 99999B tryb4 OV5640"), Some(CamTone::Warn));
        assert_eq!(camera_log_tone("OK 1024x768 99999B tryb5 OV5640"), Some(CamTone::Warn));
        assert_eq!(camera_log_tone("OK 2048x1536 312345B tryb0 OV5640 W=NOFOCUS,DARK"), Some(CamTone::Warn));
        assert_eq!(camera_log_tone("FAIL:STRIPES:0.97"), Some(CamTone::Fail));
        assert_eq!(camera_log_label("OK 2048x1536 312345B tryb0 OV5640", CamTone::Ok), "OK");
        assert_eq!(camera_log_label("OK 2048x1536 312345B tryb3 OV5640", CamTone::Warn), "OK, sprawdź");
        assert_eq!(camera_log_label("NO_SUPPORT", CamTone::Warn), "brak testu");
        assert_eq!(camera_log_label("FAIL:STRIPES:0.97", CamTone::Fail), "FAIL");
        assert_eq!(camera_log_tone(""), None);
        assert_eq!(camera_log_tone("SKIPPED"), None);
        let Event::ProductionLog(l) = parse_line(r#"{"ev":"production_log","rows":[{"mac":"AA","camera_test":"FAIL:NOSENSOR"},{"mac":"BB"}]}"#).unwrap() else { panic!() };
        assert_eq!(l.rows[0].camera_test, "FAIL:NOSENSOR");
        assert_eq!(l.rows[1].camera_test, "");
    }

    #[test]
    fn builds_commands() {
        let line = command_line("flash", 7, json!({"mode": "DEV", "confirmed": {}}));
        let v: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(v["cmd"], "flash");
        assert_eq!(v["id"], 7);
        assert_eq!(v["mode"], "DEV");
        assert!(!line.contains('\n'));
        let v: Value = serde_json::from_str(&command_line("ping", 1, Value::Null)).unwrap();
        assert_eq!(v, json!({"cmd": "ping", "id": 1}));
    }
}
