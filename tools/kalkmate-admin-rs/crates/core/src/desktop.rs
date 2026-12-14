//! Funkcje tylko-desktopowe: ustawienia, programator, cichy druk, pliki.

use std::path::{Path, PathBuf};
use std::process::{Child, Command};

use serde::{Deserialize, Serialize};

// --- ustawienia -------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Drukarka do cichego druku etykiet 100×150 (np. „VEVOR Y486”).
    pub label_printer: String,
    /// "system" | "light" | "dark"
    pub theme: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self { label_printer: "VEVOR Y486".into(), theme: "system".into() }
    }
}

pub fn config_dir() -> PathBuf {
    directories::ProjectDirs::from("pl", "KalkMate", "KalkMate Admin")
        .map(|d| d.config_dir().to_path_buf())
        .unwrap_or_else(|| std::env::temp_dir().join("kalkmate-admin"))
}

impl Settings {
    fn path() -> PathBuf {
        config_dir().join("settings.json")
    }
    pub fn load() -> Self {
        std::fs::read_to_string(Self::path()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
    }
    pub fn save(&self) {
        let _ = std::fs::create_dir_all(config_dir());
        let _ = std::fs::write(Self::path(), serde_json::to_string_pretty(self).unwrap_or_default());
    }
}

// --- programator -------------------------------------------------------------------------

/// Uruchamia programator kalkulatorów (KalkMateFlasher.exe obok aplikacji
/// albo `tools/flasher/flasher.py` w trybie deweloperskim).
#[derive(Default)]
pub struct Flasher {
    child: Option<Child>,
}

impl Flasher {
    pub fn is_running(&mut self) -> bool {
        match &mut self.child {
            Some(c) => matches!(c.try_wait(), Ok(None)),
            None => false,
        }
    }

    pub fn launch(&mut self) -> Result<(), String> {
        if self.is_running() {
            return Err("Programator jest już uruchomiony".into());
        }
        let child = flasher_command(&[])?.spawn();
        self.child = Some(child.map_err(|e| format!("Nie udało się uruchomić programatora: {e}"))?);
        Ok(())
    }
}

/// Polecenie uruchamiające silnik programatora z argumentami (np. `--niimbot-back SN 1`):
/// `flasher/KalkMateFlasher(.exe)` obok aplikacji, a w trybie deweloperskim
/// `python tools/flasher/flasher.py`. Katalog roboczy = katalog programatora
/// (tam leży jego `config.json`). Na Windows bez okna konsoli.
pub fn flasher_command(args: &[&str]) -> Result<Command, String> {
    let exe_dir = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)).unwrap_or_default();
    let packaged = exe_dir.join("flasher").join(if cfg!(windows) { "KalkMateFlasher.exe" } else { "KalkMateFlasher" });
    let mut cmd = if packaged.exists() {
        let mut c = Command::new(&packaged);
        c.current_dir(packaged.parent().unwrap_or(&exe_dir));
        c
    } else if let Some(py) = find_upwards(&exe_dir, "tools/flasher/flasher.py").or_else(|| {
        std::env::current_dir().ok().and_then(|d| find_upwards(&d, "tools/flasher/flasher.py"))
    }) {
        let mut c = Command::new(if cfg!(windows) { "python" } else { "python3" });
        c.arg(&py).current_dir(py.parent().unwrap_or(Path::new(".")));
        c
    } else {
        return Err(format!("Nie znaleziono programatora. Oczekiwano {} (zainstaluj aplikację ponownie).", packaged.display()));
    };
    cmd.args(args);
    if !args.is_empty() {
        no_console(&mut cmd);
    }
    Ok(cmd)
}

fn find_upwards(start: &Path, rel: &str) -> Option<PathBuf> {
    let mut dir = Some(start);
    while let Some(d) = dir {
        let cand = d.join(rel);
        if cand.exists() {
            return Some(cand);
        }
        dir = d.parent();
    }
    None
}

// --- druk ---------------------------------------------------------------------------------

/// Lista drukarek systemowych.
pub fn printers() -> Vec<String> {
    let out = if cfg!(windows) {
        no_console(&mut Command::new("powershell"))
            .args(["-NoProfile", "-Command", "Get-Printer | Select-Object -ExpandProperty Name"])
            .output()
    } else {
        Command::new("lpstat").arg("-e").output()
    };
    out.ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect())
        .unwrap_or_default()
}

/// Cichy druk PDF (bez okna dialogu) na wskazanej drukarce:
/// pionowo, 1 kopia, monochromatycznie, dopasowanie do strony.
/// Windows: SumatraPDF.exe dołączony obok aplikacji. Linux/macOS: `lp`.
pub fn print_pdf(pdf: &[u8], printer: &str) -> Result<(), String> {
    if !pdf.starts_with(b"%PDF") {
        return Err("To nie jest plik PDF".into());
    }
    let file = temp_file("kalkmate-druk", "pdf", pdf)?;
    let status = if cfg!(windows) {
        let exe_dir = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)).unwrap_or_default();
        let sumatra = exe_dir.join("SumatraPDF.exe");
        if !sumatra.exists() {
            return Err("Brak SumatraPDF.exe obok aplikacji (potrzebny do cichego druku)".into());
        }
        no_console(&mut Command::new(sumatra))
            .args(["-print-to", printer, "-print-settings", "portrait,monochrome,fit,1x", "-silent"])
            .arg(&file)
            .status()
    } else {
        Command::new("lp").args(["-d", printer, "-o", "fit-to-page"]).arg(&file).status()
    };
    match status {
        Ok(s) if s.success() => Ok(()),
        Ok(s) => Err(format!("Drukowanie nie powiodło się (kod {})", s.code().unwrap_or(-1))),
        Err(e) => Err(format!("Nie udało się uruchomić drukowania: {e}")),
    }
}

