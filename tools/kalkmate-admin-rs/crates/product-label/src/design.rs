//! Projekt etykiety: układ przeniesiony z CSS (`PRODUCT_LABEL_CSS`) na ręczne
//! pozycjonowanie w mm. Zasady druku termicznego: tylko czerń na bieli.
//! Czcionka: Liberation Sans Bold (metrycznie zgodna z Arialem z oryginału).

use crate::ean::{ean13_bits, PRODUCT_GTIN};
use crate::pdf::{svg_circle, svg_path, Bitmap1, Builder, FontId, Ink, PX};

static SANS_BOLD: &[u8] = include_bytes!("../fonts/LiberationSans-Bold.ttf");
static MONO_BOLD: &[u8] = include_bytes!("../fonts/LiberationMono-Bold.ttf");
static SCREEN_PNG: &[u8] = include_bytes!("../assets/screen.png");

const PAGE_W: f64 = 100.0;
const PAGE_H: f64 = 150.0;
const X0: f64 = 4.5;
const W: f64 = 91.0;
const RIGHT: f64 = X0 + W;
/// Dolna krawędź obszaru treści (150 − padding 4).
const BOTTOM: f64 = PAGE_H - 4.0;
/// Chromium zaokrągla grubość ramek do pełnych pikseli CSS (min. 1 px).
const B: f64 = PX;

// Ikony 8×8 — te same bitmapy co w firmware (src/ui_kit.h, bit 0 = lewy piksel).
const ICO_DISPLAY: [u8; 8] = [0xFF, 0x81, 0x81, 0x81, 0xFF, 0x18, 0x3C, 0x00];
const ICO_CAMERA: [u8; 8] = [0x1C, 0xFF, 0x99, 0xA5, 0xA5, 0x99, 0xFF, 0x00];
const ICO_GLOBE: [u8; 8] = [0x3C, 0x5A, 0x99, 0xFF, 0x99, 0x5A, 0x3C, 0x00];
const ICO_WIFI: [u8; 8] = [0x7E, 0x81, 0x3C, 0x42, 0x18, 0x24, 0x00, 0x18];
const ICO_BATTERY: [u8; 8] = [0x00, 0x7F, 0x41, 0xDD, 0xDD, 0x41, 0x7F, 0x00];
const ICO_GEAR: [u8; 8] = [0x18, 0x7E, 0x66, 0xC3, 0xC3, 0x66, 0x7E, 0x18];
const ICO_INFO: [u8; 8] = [0x3C, 0x66, 0xFF, 0xE7, 0xE7, 0xE7, 0x7E, 0x3C];
const ICO_NOTES: [u8; 8] = [0x7E, 0x42, 0x5A, 0x42, 0x5A, 0x42, 0x7E, 0x00];
const ICO_CHECK: [u8; 8] = [0x00, 0xC0, 0xE0, 0x70, 0x3B, 0x1F, 0x0E, 0x04];
const ICO_CLOUD: [u8; 8] = [0x00, 0x18, 0x3C, 0x7E, 0xFF, 0xFF, 0x7E, 0x00];

const CE_PATH_1: &str = "M110,199.498744A100,100 0 0 1 100,200A100,100 0 0 1 100,0A100,100 0 0 1 110,0.501256L110,30.501256A70,70 0 0 0 100,30A70,70 0 0 0 100,170A70,70 0 0 0 110,169.498744Z";
const CE_PATH_2: &str = "M280,199.498744A100,100 0 0 1 270,200A100,100 0 0 1 270,0A100,100 0 0 1 280,0.501256L280,30.501256A70,70 0 0 0 270,30A70,70 0 0 0 201.620283,85L260,85L260,115L201.620283,115A70,70 0 0 0 270,170A70,70 0 0 0 280,169.498744Z";

/// Jedna sztuka zamówienia: numer seryjny i imię/nick do personalizacji (może być puste).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LabelUnit {
    pub serial: String,
    pub name: String,
}

