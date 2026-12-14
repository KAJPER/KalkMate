//! Sekcja „Banery” — paski promocyjne na górze strony WWW
//! („Święta −10%”, „Wysyłka gratis do 20.12”).
//!
//! Lista ze statusem (aktywny teraz / zaplanowany / wygasły / wyłączony),
//! edytor (tekst PL/EN/DE, link, ton/kolory z palety serwera z podglądem paska,
//! daty w czasie polskim, kupon, strony), włącz/wyłącz, usuwanie z potwierdzeniem
//! i „Podgląd na stronie”. Kolory podglądu pochodzą z API (te same co na stronie).

use std::collections::BTreeMap;

use kalkmate_core::egui::{self, Color32, CornerRadius, Margin, RichText};
use kalkmate_core::serde::{Deserialize, Serialize};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, icons, ui, Action, Ctx, Remote, Tone};

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(crate = "kalkmate_core::serde")]
pub struct Texts {
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub pl: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub en: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub de: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase")]
struct Banner {
    id: String,
    #[serde(default)]
    text: Texts,
    #[serde(default)]
    link_url: String,
    #[serde(default)]
    link_label: Texts,
    #[serde(default)]
    tone: String,
    #[serde(default)]
    bg: String,
    #[serde(default)]
    fg: String,
    #[serde(default)]
    starts_at_local: String,
    #[serde(default)]
    ends_at_local: String,
    #[serde(default)]
    active: bool,
    #[serde(default)]
    priority: i64,
    #[serde(default)]
    dismissible: bool,
    #[serde(default)]
    coupon_code: String,
    #[serde(default)]
    pages: String,
    #[serde(default)]
    status: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct ToneColor {
    #[serde(default)]
    bg: String,
    #[serde(default)]
    fg: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase")]
struct BannersData {
    #[serde(default)]
    banners: Vec<Banner>,
    #[serde(default)]
    palette: BTreeMap<String, String>,
    #[serde(default)]
    tone_colors: BTreeMap<String, ToneColor>,
}

/// Formularz edycji (nowy baner: `id` puste).
#[derive(Debug, Clone, PartialEq)]
pub struct Editor {
    pub id: String,
    pub text: Texts,
    pub link_url: String,
    pub link_label: Texts,
    pub tone: &'static str,
    pub custom_colors: bool,
    pub bg: String,
    pub fg: String,
    pub starts: String,
    pub ends: String,
    pub active: bool,
    pub priority: String,
    pub dismissible: bool,
    pub coupon: String,
    pub home_only: bool,
}

impl Default for Editor {
    fn default() -> Self {
        Self {
            id: String::new(),
            text: Texts::default(),
            link_url: String::new(),
            link_label: Texts::default(),
            tone: "brand",
            custom_colors: false,
            bg: "lime".into(),
            fg: "ink".into(),
            starts: String::new(),
            ends: String::new(),
            active: true,
            priority: "0".into(),
            dismissible: true,
            coupon: String::new(),
            home_only: false,
        }
    }
}

const TONES: [(&str, &str); 5] = [("brand", "Marka"), ("info", "Info"), ("success", "Sukces"), ("warning", "Uwaga"), ("danger", "Pilne")];

fn tone_key(s: &str) -> &'static str {
    TONES.iter().find(|(k, _)| *k == s).map_or("brand", |(k, _)| k)
}

fn palette_label(key: &str) -> &str {
    match key {
        "lime" => "Limonka",
        "ink" => "Czerń",
        "cream" => "Krem",
        "white" => "Biel",
        "blue" => "Niebieski",
        "green" => "Zielony",
        "amber" => "Bursztyn",
        "red" => "Czerwony",
        "purple" => "Fiolet",
        "pink" => "Róż",
        other => other,
    }
}

/// „#D8FF3D” → kolor (z palety serwera).
pub fn hex_color(s: &str) -> Option<Color32> {
    let h = s.trim().strip_prefix('#')?;
    if h.len() != 6 {
        return None;
    }
    let v = u32::from_str_radix(h, 16).ok()?;
    Some(Color32::from_rgb((v >> 16) as u8, (v >> 8) as u8, v as u8))
}

/// Daty „RRRR-MM-DD GG:MM” (puste = bez ograniczenia). Pełna walidacja na serwerze.
pub fn valid_local_dt(s: &str) -> bool {
    let s = s.trim();
    if s.is_empty() {
        return true;
    }
    let b = s.as_bytes();
    b.len() == 16
        && b.iter().enumerate().all(|(i, c)| match i {
            4 | 7 => *c == b'-',
            10 => *c == b' ' || *c == b'T',
            13 => *c == b':',
            _ => c.is_ascii_digit(),
        })
}

/// Link: https://… albo /ścieżka (jak na serwerze — lib/siteBanners.ts).
pub fn valid_link(s: &str) -> bool {
    let s = s.trim();
    if s.is_empty() {
        return true;
    }
    if s.chars().any(|c| c.is_whitespace() || c == '\\' || c == '<' || c == '>' || c == '"' || c == '\'') {
        return false;
    }
    (s.starts_with('/') && !s.starts_with("//")) || (s.len() > 8 && s[..8].eq_ignore_ascii_case("https://"))
}

impl Editor {
    fn from_banner(b: &Banner) -> Self {
        Self {
            id: b.id.clone(),
            text: b.text.clone(),
            link_url: b.link_url.clone(),
            link_label: b.link_label.clone(),
            tone: tone_key(&b.tone),
            custom_colors: !b.bg.is_empty() && !b.fg.is_empty(),
            bg: if b.bg.is_empty() { "lime".into() } else { b.bg.clone() },
            fg: if b.fg.is_empty() { "ink".into() } else { b.fg.clone() },
            starts: b.starts_at_local.clone(),
            ends: b.ends_at_local.clone(),
            active: b.active,
            priority: b.priority.to_string(),
            dismissible: b.dismissible,
            coupon: b.coupon_code.clone(),
            home_only: b.pages == "home",
        }
    }

