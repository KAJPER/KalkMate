//! Podgląd Markdown w egui (przybliżony — nagłówki, listy, cytaty, kod, tabele,
//! pogrubienie/kursywa/linki). Wzory ($…$) pokazujemy jako kod; pełny wygląd
//! (KaTeX, style) jest na stronie — przycisk „Otwórz na stronie”.

use kalkmate_core::egui::{self, text::LayoutJob, Color32, FontFamily, FontId, Margin, RichText, Stroke, TextFormat};
use kalkmate_core::theme::{self, pal, Palette};

#[derive(Default, Clone)]
struct Seg {
    text: String,
    bold: bool,
    italic: bool,
    code: bool,
    link: bool,
}

fn segments(s: &str) -> Vec<Seg> {
    let c: Vec<char> = s.chars().collect();
    let mut out: Vec<Seg> = Vec::new();
    let (mut bold, mut italic) = (false, false);
    let mut cur = String::new();
    let flush = |cur: &mut String, out: &mut Vec<Seg>, bold: bool, italic: bool| {
        if !cur.is_empty() {
            out.push(Seg { text: std::mem::take(cur), bold, italic, ..Default::default() });
        }
    };
    let mut i = 0;
    while i < c.len() {
        match c[i] {
            '*' if c.get(i + 1) == Some(&'*') => {
                flush(&mut cur, &mut out, bold, italic);
                bold = !bold;
                i += 2;
            }
            '*' => {
                flush(&mut cur, &mut out, bold, italic);
                italic = !italic;
                i += 1;
            }
            '`' | '$' => {
                let q = c[i];
                if let Some(end) = c[i + 1..].iter().position(|&x| x == q) {
                    flush(&mut cur, &mut out, bold, italic);
                    out.push(Seg { text: c[i + 1..i + 1 + end].iter().collect(), code: true, ..Default::default() });
                    i += end + 2;
                } else {
                    cur.push(c[i]);
                    i += 1;
                }
            }
            '!' | '[' => {
                let img = c[i] == '!' && c.get(i + 1) == Some(&'[');
                let open = if img { i + 1 } else { i };
                if c[open] == '[' {
                    let rest: String = c[open + 1..].iter().collect();
                    if let Some(mid) = rest.find("](")
                        && let Some(close) = rest[mid + 2..].find(')')
                    {
                        flush(&mut cur, &mut out, bold, italic);
                        let label = &rest[..mid];
                        let consumed_chars = rest[..mid + 2 + close + 1].chars().count();
                        if img {
                            out.push(Seg { text: format!("[obraz: {}]", if label.is_empty() { "BEZ ALT" } else { label }), italic: true, ..Default::default() });
                        } else {
                            out.push(Seg { text: label.to_string(), link: true, bold, italic, ..Default::default() });
                        }
                        i = open + 1 + consumed_chars;
                        continue;
                    }
                }
                cur.push(c[i]);
                i += 1;
            }
            ch => {
                cur.push(ch);
                i += 1;
            }
        }
    }
    flush(&mut cur, &mut out, bold, italic);
    out
}

fn job(s: &str, size: f32, color: Color32, p: &Palette, width: f32, force_bold: bool) -> LayoutJob {
    let mut j = LayoutJob::default();
    j.wrap.max_width = width;
    for seg in segments(s) {
        let family = if seg.code {
            FontFamily::Monospace
        } else if seg.bold || force_bold {
            theme::semibold()
        } else {
            FontFamily::Proportional
        };
        let mut fmt = TextFormat { font_id: FontId::new(if seg.code { size - 1.0 } else { size }, family), color, italics: seg.italic, ..Default::default() };
        if seg.code {
            fmt.background = p.surface_alt;
        }
        if seg.link {
            fmt.color = p.accent;
            fmt.underline = Stroke::new(1.0, p.accent);
        }
        j.append(&seg.text, 0.0, fmt);
    }
    j
}

fn flush_para(ui: &mut egui::Ui, para: &mut Vec<String>, p: &Palette) {
    if para.is_empty() {
        return;
    }
    let text = para.join(" ");
    para.clear();
    let w = ui.available_width();
    ui.label(job(&text, theme::SIZE_BODY + 1.0, p.text, p, w, false));
}

