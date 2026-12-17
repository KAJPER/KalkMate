//! Arkusz PDF kart licencyjnych do druku i wycięcia (odpowiednik `website/src/lib/licensePdf.ts`).
//!
//! Strona 1: przód każdej karty (kod licencji). Strona 2: tył (instrukcja aktywacji),
//! identyczny w każdej komórce. Karta 35×50 mm, siatka wyśrodkowana na A4, przerywane
//! linie cięcia. Własny, minimalny zapis PDF: czcionki Inter (osadzone, z polskimi
//! znakami) do tekstów i wbudowany Courier-Bold do kodu licencji.

use std::collections::BTreeMap;
use std::io::Write;

const MM: f64 = 72.0 / 25.4;
const fn mm(v: f64) -> f64 {
    v * MM
}

const PAGE_W: f64 = 210.0 * MM;
const PAGE_H: f64 = 297.0 * MM;
const CARD_W: f64 = 35.0 * MM;
const CARD_H: f64 = 50.0 * MM;
const MIN_MARGIN: f64 = 5.0 * MM;

const COLS: usize = ((PAGE_W - 2.0 * MIN_MARGIN) / CARD_W) as usize;
const ROWS: usize = ((PAGE_H - 2.0 * MIN_MARGIN) / CARD_H) as usize;
/// Liczba kart na jednej stronie A4 (5 × 5 = 25).
pub const CARDS_PER_SHEET: usize = COLS * ROWS;

const MARGIN_X: f64 = (PAGE_W - COLS as f64 * CARD_W) / 2.0;
const MARGIN_Y: f64 = (PAGE_H - ROWS as f64 * CARD_H) / 2.0;

type Rgb = (f64, f64, f64);
const INK: Rgb = (0.08, 0.08, 0.08);
const MUTED: Rgb = (0.4, 0.4, 0.4);
const ACCENT: Rgb = (0.15, 0.35, 0.85);
const CUT: Rgb = (0.6, 0.6, 0.6);

static INTER_REGULAR: &[u8] = include_bytes!("../../../assets/fonts/Inter-Regular.ttf");
static INTER_SEMIBOLD: &[u8] = include_bytes!("../../../assets/fonts/Inter-SemiBold.ttf");

/// Czcionka TrueType osadzana jako Type0/Identity-H.
struct Face<'a> {
    data: &'a [u8],
    face: ttf_parser::Face<'a>,
    /// glif → szerokość w jednostkach 1/1000 em (do tablicy /W).
    used: BTreeMap<u16, u32>,
}

impl<'a> Face<'a> {
    fn new(data: &'a [u8]) -> Result<Self, String> {
        let face = ttf_parser::Face::parse(data, 0).map_err(|e| format!("czcionka: {e}"))?;
        Ok(Self {
            data,
            face,
            used: BTreeMap::new(),
        })
    }

    fn scale(&self) -> f64 {
        1000.0 / f64::from(self.face.units_per_em())
    }

    fn glyph(&self, c: char) -> u16 {
        self.face.glyph_index(c).map(|g| g.0).unwrap_or(0)
    }

    fn advance(&self, gid: u16) -> f64 {
        f64::from(
            self.face
                .glyph_hor_advance(ttf_parser::GlyphId(gid))
                .unwrap_or(0),
        ) * self.scale()
    }

    fn width(&self, text: &str, size: f64) -> f64 {
        text.chars()
            .map(|c| self.advance(self.glyph(c)))
            .sum::<f64>()
            * size
            / 1000.0
    }

    /// Tekst jako ciąg szesnastkowy glifów (+ zapamiętanie użytych glifów).
    fn encode(&mut self, text: &str) -> String {
        let mut out = String::from("<");
        for c in text.chars() {
            let gid = self.glyph(c);
            let w = self.advance(gid).round() as u32;
            self.used.insert(gid, w);
            out.push_str(&format!("{gid:04X}"));
        }
        out.push('>');
        out
    }
}

/// Wbudowany Courier-Bold (stała szerokość 600/1000) — kod licencji.
fn courier_width(text: &str, size: f64) -> f64 {
    text.chars().count() as f64 * 0.6 * size
}

