//! Magazyn: części (BOM) → „ile kalkulatorów możesz złożyć”, gotowe do sprzedaży,
//! planowanie zakupów i dziennik ruchów.
//! API: GET/POST/PATCH/DELETE /api/admin/inventory, POST /api/admin/inventory/build,
//! GET /api/admin/inventory/movements.
//! Pozycja `kalkmate-v1-stock` = gotowe kalkulatory (stan pokazywany w sklepie).
//! Matematyka BOM: `bom.rs`.

use kalkmate_core::egui::{self, Align, Layout, RichText};
use kalkmate_core::serde_json::{Value, json};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{Action, Ctx, Page, Remote, Route, Tone, enc, fmt, icons, ui};

use crate::bom::{self, Line};
use crate::common::{bool_of, i64_of, opt_str, str_of};

const STOCK_ID: &str = "kalkmate-v1-stock";
const ROW_H: f32 = ui::ROW_HEIGHT + 8.0;

#[derive(Clone)]
struct Item {
    id: String,
    name: String,
    count: i64,
    notes: String,
    /// "component" | "product" | "other"
    kind: String,
    per_unit: i64,
    required: bool,
    min_alert: Option<i64>,
}

impl Item {
    fn is_part(&self) -> bool {
        self.kind == "component" && self.id != STOCK_ID
    }
    fn low(&self) -> bool {
        self.min_alert.is_some_and(|m| self.count <= m)
    }
    fn line(&self) -> Line {
        Line { id: self.id.clone(), name: self.name.clone(), count: self.count, per_unit: self.per_unit.max(1) }
    }
}

#[derive(Clone, Default)]
struct Data {
    items: Vec<Item>,
}

impl Data {
    fn stock(&self) -> Option<&Item> {
        self.items.iter().find(|i| i.id == STOCK_ID)
    }
    fn parts(&self) -> Vec<&Item> {
        self.items.iter().filter(|i| i.is_part()).collect()
    }
    fn others(&self) -> Vec<&Item> {
        self.items.iter().filter(|i| !i.is_part() && i.id != STOCK_ID).collect()
    }
    /// Części liczące się do „ile można złożyć”.
    fn lines(&self) -> Vec<Line> {
        self.items.iter().filter(|i| i.is_part() && i.required).map(Item::line).collect()
    }
}

fn parse(v: Value) -> Data {
    let items = v
        .get("items")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|i| Item {
                    id: str_of(i, "id"),
                    name: str_of(i, "name"),
                    count: i64_of(i, "count"),
                    notes: opt_str(i, "notes").unwrap_or_default(),
                    kind: match str_of(i, "kind").as_str() {
                        "" => "other".to_string(),
                        k => k.to_string(),
                    },
                    per_unit: i64_of(i, "perUnit").max(1),
                    required: bool_of(i, "required"),
                    min_alert: match i.get("minAlert") {
                        Some(Value::Null) | None => None,
                        Some(_) => Some(i64_of(i, "minAlert")),
                    },
                })
                .collect()
        })
        .unwrap_or_default();
    Data { items }
}

#[derive(Clone)]
struct Movement {
    at: Value,
    item: String,
    delta: i64,
    after: i64,
    reason: String,
    actor: String,
    note: String,
}

fn parse_moves(v: Value) -> Vec<Movement> {
    v.get("movements")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|m| Movement {
                    at: m.get("createdAt").cloned().unwrap_or(Value::Null),
                    item: str_of(m, "itemName"),
                    delta: i64_of(m, "delta"),
                    after: i64_of(m, "countAfter"),
                    reason: str_of(m, "reason"),
                    actor: str_of(m, "actor"),
                    note: opt_str(m, "note").unwrap_or_default(),
                })
                .collect()
        })
        .unwrap_or_default()
}

enum Pending {
    Delta(String, i64),
    Edit(Item),
    Delete(Item),
    OpenAdd,
    OpenBuild,
}

/// Okno dodawania / edycji pozycji.
#[derive(Default)]
struct Editor {
    open: bool,
    /// `None` = nowa pozycja.
    id: Option<String>,
    name: String,
    part: bool,
    count: String,
    per_unit: String,
    required: bool,
    min_alert: String,
    notes: String,
    err: String,
}

/// Okno „Złożono…”.
#[derive(Default)]
struct BuildDlg {
    open: bool,
    qty: String,
    err: String,
}

