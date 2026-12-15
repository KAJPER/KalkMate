//! Klient API serwera kalkmate.pl (`/api/admin/*`).
//!
//! - Sesja = ciasteczko `admin_session` z `POST /api/admin/auth` (kod TOTP),
//!   zapisywane w katalogu konfiguracji, więc logowanie przetrwa restart.
//! - Wszystkie metody są BLOKUJĄCE — wołaj je wyłącznie w wątku tła
//!   (`Remote::request` / `task::spawn`), nigdy w `ui()`.
//! - 401 ustawia flagę `needs_login`; aplikacja pokazuje wtedy ekran logowania.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use reqwest::blocking::{Client, RequestBuilder, Response};
use reqwest::cookie::{CookieStore, Jar};
use serde::de::DeserializeOwned;
use serde::Serialize;

pub const DEFAULT_BASE_URL: &str = "https://kalkmate.pl";
const COOKIE_NAME: &str = "admin_session";
/// „Znane urządzenie” — omija globalną blokadę logowania po atakach (serwer: lib/admin-auth.ts).
const KNOWN_COOKIE: &str = "admin_known";
const AUTH_PATH: &str = "/api/admin/auth";

#[derive(Debug, Clone)]
pub enum ApiError {
    /// Brak lub wygasła sesja — trzeba się zalogować.
    Unauthorized,
    /// Serwer odpowiedział błędem (komunikat z pola `error`, jeśli był).
    Http { status: u16, message: String },
    /// Brak połączenia, timeout, DNS…
    Network(String),
    /// Odpowiedź nie pasuje do oczekiwanego formatu.
    Decode(String),
    /// Błąd lokalny (druk, plik, walidacja) — pokazywany dosłownie.
    Message(String),
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ApiError::Unauthorized => write!(f, "Sesja wygasła — zaloguj się ponownie"),
            // 404 bez komunikatu z API = adres w ogóle nie istnieje na serwerze (strona Next „not found”),
            // czyli aplikacja jest nowsza niż wdrożona strona.
            ApiError::Http { status: 404, message } if message.is_empty() => write!(
                f,
                "Serwer nie ma jeszcze tej funkcji (HTTP 404) — wdróż na serwer aktualną wersję strony z main"
            ),
            ApiError::Http { status, message } if message.is_empty() => write!(f, "Błąd serwera (HTTP {status})"),
            ApiError::Http { message, .. } => write!(f, "{message}"),
            ApiError::Network(e) => write!(f, "Brak połączenia z serwerem: {e}"),
            ApiError::Decode(e) => write!(f, "Nieoczekiwana odpowiedź serwera: {e}"),
            ApiError::Message(m) => write!(f, "{m}"),
        }
    }
}

impl std::error::Error for ApiError {}

pub type ApiResult<T> = Result<T, ApiError>;

/// Plik binarny z serwera (PDF, CSV, obraz…).
#[derive(Debug, Clone)]
pub struct Download {
    pub bytes: Vec<u8>,
    pub content_type: Option<String>,
    /// Nazwa z nagłówka Content-Disposition, jeśli serwer ją podał.
    pub filename: Option<String>,
    /// Wszystkie nagłówki (np. `X-Skipped` przy zbiorczych etykietach).
    pub headers: Vec<(String, String)>,
}

impl Download {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }
}

struct Inner {
    base: String,
    client: Client,
    jar: Arc<Jar>,
    session_file: Option<PathBuf>,
    needs_login: AtomicBool,
}

/// Tani do klonowania uchwyt — przekazuj kopie do wątków tła.
#[derive(Clone)]
pub struct Api {
    inner: Arc<Inner>,
}