fn pdf_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('(');
    for c in s.chars() {
        match c {
            '(' | ')' | '\\' => {
                out.push('\\');
                out.push(c);
            }
            c if c.is_ascii() && !c.is_ascii_control() => out.push(c),
            _ => out.push('?'),
        }
    }
    out.push(')');
    out
}

#[derive(Clone, Copy)]
enum Font {
    Regular,
    Bold,
}

/// Buduje zawartość jednej strony.
struct Canvas<'f, 'a> {
    reg: &'f mut Face<'a>,
    bold: &'f mut Face<'a>,
    out: String,
}

impl<'f, 'a> Canvas<'f, 'a> {
    fn color(&mut self, c: Rgb) {
        self.out
            .push_str(&format!("{:.3} {:.3} {:.3} rg\n", c.0, c.1, c.2));
    }

    fn width(&self, font: Font, text: &str, size: f64) -> f64 {
        match font {
            Font::Regular => self.reg.width(text, size),
            Font::Bold => self.bold.width(text, size),
        }
    }

    fn text(&mut self, font: Font, text: &str, x: f64, y: f64, size: f64, color: Rgb) {
        self.color(color);
        let (name, s) = match font {
            Font::Regular => ("F1", self.reg.encode(text)),
            Font::Bold => ("F2", self.bold.encode(text)),
        };
        self.out.push_str(&format!(
            "BT /{name} {size:.2} Tf {x:.2} {y:.2} Td {s} Tj ET\n"
        ));
    }

    fn text_centered_in_card(
        &mut self,
        font: Font,
        text: &str,
        card_x: f64,
        y: f64,
        size: f64,
        color: Rgb,
    ) {
        let w = self.width(font, text, size);
        self.text(font, text, card_x + (CARD_W - w) / 2.0, y, size, color);
    }

    fn mono_centered_in_card(&mut self, text: &str, card_x: f64, y: f64, size: f64, color: Rgb) {
        let x = card_x + (CARD_W - courier_width(text, size)) / 2.0;
        self.color(color);
        self.out.push_str(&format!(
            "BT /F3 {size:.2} Tf {x:.2} {y:.2} Td {} Tj ET\n",
            pdf_escape(text)
        ));
    }

    /// Pełna siatka przerywanych linii cięcia (obwód + wewnętrzne).
    fn cut_grid(&mut self) {
        let grid_w = COLS as f64 * CARD_W;
        let grid_h = ROWS as f64 * CARD_H;
        let top = PAGE_H - MARGIN_Y;
        self.out.push_str(&format!(
            "q {:.3} {:.3} {:.3} RG 0.5 w [{:.2} {:.2}] 0 d\n",
            CUT.0,
            CUT.1,
            CUT.2,
            mm(1.2),
            mm(1.0)
        ));
        for c in 0..=COLS {
            let x = MARGIN_X + c as f64 * CARD_W;
            self.out.push_str(&format!(
                "{x:.2} {top:.2} m {x:.2} {:.2} l S\n",
                top - grid_h
            ));
        }
        for r in 0..=ROWS {
            let y = top - r as f64 * CARD_H;
            self.out.push_str(&format!(
                "{MARGIN_X:.2} {y:.2} m {:.2} {y:.2} l S\n",
                MARGIN_X + grid_w
            ));
        }
        self.out.push_str("Q\n");
    }

    fn print_note(&mut self, text: &str) {
        let size = 6.5;
        let w = self.width(Font::Regular, text, size);
        self.text(
            Font::Regular,
            text,
            (PAGE_W - w) / 2.0,
            mm(3.0),
            size,
            MUTED,
        );
    }
}

fn card_origin(i: usize) -> (f64, f64) {
    let r = i / COLS;
    let c = i % COLS;
    (
        MARGIN_X + c as f64 * CARD_W,
        PAGE_H - MARGIN_Y - r as f64 * CARD_H,
    )
}

/// Zbiera obiekty PDF i zapisuje je z tablicą xref.
struct Writer {
    buf: Vec<u8>,
    offsets: Vec<usize>,
}