pub struct InventoryPage {
    data: Remote<Data>,
    /// Ilu klientów czeka na „Powiadom mnie” (GET /api/admin/stock-notify).
    notify: Remote<i64>,
    moves: Remote<Vec<Movement>>,
    act: Action<Value>,
    act_msg: String,
    busy_id: Option<String>,
    save: Action<Value>,
    build: Action<Value>,
    confirm: ui::Confirm,
    editor: Editor,
    build_dlg: BuildDlg,
    plan_target: String,
    log_open: bool,
}

impl Default for InventoryPage {
    fn default() -> Self {
        Self {
            data: Remote::default(),
            notify: Remote::default(),
            moves: Remote::default(),
            act: Action::default(),
            act_msg: String::new(),
            busy_id: None,
            save: Action::default(),
            build: Action::default(),
            confirm: ui::Confirm::default(),
            editor: Editor::default(),
            build_dlg: BuildDlg::default(),
            plan_target: "20".into(),
            log_open: false,
        }
    }
}

impl InventoryPage {
    fn reload(&mut self) {
        self.data.invalidate();
        self.notify.invalidate();
        self.moves.invalidate();
    }
}

impl Page for InventoryPage {
    fn on_enter(&mut self, _route: &Route) {
        self.reload();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.data.needs_load() {
            let api = cx.api.clone();
            self.data.request(ui.ctx(), move || api.get::<Value>("/api/admin/inventory").map(parse));
        }
        if self.notify.needs_load() {
            let api = cx.api.clone();
            self.notify.request(ui.ctx(), move || {
                api.get::<Value>("/api/admin/stock-notify").map(|v| i64_of(&v, "total"))
            });
        }
        if self.moves.needs_load() {
            let api = cx.api.clone();
            self.moves.request(ui.ctx(), move || {
                api.get::<Value>("/api/admin/inventory/movements?limit=30").map(parse_moves)
            });
        }
        if let Some(e) = self.data.poll_error() {
            cx.toasts.error(format!("Nie udało się pobrać magazynu: {e}"));
        }
        let _ = self.moves.poll_error();
        let _ = self.notify.poll_error();

        if let Some(res) = self.save.poll() {
            match res {
                Ok(_) => {
                    cx.toasts.success(format!("Zapisano: {}", self.editor.name.trim()));
                    self.editor = Editor::default();
                    self.reload();
                }
                Err(e) => self.editor.err = e.to_string(),
            }
        }
        if let Some(res) = self.build.poll() {
            match res {
                Ok(v) => {
                    let built = i64_of(&v, "built");
                    let stock = i64_of(&v, "stock");
                    cx.toasts.success(format!(
                        "Złożono {} — gotowe do sprzedaży: {} szt.",
                        bom::kalkulatorow(built),
                        fmt::int(stock)
                    ));
                    self.build_dlg = BuildDlg::default();
                    self.reload();
                }
                Err(e) => {
                    self.build_dlg.err = e.to_string();
                    self.reload();
                }
            }
        }
        if let Some(res) = self.act.poll() {
            self.busy_id = None;
            match res {
                Ok(_) => {
                    let msg = std::mem::take(&mut self.act_msg);
                    if !msg.is_empty() {
                        cx.toasts.success(msg);
                    }
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
            self.reload();
        }
        if self.confirm.show(ui.ctx()) == Some(true) {
            let id = self.confirm.tag.clone();
            let api = cx.api.clone();
            self.busy_id = Some(id.clone());
            self.act_msg = "Pozycja usunięta".into();
            self.act.start(ui.ctx(), move || {
                api.delete::<Value>(&format!("/api/admin/inventory?id={}", enc(&id)))
            });
        }

        let loading = self.data.is_loading();
        let busy = self.act.is_running();
        let busy_id = self.busy_id.clone();
        let data = self.data.data().cloned();
        let moves = self.moves.data().cloned().unwrap_or_default();
        let mut pending: Option<Pending> = None;

        if let Some(d) = &data {
            self.show_editor(ui.ctx(), cx);
            self.show_build(ui.ctx(), cx, d);
        }

        ui::page(ui, |ui| {
            ui::page_header(ui, "Magazyn", "Części, gotowe kalkulatory i ile jeszcze złożysz", |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.reload();
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            if let Some(err) = self.data.error().map(str::to_string)
                && ui::error_retry(ui, &err)
            {
                self.reload();
            }

            let Some(d) = data else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie magazynu…"));
                }
                return;
            };

            self.top_card(ui, &d, busy, busy_id.as_deref(), &mut pending);
            low_stock_callout(ui, &d);
            self.parts_section(ui, &d, busy, busy_id.as_deref(), &mut pending);
            self.others_section(ui, &d, busy, busy_id.as_deref(), &mut pending);
            self.plan_section(ui, &d);
            self.log_section(ui, &moves);
        });

        match pending {
            Some(Pending::Delta(id, delta)) => {
                let api = cx.api.clone();
                self.busy_id = Some(id.clone());
                self.act_msg.clear();
                self.act.start(ui.ctx(), move || {
                    api.patch::<Value, _>(&format!("/api/admin/inventory?id={}", enc(&id)), &json!({ "delta": delta }))
                });
            }
            Some(Pending::Edit(it)) => {
                self.editor = Editor {
                    open: true,
                    id: Some(it.id.clone()),
                    name: it.name.clone(),
                    part: it.is_part(),
                    count: it.count.to_string(),
                    per_unit: it.per_unit.to_string(),
                    required: it.required,
                    min_alert: it.min_alert.map(|m| m.to_string()).unwrap_or_default(),
                    notes: it.notes.clone(),
                    err: String::new(),
                };
            }
            Some(Pending::OpenAdd) => {
                self.editor = Editor {
                    open: true,
                    part: true,
                    required: true,
                    per_unit: "1".into(),
                    count: "0".into(),
                    ..Editor::default()
                };
            }
            Some(Pending::OpenBuild) => {
                self.build_dlg = BuildDlg { open: true, qty: "1".into(), err: String::new() };
            }
            Some(Pending::Delete(it)) => {
                self.confirm.open(
                    "Usunąć pozycję z magazynu?",
                    &format!("„{}” zostanie usunięta z magazynu.", it.name),
                    "Usuń",
                    true,
                    it.id,
                );
            }
            None => {}
        }
    }
}

// --- górna karta -----------------------------------------------------------------------------

fn stepper(ui: &mut egui::Ui, it: &Item, color: egui::Color32, busy: bool, pending: &mut Option<Pending>) {
    ui.spacing_mut().item_spacing.x = 4.0;
    if ui
        .add_enabled_ui(!busy && it.count > 0, |ui| ui::icon_button(ui, icons::MINUS, "−1"))
        .inner
        .clicked()
    {
        *pending = Some(Pending::Delta(it.id.clone(), -1));
    }
    ui.add_sized(
        [44.0, 24.0],
        egui::Label::new(theme::mono(fmt::int(it.count)).size(18.0).color(color)),
    );
    if ui.add_enabled_ui(!busy, |ui| ui::icon_button(ui, icons::PLUS, "+1")).inner.clicked() {
        *pending = Some(Pending::Delta(it.id.clone(), 1));
    }
}

impl InventoryPage {
    fn top_card(
        &mut self,
        ui: &mut egui::Ui,
        d: &Data,
        busy: bool,
        busy_id: Option<&str>,
        pending: &mut Option<Pending>,
    ) {
        let p = pal(ui);
        let b = bom::buildable(&d.lines());
        let waiting = self.notify.data().copied().unwrap_or(0);
        ui::card(ui, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 6.0;
                    ui.label(theme::label("Możesz złożyć").color(p.text_muted));
                    let tone = if b.required == 0 || b.count == 0 { p.warning } else { p.text };
                    ui.label(RichText::new(bom::kalkulatorow(b.count)).text_style(theme::ts_stat()).color(tone));
                    ui.label(theme::small(bottleneck_note(&b)).color(p.text_muted));
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.add_enabled_ui(b.required > 0, |ui| {
                        if ui::button_primary(ui, icons::HAMMER, "Złożono…").clicked() {
                            *pending = Some(Pending::OpenBuild);
                        }
                    });
                    ui.add_space(28.0);
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 6.0;
                        ui.label(theme::label("Gotowe do sprzedaży").color(p.text_muted));
                        match d.stock() {
                            Some(st) => {
                                let row_busy = busy && busy_id == Some(STOCK_ID);
                                ui.horizontal(|ui| {
                                    stepper(ui, st, p.text, row_busy, pending);
                                    ui.label(RichText::new("szt.").color(p.text_muted));
                                });
                            }
                            None => {
                                ui.label(RichText::new("—").text_style(theme::ts_stat()).color(p.text_faint));
                            }
                        }
                        ui.label(theme::small("widoczne w sklepie jako „dostępne”").color(p.text_faint));
                        if waiting > 0 {
                            ui.label(
                                theme::small(format!("Czeka na powiadomienie: {}", fmt::int(waiting)))
                                    .color(p.warning),
                            );
                        }
                    });
                });
            });
        });
    }
}

