//! Prosta lista kontrolna SEO wpisu (to samo, co opisuje website/docs/blog-seo.md).

use crate::text;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    Ok,
    Warn,
    Bad,
}

#[derive(Debug, Clone)]
pub struct Check {
    pub level: Level,
    pub label: String,
    pub hint: String,
}

pub struct SeoInput<'a> {
    pub keyword: &'a str,
    pub title: &'a str,
    pub description: &'a str,
    pub content: &'a str,
    pub cover_image: &'a str,
    pub cover_alt: &'a str,
}

pub const TITLE_RANGE: (usize, usize) = (50, 60);
pub const DESC_RANGE: (usize, usize) = (120, 160);
pub const MIN_WORDS: usize = 800;

/// Długość w znakach (jak liczy Google/serwer, nie bajty).
pub fn len(s: &str) -> usize {
    s.trim().chars().count()
}

/// Rdzenie słów frazy (ucina końcówkę fleksyjną), żeby „maturę” pasowało do „matura”.
fn stems(phrase: &str) -> Vec<String> {
    phrase
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|w| {
            let n = w.chars().count();
            let keep = if n > 5 { n - 2 } else if n > 3 { n - 1 } else { n };
            w.chars().take(keep).collect()
        })
        .collect()
}

/// Czy tekst zawiera wszystkie rdzenie frazy.
pub fn contains_phrase(haystack: &str, phrase: &str) -> bool {
    let st = stems(phrase);
    if st.is_empty() {
        return false;
    }
    let h = haystack.to_lowercase();
    st.iter().all(|s| h.contains(s.as_str()))
}

fn is_product_url(u: &str) -> bool {
    let u = u.trim();
    u == "/" || u.starts_with("/#") || u.starts_with("/?") || {
        let rest = u.trim_start_matches("https://").trim_start_matches("http://");
        let rest = rest.strip_prefix("www.").unwrap_or(rest);
        (rest.starts_with("kalkmate.pl") || rest.starts_with("kalkmate.eu")) && !rest.contains("/blog")
    }
}

fn is_post_url(u: &str) -> bool {
    u.trim().starts_with("/blog/") || (u.contains("kalkmate.") && u.contains("/blog/"))
}

fn check(level: Level, label: impl Into<String>, hint: impl Into<String>) -> Check {
    Check { level, label: label.into(), hint: hint.into() }
}

