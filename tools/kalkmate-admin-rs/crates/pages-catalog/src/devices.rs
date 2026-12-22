//! Urządzenia ESP32: lista, odpinanie, najem, blokady, usuwanie (z wpisaniem ID).
//! API: GET /api/admin/devices, PATCH (odepnij / `action=rental|reset_token|unlock_switch`), DELETE,
//! GET /api/admin/devices/{id}/logs (zdarzenia z `src/event_log.h`).

use std::time::{Duration, Instant};

use chrono::{Local, NaiveDate, TimeZone, Utc};
use kalkmate_core::egui::{self, Align, Layout, RichText};
use kalkmate_core::serde_json::{Value, json};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{Action, Ctx, Page, Remote, Route, Tone, enc, fmt, icons, ui};

use crate::common::{TypedConfirm, bool_of, i64_of, opt_str, str_of};

const REFRESH_SECS: u64 = 30;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Filter {
    All,
    Paired,
    Unpaired,
}

#[derive(Clone)]
struct Device {
    device_id: String,
    first_seen: Value,
    last_seen: Value,
    requests: i64,
    firmware: String,
    ip: String,
    license: String,
    paired: bool,
    email: String,
    name: String,
    /// Surowa wartość `rentalUntil` (do odesłania przy zmianie blokady).
    rental_until: Value,
    rental_locked: bool,
    /// `switchLockedUntil`: do kiedy nie można przypisać do innego konta (null / brak pola = można).
    switch_locked_until: Value,
}

impl Device {
    fn is_active(&self) -> bool {
        fmt::parse_dt(&self.last_seen).is_some_and(|d| (Local::now() - d).num_seconds() < 300)
    }

    /// Aktywna blokada zmiany konta.
    fn switch_locked(&self) -> bool {
        fmt::parse_dt(&self.switch_locked_until).is_some_and(|d| d > Local::now())
    }

    fn rental_expired(&self) -> bool {
        fmt::parse_dt(&self.rental_until).is_some_and(|d| d < Local::now())
    }
}

#[derive(Clone, Default)]
struct Data {
    total: i64,
    requests: i64,
    active: i64,
    paired: i64,
    devices: Vec<Device>,
}

fn parse(v: Value) -> Data {
    let stats = v.get("stats").cloned().unwrap_or(Value::Null);
    let devices = v
        .get("devices")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|d| {
                    let user = d
                        .get("User")
                        .filter(|u| !u.is_null())
                        .cloned()
                        .unwrap_or(Value::Null);
                    Device {
                        device_id: str_of(d, "deviceId"),
                        first_seen: d.get("firstSeen").cloned().unwrap_or(Value::Null),
                        last_seen: d.get("lastSeen").cloned().unwrap_or(Value::Null),
                        requests: i64_of(d, "requestCount"),
                        firmware: str_of(d, "firmwareVersion"),
                        ip: str_of(d, "lastIp"),
                        license: str_of(d, "licenseCode"),
                        paired: opt_str(d, "userId").is_some(),
                        email: str_of(&user, "email"),
                        name: str_of(&user, "name"),
                        rental_until: d.get("rentalUntil").cloned().unwrap_or(Value::Null),
                        rental_locked: bool_of(d, "rentalLocked"),
                        switch_locked_until: d
                            .get("switchLockedUntil")
                            .cloned()
                            .unwrap_or(Value::Null),
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    Data {
        total: i64_of(&stats, "totalDevices"),
        requests: i64_of(&stats, "totalRequests"),
        active: i64_of(&stats, "activeNow"),
        paired: i64_of(&stats, "pairedCount"),
        devices,
    }
}

/// Wpis z dziennika zdarzeń kalkulatora (boot, WiFi/TLS, kamera…).
#[derive(Clone)]
struct LogEntry {
    /// Czas wg zegara kalkulatora (null, gdy jeszcze bez NTP).
    device_ts: Value,
    /// Czas odebrania przez serwer (zawsze pewny).
    received_at: Value,
    tag: String,
    message: String,
}

fn parse_logs(v: Value) -> Vec<LogEntry> {
    v.get("logs")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|l| LogEntry {
                    device_ts: l.get("deviceTs").cloned().unwrap_or(Value::Null),
                    received_at: l.get("receivedAt").cloned().unwrap_or(Value::Null),
                    tag: str_of(l, "tag"),
                    message: str_of(l, "message"),
                })
                .collect()
        })
        .unwrap_or_default()
}