    /// Body dla POST/PATCH albo komunikat błędu (po polsku).
    pub fn body(&self) -> Result<Value, String> {
        let pl = self.text.pl.trim();
        if pl.is_empty() {
            return Err("Wpisz tekst banera po polsku.".into());
        }
        for (l, t) in [("PL", &self.text.pl), ("EN", &self.text.en), ("DE", &self.text.de)] {
            if t.chars().count() > 200 {
                return Err(format!("Tekst {l}: najwyżej 200 znaków."));
            }
        }
        if !valid_link(&self.link_url) {
            return Err("Link musi zaczynać się od https:// albo / (ścieżka na stronie, np. /#kup-teraz).".into());
        }
        if !valid_local_dt(&self.starts) || !valid_local_dt(&self.ends) {
            return Err("Daty w formacie RRRR-MM-DD GG:MM (czas polski), np. 2026-12-20 23:59 — albo puste.".into());
        }
        let priority: i64 = self.priority.trim().parse().map_err(|_| "Priorytet: liczba całkowita (wyższy = wyżej).".to_string())?;
        if !(-1000..=1000).contains(&priority) {
            return Err("Priorytet: od -1000 do 1000.".into());
        }
        let coupon = self.coupon.trim().to_uppercase();
        if !coupon.is_empty() && (coupon.len() < 2 || coupon.len() > 40 || !coupon.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')) {
            return Err("Kod kuponu: 2–40 znaków A–Z, 0–9, - i _.".into());
        }
        if self.custom_colors && self.bg == self.fg {
            return Err("Tło i tekst nie mogą mieć tego samego koloru.".into());
        }
        let trim = |t: &Texts| Texts { pl: t.pl.trim().into(), en: t.en.trim().into(), de: t.de.trim().into() };
        Ok(json!({
            "text": trim(&self.text),
            "linkUrl": self.link_url.trim(),
            "linkLabel": trim(&self.link_label),
            "tone": self.tone,
            "bg": if self.custom_colors { self.bg.as_str() } else { "" },
            "fg": if self.custom_colors { self.fg.as_str() } else { "" },
            "startsAtLocal": self.starts.trim(),
            "endsAtLocal": self.ends.trim(),
            "active": self.active,
            "priority": priority,
            "dismissible": self.dismissible,
            "couponCode": coupon,
            "pages": if self.home_only { "home" } else { "all" },
        }))
    }
}

#[derive(Default)]
pub struct BannersSection {
    data: Remote<BannersData>,
    action: Action<Value>,
    action_label: &'static str,
    editor: Option<Editor>,
    preview_lang: &'static str,
    err: String,
    confirm: ui::Confirm,
}

fn status_badge(ui: &mut egui::Ui, status: &str) {
    let (label, tone) = match status {
        "live" => ("aktywny teraz", Tone::Success),
        "scheduled" => ("zaplanowany", Tone::Info),
        "expired" => ("wygasły", Tone::Neutral),
        _ => ("wyłączony", Tone::Warning),
    };
    ui::badge(ui, label, tone);
}

impl BannersSection {
    pub fn invalidate(&mut self) {
        self.data.invalidate();
    }

