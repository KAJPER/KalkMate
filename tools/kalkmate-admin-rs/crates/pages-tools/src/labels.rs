//! Krajalnica etykiet — tnie arkusz A4 InPost (siatka 2×2) na osobne strony 100×150 mm.
//! Odpowiednik `website/src/lib/labelSheet.ts` (pdf-lib) zrobiony na `lopdf`:
//! każda strona źródłowa staje się jednym obiektem Form XObject, a każda z czterech
//! ćwiartek to nowa strona, która rysuje ten obiekt z przycięciem i skalą „fit”.

use std::path::PathBuf;

use kalkmate_core::egui::{self, Sense};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, fmt, icons, ui, Action, ApiError, Ctx, Page, Tone};
use lopdf::{Dictionary, Document, Object, ObjectId, Stream};

const LABEL_MAX_W_MM: f32 = 100.0;
const LABEL_MAX_H_MM: f32 = 150.0;
const MM: f32 = 72.0 / 25.4;

/// Wynik cięcia: gotowy PDF + liczniki + (opcjonalnie) ścieżka zapisu.
#[derive(Clone)]
struct Processed {
    name: String,
    bytes: std::sync::Arc<Vec<u8>>,
    source_pages: usize,
    output_pages: usize,
    saved: Option<PathBuf>,
}

struct Picked {
    name: String,
    bytes: std::sync::Arc<Vec<u8>>,
}

#[derive(Default)]
pub struct LabelsPage {
    file: Option<Picked>,
    error: Option<String>,
    result: Option<Processed>,
    pick: Action<Option<(String, Vec<u8>)>>,
    process: Action<Processed>,
    save: Action<Option<PathBuf>>,
    print: Action<()>,
}

