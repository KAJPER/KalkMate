//! Licencje: generator kodów (1/5/10 + arkusz PDF do druku) i lista ze stronicowaniem.
//! API: POST /api/admin/licenses, GET /api/admin/licenses/list

use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{Value, json};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{
    Action, ApiError, Ctx, Page, Remote, Route, Tone, desktop, enc, fmt, icons, ui,
};

use crate::common::{bool_of, i64_of, opt_str, str_of};
use crate::pdf::{self, CARDS_PER_SHEET};

const PAGE_SIZE: i64 = 50;
const MAX_SHEETS: usize = 4; // API ogranicza count do 100 na żądanie (4 × 25)

#[derive(Clone, Copy, PartialEq, Eq)]
enum Filter {
    All,
    Unused,
    Used,
}

impl Filter {
    fn param(self) -> &'static str {
        match self {
            Filter::All => "all",
            Filter::Unused => "unused",
            Filter::Used => "used",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Period {
    Week,
    Month,
    Quarter,
}

impl Period {
    fn days(self) -> i64 {
        match self {
            Period::Week => 7,
            Period::Month => 30,
            Period::Quarter => 90,
        }
    }
}

#[derive(Clone)]
struct Row {
    code: String,
    description: String,
    duration_days: i64,
    used: bool,
    used_by: String,
    used_at: Value,
    created_at: Value,
}

#[derive(Clone, Default)]
struct ListData {
    rows: Vec<Row>,
    total: i64,
    counts_total: i64,
    counts_used: i64,
    counts_unused: i64,
}

fn parse_list(v: Value) -> ListData {
    let rows = v
        .get("licenses")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|l| Row {
                    code: str_of(l, "code"),
                    description: str_of(l, "description"),
                    duration_days: i64_of(l, "durationDays"),
                    used: bool_of(l, "isUsed"),
                    used_by: l
                        .get("usedByUser")
                        .and_then(|u| opt_str(u, "email"))
                        .unwrap_or_default(),
                    used_at: l.get("usedAt").cloned().unwrap_or(Value::Null),
                    created_at: l.get("createdAt").cloned().unwrap_or(Value::Null),
                })
                .collect()
        })
        .unwrap_or_default();
    let counts = v.get("counts").cloned().unwrap_or(Value::Null);
    ListData {
        rows,
        total: i64_of(&v, "total"),
        counts_total: i64_of(&counts, "total"),
        counts_used: i64_of(&counts, "used"),
        counts_unused: i64_of(&counts, "unused"),
    }
}

/// Wynik generowania kodów (opcjonalnie wraz z arkuszem PDF).
struct Generated {
    codes: Vec<String>,
    pdf: Option<Arc<Vec<u8>>>,
    pdf_name: String,
    saved: Option<PathBuf>,
    pdf_error: Option<String>,
}

#[derive(PartialEq, Eq, Clone, Copy)]
enum Busy {
    Codes,
    Sheet,
}

pub struct LicensesPage {
    list: Remote<ListData>,
    loaded_key: Option<(Filter, i64, String)>,
    filter: Filter,
    page: i64,
    search: String,
    query: String,
    search_edit: Option<Instant>,

    period: Period,
    sheets: usize,
    generate: Action<Generated>,
    busy: Option<Busy>,
    generated: Option<Generated>,
    pdf_save: Action<Option<PathBuf>>,
    pdf_open: Action<()>,
}

impl Default for LicensesPage {
    fn default() -> Self {
        Self {
            list: Remote::default(),
            loaded_key: None,
            filter: Filter::All,
            page: 0,
            search: String::new(),
            query: String::new(),
            search_edit: None,
            period: Period::Month,
            sheets: 1,
            generate: Action::default(),
            busy: None,
            generated: None,
            pdf_save: Action::default(),
            pdf_open: Action::default(),
        }
    }
}