/// Poziom „dopasowania” (kumulatywny) — jak `data-fit` w ProductLabel.tsx:
/// 0 = wygląd 1:1 z plikiem źródłowym, 1–4 = kolejne zagęszczenia, gdy treść się nie mieści.
#[derive(Clone, Copy)]
struct Fit(u8);

impl Fit {
    fn ge(self, n: u8) -> bool {
        self.0 >= n
    }
}
const FIT_LEVELS: u8 = 4;

fn sanitize(s: &str) -> String {
    s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect::<String>().trim().to_string()
}

fn load_screen() -> Result<Bitmap1, String> {
    let img = image::load_from_memory(SCREEN_PNG).map_err(|e| format!("obraz ekranu: {e}"))?.to_luma8();
    let (w, h) = img.dimensions();
    let stride = (w as usize).div_ceil(8);
    let mut data = vec![0u8; stride * h as usize];
    for (x, y, p) in img.enumerate_pixels() {
        if p.0[0] >= 128 {
            data[y as usize * stride + x as usize / 8] |= 0x80 >> (x % 8);
        }
    }
    Ok(Bitmap1 { width: w, height: h, data })
}

/// PDF z etykietami: dla każdej sztuki tył, potem przód (po 100×150 mm).
pub fn render_product_labels(units: &[LabelUnit]) -> Result<Vec<u8>, String> {
    if units.is_empty() {
        return Err("Brak sztuk do wydruku".into());
    }
    let mut b = Builder::new(SANS_BOLD, MONO_BOLD, PAGE_W, PAGE_H)?;
    b.set_image(load_screen()?);
    for u in units {
        let sn = sanitize(&u.serial);
        let name = sanitize(&u.name);
        let fit = pick_fit(&mut b, |b, f| back(b, &sn, &name, f));
        b.begin_page();
        back(&mut b, &sn, &name, fit);
        b.end_page();
        let fit = pick_fit(&mut b, |b, f| front(b, &name, f));
        b.begin_page();
        front(&mut b, &name, fit);
        b.end_page();
    }
    b.finish()
}

/// Najniższy poziom dopasowania, przy którym treść mieści się w etykiecie
/// (próba na sucho — nic nie jest rysowane).
fn pick_fit(b: &mut Builder, layout: impl Fn(&mut Builder, Fit) -> f64) -> Fit {
    b.dry = true;
    let mut chosen = Fit(FIT_LEVELS);
    for level in 0..=FIT_LEVELS {
        // tolerancja 1 px CSS jak w `scrollHeight <= clientHeight + 1`
        if layout(b, Fit(level)) <= BOTTOM + PX {
            chosen = Fit(level);
            break;
        }
    }
    b.dry = false;
    chosen
}

// --- elementy wspólne -------------------------------------------------------------------------

/// Tekst wyrównany do prawej krawędzi `right` (z końcowym odstępem między literami, jak CSS).
#[allow(clippy::too_many_arguments)]
fn text_right(b: &mut Builder, f: FontId, size: f64, ls: f64, right: f64, base_y: f64, s: &str, ink: Ink) {
    let w = b.text_width(f, size, ls, s);
    b.text(f, size, ls, right - w, base_y, s, ink);
}

/// Tekst wyśrodkowany w przedziale `[x, x+w]`.
#[allow(clippy::too_many_arguments)]
fn text_center(b: &mut Builder, f: FontId, size: f64, ls: f64, x: f64, w: f64, base_y: f64, s: &str, ink: Ink) {
    let tw = b.text_width(f, size, ls, s);
    b.text(f, size, ls, x + (w - tw) / 2.0, base_y, s, ink);
}

