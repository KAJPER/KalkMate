//! Moderatorzy — odpowiednik `/admin/moderators` w panelu WWW (tylko właściciel).
//!
//! Konta z dostępem do wybranych sekcji; logowanie loginem + kodem z własnego
//! Authenticatora. Funkcje: lista, utworzenie (login + sekcje) z kodem QR 2FA,
//! zmiana dostępu, nowy kod 2FA (wylogowuje moderatora), usunięcie.
//! API: GET/POST /api/admin/moderators, PATCH/POST/DELETE /api/admin/moderators/{id}.
//! (Serwer nie udostępnia listy sesji ani „wyloguj wszystkich” — reset 2FA i usunięcie
//! unieważniają sesje moderatora po stronie serwera.)

use base64::Engine;
use kalkmate_core::egui;
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::json;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt, icons, ui, Action, ApiError, Ctx, Page, Remote, Route, Tone};

/// Sekcje panelu — kopia `ADMIN_SECTIONS` z `lib/admin-permissions.ts` (klucz, etykieta).
pub(crate) const SECTIONS: &[(&str, &str)] = &[
    ("dashboard", "Dashboard"),
    ("licenses", "Generator Licencji"),
    ("coupons", "Kupony"),
    ("affiliates", "Program partnerski"),
    ("reviews", "Opinie klientów"),
    ("mailbox", "Poczta"),
    ("assistant", "Asystent AI"),
    ("support", "Czat klientów"),
    ("newsletter", "Newsletter"),
    ("ai", "OpenRouter AI"),
    ("devices", "Urządzenia"),
    ("rentals", "Wypożyczenia"),
    ("fw-update", "Aktualizacje firmware"),
    ("captures", "Galeria zdjęć"),
    ("users", "Użytkownicy"),
    ("orders", "Zamówienia"),
    ("fiscal", "Fiskalizacja"),
    ("inventory", "Magazyn"),
    ("labels", "Krajalnica etykiet"),
    ("remote", "Zdalna pomoc"),
    ("backups", "Kopie bazy"),
    ("analytics", "Analityka"),
];

