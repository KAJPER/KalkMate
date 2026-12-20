//! Wspólne pomocniki poczty i newslettera: załączniki (base64 w JSON, jak w WWW),
//! zamiana HTML na tekst, otwieranie HTML w przeglądarce.

use base64::Engine;
use kalkmate_core::egui;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::{desktop, Action, ApiError};

pub const MAX_FILES: usize = 10;
pub const MAX_TOTAL: usize = 15 * 1024 * 1024;
pub const TOO_LARGE: &str = "Serwer odrzucił załączniki jako za duże (nginx client_max_body_size). Usuń część zdjęć.";

/// Załącznik gotowy do wysyłki (`data` = base64 bez prefiksu — format API).
#[derive(Clone)]
pub struct Attachment {
    pub filename: String,
    pub content_type: String,
    pub data: String,
    pub size: usize,
}

impl Attachment {
    pub fn json(&self) -> Value {
        json!({ "filename": self.filename, "contentType": self.content_type, "data": self.data })
    }
}

pub fn attachments_json(list: &[Attachment]) -> Value {
    Value::Array(list.iter().map(Attachment::json).collect())
}

fn content_type_for(name: &str) -> Option<&'static str> {
    let ext = name.rsplit('.').next()?.to_ascii_lowercase();
    Some(match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "heic" => "image/heic",
        "heif" => "image/heif",
        "pdf" => "application/pdf",
        _ => return None,
    })
}

/// Zmniejsza zdjęcie (JPEG/PNG) do `side` px dłuższego boku — jak przeglądarka w WWW.
/// Zwraca oryginał, gdy nie ma co zmniejszać albo wynik byłby większy.
fn shrink(name: &str, ct: &str, bytes: Vec<u8>, side: u32, quality: u8) -> (String, String, Vec<u8>) {
    let original = |bytes: Vec<u8>| (name.to_string(), ct.to_string(), bytes);
    if ct != "image/jpeg" && ct != "image/png" {
        return original(bytes);
    }
    let Ok(img) = image::load_from_memory(&bytes) else { return original(bytes) };
    let longest = img.width().max(img.height()).max(1);
    let scale = (side as f32 / longest as f32).min(1.0);
    if scale >= 1.0 && bytes.len() < 1024 * 1024 {
        return original(bytes);
    }
    let img = if scale < 1.0 {
        let (w, h) = (((img.width() as f32 * scale).round() as u32).max(1), ((img.height() as f32 * scale).round() as u32).max(1));
        img.resize_exact(w, h, image::imageops::FilterType::Triangle)
    } else {
        img
    };
    // przezroczystość -> białe tło (JPEG nie ma alfy)
    let rgba = img.to_rgba8();
    let mut rgb = image::RgbImage::new(rgba.width(), rgba.height());
    for (x, y, px) in rgba.enumerate_pixels() {
        let a = px[3] as u32;
        let mix = |c: u8| ((c as u32 * a + 255 * (255 - a)) / 255) as u8;
        rgb.put_pixel(x, y, image::Rgb([mix(px[0]), mix(px[1]), mix(px[2])]));
    }
    let mut out = Vec::new();
    let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality);
    let mut enc = enc;
    if enc.encode(rgb.as_raw(), rgb.width(), rgb.height(), image::ExtendedColorType::Rgb8).is_err() || out.len() >= bytes.len() {
        return original(bytes);
    }
    let stem = name.rsplit_once('.').map(|(s, _)| s).unwrap_or(name);
    (format!("{stem}.jpg"), "image/jpeg".into(), out)
}

fn to_attachment(name: String, ct: String, bytes: Vec<u8>) -> Attachment {
    let size = bytes.len();
    Attachment { filename: name, content_type: ct, data: base64::engine::general_purpose::STANDARD.encode(&bytes), size }
}