/// Nagłówek sekcji (ikona + napis + linia). Zwraca Y po dolnym marginesie.
fn section_title(b: &mut Builder, y: f64, icon: &[u8; 8], text: &str, fit: Fit) -> f64 {
    let (mt, mb) = if fit.ge(1) { (1.6, 1.0) } else { (2.4, 1.4) };
    let top = y + mt;
    let (size, ls) = (2.6, 0.35);
    let line = b.line_normal(FontId::Sans, size);
    let content = line.max(3.0);
    b.pixel_icon(X0, top + (content - 3.0) / 2.0, 3.0, icon, Ink::Black);
    let base = top + (content - line) / 2.0 + b.baseline_off(FontId::Sans, size, None);
    b.text(FontId::Sans, size, ls, X0 + 3.0 + 1.6, base, &text.to_uppercase(), Ink::Black);
    b.fill_rect(X0, top + content + 0.8, W, B, Ink::Black);
    top + content + 0.8 + B + mb
}

// --- TYŁ -------------------------------------------------------------------------------------

struct Chip {
    lines: Vec<String>,
    size: f64,
    ls: f64,
    padx: f64,
    pady: f64,
    filled: bool,
    w: f64,
    h: f64,
}

impl Chip {
    fn new(b: &Builder, text: &str, size: f64, ls: f64, padx: f64, pady: f64, filled: bool, max_w: f64) -> Chip {
        let border = if filled { 0.0 } else { B };
        let lh = size * 1.34;
        let natural = b.text_width(FontId::Sans, size, ls, text) + 2.0 * padx + 2.0 * border;
        let (w, lines) = if natural <= max_w {
            (natural, vec![text.to_string()])
        } else {
            let inner = max_w - 2.0 * padx - 2.0 * border;
            (max_w, b.wrap(FontId::Sans, size, ls, text, inner))
        };
        let h = lines.len() as f64 * lh + 2.0 * pady + 2.0 * border;
        Chip { lines, size, ls, padx, pady, filled, w, h }
    }
}