    pub fn poll(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // Status (aktywny/wygasły) zależy od zegara — odśwież co minutę, gdy strona widoczna.
        if self.data.needs_load() || (self.data.older_than(60.0) && !self.data.is_loading() && self.editor.is_none()) {
            let api = cx.api.clone();
            self.data.request(ui.ctx(), move || api.get("/api/admin/banners"));
        }
        if let Some(res) = self.action.poll() {
            match res {
                Ok(_) => {
                    cx.toasts.success(self.action_label);
                    if self.action_label == "Baner zapisany" {
                        self.editor = None;
                    }
                    self.data.invalidate();
                }
                Err(e) => {
                    self.err = e.to_string();
                    cx.toasts.error(e.to_string());
                }
            }
        }
        if self.confirm.show(ui.ctx()) == Some(true) && !self.confirm.tag.is_empty() {
            let api = cx.api.clone();
            let id = self.confirm.tag.clone();
            self.action_label = "Baner usunięty";
            if self.editor.as_ref().is_some_and(|e| e.id == id) {
                self.editor = None;
            }
            self.action.start(ui.ctx(), move || api.delete(&format!("/api/admin/banners/{}", enc(&id))));
        }
    }

    /// Strona główna w danym języku (baner „tylko strona główna” też tam widać).
    fn open_site(cx: &Ctx, lang: &str) {
        let base = cx.api.base_url().trim_end_matches('/');
        let path = match lang {
            "en" => "/en",
            "de" => "/de",
            "fr" => "/fr",
            _ => "/",
        };
        desktop::open_url(&format!("{base}{path}"));
    }

    pub fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let loading = self.data.is_loading();
        let busy = self.action.is_running();
        let error = self.data.error().map(str::to_string);
        let data = self.data.data().cloned();
        let p = pal(ui);
        if self.preview_lang.is_empty() {
            self.preview_lang = "pl";
        }