fn log_tone(tag: &str, message: &str) -> Tone {
    let m = message.to_lowercase();
    if m.contains("fail") || m.contains("error") || m.contains("timeout") || m.contains("blad") {
        Tone::Danger
    } else if tag == "BOOT" {
        Tone::Neutral
    } else {
        Tone::Accent
    }
}

/// Okno ustawiania końca najmu.
#[derive(Default)]
struct RentalDialog {
    open: bool,
    device_id: String,
    input: String,
    error: String,
    locked: bool,
}

enum Pending {
    Unpair(String),
    ResetToken(String),
    Rental(Device),
    Lock(Device),
    Unlock(Device),
    UnlockSwitch(Device),
    Delete(String),
    Logs(String),
}

pub struct DevicesPage {
    data: Remote<Data>,
    last_request: Option<Instant>,
    filter: Filter,
    search: String,
    act: Action<Value>,
    act_msg: String,
    busy_id: Option<String>,
    confirm: ui::Confirm,
    typed: TypedConfirm,
    rental: RentalDialog,
    kind: ConfirmKind,
    /// Urządzenie, którego logi są otwarte w oknie.
    logs_for: Option<String>,
    logs: Remote<Vec<LogEntry>>,
}

impl Default for DevicesPage {
    fn default() -> Self {
        Self {
            data: Remote::default(),
            last_request: None,
            filter: Filter::All,
            search: String::new(),
            act: Action::default(),
            act_msg: String::new(),
            busy_id: None,
            confirm: ui::Confirm::default(),
            typed: TypedConfirm::default(),
            rental: RentalDialog::default(),
            kind: ConfirmKind::Unpair,
            logs_for: None,
            logs: Remote::default(),
        }
    }
}

fn path(id: &str, action: Option<&str>) -> String {
    match action {
        Some(a) => format!("/api/admin/devices?deviceId={}&action={a}", enc(id)),
        None => format!("/api/admin/devices?deviceId={}", enc(id)),
    }
}

/// RRRR-MM-DD → koniec dnia (czas lokalny) jako ISO UTC, tak jak w panelu WWW.
fn end_of_day_iso(s: &str) -> Result<String, String> {
    let d = NaiveDate::parse_from_str(s, "%Y-%m-%d")
        .map_err(|_| "Nieprawidłowy format daty. Użyj RRRR-MM-DD.".to_string())?;
    let local = d
        .and_hms_opt(23, 59, 59)
        .and_then(|n| Local.from_local_datetime(&n).single())
        .ok_or_else(|| "Nieprawidłowa data.".to_string())?;
    Ok(local
        .with_timezone(&Utc)
        .format("%Y-%m-%dT%H:%M:%S%.3fZ")
        .to_string())
}

impl DevicesPage {
    fn start(
        &mut self,
        ctx: &egui::Context,
        id: &str,
        msg: &str,
        f: impl FnOnce() -> Result<Value, kalkmate_core::ApiError> + Send + 'static,
    ) {
        self.busy_id = Some(id.to_string());
        self.act_msg = msg.to_string();
        self.act.start(ctx, f);
    }

    fn open_logs(&mut self, id: String) {
        self.logs.take();
        self.logs.invalidate();
        self.logs_for = Some(id);
    }