/// Rysuje tył; zwraca naturalną dolną krawędź treści (do wyboru poziomu dopasowania).
fn back(b: &mut Builder, sn: &str, name: &str, fit: Fit) -> f64 {
    let sans = FontId::Sans;
    let mono = FontId::Mono;
    let mut y = 4.0;

    // nagłówek: czarny pasek
    {
        let bar_h = 11.4;
        b.fill_rrect(X0, y, W, bar_h, 1.6, Ink::Black);
        b.text(sans, 7.0, -0.2, X0 + 3.0, y + 2.2 + b.baseline_off(sans, 7.0, Some(7.0)), "KalkMate", Ink::White);
        let lh = 2.5 * 1.25;
        let top = y + (bar_h - 2.0 * lh) / 2.0;
        for (i, line) in ["KALKULATOR AI", "Z KAMERĄ"].iter().enumerate() {
            let base = top + i as f64 * lh + b.baseline_off(sans, 2.5, Some(lh));
            text_right(b, sans, 2.5, 0.5, RIGHT - 3.0, base, line, Ink::White);
        }
        y += bar_h;
    }

    // opis w 3 językach
    y = section_title(b, y, &ICO_INFO, "Opis produktu", fit);
    {
        let (size, lh) = if fit.ge(2) { (2.4, 2.4 * 1.2) } else { (2.6, 2.6 * 1.26) };
        let mb = if fit.ge(1) { 0.5 } else { 0.9 };
        let rows = [
            ("PL", "Kalkulator edukacyjny z kamerą i AI — fotografuje zadanie i pokazuje pełne rozwiązanie krok po kroku na ekranie OLED. Matematyka, fizyka, chemia, biologia."),
            ("EN", "Educational calculator with a camera and AI — photographs the problem and shows the full step-by-step solution on the OLED screen. Math, physics, chemistry, biology."),
            ("DE", "Lernrechner mit Kamera und KI — fotografiert die Aufgabe und zeigt die vollständige Lösung Schritt für Schritt auf dem OLED-Display. Mathe, Physik, Chemie, Biologie."),
        ];
        for (lang, text) in rows {
            let lines = b.wrap(sans, size, 0.02, text, W - 8.0);
            let row_h = (lines.len() as f64 * lh).max(3.3);
            b.stroke_rrect(X0, y, 6.0, 3.3, 0.8, B);
            let tw = b.text_width(sans, 2.0, 0.02, lang);
            b.text(sans, 2.0, 0.02, X0 + (6.0 - tw) / 2.0, y + B + b.baseline_off(sans, 2.0, Some(2.8)), lang, Ink::Black);
            for (i, l) in lines.iter().enumerate() {
                let base = y + i as f64 * lh + b.baseline_off(sans, size, Some(lh));
                b.text(sans, size, 0.02, X0 + 8.0, base, l, Ink::Black);
            }
            y += row_h + mb;
        }
    }

    // dane techniczne
    y = section_title(b, y, &ICO_GEAR, "Dane techniczne", fit);
    {
        let size = 2.6;
        let pad = if fit.ge(1) { 0.35 } else { 0.6 };
        let line = b.line_normal(sans, size);
        let rows: [(&[u8; 8], &str, &str); 5] = [
            (&ICO_DISPLAY, "Ekran / Display", "OLED 256×64 px"),
            (&ICO_CAMERA, "Kamera / Camera", "OV2640"),
            (&ICO_BATTERY, "Zasilanie / Power", "Li-Po 3,7 V 1500 mAh · USB-C 5 V"),
            (&ICO_WIFI, "Łączność / Connectivity", "WiFi 2,4 GHz"),
            (&ICO_GLOBE, "Języki / Languages", "11 (PL EN DE CS SK LT…)"),
        ];
        for (i, (ico, label, value)) in rows.iter().enumerate() {
            let last = i == rows.len() - 1;
            let h = 2.0 * pad + line + if last { 0.0 } else { B };
            b.pixel_icon(X0, y + pad + (line - 2.8) / 2.0, 2.8, ico, Ink::Black);
            let base = y + pad + b.baseline_off(sans, size, None);
            b.text(sans, size, 0.0, X0 + 2.8 + 1.6, base, label, Ink::Black);
            text_right(b, sans, size, 0.0, RIGHT, base, value, Ink::Black);
            if !last {
                b.fill_rect(X0, y + h - B, W, B, Ink::Black);
            }
            y += h;
        }
    }

    // EAN-13: moduł 0.375 mm = 3 punkty termika 203 dpi; 113 modułów ze strefami ciszy
    {
        y += if fit.ge(1) { 1.0 } else { 2.0 };
        let (bar_w, h) = (0.375, 17.0);
        let svg_w = 113.0 * bar_w;
        let sx = X0 + (W - svg_w) / 2.0;
        if let Some(bits) = ean13_bits(PRODUCT_GTIN) {
            let is_guard = |i: usize| i < 3 || (45..50).contains(&i) || i >= 92;
            let mut i = 0;
            while i < bits.len() {
                if !bits[i] {
                    i += 1;
                    continue;
                }
                // pręty o tej samej wysokości zlewamy w jeden prostokąt
                let g = is_guard(i);
                let mut j = i + 1;
                while j < bits.len() && bits[j] && is_guard(j) == g {
                    j += 1;
                }
                let bh = if g { h } else { h * 55.0 / 60.0 };
                b.fill_rect(sx + (11 + i) as f64 * bar_w, y, (j - i) as f64 * bar_w, bh, Ink::Black);
                i = j;
            }
        }
        let g = PRODUCT_GTIN;
        let digits = format!("{} {} {}", &g[..1], &g[1..7], &g[7..13]);
        let base = y + h + 0.6 + b.baseline_off(mono, 3.0, None);
        text_center(b, mono, 3.0, 0.9, X0, W, base, &digits, Ink::Black);
        y += h + 0.6 + b.line_normal(mono, 3.0);
    }

    // blok zgodności CE / WEEE + dane producenta + SN
    let info_x = X0 + B + 2.6 + 9.8 + 2.6;
    let info_w = RIGHT - B - 2.6 - info_x;
    let (cs, cpy, cpx) = if fit.ge(3) { (2.2, 0.3, 1.2) } else { (2.4, 0.35, 1.6) };
    let tags_gap = if fit.ge(3) { 1.0 } else { 1.4 };
    let mut chips = vec![Chip::new(b, &format!("SN {sn}"), cs, 0.2, cpx, cpy, true, info_w)];
    if !name.is_empty() {
        let (ns, nls) = if fit.ge(4) { (2.1, 0.0) } else { (cs, 0.2) };
        chips.push(Chip::new(b, &format!("Dla: {name}"), ns, nls, cpx, cpy, false, info_w));
    }
    chips.push(Chip::new(b, "Made in Poland", cs, 0.2, cpx, cpy, false, info_w));
    // upakowanie w wiersze (flex-wrap)
    let mut rows: Vec<Vec<usize>> = vec![Vec::new()];
    let mut row_w = 0.0;
    for (i, c) in chips.iter().enumerate() {
        let cur = rows.last().map_or(0, Vec::len);
        if cur > 0 && row_w + tags_gap + c.w > info_w + 1e-6 {
            rows.push(Vec::new());
            row_w = 0.0;
        }
        row_w += if rows.last().is_some_and(|r| r.is_empty()) { 0.0 } else { tags_gap };
        row_w += c.w;
        if let Some(r) = rows.last_mut() {
            r.push(i);
        }
    }
    let row_heights: Vec<f64> = rows.iter().map(|r| r.iter().map(|i| chips[*i].h).fold(0.0, f64::max)).collect();
    let tags_h = row_heights.iter().sum::<f64>() + tags_gap * (rows.len() as f64 - 1.0);

    let model_h = 3.1 * 1.2;
    let info_lh = 2.35 * 1.34;
    let info_h = model_h + 0.6 + 4.0 * info_lh + 1.2 + tags_h;
    let rohs_size = 2.6;
    let rohs_w = b.text_width(sans, rohs_size, 0.0, "RoHS") + 2.0 * 1.0 + 2.0 * B;
    let rohs_h = b.line_normal(sans, rohs_size) + 0.4 + 2.0 * B;
    let marks_h = 7.0 + rohs_h + 8.8;
    let content_h = info_h.max(marks_h + 2.0 * 1.4);
    let comp_h = content_h + 2.0 * (B + 2.2);

    let foot_size = 2.4;
    let foot_h = b.line_normal(sans, foot_size);
    let foot_mt = if fit.ge(1) { 1.2 } else { 2.0 };
    let natural_bottom = y + comp_h + foot_mt + foot_h;
    let comp_top = y.max(BOTTOM - foot_h - foot_mt - comp_h);

    b.stroke_rrect(X0, comp_top, W, comp_h, 1.6, B);
    let cx = X0 + B + 2.6;
    let cy = comp_top + B + 2.2;
    // znaki: CE (góra), RoHS, WEEE (dół) — space-between
    let sp = (content_h - marks_h) / 2.0;
    if let (Ok(p1), Ok(p2)) = (svg_path(CE_PATH_1), svg_path(CE_PATH_2)) {
        b.svg(cx, cy, 9.8, 7.0, 280.0, 200.0, &format!("{p1}f\n{p2}f\n"));
    }
    let ry = cy + 7.0 + sp;
    let rx = cx + (9.8 - rohs_w) / 2.0;
    b.stroke_rrect(rx, ry, rohs_w, rohs_h, 0.8, B);
    b.text(sans, rohs_size, 0.0, rx + B + 1.0, ry + B + 0.2 + b.baseline_off(sans, rohs_size, None), "RoHS", Ink::Black);
    let weee = "2.4 w 8.2 6.4 m 31.8 6.4 l S\n17.4 3.6 5.2 2.4 re f\n2 w 10.2 7.6 m 12.2 29.6 l 27.8 29.6 l 29.8 7.6 l S\n";
    let weee2 = format!(
        "{}{}2.2 w 4.8 1.6 m 35.2 34.4 l S\n35.2 1.6 m 4.8 34.4 l S\n5.6 38 28.8 4 re f\n",
        svg_circle(14.6, 31.6, 2.0) + "f\n",
        svg_circle(25.4, 31.6, 2.0) + "f\n"
    );
    b.svg(cx + (9.8 - 8.0) / 2.0, ry + rohs_h + sp, 8.0, 8.8, 40.0, 44.0, &format!("{weee}{weee2}"));

    // dane producenta
    let mut iy = cy;
    b.text(sans, 3.1, 0.0, info_x, iy + b.baseline_off(sans, 3.1, Some(model_h)), "KalkMate-ESP32S3-v1", Ink::Black);
    iy += model_h + 0.6;
    for line in [
        "Seria / Batch: PCB-v4-2026",
        "Producent / Manufacturer:",
        "KAJPA Kacper Popko",
        "ul. Zastawie I 37, 16-070 Choroszcz, PL",
    ] {
        b.text(sans, 2.35, 0.0, info_x, iy + b.baseline_off(sans, 2.35, Some(info_lh)), line, Ink::Black);
        iy += info_lh;
    }
    iy += 1.2;
    for (ri, row) in rows.iter().enumerate() {
        let mut x = info_x;
        for i in row {
            let c = &chips[*i];
            let (ink, border) = if c.filled {
                b.fill_rrect(x, iy, c.w, row_heights[ri], 0.8, Ink::Black);
                (Ink::White, 0.0)
            } else {
                b.stroke_rrect(x, iy, c.w, row_heights[ri], 0.8, B);
                (Ink::Black, B)
            };
            let lh = c.size * 1.34;
            for (li, l) in c.lines.iter().enumerate() {
                let base = iy + border + c.pady + li as f64 * lh + b.baseline_off(sans, c.size, Some(lh));
                b.text(sans, c.size, c.ls, x + border + c.padx, base, l, ink);
            }
            x += c.w + tags_gap;
        }
        iy += row_heights[ri] + tags_gap;
    }

    // stopka
    let foot_top = BOTTOM - foot_h;
    let base = foot_top + b.baseline_off(sans, foot_size, None);
    b.text(sans, foot_size, 0.0, X0, base, "kalkmate.pl · kalkmate.eu", Ink::Black);
    text_right(b, sans, foot_size, 0.0, RIGHT, base, "kontakt@kalkmate.pl", Ink::Black);

    natural_bottom
}

