//! Minimalny zapis PDF dla etykiet: strony o stałym rozmiarze, tekst w osadzonych
//! czcionkach TrueType (Type0/Identity-H), wypełnione prostokąty i ścieżki,
//! jeden obraz 1-bitowy. Współrzędne w milimetrach, początek w LEWYM GÓRNYM rogu
//! strony (oś Y w dół — jak w CSS), konwersja na układ PDF dzieje się tutaj.
//! Wywodzi się z `pages-catalog/src/pdf.rs` (arkusz kart licencyjnych).

use std::collections::BTreeMap;
use std::io::Write;

/// Punkty PDF na milimetr.
pub const MM: f64 = 72.0 / 25.4;
/// Szerokość 1 px CSS (96 dpi) w mm — Chromium zaokrągla do tego grubość ramek.
pub const PX: f64 = 25.4 / 96.0;

/// Czcionka TrueType osadzana jako Type0/Identity-H.
pub struct Face {
    data: &'static [u8],
    face: ttf_parser::Face<'static>,
    /// glif → szerokość w jednostkach 1/1000 em (do tablicy /W).
    used: BTreeMap<u16, u32>,
}

impl Face {
    pub fn new(data: &'static [u8]) -> Result<Self, String> {
        let face = ttf_parser::Face::parse(data, 0).map_err(|e| format!("czcionka: {e}"))?;
        Ok(Self { data, face, used: BTreeMap::new() })
    }

    fn scale(&self) -> f64 {
        1000.0 / f64::from(self.face.units_per_em())
    }

    fn glyph(&self, c: char) -> u16 {
        // znaki spoza czcionki (np. emoji w imieniu) → „?”, żeby nie drukować pustego prostokąta
        self.face.glyph_index(c).or_else(|| self.face.glyph_index('?')).map(|g| g.0).unwrap_or(0)
    }

    /// Szerokość glifu w 1/1000 em.
    fn advance(&self, gid: u16) -> f64 {
        f64::from(self.face.glyph_hor_advance(ttf_parser::GlyphId(gid)).unwrap_or(0)) * self.scale()
    }

    /// (ascent, descent, lineGap) jako ułamki em.
    pub fn metrics(&self) -> (f64, f64, f64) {
        let u = f64::from(self.face.units_per_em());
        (
            f64::from(self.face.ascender()) / u,
            -f64::from(self.face.descender()) / u,
            f64::from(self.face.line_gap()) / u,
        )
    }

    /// Szerokość tekstu w mm (bez odstępów między literami).
    pub fn width_mm(&self, text: &str, size_mm: f64) -> f64 {
        text.chars().map(|c| self.advance(self.glyph(c))).sum::<f64>() * size_mm / 1000.0
    }