    fn show_logs_dialog(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        let Some(id) = self.logs_for.clone() else {
            return;
        };
        if self.logs.needs_load() {
            let api = cx.api.clone();
            let url = format!("/api/admin/devices/{}/logs", enc(&id));
            self.logs
                .request(ctx, move || api.get::<Value>(&url).map(parse_logs));
        }
        let loading = self.logs.is_loading();
        let error = self.logs.error().map(str::to_string);
        let entries = self.logs.data().cloned();
        let mut close = false;
        let mut refresh = false;
        let modal = egui::Modal::new(egui::Id::unique("devices_logs")).show(ctx, |ui| {
            ui.set_width(760.0);
            let p = pal(ui);
            ui.horizontal(|ui| {
                ui.label(theme::h2("Logi").color(p.text));
                ui.label(theme::mono(&id).color(p.text_muted));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if ui::icon_button(ui, icons::X, "Zamknij").clicked() {
                        close = true;
                    }
                    if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                        refresh = true;
                    }
                    if let Some(list) = entries.as_ref().filter(|l| !l.is_empty())
                        && ui::icon_button(ui, icons::COPY, "Kopiuj wszystkie logi").clicked()
                    {
                        let text: String = list
                            .iter()
                            .map(|l| {
                                let when = if l.device_ts.is_null() { &l.received_at } else { &l.device_ts };
                                format!("{}  {:<5} {}\n", fmt::datetime(when), l.tag, l.message)
                            })
                            .collect();
                        ui.ctx().copy_text(text);
                        cx.toasts.success("Skopiowano logi");
                    }
                    if loading {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                });
            });
            ui::faint(
                ui,
                "Ważne zdarzenia z kalkulatora (start i powód resetu, WiFi/TLS, kamera), wysyłane przy każdym połączeniu z serwerem. \
                 Błąd, który wystąpi przed włączeniem WiFi (np. zdjęcie), pojawi się tu dopiero po następnym połączeniu.",
            );
            ui.add_space(8.0);
            if let Some(err) = &error {
                ui::callout(ui, Tone::Danger, &format!("Nie udało się pobrać logów: {err}"));
            }
            match &entries {
                None if loading => ui::spinner_row(ui, "Ładowanie logów…"),
                None => {}
                Some(list) if list.is_empty() => {
                    ui::empty(ui, icons::SCROLL, "Brak logów", "Kalkulator jeszcze nic nie zgłosił (albo ma firmware bez dziennika zdarzeń).");
                }
                Some(list) => {
                    egui::ScrollArea::vertical()
                        .max_height(460.0)
                        .auto_shrink([false, true])
                        .show(ui, |ui| {
                            egui::Grid::new("devices_logs_grid")
                                .num_columns(3)
                                .spacing([12.0, 6.0])
                                .striped(true)
                                .show(ui, |ui| {
                                    for l in list {
                                        let (when, hint) = if l.device_ts.is_null() {
                                            (fmt::datetime(&l.received_at), "czas odebrania przez serwer (kalkulator nie miał jeszcze zegara)")
                                        } else {
                                            (fmt::datetime(&l.device_ts), "czas wg kalkulatora")
                                        };
                                        ui.label(theme::mono(when).color(p.text_muted))
                                            .on_hover_text(format!("{hint}\nodebrano: {}", fmt::datetime(&l.received_at)));
                                        ui::badge(ui, &l.tag, log_tone(&l.tag, &l.message));
                                        ui.add(egui::Label::new(theme::mono(&l.message).color(p.text)).wrap());
                                        ui.end_row();
                                    }
                                });
                        });
                }
            }
        });
        if modal.should_close() {
            close = true;
        }
        if refresh {
            self.logs.invalidate();
        }
        if close {
            self.logs_for = None;
        }
    }

    fn show_rental_dialog(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        if !self.rental.open {
            return;
        }
        let mut submit = false;
        let mut cancel = false;
        let modal = egui::Modal::new(egui::Id::unique("devices_rental")).show(ctx, |ui| {
            ui.set_width(440.0);
            let p = pal(ui);
            ui.label(theme::h2(format!("Najem urządzenia {}", self.rental.device_id)).color(p.text));
            ui.add_space(6.0);
            ui.label(
                RichText::new("Ustaw koniec najmu. Po tej dacie urządzenie automatycznie traci dostęp do AI. Zostaw puste, żeby wyczyścić datę (bez limitu czasowego).")
                    .color(p.text_muted),
            );
            ui.add_space(10.0);
            ui::field(ui, "Koniec najmu (RRRR-MM-DD, np. 2027-05-15)", |ui| {
                let r = ui.add(egui::TextEdit::singleline(&mut self.rental.input).hint_text("2027-05-15").desired_width(f32::INFINITY));
                if r.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                    submit = true;
                }
            });
            if !self.rental.error.is_empty() {
                ui.add_space(6.0);
                ui::callout(ui, Tone::Danger, &self.rental.error);
            }
            ui.add_space(10.0);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if ui::button_primary(ui, "", "Zapisz").clicked() {
                    submit = true;
                }
                if ui::button(ui, "", "Anuluj").clicked() {
                    cancel = true;
                }
            });
        });
        if modal.should_close() {
            cancel = true;
        }
        if submit {
            let text = self.rental.input.trim().to_string();
            let until = if text.is_empty() {
                Ok(Value::Null)
            } else {
                end_of_day_iso(&text).map(Value::from)
            };
            match until {
                Ok(until) => {
                    let id = self.rental.device_id.clone();
                    let locked = self.rental.locked;
                    let api = cx.api.clone();
                    let url = path(&id, Some("rental"));
                    self.rental.open = false;
                    self.start(ctx, &id, "Zapisano najem", move || {
                        api.patch::<Value, _>(
                            &url,
                            &json!({ "rentalUntil": until, "rentalLocked": locked }),
                        )
                    });
                }
                Err(e) => self.rental.error = e,
            }
        } else if cancel {
            self.rental.open = false;
        }
    }
}

