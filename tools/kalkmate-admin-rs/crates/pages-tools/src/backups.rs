//! Kopie bazy — STRONA WZORCOWA dla pozostałych stron:
//! ładowanie przez `Remote`, akcja przez `Action`, tabela `ui::table`,
//! potwierdzenie `ui::Confirm`, pobieranie pliku + „Zapisz jako…”.
//! API: GET/POST /api/admin/backups, GET /api/admin/backups/{name}

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, fmt, icons, ui, Action, Ctx, Page, Remote, Route, Tone};

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct Backup {
    name: String,
    size: u64,
    #[serde(rename = "createdAt")]
    created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct Status {
    #[serde(default)]
    dir: String,
    #[serde(rename = "keepDays", default)]
    keep_days: i64,
    #[serde(default)]
    offsite: Option<String>,
    #[serde(rename = "lastAt", default)]
    last_at: Option<String>,
    #[serde(default)]
    backups: Vec<Backup>,
}

#[derive(Default)]
pub struct BackupsPage {
    status: Remote<Status>,
    create: Action<kalkmate_core::serde_json::Value>,
    download: Action<Option<std::path::PathBuf>>,
    confirm: ui::Confirm,
}

impl Page for BackupsPage {
    fn on_enter(&mut self, _route: &Route) {
        self.status.invalidate(); // świeże dane przy każdym wejściu
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // 1) Ładowanie danych (w tle, raz albo po invalidate)
        if self.status.needs_load() {
            let api = cx.api.clone();
            self.status.request(ui.ctx(), move || api.get("/api/admin/backups"));
        }

        // 2) Wyniki akcji (odbierane dokładnie raz)
        if let Some(res) = self.create.poll() {
            match res {
                Ok(_) => {
                    cx.toasts.success("Kopia bazy zrobiona");
                    self.status.invalidate();
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.download.poll() {
            match res {
                Ok(Some(path)) => cx.toasts.success(format!("Zapisano {}", path.display())),
                Ok(None) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }

        // 3) Okno potwierdzenia
        if self.confirm.show(ui.ctx()) == Some(true) {
            let api = cx.api.clone();
            self.create.start(ui.ctx(), move || api.post("/api/admin/backups", &()));
        }

        let busy = self.create.is_running();
        let loading = self.status.is_loading();
        let p = pal(ui);

        ui::page(ui, |ui| {
            ui::page_header(ui, "Kopie bazy", "Zapasowe kopie bazy danych sklepu (zamówienia, konta, licencje)", |ui| {
                if ui.add_enabled_ui(!busy, |ui| ui::button_primary(ui, icons::FLOPPY_DISK, if busy { "Robię kopię…" } else { "Zrób kopię teraz" })).inner.clicked() {
                    self.confirm.open("Zrobić kopię bazy?", "Kopia powstanie na serwerze w kilka sekund. Sklep działa w tym czasie normalnie.", "Zrób kopię", false, "");
                }
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.status.invalidate();
                }
            });

            if let Some(err) = self.status.error().map(str::to_string) {
                if ui::error_retry(ui, &err) {
                    self.status.invalidate();
                }
            }

            let Some(st) = self.status.data().cloned() else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie kopii…"));
                }
                return;
            };

            // Kafelki podsumowania
            ui::columns(ui, 3, |c| {
                let last = st.last_at.as_ref().map(|s| fmt::relative(&s.clone().into())).unwrap_or_else(|| "nigdy".into());
                let stale = st.last_at.as_ref().and_then(|s| fmt::parse_dt(&s.clone().into())).is_none_or(|d| (chrono_now() - d.timestamp()) > 26 * 3600);
                ui::stat(&mut c[0], "Ostatnia kopia", &last, "Automatycznie raz na dobę", if stale { Tone::Warning } else { Tone::Success });
                ui::stat(&mut c[1], "Liczba kopii", &fmt::int(st.backups.len() as i64), &format!("Przechowywane {} dni", st.keep_days), Tone::Neutral);
                let off = if st.offsite.is_some() { "Włączona" } else { "Wyłączona" };
                ui::stat(&mut c[2], "Kopia poza serwerem", off, st.offsite.as_deref().unwrap_or("Ustaw BACKUP_RCLONE_REMOTE na serwerze"), if st.offsite.is_some() { Tone::Success } else { Tone::Warning });
            });

            ui::section(ui, "Kopie", |ui| {
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            }, |ui| {
                if st.backups.is_empty() {
                    ui::empty(ui, icons::DATABASE, "Brak kopii", "Kliknij „Zrób kopię teraz”, żeby utworzyć pierwszą.");
                    return;
                }
                let downloading = self.download.is_running();
                ui::table(ui, "backups")
                    .column(egui_extras::Column::remainder().at_least(260.0))
                    .column(egui_extras::Column::exact(170.0))
                    .column(egui_extras::Column::exact(100.0))
                    .column(egui_extras::Column::exact(120.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Plik"));
                        h.col(|ui| ui::th(ui, "Utworzono"));
                        h.col(|ui| ui::th(ui, "Rozmiar"));
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, st.backups.len(), |mut row| {
                            let b = &st.backups[row.index()];
                            row.col(|ui| {
                                ui.label(theme::mono(&b.name).color(p.text));
                            });
                            row.col(|ui| {
                                ui.label(RichText::new(fmt::datetime(&b.created_at.clone().into())).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(fmt::bytes(b.size)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                if ui.add_enabled_ui(!downloading, |ui| ui::button_ghost(ui, icons::DOWNLOAD_SIMPLE, "Pobierz")).inner.clicked() {
                                    let api = cx.api.clone();
                                    let name = b.name.clone();
                                    self.download.start(ui.ctx(), move || {
                                        let file = api.get_bytes(&format!("/api/admin/backups/{}", enc(&name)))?;
                                        desktop::save_dialog(&name, "Kopia bazy", &["gz"], &file.bytes)
                                            .map_err(|e| kalkmate_core::ApiError::Decode(e))
                                    });
                                }
                            });
                        });
                    });
                ui.add_space(4.0);
                ui::faint(ui, format!("Katalog na serwerze: {}", st.dir));
            });
        });
    }
}

fn chrono_now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}