impl Page for LabelsPage {
    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // Wyniki akcji
        if let Some(res) = self.pick.poll() {
            match res {
                Ok(Some((name, bytes))) => self.set_file(name, bytes),
                Ok(None) => {}
                Err(e) => self.error = Some(e.to_string()),
            }
        }
        if let Some(res) = self.process.poll() {
            match res {
                Ok(done) => {
                    match &done.saved {
                        Some(path) => cx.toasts.success(format!("Zapisano {}", path.display())),
                        None => cx.toasts.info("Pocięto — nie zapisano pliku (anulowano okno zapisu)"),
                    }
                    self.result = Some(done);
                }
                Err(e) => {
                    self.error = Some(e.to_string());
                }
            }
        }
        if let Some(res) = self.save.poll() {
            match res {
                Ok(Some(path)) => {
                    cx.toasts.success(format!("Zapisano {}", path.display()));
                    if let Some(r) = &mut self.result {
                        r.saved = Some(path);
                    }
                }
                Ok(None) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.print.poll() {
            match res {
                Ok(()) => cx.toasts.success("Wysłano do drukarki"),
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }

        // Upuszczone pliki (przeciągnij i upuść)
        let dropped = ui.ctx().input(|i| i.raw.dropped_files.clone());
        if let Some(f) = dropped.into_iter().next()
            && !self.pick.is_running() {
                self.pick.start(ui.ctx(), move || {
                    let name = f.path().file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                    f.bytes().map(|b| Some((name, b))).map_err(|e| ApiError::Decode(format!("Nie udało się odczytać pliku: {e}")))
                });
            }
        let hovering_file = ui.ctx().input(|i| !i.raw.hovered_files.is_empty());

        let p = pal(ui);
        let busy = self.process.is_running();
        let picking = self.pick.is_running();

        ui::page(ui, |ui| {
            ui::page_header(
                ui,
                "Krajalnica etykiet",
                "Arkusz A4 z etykietami InPost → PDF, jedna etykieta na stronę",
                |ui| {
                    ui::icon_button(ui, icons::INFO, &format!("Wejście: arkusz A4 z etykietami InPost (siatka 2×2).\nWyjście: PDF z każdą etykietą na osobnej stronie, max {LABEL_MAX_W_MM:.0}×{LABEL_MAX_H_MM:.0} mm, gotowy do drukarki etykiet."));
                },
            );

            ui::section(ui, "Arkusz etykiet", |_| {}, |ui| {
                // Strefa wyboru pliku
                let (rect, resp) = ui.allocate_exact_size(egui::vec2(ui.available_width(), 96.0), Sense::click());
                let hot = hovering_file || resp.hovered();
                ui.painter().rect_filled(rect, 10, if hovering_file { p.accent_soft } else { p.surface_alt });
                ui.painter().rect_stroke(rect, 10, egui::Stroke::new(1.0, if hot { p.accent } else { p.border_strong }), egui::StrokeKind::Inside);
                let mut inner = ui.new_child(egui::UiBuilder::new().max_rect(rect).layout(egui::Layout::centered_and_justified(egui::Direction::TopDown)));
                inner.vertical_centered(|ui| {
                    ui.add_space(18.0);
                    match &self.file {
                        Some(f) => {
                            ui.label(theme::strong(&f.name).color(p.text));
                            ui.label(theme::small(format!("{} — kliknij, żeby zmienić", fmt::bytes(f.bytes.len() as u64))).color(p.text_muted));
                        }
                        None => {
                            ui.label(egui::RichText::new(icons::FILE_PDF).size(26.0).color(p.text_faint));
                            ui.label(egui::RichText::new("Przeciągnij PDF tutaj albo kliknij, żeby wybrać plik").color(p.text_muted));
                        }
                    }
                });
                if resp.on_hover_cursor(egui::CursorIcon::PointingHand).clicked() && !picking {
                    self.pick.start(ui.ctx(), || Ok(desktop::open_dialog("PDF", &["pdf"])));
                }

                if let Some(err) = &self.error {
                    ui.add_space(8.0);
                    ui::callout(ui, Tone::Danger, err);
                }

                ui.add_space(12.0);
                let can_run = self.file.is_some() && !busy;
                let label = if busy { "Tnę…" } else { "Potnij i zapisz PDF" };
                if ui.add_enabled_ui(can_run, |ui| ui::button_primary(ui, icons::SCISSORS, label)).inner.clicked()
                    && let Some(f) = &self.file {
                        self.error = None;
                        self.result = None;
                        let (name, bytes) = (f.name.clone(), f.bytes.clone());
                        self.process.start(ui.ctx(), move || {
                            let (out, src, outp) = split_label_sheet(&bytes).map_err(|e| {
                                ApiError::Decode(format!("Nie udało się przetworzyć PDF-a. Sprawdź czy to poprawny plik. ({e})"))
                            })?;
                            let base = name.trim_end_matches(".pdf").trim_end_matches(".PDF").to_string();
                            let saved = desktop::save_dialog(&format!("{base}-etykiety-pociete.pdf"), "PDF", &["pdf"], &out).map_err(ApiError::Decode)?;
                            Ok(Processed { name: base, bytes: std::sync::Arc::new(out), source_pages: src, output_pages: outp, saved })
                        });
                    }
            });

            if let Some(r) = self.result.clone() {
                ui::section(ui, "Gotowe", |_| {}, |ui| {
                    let plural = if r.source_pages == 1 { "strona" } else { "stron" };
                    ui::callout(
                        ui,
                        Tone::Success,
                        &format!("{} {} źródłowych → {} stron wynikowych. Na końcu mogą być 1–3 puste strony — pomiń je przy drukowaniu.", r.source_pages, plural, r.output_pages),
                    );
                    if let Some(path) = &r.saved {
                        ui::faint(ui, format!("Zapisano: {}", path.display()));
                    }
                    ui.add_space(8.0);
                    let printer = cx.settings.label_printer.clone();
                    ui.horizontal(|ui| {
                        let can_print = !self.print.is_running() && !printer.trim().is_empty();
                        if ui.add_enabled_ui(can_print, |ui| ui::button_primary(ui, icons::PRINTER, if self.print.is_running() { "Drukuję…" } else { "Drukuj" })).inner.clicked() {
                            let bytes = r.bytes.clone();
                            let printer = printer.clone();
                            self.print.start(ui.ctx(), move || desktop::print_pdf(&bytes, &printer).map_err(ApiError::Decode));
                        }
                        if ui.add_enabled_ui(!self.save.is_running(), |ui| ui::button(ui, icons::DOWNLOAD_SIMPLE, "Zapisz ponownie")).inner.clicked() {
                            let bytes = r.bytes.clone();
                            let name = format!("{}-etykiety-pociete.pdf", r.name);
                            self.save.start(ui.ctx(), move || desktop::save_dialog(&name, "PDF", &["pdf"], &bytes).map_err(ApiError::Decode));
                        }
                        if ui::button_ghost(ui, icons::EYE, "Podgląd").clicked()
                            && let Err(e) = desktop::open_bytes("kalkmate-etykiety", "pdf", &r.bytes) {
                                cx.toasts.error(e);
                            }
                    });
                    if printer.trim().is_empty() {
                        ui.add_space(4.0);
                        ui::faint(ui, "Drukarka etykiet nie jest ustawiona — wybierz ją w Ustawieniach, żeby drukować jednym kliknięciem.");
                    } else {
                        ui.add_space(4.0);
                        ui::faint(ui, format!("Drukarka: {printer}"));
                    }
                });
            }
        });
    }
}

impl LabelsPage {
    fn set_file(&mut self, name: String, bytes: Vec<u8>) {
        self.error = None;
        self.result = None;
        let is_pdf = name.to_lowercase().ends_with(".pdf") || bytes.starts_with(b"%PDF");
        if !is_pdf {
            self.error = Some("To nie jest plik PDF.".into());
            self.file = None;
            return;
        }
        self.file = Some(Picked { name, bytes: std::sync::Arc::new(bytes) });
    }
}

// --- cięcie PDF -----------------------------------------------------------------------------------

/// MediaBox strony (z dziedziczeniem po węzłach nadrzędnych); domyślnie A4.
fn media_box(doc: &Document, page: ObjectId) -> [f32; 4] {
    let mut id = page;
    for _ in 0..32 {
        let Ok(dict) = doc.get_dictionary(id) else { break };
        if let Ok(obj) = dict.get(b"MediaBox")
            && let Ok((_, Object::Array(arr))) = doc.dereference(obj) {
                let nums: Vec<f32> = arr.iter().filter_map(|o| doc.dereference(o).ok().and_then(|(_, o)| o.as_float().ok())).collect();
                if nums.len() == 4 {
                    return [nums[0].min(nums[2]), nums[1].min(nums[3]), nums[0].max(nums[2]), nums[1].max(nums[3])];
                }
            }
        match dict.get(b"Parent").and_then(Object::as_reference) {
            Ok(parent) => id = parent,
            Err(_) => break,
        }
    }
    [0.0, 0.0, 595.276, 841.89]
}

fn real_array(v: [f32; 4]) -> Object {
    Object::Array(v.iter().map(|n| Object::Real(f64::from(*n))).collect())
}

/// Zwraca (PDF, liczba stron źródłowych, liczba stron wynikowych).
fn split_label_sheet(input: &[u8]) -> Result<(Vec<u8>, usize, usize), String> {
    let mut doc = Document::load_mem(input).map_err(|e| e.to_string())?;
    if doc.is_encrypted() {
        doc.decrypt("").map_err(|_| "plik jest zaszyfrowany".to_string())?;
    }
    let pages_root = doc
        .catalog()
        .and_then(|c| c.get(b"Pages"))
        .and_then(Object::as_reference)
        .map_err(|e| e.to_string())?;
    let src_pages: Vec<ObjectId> = doc.page_iter().collect();
    if src_pages.is_empty() {
        return Err("PDF nie ma stron".into());
    }

    let out_w = LABEL_MAX_W_MM * MM;
    let out_h = LABEL_MAX_H_MM * MM;
    let mut kids: Vec<Object> = Vec::with_capacity(src_pages.len() * 4);

    for pid in &src_pages {
        let mb = media_box(&doc, *pid);
        let content = doc.get_page_content(*pid);
        let resources = match doc.get_page_resources(*pid) {
            Ok((Some(d), _)) => Object::Dictionary(d.clone()),
            Ok((None, ids)) if !ids.is_empty() => Object::Reference(ids[0]),
            _ => Object::Dictionary(Dictionary::new()),
        };
        let mut form_dict = Dictionary::new();
        form_dict.set("Type", "XObject");
        form_dict.set("Subtype", "Form");
        form_dict.set("BBox", real_array(mb));
        form_dict.set("Resources", resources);
        let form_id = doc.add_object(Stream::new(form_dict, content));

        let (pw, ph) = (mb[2] - mb[0], mb[3] - mb[1]);
        let (hw, hh) = (pw / 2.0, ph / 2.0);
        // Kolejność jak w arkuszu InPost: góra-lewo, góra-prawo, dół-lewo, dół-prawo.
        let quadrants = [
            (mb[0], mb[1] + hh, mb[0] + hw, mb[3]),
            (mb[0] + hw, mb[1] + hh, mb[2], mb[3]),
            (mb[0], mb[1], mb[0] + hw, mb[1] + hh),
            (mb[0] + hw, mb[1], mb[2], mb[1] + hh),
        ];
        for (l, b, r, t) in quadrants {
            let (cw, ch) = (r - l, t - b);
            let scale = (out_w / cw).min(out_h / ch);
            let (dw, dh) = (cw * scale, ch * scale);
            let (ox, oy) = ((out_w - dw) / 2.0, (out_h - dh) / 2.0);
            let (tx, ty) = (ox - l * scale, oy - b * scale);
            let ops = format!("q {ox:.4} {oy:.4} {dw:.4} {dh:.4} re W n {scale:.6} 0 0 {scale:.6} {tx:.4} {ty:.4} cm /Fm0 Do Q");
            let content_id = doc.add_object(Stream::new(Dictionary::new(), ops.into_bytes()));

            let mut xobjects = Dictionary::new();
            xobjects.set("Fm0", Object::Reference(form_id));
            let mut res = Dictionary::new();
            res.set("XObject", Object::Dictionary(xobjects));
            let mut page = Dictionary::new();
            page.set("Type", "Page");
            page.set("Parent", Object::Reference(pages_root));
            page.set("MediaBox", real_array([0.0, 0.0, out_w, out_h]));
            page.set("Resources", Object::Dictionary(res));
            page.set("Contents", Object::Reference(content_id));
            kids.push(Object::Reference(doc.add_object(page)));
        }
    }

    let total = kids.len();
    {
        let root = doc.get_dictionary_mut(pages_root).map_err(|e| e.to_string())?;
        root.set("Kids", Object::Array(kids));
        root.set("Count", total as i64);
        root.remove(b"Rotate");
    }
    doc.prune_objects();
    doc.compress();
    let mut out = Vec::new();
    doc.save_to(&mut out).map_err(|e| e.to_string())?;
    Ok((out, src_pages.len(), total))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_a4_into_four_pages() {
        let mut doc = Document::with_version("1.5");
        let pages = doc.new_object_id();
        let content = doc.add_object(Stream::new(Dictionary::new(), b"0 0 300 400 re f".to_vec()));
        let mut page = Dictionary::new();
        page.set("Type", "Page");
        page.set("Parent", Object::Reference(pages));
        page.set("MediaBox", real_array([0.0, 0.0, 595.0, 842.0]));
        page.set("Contents", Object::Reference(content));
        let page_id = doc.add_object(page);
        let mut root = Dictionary::new();
        root.set("Type", "Pages");
        root.set("Kids", vec![Object::Reference(page_id)]);
        root.set("Count", 1_i64);
        doc.objects.insert(pages, Object::Dictionary(root));
        let mut cat = Dictionary::new();
        cat.set("Type", "Catalog");
        cat.set("Pages", Object::Reference(pages));
        let cat_id = doc.add_object(cat);
        doc.trailer.set("Root", Object::Reference(cat_id));
        let mut bytes = Vec::new();
        doc.save_to(&mut bytes).unwrap();

        let (out, src, outp) = split_label_sheet(&bytes).unwrap();
        assert_eq!((src, outp), (1, 4));
        let reloaded = Document::load_mem(&out).unwrap();
        assert_eq!(reloaded.get_pages().len(), 4);
    }
}