impl Page for DevicesPage {
    fn on_enter(&mut self, _route: &Route) {
        self.data.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // Auto-odświeżanie co 30 s (tylko gdy strona jest widoczna — `ui()` działa tylko wtedy).
        let loading = self.data.is_loading();
        if !loading
            && self
                .last_request
                .is_some_and(|t| t.elapsed() >= Duration::from_secs(REFRESH_SECS))
        {
            self.data.invalidate();
        }
        ui.ctx()
            .request_repaint_after(Duration::from_secs(REFRESH_SECS));
        if self.data.needs_load() {
            let api = cx.api.clone();
            self.last_request = Some(Instant::now());
            self.data.request(ui.ctx(), move || {
                api.get::<Value>("/api/admin/devices").map(parse)
            });
        }
        if let Some(e) = self.data.poll_error() {
            cx.toasts
                .error(format!("Nie udało się pobrać urządzeń: {e}"));
        }

        if let Some(res) = self.act.poll() {
            self.busy_id = None;
            match res {
                Ok(_) => {
                    cx.toasts.success(std::mem::take(&mut self.act_msg));
                    self.data.invalidate();
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }

        // Potwierdzenia
        if self.confirm.show(ui.ctx()) == Some(true) {
            let id = self.confirm.tag.clone();
            let api = cx.api.clone();
            match self.confirm_kind() {
                ConfirmKind::Unpair => {
                    let url = path(&id, None);
                    self.start(ui.ctx(), &id, "Urządzenie odpięte", move || {
                        api.patch::<Value, _>(&url, &())
                    });
                }
                ConfirmKind::ResetToken => {
                    let url = path(&id, Some("reset_token"));
                    self.start(ui.ctx(), &id, "Token urządzenia wyzerowany", move || {
                        api.patch::<Value, _>(&url, &())
                    });
                }
                ConfirmKind::UnlockSwitch => {
                    let url = path(&id, Some("unlock_switch"));
                    self.start(ui.ctx(), &id, "Zdjęto blokadę zmiany konta", move || {
                        api.patch::<Value, _>(&url, &())
                    });
                }
                ConfirmKind::Lock(until) => {
                    let url = path(&id, Some("rental"));
                    self.start(ui.ctx(), &id, "Urządzenie zablokowane", move || {
                        api.patch::<Value, _>(
                            &url,
                            &json!({ "rentalUntil": until, "rentalLocked": true }),
                        )
                    });
                }
            }
        }
        if self.typed.show(ui.ctx()) == Some(true) {
            let id = self.typed.tag.clone();
            let api = cx.api.clone();
            let url = path(&id, None);
            self.start(ui.ctx(), &id, "Urządzenie usunięte", move || {
                api.delete::<Value>(&url)
            });
        }
        self.show_rental_dialog(ui.ctx(), cx);
        self.show_logs_dialog(ui.ctx(), cx);

        let p = pal(ui);
        let data = self.data.data().cloned();
        let busy = self.act.is_running();
        let mut pending: Option<Pending> = None;

        ui::page(ui, |ui| {
            let subtitle = match &data {
                Some(d) => format!(
                    "{} aktywnych (5 min) · {} zapytań łącznie · odświeżanie co 30 s",
                    fmt::int(d.active),
                    fmt::int(d.requests)
                ),
                None => "Kalkulatory zarejestrowane na serwerze".to_string(),
            };
            ui::page_header(ui, "Urządzenia ESP32", &subtitle, |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.data.invalidate();
                }
            });

            if let Some(err) = self.data.error().map(str::to_string)
                && ui::error_retry(ui, &err)
            {
                self.data.invalidate();
            }

            let Some(d) = data else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie urządzeń…"));
                }
                return;
            };

            let l_all = format!("Wszystkie ({})", d.total);
            let l_paired = format!("Sparowane ({})", d.paired);
            let l_free = format!("Wolne ({})", d.total - d.paired);
            let needle = self.search.trim().to_lowercase();
            let devices: Vec<&Device> = d
                .devices
                .iter()
                .filter(|x| match self.filter {
                    Filter::All => true,
                    Filter::Paired => x.paired,
                    Filter::Unpaired => !x.paired,
                })
                .filter(|x| {
                    needle.is_empty()
                        || [
                            &x.device_id,
                            &x.email,
                            &x.name,
                            &x.license,
                            &x.ip,
                            &x.firmware,
                        ]
                        .iter()
                        .any(|s| s.to_lowercase().contains(&needle))
                })
                .collect();

            ui::card(ui, |ui| {
                ui.horizontal_wrapped(|ui| {
                    ui::tabs(
                        ui,
                        &mut self.filter,
                        &[
                            (Filter::All, &l_all),
                            (Filter::Paired, &l_paired),
                            (Filter::Unpaired, &l_free),
                        ],
                    );
                    ui::search(
                        ui,
                        &mut self.search,
                        "Szukaj: ID, e-mail, licencja, IP…",
                        300.0,
                    );
                    if loading {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                });
                ui.add_space(4.0);
                if devices.is_empty() {
                    let msg = if d.devices.is_empty() {
                        "Żadne urządzenie się jeszcze nie kontaktowało"
                    } else {
                        "Brak urządzeń w tej kategorii"
                    };
                    ui::empty(ui, icons::CPU, msg, "");
                    return;
                }
                ui::table(ui, "devices")
                    .column(egui_extras::Column::exact(115.0))
                    .column(egui_extras::Column::exact(100.0))
                    .column(egui_extras::Column::exact(70.0))
                    .column(egui_extras::Column::exact(70.0))
                    .column(egui_extras::Column::remainder().at_least(150.0).clip(true))
                    .column(egui_extras::Column::exact(100.0))
                    .column(egui_extras::Column::exact(90.0))
                    .column(egui_extras::Column::exact(115.0))
                    .column(egui_extras::Column::exact(180.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Device ID (MAC)"));
                        h.col(|ui| ui::th(ui, "Ostatnio"));
                        h.col(|ui| ui::th(ui, "Zapytania"));
                        h.col(|ui| ui::th(ui, "Firmware"));
                        h.col(|ui| ui::th(ui, "Sparowany z"));
                        h.col(|ui| ui::th(ui, "Licencja"));
                        h.col(|ui| ui::th(ui, "IP"));
                        h.col(|ui| {
                            ui::th(ui, "Najem");
                            ui.label(RichText::new(icons::INFO).color(p.text_faint))
                                .on_hover_text(
                                    "Najem: data końca najmu — po niej urządzenie traci dostęp do AI (zostaje zwykłym kalkulatorem).\nZablokuj / Odblokuj: natychmiastowa ręczna blokada AI, niezależna od daty.\nOdepnij: czyści powiązanie z kontem, rekord zostaje.\nUsuń: kasuje rekord wraz z historią rozwiązań (nieodwracalne).",
                                );
                        });
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT + 8.0, devices.len(), |mut row| {
                            let dev = devices[row.index()];
                            let busy_row =
                                busy && self.busy_id.as_deref() == Some(dev.device_id.as_str());
                            row.col(|ui| {
                                ui.label(theme::mono(&dev.device_id).color(p.text))
                                    .on_hover_text(format!("Pierwszy kontakt: {}", fmt::date(&dev.first_seen)));
                            });
                            row.col(|ui| {
                                if dev.is_active() {
                                    ui.label(RichText::new("●").color(p.success)).on_hover_text("Aktywne (zapytanie w ostatnich 5 min)");
                                }
                                ui.label(RichText::new(fmt::relative(&dev.last_seen)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(fmt::int(dev.requests)).color(p.accent));
                            });
                            row.col(|ui| {
                                ui.label(
                                    theme::mono(if dev.firmware.is_empty() {
                                        "—"
                                    } else {
                                        &dev.firmware
                                    })
                                    .color(p.text_muted),
                                );
                            });
                            row.col(|ui| {
                                if dev.paired && !dev.email.is_empty() {
                                    ui.vertical(|ui| {
                                        ui.spacing_mut().item_spacing.y = 0.0;
                                        ui.add(
                                            egui::Label::new(
                                                RichText::new(&dev.email).color(p.text),
                                            )
                                            .truncate(),
                                        );
                                        if !dev.name.is_empty() {
                                            ui::faint(ui, &dev.name);
                                        }
                                    });
                                } else if dev.paired {
                                    ui::muted(ui, "sparowane (brak danych konta)");
                                } else {
                                    ui::faint(ui, "— wolne —");
                                }
                                if dev.switch_locked() {
                                    ui::badge(ui, "Zmiana konta zablokowana", Tone::Warning).on_hover_text(format!(
                                        "Do innego konta można przypisać od {}",
                                        fmt::datetime(&dev.switch_locked_until)
                                    ));
                                }
                            });
                            row.col(|ui| {
                                ui.label(
                                    theme::mono(if dev.license.is_empty() {
                                        "—"
                                    } else {
                                        &dev.license
                                    })
                                    .color(p.text_muted),
                                );
                            });
                            row.col(|ui| {
                                ui.label(
                                    theme::mono(if dev.ip.is_empty() { "—" } else { &dev.ip })
                                        .color(p.text_muted),
                                );
                            });
                            row.col(|ui| {
                                if dev.rental_locked {
                                    ui::badge(ui, "Zablokowane", Tone::Danger);
                                } else if dev.rental_expired() {
                                    ui::badge(
                                        ui,
                                        &format!("Wygasł {}", fmt::date(&dev.rental_until)),
                                        Tone::Danger,
                                    );
                                } else if !dev.rental_until.is_null()
                                    && fmt::parse_dt(&dev.rental_until).is_some()
                                {
                                    ui::badge(
                                        ui,
                                        &format!("Do {}", fmt::date(&dev.rental_until)),
                                        Tone::Warning,
                                    );
                                } else {
                                    ui::faint(ui, "— brak najmu —");
                                }
                            });
                            row.col(|ui| {
                                ui.add_enabled_ui(!busy_row, |ui| {
                                    ui.spacing_mut().item_spacing.x = 0.0;
                                    if ui::icon_button(ui, icons::SCROLL, "Logi kalkulatora (start, WiFi, kamera…)").clicked() {
                                        pending = Some(Pending::Logs(dev.device_id.clone()));
                                    }
                                    if ui::icon_button(
                                        ui,
                                        icons::CALENDAR_BLANK,
                                        "Ustaw / zmień datę końca najmu",
                                    )
                                    .clicked()
                                    {
                                        pending = Some(Pending::Rental(dev.clone()));
                                    }
                                    if dev.rental_locked {
                                        if ui::icon_button(
                                            ui,
                                            icons::LOCK_KEY_OPEN,
                                            "Odblokuj dostęp do AI",
                                        )
                                        .clicked()
                                        {
                                            pending = Some(Pending::Unlock(dev.clone()));
                                        }
                                    } else if ui::icon_button(
                                        ui,
                                        icons::LOCK,
                                        "Zablokuj dostęp do AI natychmiast",
                                    )
                                    .clicked()
                                    {
                                        pending = Some(Pending::Lock(dev.clone()));
                                    }
                                    if ui::icon_button(
                                        ui,
                                        icons::KEY,
                                        "Zeruj token urządzenia (kalkulator dostanie nowy przy następnym połączeniu)",
                                    )
                                    .clicked()
                                    {
                                        pending = Some(Pending::ResetToken(dev.device_id.clone()));
                                    }
                                    if dev.switch_locked()
                                        && ui::icon_button(
                                            ui,
                                            icons::ARROWS_LEFT_RIGHT,
                                            "Zdejmij blokadę zmiany konta",
                                        )
                                        .clicked()
                                    {
                                        pending = Some(Pending::UnlockSwitch(dev.clone()));
                                    }
                                    if (dev.paired || !dev.license.is_empty())
                                        && ui::icon_button(
                                            ui,
                                            icons::LINK_BREAK,
                                            "Odepnij (wyzeruj konto i licencję, rekord zostaje)",
                                        )
                                        .clicked()
                                    {
                                        pending = Some(Pending::Unpair(dev.device_id.clone()));
                                    }
                                    if ui::icon_button(
                                        ui,
                                        icons::TRASH,
                                        "Usuń rekord z bazy (razem z historią rozwiązań)",
                                    )
                                    .clicked()
                                    {
                                        pending = Some(Pending::Delete(dev.device_id.clone()));
                                    }
                                });
                            });
                        });
                    });
            });
        });