// --- pliki ----------------------------------------------------------------------------------

/// Katalog na pliki tymczasowe aplikacji (podglądy PDF, załączniki, listy kompletacji).
/// Pliki starsze niż doba są usuwane przy starcie — zawierają dane klientów (RODO).
fn temp_dir() -> PathBuf {
    let dir = std::env::temp_dir().join("kalkmate-admin");
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
    }
    dir
}

/// Usuwa stare pliki tymczasowe (wołane raz przy starcie aplikacji).
pub fn purge_temp_files() {
    let Ok(entries) = std::fs::read_dir(temp_dir()) else { return };
    let day = std::time::Duration::from_secs(24 * 3600);
    for e in entries.flatten() {
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age > day);
        if old {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

/// Tylko litery, cyfry, `-` i `_` — nazwy mogą pochodzić z serwera (numer zamówienia, załącznik).
fn safe_name_part(s: &str, max: usize) -> String {
    let t: String = s.chars().take(max).map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
    if t.is_empty() { "plik".into() } else { t }
}

/// Zapis do pliku tymczasowego (np. PDF do podglądu). Nowy plik, bez nadpisywania istniejących.
pub fn temp_file(prefix: &str, ext: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    use std::io::Write;
    let name = format!("{}-{}.{}", safe_name_part(prefix, 60), chrono::Local::now().format("%Y%m%d-%H%M%S-%3f"), safe_name_part(ext, 8));
    let path = temp_dir().join(name);
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| format!("Nie udało się zapisać pliku: {e}"))?;
    f.write_all(bytes).map_err(|e| format!("Nie udało się zapisać pliku: {e}"))?;
    mark_from_internet(&path);
    Ok(path)
}

/// Windows: znacznik „z Internetu” (Mark-of-the-Web) — SmartScreen i Office
/// traktują plik jak pobrany z sieci (np. blokada makr).
fn mark_from_internet(path: &std::path::Path) {
    #[cfg(windows)]
    {
        let ads = format!("{}:Zone.Identifier", path.display());
        let _ = std::fs::write(ads, b"[ZoneTransfer]\r\nZoneId=3\r\n");
    }
    #[cfg(not(windows))]
    let _ = path;
}

/// Rozszerzenia, które wolno otworzyć jednym kliknięciem (dokumenty i obrazy —
/// nic wykonywalnego ani z makrami). Resztę tylko „Zapisz jako…”.
pub const SAFE_OPEN_EXT: &[&str] = &["pdf", "png", "jpg", "jpeg", "gif", "webp", "bmp", "heic", "txt", "html"];

/// Załączniki z maili (niezaufany nadawca): tylko PDF, obrazy i tekst — bez HTML.
pub const SAFE_ATTACHMENT_EXT: &[&str] = &["pdf", "png", "jpg", "jpeg", "gif", "webp", "bmp", "heic", "txt"];

/// Otwiera plik w domyślnym programie (PDF → przeglądarka PDF, HTML → przeglądarka).
pub fn open_bytes(prefix: &str, ext: &str, bytes: &[u8]) -> Result<(), String> {
    let ext = ext.to_ascii_lowercase();
    if !SAFE_OPEN_EXT.contains(&ext.as_str()) {
        return Err(format!("Plików .{ext} nie otwieram bezpośrednio — użyj „Zapisz jako…”"));
    }
    let path = temp_file(prefix, &ext, bytes)?;
    open::that_detached(&path).map_err(|e| format!("Nie udało się otworzyć pliku: {e}"))
}

pub fn open_url(url: &str) {
    let _ = open::that_detached(url);
}

/// Okno „Zapisz jako…”. Zwraca ścieżkę albo `None`, gdy anulowano.
/// Wołaj w wątku tła albo bezpośrednio po kliknięciu (okno systemowe blokuje).
pub fn save_dialog(default_name: &str, filter_name: &str, ext: &[&str], bytes: &[u8]) -> Result<Option<PathBuf>, String> {
    let Some(path) = rfd::FileDialog::new().set_file_name(default_name).add_filter(filter_name, ext).save_file() else {
        return Ok(None);
    };
    std::fs::write(&path, bytes).map_err(|e| format!("Nie udało się zapisać pliku: {e}"))?;
    Ok(Some(path))
}

/// Okno wyboru pliku do wczytania. Zwraca (nazwa, bajty).
pub fn open_dialog(filter_name: &str, ext: &[&str]) -> Option<(String, Vec<u8>)> {
    let path = rfd::FileDialog::new().add_filter(filter_name, ext).pick_file()?;
    let bytes = std::fs::read(&path).ok()?;
    Some((path.file_name()?.to_string_lossy().into_owned(), bytes))
}

/// Wybór wielu plików (np. zdjęcia do maila).
pub fn open_many_dialog(filter_name: &str, ext: &[&str]) -> Vec<(String, Vec<u8>)> {
    rfd::FileDialog::new()
        .add_filter(filter_name, ext)
        .pick_files()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|p| Some((p.file_name()?.to_string_lossy().into_owned(), std::fs::read(&p).ok()?)))
        .collect()
}

/// Na Windows proces potomny (PowerShell, SumatraPDF) nie otwiera czarnego okna konsoli.
fn no_console(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}