fn parse_codes(v: &Value) -> Result<Vec<String>, ApiError> {
    v.get("codes")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|c| c.as_str().map(str::to_string))
                .collect::<Vec<_>>()
        })
        .filter(|c| !c.is_empty())
        .ok_or_else(|| ApiError::Decode("serwer nie zwrócił kodów licencji".into()))
}

impl Page for LicensesPage {
    fn on_enter(&mut self, _route: &Route) {
        self.list.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // Wyszukiwanie z opóźnieniem 300 ms; nowa fraza = powrót na pierwszą stronę.
        if let Some(t) = self.search_edit {
            let wait = Duration::from_millis(300);
            if t.elapsed() >= wait {
                self.query = self.search.trim().to_string();
                self.page = 0;
                self.search_edit = None;
            } else {
                ui.ctx().request_repaint_after(wait - t.elapsed());
            }
        }

        // Ładowanie listy (także przy zmianie filtra / strony / frazy).
        let loading = self.list.is_loading();
        let key = (self.filter, self.page, self.query.clone());
        if !loading && (self.list.needs_load() || self.loaded_key.as_ref() != Some(&key)) {
            let api = cx.api.clone();
            let mut path = format!(
                "/api/admin/licenses/list?filter={}&limit={PAGE_SIZE}&offset={}",
                key.0.param(),
                key.1 * PAGE_SIZE
            );
            if !key.2.is_empty() {
                path.push_str(&format!("&q={}", enc(&key.2)));
            }
            self.loaded_key = Some(key);
            self.list
                .request(ui.ctx(), move || api.get::<Value>(&path).map(parse_list));
        }
        if let Some(err) = self.list.poll_error() {
            cx.toasts
                .error(format!("Nie udało się pobrać licencji: {err}"));
        }

        // Wynik generowania.
        if let Some(res) = self.generate.poll() {
            self.busy = None;
            match res {
                Ok(g) => {
                    cx.toasts
                        .success(format!("Wygenerowano licencje: {}", g.codes.len()));
                    if let Some(p) = &g.saved {
                        cx.toasts
                            .success(format!("Arkusz PDF zapisany: {}", p.display()));
                    }
                    if let Some(e) = &g.pdf_error {
                        cx.toasts
                            .error(format!("Licencje utworzone, ale PDF się nie powiódł: {e}"));
                    }
                    self.generated = Some(g);
                    self.list.invalidate();
                }
                Err(e) => cx
                    .toasts
                    .error(format!("Nie udało się wygenerować licencji: {e}")),
            }
        }
        if let Some(res) = self.pdf_save.poll() {
            match res {
                Ok(Some(p)) => cx.toasts.success(format!("Zapisano {}", p.display())),
                Ok(None) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(Err(e)) = self.pdf_open.poll() {
            cx.toasts.error(e.to_string());
        }

        let p = pal(ui);
        let busy = self.busy.is_some();
        let data = self.list.data().cloned();
        let (c_total, c_used, c_unused) = data
            .as_ref()
            .map(|d| (d.counts_total, d.counts_used, d.counts_unused))
            .unwrap_or_default();

        ui::page(ui, |ui| {
            ui::page_header(
                ui,
                "Generator licencji",
                "Zarządzaj kodami dostępu do AI Chat",
                |ui| {
                    if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                        self.list.invalidate();
                    }
                },
            );

            ui::columns(ui, 3, |c| {
                ui::stat(
                    &mut c[0],
                    "Wszystkie licencje",
                    &fmt::int(c_total),
                    "",
                    Tone::Neutral,
                );
                ui::stat(&mut c[1], "Użyte", &fmt::int(c_used), "", Tone::Success);
                ui::stat(&mut c[2], "Dostępne", &fmt::int(c_unused), "", Tone::Info);
            });

            // --- generowanie -------------------------------------------------------------
            ui::section(
                ui,
                "Generuj nowe licencje",
                |_| {},
                |ui| {
                    ui::muted(
                        ui,
                        "Format: 16 znaków (a-z, 0-9, -+=%). Dostęp: AI Chat przez wybrany okres.",
                    );
                    ui.add_space(4.0);
                    ui::field(ui, "Okres dostępu", |ui| {
                        ui::tabs(
                            ui,
                            &mut self.period,
                            &[
                                (Period::Week, "Tydzień (7 dni)"),
                                (Period::Month, "Miesiąc (30 dni)"),
                                (Period::Quarter, "3 miesiące (90 dni)"),
                            ],
                        );
                    });
                    ui.add_space(4.0);
                    ui.horizontal(|ui| {
                        for n in [1usize, 5, 10] {
                            let label = format!("Generuj {n}");
                            if ui
                                .add_enabled_ui(!busy, |ui| ui::button(ui, icons::KEY, &label))
                                .inner
                                .clicked()
                            {
                                self.start_generate(ui.ctx(), cx, n, false);
                            }
                        }
                        if self.busy == Some(Busy::Codes) {
                            ui::spinner_row(ui, "Generowanie licencji…");
                        }
                    });
                    ui.add_space(6.0);
                    ui::divider(ui);
                    ui.add_space(6.0);
                    ui.label(theme::strong("Arkusz PDF do druku").color(p.text));
                    ui::muted(
                        ui,
                        format!(
                            "Karty 35×50 mm z liniami do wycięcia — przód (kod) + tył (instrukcja aktywacji), {CARDS_PER_SHEET} kart na arkusz A4."
                        ),
                    );
                    ui.horizontal(|ui| {
                        ui.label(RichText::new("Liczba arkuszy A4:").color(p.text_muted));
                        if ui
                            .add_enabled_ui(!busy && self.sheets > 1, |ui| {
                                ui::icon_button(ui, icons::MINUS, "Mniej")
                            })
                            .inner
                            .clicked()
                        {
                            self.sheets -= 1;
                        }
                        ui.label(theme::mono(self.sheets.to_string()).color(p.text));
                        if ui
                            .add_enabled_ui(!busy && self.sheets < MAX_SHEETS, |ui| {
                                ui::icon_button(ui, icons::PLUS, "Więcej")
                            })
                            .inner
                            .clicked()
                        {
                            self.sheets += 1;
                        }
                        ui::faint(ui, format!("= {} licencji", self.sheets * CARDS_PER_SHEET));
                        let label = if self.busy == Some(Busy::Sheet) {
                            "Generuję…"
                        } else {
                            "Generuj i zapisz PDF"
                        };
                        if ui
                            .add_enabled_ui(!busy, |ui| {
                                ui::button_primary(ui, icons::FILE_PDF, label)
                            })
                            .inner
                            .clicked()
                        {
                            self.start_generate(ui.ctx(), cx, self.sheets * CARDS_PER_SHEET, true);
                        }
                    });
                },
            );

            // --- wygenerowane kody ---------------------------------------------------------
            if let Some(g) = &self.generated {
                let mut dismiss = false;
                let mut copy_all = false;
                let mut save_pdf = None;
                let mut open_pdf = None;
                let title = format!("Wygenerowano pomyślnie ({})", g.codes.len());
                ui::section(
                    ui,
                    &title,
                    |ui| {
                        if ui::icon_button(ui, icons::X, "Zamknij").clicked() {
                            dismiss = true;
                        }
                        if ui::button_primary(ui, icons::COPY, "Kopiuj wszystkie").clicked() {
                            ui.ctx().copy_text(g.codes.join("\n"));
                            copy_all = true;
                        }
                        if let Some(bytes) = &g.pdf {
                            if ui::button(ui, icons::PRINTER, "Otwórz PDF").clicked() {
                                open_pdf = Some(bytes.clone());
                            }
                            if ui::button(ui, icons::DOWNLOAD_SIMPLE, "Zapisz PDF").clicked() {
                                save_pdf = Some((bytes.clone(), g.pdf_name.clone()));
                            }
                        }
                    },
                    |ui| {
                        egui::ScrollArea::vertical()
                            .max_height(300.0)
                            .auto_shrink([false, true])
                            .show(ui, |ui| {
                                for code in &g.codes {
                                    ui.horizontal(|ui| {
                                        ui.label(theme::mono(code).color(p.success));
                                        if ui::icon_button(ui, icons::COPY, "Kopiuj kod").clicked()
                                        {
                                            ui.ctx().copy_text(code.clone());
                                            cx.toasts.success(format!("Skopiowano: {code}"));
                                        }
                                    });
                                }
                            });
                    },
                );
                if copy_all {
                    cx.toasts.success("Skopiowano wszystkie licencje");
                }
                if dismiss {
                    self.generated = None;
                }
                if let Some((bytes, name)) = save_pdf {
                    self.pdf_save.start(ui.ctx(), move || {
                        desktop::save_dialog(&name, "PDF", &["pdf"], &bytes)
                            .map_err(ApiError::Decode)
                    });
                }
                if let Some(bytes) = open_pdf {
                    self.pdf_open.start(ui.ctx(), move || {
                        desktop::open_bytes("kalkmate-licencje", "pdf", &bytes)
                            .map_err(ApiError::Decode)
                    });
                }
            }

            // --- lista ---------------------------------------------------------------------
            self.list_section(ui, cx, data.as_ref(), loading);
        });
    }
}

impl LicensesPage {
    fn start_generate(&mut self, ctx: &egui::Context, cx: &mut Ctx, count: usize, sheet: bool) {
        let api = cx.api.clone();
        let days = self.period.days();
        self.generated = None;
        self.busy = Some(if sheet { Busy::Sheet } else { Busy::Codes });
        self.generate.start(ctx, move || {
            let body = if sheet {
                json!({ "count": count, "durationDays": days, "description": "Arkusz PDF do druku" })
            } else {
                json!({ "count": count, "durationDays": days })
            };
            let resp: Value = api.post("/api/admin/licenses", &body)?;
            let codes = parse_codes(&resp)?;
            let mut g = Generated { codes, pdf: None, pdf_name: String::new(), saved: None, pdf_error: None };
            if sheet {
                match pdf::license_sheet_pdf(&g.codes, days) {
                    Ok(bytes) => {
                        let name = format!("kalkmate-licencje-{}szt-{}.pdf", g.codes.len(), chrono::Local::now().format("%Y-%m-%d"));
                        match desktop::save_dialog(&name, "PDF", &["pdf"], &bytes) {
                            Ok(path) => g.saved = path,
                            Err(e) => g.pdf_error = Some(e),
                        }
                        g.pdf_name = name;
                        g.pdf = Some(Arc::new(bytes));
                    }
                    Err(e) => g.pdf_error = Some(e),
                }
            }
            Ok(g)
        });
    }