const FORBIDDEN: &str = "__forbidden__";

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Moderator {
    id: String,
    username: String,
    permissions: Vec<String>,
    #[serde(rename = "createdAt")]
    created_at: String,
    #[serde(rename = "lastLoginAt")]
    last_login_at: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct ModList {
    moderators: Vec<Moderator>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Totp {
    secret: String,
    otpauth: String,
    /// `data:image/png;base64,…` z serwera.
    qr: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Reply {
    moderator: Option<Moderator>,
    totp: Option<Totp>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Kind {
    Create,
    Perms,
    Reset,
    Delete,
}

struct Setup {
    username: String,
    totp: Totp,
    /// Bajty PNG z `data:` URL (None, gdy serwer nie przysłał kodu).
    png: Option<Vec<u8>>,
    uri: String,
}

/// Login: 3–32 znaków `[a-z0-9._-]` (po zamianie na małe litery) — jak `normalizeUsername`.
pub(crate) fn normalize_username(v: &str) -> Option<String> {
    let s = v.trim().to_lowercase();
    let ok = (3..=32).contains(&s.chars().count()) && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-'));
    ok.then_some(s)
}

/// Dekoduje `data:image/png;base64,…` do bajtów PNG.
pub(crate) fn decode_data_url(url: &str) -> Option<Vec<u8>> {
    let rest = url.strip_prefix("data:")?;
    let (meta, data) = rest.split_once(',')?;
    if !meta.contains(";base64") {
        return None;
    }
    base64::engine::general_purpose::STANDARD.decode(data.trim()).ok()
}

fn label_of(key: &str) -> &str {
    SECTIONS.iter().find(|(k, _)| *k == key).map_or(key, |(_, l)| *l)
}

/// Lista pól wyboru sekcji (3 kolumny) + skrót „zaznacz wszystko / wyczyść”.
fn section_picker(ui: &mut egui::Ui, id: &str, value: &mut Vec<String>) {
    ui.horizontal(|ui| {
        if ui::button_ghost(ui, icons::CHECKS, "Zaznacz wszystko").clicked() {
            *value = SECTIONS.iter().map(|(k, _)| (*k).to_string()).collect();
        }
        if ui::button_ghost(ui, icons::X, "Wyczyść").clicked() {
            value.clear();
        }
        ui::faint(ui, format!("wybrano {} z {}", value.len(), SECTIONS.len()));
    });
    egui::Grid::new(id).num_columns(3).spacing([28.0, 6.0]).show(ui, |ui| {
        for (i, (key, label)) in SECTIONS.iter().enumerate() {
            let mut on = value.iter().any(|k| k == key);
            if ui.checkbox(&mut on, *label).changed() {
                if on {
                    value.push((*key).to_string());
                } else {
                    value.retain(|k| k != key);
                }
            }
            if i % 3 == 2 {
                ui.end_row();
            }
        }
    });
}

#[derive(Default)]
pub struct ModeratorsPage {
    list: Remote<ModList>,
    act: Action<Reply>,
    act_kind: Option<Kind>,
    confirm: ui::Confirm,
    // formularz tworzenia
    new_name: String,
    new_perms: Vec<String>,
    form_error: Option<String>,
    // kod 2FA do pokazania (jednorazowo)
    setup: Option<Setup>,
    // edycja dostępu
    editing: Option<(String, Vec<String>)>,
    /// Moderator, którego dotyczy trwająca akcja / potwierdzenie.
    target: Option<(String, String)>,
}

impl ModeratorsPage {
    fn make_setup(username: &str, totp: Totp) -> Setup {
        let png = decode_data_url(&totp.qr);
        // Nowy URI przy każdym nowym sekrecie — loader cache'uje obrazy po URI.
        let uri = format!("bytes://moderator-qr-{}-{}.png", username, totp.secret);
        Setup { username: username.to_string(), totp, png, uri }
    }
}

impl Page for ModeratorsPage {
    fn on_enter(&mut self, _route: &Route) {
        self.list.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.list.needs_load() {
            let api = cx.api.clone();
            self.list.request(ui.ctx(), move || {
                api.get("/api/admin/moderators").map_err(|e| match e {
                    ApiError::Http { status: 403, .. } => ApiError::Message(FORBIDDEN.into()),
                    other => other,
                })
            });
        }

        if let Some(res) = self.act.poll() {
            let kind = self.act_kind.take();
            match res {
                Ok(reply) => {
                    self.list.invalidate();
                    match kind {
                        Some(Kind::Create) => {
                            if let (Some(m), Some(t)) = (reply.moderator, reply.totp) {
                                cx.toasts.success(format!("Utworzono moderatora „{}”", m.username));
                                self.setup = Some(Self::make_setup(&m.username, t));
                            }
                            self.new_name.clear();
                            self.new_perms.clear();
                            self.form_error = None;
                        }
                        Some(Kind::Perms) => {
                            self.editing = None;
                            cx.toasts.success("Zapisano — zmiana działa od razu");
                        }
                        Some(Kind::Reset) => {
                            if let (Some((_, name)), Some(t)) = (self.target.clone(), reply.totp) {
                                self.setup = Some(Self::make_setup(&name, t));
                                cx.toasts.success("Nowy kod 2FA wygenerowany, moderator wylogowany");
                            }
                        }
                        Some(Kind::Delete) => {
                            if let Some((id, name)) = self.target.clone() {
                                if self.editing.as_ref().is_some_and(|(e, _)| *e == id) {
                                    self.editing = None;
                                }
                                if self.setup.as_ref().is_some_and(|s| s.username == name) {
                                    self.setup = None;
                                }
                                cx.toasts.success(format!("Usunięto „{name}”"));
                            }
                        }
                        None => {}
                    }
                }
                Err(e) => {
                    let msg = e.to_string();
                    if kind == Some(Kind::Create) {
                        self.form_error = Some(msg.clone());
                    }
                    cx.toasts.error(msg);
                }
            }
            if !self.act.is_running() {
                self.target = None;
            }
        }

        if self.confirm.show(ui.ctx()) == Some(true)
            && let Some((id, _)) = self.target.clone()
        {
            let api = cx.api.clone();
            match self.confirm.tag.as_str() {
                "reset" => {
                    self.act_kind = Some(Kind::Reset);
                    self.act.start(ui.ctx(), move || api.post(&format!("/api/admin/moderators/{}", enc(&id)), &json!({"action": "reset2fa"})));
                }
                "delete" => {
                    self.act_kind = Some(Kind::Delete);
                    self.act.start(ui.ctx(), move || api.delete(&format!("/api/admin/moderators/{}", enc(&id))));
                }
                _ => {}
            }
        }

        let busy = self.act.is_running();
        let loading = self.list.is_loading();
        let p = pal(ui);
        let forbidden = self.list.error() == Some(FORBIDDEN);

        ui::page(ui, |ui| {
            ui::page_header(
                ui,
                "Moderatorzy",
                "Konta z dostępem tylko do wybranych sekcji panelu. Logują się loginem i kodem z własnego Authenticatora.",
                |ui| {
                    if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                        self.list.invalidate();
                    }
                    if loading {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                },
            );

            if forbidden {
                ui::card(ui, |ui| {
                    ui::empty(ui, icons::LOCK_KEY, "Tylko dla właściciela panelu", "Zarządzanie moderatorami jest dostępne wyłącznie po zalogowaniu kodem właściciela.");
                });
                return;
            }
            if let Some(err) = self.list.error().map(str::to_string)
                && ui::error_retry(ui, &err)
            {
                self.list.invalidate();
            }

            // --- kod 2FA (jednorazowo) -------------------------------------------------------
            let mut close_setup = false;
            if let Some(s) = &self.setup {
                ui::card(ui, |ui| {
                    ui.horizontal_top(|ui| {
                        match &s.png {
                            Some(png) => {
                                egui::Frame::new().fill(egui::Color32::WHITE).corner_radius(8).inner_margin(6).show(ui, |ui| {
                                    ui.add(egui::Image::from_bytes(s.uri.clone(), png.clone()).fit_to_exact_size(egui::vec2(200.0, 200.0)).texture_options(egui::TextureOptions::NEAREST));
                                });
                            }
                            None => {
                                ui::callout(ui, Tone::Warning, "Serwer nie przysłał kodu QR — użyj klucza lub linku poniżej.");
                            }
                        }
                        ui.vertical(|ui| {
                            ui.set_max_width(560.0);
                            ui.label(theme::h2(format!("Kod do Authenticatora dla „{}”", s.username)).color(p.text));
                            ui::muted(ui, "Zeskanuj kod QR w Google Authenticator / Authy / 1Password na telefonie moderatora. Logowanie: login + 6-cyfrowy kod z aplikacji.");
                            ui.add_space(4.0);
                            ui::faint(ui, "Nie da się zeskanować? Wpisz klucz ręcznie:");
                            ui.horizontal(|ui| {
                                ui.label(theme::mono(&s.totp.secret).color(p.text));
                                if ui::icon_button(ui, icons::COPY, "Kopiuj klucz").clicked() {
                                    ui.ctx().copy_text(s.totp.secret.clone());
                                }
                                if !s.totp.otpauth.is_empty() && ui::icon_button(ui, icons::LINK, "Kopiuj link otpauth://").clicked() {
                                    ui.ctx().copy_text(s.totp.otpauth.clone());
                                }
                            });
                            ui::callout(ui, Tone::Warning, "Ten kod pokazuje się tylko teraz. Jeśli go zgubisz, użyj „Nowy kod 2FA”.");
                            if ui::button_primary(ui, icons::CHECK, "Gotowe, zeskanowane").clicked() {
                                close_setup = true;
                            }
                        });
                    });
                });
            }
            if close_setup {
                self.setup = None;
            }

            // --- nowy moderator ------------------------------------------------------------------
            ui::section(ui, "Nowy moderator", |_| {}, |ui| {
                ui::field(ui, "Login (małe litery, cyfry, . _ -; 3–32 znaki)", |ui| {
                    let r = ui.add(egui::TextEdit::singleline(&mut self.new_name).desired_width(260.0).char_limit(32).hint_text("np. ania"));
                    if r.changed() {
                        self.new_name = self.new_name.to_lowercase();
                        self.form_error = None;
                    }
                });
                ui::field(ui, "Dostęp do sekcji", |ui| section_picker(ui, "new_mod_perms", &mut self.new_perms));
                if let Some(e) = &self.form_error {
                    ui::callout(ui, Tone::Danger, e);
                }
                let valid = normalize_username(&self.new_name).is_some() && !self.new_perms.is_empty();
                ui.horizontal(|ui| {
                    let label = if busy && self.act_kind == Some(Kind::Create) { "Tworzę…" } else { "Utwórz i pokaż kod 2FA" };
                    if ui.add_enabled_ui(valid && !busy, |ui| ui::button_primary(ui, icons::USER_PLUS, label)).inner.clicked() {
                        match normalize_username(&self.new_name) {
                            Some(name) => {
                                let api = cx.api.clone();
                                let perms = self.new_perms.clone();
                                self.act_kind = Some(Kind::Create);
                                self.act.start(ui.ctx(), move || api.post("/api/admin/moderators", &json!({"username": name, "permissions": perms})));
                            }
                            None => self.form_error = Some("Login: 3–32 znaki, tylko małe litery, cyfry, kropka, myślnik i podkreślnik.".into()),
                        }
                    }
                    if !valid {
                        ui::faint(ui, if self.new_name.trim().is_empty() { "Podaj login i zaznacz co najmniej jedną sekcję." } else if normalize_username(&self.new_name).is_none() { "Login ma niedozwolone znaki lub złą długość." } else { "Zaznacz co najmniej jedną sekcję." });
                    }
                });
            });

            // --- konta -------------------------------------------------------------------------
            let mods = self.list.data().cloned().unwrap_or_default().moderators;
            ui::section(ui, &format!("Konta ({})", mods.len()), |_| {}, |ui| {
                if mods.is_empty() {
                    if loading {
                        ui::spinner_row(ui, "Ładowanie…");
                    } else {
                        ui::empty(ui, icons::USERS_THREE, "Brak moderatorów", "Utwórz pierwsze konto powyżej.");
                    }
                    return;
                }
                for (i, m) in mods.iter().enumerate() {
                    if i > 0 {
                        ui::divider(ui);
                    }
                    let editing_this = self.editing.as_ref().is_some_and(|(id, _)| *id == m.id);
                    ui.horizontal(|ui| {
                        ui.label(theme::strong(&m.username).color(p.text));
                        let last = m.last_login_at.as_ref().map_or("nigdy".to_string(), |s| fmt::datetime(&s.clone().into()));
                        ui::faint(ui, format!("ostatnie logowanie: {last}"));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            let this_busy = busy && self.target.as_ref().is_some_and(|(id, _)| *id == m.id);
                            ui.add_enabled_ui(!busy, |ui| {
                                if ui::button_danger(ui, icons::TRASH, "Usuń").clicked() {
                                    self.target = Some((m.id.clone(), m.username.clone()));
                                    self.confirm.open(
                                        &format!("Usunąć moderatora „{}”?", m.username),
                                        "Konto zostanie usunięte, a moderator od razu wylogowany.",
                                        "Usuń",
                                        true,
                                        "delete",
                                    );
                                }
                                if ui::button(ui, icons::QR_CODE, "Nowy kod 2FA").clicked() {
                                    self.target = Some((m.id.clone(), m.username.clone()));
                                    self.confirm.open(
                                        &format!("Nowy kod 2FA dla „{}”?", m.username),
                                        "Stary kod przestanie działać, a moderator zostanie wylogowany.",
                                        "Generuj nowy kod",
                                        true,
                                        "reset",
                                    );
                                }
                                let label = if editing_this { "Anuluj" } else { "Zmień dostęp" };
                                if ui::button(ui, if editing_this { icons::X } else { icons::SLIDERS_HORIZONTAL }, label).clicked() {
                                    self.editing = if editing_this { None } else { Some((m.id.clone(), m.permissions.clone())) };
                                }
                            });
                            if this_busy {
                                ui.add(egui::Spinner::new().size(14.0));
                            }
                        });
                    });
                    if editing_this {
                        let mut save = false;
                        if let Some((_, perms)) = self.editing.as_mut() {
                            section_picker(ui, &format!("mod_perms_{}", m.id), perms);
                            save = ui.add_enabled_ui(!busy && !perms.is_empty(), |ui| ui::button_primary(ui, icons::FLOPPY_DISK, "Zapisz dostęp")).inner.clicked();
                        }
                        if save && let Some((id, perms)) = self.editing.clone() {
                            let api = cx.api.clone();
                            self.target = Some((m.id.clone(), m.username.clone()));
                            self.act_kind = Some(Kind::Perms);
                            self.act.start(ui.ctx(), move || api.patch(&format!("/api/admin/moderators/{}", enc(&id)), &json!({"permissions": perms})));
                        }
                    } else {
                        ui.horizontal_wrapped(|ui| {
                            if m.permissions.is_empty() {
                                ui::badge(ui, "brak dostępu", Tone::Warning);
                            }
                            for key in &m.permissions {
                                ui::badge(ui, label_of(key), Tone::Info);
                            }
                        });
                    }
                }
            });
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usernames() {
        assert_eq!(normalize_username("  Ania_01 "), Some("ania_01".into()));
        assert_eq!(normalize_username("a.b-c"), Some("a.b-c".into()));
        assert_eq!(normalize_username("ab"), None);
        assert_eq!(normalize_username("zażółć"), None);
        assert_eq!(normalize_username("ma ria"), None);
        assert_eq!(normalize_username(&"x".repeat(33)), None);
        assert!(normalize_username(&"x".repeat(32)).is_some());
    }

    #[test]
    fn data_url() {
        let png = decode_data_url("data:image/png;base64,iVBORw0KGgo=").unwrap();
        assert_eq!(&png[..4], &[0x89, b'P', b'N', b'G']);
        assert!(decode_data_url("https://x/y.png").is_none());
        assert!(decode_data_url("data:image/png,raw").is_none());
        assert!(decode_data_url("data:image/png;base64,!!!").is_none());
    }

    #[test]
    fn sections_are_unique_and_labelled() {
        let mut keys: Vec<_> = SECTIONS.iter().map(|(k, _)| *k).collect();
        keys.sort();
        keys.dedup();
        assert_eq!(keys.len(), SECTIONS.len());
        assert_eq!(label_of("fw-update"), "Aktualizacje firmware");
        assert_eq!(label_of("nieznana"), "nieznana");
    }

    #[test]
    fn parses_list_and_totp() {
        let v: ModList = kalkmate_core::serde_json::from_value(json!({"ok": true, "moderators": [
            {"id": "1", "username": "ania", "permissions": ["orders"], "createdAt": "2026-01-01T00:00:00Z"}]})).unwrap();
        assert_eq!(v.moderators[0].last_login_at, None);
        let r: Reply = kalkmate_core::serde_json::from_value(json!({"ok": true, "totp": {"secret": "S", "otpauth": "otpauth://x", "qr": "data:image/png;base64,AA=="}})).unwrap();
        assert_eq!(r.totp.unwrap().secret, "S");
    }
}