pub fn show(ui: &mut egui::Ui, md: &str) {
    let p = pal(ui);
    ui.spacing_mut().item_spacing.y = 8.0;
    let mut para: Vec<String> = Vec::new();
    let mut in_code = false;
    let mut code: Vec<&str> = Vec::new();
    let mut table: Vec<&str> = Vec::new();

    let flush_table = |ui: &mut egui::Ui, table: &mut Vec<&str>| {
        if table.is_empty() {
            return;
        }
        egui::Frame::new().fill(p.surface_alt).corner_radius(6).inner_margin(Margin::same(8)).show(ui, |ui| {
            for row in table.drain(..) {
                if row.chars().all(|c| matches!(c, '|' | '-' | ':' | ' ')) {
                    continue;
                }
                ui.label(RichText::new(row.trim().trim_matches('|').replace('|', "  │  ")).monospace().color(p.text));
            }
        });
    };

    for line in md.lines() {
        let t = line.trim_end();
        if t.trim_start().starts_with("```") {
            flush_para(ui, &mut para, p);
            if in_code {
                let body = code.join("\n");
                egui::Frame::new().fill(p.surface_alt).corner_radius(6).inner_margin(Margin::same(8)).show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.label(RichText::new(body).monospace().color(p.text));
                });
                code.clear();
            }
            in_code = !in_code;
            continue;
        }
        if in_code {
            code.push(line);
            continue;
        }
        if t.trim_start().starts_with('|') {
            flush_para(ui, &mut para, p);
            table.push(t);
            continue;
        }
        flush_table(ui, &mut table);

        let w = ui.available_width();
        let tt = t.trim_start();
        if tt.is_empty() {
            flush_para(ui, &mut para, p);
        } else if let Some((level, rest)) = heading_of(tt) {
            flush_para(ui, &mut para, p);
            let size = match level {
                1 | 2 => 24.0,
                3 => 19.0,
                _ => 16.0,
            };
            ui.add_space(6.0);
            ui.label(job(rest, size, p.text, p, w, true));
        } else if tt.starts_with("---") && tt.chars().all(|c| c == '-') {
            flush_para(ui, &mut para, p);
            kalkmate_core::ui::divider(ui);
        } else if let Some(rest) = tt.strip_prefix("> ") {
            flush_para(ui, &mut para, p);
            egui::Frame::new().stroke(Stroke::NONE).inner_margin(Margin { left: 12, ..Default::default() }).show(ui, |ui| {
                let r = ui.label(job(rest, theme::SIZE_BODY + 1.0, p.text_muted, p, w - 16.0, false));
                let x = r.rect.left() - 8.0;
                ui.painter().line_segment([egui::pos2(x, r.rect.top()), egui::pos2(x, r.rect.bottom())], Stroke::new(2.0, p.accent));
            });
        } else if let Some((marker, rest)) = list_item(tt) {
            flush_para(ui, &mut para, p);
            ui.horizontal_top(|ui| {
                ui.add_space(10.0);
                ui.label(RichText::new(marker).color(p.accent));
                ui.label(job(rest, theme::SIZE_BODY + 1.0, p.text, p, (w - 40.0).max(80.0), false));
            });
        } else {
            para.push(tt.to_string());
        }
    }
    flush_para(ui, &mut para, p);
    flush_table(ui, &mut table);
}

fn heading_of(t: &str) -> Option<(usize, &str)> {
    let n = t.chars().take_while(|&c| c == '#').count();
    if (1..=6).contains(&n) {
        t[n..].strip_prefix(' ').map(|r| (n, r.trim()))
    } else {
        None
    }
}

fn list_item(t: &str) -> Option<(String, &str)> {
    if let Some(r) = t.strip_prefix("- ").or_else(|| t.strip_prefix("* ")) {
        return Some(("•".into(), r));
    }
    let digits = t.chars().take_while(|c| c.is_ascii_digit()).count();
    if (1..=3).contains(&digits)
        && let Some(r) = t[digits..].strip_prefix(". ")
    {
        return Some((format!("{}.", &t[..digits]), r));
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inline_segments() {
        let s = segments("To **ważne** i *ładne* `kod` [link](/x) ![a](b.png) $x^2$");
        let t: Vec<_> = s.iter().map(|x| x.text.as_str()).collect();
        assert!(t.contains(&"ważne") && t.contains(&"link") && t.contains(&"x^2"));
        assert!(s.iter().any(|x| x.bold && x.text == "ważne"));
        assert!(s.iter().any(|x| x.link && x.text == "link"));
        assert!(s.iter().any(|x| x.text.starts_with("[obraz: a")));
    }

    #[test]
    fn headings_and_lists() {
        assert_eq!(heading_of("## Tytuł"), Some((2, "Tytuł")));
        assert_eq!(heading_of("#bez"), None);
        assert_eq!(list_item("12. coś").unwrap().0, "12.");
        assert!(list_item("- a").is_some());
    }
}
