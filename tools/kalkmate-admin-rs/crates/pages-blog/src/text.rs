//! Czyste funkcje tekstowe edytora bloga: slug, operacje paska narzędzi Markdown
//! (na indeksach ZNAKÓW — tak jak kursor egui), proste parsowanie Markdown do SEO.

/// Odpowiednik `slugify` z serwera (website/src/lib/blog.ts): bez polskich znaków,
/// a-z0-9 i myślniki, max 90 znaków.
pub fn slugify(input: &str) -> String {
    let mut out = String::new();
    let mut dash = false;
    for ch in input.chars().flat_map(|c| c.to_lowercase()) {
        let mapped = match ch {
            'ą' => 'a',
            'ć' => 'c',
            'ę' => 'e',
            'ł' => 'l',
            'ń' => 'n',
            'ó' => 'o',
            'ś' => 's',
            'ź' | 'ż' => 'z',
            c => c,
        };
        if mapped.is_ascii_alphanumeric() {
            if dash && !out.is_empty() {
                out.push('-');
            }
            dash = false;
            out.push(mapped);
        } else if mapped.is_alphabetic() {
            // inne znaki diakrytyczne (ü, é…) — pomijamy bez wstawiania myślnika
        } else {
            dash = true;
        }
    }
    out.truncate(90);
    out.trim_end_matches('-').to_string()
}

fn byte_of(text: &str, char_idx: usize) -> usize {
    text.char_indices().nth(char_idx).map_or(text.len(), |(b, _)| b)
}

/// Wynik edycji: nowy tekst + zaznaczenie (indeksy znaków).
#[derive(Debug, PartialEq, Eq)]
pub struct Edit {
    pub text: String,
    pub sel: (usize, usize),
}

fn sorted(sel: (usize, usize), len: usize) -> (usize, usize) {
    let (a, b) = if sel.0 <= sel.1 { sel } else { (sel.1, sel.0) };
    (a.min(len), b.min(len))
}

/// Otacza zaznaczenie `prefix`/`suffix`; bez zaznaczenia wstawia `placeholder` (i go zaznacza).
pub fn wrap(text: &str, sel: (usize, usize), prefix: &str, suffix: &str, placeholder: &str) -> Edit {
    let len = text.chars().count();
    let (a, b) = sorted(sel, len);
    let (ba, bb) = (byte_of(text, a), byte_of(text, b));
    let inner = if a == b { placeholder } else { &text[ba..bb] };
    let mut out = String::with_capacity(text.len() + prefix.len() + suffix.len() + placeholder.len());
    out.push_str(&text[..ba]);
    out.push_str(prefix);
    out.push_str(inner);
    out.push_str(suffix);
    out.push_str(&text[bb..]);
    let start = a + prefix.chars().count();
    Edit { text: out, sel: (start, start + inner.chars().count()) }
}

/// Przekształca każdą linię dotkniętą zaznaczeniem: `f(numer_w_bloku, linia) -> nowa linia`.
pub fn map_lines(text: &str, sel: (usize, usize), f: impl Fn(usize, &str) -> String) -> Edit {
    let len = text.chars().count();
    let (a, b) = sorted(sel, len);
    let chars: Vec<char> = text.chars().collect();
    let mut start = a;
    while start > 0 && chars[start - 1] != '\n' {
        start -= 1;
    }
    // zaznaczenie kończące się tuż po '\n' nie obejmuje następnej linii
    let mut end = if b > a && b > 0 && chars[b - 1] == '\n' { b - 1 } else { b };
    while end < len && chars[end] != '\n' {
        end += 1;
    }
    let block: String = chars[start..end].iter().collect();
    let new_block = block.split('\n').enumerate().map(|(i, l)| f(i, l)).collect::<Vec<_>>().join("\n");
    let before: String = chars[..start].iter().collect();
    let after: String = chars[end..].iter().collect();
    let new_len = new_block.chars().count();
    Edit { text: format!("{before}{new_block}{after}"), sel: (start, start + new_len) }
}

/// Nagłówek poziomu `level` (zastępuje istniejący `#…`; ten sam poziom = zdejmuje).
pub fn heading(text: &str, sel: (usize, usize), level: usize) -> Edit {
    let marker = "#".repeat(level);
    map_lines(text, sel, |_, l| {
        let stripped = l.trim_start_matches('#');
        let had = l.len() - stripped.len();
        let body = stripped.trim_start();
        if had == level { body.to_string() } else { format!("{marker} {body}") }
    })
}

pub fn bullets(text: &str, sel: (usize, usize)) -> Edit {
    map_lines(text, sel, |_, l| if let Some(r) = l.strip_prefix("- ") { r.to_string() } else { format!("- {l}") })
}

pub fn numbered(text: &str, sel: (usize, usize)) -> Edit {
    map_lines(text, sel, |i, l| format!("{}. {l}", i + 1))
}

pub fn quote(text: &str, sel: (usize, usize)) -> Edit {
    map_lines(text, sel, |_, l| if let Some(r) = l.strip_prefix("> ") { r.to_string() } else { format!("> {l}") })
}

/// Wstawia fragment w miejsce zaznaczenia (kursor za nim).
pub fn insert(text: &str, sel: (usize, usize), snippet: &str) -> Edit {
    let len = text.chars().count();
    let (a, b) = sorted(sel, len);
    let (ba, bb) = (byte_of(text, a), byte_of(text, b));
    let end = a + snippet.chars().count();
    Edit { text: format!("{}{}{}", &text[..ba], snippet, &text[bb..]), sel: (end, end) }
}