fn bottleneck_note(b: &bom::Buildable) -> String {
    let Some(first) = b.limiting.first() else {
        return "Zaznacz części wymagane do złożenia kalkulatora (Dodaj pozycję → Wymagana).".into();
    };
    let more = match b.limiting.len() {
        1 => String::new(),
        n => format!(" i {} inne", n - 1),
    };
    if b.count == 0 {
        format!(
            "Brakuje: {}{more} — masz {}, na 1 kalkulator idzie {}.",
            first.name,
            first.count,
            first.per_unit
        )
    } else {
        format!(
            "Ogranicza: {}{more} — masz {}, na 1 kalkulator idzie {}.",
            first.name, first.count, first.per_unit
        )
    }
}

fn low_stock_callout(ui: &mut egui::Ui, d: &Data) {
    let low: Vec<String> = d
        .parts()
        .iter()
        .filter(|i| i.low())
        .map(|i| format!("{} ({} / próg {})", i.name, i.count, i.min_alert.unwrap_or(0)))
        .collect();
    if !low.is_empty() {
        ui::callout(ui, Tone::Warning, &format!("Niski stan: {}", low.join(", ")));
    }
}

// --- części ------------------------------------------------------------------------------------

impl InventoryPage {
    fn parts_section(
        &mut self,
        ui: &mut egui::Ui,
        d: &Data,
        busy: bool,
        busy_id: Option<&str>,
        pending: &mut Option<Pending>,
    ) {
        let p = pal(ui);
        let parts = d.parts();
        let b = bom::buildable(&d.lines());
        let title = format!("Części ({})", parts.len());
        let mut add_clicked = false;
        ui::section(
            ui,
            &title,
            |ui| {
                add_clicked = ui::button(ui, icons::PLUS, "Dodaj pozycję").clicked();
                ui::icon_button(
                    ui,
                    icons::INFO,
                    "Jeden kalkulator = „na sztukę” każdej części oznaczonej jako wymagana. „Wystarczy na” = stan ÷ na sztukę. Stan ≤ próg jest podświetlony.",
                );
            },
            |ui| {
                if parts.is_empty() {
                    ui::empty(ui, icons::PACKAGE, "Brak części", "Dodaj pierwszą część kalkulatora.");
                    return;
                }
                ui::table(ui, "inv_parts")
                    .column(egui_extras::Column::remainder().at_least(240.0).clip(true))
                    .column(egui_extras::Column::exact(150.0))
                    .column(egui_extras::Column::exact(90.0))
                    .column(egui_extras::Column::exact(120.0))
                    .column(egui_extras::Column::exact(70.0))
                    .column(egui_extras::Column::exact(76.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Część"));
                        h.col(|ui| ui::th(ui, "Na stanie"));
                        h.col(|ui| ui::th(ui, "Na sztukę"));
                        h.col(|ui| ui::th(ui, "Wystarczy na"));
                        h.col(|ui| ui::th(ui, "Próg"));
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ROW_H, parts.len(), |mut row| {
                            let it = parts[row.index()];
                            let busy_row = busy && busy_id == Some(it.id.as_str());
                            let limiting = it.required && b.required > 0 && b.limiting.iter().any(|l| l.id == it.id);
                            row.col(|ui| {
                                ui.vertical(|ui| {
                                    ui.spacing_mut().item_spacing.y = 1.0;
                                    ui.horizontal(|ui| {
                                        ui.add(egui::Label::new(theme::strong(&it.name).color(p.text)).truncate());
                                        if it.required {
                                            ui::badge(ui, "Wymagana", Tone::Info);
                                        } else {
                                            ui::badge(ui, "Opcjonalna", Tone::Neutral);
                                        }
                                        if limiting {
                                            ui::badge(ui, "Ogranicza", Tone::Warning);
                                        }
                                    });
                                    if !it.notes.is_empty() {
                                        ui.add(egui::Label::new(theme::small(&it.notes).color(p.text_faint)).truncate());
                                    }
                                });
                            });
                            row.col(|ui| {
                                let color = if it.low() { p.warning } else { p.text };
                                stepper(ui, it, color, busy_row, pending);
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(format!("× {}", it.per_unit)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                if it.required {
                                    let color = if limiting { p.warning } else { p.text };
                                    ui.label(
                                        theme::mono(format!("{} kalk.", fmt::int(it.count.max(0) / it.per_unit.max(1))))
                                            .color(color),
                                    );
                                } else {
                                    ui::faint(ui, "—");
                                }
                            });
                            row.col(|ui| match it.min_alert {
                                Some(m) => {
                                    let c = if it.low() { p.warning } else { p.text_muted };
                                    ui.label(theme::mono(m.to_string()).color(c));
                                }
                                None => {
                                    ui::faint(ui, "—");
                                }
                            });
                            row.col(|ui| {
                                ui.add_enabled_ui(!busy_row, |ui| {
                                    if ui::icon_button(ui, icons::PENCIL_SIMPLE, "Edytuj").clicked() {
                                        *pending = Some(Pending::Edit(it.clone()));
                                    }
                                    if ui::icon_button(ui, icons::TRASH, "Usuń pozycję").clicked() {
                                        *pending = Some(Pending::Delete(it.clone()));
                                    }
                                });
                            });
                        });
                    });
            },
        );
        if add_clicked {
            *pending = Some(Pending::OpenAdd);
        }
    }