// --- PRZÓD -----------------------------------------------------------------------------------

/// Rysuje przód; zwraca naturalną dolną krawędź treści.
fn front(b: &mut Builder, name: &str, fit: Fit) -> f64 {
    let sans = FontId::Sans;
    let mut y = 4.0 + 2.0;

    // hero
    {
        let lh = 15.0 * 0.95;
        text_center(b, sans, 15.0, -0.6, X0, W, y + b.baseline_off(sans, 15.0, Some(lh)), "KalkMate", Ink::Black);
        y += lh + 1.8;
        let base = y + b.baseline_off(sans, 3.0, None);
        text_center(b, sans, 3.0, 0.9, X0, W, base, &"Kalkulator AI z kamerą".to_uppercase(), Ink::Black);
        y += b.line_normal(sans, 3.0);
    }

    // zrzut ekranu urządzenia
    {
        y += if fit.ge(1) { 2.5 } else { 4.0 };
        let x = X0 + (W - 86.0) / 2.0;
        b.fill_rrect(x, y, 86.0, 24.8, 2.4, Ink::Black);
        b.image(x + 2.2, y + 2.2, 81.6, 20.4);
        y += 24.8;
    }

    // kroki: Zdjęcie › AI › Rozwiązanie
    {
        y += if fit.ge(1) { 2.5 } else { 4.0 };
        let t_size = 2.5;
        let step_h = 11.0 + 1.2 + b.line_normal(sans, t_size);
        let chev_w = b.text_width(sans, 5.0, 0.0, "›");
        let total = 3.0 * 20.0 + 2.0 * chev_w + 4.0 * 2.0;
        let mut x = X0 + (W - total) / 2.0;
        let steps: [(&[u8; 8], &str); 3] = [(&ICO_CAMERA, "Zdjęcie"), (&ICO_CLOUD, "AI"), (&ICO_CHECK, "Rozwiązanie")];
        for (i, (ico, label)) in steps.iter().enumerate() {
            b.fill_rrect(x + 4.5, y, 11.0, 11.0, 2.0, Ink::Black);
            b.pixel_icon(x + 4.5 + (11.0 - 6.4) / 2.0, y + (11.0 - 6.4) / 2.0, 6.4, ico, Ink::White);
            let base = y + 11.0 + 1.2 + b.baseline_off(sans, t_size, None);
            text_center(b, sans, t_size, 0.25, x, 20.0, base, &label.to_uppercase(), Ink::Black);
            x += 20.0 + 2.0;
            if i < 2 {
                let top = y + (step_h - (5.0 + 3.6)) / 2.0;
                b.text(sans, 5.0, 0.0, x, top + b.baseline_off(sans, 5.0, Some(5.0)), "›", Ink::Black);
                x += chev_w + 2.0;
            }
        }
        y += step_h;
    }

    // hasło
    {
        y += if fit.ge(1) { 2.5 } else { 4.0 };
        let lh = 6.2 * 1.15;
        for (i, l) in ["Zrób zdjęcie.", "Otrzymaj rozwiązanie."].iter().enumerate() {
            let base = y + i as f64 * lh + b.baseline_off(sans, 6.2, Some(lh));
            text_center(b, sans, 6.2, -0.15, X0, W, base, l, Ink::Black);
        }
        y += 2.0 * lh;
    }

    // personalizacja (gdy jest imię)
    if !name.is_empty() {
        y += 3.0;
        let n_size = match fit.0 {
            0 | 1 => 5.4,
            2 => 4.4,
            3 => 3.6,
            _ => 3.0,
        };
        let pad = if fit.ge(4) { 1.2 } else { 1.8 };
        let inner_x = X0 + B + 2.0;
        let inner_w = W - 2.0 * B - 4.0;
        let l_size = 2.3;
        let l_h = b.line_normal(sans, l_size);
        let n_lines = b.wrap(sans, n_size, 0.0, name, inner_w);
        let n_lh = b.line_normal(sans, n_size);
        let h = 2.0 * B + 2.0 * pad + l_h + 0.4 + n_lines.len() as f64 * n_lh;
        b.stroke_rrect(X0, y, W, h, 1.6, B);
        let top = y + B + pad;
        let base = top + b.baseline_off(sans, l_size, None);
        text_center(b, sans, l_size, 0.5, inner_x, inner_w, base, &"Personalizowany egzemplarz dla".to_uppercase(), Ink::Black);
        let mut ny = top + l_h + 0.4;
        for l in &n_lines {
            text_center(b, sans, n_size, 0.0, inner_x, inner_w, ny + b.baseline_off(sans, n_size, None), l, Ink::Black);
            ny += n_lh;
        }
        y += h;
    }

    // cechy
    {
        y += 3.4;
        b.fill_rect(X0, y, W, B, Ink::Black);
        y += B;
        let pad = if fit.ge(1) { 0.9 } else { 1.5 };
        let feats: [(&[u8; 8], &str, &str); 4] = [
            (&ICO_CAMERA, "Kamera + AI", " — sfotografuj zadanie, reszta dzieje się sama"),
            (&ICO_DISPLAY, "Ekran OLED", " — pełne rozwiązanie krok po kroku"),
            (&ICO_NOTES, "Matematyka · Fizyka · Chemia · Biologia", ""),
            (&ICO_BATTERY, "Bateria 1500 mAh", " — ładowanie USB-C"),
        ];
        let line = b.line_normal(sans, 2.9);
        for (ico, bold, rest) in feats {
            b.pixel_icon(X0, y + pad, 4.0, ico, Ink::Black);
            let base = y + pad + (4.0 - line) / 2.0 + b.baseline_off(sans, 2.9, None);
            let x = X0 + 4.0 + 2.4;
            b.text(sans, 2.9, 0.0, x, base, bold, Ink::Black);
            if !rest.is_empty() {
                let w = b.text_width(sans, 2.9, 0.0, bold);
                b.text(sans, 2.7, 0.0, x + w, base, rest, Ink::Black);
            }
            let h = 2.0 * pad + 4.0 + B;
            b.fill_rect(X0, y + h - B, W, B, Ink::Black);
            y += h;
        }
    }

    // dół: przyklejony do spodu etykiety
    let bottom_h = 1.5 + b.line_normal(sans, 2.9);
    let natural_bottom = y + bottom_h;
    let top = y.max(BOTTOM - bottom_h);
    let base = top + 1.5 + b.baseline_off(sans, 2.9, None);
    b.text(sans, 2.7, 0.0, X0, base, "11 języków · bez abonamentu", Ink::Black);
    text_right(b, sans, 2.9, 0.0, RIGHT, base, "kalkmate.pl · kalkmate.eu", Ink::Black);
    natural_bottom
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unit(sn: &str, name: &str) -> LabelUnit {
        LabelUnit { serial: sn.into(), name: name.into() }
    }

    #[test]
    fn two_pages_per_unit() {
        let pdf = render_product_labels(&[unit("06", "Jan Kowalski"), unit("07", "")]).unwrap();
        assert!(pdf.starts_with(b"%PDF-1.5"));
        assert!(pdf.ends_with(b"%%EOF\n"));
        let text = String::from_utf8_lossy(&pdf);
        assert!(text.contains("/Count 4"));
    }

    #[test]
    fn empty_input_is_error() {
        assert!(render_product_labels(&[]).is_err());
    }

    #[test]
    fn long_name_raises_fit_level() {
        let mut b = Builder::new(SANS_BOLD, MONO_BOLD, PAGE_W, PAGE_H).unwrap();
        let long = "Aleksandra Maria Kowalska-Nowakowska-Wiśniewska";
        let fit = pick_fit(&mut b, |b, f| back(b, "106", long, f));
        assert!(fit.0 >= 1);
        // przy najwyższym poziomie treść się mieści
        b.dry = true;
        assert!(back(&mut b, "106", long, fit) <= BOTTOM + 1.0);
    }

    #[test]
    fn short_name_keeps_original_look() {
        let mut b = Builder::new(SANS_BOLD, MONO_BOLD, PAGE_W, PAGE_H).unwrap();
        assert_eq!(pick_fit(&mut b, |b, f| back(b, "06", "", f)).0, 0);
        assert_eq!(pick_fit(&mut b, |b, f| front(b, "", f)).0, 0);
    }

    #[test]
    fn wrap_breaks_on_words_and_hyphen() {
        let b = Builder::new(SANS_BOLD, MONO_BOLD, PAGE_W, PAGE_H).unwrap();
        let lines = b.wrap(FontId::Sans, 2.6, 0.0, "aaa bbb-ccc ddd", b.text_width(FontId::Sans, 2.6, 0.0, "aaa bbb-") + 0.01);
        assert_eq!(lines, vec!["aaa bbb-", "ccc ddd"]);
        // słowo dłuższe niż linia łamie się po znakach
        let w = b.text_width(FontId::Sans, 2.6, 0.0, "abcd");
        let lines = b.wrap(FontId::Sans, 2.6, 0.0, "abcdefghij", w);
        assert!(lines.len() >= 2 && lines.concat() == "abcdefghij");
    }

    #[test]
    fn dump_samples() {
        if let Ok(dir) = std::env::var("KALKMATE_LABEL_OUT") {
            let named = render_product_labels(&[unit("06", "Jan Kowalski")]).unwrap();
            std::fs::write(format!("{dir}/mine-name.pdf"), named).unwrap();
            let plain = render_product_labels(&[unit("06", "")]).unwrap();
            std::fs::write(format!("{dir}/mine-noname.pdf"), plain).unwrap();
            let long = render_product_labels(&[unit("106", "Aleksandra Kowalska-Nowakowska Wiśniewska")]).unwrap();
            std::fs::write(format!("{dir}/mine-long.pdf"), long).unwrap();
        }
    }
}