        let count = data.as_ref().map_or(0, |d| d.banners.len());
        let (mut refresh, mut open_home, mut new_banner) = (false, false, false);
        let editing = self.editor.is_some();
        ui::section(ui, &format!("Banery ({count})"), |ui| {
            ui::icon_button(
                ui,
                icons::INFO,
                "Pasek na samej górze strony (wszystkie strony publiczne albo tylko strona główna). \
                 Kilka aktywnych naraz = jeden pod drugim wg priorytetu (najwyżej 3). Tekst to zwykły tekst; \
                 języki bez własnego tekstu dostają angielski, a gdy go brak — polski. Daty w czasie polskim. \
                 Zmiany widać na stronie od razu po zapisie.",
            );
            if loading {
                ui.add(egui::Spinner::new().size(14.0));
            }
            if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                refresh = true;
            }
            if ui::button_ghost(ui, icons::ARROW_SQUARE_OUT, "Podgląd na stronie").on_hover_text("Otwiera stronę główną w przeglądarce").clicked() {
                open_home = true;
            }
            if !editing && ui::button_primary(ui, icons::PLUS, "Nowy baner").clicked() {
                new_banner = true;
            }
        }, |ui| {
            if let Some(err) = &error
                && ui::error_retry(ui, err)
            {
                self.data.invalidate();
            }
            let Some(d) = data else {
                if loading {
                    ui::spinner_row(ui, "Ładowanie banerów…");
                }
                return;
            };

            if self.editor.is_some() {
                self.editor_ui(ui, cx, &d, busy);
                ui.add_space(6.0);
            }

            if d.banners.is_empty() {
                if self.editor.is_none() {
                    ui::empty(ui, icons::FLAG_BANNER, "Brak banerów", "Kliknij „Nowy baner”, żeby dodać pasek promocyjny na stronie.");
                }
                return;
            }

            ui::table(ui, "banners")
                .column(egui_extras::Column::exact(120.0))
                .column(egui_extras::Column::remainder().at_least(240.0).clip(true))
                .column(egui_extras::Column::exact(250.0))
                .column(egui_extras::Column::exact(70.0))
                .column(egui_extras::Column::exact(110.0))
                .column(egui_extras::Column::exact(150.0))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "Status"));
                    h.col(|ui| ui::th(ui, "Tekst (PL)"));
                    h.col(|ui| ui::th(ui, "Okres (czas polski)"));
                    h.col(|ui| ui::th(ui, "Prior."));
                    h.col(|ui| ui::th(ui, "Strony"));
                    h.col(|_| {});
                })
                .body(|body| {
                    body.rows(ui::ROW_HEIGHT, d.banners.len(), |mut row| {
                        let b = &d.banners[row.index()];
                        row.col(|ui| status_badge(ui, &b.status));
                        row.col(|ui| {
                            ui.horizontal(|ui| {
                                let (bg, fg) = colors_for(&d, &b.tone, &b.bg, &b.fg, (p.surface_alt, p.text));
                                swatch(ui, bg, fg);
                                ui.label(RichText::new(&b.text.pl).color(p.text)).on_hover_text(format!(
                                    "PL: {}\nEN: {}\nDE: {}{}{}",
                                    b.text.pl,
                                    if b.text.en.is_empty() { "—" } else { &b.text.en },
                                    if b.text.de.is_empty() { "—" } else { &b.text.de },
                                    if b.link_url.is_empty() { String::new() } else { format!("\nLink: {}", b.link_url) },
                                    if b.coupon_code.is_empty() { String::new() } else { format!("\nKupon: {}", b.coupon_code) },
                                ));
                            });
                        });
                        row.col(|ui| {
                            let from = if b.starts_at_local.is_empty() { "od zaraz".to_string() } else { b.starts_at_local.clone() };
                            let to = if b.ends_at_local.is_empty() { "bez końca".to_string() } else { b.ends_at_local.clone() };
                            ui.label(theme::mono(format!("{from} → {to}")).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(theme::mono(b.priority.to_string()).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(if b.pages == "home" { "strona główna" } else { "wszystkie" }).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.add_enabled_ui(!busy, |ui| {
                                let (icon, tip) = if b.active { (icons::TOGGLE_RIGHT, "Wyłącz baner") } else { (icons::TOGGLE_LEFT, "Włącz baner") };
                                if ui::icon_button(ui, icon, tip).clicked() {
                                    let api = cx.api.clone();
                                    let id = b.id.clone();
                                    let active = !b.active;
                                    self.action_label = if active { "Baner włączony" } else { "Baner wyłączony" };
                                    self.action.start(ui.ctx(), move || api.patch(&format!("/api/admin/banners/{}", enc(&id)), &json!({ "active": active })));
                                }
                                if ui::icon_button(ui, icons::PENCIL_SIMPLE, "Edytuj").clicked() {
                                    self.err.clear();
                                    self.editor = Some(Editor::from_banner(b));
                                }
                                if ui::icon_button(ui, icons::EYE, "Podgląd na stronie").clicked() {
                                    Self::open_site(cx, "pl");
                                }
                                if ui::icon_button(ui, icons::TRASH, "Usuń").clicked() {
                                    self.confirm.open(
                                        "Usunąć baner?",
                                        &format!("„{}” zniknie ze strony i z listy. Tego nie da się cofnąć (możesz go zamiast tego wyłączyć).", b.text.pl),
                                        "Usuń",
                                        true,
                                        b.id.clone(),
                                    );
                                }
                            });
                        });
                    });
                });
        });
        if refresh {
            self.data.invalidate();
        }
        if open_home {
            Self::open_site(cx, "pl");
        }
        if new_banner {
            self.err.clear();
            self.editor = Some(Editor::default());
        }
    }

    fn editor_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, d: &BannersData, busy: bool) {
        let p = pal(ui);
        let Some(ed) = self.editor.as_mut() else { return };
        let title = if ed.id.is_empty() { "Nowy baner".to_string() } else { "Edycja banera".to_string() };
        let mut close = false;
        let mut save: Option<(String, Value)> = None;

        // Szerokość liczona przed ramką (z marginesami), żeby edytor nie wychodził poza kartę.
        let outer_w = ui.available_width() - 28.0;
        egui::Frame::new()
            .fill(p.surface_alt)
            .corner_radius(CornerRadius::same(10))
            .inner_margin(Margin::same(14))
            .show(ui, |ui| {
                ui.set_width(outer_w);
                ui.spacing_mut().item_spacing.y = 10.0;
                ui.label(theme::h2(&title).color(p.text));

                // Podgląd paska (kolory z palety serwera = jak na stronie).
                ui.horizontal(|ui| {
                    ui.label(theme::label("PODGLĄD").color(p.text_faint));
                    ui::tabs(ui, &mut self.preview_lang, &[("pl", "PL"), ("en", "EN"), ("de", "DE"), ("fr", "inne (FR)")]);
                });
                let (bg, fg) = colors_for(d, ed.tone, if ed.custom_colors { &ed.bg } else { "" }, if ed.custom_colors { &ed.fg } else { "" }, (p.surface, p.text));
                preview_bar(ui, ed, self.preview_lang, bg, fg);

                ui.columns(3, |cols| {
                    for (i, (code, name)) in [("pl", "Tekst PL (wymagany)"), ("en", "Tekst EN"), ("de", "Tekst DE")].into_iter().enumerate() {
                        let t = match code { "pl" => &mut ed.text.pl, "en" => &mut ed.text.en, _ => &mut ed.text.de };
                        ui::field(&mut cols[i], name, |ui| {
                            let w = ui.available_width() - 8.0;
                            ui.add(egui::TextEdit::singleline(t).char_limit(200).desired_width(w).hint_text(match code {
                                "pl" => "Święta −10% na KalkMate",
                                "en" => "Christmas −10% on KalkMate",
                                _ => "Weihnachten −10% auf KalkMate",
                            }));
                        });
                    }
                });

                ui.horizontal_wrapped(|ui| {
                    ui.spacing_mut().item_spacing.x = 16.0;
                    ui::field(ui, "Link (https://… albo /ścieżka)", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut ed.link_url).hint_text("/#kup-teraz").desired_width(260.0).font(egui::TextStyle::Monospace));
                    });
                    ui::field(ui, "Etykieta linku PL", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut ed.link_label.pl).char_limit(60).hint_text("Kup teraz").desired_width(140.0));
                    });
                    ui::field(ui, "EN", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut ed.link_label.en).char_limit(60).hint_text("Buy now").desired_width(120.0));
                    });
                    ui::field(ui, "DE", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut ed.link_label.de).char_limit(60).hint_text("Jetzt kaufen").desired_width(120.0));
                    });
                    ui::field(ui, "Kod kuponu (opcj.)", |ui| {
                        let r = ui.add(egui::TextEdit::singleline(&mut ed.coupon).char_limit(40).hint_text("SWIETA10").desired_width(130.0).font(egui::TextStyle::Monospace));
                        if r.changed() {
                            ed.coupon = ed.coupon.to_uppercase();
                        }
                    });
                });

                ui.horizontal_wrapped(|ui| {
                    ui.spacing_mut().item_spacing.x = 16.0;
                    ui::field(ui, "Ton", |ui| {
                        ui.add_enabled_ui(!ed.custom_colors, |ui| {
                            ui::tabs(ui, &mut ed.tone, &TONES);
                        });
                    });
                    ui::field(ui, "Kolory własne", |ui| {
                        ui.horizontal(|ui| {
                            ui.checkbox(&mut ed.custom_colors, "");
                            ui.add_enabled_ui(ed.custom_colors, |ui| {
                                palette_combo(ui, "banner_bg", "Tło", &mut ed.bg, &d.palette);
                                palette_combo(ui, "banner_fg", "Tekst", &mut ed.fg, &d.palette);
                            });
                        });
                    });
                });

                ui.horizontal_wrapped(|ui| {
                    ui.spacing_mut().item_spacing.x = 16.0;
                    ui::field(ui, "Początek (czas polski, puste = od zaraz)", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut ed.starts).hint_text("2026-12-15 00:00").desired_width(170.0).font(egui::TextStyle::Monospace));
                    });
                    ui::field(ui, "Koniec (puste = bez końca)", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut ed.ends).hint_text("2026-12-20 23:59").desired_width(170.0).font(egui::TextStyle::Monospace));
                    });
                    ui::field(ui, "Priorytet", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut ed.priority).desired_width(60.0).font(egui::TextStyle::Monospace));
                    });
                });

                ui.horizontal_wrapped(|ui| {
                    ui.spacing_mut().item_spacing.x = 16.0;
                    ui::field(ui, "Strony", |ui| {
                        ui::tabs(ui, &mut ed.home_only, &[(false, "Wszystkie"), (true, "Tylko główna")]);
                    });
                    ui::field(ui, "Opcje", |ui| {
                        ui.horizontal(|ui| {
                            ui.checkbox(&mut ed.active, "Włączony");
                            ui.checkbox(&mut ed.dismissible, "Można zamknąć (×)");
                        });
                    });
                });

                if !self.err.is_empty() {
                    ui::callout(ui, Tone::Danger, &self.err);
                }

                ui.horizontal(|ui| {
                    let label = if busy { "Zapisywanie…" } else { "Zapisz baner" };
                    if ui.add_enabled_ui(!busy, |ui| ui::button_primary(ui, icons::FLOPPY_DISK, label)).inner.clicked() {
                        match ed.body() {
                            Ok(body) => save = Some((ed.id.clone(), body)),
                            Err(e) => self.err = e,
                        }
                    }
                    if ui::button(ui, icons::X, "Anuluj").clicked() {
                        close = true;
                    }
                    if ui::button_ghost(ui, icons::ARROW_SQUARE_OUT, "Podgląd na stronie")
                        .on_hover_text("Otwiera stronę w przeglądarce — baner widać po zapisaniu, gdy jest aktywny w tej chwili")
                        .clicked()
                    {
                        Self::open_site(cx, self.preview_lang);
                    }
                });
            });

        if close {
            self.editor = None;
            self.err.clear();
        }
        if let Some((id, body)) = save {
            self.err.clear();
            self.action_label = "Baner zapisany";
            let api = cx.api.clone();
            self.action.start(ui.ctx(), move || {
                if id.is_empty() {
                    api.post("/api/admin/banners", &body)
                } else {
                    api.patch(&format!("/api/admin/banners/{}", enc(&id)), &body)
                }
            });
        }
    }
}

