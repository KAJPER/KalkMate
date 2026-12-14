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