pub fn run(i: &SeoInput) -> Vec<Check> {
    let mut out = Vec::new();
    let kw = i.keyword.trim();
    let (links, images) = text::links_and_images(i.content);
    let words = text::word_count(i.content);
    let h2 = text::headings(i.content, 2);

    if kw.is_empty() {
        out.push(check(Level::Warn, "Fraza kluczowa", "Wpisz frazę główną w panelu obok — sprawdzimy jej obecność (nie jest zapisywana)."));
    } else {
        let t = contains_phrase(i.title, kw);
        out.push(check(if t { Level::Ok } else { Level::Bad }, "Fraza w tytule", if t { "" } else { "Dodaj frazę główną, najlepiej na początku tytułu." }));
        let p = contains_phrase(&text::first_paragraph(i.content), kw);
        out.push(check(if p { Level::Ok } else { Level::Bad }, "Fraza w pierwszym akapicie", if p { "" } else { "Odpowiedz na pytanie od razu i użyj frazy w 1–2 zdaniach." }));
        let h = h2.iter().any(|x| contains_phrase(x, kw));
        out.push(check(if h { Level::Ok } else { Level::Warn }, "Fraza w co najmniej jednym H2", if h { "" } else { "Użyj frazy (lub jej wariantu) w jednym z nagłówków ##." }));
    }

    let tl = len(i.title);
    out.push(check(
        if (TITLE_RANGE.0..=TITLE_RANGE.1).contains(&tl) { Level::Ok } else if tl == 0 { Level::Bad } else { Level::Warn },
        format!("Tytuł: {tl} zn. (cel {}–{})", TITLE_RANGE.0, TITLE_RANGE.1),
        if tl < TITLE_RANGE.0 { "Za krótki — dodaj korzyść lub rok." } else if tl > TITLE_RANGE.1 { "Google może go obciąć w wynikach." } else { "" },
    ));

    let dl = len(i.description);
    out.push(check(
        if (DESC_RANGE.0..=DESC_RANGE.1).contains(&dl) { Level::Ok } else if dl == 0 { Level::Bad } else { Level::Warn },
        if dl == 0 { "Brak opisu meta".to_string() } else { format!("Opis meta: {dl} zn. (cel {}–{})", DESC_RANGE.0, DESC_RANGE.1) },
        if dl == 0 { "Bez opisu nie da się opublikować wpisu." } else if dl < DESC_RANGE.0 { "Za krótki — dopisz konkret i zachętę do kliknięcia." } else if dl > DESC_RANGE.1 { "Zostanie obcięty w wynikach wyszukiwania." } else { "" },
    ));

    out.push(check(
        if words >= MIN_WORDS { Level::Ok } else if words >= MIN_WORDS / 2 { Level::Warn } else { Level::Bad },
        format!("Długość: {words} słów (min. {MIN_WORDS})"),
        if words < MIN_WORDS { "Poradnik zwykle potrzebuje 1200+ słów; rozbiór zadania może być krótszy." } else { "" },
    ));

    let n_h2 = h2.len();
    out.push(check(
        if n_h2 >= 3 { Level::Ok } else if n_h2 >= 1 { Level::Warn } else { Level::Bad },
        format!("Nagłówki H2: {n_h2}"),
        if n_h2 < 3 { "Podziel treść na min. 3 sekcje (## …)." } else { "" },
    ));
    let faq = h2.iter().chain(text::headings(i.content, 3).iter()).any(|h| {
        let l = h.to_lowercase();
        l.contains("faq") || l.contains("pytania") || l.contains("najczęstsze")
    });
    out.push(check(if faq { Level::Ok } else { Level::Warn }, "Sekcja FAQ", if faq { "" } else { "Dodaj „## Najczęstsze pytania” z pytaniami z Google." }));

    let product = links.iter().any(|(_, u)| is_product_url(u));
    out.push(check(if product { Level::Ok } else { Level::Bad }, "Link do produktu", if product { "" } else { "Dodaj link do / lub /#kup-teraz w naturalnym miejscu tekstu." }));
    let posts = links.iter().filter(|(_, u)| is_post_url(u)).count();
    out.push(check(if posts >= 1 { Level::Ok } else { Level::Warn }, format!("Linki do innych wpisów: {posts}"), if posts == 0 { "Dodaj 2–3 linki do powiązanych wpisów (/blog/…)." } else { "" }));

    let cover_ok = !i.cover_image.trim().is_empty();
    let alt_ok = !i.cover_alt.trim().is_empty();
    out.push(check(
        if cover_ok && alt_ok { Level::Ok } else if cover_ok { Level::Bad } else { Level::Warn },
        if cover_ok { "Okładka z opisem alt" } else { "Brak okładki" },
        if cover_ok && !alt_ok { "Uzupełnij opis alternatywny okładki." } else if !cover_ok { "Dodaj okładkę 1200×630 — poprawia wygląd linku w mediach." } else { "" },
    ));
    let no_alt = images.iter().filter(|(a, _)| a.trim().is_empty()).count();
    if !images.is_empty() {
        out.push(check(
            if no_alt == 0 { Level::Ok } else { Level::Bad },
            format!("Obrazy w treści: {} (bez alt: {no_alt})", images.len()),
            if no_alt > 0 { "Każdy obraz: ![opis](adres)." } else { "" },
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn phrase_matching_handles_inflection() {
        assert!(contains_phrase("Jak zdać maturę z matematyki", "jak zdać matura matematyka"));
        assert!(contains_phrase("Kalkulator na maturę", "kalkulator na maturę"));
        assert!(!contains_phrase("Plan nauki", "kalkulator"));
        assert!(!contains_phrase("abc", ""));
    }

    #[test]
    fn product_links() {
        assert!(is_product_url("/#kup-teraz"));
        assert!(is_product_url("/"));
        assert!(is_product_url("https://kalkmate.pl/"));
        assert!(!is_product_url("https://kalkmate.pl/blog/x"));
        assert!(!is_product_url("https://cke.gov.pl"));
        assert!(is_post_url("/blog/x"));
    }

    #[test]
    fn full_run() {
        let content = format!("Matura z matematyki wymaga planu.\n\n## Plan\n{}\n[kalkulator](/#kup-teraz)\n## FAQ\n### x\n", "słowo ".repeat(900));
        let r = run(&SeoInput { keyword: "matura matematyka", title: "Jak zdać maturę z matematyki — plan na 8 tygodni", description: "", content: &content, cover_image: "/a.png", cover_alt: "x" });
        let find = |s: &str| r.iter().find(|c| c.label.starts_with(s)).unwrap().level;
        assert_eq!(find("Fraza w tytule"), Level::Ok);
        assert_eq!(find("Fraza w pierwszym"), Level::Ok);
        assert_eq!(find("Brak opisu"), Level::Bad);
        assert_eq!(find("Link do produktu"), Level::Ok);
        assert_eq!(find("Długość"), Level::Ok);
    }
}