impl Writer {
    fn new() -> Self {
        let mut buf = b"%PDF-1.5\n".to_vec();
        buf.extend_from_slice(b"%\xE2\xE3\xCF\xD3\n");
        Self {
            buf,
            offsets: Vec::new(),
        }
    }

    /// Dodaje obiekt o kolejnym numerze (1, 2, 3…) i zwraca ten numer.
    fn object(&mut self, dict_or_body: &str) -> usize {
        let id = self.offsets.len() + 1;
        self.offsets.push(self.buf.len());
        self.buf
            .extend_from_slice(format!("{id} 0 obj\n{dict_or_body}\nendobj\n").as_bytes());
        id
    }

    fn stream(&mut self, dict_entries: &str, data: &[u8]) -> usize {
        let id = self.offsets.len() + 1;
        self.offsets.push(self.buf.len());
        self.buf.extend_from_slice(
            format!(
                "{id} 0 obj\n<< {dict_entries} /Length {} >>\nstream\n",
                data.len()
            )
            .as_bytes(),
        );
        self.buf.extend_from_slice(data);
        self.buf.extend_from_slice(b"\nendstream\nendobj\n");
        id
    }

    fn finish(mut self, root: usize) -> Vec<u8> {
        let xref = self.buf.len();
        let n = self.offsets.len() + 1;
        let mut t = format!("xref\n0 {n}\n0000000000 65535 f \n");
        for off in &self.offsets {
            t.push_str(&format!("{off:010} 00000 n \n"));
        }
        t.push_str(&format!(
            "trailer\n<< /Size {n} /Root {root} 0 R >>\nstartxref\n{xref}\n%%EOF\n"
        ));
        self.buf.extend_from_slice(t.as_bytes());
        self.buf
    }
}

fn zlib(data: &[u8]) -> Result<Vec<u8>, String> {
    let mut enc = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
    enc.write_all(data).map_err(|e| e.to_string())?;
    enc.finish().map_err(|e| e.to_string())
}

/// Dopisuje obiekty czcionki Type0 i zwraca numer obiektu głównego.
fn write_font(w: &mut Writer, face: &Face, base_name: &str) -> Result<usize, String> {
    let s = face.scale();
    let bbox = face.face.global_bounding_box();
    let file = zlib(face.data)?;
    // Kolejność: strumień pliku, deskryptor, CIDFont, Type0.
    let file_id = w.stream(
        &format!("/Filter /FlateDecode /Length1 {}", face.data.len()),
        &file,
    );
    let desc_id = w.object(&format!(
        "<< /Type /FontDescriptor /FontName /{base_name} /Flags 32 /FontBBox [{} {} {} {}] /ItalicAngle 0 \
         /Ascent {} /Descent {} /CapHeight {} /StemV 80 /FontFile2 {file_id} 0 R >>",
        (f64::from(bbox.x_min) * s) as i32,
        (f64::from(bbox.y_min) * s) as i32,
        (f64::from(bbox.x_max) * s) as i32,
        (f64::from(bbox.y_max) * s) as i32,
        (f64::from(face.face.ascender()) * s) as i32,
        (f64::from(face.face.descender()) * s) as i32,
        (f64::from(face.face.capital_height().unwrap_or(700)) * s) as i32,
    ));
    let widths: String = face
        .used
        .iter()
        .map(|(gid, wd)| format!("{gid} [{wd}] "))
        .collect();
    let cid_id = w.object(&format!(
        "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /{base_name} \
         /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> \
         /FontDescriptor {desc_id} 0 R /CIDToGIDMap /Identity /DW 500 /W [{widths}] >>"
    ));
    Ok(w.object(&format!(
        "<< /Type /Font /Subtype /Type0 /BaseFont /{base_name} /Encoding /Identity-H /DescendantFonts [{cid_id} 0 R] >>"
    )))
}

/// Wartość licencji z pudełka (model tokenowy od 2026-10, jak `LICENSE_TOKENS_LABEL` na WWW).
pub const LICENSE_VALUE_LABEL: &str = "2 mln tokenów AI";