    /// Glify tekstu (zapamiętuje użyte do tablicy szerokości) z korektą `adj`
    /// (tysięczne części wielkości czcionki, jak w operatorze TJ) po każdym glifie.
    fn encode_tj(&mut self, text: &str, adj: f64) -> String {
        let mut out = String::from("[");
        for c in text.chars() {
            let gid = self.glyph(c);
            self.used.insert(gid, self.advance(gid).round() as u32);
            out.push_str(&format!("<{gid:04X}>"));
            if adj != 0.0 {
                out.push_str(&format!("{adj:.2}"));
            }
        }
        out.push(']');
        out
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum FontId {
    Sans,
    Mono,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Ink {
    Black,
    White,
}

impl Ink {
    fn fill(self) -> &'static str {
        match self {
            Ink::Black => "0 g",
            Ink::White => "1 g",
        }
    }
}

/// Obraz 1-bitowy (DeviceGray, 1 = biały), wiersze dopełnione do pełnych bajtów.
pub struct Bitmap1 {
    pub width: u32,
    pub height: u32,
    pub data: Vec<u8>,
}

/// Budowniczy dokumentu. W trybie `dry` metody rysujące nic nie zapisują
/// (służy do pomiaru układu), a miary tekstu działają normalnie.
pub struct Builder {
    sans: Face,
    mono: Face,
    page_w: f64,
    page_h: f64,
    pages: Vec<String>,
    cur: String,
    pub dry: bool,
    image: Option<Bitmap1>,
}

impl Builder {
    pub fn new(sans: &'static [u8], mono: &'static [u8], page_w_mm: f64, page_h_mm: f64) -> Result<Self, String> {
        Ok(Self {
            sans: Face::new(sans)?,
            mono: Face::new(mono)?,
            page_w: page_w_mm,
            page_h: page_h_mm,
            pages: Vec::new(),
            cur: String::new(),
            dry: false,
            image: None,
        })
    }

    pub fn set_image(&mut self, img: Bitmap1) {
        self.image = Some(img);
    }

    pub fn begin_page(&mut self) {
        self.cur.clear();
    }

    pub fn end_page(&mut self) {
        self.pages.push(std::mem::take(&mut self.cur));
    }

    fn face(&self, f: FontId) -> &Face {
        match f {
            FontId::Sans => &self.sans,
            FontId::Mono => &self.mono,
        }
    }

    // --- miary tekstu ----------------------------------------------------------------

    /// Szerokość tekstu w mm z odstępem `ls` po KAŻDEJ literze (także ostatniej — jak w CSS).
    pub fn text_width(&self, f: FontId, size: f64, ls: f64, text: &str) -> f64 {
        self.face(f).width_mm(text, size) + ls * text.chars().count() as f64
    }

    fn px_metrics(&self, f: FontId, size: f64) -> (f64, f64, f64) {
        let (a, d, g) = self.face(f).metrics();
        let sp = size / PX;
        let (mut asc, mut desc) = ((a * sp).round(), (d * sp).round());
        // jak w Blinku (FontMetrics): gdy descent zaokrąglił się w dół, 1 px „pożyczamy” z ascent
        if desc < d * sp && asc >= 1.0 {
            desc += 1.0;
            asc -= 1.0;
        }
        (asc, desc, (g * sp).round())
    }

    /// Wysokość wiersza przy `line-height: normal` (zaokrąglenia jak w Chromium).
    pub fn line_normal(&self, f: FontId, size: f64) -> f64 {
        let (a, d, g) = self.px_metrics(f, size);
        (a + d + g) * PX
    }

    /// Odległość linii bazowej od góry wiersza o wysokości `lh` (`None` = normal).
    pub fn baseline_off(&self, f: FontId, size: f64, lh: Option<f64>) -> f64 {
        let (a, d, g) = self.px_metrics(f, size);
        let lh_px = lh.map_or(a + d + g, |l| l / PX);
        ((lh_px - a - d) / 2.0 + a) * PX
    }

    /// Zawijanie na słowach (spacja, po myślniku), a gdy słowo jest dłuższe niż linia —
    /// po znakach (`overflow-wrap: anywhere`). Końcowe spacje nie liczą się do szerokości.
    pub fn wrap(&self, f: FontId, size: f64, ls: f64, text: &str, max_w: f64) -> Vec<String> {
        // tokeny: fragmenty kończące się spacją lub myślnikiem
        let mut tokens: Vec<String> = Vec::new();
        let mut cur = String::new();
        let chars: Vec<char> = text.chars().collect();
        for (i, c) in chars.iter().enumerate() {
            cur.push(*c);
            let next_is_letter = chars.get(i + 1).is_some_and(|n| n.is_alphanumeric());
            if *c == ' ' || (*c == '-' && next_is_letter) {
                tokens.push(std::mem::take(&mut cur));
            }
        }
        if !cur.is_empty() {
            tokens.push(cur);
        }
        let w = |s: &str| self.text_width(f, size, ls, s.trim_end_matches(' '));
        let mut lines: Vec<String> = Vec::new();
        let mut line = String::new();
        for tok in tokens {
            let cand = format!("{line}{tok}");
            if line.is_empty() || w(&cand) <= max_w + 1e-6 {
                line = cand;
                if w(&line) > max_w + 1e-6 {
                    // jedno słowo szersze niż linia — łam po znakach
                    let mut piece = String::new();
                    for c in line.chars() {
                        let t = format!("{piece}{c}");
                        if !piece.is_empty() && w(&t) > max_w + 1e-6 {
                            lines.push(std::mem::take(&mut piece));
                        }
                        piece.push(c);
                    }
                    line = piece;
                }
            } else {
                lines.push(std::mem::take(&mut line));
                line = tok;
                if w(&line) > max_w + 1e-6 {
                    let mut piece = String::new();
                    for c in line.chars() {
                        let t = format!("{piece}{c}");
                        if !piece.is_empty() && w(&t) > max_w + 1e-6 {
                            lines.push(std::mem::take(&mut piece));
                        }
                        piece.push(c);
                    }
                    line = piece;
                }
            }
        }
        if !line.is_empty() || lines.is_empty() {
            lines.push(line);
        }
        lines.into_iter().map(|l| l.trim_end_matches(' ').to_string()).collect()
    }

    // --- rysowanie ---------------------------------------------------------------------

    fn px(&self, x: f64) -> f64 {
        x * MM
    }
    fn py(&self, y: f64) -> f64 {
        (self.page_h - y) * MM
    }

    fn emit(&mut self, s: &str) {
        if !self.dry {
            self.cur.push_str(s);
        }
    }

    pub fn fill_rect(&mut self, x: f64, y: f64, w: f64, h: f64, ink: Ink) {
        if self.dry || w <= 0.0 || h <= 0.0 {
            return;
        }
        let s = format!("{} {:.3} {:.3} {:.3} {:.3} re f\n", ink.fill(), self.px(x), self.py(y + h), w * MM, h * MM);
        self.emit(&s);
    }

    /// Ścieżka prostokąta z zaokrąglonymi rogami (współrzędne mm, Y w dół).
    fn rrect_path(&self, x: f64, y: f64, w: f64, h: f64, r: f64) -> String {
        let r = r.min(w / 2.0).min(h / 2.0).max(0.0);
        let k = 0.552_284_75 * r;
        let (x0, x1, y0, y1) = (x, x + w, y, y + h);
        let p = |a: f64, b: f64| format!("{:.3} {:.3}", self.px(a), self.py(b));
        format!(
            "{} m {} l {} {} {} c {} l {} {} {} c {} l {} {} {} c {} l {} {} {} c h\n",
            p(x0 + r, y0),
            p(x1 - r, y0),
            p(x1 - r + k, y0),
            p(x1, y0 + r - k),
            p(x1, y0 + r),
            p(x1, y1 - r),
            p(x1, y1 - r + k),
            p(x1 - r + k, y1),
            p(x1 - r, y1),
            p(x0 + r, y1),
            p(x0 + r - k, y1),
            p(x0, y1 - r + k),
            p(x0, y1 - r),
            p(x0, y0 + r),
            p(x0, y0 + r - k),
            p(x0 + r - k, y0),
            p(x0 + r, y0),
        )
    }

    pub fn fill_rrect(&mut self, x: f64, y: f64, w: f64, h: f64, r: f64, ink: Ink) {
        if self.dry {
            return;
        }
        let s = format!("{}\n{}f\n", ink.fill(), self.rrect_path(x, y, w, h, r));
        self.emit(&s);
    }

    /// Czarna ramka o grubości `bw` WEWNĄTRZ prostokąta (jak `border` w CSS).
    pub fn stroke_rrect(&mut self, x: f64, y: f64, w: f64, h: f64, r: f64, bw: f64) {
        if self.dry {
            return;
        }
        let i = bw / 2.0;
        let path = self.rrect_path(x + i, y + i, w - bw, h - bw, (r - i).max(0.0));
        let s = format!("0 G {:.3} w\n{}S\n", bw * MM, path);
        self.emit(&s);
    }

    /// Tekst z linią bazową na `base_y`, lewą krawędzią na `x`.
    pub fn text(&mut self, f: FontId, size: f64, ls: f64, x: f64, base_y: f64, text: &str, ink: Ink) {
        if self.dry || text.is_empty() {
            return;
        }
        let adj = if ls == 0.0 { 0.0 } else { -ls / size * 1000.0 };
        let (name, tj) = match f {
            FontId::Sans => ("F1", self.sans.encode_tj(text, adj)),
            FontId::Mono => ("F2", self.mono.encode_tj(text, adj)),
        };
        let s = format!("{} BT /{name} {:.3} Tf {:.3} {:.3} Td {tj} TJ ET\n", ink.fill(), size * MM, self.px(x), self.py(base_y));
        self.emit(&s);
    }

    /// Obraz 1-bitowy rozciągnięty na prostokąt (bez wygładzania).
    pub fn image(&mut self, x: f64, y: f64, w: f64, h: f64) {
        if self.dry || self.image.is_none() {
            return;
        }
        let s = format!("q {:.3} 0 0 {:.3} {:.3} {:.3} cm /Im1 Do Q\n", w * MM, h * MM, self.px(x), self.py(y + h));
        self.emit(&s);
    }

    /// Ikona 8×8 (bit 0 = lewy piksel), `size` mm. Piksele 1.02 jak w SVG źródła
    /// (zakładka eliminuje szczeliny między sąsiednimi pikselami).
    pub fn pixel_icon(&mut self, x: f64, y: f64, size: f64, rows: &[u8; 8], ink: Ink) {
        if self.dry {
            return;
        }
        let u = size / 8.0;
        for (ry, row) in rows.iter().enumerate() {
            for rx in 0..8 {
                if (row >> rx) & 1 == 1 {
                    self.fill_rect(x + rx as f64 * u, y + ry as f64 * u, u * 1.02, u * 1.02, ink);
                }
            }
        }
    }

    /// Grafika wektorowa w układzie SVG (`viewBox` 0 0 vw vh) umieszczona w prostokącie
    /// `x,y,w,h` (mm). `body` to operatory PDF we współrzędnych SVG (patrz `svg_path`).
    pub fn svg(&mut self, x: f64, y: f64, w: f64, h: f64, vw: f64, vh: f64, body: &str) {
        if self.dry {
            return;
        }
        let sx = w * MM / vw;
        let sy = h * MM / vh;
        let s = format!("q {sx:.6} 0 0 {:.6} {:.3} {:.3} cm\n0 g 0 G\n{body}Q\n", -sy, self.px(x), self.py(y));
        self.emit(&s);
    }

    // --- zapis ---------------------------------------------------------------------------

    pub fn finish(self) -> Result<Vec<u8>, String> {
        let mut w = Writer::new();
        let f1 = write_font(&mut w, &self.sans, "LiberationSans-Bold")?;
        let f2 = write_font(&mut w, &self.mono, "LiberationMono-Bold")?;
        let mut xobj = String::new();
        if let Some(img) = &self.image {
            let data = zlib(&img.data)?;
            let id = w.stream(
                &format!(
                    "/Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceGray /BitsPerComponent 1 /Interpolate false /Filter /FlateDecode",
                    img.width, img.height
                ),
                &data,
            );
            xobj = format!("/XObject << /Im1 {id} 0 R >>");
        }
        // strona + treść = 2 obiekty na stronę; /Pages dostaje numer po nich
        let pages_id = w.offsets.len() + 1 + self.pages.len() * 2;
        let mut page_ids = Vec::new();
        let mb = format!("[0 0 {:.3} {:.3}]", self.page_w * MM, self.page_h * MM);
        for content in &self.pages {
            let c = zlib(content.as_bytes())?;
            let cid = w.stream("/Filter /FlateDecode", &c);
            let id = w.object(&format!(
                "<< /Type /Page /Parent {pages_id} 0 R /MediaBox {mb} /Resources << /Font << /F1 {f1} 0 R /F2 {f2} 0 R >> {xobj} >> /Contents {cid} 0 R >>"
            ));
            page_ids.push(id);
        }
        let kids: String = page_ids.iter().map(|i| format!("{i} 0 R ")).collect();
        let got = w.object(&format!("<< /Type /Pages /Kids [{kids}] /Count {} >>", page_ids.len()));
        debug_assert_eq!(got, pages_id);
        let root = w.object(&format!("<< /Type /Catalog /Pages {pages_id} 0 R >>"));
        Ok(w.finish(root))
    }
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
        Self { buf, offsets: Vec::new() }
    }

    fn object(&mut self, body: &str) -> usize {
        let id = self.offsets.len() + 1;
        self.offsets.push(self.buf.len());
        self.buf.extend_from_slice(format!("{id} 0 obj\n{body}\nendobj\n").as_bytes());
        id
    }

    fn stream(&mut self, dict_entries: &str, data: &[u8]) -> usize {
        let id = self.offsets.len() + 1;
        self.offsets.push(self.buf.len());
        self.buf.extend_from_slice(format!("{id} 0 obj\n<< {dict_entries} /Length {} >>\nstream\n", data.len()).as_bytes());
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
        t.push_str(&format!("trailer\n<< /Size {n} /Root {root} 0 R >>\nstartxref\n{xref}\n%%EOF\n"));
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
    let file_id = w.stream(&format!("/Filter /FlateDecode /Length1 {}", face.data.len()), &file);
    let desc_id = w.object(&format!(
        "<< /Type /FontDescriptor /FontName /{base_name} /Flags 32 /FontBBox [{} {} {} {}] /ItalicAngle 0 \
         /Ascent {} /Descent {} /CapHeight {} /StemV 120 /FontFile2 {file_id} 0 R >>",
        (f64::from(bbox.x_min) * s) as i32,
        (f64::from(bbox.y_min) * s) as i32,
        (f64::from(bbox.x_max) * s) as i32,
        (f64::from(bbox.y_max) * s) as i32,
        (f64::from(face.face.ascender()) * s) as i32,
        (f64::from(face.face.descender()) * s) as i32,
        (f64::from(face.face.capital_height().unwrap_or(700)) * s) as i32,
    ));
    let widths: String = face.used.iter().map(|(gid, wd)| format!("{gid} [{wd}] ")).collect();
    let cid_id = w.object(&format!(
        "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /{base_name} \
         /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> \
         /FontDescriptor {desc_id} 0 R /CIDToGIDMap /Identity /DW 500 /W [{widths}] >>"
    ));
    Ok(w.object(&format!(
        "<< /Type /Font /Subtype /Type0 /BaseFont /{base_name} /Encoding /Identity-H /DescendantFonts [{cid_id} 0 R] >>"
    )))
}

// --- ścieżki SVG (M, L, A, Z — współrzędne bezwzględne) ---------------------------------------

/// Zamienia ścieżkę SVG (tylko `M L A Z`, współrzędne bezwzględne) na operatory PDF
/// we współrzędnych SVG (łuki → krzywe Béziera). Wypełnienie: `f`.
pub fn svg_path(d: &str) -> Result<String, String> {
    let mut toks: Vec<String> = Vec::new();
    let mut cur = String::new();
    let flush = |cur: &mut String, toks: &mut Vec<String>| {
        if !cur.is_empty() {
            toks.push(std::mem::take(cur));
        }
    };
    for c in d.chars() {
        if c.is_ascii_alphabetic() {
            flush(&mut cur, &mut toks);
            toks.push(c.to_string());
        } else if c == ',' || c == ' ' {
            flush(&mut cur, &mut toks);
        } else if c == '-' {
            flush(&mut cur, &mut toks);
            cur.push(c);
        } else {
            cur.push(c);
        }
    }
    flush(&mut cur, &mut toks);

    let mut out = String::new();
    let (mut cx, mut cy) = (0.0f64, 0.0f64);
    let mut i = 0;
    let num = |toks: &[String], i: usize| -> Result<f64, String> {
        toks.get(i).ok_or("ścieżka SVG: brak liczby")?.parse::<f64>().map_err(|e| format!("ścieżka SVG: {e}"))
    };
    while i < toks.len() {
        let cmd = toks[i].as_str();
        i += 1;
        match cmd {
            "M" => {
                cx = num(&toks, i)?;
                cy = num(&toks, i + 1)?;
                i += 2;
                out.push_str(&format!("{cx:.4} {cy:.4} m\n"));
            }
            "L" => {
                cx = num(&toks, i)?;
                cy = num(&toks, i + 1)?;
                i += 2;
                out.push_str(&format!("{cx:.4} {cy:.4} l\n"));
            }
            "A" => {
                let (rx, ry, rot) = (num(&toks, i)?, num(&toks, i + 1)?, num(&toks, i + 2)?);
                let (large, sweep) = (num(&toks, i + 3)? != 0.0, num(&toks, i + 4)? != 0.0);
                let (x, y) = (num(&toks, i + 5)?, num(&toks, i + 6)?);
                i += 7;
                for c in arc_to_beziers(cx, cy, rx, ry, rot, large, sweep, x, y) {
                    out.push_str(&format!("{:.4} {:.4} {:.4} {:.4} {:.4} {:.4} c\n", c[0], c[1], c[2], c[3], c[4], c[5]));
                }
                cx = x;
                cy = y;
            }
            "Z" => out.push_str("h\n"),
            other => return Err(format!("ścieżka SVG: nieobsługiwane polecenie {other}")),
        }
    }
    Ok(out)
}

/// Łuk eliptyczny SVG (parametryzacja końcowa) → krzywe Béziera [x1 y1 x2 y2 x y].
#[allow(clippy::too_many_arguments)]
fn arc_to_beziers(x1: f64, y1: f64, rx: f64, ry: f64, rot_deg: f64, large: bool, sweep: bool, x2: f64, y2: f64) -> Vec<[f64; 6]> {
    if (x1 == x2 && y1 == y2) || rx == 0.0 || ry == 0.0 {
        return vec![[x1, y1, x2, y2, x2, y2]];
    }
    let (mut rx, mut ry) = (rx.abs(), ry.abs());
    let phi = rot_deg.to_radians();
    let (sp, cp) = phi.sin_cos();
    let (dx, dy) = ((x1 - x2) / 2.0, (y1 - y2) / 2.0);
    let x1p = cp * dx + sp * dy;
    let y1p = -sp * dx + cp * dy;
    let lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry);
    if lam > 1.0 {
        rx *= lam.sqrt();
        ry *= lam.sqrt();
    }
    let num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    let den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    let sign = if large == sweep { -1.0 } else { 1.0 };
    let coef = sign * (num / den).max(0.0).sqrt();
    let cxp = coef * rx * y1p / ry;
    let cyp = -coef * ry * x1p / rx;
    let cx = cp * cxp - sp * cyp + (x1 + x2) / 2.0;
    let cy = sp * cxp + cp * cyp + (y1 + y2) / 2.0;
    let ang = |ux: f64, uy: f64, vx: f64, vy: f64| (ux * vy - uy * vx).atan2(ux * vx + uy * vy);
    let th1 = ang(1.0, 0.0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let mut dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if !sweep && dth > 0.0 {
        dth -= std::f64::consts::TAU;
    } else if sweep && dth < 0.0 {
        dth += std::f64::consts::TAU;
    }
    let n = (dth.abs() / std::f64::consts::FRAC_PI_2).ceil().max(1.0) as usize;
    let seg = dth / n as f64;
    let t = 4.0 / 3.0 * (seg / 4.0).tan();
    let pt = |th: f64| {
        let (s, c) = th.sin_cos();
        (cx + rx * c * cp - ry * s * sp, cy + rx * c * sp + ry * s * cp)
    };
    let dpt = |th: f64| {
        let (s, c) = th.sin_cos();
        (-rx * s * cp - ry * c * sp, -rx * s * sp + ry * c * cp)
    };
    let mut out = Vec::new();
    for k in 0..n {
        let a = th1 + seg * k as f64;
        let b = a + seg;
        let (p1x, p1y) = pt(a);
        let (p2x, p2y) = pt(b);
        let (d1x, d1y) = dpt(a);
        let (d2x, d2y) = dpt(b);
        out.push([p1x + t * d1x, p1y + t * d1y, p2x - t * d2x, p2y - t * d2y, p2x, p2y]);
    }
    out
}

/// Okrąg jako 4 krzywe Béziera (współrzędne SVG).
pub fn svg_circle(cx: f64, cy: f64, r: f64) -> String {
    let k = 0.552_284_75 * r;
    format!(
        "{:.4} {:.4} m {:.4} {:.4} {:.4} {:.4} {:.4} {:.4} c {:.4} {:.4} {:.4} {:.4} {:.4} {:.4} c \
         {:.4} {:.4} {:.4} {:.4} {:.4} {:.4} c {:.4} {:.4} {:.4} {:.4} {:.4} {:.4} c h\n",
        cx + r, cy,
        cx + r, cy + k, cx + k, cy + r, cx, cy + r,
        cx - k, cy + r, cx - r, cy + k, cx - r, cy,
        cx - r, cy - k, cx - k, cy - r, cx, cy - r,
        cx + k, cy - r, cx + r, cy - k, cx + r, cy,
    )
}
