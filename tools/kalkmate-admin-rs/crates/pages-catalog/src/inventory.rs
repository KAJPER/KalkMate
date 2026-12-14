//! Magazyn: lista pozycji, +/-1, edycja w wierszu, dodawanie, usuwanie.
//! API: GET/POST/PATCH/DELETE /api/admin/inventory
//! (pozycja `kalkmate-v1-stock` to stan pokazywany na stronie głównej — /api/admin/stock).

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{Value, json};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{Action, Ctx, Page, Remote, Route, Tone, enc, fmt, icons, ui};

use crate::common::{i64_of, opt_str, str_of};

const LOW_STOCK: i64 = 5;
const STOCK_ID: &str = "kalkmate-v1-stock";

#[derive(Clone)]
struct Item {
    id: String,
    name: String,
    count: i64,
    notes: String,
    updated: Value,
}

#[derive(Clone, Default)]
struct Data {
    items: Vec<Item>,
    total_items: i64,
    total_units: i64,
}

fn parse(v: Value) -> Data {
    let items: Vec<Item> = v
        .get("items")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|i| Item {
                    id: str_of(i, "id"),
                    name: str_of(i, "name"),
                    count: i64_of(i, "count"),
                    notes: opt_str(i, "notes").unwrap_or_default(),
                    updated: i.get("updatedAt").cloned().unwrap_or(Value::Null),
                })
                .collect()
        })
        .unwrap_or_default();
    let stats = v.get("stats").cloned().unwrap_or(Value::Null);
    let total_items = if stats.get("totalItems").is_some() {
        i64_of(&stats, "totalItems")
    } else {
        items.len() as i64
    };
    let total_units = if stats.get("totalUnits").is_some() {
        i64_of(&stats, "totalUnits")
    } else {
        items.iter().map(|i| i.count).sum()
    };
    Data {
        items,
        total_items,
        total_units,
    }
}

enum Pending {
    Delta(String, i64),
    StartEdit(Item),
    SaveEdit,
    CancelEdit,
    Delete(Item),
}

#[derive(Default)]
pub struct InventoryPage {
    data: Remote<Data>,
    act: Action<Value>,
    act_msg: String,
    busy_id: Option<String>,
    add: Action<Value>,
    confirm: ui::Confirm,
    // dodawanie
    new_name: String,
    new_count: String,
    new_notes: String,
    new_err: String,
    // edycja w wierszu
    editing: Option<String>,
    edit_name: String,
    edit_count: String,
    edit_notes: String,
}

impl Page for InventoryPage {
    fn on_enter(&mut self, _route: &Route) {
        self.data.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.data.needs_load() {
            let api = cx.api.clone();
            self.data.request(ui.ctx(), move || {
                api.get::<Value>("/api/admin/inventory").map(parse)
            });
        }
        if let Some(e) = self.data.poll_error() {
            cx.toasts
                .error(format!("Nie udało się pobrać magazynu: {e}"));
        }
        if let Some(res) = self.add.poll() {
            match res {
                Ok(_) => {
                    cx.toasts
                        .success(format!("Dodano pozycję: {}", self.new_name.trim()));
                    self.new_name.clear();
                    self.new_count.clear();
                    self.new_notes.clear();
                    self.new_err.clear();
                    self.data.invalidate();
                }
                Err(e) => self.new_err = e.to_string(),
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
                    self.data.invalidate();
                }
                Err(e) => {
                    cx.toasts.error(e.to_string());
                    self.data.invalidate();
                }
            }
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
        let adding = self.add.is_running();
        let p = pal(ui);
        let data = self.data.data().cloned();
        let mut pending: Option<Pending> = None;

        ui::page(ui, |ui| {
            ui::page_header(
                ui,
                "Magazyn",
                "Stan zapasów — ile czego masz na stanie",
                |ui| {
                    if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                        self.data.invalidate();
                    }
                },
            );

            if let Some(err) = self.data.error().map(str::to_string)
                && ui::error_retry(ui, &err)
            {
                self.data.invalidate();
            }

            let Some(d) = data else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie magazynu…"));
                }
                return;
            };