    fn list_section(
        &mut self,
        ui: &mut egui::Ui,
        cx: &mut Ctx,
        data: Option<&ListData>,
        loading: bool,
    ) {
        let p = pal(ui);
        if let Some(err) = self.list.error().map(str::to_string)
            && ui::error_retry(ui, &err)
        {
            self.list.invalidate();
        }
        ui::section(
            ui,
            "Lista licencji",
            |ui| {
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            },
            |ui| {
                let (c_total, c_used, c_unused) = data
                    .map(|d| (d.counts_total, d.counts_used, d.counts_unused))
                    .unwrap_or_default();
                let l_all = format!("Wszystkie ({c_total})");
                let l_unused = format!("Dostępne ({c_unused})");
                let l_used = format!("Użyte ({c_used})");
                ui.horizontal_wrapped(|ui| {
                    if ui::tabs(
                        ui,
                        &mut self.filter,
                        &[
                            (Filter::All, &l_all),
                            (Filter::Unused, &l_unused),
                            (Filter::Used, &l_used),
                        ],
                    ) {
                        self.page = 0;
                    }
                    if ui::search(
                        ui,
                        &mut self.search,
                        "Szukaj: kod, opis albo e-mail użytkownika…",
                        340.0,
                    ) {
                        self.search_edit = Some(Instant::now());
                    }
                });
                ui.add_space(4.0);

                let Some(d) = data else {
                    if loading {
                        ui::spinner_row(ui, "Ładowanie licencji…");
                    }
                    return;
                };
                if d.rows.is_empty() {
                    let msg = if self.query.is_empty() {
                        "Brak licencji w tej kategorii"
                    } else {
                        "Nic nie znaleziono"
                    };
                    ui::empty(ui, icons::KEY, msg, "");
                    return;
                }
                ui::table(ui, "licenses")
                    .column(egui_extras::Column::exact(190.0))
                    .column(egui_extras::Column::exact(100.0))
                    .column(egui_extras::Column::exact(80.0))
                    .column(egui_extras::Column::exact(150.0))
                    .column(egui_extras::Column::remainder().at_least(220.0))
                    .column(egui_extras::Column::exact(44.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Kod"));
                        h.col(|ui| ui::th(ui, "Status"));
                        h.col(|ui| ui::th(ui, "Okres"));
                        h.col(|ui| ui::th(ui, "Utworzona"));
                        h.col(|ui| ui::th(ui, "Użyta przez"));
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, d.rows.len(), |mut row| {
                            let r = &d.rows[row.index()];
                            row.col(|ui| {
                                let resp = ui.label(theme::mono(&r.code).color(p.text));
                                if !r.description.is_empty() {
                                    resp.on_hover_text(&r.description);
                                }
                            });
                            row.col(|ui| {
                                if r.used {
                                    ui::badge(ui, "Użyta", Tone::Success);
                                } else {
                                    ui::badge(ui, "Dostępna", Tone::Accent);
                                }
                            });
                            row.col(|ui| {
                                ui.label(
                                    RichText::new(format!("{} dni", r.duration_days))
                                        .color(p.text_muted),
                                );
                            });
                            row.col(|ui| {
                                ui.label(
                                    RichText::new(fmt::datetime(&r.created_at)).color(p.text_muted),
                                );
                            });
                            row.col(|ui| {
                                if r.used {
                                    let who = if r.used_by.is_empty() {
                                        "—".to_string()
                                    } else {
                                        r.used_by.clone()
                                    };
                                    ui.add(
                                        egui::Label::new(RichText::new(who).color(p.text))
                                            .truncate(),
                                    );
                                    ui::faint(ui, fmt::date(&r.used_at));
                                } else {
                                    ui::faint(ui, "—");
                                }
                            });
                            row.col(|ui| {
                                if ui::icon_button(ui, icons::COPY, "Kopiuj kod").clicked() {
                                    ui.ctx().copy_text(r.code.clone());
                                    cx.toasts.success(format!("Skopiowano: {}", r.code));
                                }
                            });
                        });
                    });

                // Stronicowanie
                if d.total > PAGE_SIZE {
                    let pages = ((d.total + PAGE_SIZE - 1) / PAGE_SIZE).max(1);
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        let from = self.page * PAGE_SIZE + 1;
                        let to = ((self.page + 1) * PAGE_SIZE).min(d.total);
                        ui::muted(ui, format!("{from}–{to} z {}", fmt::int(d.total)));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui
                                .add_enabled_ui(self.page < pages - 1 && !loading, |ui| {
                                    ui::button(ui, icons::CARET_RIGHT, "Następna")
                                })
                                .inner
                                .clicked()
                            {
                                self.page += 1;
                            }
                            ui::muted(ui, format!("{} / {pages}", self.page + 1));
                            if ui
                                .add_enabled_ui(self.page > 0 && !loading, |ui| {
                                    ui::button(ui, icons::CARET_LEFT, "Poprzednia")
                                })
                                .inner
                                .clicked()
                            {
                                self.page -= 1;
                            }
                        });
                    });
                }
            },
        );
    }
}