/// Kolory paska: własne z palety albo z tonu (wartości z API).
fn colors_for(d: &BannersData, tone: &str, bg: &str, fg: &str, fallback: (Color32, Color32)) -> (Color32, Color32) {
    if !bg.is_empty() && !fg.is_empty()
        && let (Some(b), Some(f)) = (d.palette.get(bg).and_then(|h| hex_color(h)), d.palette.get(fg).and_then(|h| hex_color(h)))
    {
        return (b, f);
    }
    d.tone_colors
        .get(tone)
        .or_else(|| d.tone_colors.get("brand"))
        .and_then(|t| Some((hex_color(&t.bg)?, hex_color(&t.fg)?)))
        .unwrap_or(fallback)
}

fn swatch(ui: &mut egui::Ui, bg: Color32, fg: Color32) {
    let (rect, _) = ui.allocate_exact_size(egui::vec2(22.0, 14.0), egui::Sense::hover());
    ui.painter().rect_filled(rect, CornerRadius::same(3), bg);
    ui.painter().rect_filled(egui::Rect::from_center_size(rect.center(), egui::vec2(10.0, 3.0)), CornerRadius::same(1), fg);
}

fn palette_combo(ui: &mut egui::Ui, id: &str, label: &str, value: &mut String, palette: &BTreeMap<String, String>) {
    let current = format!("{label}: {}", palette_label(value));
    egui::ComboBox::from_id_salt(id).width(150.0).selected_text(current).show_ui(ui, |ui| {
        for (key, hex) in palette {
            ui.horizontal(|ui| {
                if let Some(c) = hex_color(hex) {
                    let (rect, _) = ui.allocate_exact_size(egui::vec2(14.0, 14.0), egui::Sense::hover());
                    ui.painter().rect_filled(rect, CornerRadius::same(3), c);
                }
                if ui.selectable_label(value == key, palette_label(key)).clicked() {
                    *value = key.clone();
                }
            });
        }
    });
}