            let title = format!(
                "Pozycje ({} · {} szt.)",
                fmt::int(d.total_items),
                fmt::int(d.total_units)
            );
            ui::section(
                ui,
                &title,
                |ui| {
                    ui::icon_button(
                        ui,
                        icons::INFO,
                        "Stan ≤ 5 jest podświetlony na pomarańczowo („mało na stanie”). Przyciski +/− zmieniają o 1, edycja pozwala wpisać dowolną liczbę.",
                    );
                    if loading {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                },
                |ui| {
                    if d.items.is_empty() {
                        ui::empty(
                            ui,
                            icons::PACKAGE,
                            "Magazyn pusty",
                            "Dodaj pozycję poniżej.",
                        );
                        return;
                    }
                    ui::table(ui, "inventory")
                        .column(egui_extras::Column::exact(300.0))
                        .column(egui_extras::Column::exact(170.0))
                        .column(egui_extras::Column::remainder().at_least(200.0).clip(true))
                        .column(egui_extras::Column::exact(140.0))
                        .column(egui_extras::Column::exact(150.0))
                        .header(ui::HEADER_HEIGHT, |mut h| {
                            h.col(|ui| ui::th(ui, "Nazwa"));
                            h.col(|ui| ui::th(ui, "Stan"));
                            h.col(|ui| ui::th(ui, "Notatki"));
                            h.col(|ui| ui::th(ui, "Aktualizacja"));
                            h.col(|_| {});
                        })
                        .body(|body| {
                            body.rows(ui::ROW_HEIGHT + 8.0, d.items.len(), |mut row| {
                                let it = &d.items[row.index()];
                                let editing = self.editing.as_deref() == Some(it.id.as_str());
                                let busy_row =
                                    busy && self.busy_id.as_deref() == Some(it.id.as_str());
                                let low = it.count <= LOW_STOCK;
                                row.col(|ui| {
                                    if editing {
                                        ui.add(
                                            egui::TextEdit::singleline(&mut self.edit_name)
                                                .desired_width(f32::INFINITY),
                                        );
                                    } else {
                                        ui.vertical(|ui| {
                                            ui.spacing_mut().item_spacing.y = 0.0;
                                            ui.horizontal(|ui| {
                                                ui.add(
                                                    egui::Label::new(
                                                        theme::strong(&it.name).color(p.text),
                                                    )
                                                    .truncate(),
                                                );
                                                if it.id == STOCK_ID {
                                                    ui::badge(ui, "Strona główna", Tone::Info);
                                                }
                                            });
                                            ui.label(
                                                theme::mono(&it.id).size(10.5).color(p.text_faint),
                                            );
                                        });
                                    }
                                });
                                row.col(|ui| {
                                    if editing {
                                        ui.add(
                                            egui::TextEdit::singleline(&mut self.edit_count)
                                                .desired_width(80.0),
                                        );
                                    } else {
                                        ui.spacing_mut().item_spacing.x = 4.0;
                                        if ui
                                            .add_enabled_ui(!busy_row && it.count > 0, |ui| {
                                                ui::icon_button(ui, icons::MINUS, "−1")
                                            })
                                            .inner
                                            .clicked()
                                        {
                                            pending = Some(Pending::Delta(it.id.clone(), -1));
                                        }
                                        let color = if low { p.warning } else { p.success };
                                        let r = ui.add_sized(
                                            [44.0, 24.0],
                                            egui::Label::new(
                                                theme::mono(it.count.to_string())
                                                    .size(18.0)
                                                    .color(color),
                                            ),
                                        );
                                        if low {
                                            r.on_hover_text("Mało na stanie");
                                        }
                                        if ui
                                            .add_enabled_ui(!busy_row, |ui| {
                                                ui::icon_button(ui, icons::PLUS, "+1")
                                            })
                                            .inner
                                            .clicked()
                                        {
                                            pending = Some(Pending::Delta(it.id.clone(), 1));
                                        }
                                    }
                                });
                                row.col(|ui| {
                                    if editing {
                                        ui.add(
                                            egui::TextEdit::singleline(&mut self.edit_notes)
                                                .hint_text("opcjonalne")
                                                .desired_width(f32::INFINITY),
                                        );
                                    } else if it.notes.is_empty() {
                                        ui::faint(ui, "—");
                                    } else {
                                        ui.add(
                                            egui::Label::new(
                                                RichText::new(&it.notes).color(p.text_muted),
                                            )
                                            .truncate(),
                                        )
                                        .on_hover_text(&it.notes);
                                    }
                                });
                                row.col(|ui| {
                                    ui::faint(ui, fmt::datetime(&it.updated));
                                });
                                row.col(|ui| {
                                    ui.add_enabled_ui(!busy_row, |ui| {
                                        if editing {
                                            if ui::button_primary(ui, "", "Zapisz").clicked() {
                                                pending = Some(Pending::SaveEdit);
                                            }
                                            if ui::button(ui, "", "Anuluj").clicked() {
                                                pending = Some(Pending::CancelEdit);
                                            }
                                        } else {
                                            if ui::icon_button(ui, icons::PENCIL_SIMPLE, "Edytuj")
                                                .clicked()
                                            {
                                                pending = Some(Pending::StartEdit(it.clone()));
                                            }
                                            if ui::icon_button(ui, icons::TRASH, "Usuń pozycję")
                                                .clicked()
                                            {
                                                pending = Some(Pending::Delete(it.clone()));
                                            }
                                        }
                                    });
                                });
                            });
                        });
                },
            );

            ui::section(
                ui,
                "Dodaj pozycję",
                |_| {},
                |ui| {
                    ui.horizontal_wrapped(|ui| {
                        ui.spacing_mut().item_spacing.x = 16.0;
                        ui::field(ui, "Nazwa", |ui| {
                            ui.add(
                                egui::TextEdit::singleline(&mut self.new_name)
                                    .hint_text("np. Kalkulator gotowy, PCB v3, Obudowa…")
                                    .desired_width(340.0),
                            );
                        });
                        ui::field(ui, "Sztuk", |ui| {
                            ui.add(
                                egui::TextEdit::singleline(&mut self.new_count)
                                    .hint_text("0")
                                    .desired_width(90.0),
                            );
                        });
                        ui::field(ui, "Notatki (opcjonalne)", |ui| {
                            ui.add(
                                egui::TextEdit::singleline(&mut self.new_notes)
                                    .desired_width(280.0),
                            );
                        });
                        ui::field(ui, " ", |ui| {
                            if ui
                                .add_enabled_ui(!adding, |ui| {
                                    ui::button_primary(
                                        ui,
                                        icons::PLUS,
                                        if adding { "Dodawanie…" } else { "Dodaj" },
                                    )
                                })
                                .inner
                                .clicked()
                            {
                                let name = self.new_name.trim().to_string();
                                let count = match self.new_count.trim() {
                                    "" => Ok(0),
                                    s => s
                                        .parse::<i64>()
                                        .ok()
                                        .filter(|n| *n >= 0)
                                        .ok_or("Liczba sztuk musi być liczbą całkowitą ≥ 0."),
                                };
                                if name.is_empty() {
                                    self.new_err = "Podaj nazwę pozycji.".into();
                                } else if let Err(e) = count {
                                    self.new_err = e.into();
                                } else {
                                    self.new_err.clear();
                                    let api = cx.api.clone();
                                    let notes = self.new_notes.trim().to_string();
                                    let mut body = json!({ "name": name, "count": count.unwrap_or(0) });
                                    if !notes.is_empty() {
                                        body["notes"] = json!(notes);
                                    }
                                    self.add.start(ui.ctx(), move || {
                                        api.post::<Value, _>("/api/admin/inventory", &body)
                                    });
                                }
                            }
                        });
                    });
                    if !self.new_err.is_empty() {
                        ui::callout(ui, Tone::Danger, &self.new_err);
                    }
                },
            );
        });

        match pending {
            Some(Pending::Delta(id, delta)) => {
                let api = cx.api.clone();
                self.busy_id = Some(id.clone());
                self.act_msg.clear();
                self.act.start(ui.ctx(), move || {
                    api.patch::<Value, _>(
                        &format!("/api/admin/inventory?id={}", enc(&id)),
                        &json!({ "delta": delta }),
                    )
                });
            }
            Some(Pending::StartEdit(it)) => {
                self.editing = Some(it.id);
                self.edit_name = it.name;
                self.edit_count = it.count.to_string();
                self.edit_notes = it.notes;
            }
            Some(Pending::CancelEdit) => self.editing = None,
            Some(Pending::SaveEdit) => {
                if let Some(id) = self.editing.clone() {
                    let name = self.edit_name.trim().to_string();
                    let count = match self.edit_count.trim().parse::<i64>() {
                        Ok(n) if n >= 0 => Some(n),
                        _ => None,
                    };
                    if name.is_empty() {
                        cx.toasts.error("Nazwa nie może być pusta");
                    } else if let Some(count) = count {
                        let api = cx.api.clone();
                        let body = json!({ "name": name, "count": count, "notes": self.edit_notes.trim() });
                        self.busy_id = Some(id.clone());
                        self.act_msg = "Zapisano zmiany".into();
                        self.editing = None;
                        self.act.start(ui.ctx(), move || {
                            api.patch::<Value, _>(
                                &format!("/api/admin/inventory?id={}", enc(&id)),
                                &body,
                            )
                        });
                    } else {
                        cx.toasts.error("Stan musi być liczbą całkowitą ≥ 0");
                    }
                }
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
