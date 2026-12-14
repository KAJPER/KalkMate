//! Aktualizacje firmware — odpowiednik `/admin/aktualizacje` w panelu WWW.
//!
//! Strona WWW to kampania mailowa „Zaktualizuj kalkulator” (nie wgrywanie binariów —
//! pliki OTA wydaje skrypt deploy na serwerze). Funkcje:
//! flota wg wersji, nieaktualne urządzenia, start/stop kampanii, „Wyślij teraz”,
//! statystyki kampanii + (jak publiczna strona /pomoc) historia wydań z `releases.json`.
//! API: GET/POST /api/admin/fw-update ({action: start|stop|send}), GET /api/firmware/changelog.

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Action, Ctx, Page, Remote, Route, Tone};

const DAY_MS: i64 = 24 * 60 * 60_000;
const MAX_DEADLINE_DAYS: i64 = 90;
const FALLBACK_TARGET: &str = "2.1.8";

// --- modele ------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Defaults {
    #[serde(rename = "targetVersion")]
    target_version: String,
    #[serde(rename = "durationDays")]
    duration_days: i64,
    #[serde(rename = "intervalDays")]
    interval_days: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Bucket {
    version: String,
    count: i64,
    paired: i64,
    #[serde(rename = "lastSeen")]
    last_seen: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct OutdatedDevice {
    #[serde(rename = "deviceId")]
    device_id: String,
    #[serde(rename = "firmwareVersion")]
    firmware_version: Option<String>,
    #[serde(rename = "lastSeen")]
    last_seen: Option<i64>,
    #[serde(rename = "userId")]
    user_id: Option<String>,
    email: Option<String>,
    active: bool,
    #[serde(rename = "noticeCount")]
    notice_count: i64,
    #[serde(rename = "lastNoticeAt")]
    last_notice_at: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Campaign {
    id: String,
    #[serde(rename = "targetVersion")]
    target_version: String,
    deadline: i64,
    #[serde(rename = "intervalDays")]
    interval_days: i64,
    active: bool,
    #[serde(rename = "createdAt")]
    created_at: i64,
    #[serde(rename = "stoppedAt")]
    stopped_at: Option<i64>,
    #[serde(rename = "outdatedDevices")]
    outdated_devices: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Stats {
    #[serde(rename = "noticesSent")]
    notices_sent: i64,
    #[serde(rename = "usersNotified")]
    users_notified: i64,
    #[serde(rename = "targetsAtStart")]
    targets_at_start: i64,
    #[serde(rename = "usersUpdated")]
    users_updated: i64,
    #[serde(rename = "usersOutdatedNow")]
    users_outdated_now: i64,
    #[serde(rename = "usersDueNow")]
    users_due_now: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Overview {
    defaults: Defaults,
    #[serde(rename = "totalDevices")]
    total_devices: i64,
    versions: Vec<Bucket>,
    outdated: Vec<OutdatedDevice>,
    campaign: Option<Campaign>,
    stats: Option<Stats>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Release {
    v: String,
    date: String,
    notes: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Changelog {
    latest: String,
    releases: Vec<Release>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct NoticeResult {
    #[serde(rename = "campaignId")]
    campaign_id: Option<String>,
    eligible: i64,
    due: i64,
    sent: Vec<String>,
    failed: Vec<Failed>,
    skipped: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Failed {
    email: String,
    error: String,
}

/// Odpowiedź POST: `overview` (świeży stan) + zależnie od akcji `campaign`/`result`.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct PostReply {
    overview: Option<Overview>,
    campaign: Option<Campaign>,
    result: Option<NoticeResult>,
}

// --- logika (testowana) ----------------------------------------------------------------------

/// `X.Y.Z` (1–4 cyfry każda) — jak `isValidTargetVersion` na serwerze.
pub(crate) fn valid_target_version(v: &str) -> bool {
    let parts: Vec<&str> = v.split('.').collect();
    parts.len() == 3 && parts.iter().all(|p| (1..=4).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_digit()))
}

/// Jak `parseSemver` na serwerze: opcjonalne `v`, X.Y.Z, dowolny sufiks `-…`/`+…`.
pub(crate) fn parse_semver(v: &str) -> Option<[u32; 3]> {
    let s = v.trim();
    let s = s.strip_prefix('v').unwrap_or(s);
    let core = s.split(['-', '+']).next()?;
    let parts: Vec<&str> = core.split('.').collect();
    if parts.len() != 3 || !parts.iter().all(|p| (1..=4).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_digit())) {
        return None;
    }
    Some([parts[0].parse().ok()?, parts[1].parse().ok()?, parts[2].parse().ok()?])
}

/// Brak/nieczytelna wersja = nieaktualna; niepoprawny cel = nic nie jest nieaktualne.
pub(crate) fn is_outdated(version: &str, target: &str) -> bool {
    let Some(t) = parse_semver(target) else { return false };
    match parse_semver(version) {
        None => true,
        Some(v) => v < t,
    }
}

/// Termin wpisany jako `RRRR-MM-DD GG:MM` (czas lokalny) → ms; walidacja jak na serwerze.
pub(crate) fn parse_deadline(text: &str, now_ms: i64) -> Result<i64, String> {
    use chrono::{Local, NaiveDateTime, TimeZone};
    let t = text.trim().replace('T', " ");
    let naive = NaiveDateTime::parse_from_str(&t, "%Y-%m-%d %H:%M")
        .map_err(|_| "Termin w formacie RRRR-MM-DD GG:MM (np. 2026-12-31 18:00)".to_string())?;
    let ms = Local
        .from_local_datetime(&naive)
        .earliest()
        .ok_or_else(|| "Niepoprawny termin (czas lokalny nie istnieje)".to_string())?
        .timestamp_millis();
    if ms <= now_ms {
        return Err("Termin musi być w przyszłości".into());
    }
    if ms > now_ms + MAX_DEADLINE_DAYS * DAY_MS {
        return Err(format!("Termin najwyżej {MAX_DEADLINE_DAYS} dni od dziś"));
    }
    Ok(ms)
}

pub(crate) fn parse_interval(text: &str) -> Result<i64, String> {
    match text.trim().parse::<i64>() {
        Ok(n) if (1..=14).contains(&n) => Ok(n),
        _ => Err("Interwał: liczba całkowita 1–14 dni".into()),
    }
}

/// „3 dni 4 godz.” / „5 godz.” / „termin minął”.
pub(crate) fn days_left(deadline: i64, now: i64) -> String {
    let diff = deadline - now;
    if diff <= 0 {
        return "termin minął".into();
    }
    let d = diff / DAY_MS;
    let h = (diff % DAY_MS) / 3_600_000;
    if d > 0 { format!("{d} dni {h} godz.") } else { format!("{h} godz.") }
}

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn local_input(ms: i64) -> String {
    use chrono::{Local, TimeZone};
    Local.timestamp_millis_opt(ms).single().map(|d| d.format("%Y-%m-%d %H:%M").to_string()).unwrap_or_default()
}

fn ms_value(ms: Option<i64>) -> Value {
    ms.map(Value::from).unwrap_or(Value::Null)
}

// --- strona --------------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Kind {
    Start,
    Stop,
    Send,
}

#[derive(Default)]
pub struct FwUpdatePage {
    data: Remote<Overview>,
    changelog: Remote<Changelog>,
    act: Action<PostReply>,
    act_kind: Option<Kind>,
    confirm: ui::Confirm,
    // formularz „Nowa kampania”
    form_init: bool,
    target: String,
    deadline: String,
    interval: String,
    /// Zwalidowane parametry czekające na potwierdzenie.
    pending: Option<(String, i64, i64)>,
    form_error: Option<String>,
}

impl FwUpdatePage {
    fn begin_start(&mut self, ov: &Overview) {
        let tv = self.target.trim().to_string();
        let tv = if tv.is_empty() { ov.defaults.target_version.clone() } else { tv };
        let result = (|| {
            if !valid_target_version(&tv) {
                return Err("Wersja docelowa w formacie X.Y.Z (np. 2.1.8)".to_string());
            }
            let dl = parse_deadline(&self.deadline, now_ms())?;
            let iv = parse_interval(&self.interval)?;
            Ok((tv.clone(), dl, iv))
        })();
        match result {
            Err(e) => self.form_error = Some(e),
            Ok((tv, dl, iv)) => {
                self.form_error = None;
                let old: Vec<&Bucket> = ov.versions.iter().filter(|b| is_outdated(&b.version, &tv)).collect();
                let devices: i64 = old.iter().map(|b| b.count).sum();
                let paired: i64 = old.iter().map(|b| b.paired).sum();
                let ref_target = ref_target(ov);
                let mut text = format!(
                    "Nieaktualne urządzenia: {devices} (sparowane: {paired}).\n"
                );
                if tv == ref_target {
                    let users: std::collections::HashSet<&str> = ov
                        .outdated
                        .iter()
                        .filter(|d| d.active && d.email.is_some())
                        .filter_map(|d| d.user_id.as_deref())
                        .collect();
                    text.push_str(&format!("Użytkownicy do powiadomienia (aktywni ≤180 dni): {}.\n", users.len()));
                }
                text.push_str(&format!(
                    "Termin: {}, przypomnienie co {iv} dni.\n\nMaile będą wysyłane automatycznie co godzinę (max 50 na przebieg) aż do terminu. Klienci dostaną wiadomość z prośbą o aktualizację kalkulatora.",
                    fmt::datetime(&Value::from(dl))
                ));
                if ov.campaign.as_ref().is_some_and(|c| c.active) {
                    text.push_str("\n\nObecna aktywna kampania zostanie zakończona.");
                }
                self.pending = Some((tv.clone(), dl, iv));
                self.confirm.open(&format!("Uruchomić kampanię do wersji {tv}?"), &text, "Uruchom kampanię", false, "start");
            }
        }
    }
}

fn ref_target(ov: &Overview) -> String {
    let t = match &ov.campaign {
        Some(c) if c.active => c.target_version.clone(),
        _ => ov.defaults.target_version.clone(),
    };
    if t.is_empty() { FALLBACK_TARGET.into() } else { t }
}

impl Page for FwUpdatePage {
    fn on_enter(&mut self, _route: &Route) {
        self.data.invalidate();
        self.changelog.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.data.needs_load() {
            let api = cx.api.clone();
            self.data.request(ui.ctx(), move || api.get("/api/admin/fw-update"));
        }
        if self.changelog.needs_load() {
            let api = cx.api.clone();
            self.changelog.request(ui.ctx(), move || api.get("/api/firmware/changelog"));
        }
        // Auto-odświeżanie co 60 s (dane floty zmieniają się powoli).
        if self.data.older_than(60.0) && !self.data.is_loading() && !self.act.is_running() {
            self.data.invalidate();
        }

        // Domyślne wartości formularza — raz, po pierwszym pobraniu.
        if !self.form_init
            && let Some(ov) = self.data.data()
        {
            self.target = ov.defaults.target_version.clone();
            self.deadline = local_input(now_ms() + ov.defaults.duration_days.max(1) * DAY_MS);
            self.interval = ov.defaults.interval_days.max(1).to_string();
            self.form_init = true;
        }

        if let Some(res) = self.act.poll() {
            let kind = self.act_kind.take();
            match res {
                Ok(reply) => {
                    if let Some(ov) = reply.overview {
                        self.data.set(ov);
                    } else {
                        self.data.invalidate();
                    }
                    match kind {
                        Some(Kind::Start) => {
                            let n = reply.campaign.map_or(0, |c| c.outdated_devices);
                            cx.toasts.success(format!("Kampania uruchomiona ({n} urządzeń)"));
                        }
                        Some(Kind::Stop) => cx.toasts.success("Kampania zatrzymana"),
                        Some(Kind::Send) => {
                            let r = reply.result.unwrap_or_default();
                            if r.campaign_id.is_none() {
                                cx.toasts.info("Brak aktywnej kampanii");
                            } else {
                                let text = format!(
                                    "Wysłano: {}, błędy: {}, do wysłania: {} (uprawnionych: {})",
                                    r.sent.len(),
                                    r.failed.len(),
                                    r.due,
                                    r.eligible
                                );
                                if let Some(f) = r.failed.first() {
                                    cx.toasts.error(format!("{text} — {}: {}", f.email, f.error));
                                } else if r.sent.is_empty() {
                                    cx.toasts.info(text);
                                } else {
                                    cx.toasts.success(text);
                                }
                            }
                        }
                        None => {}
                    }
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }

        if let Some(ok) = self.confirm.show(ui.ctx()) {
            let tag = self.confirm.tag.clone();
            if ok {
                let api = cx.api.clone();
                match tag.as_str() {
                    "start" => {
                        if let Some((tv, dl, iv)) = self.pending.take() {
                            self.act_kind = Some(Kind::Start);
                            self.act.start(ui.ctx(), move || {
                                api.post("/api/admin/fw-update", &json!({"action": "start", "targetVersion": tv, "deadline": dl, "intervalDays": iv}))
                            });
                        }
                    }
                    "stop" => {
                        self.act_kind = Some(Kind::Stop);
                        self.act.start(ui.ctx(), move || api.post("/api/admin/fw-update", &json!({"action": "stop"})));
                    }
                    "send" => {
                        self.act_kind = Some(Kind::Send);
                        self.act.start(ui.ctx(), move || api.post("/api/admin/fw-update", &json!({"action": "send"})));
                    }
                    _ => {}
                }
            } else {
                self.pending = None;
            }
        }

        let busy = self.act.is_running();
        let loading = self.data.is_loading();
        let p = pal(ui);
        let now = now_ms();

        ui::page(ui, |ui| {
            ui::page_header(ui, "Aktualizacje firmware", "Kampania mailowa „Zaktualizuj kalkulator” dla urządzeń ze starym firmware", |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.data.invalidate();
                    self.changelog.invalidate();
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            if let Some(err) = self.data.error().map(str::to_string)
                && ui::error_retry(ui, &err)
            {
                self.data.invalidate();
            }

            let Some(ov) = self.data.data().cloned() else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie danych floty…"));
                }
                return;
            };
            let target = ref_target(&ov);

            // --- kafelki -----------------------------------------------------------------
            let outdated_total = ov.outdated.len() as i64;
            let paired_total: i64 = ov.versions.iter().map(|b| b.paired).sum();
            ui::columns(ui, 4, |cols| {
                ui::stat(&mut cols[0], "Urządzenia", &fmt::int(ov.total_devices), &format!("sparowane: {}", fmt::int(paired_total)), Tone::Neutral);
                ui::stat(&mut cols[1], "Wersja odniesienia", &target, if ov.campaign.as_ref().is_some_and(|c| c.active) { "z aktywnej kampanii" } else { "najnowsze wydanie" }, Tone::Info);
                ui::stat(
                    &mut cols[2],
                    "Nieaktualne",
                    &fmt::int(outdated_total),
                    "starsze niż wersja odniesienia",
                    if outdated_total > 0 { Tone::Warning } else { Tone::Success },
                );
                let (txt, tone, hint) = match &ov.campaign {
                    Some(c) if c.active => ("Aktywna", Tone::Success, format!("pozostało: {}", days_left(c.deadline, now))),
                    Some(_) => ("Zatrzymana", Tone::Neutral, "ostatnia kampania zakończona".to_string()),
                    None => ("Brak", Tone::Neutral, "żadna nie była uruchomiona".to_string()),
                };
                ui::stat(&mut cols[3], "Kampania", txt, &hint, tone);
            });

            // --- kampania + nowa kampania -------------------------------------------------
            ui::columns(ui, 2, |cols| {
                ui::section(&mut cols[0], "Kampania", |ui| {
                    if let Some(c) = &ov.campaign {
                        if c.active { ui::badge(ui, "Aktywna", Tone::Success) } else { ui::badge(ui, "Zatrzymana", Tone::Danger) };
                    }
                }, |ui| {
                    let Some(c) = &ov.campaign else {
                        ui::muted(ui, "Żadna kampania nie została jeszcze uruchomiona. Maile nie wychodzą, dopóki nie klikniesz „Uruchom kampanię”.");
                        return;
                    };
                    ui::kv_grid(ui, "fw_campaign", |ui| {
                        ui::kv(ui, "Wersja docelowa", theme::mono(&c.target_version));
                        ui::kv(ui, "Przypomnienie co", RichText::new(format!("{} dni", c.interval_days)));
                        ui::kv(ui, "Termin", RichText::new(fmt::datetime(&Value::from(c.deadline))));
                        if c.active {
                            ui::kv(ui, "Pozostało", RichText::new(days_left(c.deadline, now)));
                        }
                        ui::kv(ui, "Utworzona", RichText::new(fmt::datetime(&Value::from(c.created_at))));
                        if let Some(s) = c.stopped_at {
                            ui::kv(ui, "Zatrzymana", RichText::new(fmt::datetime(&Value::from(s))));
                        }
                        ui::kv(ui, "Nieaktualne przy starcie", RichText::new(fmt::int(c.outdated_devices)));
                    });
                    if let Some(s) = &ov.stats {
                        ui::divider(ui);
                        let pct = if s.targets_at_start > 0 { format!("{}%", (s.users_updated * 100 + s.targets_at_start / 2) / s.targets_at_start) } else { String::new() };
                        ui::kv_grid(ui, "fw_stats", |ui| {
                            ui::kv(ui, "Wysłanych maili", RichText::new(fmt::int(s.notices_sent)));
                            ui::kv(ui, "Powiadomionych użytkowników", RichText::new(fmt::int(s.users_notified)));
                            ui::kv(ui, "Do powiadomienia przy starcie", RichText::new(fmt::int(s.targets_at_start)));
                            ui::kv(ui, "Zaktualizowali od startu", RichText::new(if pct.is_empty() { fmt::int(s.users_updated) } else { format!("{} ({pct})", fmt::int(s.users_updated)) }));
                            ui::kv(ui, "Nadal nieaktualni", RichText::new(fmt::int(s.users_outdated_now)));
                            ui::kv(ui, "Do wysłania w najbliższym przebiegu", RichText::new(fmt::int(s.users_due_now)));
                        });
                    }
                    if c.active {
                        ui::divider(ui);
                        ui.horizontal(|ui| {
                            if ui.add_enabled_ui(!busy, |ui| ui::button(ui, icons::PAPER_PLANE_TILT, "Wyślij teraz")).inner.clicked() {
                                self.confirm.open(
                                    "Wysłać maile teraz?",
                                    "Uruchomi przebieg wysyłki od razu (max 50 maili). Użytkownicy, którym przypomnienie należy się dopiero później, jej nie dostaną.",
                                    "Wyślij",
                                    false,
                                    "send",
                                );
                            }
                            if ui.add_enabled_ui(!busy, |ui| ui::button_danger(ui, icons::STOP, "Zatrzymaj kampanię")).inner.clicked() {
                                self.confirm.open("Zatrzymać kampanię?", "Maile przestaną wychodzić, baner w panelu klienta zniknie.", "Zatrzymaj", true, "stop");
                            }
                        });
                    }
                });

                ui::section(&mut cols[1], "Nowa kampania", |_| {}, |ui| {
                    ui.horizontal_wrapped(|ui| {
                        ui::field(ui, "Wersja docelowa", |ui| {
                            ui.add(egui::TextEdit::singleline(&mut self.target).desired_width(120.0).font(egui::TextStyle::Monospace).hint_text(ov.defaults.target_version.as_str()));
                        });
                        ui::field(ui, "Termin (RRRR-MM-DD GG:MM)", |ui| {
                            ui.add(egui::TextEdit::singleline(&mut self.deadline).desired_width(170.0).hint_text("2026-12-31 18:00"));
                        });
                        ui::field(ui, "Przypomnienie co (dni)", |ui| {
                            ui.add(egui::TextEdit::singleline(&mut self.interval).desired_width(60.0));
                        });
                    });
                    if let Some(e) = &self.form_error {
                        ui::callout(ui, Tone::Danger, e);
                    }
                    ui::faint(ui, "Po starcie serwer co godzinę wysyła maile (max 50 na przebieg) do właścicieli sparowanych urządzeń z wersją niższą niż docelowa, widzianych w ostatnich 180 dniach. Po terminie kampania wyłącza się sama. Start nowej kampanii kończy poprzednią.");
                    if ui.add_enabled_ui(!busy, |ui| ui::button_primary(ui, icons::ROCKET_LAUNCH, if busy { "Zapisywanie…" } else { "Uruchom kampanię" })).inner.clicked() {
                        self.begin_start(&ov);
                    }
                });
            });

            // --- flota wg wersji -------------------------------------------------------------
            ui::section(ui, &format!("Flota wg wersji firmware ({})", fmt::int(ov.total_devices)), |ui| {
                ui::faint(ui, format!("na czerwono wersje niższe niż {target}"));
            }, |ui| {
                if ov.versions.is_empty() {
                    ui::empty(ui, icons::CPU, "Brak urządzeń", "");
                    return;
                }
                ui::table(ui, "fw_versions")
                    .column(egui_extras::Column::exact(140.0))
                    .column(egui_extras::Column::exact(110.0))
                    .column(egui_extras::Column::exact(110.0))
                    .column(egui_extras::Column::remainder().at_least(200.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Wersja"));
                        h.col(|ui| ui::th(ui, "Urządzeń"));
                        h.col(|ui| ui::th(ui, "Sparowanych"));
                        h.col(|ui| ui::th(ui, "Ostatnio widziane"));
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, ov.versions.len(), |mut row| {
                            let b = &ov.versions[row.index()];
                            let old = is_outdated(&b.version, &target);
                            row.col(|ui| {
                                let name = if b.version.is_empty() { "brak" } else { &b.version };
                                ui.label(theme::mono(name).color(if old { p.danger } else { p.success }));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(fmt::int(b.count)).color(p.text));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(fmt::int(b.paired)).color(p.text_muted));
                            });
                            row.col(|ui| match b.last_seen {
                                Some(ms) => {
                                    let v = Value::from(ms);
                                    ui.label(RichText::new(format!("{} · {}", fmt::relative(&v), fmt::datetime(&v))).color(p.text_muted));
                                }
                                None => {
                                    ui.label(RichText::new("nigdy").color(p.text_faint));
                                }
                            });
                        });
                    });
            });

            // --- nieaktualne urządzenia ------------------------------------------------------
            ui::section(ui, &format!("Nieaktualne urządzenia ({})", fmt::int(outdated_total)), |ui| {
                ui::faint(ui, "mail dostają tylko sparowane i aktywne (widziane ≤180 dni)");
            }, |ui| {
                if ov.outdated.is_empty() {
                    ui::empty(ui, icons::CHECK_CIRCLE, "Wszystkie urządzenia są aktualne", "");
                    return;
                }
                ui::table(ui, "fw_outdated")
                    .column(egui_extras::Column::exact(140.0))
                    .column(egui_extras::Column::exact(90.0))
                    .column(egui_extras::Column::exact(270.0))
                    .column(egui_extras::Column::remainder().at_least(180.0).clip(true))
                    .column(egui_extras::Column::exact(80.0))
                    .column(egui_extras::Column::exact(60.0))
                    .column(egui_extras::Column::exact(140.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Urządzenie"));
                        h.col(|ui| ui::th(ui, "Wersja"));
                        h.col(|ui| ui::th(ui, "Ostatnio widziane"));
                        h.col(|ui| ui::th(ui, "Właściciel"));
                        h.col(|ui| ui::th(ui, "Aktywne"));
                        h.col(|ui| ui::th(ui, "Maili"));
                        h.col(|ui| ui::th(ui, "Ostatni mail"));
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, ov.outdated.len(), |mut row| {
                            let d = &ov.outdated[row.index()];
                            row.col(|ui| {
                                ui.label(theme::mono(&d.device_id).color(p.accent));
                            });
                            row.col(|ui| {
                                let v = d.firmware_version.as_deref().filter(|v| !v.is_empty()).unwrap_or("brak");
                                ui.label(theme::mono(v).color(p.danger));
                            });
                            row.col(|ui| match d.last_seen {
                                Some(ms) => {
                                    let v = Value::from(ms);
                                    ui.label(RichText::new(format!("{} · {}", fmt::relative(&v), fmt::datetime(&v))).color(p.text_muted));
                                }
                                None => {
                                    ui.label(RichText::new("nigdy").color(p.text_faint));
                                }
                            });
                            row.col(|ui| match &d.email {
                                Some(e) => {
                                    ui.label(RichText::new(e).color(p.text));
                                }
                                None => {
                                    ui.label(RichText::new("niesparowane").color(p.text_faint));
                                }
                            });
                            row.col(|ui| {
                                if d.active { ui::badge(ui, "Tak", Tone::Success) } else { ui::badge(ui, "Nie", Tone::Neutral) };
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(d.notice_count.to_string()).color(p.text_muted));
                            });
                            row.col(|ui| match d.last_notice_at {
                                Some(ms) => {
                                    ui.label(RichText::new(fmt::datetime(&ms_value(Some(ms)))).color(p.text_muted));
                                }
                                None => {
                                    ui.label(RichText::new("—").color(p.text_faint));
                                }
                            });
                        });
                    });
            });

            // --- historia wydań ----------------------------------------------------------------
            let log = self.changelog.data().cloned();
            ui::section(ui, "Historia wydań", |ui| {
                if let Some(l) = &log
                    && !l.latest.is_empty()
                {
                    ui::badge(ui, &format!("najnowsze: {}", l.latest), Tone::Info);
                }
            }, |ui| {
                let Some(log) = &log else {
                    if let Some(e) = self.changelog.error().map(str::to_string) {
                        ui::callout(ui, Tone::Warning, &format!("Nie udało się pobrać historii wydań: {e}"));
                    } else {
                        ui::spinner_row(ui, "Ładowanie historii wydań…");
                    }
                    return;
                };
                if log.releases.is_empty() {
                    ui::empty(ui, icons::CLOCK_COUNTER_CLOCKWISE, "Brak historii wydań", "Serwer nie ma jeszcze pliku releases.json.");
                    return;
                }
                for (i, r) in log.releases.iter().enumerate() {
                    if i > 0 {
                        ui::divider(ui);
                    }
                    ui.horizontal(|ui| {
                        ui.label(theme::mono(&r.v).color(p.text));
                        if r.v == log.latest {
                            ui::badge(ui, "najnowsze", Tone::Success);
                        }
                        if !r.date.is_empty() {
                            ui::faint(ui, r.date.clone());
                        }
                    });
                    if r.notes.trim().is_empty() {
                        ui::faint(ui, "brak notatek");
                    } else {
                        ui.label(RichText::new(r.notes.trim()).color(p.text_muted));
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
    fn target_version_format() {
        assert!(valid_target_version("2.1.8"));
        assert!(valid_target_version("1234.0.99"));
        assert!(!valid_target_version("2.1"));
        assert!(!valid_target_version("v2.1.8"));
        assert!(!valid_target_version("2.1.8-beta"));
        assert!(!valid_target_version("12345.1.1"));
        assert!(!valid_target_version("a.b.c"));
        assert!(!valid_target_version(""));
    }

    #[test]
    fn semver_and_outdated() {
        assert_eq!(parse_semver("v2.1.8-rc1"), Some([2, 1, 8]));
        assert_eq!(parse_semver("garbage"), None);
        assert!(is_outdated("2.1.7", "2.1.8"));
        assert!(!is_outdated("2.1.8", "2.1.8"));
        assert!(!is_outdated("2.2.0", "2.1.8"));
        assert!(is_outdated("", "2.1.8"));
        assert!(is_outdated("1.9.9", "2.0.0"));
        assert!(!is_outdated("1.0.0", "zle"));
    }

    #[test]
    fn deadline_validation() {
        use chrono::{Duration, Local};
        let now = Local::now().timestamp_millis();
        let fmt = |d: Duration| (Local::now() + d).format("%Y-%m-%d %H:%M").to_string();
        assert!(parse_deadline(&fmt(Duration::days(5)), now).is_ok());
        assert!(parse_deadline(&fmt(Duration::days(-1)), now).unwrap_err().contains("przyszłości"));
        assert!(parse_deadline(&fmt(Duration::days(120)), now).unwrap_err().contains("90"));
        assert!(parse_deadline("jutro", now).is_err());
    }

    #[test]
    fn interval_and_days_left() {
        assert_eq!(parse_interval("2"), Ok(2));
        assert!(parse_interval("0").is_err());
        assert!(parse_interval("15").is_err());
        assert!(parse_interval("x").is_err());
        assert_eq!(days_left(0, 10), "termin minął");
        assert_eq!(days_left(2 * DAY_MS + 3 * 3_600_000, 0), "2 dni 3 godz.");
        assert_eq!(days_left(5 * 3_600_000, 0), "5 godz.");
    }

    #[test]
    fn parses_overview_with_nulls() {
        let v = json!({"ok": true, "defaults": {"targetVersion": "2.1.8", "durationDays": 14, "intervalDays": 2},
            "totalDevices": 1, "versions": [{"version": "", "count": 1, "paired": 0, "lastSeen": null}],
            "outdated": [], "campaign": null, "stats": null});
        let ov: Overview = kalkmate_core::serde_json::from_value(v).unwrap();
        assert_eq!(ov.versions[0].last_seen, None);
        assert!(ov.campaign.is_none());
    }
}