    fn others_section(
        &mut self,
        ui: &mut egui::Ui,
        d: &Data,
        busy: bool,
        busy_id: Option<&str>,
        pending: &mut Option<Pending>,
    ) {
        let others = d.others();
        if others.is_empty() {
            return;
        }
        let p = pal(ui);
        let title = format!("Inne ({})", others.len());
        ui::section(
            ui,
            &title,
            |ui| {
                ui::faint(ui, "poza listą części kalkulatora");
            },
            |ui| {
                ui::table(ui, "inv_others")
                    .column(egui_extras::Column::remainder().at_least(240.0).clip(true))
                    .column(egui_extras::Column::exact(150.0))
                    .column(egui_extras::Column::exact(76.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Pozycja"));
                        h.col(|ui| ui::th(ui, "Na stanie"));
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, others.len(), |mut row| {
                            let it = others[row.index()];
                            let busy_row = busy && busy_id == Some(it.id.as_str());
                            row.col(|ui| {
                                let r = ui.add(egui::Label::new(theme::strong(&it.name).color(p.text)).truncate());
                                if !it.notes.is_empty() {
                                    r.on_hover_text(&it.notes);
                                }
                            });
                            row.col(|ui| stepper(ui, it, p.text, busy_row, pending));
                            row.col(|ui| {
                                ui.add_enabled_ui(!busy_row, |ui| {
                                    if ui::icon_button(ui, icons::PENCIL_SIMPLE, "Edytuj").clicked() {
                                        *pending = Some(Pending::Edit(it.clone()));
                                    }
                                    if ui::icon_button(ui, icons::TRASH, "Usuń pozycję").clicked() {
                                        *pending = Some(Pending::Delete(it.clone()));
                                    }
                                });
                            });
                        });
                    });
            },
        );
    }

    // --- planowanie ------------------------------------------------------------------------

    fn plan_section(&mut self, ui: &mut egui::Ui, d: &Data) {
        let p = pal(ui);
        let lines = d.lines();
        ui::section(
            ui,
            "Planowanie",
            |_| {},
            |ui| {
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = 12.0;
                    ui::field(ui, "Chcę mieć razem (sztuk)", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut self.plan_target).desired_width(90.0));
                    });
                    ui.add_space(4.0);
                    ui::muted(ui, "Pokażę, czego brakuje do złożenia tylu kalkulatorów z obecnych części.");
                });
                if lines.is_empty() {
                    ui::callout(ui, Tone::Info, "Brak części oznaczonych jako wymagane — nie ma z czego liczyć.");
                    return;
                }
                let Some(target) = self.plan_target.trim().parse::<i64>().ok().filter(|n| (0..=100_000).contains(n))
                else {
                    ui::callout(ui, Tone::Warning, "Wpisz liczbę sztuk (0–100 000).");
                    return;
                };
                let miss = bom::shortages(&lines, target);
                if miss.is_empty() {
                    ui::callout(
                        ui,
                        Tone::Success,
                        &format!("Masz komplet części na {}.", bom::kalkulatorow(target)),
                    );
                    return;
                }
                let list = miss.iter().map(|m| format!("{} × {}", m.missing, m.name)).collect::<Vec<_>>().join(", ");
                ui.horizontal(|ui| {
                    ui.label(theme::strong(format!("Brakuje na {}:", bom::kalkulatorow(target))).color(p.text));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if ui::button(ui, icons::COPY, "Kopiuj listę").clicked() {
                            ui.ctx().copy_text(format!("Brakuje na {target} szt.: {list}"));
                        }
                    });
                });
                egui::Grid::new("inv_plan").num_columns(4).spacing([28.0, 8.0]).striped(true).show(ui, |ui| {
                    for h in ["Część", "Masz", "Potrzeba", "Brakuje"] {
                        ui::th(ui, h);
                    }
                    ui.end_row();
                    for m in &miss {
                        ui.label(RichText::new(&m.name).color(p.text));
                        ui.label(theme::mono(fmt::int(m.have)).color(p.text_muted));
                        ui.label(theme::mono(fmt::int(m.need)).color(p.text_muted));
                        ui.label(theme::mono(format!("+{}", fmt::int(m.missing))).color(p.danger));
                        ui.end_row();
                    }
                });
            },
        );
    }

    // --- dziennik --------------------------------------------------------------------------

    fn log_section(&mut self, ui: &mut egui::Ui, moves: &[Movement]) {
        let p = pal(ui);
        let open = self.log_open;
        ui::section(
            ui,
            "Dziennik ruchów",
            |ui| {
                let (icon, text) = if open {
                    (icons::CARET_UP, "Ukryj")
                } else {
                    (icons::CARET_DOWN, "Pokaż ostatnie 30")
                };
                if ui::button_ghost(ui, icon, text).clicked() {
                    self.log_open = !self.log_open;
                }
            },
            |ui| {
                if !open {
                    return;
                }
                if moves.is_empty() {
                    ui::empty(ui, icons::CLIPBOARD_TEXT, "Brak ruchów", "Zmiany stanów pojawią się tutaj.");
                    return;
                }
                ui::table(ui, "inv_log")
                    .column(egui_extras::Column::exact(130.0))
                    .column(egui_extras::Column::remainder().at_least(200.0).clip(true))
                    .column(egui_extras::Column::exact(70.0))
                    .column(egui_extras::Column::exact(70.0))
                    .column(egui_extras::Column::exact(90.0))
                    .column(egui_extras::Column::exact(150.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Kiedy"));
                        h.col(|ui| ui::th(ui, "Pozycja"));
                        h.col(|ui| ui::th(ui, "Zmiana"));
                        h.col(|ui| ui::th(ui, "Stan po"));
                        h.col(|ui| ui::th(ui, "Powód"));
                        h.col(|ui| ui::th(ui, "Kto"));
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT - 6.0, moves.len(), |mut row| {
                            let m = &moves[row.index()];
                            row.col(|ui| {
                                ui::faint(ui, fmt::datetime(&m.at));
                            });
                            row.col(|ui| {
                                let r = ui.add(egui::Label::new(RichText::new(&m.item).color(p.text)).truncate());
                                if !m.note.is_empty() {
                                    r.on_hover_text(&m.note);
                                }
                            });
                            row.col(|ui| {
                                let c = if m.delta >= 0 { p.success } else { p.danger };
                                ui.label(theme::mono(format!("{:+}", m.delta)).color(c));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(fmt::int(m.after)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                let (t, tone) = match m.reason.as_str() {
                                    "build" => ("Złożono", Tone::Success),
                                    "edit" => ("Edycja", Tone::Info),
                                    _ => ("Ręcznie", Tone::Neutral),
                                };
                                ui::badge(ui, t, tone);
                            });
                            row.col(|ui| {
                                ui::faint(ui, actor_label(&m.actor));
                            });
                        });
                    });
            },
        );
    }
}