/// Okno wyboru zdjęć/PDF (WOŁAJ W WĄTKU TŁA). Zdjęcia są zmniejszane do 1920 px.
pub fn pick_attachments() -> Result<Vec<Attachment>, String> {
    let files = desktop::open_many_dialog("Zdjęcia i PDF", &["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "pdf"]);
    let mut out = Vec::new();
    for (name, bytes) in files {
        let Some(ct) = content_type_for(&name) else { return Err(format!("Nieobsługiwany typ pliku: {name}")) };
        let (n, c, b) = shrink(&name, ct, bytes, 1920, 85);
        out.push(to_attachment(n, c, b));
    }
    Ok(out)
}

/// Jedno zdjęcie do newslettera (WOŁAJ W WĄTKU TŁA): max 1200 px, base64 ≤ 3 MB (limit serwera).
pub fn pick_newsletter_image() -> Result<Option<Attachment>, String> {
    let Some((name, bytes)) = desktop::open_dialog("Zdjęcia", &["jpg", "jpeg", "png", "gif", "webp"]) else { return Ok(None) };
    let Some(ct) = content_type_for(&name).filter(|c| c.starts_with("image/") && !c.contains("hei")) else {
        return Err("Wybierz zdjęcie JPG, PNG, GIF albo WebP.".into());
    };
    for (side, q) in [(1200, 85), (1000, 75), (800, 70), (600, 65)] {
        let (n, c, b) = shrink(&name, ct, bytes.clone(), side, q);
        if b.len() * 4 / 3 <= 3_000_000 {
            return Ok(Some(to_attachment(n, c, b)));
        }
    }
    Err("Zdjęcie jest za duże (max ~2 MB po zmniejszeniu).".into())
}

// --- HTML ------------------------------------------------------------------------------------

pub fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

fn strip_tags(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                out.push(' ');
            }
            c if !in_tag => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// HTML maila -> czytelny tekst (html2text; w razie błędu/paniki — zwykłe zdarcie znaczników).
pub fn html_to_text(html: &str) -> String {
    let no_style = {
        let mut s = html.to_string();
        // style/script nie niosą treści
        for tag in ["style", "script", "head"] {
            let (open, close) = (format!("<{tag}"), format!("</{tag}>"));
            loop {
                let lower = s.to_ascii_lowercase();
                match (lower.find(&open), lower.find(&close)) {
                    (Some(a), Some(b)) if b > a => s.replace_range(a..b + close.len(), ""),
                    _ => break,
                }
            }
        }
        s
    };
    // Maile mają układ z tabel: raw_mode czyta komórki po kolei, bez ramek z `─│┼`
    // (czcionka admina ich nie ma -> kwadraty). Bez dekoracji: zamiast `*pogrubienia*` zwykły tekst.
    let res = std::panic::catch_unwind(|| {
        html2text::config::plain_no_decorate()
            .raw_mode(true)
            .link_footnotes(true)
            .string_from_read(no_style.as_bytes(), 110)
    });
    match res {
        Ok(Ok(t)) if !t.trim().is_empty() => clean_text(&t),
        _ => strip_tags(&no_style),
    }
}

/// Wycina znaki, których czcionka nie ma albo które są niewidoczne (wypełniacze preheadera
/// `&zwnj;`/`&#847;`, ramki, bloki), i zwija puste linie.
fn clean_text(t: &str) -> String {
    let filtered: String = t
        .chars()
        .filter(|&c| {
            !matches!(c,
                '\u{00AD}' | '\u{034F}' | '\u{200B}'..='\u{200F}' | '\u{2060}'..='\u{2064}' | '\u{FEFF}'
                | '\u{2500}'..='\u{259F}')
        })
        .map(|c| if c == '\u{00A0}' { ' ' } else { c })
        .collect();
    let mut out: Vec<&str> = Vec::new();
    for line in filtered.lines().map(str::trim_end) {
        if line.trim().is_empty() && out.last().is_none_or(|l| l.trim().is_empty()) {
            continue;
        }
        out.push(line);
    }
    while out.last().is_some_and(|l| l.trim().is_empty()) {
        out.pop();
    }
    out.join("\n")
}

/// Komunikat po skopiowaniu (skrócony, żeby długie listy adresów nie rozpychały toasta).
pub fn copied_toast(toasts: &mut kalkmate_core::toast::Toasts, what: &str) {
    let short: String = what.chars().take(60).collect();
    let dots = if what.chars().count() > 60 { "…" } else { "" };
    toasts.success(format!("Skopiowano: {short}{dots}"));
}

/// Dokument HTML do otwarcia w przeglądarce. Niezaufana treść od nadawcy: CSP blokuje skrypty,
/// obiekty, ramki i WSZYSTKIE zasoby z sieci (zdalne obrazki = śledzenie otwarcia i wyciek IP,
/// `file://` na Windows = wyciek skrótu NTLM). Usuwamy też `<meta http-equiv>` (np. refresh na phishing).
pub fn wrap_email_html(html: &str) -> String {
    let html = strip_meta_http_equiv(html);
    format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'\">\
<base target=\"_blank\"><title>Wiadomość</title><style>\
html{{-webkit-text-size-adjust:100%}}\
body{{margin:0;padding:12px;font-family:-apple-system,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#222;background:#fff;overflow-wrap:anywhere}}\
img{{max-width:100%;height:auto}}pre{{white-space:pre-wrap}}blockquote{{margin-left:0;padding-left:12px;border-left:3px solid #ccc}}\
</style></head><body>{html}</body></html>"
    )
}

/// Otwiera HTML w domyślnej przeglądarce (zapis pliku + start — w wątku tła).
pub fn open_html(action: &mut Action<()>, ctx: &egui::Context, prefix: &'static str, html: String) {
    action.start(ctx, move || desktop::open_bytes(prefix, "html", html.as_bytes()).map_err(ApiError::Decode));
}

/// `{ok:false,error}` w odpowiedzi 200 traktujemy jak błąd.
pub fn check_ok(v: Value) -> Result<Value, ApiError> {
    if v.get("ok").and_then(Value::as_bool) == Some(false) {
        let message = v.get("error").and_then(Value::as_str).unwrap_or("Błąd serwera").to_string();
        return Err(ApiError::Http { status: 200, message });
    }
    Ok(v)
}

/// 413 z nginx (HTML zamiast JSON) -> czytelny komunikat.
pub fn map_send_err(e: ApiError) -> ApiError {
    match e {
        ApiError::Http { status: 413, .. } => ApiError::Http { status: 413, message: TOO_LARGE.into() },
        other => other,
    }
}

pub fn file_ext(name: &str) -> String {
    name.rsplit_once('.')
        .map(|(_, e)| e.to_ascii_lowercase())
        .filter(|e| !e.is_empty() && e.len() < 8 && e.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_else(|| "bin".into())
}

/// Wycina tagi `<meta ... http-equiv ...>` z treści maila.
fn strip_meta_http_equiv(html: &str) -> String {
    let re = regex::Regex::new(r"(?is)<meta\b[^>]*http-equiv[^>]*>").expect("regex");
    re.replace_all(html, "").into_owned()
}

#[cfg(test)]
mod safety_tests {
    use super::*;

    #[test]
    fn layout_tables_have_no_borders_or_tofu() {
        let html = "<html><body><span>&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</span><table border=\"0\"><tr><td>Kalk<b>Mate</b></td><td>/MAIL &middot; v3.0</td></tr></table>\
<table><tr><td><p>Twój najem kończy się 25 grudnia.</p><a href=\"https://kalkmate.pl/x\">Kup</a></td></tr></table></body></html>";
        let t = html_to_text(html);
        assert!(t.contains("KalkMate"), "{t}");
        assert!(t.contains("Twój najem kończy się 25 grudnia."), "{t}");
        assert!(t.contains("https://kalkmate.pl/x"), "{t}");
        assert!(!t.contains('*'), "{t}");
        assert!(!t.chars().any(|c| ('\u{2500}'..='\u{259F}').contains(&c) || c == '\u{034F}' || c == '\u{200C}'), "{t:?}");
        println!("{t}");
    }

    #[test]
    fn meta_refresh_usuniety() {
        let out = wrap_email_html(r#"<p>a</p><META HTTP-EQUIV="refresh" content="0;url=https://x">"#);
        assert!(!out.to_lowercase().contains("refresh"));
        assert!(out.contains("default-src 'none'"));
    }

    #[test]
    fn rozszerzenie_tylko_alfanumeryczne() {
        assert_eq!(file_ext("a.PDF"), "pdf");
        assert_eq!(file_ext("a.e\\xe"), "bin");
        assert_eq!(file_ext("noext"), "bin");
    }
}