/// Tekst w języku podglądu: pl → pl; de → de, potem en; inne → en, potem pl (jak na stronie).
fn localized<'a>(t: &'a Texts, lang: &str) -> &'a str {
    let pick = |s: &'a String| if s.trim().is_empty() { None } else { Some(s.as_str()) };
    match lang {
        "pl" => pick(&t.pl),
        "de" => pick(&t.de).or_else(|| pick(&t.en)).or_else(|| pick(&t.pl)),
        _ => pick(&t.en).or_else(|| pick(&t.pl)),
    }
    .unwrap_or("")
}

fn preview_bar(ui: &mut egui::Ui, ed: &Editor, lang: &str, bg: Color32, fg: Color32) {
    let text = localized(&ed.text, lang);
    let label = if ed.link_url.trim().is_empty() { "" } else { localized(&ed.link_label, lang) };
    let (code_word, copy_word) = match lang {
        "pl" => ("Kod:", "Kopiuj"),
        "de" => ("Code:", "Kopieren"),
        _ => ("Code:", "Copy"),
    };
    let inner_w = ui.available_width() - 28.0;
    egui::Frame::new().fill(bg).corner_radius(CornerRadius::same(4)).inner_margin(Margin::symmetric(14, 9)).show(ui, |ui| {
        ui.set_width(inner_w);
        ui.horizontal_wrapped(|ui| {
            ui.spacing_mut().item_spacing.x = 10.0;
            let main = RichText::new(if text.is_empty() { "(wpisz tekst)" } else { text }).family(theme::semibold()).color(fg);
            ui.label(if !ed.link_url.trim().is_empty() && label.is_empty() { main.underline() } else { main });
            let coupon = ed.coupon.trim();
            if !coupon.is_empty() {
                ui.label(RichText::new(code_word).color(fg));
                ui.label(theme::mono(coupon.to_uppercase()).strong().color(fg));
                ui.label(RichText::new(copy_word).underline().color(fg));
            }
            if !label.is_empty() {
                ui.label(RichText::new(format!("{label} →")).underline().color(fg));
            }
            if ed.dismissible {
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.label(RichText::new("×").size(16.0).color(fg));
                });
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn link_rules_match_server() {
        assert!(valid_link(""));
        assert!(valid_link("/#kup-teraz"));
        assert!(valid_link("https://kalkmate.pl/blog"));
        assert!(!valid_link("//evil.com"));
        assert!(!valid_link("http://kalkmate.pl"));
        assert!(!valid_link("javascript:alert(1)"));
        assert!(!valid_link("/a b"));
    }

    #[test]
    fn dates_and_colors() {
        assert!(valid_local_dt(""));
        assert!(valid_local_dt("2026-12-20 23:59"));
        assert!(valid_local_dt("2026-12-20T23:59"));
        assert!(!valid_local_dt("20.12.2026"));
        assert_eq!(hex_color("#D8FF3D"), Some(Color32::from_rgb(0xD8, 0xFF, 0x3D)));
        assert_eq!(hex_color("red"), None);
    }

    #[test]
    fn editor_body() {
        let mut ed = Editor::default();
        assert!(ed.body().is_err());
        ed.text.pl = " Święta −10% ".into();
        ed.coupon = "swieta10".into();
        ed.ends = "2026-12-24 23:59".into();
        let b = ed.body().unwrap();
        assert_eq!(b["text"]["pl"], "Święta −10%");
        assert!(b["text"].get("en").is_none());
        assert_eq!(b["couponCode"], "SWIETA10");
        assert_eq!(b["bg"], "");
        assert_eq!(b["pages"], "all");
        ed.custom_colors = true;
        ed.fg = ed.bg.clone();
        assert!(ed.body().is_err());
        ed.custom_colors = false;
        ed.link_url = "javascript:x".into();
        assert!(ed.body().is_err());
    }

    #[test]
    fn locale_fallback_like_site() {
        let t = Texts { pl: "PL".into(), en: "EN".into(), de: String::new() };
        assert_eq!(localized(&t, "pl"), "PL");
        assert_eq!(localized(&t, "de"), "EN");
        assert_eq!(localized(&t, "fr"), "EN");
        let only_pl = Texts { pl: "PL".into(), ..Default::default() };
        assert_eq!(localized(&only_pl, "fr"), "PL");
    }
}