fn actor_label(actor: &str) -> String {
    if actor.is_empty() || actor == "owner" {
        "właściciel".into()
    } else {
        let short: String = actor.chars().take(8).collect();
        format!("moderator {short}")
    }
}

// --- okna ---------------------------------------------------------------------------------------

impl InventoryPage {
    fn show_editor(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        if !self.editor.open {
            return;
        }
        let saving = self.save.is_running();
        let adding = self.editor.id.is_none();
        let mut submit = false;
        let mut cancel = false;
        let modal = egui::Modal::new(egui::Id::unique("inv_editor")).show(ctx, |ui| {
            ui.set_width(480.0);
            let p = pal(ui);
            ui.spacing_mut().item_spacing.y = 12.0;
            ui.label(theme::h2(if adding { "Nowa pozycja" } else { "Edytuj pozycję" }).color(p.text));
            let e = &mut self.editor;
            ui::field(ui, "Nazwa", |ui| {
                ui.add(
                    egui::TextEdit::singleline(&mut e.name)
                        .hint_text("np. Obudowa, Kabel FFC, Śrubki M2")
                        .desired_width(f32::INFINITY),
                );
            });
            ui::field(ui, "Rodzaj", |ui| {
                ui::tabs(ui, &mut e.part, &[(true, "Część kalkulatora"), (false, "Inne")]);
            });
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 16.0;
                ui::field(ui, "Na stanie (szt.)", |ui| {
                    ui.add(egui::TextEdit::singleline(&mut e.count).desired_width(110.0));
                });
                if e.part {
                    ui::field(ui, "Na 1 kalkulator", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut e.per_unit).desired_width(110.0));
                    });
                    ui::field(ui, "Próg alarmu (opcj.)", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut e.min_alert).hint_text("brak").desired_width(110.0));
                    });
                }
            });
            if e.part {
                ui.checkbox(&mut e.required, "Wymagana do złożenia kalkulatora (liczy się do „możesz złożyć”)");
            }
            ui::field(ui, "Notatki (opcjonalne)", |ui| {
                ui.add(egui::TextEdit::singleline(&mut e.notes).desired_width(f32::INFINITY));
            });
            if !e.err.is_empty() {
                ui::callout(ui, Tone::Danger, &e.err);
            }
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let label = match (saving, adding) {
                    (true, _) => "Zapisywanie…",
                    (false, true) => "Dodaj",
                    (false, false) => "Zapisz",
                };
                if ui.add_enabled_ui(!saving, |ui| ui::button_primary(ui, "", label)).inner.clicked() {
                    submit = true;
                }
                if ui::button(ui, "", "Anuluj").clicked() {
                    cancel = true;
                }
            });
        });
        if cancel || (modal.should_close() && !saving) {
            self.editor = Editor::default();
            return;
        }
        if !submit {
            return;
        }
        let e = &mut self.editor;
        let name = e.name.trim().to_string();
        let count = parse_num(&e.count, 0, 0);
        let per_unit = parse_num(&e.per_unit, 1, 1);
        let min_alert = match e.min_alert.trim() {
            "" => Ok(None),
            s => s.parse::<i64>().ok().filter(|n| *n >= 0).map(Some).ok_or(()),
        };
        e.err.clear();
        if name.is_empty() {
            e.err = "Podaj nazwę pozycji.".into();
        } else if count.is_none() {
            e.err = "Stan musi być liczbą całkowitą ≥ 0.".into();
        } else if e.part && per_unit.is_none() {
            e.err = "„Na 1 kalkulator” musi być liczbą całkowitą ≥ 1.".into();
        } else if e.part && min_alert.is_err() {
            e.err = "Próg musi być liczbą całkowitą ≥ 0 albo pusty.".into();
        } else {
            let api = cx.api.clone();
            let mut body = json!({
                "name": name,
                "count": count.unwrap_or(0),
                "notes": e.notes.trim(),
                "kind": if e.part { "component" } else { "other" },
            });
            if e.part {
                body["perUnit"] = json!(per_unit.unwrap_or(1));
                body["required"] = json!(e.required);
                body["minAlert"] = json!(min_alert.unwrap_or(None));
            }
            match e.id.clone() {
                None => self.save.start(ctx, move || api.post::<Value, _>("/api/admin/inventory", &body)),
                Some(id) => self.save.start(ctx, move || {
                    api.patch::<Value, _>(&format!("/api/admin/inventory?id={}", enc(&id)), &body)
                }),
            }
        }
    }

    fn show_build(&mut self, ctx: &egui::Context, cx: &mut Ctx, d: &Data) {
        if !self.build_dlg.open {
            return;
        }
        let running = self.build.is_running();
        let lines = d.lines();
        let b = bom::buildable(&lines);
        let qty = self.build_dlg.qty.trim().parse::<i64>().ok().filter(|n| (1..=10_000).contains(n));
        let stock = d.stock().map(|s| s.count).unwrap_or(0);
        let mut confirm = false;
        let mut cancel = false;
        let modal = egui::Modal::new(egui::Id::unique("inv_build")).show(ctx, |ui| {
            ui.set_width(520.0);
            let p = pal(ui);
            ui.spacing_mut().item_spacing.y = 12.0;
            ui.label(theme::h2("Złożono kalkulatory").color(p.text));
            ui::muted(ui, "Części zostaną odjęte od stanu, a gotowe kalkulatory dopisane do sklepu — jedną operacją.");
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 12.0;
                ui::field(ui, "Ile sztuk złożyłeś?", |ui| {
                    ui.add(egui::TextEdit::singleline(&mut self.build_dlg.qty).desired_width(110.0));
                });
                ui::field(ui, " ", |ui| {
                    if b.count > 0 && ui::button_ghost(ui, "", &format!("Maks. ({})", b.count)).clicked() {
                        self.build_dlg.qty = b.count.to_string();
                    }
                });
            });
            match qty {
                None => {
                    ui::callout(ui, Tone::Warning, "Wpisz liczbę całkowitą od 1 do 10 000.");
                }
                Some(n) => {
                    egui::Grid::new("inv_build_preview").num_columns(3).spacing([28.0, 8.0]).striped(true).show(
                        ui,
                        |ui| {
                            for h in ["Część", "Zejdzie", "Zostanie"] {
                                ui::th(ui, h);
                            }
                            ui.end_row();
                            for l in &lines {
                                let need = n * l.per_unit;
                                let after = l.count - need;
                                let c = if after < 0 { p.danger } else { p.text_muted };
                                ui.label(RichText::new(&l.name).color(p.text));
                                ui.label(theme::mono(format!("−{}", fmt::int(need))).color(p.text_muted));
                                ui.label(theme::mono(fmt::int(after)).color(c));
                                ui.end_row();
                            }
                            ui.label(RichText::new("Gotowe do sprzedaży").color(p.text));
                            ui.label(theme::mono(format!("+{}", fmt::int(n))).color(p.success));
                            ui.label(theme::mono(fmt::int(stock + n)).color(p.text_muted));
                            ui.end_row();
                        },
                    );
                    if let Some(l) = lines.iter().find(|l| l.count < n * l.per_unit) {
                        ui::callout(
                            ui,
                            Tone::Danger,
                            &format!("Za mało części: {} — brakuje {}.", l.name, n * l.per_unit - l.count),
                        );
                    }
                }
            }
            if !self.build_dlg.err.is_empty() {
                ui::callout(ui, Tone::Danger, &self.build_dlg.err);
            }
            let ok = qty.is_some_and(|n| !lines.is_empty() && lines.iter().all(|l| l.count >= n * l.per_unit));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let label = if running { "Zapisywanie…" } else { "Zatwierdź" };
                if ui.add_enabled_ui(ok && !running, |ui| ui::button_primary(ui, icons::CHECK, label)).inner.clicked() {
                    confirm = true;
                }
                if ui::button(ui, "", "Anuluj").clicked() {
                    cancel = true;
                }
            });
        });
        if cancel || (modal.should_close() && !running) {
            self.build_dlg = BuildDlg::default();
        } else if confirm && let Some(n) = qty {
            self.build_dlg.err.clear();
            let api = cx.api.clone();
            self.build.start(ctx, move || {
                api.post::<Value, _>("/api/admin/inventory/build", &json!({ "quantity": n }))
            });
        }
    }
}