// --- parsowanie Markdown (SEO) -------------------------------------------------------------

/// Linie poza blokami kodu ``` .
fn prose_lines(md: &str) -> impl Iterator<Item = &str> {
    let mut in_code = false;
    md.lines().filter(move |l| {
        if l.trim_start().starts_with("```") {
            in_code = !in_code;
            return false;
        }
        !in_code
    })
}

pub fn word_count(md: &str) -> usize {
    let mut n = 0;
    for l in prose_lines(md) {
        let cleaned: String = l.chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect();
        n += cleaned.split_whitespace().count();
    }
    n
}

/// Nagłówki danego poziomu (tekst bez `#`).
pub fn headings(md: &str, level: usize) -> Vec<String> {
    let marker = "#".repeat(level);
    prose_lines(md)
        .filter_map(|l| {
            let t = l.trim_start();
            let rest = t.strip_prefix(&marker)?;
            rest.strip_prefix(' ').map(|r| r.trim().to_string())
        })
        .collect()
}

/// Pierwszy akapit prozy (pomija nagłówki, obrazy, listy, cytaty, tabele).
pub fn first_paragraph(md: &str) -> String {
    let mut para = Vec::new();
    for l in prose_lines(md) {
        let t = l.trim();
        if t.is_empty() {
            if !para.is_empty() {
                break;
            }
            continue;
        }
        let skip = t.starts_with('#') || t.starts_with('!') || t.starts_with('>') || t.starts_with('|') || t.starts_with("- ") || t.starts_with("* ") || t.starts_with("---");
        if skip && para.is_empty() {
            continue;
        }
        if skip {
            break;
        }
        para.push(t);
    }
    para.join(" ")
}

/// Linki `[tekst](url)` (bez obrazków) i obrazki `![alt](url)`.
pub type Refs = Vec<(String, String)>;

pub fn links_and_images(md: &str) -> (Refs, Refs) {
    let (mut links, mut images) = (Vec::new(), Vec::new());
    for l in prose_lines(md) {
        let b = l.as_bytes();
        let mut i = 0;
        while i < b.len() {
            if b[i] == b'[' {
                let is_img = i > 0 && b[i - 1] == b'!';
                if let Some(close) = l[i + 1..].find("](") {
                    let text_end = i + 1 + close;
                    if let Some(paren) = l[text_end + 2..].find(')') {
                        let text = l[i + 1..text_end].to_string();
                        let url = l[text_end + 2..text_end + 2 + paren].split_whitespace().next().unwrap_or("").to_string();
                        if is_img { images.push((text, url)) } else { links.push((text, url)) }
                        i = text_end + 2 + paren;
                    }
                }
            }
            i += 1;
        }
    }
    (links, images)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slug_polish() {
        assert_eq!(slugify("Jak zdać maturę z matematyki — plan na 8 tygodni!"), "jak-zdac-mature-z-matematyki-plan-na-8-tygodni");
        assert_eq!(slugify("  Łódź, żółć & ćma  "), "lodz-zolc-cma");
        assert_eq!(slugify("---"), "");
        assert!(slugify(&"a".repeat(200)).len() <= 90);
    }

    #[test]
    fn wrap_selection_and_placeholder() {
        let e = wrap("ala ma kota", (4, 6), "**", "**", "tekst");
        assert_eq!(e.text, "ala **ma** kota");
        assert_eq!(e.sel, (6, 8));
        let e = wrap("zażółć", (6, 6), "*", "*", "x");
        assert_eq!(e.text, "zażółć*x*");
        assert_eq!(e.sel, (7, 8));
        // wielobajtowe znaki: indeksy znakowe
        let e = wrap("zażółć gęślą", (7, 12), "_", "_", "");
        assert_eq!(e.text, "zażółć _gęślą_");
    }

    #[test]
    fn lines_ops() {
        let e = heading("abc\ndef", (5, 5), 2);
        assert_eq!(e.text, "abc\n## def");
        let e2 = heading(&e.text, (5, 5), 2);
        assert_eq!(e2.text, "abc\ndef");
        let e3 = heading("# Tytuł", (0, 0), 3);
        assert_eq!(e3.text, "### Tytuł");
        let e = numbered("a\nb\nc", (0, 5));
        assert_eq!(e.text, "1. a\n2. b\n3. c");
        let e = bullets("- a\n- b", (0, 7));
        assert_eq!(e.text, "a\nb");
        let e = quote("x", (0, 0));
        assert_eq!(e.text, "> x");
    }

    #[test]
    fn selection_ending_after_newline() {
        let e = bullets("a\nb\n", (0, 2));
        assert_eq!(e.text, "- a\nb\n");
    }

    #[test]
    fn parse_markdown() {
        let md = "# T\n\nPierwszy akapit tu.\nDruga linia.\n\n## H2 a\n```\n## nie\n```\n### H3\n[produkt](/#kup-teraz) i ![](x.png) ![alt](/y.png)";
        assert_eq!(headings(md, 2), vec!["H2 a"]);
        assert_eq!(headings(md, 3), vec!["H3"]);
        assert_eq!(first_paragraph(md), "Pierwszy akapit tu. Druga linia.");
        let (l, i) = links_and_images(md);
        assert_eq!(l, vec![("produkt".to_string(), "/#kup-teraz".to_string())]);
        assert_eq!(i.len(), 2);
        assert_eq!(i[0].0, "");
        assert!(word_count(md) > 8);
    }
}
