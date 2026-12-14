//! Program partnerski — odpowiednik `/admin/partnerzy` w panelu WWW (website/src/app/admin/partnerzy).
//!
//! API: GET /api/admin/affiliates → { affiliates, payouts };
//! PATCH /api/admin/affiliates?payout=ID { status: "paid" | "rejected", note? } (mail do klienta idzie z serwera);
//! PATCH /api/admin/affiliates?code=KOD { active: bool }.
//! IBAN jest daną wrażliwą: domyślnie zamaskowany (pierwsza i ostatnia grupa), podgląd i kopiowanie na żądanie.

use std::collections::HashSet;
use std::time::{Duration, Instant};

use kalkmate_core::egui::{self, Align, Layout, RichText};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{Value, json};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{Action, Ctx, Page, Remote, Route, Tone, enc, fmt, icons, ui};

const REFRESH_SECS: f32 = 30.0;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Tier {
    key: String,
    pct: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase", default)]
struct Affiliate {
    code: String,
    user_id: String,
    email: Option<String>,
    active: i64,
    units: i64,
    earned_cents: i64,
    paid_out_cents: i64,
    available_cents: i64,
    pending_cents: i64,
    tier: Tier,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase", default)]
struct Payout {
    id: String,
    user_id: String,
    email: Option<String>,
    /// „cash” albo „tokens”.
    kind: String,
    amount_cents: i64,
    tokens: Option<i64>,
    /// requested | paid | rejected | done
    status: String,
    iban: Option<String>,
    holder: Option<String>,
    created_at: i64,
    processed_at: Option<i64>,
    note: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Data {
    affiliates: Vec<Affiliate>,
    payouts: Vec<Payout>,
}

impl Payout {
    fn is_todo(&self) -> bool {
        self.kind == "cash" && self.status == "requested"
    }

    fn who(&self) -> String {
        self.email.clone().unwrap_or_else(|| self.user_id.clone())
    }
}

/// Nazwy poziomów (lib/affiliates.ts AFFILIATE_TIERS).
fn tier_name(key: &str) -> &str {
    match key {
        "start" => "Start",
        "bronze" => "Brąz",
        "silver" => "Srebro",
        "gold" => "Złoto",
        "diamond" => "Diament",
        other => other,
    }
}

fn pln(cents: i64) -> String {
    fmt::money(cents, "pln")
}

fn ms(v: i64) -> Value {
    Value::from(v)
}

fn dt_ms(v: Option<i64>) -> String {
    v.map_or_else(|| "—".into(), |v| fmt::datetime(&ms(v)))
}

/// „PL61 1090 1014 0000 0712 1981 2874” (grupy po 4).
fn group_iban(iban: &str) -> String {
    let compact: String = iban.chars().filter(|c| !c.is_whitespace()).collect();
    compact.chars().collect::<Vec<_>>().chunks(4).map(|c| c.iter().collect::<String>()).collect::<Vec<_>>().join(" ")
}

/// Maska: zostaje pierwsza i ostatnia grupa, środek to „•••• ••••”.
fn mask_iban(iban: &str) -> String {
    let grouped = group_iban(iban);
    let groups: Vec<&str> = grouped.split(' ').collect();
    if groups.len() <= 2 {
        return grouped;
    }
    let mut out = vec![groups[0].to_string()];
    out.extend(std::iter::repeat_n("••••".to_string(), (groups.len() - 2).min(2)));
    out.push(groups[groups.len() - 1].to_string());
    out.join(" ")
}

#[derive(Clone)]
enum Op {
    MarkPaid,
    Reject,
    Toggle,
}

struct Pending {
    op: Op,
    /// Opis do komunikatu o błędzie.
    what: String,
}

#[derive(Default)]
struct RejectPrompt {
    open: bool,
    fresh: bool,
    id: Option<egui::Id>,
    payout_id: String,
    text: String,
    note: String,
}

#[derive(Default)]
pub struct AffiliatesPage {
    data: Remote<Data>,
    affiliates: Vec<Affiliate>,
    payouts: Vec<Payout>,
    act: Action<Value>,
    pending: Option<Pending>,
    last_req: Option<Instant>,
    confirm: ui::Confirm,
    /// Co zatwierdza `confirm`: (rodzaj, id wypłaty albo kod).
    confirm_target: Option<(String, String)>,
    reject: RejectPrompt,
    /// Wypłaty z odsłoniętym IBAN-em.
    revealed: HashSet<String>,
    search: String,
    busy_key: String,
    /// Skopiowano IBAN w tej klatce (pokaż powiadomienie).
    copied: bool,
}

impl Page for AffiliatesPage {
    fn on_enter(&mut self, _route: &Route) {
        self.data.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // Ładowanie i auto-odświeżanie (najwyżej co 30 s)
        let stale = self.last_req.is_some_and(|t| t.elapsed().as_secs_f32() > REFRESH_SECS);
        if self.data.needs_load() || (stale && !self.data.is_loading()) {
            let api = cx.api.clone();
            self.last_req = Some(Instant::now());
            self.data.request(ui.ctx(), move || api.get("/api/admin/affiliates"));
        }
        ui.ctx().request_repaint_after(Duration::from_secs(REFRESH_SECS as u64 + 1));
        if self.data.just_loaded() {
            if let Some(d) = self.data.take() {
                self.affiliates = d.affiliates;
                self.payouts = d.payouts;
            }
            self.data.set(Data::default());
        }

        self.poll_action(cx);
        self.dialogs(ui.ctx(), cx);

        let loading = self.data.is_loading();
        let busy = self.act.is_running();
        let first_load = loading && self.affiliates.is_empty() && self.payouts.is_empty();
        let affiliates = std::mem::take(&mut self.affiliates);
        let payouts = std::mem::take(&mut self.payouts);

        ui::page(ui, |ui| {
            ui::page_header(ui, "Program partnerski", "Kody partnerów, prowizje i wypłaty (kwoty w PLN)", |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.data.invalidate();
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
            if first_load {
                ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie danych partnerów…"));
                return;
            }

            self.stats_ui(ui, &affiliates, &payouts);
            self.todo_ui(ui, &payouts, busy);
            self.partners_ui(ui, cx, &affiliates, busy);
            self.history_ui(ui, &payouts);
        });

        self.affiliates = affiliates;
        self.payouts = payouts;
        if std::mem::take(&mut self.copied) {
            cx.toasts.info("Skopiowano IBAN do schowka");
        }
    }
}

impl AffiliatesPage {
    // --- wyniki akcji ----------------------------------------------------------------------

    fn poll_action(&mut self, cx: &mut Ctx) {
        let Some(res) = self.act.poll() else { return };
        let pending = self.pending.take();
        self.busy_key.clear();
        match res {
            Ok(v) => {
                self.data.invalidate();
                let mailed = v.get("mailed").and_then(Value::as_bool).unwrap_or(false);
                match pending.map(|p| p.op) {
                    Some(Op::MarkPaid) => cx.toasts.success(if mailed { "Oznaczono jako wypłacone, klient dostał maila" } else { "Oznaczono jako wypłacone (mail nie poszedł)" }),
                    Some(Op::Reject) => cx.toasts.success(if mailed { "Odrzucono, klient dostał maila" } else { "Odrzucono (mail nie poszedł)" }),
                    Some(Op::Toggle) => {
                        let active = v.get("active").and_then(Value::as_bool).unwrap_or(false);
                        cx.toasts.success(if active { "Kod włączony" } else { "Kod wyłączony" });
                    }
                    None => {}
                }
            }
            Err(e) => {
                let what = pending.map(|p| p.what).unwrap_or_else(|| "Nie udało się zapisać zmiany".into());
                cx.toasts.error(format!("{what}: {e}"));
                self.data.invalidate();
            }
        }
    }

    fn patch(&mut self, ctx: &egui::Context, cx: &mut Ctx, url: String, body: Value, pending: Pending, key: &str) {
        if self.act.is_running() {
            return;
        }
        self.pending = Some(pending);
        self.busy_key = key.to_string();
        let api = cx.api.clone();
        self.act.start(ctx, move || api.patch(&url, &body));
    }

    fn dialogs(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        match self.confirm.show(ctx) {
            Some(true) => {
                if let Some((kind, key)) = self.confirm_target.take() {
                    match kind.as_str() {
                        "paid" => self.patch(
                            ctx,
                            cx,
                            format!("/api/admin/affiliates?payout={}", enc(&key)),
                            json!({ "status": "paid" }),
                            Pending { op: Op::MarkPaid, what: "Nie udało się oznaczyć wypłaty".into() },
                            &key,
                        ),
                        "disable" => self.patch(
                            ctx,
                            cx,
                            format!("/api/admin/affiliates?code={}", enc(&key)),
                            json!({ "active": false }),
                            Pending { op: Op::Toggle, what: "Nie udało się wyłączyć kodu".into() },
                            &key,
                        ),
                        _ => {}
                    }
                }
            }
            Some(false) => self.confirm_target = None,
            None => {}
        }

        if !self.reject.open {
            return;
        }
        let mut result = None;
        let modal_id = self.reject.id.unwrap_or_else(|| egui::Id::unique("affiliates_reject"));
        let modal = egui::Modal::new(modal_id).show(ctx, |ui| {
            ui.set_width(440.0);
            let p = pal(ui);
            ui.label(theme::h2("Odrzucić wypłatę?").color(p.text));
            ui.add_space(6.0);
            ui.label(RichText::new(&self.reject.text).color(p.text_muted));
            ui.add_space(10.0);
            ui::field(ui, "Powód (trafi do klienta w mailu)", |ui| {
                let edit = ui.add(egui::TextEdit::multiline(&mut self.reject.note).desired_rows(3).desired_width(f32::INFINITY).char_limit(500));
                if std::mem::take(&mut self.reject.fresh) {
                    edit.request_focus();
                }
            });
            ui.add_space(14.0);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if ui::button_danger(ui, "", "Odrzuć wypłatę").clicked() {
                    result = Some(true);
                }
                if ui::button(ui, "", "Anuluj").clicked() {
                    result = Some(false);
                }
            });
        });
        if modal.should_close() && result.is_none() {
            result = Some(false);
        }
        match result {
            Some(true) => {
                self.reject.open = false;
                let id = self.reject.payout_id.clone();
                let note = self.reject.note.trim().to_string();
                self.patch(
                    ctx,
                    cx,
                    format!("/api/admin/affiliates?payout={}", enc(&id)),
                    json!({ "status": "rejected", "note": note }),
                    Pending { op: Op::Reject, what: "Nie udało się odrzucić wypłaty".into() },
                    &id,
                );
            }
            Some(false) => self.reject.open = false,
            None => {}
        }
    }

    // --- sekcje ------------------------------------------------------------------------------

    fn stats_ui(&self, ui: &mut egui::Ui, affiliates: &[Affiliate], payouts: &[Payout]) {
        let todo: Vec<&Payout> = payouts.iter().filter(|p| p.is_todo()).collect();
        let todo_sum: i64 = todo.iter().map(|p| p.amount_cents).sum();
        let active = affiliates.iter().filter(|a| a.active != 0).count();
        let available: i64 = affiliates.iter().map(|a| a.available_cents.max(0)).sum();
        let paid_out: i64 = affiliates.iter().map(|a| a.paid_out_cents).sum();
        ui::columns(ui, 4, |cols| {
            ui::stat(&mut cols[0], "Wypłaty do zrobienia", &todo.len().to_string(), &if todo.is_empty() { "brak zleceń".to_string() } else { format!("razem {}", pln(todo_sum)) }, if todo.is_empty() { Tone::Neutral } else { Tone::Warning });
            ui::stat(&mut cols[1], "Partnerzy", &affiliates.len().to_string(), &format!("aktywnych: {active}"), Tone::Neutral);
            ui::stat(&mut cols[2], "Saldo do wypłaty", &pln(available), "dostępne u wszystkich partnerów", Tone::Accent);
            ui::stat(&mut cols[3], "Wypłacone / wymienione", &pln(paid_out), "od początku programu", Tone::Neutral);
        });
    }

    fn todo_ui(&mut self, ui: &mut egui::Ui, payouts: &[Payout], busy: bool) {
        let todo: Vec<&Payout> = payouts.iter().filter(|p| p.is_todo()).collect();
        let p = pal(ui);
        ui::section(ui, &format!("Wypłaty do zrobienia ({})", todo.len()), |_| {}, |ui| {
            ui.spacing_mut().item_spacing.y = 6.0;
            ui::faint(ui, "Zrób przelew ręcznie, potem oznacz jako wypłacone — klient dostanie maila.");
            ui.add_space(6.0);
            if todo.is_empty() {
                ui::empty(ui, icons::CHECK_CIRCLE, "Brak zleconych wypłat", "");
                return;
            }
            for (i, po) in todo.iter().enumerate() {
                if i > 0 {
                    ui::divider(ui);
                }
                ui.add_space(6.0);
                ui.horizontal_wrapped(|ui| {
                    ui.label(theme::mono(pln(po.amount_cents)).size(18.0).color(p.text));
                    ui.label(RichText::new(po.who()).color(p.text));
                    ui::faint(ui, dt_ms(Some(po.created_at)));
                });
                ui.horizontal_wrapped(|ui| {
                    ui.label(RichText::new("Odbiorca:").color(p.text_muted));
                    ui.label(RichText::new(po.holder.as_deref().unwrap_or("—")).family(theme::medium()).color(p.text));
                });
                if let Some(iban) = &po.iban {
                    ui.horizontal(|ui| {
                        self.iban_ui(ui, &po.id, iban);
                    });
                }
                ui.add_space(4.0);
                ui.horizontal(|ui| {
                    let this_busy = busy && self.busy_key == po.id;
                    if ui.add_enabled_ui(!busy, |ui| ui::button_primary(ui, icons::CHECK, "Oznacz jako wypłacone")).inner.clicked() {
                        let iban = po.iban.as_deref().map(mask_iban).unwrap_or_else(|| "?".into());
                        self.confirm.open(
                            "Przelew został wysłany?",
                            &format!("Potwierdzasz, że przelew {} na {} ({}) został wysłany? Klient dostanie maila.", pln(po.amount_cents), iban, po.holder.as_deref().unwrap_or("?")),
                            "Tak, wysłany",
                            false,
                            "payout-paid",
                        );
                        self.confirm_target = Some(("paid".into(), po.id.clone()));
                    }
                    if ui.add_enabled_ui(!busy, |ui| ui::button_danger(ui, icons::X, "Odrzuć")).inner.clicked() {
                        self.reject = RejectPrompt {
                            open: true,
                            fresh: true,
                            id: Some(egui::Id::unique("affiliates_reject")),
                            payout_id: po.id.clone(),
                            text: format!("Wypłata {} dla {}. Kwota wróci do salda partnera.", pln(po.amount_cents), po.who()),
                            note: String::new(),
                        };
                    }
                    if this_busy {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                });
                ui.add_space(6.0);
            }
        });
    }

    /// IBAN zamaskowany + „pokaż” + „kopiuj” (kopiowanie zawsze pełnego numeru).
    fn iban_ui(&mut self, ui: &mut egui::Ui, key: &str, iban: &str) {
        let p = pal(ui);
        let shown = self.revealed.contains(key);
        let text = if shown { group_iban(iban) } else { mask_iban(iban) };
        egui::Frame::new().fill(p.surface_alt).corner_radius(6).inner_margin(egui::Margin::symmetric(10, 4)).show(ui, |ui| {
            ui.label(theme::mono(text).color(if shown { p.accent } else { p.text_muted }));
        });
        let (icon, tip) = if shown { (icons::EYE_SLASH, "Ukryj IBAN") } else { (icons::EYE, "Pokaż IBAN") };
        if ui::icon_button(ui, icon, tip).clicked() {
            if shown {
                self.revealed.remove(key);
            } else {
                self.revealed.insert(key.to_string());
            }
        }
        if ui::icon_button(ui, icons::COPY, "Kopiuj IBAN").clicked() {
            ui.ctx().copy_text(iban.split_whitespace().collect::<String>());
            self.copied = true;
        }
    }

    fn partners_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, affiliates: &[Affiliate], busy: bool) {
        let p = pal(ui);
        let q = self.search.trim().to_lowercase();
        let shown: Vec<&Affiliate> = affiliates
            .iter()
            .filter(|a| q.is_empty() || a.code.to_lowercase().contains(&q) || a.email.as_deref().unwrap_or(&a.user_id).to_lowercase().contains(&q))
            .collect();
        let mut toggle: Option<(String, bool)> = None;
        ui::section(
            ui,
            &format!("Partnerzy ({})", affiliates.len()),
            |ui| {
                ui::search(ui, &mut self.search, "Szukaj kodu lub e-maila…", 240.0);
            },
            |ui| {
                if shown.is_empty() {
                    ui::empty(ui, icons::HANDSHAKE, if affiliates.is_empty() { "Brak partnerów" } else { "Brak wyników" }, "");
                    return;
                }
                ui::table(ui, "affiliates_table")
                    .column(egui_extras::Column::exact(120.0))
                    .column(egui_extras::Column::remainder().at_least(150.0).clip(true))
                    .column(egui_extras::Column::exact(100.0))
                    .column(egui_extras::Column::exact(64.0))
                    .column(egui_extras::Column::exact(116.0))
                    .column(egui_extras::Column::exact(104.0))
                    .column(egui_extras::Column::exact(116.0))
                    .column(egui_extras::Column::exact(104.0))
                    .column(egui_extras::Column::exact(96.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        for t in ["Kod", "E-mail", "Status", "Szt.", "Poziom", "Zarobione", "Wypłacone / wym.", "Dostępne", "W drodze"] {
                            h.col(|ui| ui::th(ui, t));
                        }
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, shown.len(), |mut row| {
                            let a = shown[row.index()];
                            row.col(|ui| {
                                ui.label(theme::mono(&a.code).color(p.accent));
                            });
                            row.col(|ui| match &a.email {
                                Some(e) => {
                                    ui.label(RichText::new(e).color(p.text));
                                }
                                None => {
                                    ui.label(theme::mono(&a.user_id).color(p.text_faint));
                                }
                            });
                            row.col(|ui| {
                                let on = a.active != 0;
                                let (t, tone) = if on { ("Aktywny", Tone::Success) } else { ("Wyłączony", Tone::Danger) };
                                let tip = if on { "Kliknij, aby wyłączyć kod" } else { "Kliknij, aby włączyć kod" };
                                let r = ui::badge(ui, t, tone).interact(egui::Sense::click()).on_hover_text(tip).on_hover_cursor(egui::CursorIcon::PointingHand);
                                if r.clicked() && !busy {
                                    toggle = Some((a.code.clone(), on));
                                }
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(a.units.to_string()).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(RichText::new(format!("{} ({}%)", tier_name(&a.tier.key), a.tier.pct)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(pln(a.earned_cents)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(pln(a.paid_out_cents)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                let c = if a.available_cents < 0 { p.danger } else { p.success };
                                ui.label(theme::mono(pln(a.available_cents)).color(c));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(pln(a.pending_cents)).color(p.text_faint));
                            });
                        });
                    });
            },
        );
        if let Some((code, was_active)) = toggle {
            if was_active {
                self.confirm.open("Wyłączyć kod?", &format!("Wyłączyć kod {code}? Kupujący nie będą mogli go użyć."), "Wyłącz kod", true, "code-off");
                self.confirm_target = Some(("disable".into(), code));
            } else {
                let ctx = ui.ctx().clone();
                self.patch(
                    &ctx,
                    cx,
                    format!("/api/admin/affiliates?code={}", enc(&code)),
                    json!({ "active": true }),
                    Pending { op: Op::Toggle, what: "Nie udało się włączyć kodu".into() },
                    &code,
                );
            }
        }
    }

    fn history_ui(&mut self, ui: &mut egui::Ui, payouts: &[Payout]) {
        let p = pal(ui);
        let history: Vec<&Payout> = payouts.iter().filter(|p| !p.is_todo()).collect();
        ui::section(ui, &format!("Historia wypłat i wymian ({})", history.len()), |_| {}, |ui| {
            if history.is_empty() {
                ui::empty(ui, icons::CLOCK_COUNTER_CLOCKWISE, "Brak historii", "");
                return;
            }
            let mut toggle_reveal: Option<String> = None;
            let mut copy: Option<String> = None;
            ui::table(ui, "payout_history")
                .column(egui_extras::Column::exact(122.0))
                .column(egui_extras::Column::exact(122.0))
                .column(egui_extras::Column::exact(150.0).clip(true))
                .column(egui_extras::Column::exact(76.0))
                .column(egui_extras::Column::exact(90.0))
                .column(egui_extras::Column::exact(96.0))
                .column(egui_extras::Column::remainder().at_least(200.0).clip(true))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    for t in ["Zlecono", "Rozliczono", "E-mail", "Rodzaj", "Kwota", "Status", "Szczegóły"] {
                        h.col(|ui| ui::th(ui, t));
                    }
                })
                .body(|body| {
                    body.rows(ui::ROW_HEIGHT, history.len(), |mut row| {
                        let po = history[row.index()];
                        row.col(|ui| {
                            ui.label(RichText::new(dt_ms(Some(po.created_at))).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(dt_ms(po.processed_at)).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(po.who()).color(p.text));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(if po.kind == "tokens" { "Tokeny AI" } else { "Przelew" }).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(theme::mono(pln(po.amount_cents)).color(p.text));
                        });
                        row.col(|ui| {
                            let (t, tone) = match po.status.as_str() {
                                "paid" => ("Wypłacono", Tone::Success),
                                "done" => ("Wymieniono", Tone::Info),
                                "rejected" => ("Odrzucono", Tone::Danger),
                                "requested" => ("Zlecono", Tone::Warning),
                                other => (other, Tone::Neutral),
                            };
                            ui::badge(ui, t, tone);
                        });
                        row.col(|ui| {
                            if po.kind == "tokens" {
                                ui.label(RichText::new(format!("{} tokenów", fmt::int(po.tokens.unwrap_or(0)))).color(p.text_muted));
                            } else {
                                if let Some(h) = &po.holder {
                                    ui.label(RichText::new(h).color(p.text_muted));
                                }
                                if let Some(iban) = &po.iban {
                                    let shown = self.revealed.contains(&po.id);
                                    ui.label(theme::mono(if shown { group_iban(iban) } else { mask_iban(iban) }).color(p.text_faint));
                                    if ui::icon_button(ui, if shown { icons::EYE_SLASH } else { icons::EYE }, if shown { "Ukryj IBAN" } else { "Pokaż IBAN" }).clicked() {
                                        toggle_reveal = Some(po.id.clone());
                                    }
                                    if ui::icon_button(ui, icons::COPY, "Kopiuj IBAN").clicked() {
                                        copy = Some(iban.clone());
                                    }
                                }
                            }
                            if let Some(n) = po.note.as_deref().filter(|n| !n.is_empty()) {
                                ui.label(RichText::new(format!("Uwaga: {n}")).color(p.text_faint)).on_hover_text(n);
                            }
                        });
                    });
                });
            if let Some(id) = toggle_reveal
                && !self.revealed.remove(&id)
            {
                self.revealed.insert(id);
            }
            if let Some(iban) = copy {
                ui.ctx().copy_text(iban.split_whitespace().collect::<String>());
                self.copied = true;
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iban_masking_keeps_first_and_last_group() {
        assert_eq!(mask_iban("PL61109010140000071219812874"), "PL61 •••• •••• 2874");
        assert_eq!(group_iban("PL61 1090 1014"), "PL61 1090 1014");
        assert_eq!(mask_iban("PL61"), "PL61");
    }

    #[test]
    fn tier_names_are_polish() {
        assert_eq!(tier_name("bronze"), "Brąz");
        assert_eq!(tier_name("x"), "x");
    }

    #[test]
    fn parses_api_payload() {
        let v = json!({
            "ok": true,
            "affiliates": [{"code": "ABC", "userId": "u1", "active": 1, "units": 3, "earnedCents": 100, "paidOutCents": 0,
                "availableCents": 100, "pendingCents": 0, "tier": {"key": "start", "pct": 5}}],
            "payouts": [{"id": "p1", "userId": "u1", "kind": "cash", "amountCents": 5000, "status": "requested", "createdAt": 1700000000000i64}]
        });
        let d: Data = kalkmate_core::serde_json::from_value(v).unwrap();
        assert_eq!(d.affiliates[0].tier.pct, 5);
        assert!(d.payouts[0].is_todo());
    }
}