impl Api {
    /// `base` np. `https://kalkmate.pl`. Do testów: zmienna `KALKMATE_URL`.
    pub fn new(base: impl Into<String>, session_file: Option<PathBuf>) -> Self {
        let base = base.into().trim_end_matches('/').to_string();
        let parsed = base.parse::<reqwest::Url>().ok();
        // Ciasteczko admina tylko po HTTPS — wyjątek: serwer deweloperski na tym komputerze.
        let local = parsed.as_ref().and_then(|u| u.host_str()).is_some_and(|h| matches!(h, "localhost" | "127.0.0.1" | "::1" | "[::1]"));
        let secure = parsed.as_ref().is_some_and(|u| u.scheme() == "https");
        let jar = Arc::new(Jar::default());
        if let Some(value) = session_file.as_ref().and_then(|p| std::fs::read_to_string(p).ok()) {
            let value = value.trim();
            if !value.is_empty()
                && (secure || local)
                && let Some(url) = &parsed
            {
                let flags = if secure { "; Secure" } else { "" };
                jar.add_cookie_str(&format!("{COOKIE_NAME}={value}; Path=/; HttpOnly{flags}"), url);
            }
        }
        if let (Some(known), Some(url)) = (session_file.as_ref().and_then(|p| std::fs::read_to_string(known_path(p)).ok()), &parsed)
            && (secure || local)
            && !known.trim().is_empty()
            && let Ok(auth_url) = url.join(AUTH_PATH)
        {
            let flags = if secure { "; Secure" } else { "" };
            jar.add_cookie_str(&format!("{KNOWN_COOKIE}={}; Path={AUTH_PATH}; HttpOnly{flags}", known.trim()), &auth_url);
        }
        // Przekierowania tylko w obrębie tego samego hosta (bez przenoszenia sesji gdzie indziej).
        let origin_host = parsed.as_ref().and_then(|u| u.host_str().map(str::to_string));
        let redirect = reqwest::redirect::Policy::custom(move |attempt| {
            let same = attempt.url().host_str().map(str::to_string) == origin_host;
            if attempt.previous().len() >= 5 || !same { attempt.stop() } else { attempt.follow() }
        });
        let client = Client::builder()
            .https_only(!local)
            .redirect(redirect)
            .cookie_provider(jar.clone())
            .user_agent(concat!("KalkMate-Admin-Desktop/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(120))
            .build()
            .expect("klient HTTP");
        let has_session = Self::cookie_value_in(&jar, &base).is_some();
        Self {
            inner: Arc::new(Inner { base, client, jar, session_file, needs_login: AtomicBool::new(!has_session) }),
        }
    }

    pub fn base_url(&self) -> &str {
        &self.inner.base
    }

    /// Pełny adres dla ścieżki (np. do otwarcia w przeglądarce).
    pub fn url(&self, path: &str) -> String {
        format!("{}{}", self.inner.base, path)
    }

    pub fn needs_login(&self) -> bool {
        self.inner.needs_login.load(Ordering::Relaxed)
    }

    fn cookie_value_in(jar: &Jar, base: &str) -> Option<String> {
        let url = base.parse::<reqwest::Url>().ok()?;
        let header = jar.cookies(&url)?;
        let header = header.to_str().ok()?.to_string();
        header.split(';').map(str::trim).find_map(|kv| kv.strip_prefix(&format!("{COOKIE_NAME}=")).map(str::to_string))
    }

    fn persist_session(&self) {
        if let Some(path) = &self.inner.session_file {
            match Self::cookie_value_in(&self.inner.jar, &self.inner.base) {
                Some(v) => {
                    if let Some(dir) = path.parent() {
                        let _ = std::fs::create_dir_all(dir);
                    }
                    write_private(path, v.as_bytes());
                }
                None => {
                    let _ = std::fs::remove_file(path);
                }
            }
        }
    }

    /// Zapamiętuje ciasteczko „znanego urządzenia” (zostaje też po wylogowaniu).
    fn persist_known_device(&self) {
        let Some(path) = &self.inner.session_file else { return };
        let Some(url) = self.inner.base.parse::<reqwest::Url>().ok().and_then(|u| u.join(AUTH_PATH).ok()) else { return };
        let Some(header) = self.inner.jar.cookies(&url) else { return };
        let Ok(header) = header.to_str() else { return };
        if let Some(v) = header.split(';').map(str::trim).find_map(|kv| kv.strip_prefix(&format!("{KNOWN_COOKIE}="))) {
            write_private(&known_path(path), v.as_bytes());
        }
    }

    // --- logowanie -------------------------------------------------------------

    /// Logowanie kodem z Google Authenticator (6 cyfr).
    pub fn login(&self, totp: &str) -> ApiResult<()> {
        let _: serde_json::Value = self.post("/api/admin/auth", &serde_json::json!({ "token": totp.trim() }))?;
        if Self::cookie_value_in(&self.inner.jar, &self.inner.base).is_none() {
            return Err(ApiError::Decode("serwer nie ustawił ciasteczka sesji".into()));
        }
        self.persist_session();
        self.persist_known_device();
        self.inner.needs_login.store(false, Ordering::Relaxed);
        Ok(())
    }

    /// Wylogowanie: unieważnia sesję na serwerze i usuwa ją lokalnie.
    pub fn logout(&self) {
        let _ = self.send(self.inner.client.delete(self.url("/api/admin/auth")));
        if let Ok(url) = self.inner.base.parse::<reqwest::Url>() {
            self.inner.jar.add_cookie_str(&format!("{COOKIE_NAME}=; Path=/; Max-Age=0"), &url);
        }
        if let Some(path) = &self.inner.session_file {
            let _ = std::fs::remove_file(path);
        }
        self.inner.needs_login.store(true, Ordering::Relaxed);
    }

    // --- żądania JSON ------------------------------------------------------------

    pub fn get<T: DeserializeOwned>(&self, path: &str) -> ApiResult<T> {
        self.json(self.inner.client.get(self.url(path)))
    }

    pub fn post<T: DeserializeOwned, B: Serialize + ?Sized>(&self, path: &str, body: &B) -> ApiResult<T> {
        self.json(self.inner.client.post(self.url(path)).json(body))
    }

    pub fn patch<T: DeserializeOwned, B: Serialize + ?Sized>(&self, path: &str, body: &B) -> ApiResult<T> {
        self.json(self.inner.client.patch(self.url(path)).json(body))
    }

    pub fn put<T: DeserializeOwned, B: Serialize + ?Sized>(&self, path: &str, body: &B) -> ApiResult<T> {
        self.json(self.inner.client.put(self.url(path)).json(body))
    }

    pub fn delete<T: DeserializeOwned>(&self, path: &str) -> ApiResult<T> {
        self.json(self.inner.client.delete(self.url(path)))
    }

    /// DELETE z ciałem JSON (część tras tak przyjmuje parametry).
    pub fn delete_with<T: DeserializeOwned, B: Serialize + ?Sized>(&self, path: &str, body: &B) -> ApiResult<T> {
        self.json(self.inner.client.delete(self.url(path)).json(body))
    }

    /// POST multipart (np. wysyłka PDF faktury, załączniki maila).
    pub fn post_multipart<T: DeserializeOwned>(&self, path: &str, form: reqwest::blocking::multipart::Form) -> ApiResult<T> {
        self.json(self.inner.client.post(self.url(path)).multipart(form))
    }

    // --- pliki ---------------------------------------------------------------------

    pub fn get_bytes(&self, path: &str) -> ApiResult<Download> {
        self.download(self.inner.client.get(self.url(path)))
    }

    pub fn post_bytes<B: Serialize + ?Sized>(&self, path: &str, body: &B) -> ApiResult<Download> {
        self.download(self.inner.client.post(self.url(path)).json(body))
    }

    // --- wspólne -------------------------------------------------------------------

    fn send(&self, req: RequestBuilder) -> ApiResult<Response> {
        let resp = req.send().map_err(|e| ApiError::Network(short_err(&e)))?;
        let status = resp.status();
        if status.as_u16() == 401 {
            self.inner.needs_login.store(true, Ordering::Relaxed);
            return Err(ApiError::Unauthorized);
        }
        if !status.is_success() {
            let text = resp.text().unwrap_or_default();
            let message = serde_json::from_str::<serde_json::Value>(&text)
                .ok()
                .and_then(|v| v.get("error").and_then(|e| e.as_str()).map(str::to_string))
                .unwrap_or_default();
            return Err(ApiError::Http { status: status.as_u16(), message });
        }
        Ok(resp)
    }

    fn json<T: DeserializeOwned>(&self, req: RequestBuilder) -> ApiResult<T> {
        let resp = self.send(req)?;
        let text = resp.text().map_err(|e| ApiError::Network(short_err(&e)))?;
        let text = if text.trim().is_empty() { "null".to_string() } else { text };
        let mut value: serde_json::Value = serde_json::from_str(&text).map_err(|e| ApiError::Decode(e.to_string()))?;
        strip_nulls(&mut value);
        serde_json::from_value(value).map_err(|e| ApiError::Decode(e.to_string()))
    }

    fn download(&self, req: RequestBuilder) -> ApiResult<Download> {
        let resp = self.send(req)?;
        let headers: Vec<(String, String)> = resp
            .headers()
            .iter()
            .filter_map(|(k, v)| v.to_str().ok().map(|v| (k.as_str().to_string(), v.to_string())))
            .collect();
        let get = |n: &str| headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(n)).map(|(_, v)| v.clone());
        let content_type = get("content-type");
        let filename = get("content-disposition").and_then(|cd| parse_filename(&cd));
        let bytes = resp.bytes().map_err(|e| ApiError::Network(short_err(&e)))?.to_vec();
        Ok(Download { bytes, content_type, filename, headers })
    }
}

/// Serwer bywa niekonsekwentny i zamiast pominąć pole wysyła `null` tam, gdzie
/// strona oczekuje liczby/tekstu. Usuwamy pola `null` z obiektów: wtedy działa
/// `#[serde(default)]`, a pola `Option` dostają `None`.
fn strip_nulls(v: &mut serde_json::Value) {
    match v {
        serde_json::Value::Object(map) => {
            map.retain(|_, x| !x.is_null());
            map.values_mut().for_each(strip_nulls);
        }
        serde_json::Value::Array(items) => items.iter_mut().for_each(strip_nulls),
        _ => {}
    }
}

fn short_err(e: &reqwest::Error) -> String {
    if e.is_timeout() {
        "przekroczono czas oczekiwania".into()
    } else if e.is_connect() {
        "nie można połączyć się z serwerem".into()
    } else {
        e.to_string()
    }
}

fn parse_filename(cd: &str) -> Option<String> {
    // filename*=UTF-8''... ma pierwszeństwo przed filename="..."
    if let Some(i) = cd.find("filename*=") {
        let v = cd[i + 10..].split(';').next()?.trim();
        let v = v.split("''").last()?;
        return Some(percent_decode(v));
    }
    let i = cd.find("filename=")?;
    Some(cd[i + 9..].split(';').next()?.trim().trim_matches('"').to_string())
}

/// Dekodowanie %XX (nagłówki typu `X-Skipped`, nazwy plików).
pub fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len()
            && let Ok(b) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(b);
                i += 3;
                continue;
            }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Kodowanie komponentu URL (parametry zapytań, id w ścieżkach).
pub fn enc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

/// Plik obok pliku sesji: `session.txt` → `session.known`.
fn known_path(session_file: &std::path::Path) -> PathBuf {
    session_file.with_extension("known")
}

/// Zapis pliku czytelnego tylko dla właściciela (sesja admina). Na Windows
/// katalog %APPDATA% i tak jest prywatny dla użytkownika.
fn write_private(path: &std::path::Path, bytes: &[u8]) {
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        if let Ok(mut f) = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(path) {
            let _ = f.write_all(bytes);
        }
        let _ = std::fs::set_permissions(path, std::os::unix::fs::PermissionsExt::from_mode(0o600));
    }
    #[cfg(not(unix))]
    {
        let _ = std::fs::write(path, bytes);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn nulls_become_defaults() {
        #[derive(serde::Deserialize, Default)]
        #[serde(default)]
        struct Cost { total: f64, label: Option<String> }
        let mut v = serde_json::json!({"total": null, "label": null, "list": [{"x": null}]});
        strip_nulls(&mut v);
        let c: Cost = serde_json::from_value(v).unwrap();
        assert_eq!(c.total, 0.0);
        assert!(c.label.is_none());
    }
}