        match pending {
            Some(Pending::Unpair(id)) => {
                self.set_kind(ConfirmKind::Unpair);
                self.confirm.open(
                    "Odpiąć urządzenie?",
                    &format!("Urządzenie {id}: wyzeruje konto i licencję. Kalkulator pozostanie w bazie i będzie mógł być sparowany ponownie."),
                    "Odepnij",
                    true,
                    id,
                );
            }
            Some(Pending::ResetToken(id)) => {
                self.set_kind(ConfirmKind::ResetToken);
                self.confirm.open(
                    "Wyzerować token urządzenia?",
                    &format!("Urządzenie {id}: zapisany token zostanie skasowany. Kalkulator dostanie nowy przy następnym połączeniu z serwerem (np. po reflashu, gdy stary token zniknął z pamięci). Konto, licencja i historia zostają."),
                    "Zeruj token",
                    true,
                    id,
                );
            }
            Some(Pending::UnlockSwitch(dev)) => {
                self.set_kind(ConfirmKind::UnlockSwitch);
                self.confirm.open(
                    "Zdjąć blokadę zmiany konta?",
                    &format!(
                        "{}: kalkulator będzie można od razu przypisać do innego konta (np. kupiony z drugiej ręki, prezent), zamiast dopiero od {}. Kolejna zmiana — znów po 30 dniach.",
                        dev.device_id,
                        fmt::datetime(&dev.switch_locked_until)
                    ),
                    "Zdejmij blokadę",
                    false,
                    dev.device_id,
                );
            }
            Some(Pending::Lock(dev)) => {
                self.set_kind(ConfirmKind::Lock(dev.rental_until.clone()));
                self.confirm.open(
                    "Zablokować urządzenie natychmiast?",
                    &format!("{}: urządzenie straci dostęp do AI (zostanie zwykłym kalkulatorem) do czasu ręcznego odblokowania.", dev.device_id),
                    "Zablokuj",
                    true,
                    dev.device_id,
                );
            }
            Some(Pending::Unlock(dev)) => {
                let api = cx.api.clone();
                let url = path(&dev.device_id, Some("rental"));
                let until = dev.rental_until.clone();
                self.start(
                    ui.ctx(),
                    &dev.device_id,
                    "Urządzenie odblokowane",
                    move || {
                        api.patch::<Value, _>(
                            &url,
                            &json!({ "rentalUntil": until, "rentalLocked": false }),
                        )
                    },
                );
            }
            Some(Pending::Rental(dev)) => {
                let current = match &dev.rental_until {
                    Value::String(s) => s.chars().take(10).collect(),
                    _ => String::new(),
                };
                self.rental = RentalDialog {
                    open: true,
                    device_id: dev.device_id,
                    input: current,
                    error: String::new(),
                    locked: dev.rental_locked,
                };
            }
            Some(Pending::Logs(id)) => self.open_logs(id),
            Some(Pending::Delete(id)) => {
                self.typed.open(
                    "Usunąć urządzenie z bazy?",
                    &format!("UWAGA: urządzenie {id} zostanie skasowane razem z całą historią rozwiązań. Tej akcji nie da się cofnąć."),
                    &id,
                    "Usuń na stałe",
                    id.clone(),
                );
            }
            None => {}
        }
    }
}

/// Co potwierdza otwarte okno `ui::Confirm` (odpięcie albo blokada).
enum ConfirmKind {
    Unpair,
    ResetToken,
    UnlockSwitch,
    Lock(Value),
}

impl DevicesPage {
    fn set_kind(&mut self, k: ConfirmKind) {
        self.kind = k;
    }

    fn confirm_kind(&mut self) -> ConfirmKind {
        std::mem::replace(&mut self.kind, ConfirmKind::Unpair)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switch_lock_is_optional() {
        let d = parse(json!({ "devices": [
            { "deviceId": "A", "switchLockedUntil": "2099-01-01T00:00:00.000Z" },
            { "deviceId": "B", "switchLockedUntil": null },
            { "deviceId": "C" },
            { "deviceId": "D", "switchLockedUntil": "2020-01-01T00:00:00.000Z" }
        ]}));
        let locked: Vec<bool> = d.devices.iter().map(Device::switch_locked).collect();
        assert_eq!(locked, [true, false, false, false]);
    }
}