/// Pusty tekst = `empty`, inaczej liczba całkowita ≥ `min`.
fn parse_num(s: &str, empty: i64, min: i64) -> Option<i64> {
    match s.trim() {
        "" => Some(empty),
        t => t.parse::<i64>().ok().filter(|n| *n >= min),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_items_with_bom_fields() {
        let d = parse(json!({"items": [
            {"id": "czesc-kamera", "name": "Kamera", "count": 3, "kind": "component", "perUnit": 2, "required": true, "minAlert": 5},
            {"id": STOCK_ID, "name": "stock", "count": 4, "kind": "product", "perUnit": 1, "required": false, "minAlert": null},
            {"id": "x", "name": "Inne", "count": 1, "notes": null}
        ]}));
        assert_eq!(d.parts().len(), 1);
        assert_eq!(d.stock().map(|s| s.count), Some(4));
        assert_eq!(d.others().len(), 1);
        let lines = d.lines();
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].per_unit, 2);
        assert!(d.parts()[0].low());
        assert_eq!(bom::buildable(&lines).count, 1);
    }

    #[test]
    fn number_parsing() {
        assert_eq!(parse_num("", 1, 1), Some(1));
        assert_eq!(parse_num(" 7 ", 0, 0), Some(7));
        assert_eq!(parse_num("0", 1, 1), None);
        assert_eq!(parse_num("-2", 0, 0), None);
        assert_eq!(parse_num("x", 0, 0), None);
    }

    #[test]
    fn actor_labels() {
        assert_eq!(actor_label("owner"), "właściciel");
        assert_eq!(actor_label("abcdef123456"), "moderator abcdef12");
    }
}
