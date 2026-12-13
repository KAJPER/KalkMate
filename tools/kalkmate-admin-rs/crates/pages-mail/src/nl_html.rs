//! HTML newslettera do podglądu w przeglądarce + uproszczony tekst do podglądu w aplikacji.
//! Port `newsletterBodyHtml` / `newsletterEmail` z WWW (te same reguły formatowania).

use std::sync::LazyLock;

use regex::Regex;

use crate::util::esc;

const INK: &str = "#0B0B0B";
const CARD: &str = "#141414";
const LINE: &str = "#2A2A2A";
const PAPER: &str = "#F2EDE3";
const SUB: &str = "#9C9890";
const DIM: &str = "#6B6863";
const SIGNAL: &str = "#D8FF3D";
const FONT: &str = "'Inter','Segoe UI',Roboto,-apple-system,BlinkMacSystemFont,sans-serif";

static RE_LINK: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\[([^\]]+)\]\((https?://[^\s)]+)\)").unwrap());
static RE_URL: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(^|[\s(])(https?://[^\s<]+[^\s<.,;:!?)])").unwrap());
static RE_BOLD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\*\*([^*]+)\*\*").unwrap());
static RE_ITALIC: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(^|[^*])\*([^*\s][^*]*)\*").unwrap());
static RE_NAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\{\{\s*(imie|imię|name)\s*\}\}").unwrap());
static RE_BLANK: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\n{2,}").unwrap());
static RE_LIST: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\s*[-•]\s+").unwrap());

/// {{imie}} -> „Jan” (serwer robi to samo per odbiorca).
pub fn personalize(s: &str) -> String {
    RE_NAME.replace_all(s, "Jan").into_owned()
}

fn inline_format(escaped: &str) -> String {
    let link = format!("color:{SIGNAL};text-decoration:underline;font-weight:600;");
    let s = RE_LINK.replace_all(escaped, |c: &regex::Captures| format!("<a href=\"{}\" style=\"{link}\">{}</a>", &c[2], &c[1]));
    let s = RE_URL.replace_all(&s, |c: &regex::Captures| format!("{}<a href=\"{}\" style=\"{link}\">{}</a>", &c[1], &c[2], &c[2]));
    let s = RE_BOLD.replace_all(&s, format!("<strong style=\"color:{PAPER};font-weight:700;\">$1</strong>").as_str());
    RE_ITALIC.replace_all(&s, "${1}<em>${2}</em>").into_owned()
}

fn body_html(text: &str) -> String {
    let text = text.replace("\r\n", "\n");
    let mut out = String::new();
    for block in RE_BLANK.split(text.trim()) {
        let lines: Vec<&str> = block.split('\n').collect();
        if let Some(h) = lines[0].strip_prefix("## ") {
            out.push_str(&format!(
                "<h2 style=\"margin:22px 0 10px 0;font-family:{FONT};font-weight:800;font-size:20px;line-height:1.25;color:{PAPER};\">{}</h2>",
                inline_format(&esc(h.trim()))
            ));
            let rest = lines[1..].join("\n");
            if !rest.trim().is_empty() {
                out.push_str(&body_html(rest.trim()));
            }
        } else if lines.iter().all(|l| RE_LIST.is_match(l)) {
            let items: String = lines
                .iter()
                .map(|l| format!("<li style=\"margin:0 0 6px 0;\">{}</li>", inline_format(&esc(&RE_LIST.replace(l, "")))))
                .collect();
            out.push_str(&format!(
                "<ul style=\"margin:0 0 14px 0;padding-left:20px;font-family:{FONT};font-size:15px;line-height:1.6;color:{SUB};\">{items}</ul>"
            ));
        } else {
            let inner = lines.iter().map(|l| inline_format(&esc(l))).collect::<Vec<_>>().join("<br>");
            out.push_str(&format!("<p style=\"margin:0 0 14px 0;font-family:{FONT};font-size:15px;line-height:1.65;color:{SUB};\">{inner}</p>"));
        }
    }
    out
}

pub struct Mail<'a> {
    pub preheader: &'a str,
    pub eyebrow: &'a str,
    pub title: &'a str,
    pub body: &'a str,
    pub cta_text: &'a str,
    pub cta_url: &'a str,
    pub lang: &'a str,
    /// (content-type, base64)
    pub image: Option<(&'a str, &'a str)>,
}

/// Pełny HTML podglądu (układ jak w mailu: ciemna karta, limonkowy akcent).
pub fn newsletter_html(m: &Mail) -> String {
    let (why, unsub) = match m.lang {
        "en" => ("You are receiving this because you have a KalkMate account or order.", "Unsubscribe"),
        "de" => ("Sie erhalten diese Nachricht, weil Sie ein KalkMate-Konto oder eine Bestellung haben.", "Abmelden"),
        _ => ("Dostajesz tę wiadomość, bo masz konto lub zamówienie w KalkMate.", "Wypisz się z newslettera"),
    };
    let pre = if m.preheader.is_empty() { String::new() } else { format!("<div style=\"display:none;max-height:0;overflow:hidden;\">{}</div>", esc(m.preheader)) };
    let eyebrow = if m.eyebrow.is_empty() {
        String::new()
    } else {
        format!(
            "<p style=\"margin:0 0 18px 0;padding-bottom:14px;border-bottom:1px solid {LINE};font-family:monospace;font-size:11px;letter-spacing:.15em;text-transform:uppercase;color:{SIGNAL};\">&#9679; {}</p>",
            esc(m.eyebrow)
        )
    };
    let image = m
        .image
        .map(|(ct, data)| format!("<img src=\"data:{ct};base64,{data}\" alt=\"\" width=\"536\" style=\"display:block;width:100%;max-width:536px;height:auto;border:0;margin:0 0 22px 0;border-radius:4px;\">"))
        .unwrap_or_default();
    let title = if m.title.is_empty() {
        String::new()
    } else {
        format!("<h1 style=\"margin:0 0 18px 0;font-family:{FONT};font-weight:800;font-size:30px;line-height:1.15;color:{PAPER};\">{}</h1>", esc(m.title))
    };
    let cta = if !m.cta_text.is_empty() && (m.cta_url.starts_with("http://") || m.cta_url.starts_with("https://")) {
        format!(
            "<p style=\"margin:24px 0 0 0;\"><a href=\"{}\" style=\"display:inline-block;background:{SIGNAL};color:{INK};font-family:{FONT};font-weight:700;font-size:15px;text-decoration:none;padding:13px 26px;border-radius:4px;\">{}</a></p>",
            esc(m.cta_url),
            esc(m.cta_text)
        )
    } else {
        String::new()
    };
    format!(
        "<!DOCTYPE html><html lang=\"{lang}\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
<meta http-equiv=\"Content-Security-Policy\" content=\"script-src 'none'; object-src 'none'; frame-src 'none'\"><title>Podgląd newslettera</title></head>\
<body style=\"margin:0;padding:0;background:{INK};color:{PAPER};font-family:{FONT};\">\
<div style=\"max-width:600px;margin:0 auto;padding:32px 16px;\">\
<p style=\"margin:0 4px 18px 4px;font-family:monospace;font-size:12px;letter-spacing:.15em;color:{DIM};text-transform:uppercase;\"><b style=\"color:{PAPER};font-size:18px;letter-spacing:0;\">KalkMate</b> &nbsp; /MAIL</p>\
<div style=\"background:{CARD};border:1px solid {LINE};padding:36px 32px;\">{pre}{eyebrow}{image}{title}{body}{cta}</div>\
<div style=\"height:3px;background:{SIGNAL};\"></div>\
<div style=\"padding:24px 4px 0 4px;text-align:center;font-size:12px;color:{DIM};\">KalkMate &middot; Newsletter<br>{why}<br><a href=\"#\" style=\"color:{SUB};\">{unsub}</a><br>\
<a href=\"mailto:kontakt@kalkmate.pl\" style=\"color:{PAPER};text-decoration:none;font-weight:600;\">kontakt@kalkmate.pl</a></div>\
</div></body></html>",
        lang = esc(m.lang),
        body = body_html(m.body),
    )
}

// --- podgląd natywny --------------------------------------------------------------------------

/// Znaczniki formatowania -> zwykły tekst (do podglądu w aplikacji).
pub fn plain_inline(s: &str) -> String {
    let s = RE_LINK.replace_all(s, "$1 ($2)");
    let s = RE_BOLD.replace_all(&s, "$1");
    RE_ITALIC.replace_all(&s, "${1}${2}").into_owned()
}

pub enum Block {
    Heading(String),
    List(Vec<String>),
    Para(String),
}

pub fn blocks(text: &str) -> Vec<Block> {
    let text = text.replace("\r\n", "\n");
    let mut out = Vec::new();
    for block in RE_BLANK.split(text.trim()) {
        if block.trim().is_empty() {
            continue;
        }
        let lines: Vec<&str> = block.split('\n').collect();
        let mut rest: &[&str] = &lines;
        if let Some(h) = lines[0].strip_prefix("## ") {
            out.push(Block::Heading(plain_inline(h.trim())));
            rest = &lines[1..];
        }
        if rest.is_empty() {
            continue;
        }
        if rest.iter().all(|l| RE_LIST.is_match(l)) {
            out.push(Block::List(rest.iter().map(|l| plain_inline(&RE_LIST.replace(l, ""))).collect()));
        } else {
            out.push(Block::Para(plain_inline(&rest.join("\n"))));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_body() {
        let h = body_html("## Tytuł\nakapit **grube** i [link](https://a.pl)\n\n- a\n- b");
        assert!(h.contains("<h2") && h.contains("<strong") && h.contains("href=\"https://a.pl\"") && h.contains("<li"));
        assert_eq!(personalize("Cześć {{imie}}"), "Cześć Jan");
        assert_eq!(blocks("## H\n\n- x\n- y\n\npara").len(), 3);
    }

    #[test]
    fn html_text() {
        let t = crate::util::html_to_text("<html><head><style>p{}</style></head><body><p>Witaj <b>świecie</b></p><a href=\"https://x.pl\">link</a></body></html>");
        assert!(t.contains("Witaj") && t.contains("świecie") && !t.contains("p{}"), "{t}");
    }
}