/// Kod do druku: nowy format (16 znaków bez mylących liter) → 2 linie po 2 grupy
/// WIELKIMI literami, np. `ABCD EFGH` / `JKMN PQRS`. Inny (stary) kod → bez zmian, 1 linia.
/// Odpowiednik `formatLicenseForPrint` z `website/src/lib/licensePdf.ts`.
pub fn format_license_for_print(code: &str) -> Vec<String> {
    let new_format = code.chars().count() == 16
        && code
            .chars()
            .all(|c| matches!(c, 'a'..='h' | 'j' | 'k' | 'm' | 'n' | 'p'..='z' | '2'..='9'));
    if !new_format {
        return vec![code.to_string()];
    }
    let up = code.to_uppercase();
    vec![
        format!("{} {}", &up[0..4], &up[4..8]),
        format!("{} {}", &up[8..12], &up[12..16]),
    ]
}

/// Buduje arkusze PDF (po 2 strony na każde `CARDS_PER_SHEET` kodów).
pub fn license_sheet_pdf(codes: &[String]) -> Result<Vec<u8>, String> {
    let mut reg = Face::new(INTER_REGULAR)?;
    let mut bold = Face::new(INTER_SEMIBOLD)?;
    let sheets = codes.len().div_ceil(CARDS_PER_SHEET).max(1);

    let mut pages: Vec<String> = Vec::new();
    for s in 0..sheets {
        let start = (s * CARDS_PER_SHEET).min(codes.len());
        let end = ((s + 1) * CARDS_PER_SHEET).min(codes.len());
        let sheet_codes = &codes[start..end];

        // Przód (kody)
        let mut cv = Canvas {
            reg: &mut reg,
            bold: &mut bold,
            out: String::new(),
        };
        cv.cut_grid();
        for (i, code) in sheet_codes.iter().enumerate() {
            let (cx, top) = card_origin(i);
            cv.text_centered_in_card(Font::Bold, "KalkMate", cx, top - mm(7.0), 7.0, ACCENT);
            // Kod licencji — zmniejsz czcionkę, jeśli za długi na szerokość karty.
            let max_w = CARD_W - mm(4.0);
            let lines = format_license_for_print(code);
            if lines.len() == 2 {
                // Nowy format: 2 linie po 2 grupy, dużo większy druk.
                let widest = |size: f64| {
                    lines
                        .iter()
                        .map(|l| courier_width(l, size))
                        .fold(0.0, f64::max)
                };
                let mut size = 12.0;
                while size > 6.0 && widest(size) > max_w {
                    size -= 0.5;
                }
                cv.mono_centered_in_card(&lines[0], cx, top - mm(20.5), size, INK);
                cv.mono_centered_in_card(&lines[1], cx, top - mm(26.0), size, INK);
            } else {
                let mut size = 9.0;
                while size > 5.0 && courier_width(code, size) > max_w {
                    size -= 0.5;
                }
                cv.mono_centered_in_card(code, cx, top - mm(25.0), size, INK);
            }
            cv.text_centered_in_card(
                Font::Regular,
                "To jest Twoja licencja",
                cx,
                top - mm(31.0),
                5.0,
                MUTED,
            );
            cv.text_centered_in_card(
                Font::Regular,
                LICENSE_VALUE_LABEL,
                cx,
                top - mm(36.0),
                5.0,
                MUTED,
            );
            cv.text_centered_in_card(
                Font::Bold,
                "kalkmate.pl",
                cx,
                top - CARD_H + mm(5.0),
                5.5,
                ACCENT,
            );
        }
        cv.print_note("Strona 1/2: PRZÓD (kod licencji). Drukuj dwustronnie ze str. 2 (TYŁ) – potnij wzdłuż linii przerywanych.");
        pages.push(cv.out);

        // Tył (instrukcja aktywacji, identyczna w każdej karcie)
        let mut cv = Canvas {
            reg: &mut reg,
            bold: &mut bold,
            out: String::new(),
        };
        cv.cut_grid();
        let steps = [
            "1. Wejdź na kalkmate.pl",
            "2. Zaloguj się / załóż konto",
            "3. Otwórz Panel",
            "4. Wpisz kod licencji",
            "5. Aktywuj = 2 mln tokenów AI",
        ];
        for i in 0..sheet_codes.len() {
            let (cx, top) = card_origin(i);
            cv.text_centered_in_card(Font::Bold, "Jak aktywować?", cx, top - mm(7.0), 6.0, INK);
            for (li, line) in steps.iter().enumerate() {
                cv.text(
                    Font::Regular,
                    line,
                    cx + mm(3.0),
                    top - mm(15.0) - li as f64 * mm(5.2),
                    5.0,
                    INK,
                );
            }
            cv.text_centered_in_card(
                Font::Bold,
                "kalkmate.pl/panel",
                cx,
                top - CARD_H + mm(5.0),
                5.5,
                ACCENT,
            );
        }
        cv.print_note("Strona 2/2: TYŁ (instrukcja aktywacji) – jednakowa dla każdej karty.");
        pages.push(cv.out);
    }

    // Obiekty: najpierw czcionki (znamy już użyte glify), potem strony.
    let mut w = Writer::new();
    let f1 = write_font(&mut w, &reg, "Inter-Regular")?;
    let f2 = write_font(&mut w, &bold, "Inter-SemiBold")?;
    let f3 = w.object(
        "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>",
    );
    let mut page_ids = Vec::new();
    // Numer obiektu /Pages poznamy po dodaniu stron: strona + treść = 2 obiekty na stronę.
    let pages_id = w.offsets.len() + 1 + pages.len() * 2;
    for content in &pages {
        let c = zlib(content.as_bytes())?;
        let content_id = w.stream("/Filter /FlateDecode", &c);
        let id = w.object(&format!(
            "<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 {PAGE_W:.3} {PAGE_H:.3}] \
             /Resources << /Font << /F1 {f1} 0 R /F2 {f2} 0 R /F3 {f3} 0 R >> >> /Contents {content_id} 0 R >>"
        ));
        page_ids.push(id);
    }
    let kids: String = page_ids.iter().map(|i| format!("{i} 0 R ")).collect();
    let got = w.object(&format!(
        "<< /Type /Pages /Kids [{kids}] /Count {} >>",
        page_ids.len()
    ));
    debug_assert_eq!(got, pages_id);
    let root = w.object(&format!("<< /Type /Catalog /Pages {pages_id} 0 R >>"));
    Ok(w.finish(root))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grid_is_5x5() {
        assert_eq!(COLS, 5);
        assert_eq!(ROWS, 5);
        assert_eq!(CARDS_PER_SHEET, 25);
    }

    #[test]
    fn builds_pdf() {
        let codes: Vec<String> = (0..30).map(|i| format!("ab{i:02}+=%1234-56x")).collect();
        let pdf = license_sheet_pdf(&codes).unwrap();
        assert!(pdf.starts_with(b"%PDF-1.5"));
        assert!(pdf.ends_with(b"%%EOF\n"));
        if let Ok(dir) = std::env::var("KALKMATE_PDF_OUT") {
            std::fs::write(dir, &pdf).unwrap();
        }
    }

    #[test]
    fn new_codes_print_in_two_lines() {
        assert_eq!(
            format_license_for_print("abcdefgh23456789"),
            vec!["ABCD EFGH".to_string(), "2345 6789".to_string()]
        );
        // Stary format (z -+=%) albo zła długość → 1 linia bez zmian.
        assert_eq!(format_license_for_print("ab01+=%1234-56x"), vec!["ab01+=%1234-56x".to_string()]);
        assert_eq!(format_license_for_print("abcdefgh2345678"), vec!["abcdefgh2345678".to_string()]);
        // Mylące znaki (i, l, o, 0, 1) nie należą do nowego alfabetu.
        assert_eq!(format_license_for_print("abcdefgh2345678i").len(), 1);
    }

    #[test]
    fn builds_pdf_new_codes() {
        let codes: Vec<String> = (0..3).map(|_| "abcdefgh23456789".to_string()).collect();
        let pdf = license_sheet_pdf(&codes).unwrap();
        assert!(pdf.starts_with(b"%PDF-1.5"));
        if let Ok(path) = std::env::var("KALKMATE_PDF_OUT_NEW") {
            std::fs::write(path, &pdf).unwrap();
        }
    }
}
