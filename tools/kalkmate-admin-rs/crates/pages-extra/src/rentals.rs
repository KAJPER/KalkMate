//! Wypożyczenia — odpowiednik `/admin/rentals` w panelu WWW (website/src/app/admin/rentals).
//!
//! Kolejność pracy: opłacone → przypisz kalkulator → (nadaj paczkę w zamówieniu) →
//! „Przyjmij zwrot” → reset fabryczny → „Kaucja zwrócona”.
//! API: GET /api/admin/rentals, PATCH /api/admin/rentals/{id} { action, … } gdzie action to
//! assign | pickup | extend | return | deposit | cancel | charge | chargePaid | chargeCancel.

use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use base64::Engine;
use chrono::Local;
use kalkmate_core::egui::{self, Align, Layout, RichText, Vec2};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{Value, json};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{Action, Ctx, Page, Remote, Route, Tone, desktop, enc, fmt, icons, ui};

const REFRESH_SECS: f32 = 30.0;
/// Poniżej tej szerokości lista i szczegóły są jedno pod drugim.
const WIDE_LAYOUT: f32 = 1120.0;
const DETAIL_WIDTH: f32 = 440.0;

// --- cennik obciążeń (website/src/lib/content/rentalCharges.ts) --------------------------

/// (id, opis, cena w groszach, jednostka, tylko dla najmów po `CHARGES_SINCE`)
const CHARGE_ITEMS: &[(&str, &str, i64, &str, bool)] = &[
    ("box", "Brak oryginalnego pudełka", 3000, "", true),
    ("manual", "Brak instrukcji obsługi", 1000, "", true),
    ("cable", "Brak kabla USB-C", 2500, "", false),
    ("screw", "Brak śrubki obudowy", 1000, "szt.", false),
    ("cleaning", "Czyszczenie silnie zabrudzonego kalkulatora", 3000, "", true),
    ("opened", "Rozkręcenie obudowy (sprawdzenie i ponowne złożenie)", 5000, "", false),
    ("scratches", "Głębokie rysy lub obicia obudowy (wymiana panelu)", 8000, "panel", false),
    ("case", "Pęknięta lub złamana obudowa", 15000, "", false),
    ("keyboard", "Uszkodzona klawiatura (wymiana membrany)", 8000, "", false),
    ("camera", "Uszkodzona kamera", 12000, "", false),
    ("screen", "Uszkodzony lub pęknięty ekran", 25000, "", false),
    ("late", "Opóźnienie w odesłaniu (od 3. dnia po końcu najmu)", 1000, "dzień", false),
];
/// Cennik i obowiązek zwrotu „w komplecie” obowiązują najmy zawarte od tej daty.
const CHARGES_SINCE: &str = "2026-12-09";
/// Cena nowego egzemplarza — limit sumy opłat za braki i uszkodzenia.
const CHARGES_CAP_GROSZE: i64 = 69_900;
const MAX_PHOTOS: usize = 8;
const MAX_PHOTO_BYTES: usize = 3 * 1024 * 1024;

// --- dane z API --------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase", default)]
struct ChargeLine {
    label: String,
    qty: i64,
    unit_grosze: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase", default)]
struct Charge {
    id: String,
    lines: Vec<ChargeLine>,
    note: String,
    amount_grosze: i64,
    status: String,
    created_at: Option<String>,
    emailed_at: Option<String>,
    paid_at: Option<String>,
    paid_how: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", rename_all = "camelCase", default)]
struct Rental {
    id: String,
    rental_number: String,
    status: String,
    days: i64,
    fee_grosze: i64,
    deposit_grosze: i64,
    customer_name: String,
    customer_email: String,
    customer_phone: String,
    address_street: String,
    address_postcode: String,
    address_city: String,
    pickup_point: String,
    pickup_point_address: String,
    order_id: Option<String>,
    device_id: Option<String>,
    /// Device ID wpisany, zanim kalkulator się zarejestrował — serwer przypisze go sam.
    pending_device_id: Option<String>,
    start_at: Option<String>,
    end_at: Option<String>,
    picked_up_at: Option<String>,
    created_at: Option<String>,
    paid_at: Option<String>,
    returned_at: Option<String>,
    deposit_refunded_at: Option<String>,
    notes: Option<String>,
    identity_status: Option<String>,
    identity_name: Option<String>,
    charges: Vec<Charge>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Resp {
    rentals: Vec<Rental>,
}

fn to_value(s: &str) -> Value {
    Value::from(s)
}

fn date_of(s: &Option<String>) -> String {
    s.as_deref().map_or_else(|| "—".into(), |s| fmt::date(&to_value(s)))
}

fn dt_of(s: &Option<String>) -> Option<chrono::DateTime<Local>> {
    s.as_deref().and_then(|s| fmt::parse_dt(&to_value(s)))
}

impl Rental {
    fn open_charges(&self) -> impl Iterator<Item = &Charge> {
        self.charges.iter().filter(|c| c.status == "open")
    }

    fn open_charges_total(&self) -> i64 {
        self.open_charges().map(|c| c.amount_grosze).sum()
    }

    fn is_overdue(&self) -> bool {
        self.status == "active" && dt_of(&self.end_at).is_some_and(|e| e < Local::now())
    }

    /// Pozostałe dni (ujemne po terminie) — jak `Math.ceil` w WWW.
    fn days_left(&self) -> Option<i64> {
        dt_of(&self.end_at).map(|e| ((e - Local::now()).num_seconds() as f64 / 86_400.0).ceil() as i64)
    }

    fn deposit_due(&self) -> bool {
        self.status == "returned" && self.deposit_refunded_at.is_none() && self.deposit_grosze > 0
    }

    fn deposit_refundable(&self) -> bool {
        (self.status == "returned" || self.status == "cancelled") && self.deposit_refunded_at.is_none() && self.deposit_grosze > 0
    }

    fn needs_work(&self) -> bool {
        self.status == "paid" || self.is_overdue() || self.deposit_due() || self.open_charges().next().is_some()
    }

    /// Najem sprzed zmiany regulaminu — pudełko, instrukcja i czyszczenie nie do doliczenia.
    fn old_terms(&self) -> bool {
        self.created_at.as_deref().is_some_and(|c| c.get(..10).unwrap_or("") < CHARGES_SINCE)
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Filter {
    Todo,
    Active,
    Overdue,
    All,
}

fn status_label(s: &str) -> (&'static str, Tone) {
    match s {
        "pending" => ("Nieopłacone", Tone::Neutral),
        "paid" => ("Do wysłania", Tone::Warning),
        "active" => ("U klienta", Tone::Info),
        "returned" => ("Zwrócone", Tone::Success),
        "cancelled" => ("Anulowane", Tone::Danger),
        _ => ("—", Tone::Neutral),
    }
}

fn identity_label(s: &str) -> (&'static str, Tone) {
    match s {
        "pending" => ("weryfikacja w toku", Tone::Neutral),
        "approved" => ("tożsamość potwierdzona", Tone::Success),
        "declined" => ("weryfikacja odrzucona", Tone::Danger),
        "mismatch" => ("dane z dowodu niezgodne", Tone::Danger),
        "review" => ("weryfikacja do sprawdzenia", Tone::Warning),
        _ => ("—", Tone::Neutral),
    }
}

fn pln(grosze: i64) -> String {
    fmt::money(grosze, "pln")
}

// --- stan formularzy ---------------------------------------------------------------------

#[derive(Clone)]
struct Photo {
    name: String,
    data_url: String,
    jpeg: Arc<[u8]>,
    uri: String,
}

#[derive(Default)]
struct CustomLine {
    label: String,
    zl: String,
    qty: String,
}

/// Formularz „Obciąż najemcę” (jeden na raz, dla zaznaczonego wypożyczenia).
struct ChargeForm {
    rental_id: String,
    qty: Vec<u32>,
    custom: Vec<CustomLine>,
    note: String,
    photos: Vec<Photo>,
    error: String,
}

impl ChargeForm {
    fn new(rental_id: &str) -> Self {
        Self { rental_id: rental_id.into(), qty: vec![0; CHARGE_ITEMS.len()], custom: Vec::new(), note: String::new(), photos: Vec::new(), error: String::new() }
    }

    /// Pozycje do wysłania jako JSON + suma w groszach (jak `lines` w `RentalChargeForm`).
    fn lines(&self) -> (Vec<Value>, i64) {
        let mut out = Vec::new();
        let mut total = 0;
        for (i, (id, label, grosze, unit, _)) in CHARGE_ITEMS.iter().enumerate() {
            let q = self.qty[i] as i64;
            if q > 0 {
                let qty = if unit.is_empty() { 1 } else { q };
                out.push(json!({ "itemId": id, "label": label, "qty": qty, "unitGrosze": grosze }));
                total += qty * grosze;
            }
        }
        for c in &self.custom {
            let g = parse_zl(&c.zl);
            let q = c.qty.trim().parse::<i64>().unwrap_or(1).max(1);
            if !c.label.trim().is_empty() && g > 0 {
                out.push(json!({ "label": c.label.trim(), "qty": q, "unitGrosze": g }));
                total += q * g;
            }
        }
        (out, total)
    }
}

/// „12,50” / „12.5” → grosze (0 przy błędzie).
fn parse_zl(s: &str) -> i64 {
    s.trim().replace(',', ".").parse::<f64>().map_or(0, |v| (v * 100.0).round() as i64).max(0)
}

#[derive(Clone, PartialEq)]
enum PromptKind {
    Extend,
    Deposit,
    Cancel,
    ChargePaid(String),
    ChargeCancel(String),
}

/// Okno z jednym polem tekstowym (zamiast `prompt()` z przeglądarki).
#[derive(Default)]
struct Prompt {
    open: bool,
    /// Pierwsza klatka po otwarciu — ustaw fokus w polu.
    fresh: bool,
    /// Stałe id okna (by pole tekstowe nie traciło fokusu między klatkami).
    id: Option<egui::Id>,
    kind: Option<PromptKind>,
    rental_id: String,
    title: String,
    text: String,
    label: String,
    hint: String,
    input: String,
    confirm_label: String,
    danger: bool,
}

/// Wynik akcji PATCH — z kontekstem do komunikatu.
struct Pending {
    number: String,
    ok_text: String,
    charge: bool,
}

struct Notice {
    tone: Tone,
    text: String,
    copy: Option<String>,
}

static PHOTO_SEQ: AtomicUsize = AtomicUsize::new(1);

#[derive(Default)]
pub struct RentalsPage {
    rentals: Remote<Resp>,
    items: Vec<Rental>,
    act: Action<Value>,
    pending: Option<Pending>,
    photo_pick: Action<(Vec<Photo>, Vec<String>)>,
    confirm: ui::Confirm,
    /// Dane ostatniego potwierdzenia: (id wypożyczenia, numer, treść akcji).
    confirm_ctx: Option<(String, String, Value, String)>,
    prompt: Prompt,
    last_req: Option<Instant>,
    filter_set: bool,
    filter: Option<Filter>,
    selected: Option<String>,
    device_input: String,
    device_input_for: String,
    form: Option<ChargeForm>,
    notice: Option<Notice>,
}

impl Page for RentalsPage {
    fn on_enter(&mut self, _route: &Route) {
        self.rentals.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        // 1) Ładowanie / auto-odświeżanie (najwyżej co 30 s, tylko dla widocznej strony)
        let stale = self.last_req.is_some_and(|t| t.elapsed().as_secs_f32() > REFRESH_SECS);
        if self.rentals.needs_load() || (stale && !self.rentals.is_loading()) {
            let api = cx.api.clone();
            self.last_req = Some(Instant::now());
            self.rentals.request(ui.ctx(), move || api.get("/api/admin/rentals"));
        }
        ui.ctx().request_repaint_after(Duration::from_secs(REFRESH_SECS as u64 + 1));
        if self.rentals.just_loaded() {
            self.items = self.rentals.take().map(|r| r.rentals).unwrap_or_default();
            self.rentals.set(Resp::default()); // znacznik „załadowano”; dane trzymamy w `items`
        }
        if !self.filter_set {
            self.filter = Some(Filter::Todo);
            self.filter_set = true;
        }

        self.poll_results(ui.ctx(), cx);
        self.dialogs(ui.ctx(), cx);

        let items = std::mem::take(&mut self.items);
        let loading = self.rentals.is_loading();
        let first_load = loading && items.is_empty();

        ui::page(ui, |ui| {
            let subtitle = format!("{} wypożyczeń · u klientów: {}", items.len(), items.iter().filter(|r| r.status == "active").count());
            ui::page_header(ui, "Wypożyczenia", &subtitle, |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.rentals.invalidate();
                }
                if ui::button_ghost(ui, icons::ARROW_SQUARE_OUT, "Strona dla klientów").clicked() {
                    desktop::open_url(&cx.api.url("/wypozyczenie"));
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            if let Some(err) = self.rentals.error().map(str::to_string)
                && ui::error_retry(ui, &err)
            {
                self.rentals.invalidate();
            }

            ui::callout(
                ui,
                Tone::Info,
                "Opłacone → przypisz kalkulator (najem liczy się od odbioru paczki) → nadaj paczkę w zamówieniu → po zwrocie „Przyjmij zwrot” (kalkulator zostaje zablokowany) → reset fabryczny → zwróć kaucję.",
            );

            self.notice_ui(ui);

            let count_todo = items.iter().filter(|r| r.needs_work()).count();
            let count_active = items.iter().filter(|r| r.status == "active").count();
            let count_overdue = items.iter().filter(|r| r.is_overdue()).count();
            let labels = [
                format!("Do zrobienia  {count_todo}"),
                format!("U klientów  {count_active}"),
                format!("Po terminie  {count_overdue}"),
                format!("Wszystkie  {}", items.len()),
            ];
            let mut filter = self.filter.unwrap_or(Filter::Todo);
            ui::tabs(
                ui,
                &mut filter,
                &[(Filter::Todo, labels[0].as_str()), (Filter::Active, labels[1].as_str()), (Filter::Overdue, labels[2].as_str()), (Filter::All, labels[3].as_str())],
            );
            self.filter = Some(filter);

            if first_load {
                ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie wypożyczeń…"));
                return;
            }

            let shown: Vec<usize> = (0..items.len())
                .filter(|&i| {
                    let r = &items[i];
                    match filter {
                        Filter::All => true,
                        Filter::Active => r.status == "active",
                        Filter::Overdue => r.is_overdue(),
                        Filter::Todo => r.needs_work(),
                    }
                })
                .collect();

            if self.selected.as_ref().is_none_or(|id| !items.iter().any(|r| &r.id == id))
                && let Some(&first) = shown.first()
            {
                self.selected = Some(items[first].id.clone());
            }

            let wide = ui.available_width() >= WIDE_LAYOUT;
            if wide {
                ui.horizontal_top(|ui| {
                    ui.spacing_mut().item_spacing.x = 16.0;
                    let left = (ui.available_width() - DETAIL_WIDTH - 16.0).max(300.0);
                    ui.allocate_ui_with_layout(Vec2::new(left, 10.0), Layout::top_down(Align::Min), |ui| {
                        self.list_ui(ui, &items, &shown);
                    });
                    ui.allocate_ui_with_layout(Vec2::new(DETAIL_WIDTH, 10.0), Layout::top_down(Align::Min), |ui| {
                        self.detail_slot(ui, cx, &items);
                    });
                });
            } else {
                self.list_ui(ui, &items, &shown);
                self.detail_slot(ui, cx, &items);
            }
        });
        self.items = items;
    }
}

impl RentalsPage {
    // --- wyniki zadań w tle ---------------------------------------------------------------

    fn poll_results(&mut self, _ctx: &egui::Context, cx: &mut Ctx) {
        if let Some(res) = self.act.poll() {
            let pending = self.pending.take();
            let number = pending.as_ref().map(|p| p.number.clone()).unwrap_or_default();
            match res {
                Ok(v) => {
                    self.rentals.invalidate();
                    // Serwer może zwrócić własny komunikat (np. kalkulator czeka na rejestrację).
                    let ok_text = v
                        .get("message")
                        .and_then(Value::as_str)
                        .map(str::to_string)
                        .or_else(|| pending.as_ref().map(|p| p.ok_text.clone()))
                        .unwrap_or_else(|| "zapisano.".into());
                    if pending.as_ref().is_some_and(|p| p.charge) {
                        self.form = None;
                        let total = v.pointer("/charge/amountGrosze").and_then(Value::as_i64).unwrap_or(0);
                        if v.get("mailOk").and_then(Value::as_bool).unwrap_or(false) {
                            let text = format!("{number}: obciążenie {} wysłane do klienta.", pln(total));
                            cx.toasts.success(text.clone());
                            self.notice = Some(Notice { tone: Tone::Success, text, copy: None });
                        } else {
                            let err = v.get("mailError").and_then(Value::as_str).unwrap_or("błąd");
                            let url = v.get("payUrl").and_then(Value::as_str).unwrap_or("").to_string();
                            let text = format!("{number}: obciążenie zapisane, ale mail NIE wyszedł ({err}). Link do zapłaty: {url}");
                            cx.toasts.error("Obciążenie zapisane, ale mail nie wyszedł");
                            self.notice = Some(Notice { tone: Tone::Warning, text, copy: Some(url) });
                        }
                    } else {
                        let text = format!("{number}: {ok_text}");
                        cx.toasts.success(text.clone());
                        self.notice = Some(Notice { tone: Tone::Success, text, copy: None });
                    }
                }
                Err(e) => {
                    let text = format!("{number}: {e}");
                    cx.toasts.error(text.clone());
                    self.notice = Some(Notice { tone: Tone::Danger, text, copy: None });
                    self.rentals.invalidate();
                }
            }
        }
        if let Some(res) = self.photo_pick.poll() {
            match res {
                Ok((photos, errors)) => {
                    if let Some(form) = &mut self.form {
                        for p in photos {
                            if form.photos.len() < MAX_PHOTOS {
                                form.photos.push(p);
                            }
                        }
                        form.error = errors.join(" ");
                    }
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
    }

    fn notice_ui(&mut self, ui: &mut egui::Ui) {
        let Some(n) = &self.notice else { return };
        ui::callout(ui, n.tone, &n.text);
        let mut close = false;
        ui.horizontal(|ui| {
            if let Some(c) = &n.copy
                && ui::button(ui, icons::COPY, "Kopiuj link do zapłaty").clicked()
            {
                ui.ctx().copy_text(c.clone());
            }
            if ui::button_ghost(ui, icons::X, "Zamknij").clicked() {
                close = true;
            }
        });
        if close {
            self.notice = None;
        }
    }

    // --- okna dialogowe -------------------------------------------------------------------

    fn dialogs(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        match self.confirm.show(ctx) {
            Some(true) => {
                if let Some((id, number, body, ok)) = self.confirm_ctx.take() {
                    let charge = self.confirm.tag == "rental-charge";
                    self.run(ctx, cx, &id, &number, body, &ok, charge);
                }
            }
            Some(false) => self.confirm_ctx = None,
            None => {}
        }

        if !self.prompt.open {
            return;
        }
        let mut result = None;
        let modal = egui::Modal::new(self.prompt.id.unwrap_or_else(|| egui::Id::unique("rentals_prompt"))).show(ctx, |ui| {
            ui.set_width(440.0);
            let p = pal(ui);
            ui.label(theme::h2(&self.prompt.title).color(p.text));
            ui.add_space(6.0);
            ui.label(RichText::new(&self.prompt.text).color(p.text_muted));
            ui.add_space(10.0);
            let label = self.prompt.label.clone();
            let hint = self.prompt.hint.clone();
            ui::field(ui, &label, |ui| {
                let edit = ui.add(egui::TextEdit::singleline(&mut self.prompt.input).hint_text(hint).desired_width(f32::INFINITY));
                if std::mem::take(&mut self.prompt.fresh) {
                    edit.request_focus();
                }
                if edit.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                    result = Some(true);
                }
            });
            ui.add_space(14.0);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let ok = if self.prompt.danger { ui::button_danger(ui, "", &self.prompt.confirm_label) } else { ui::button_primary(ui, "", &self.prompt.confirm_label) };
                if ok.clicked() {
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
                self.prompt.open = false;
                self.submit_prompt(ctx, cx);
            }
            Some(false) => self.prompt.open = false,
            None => {}
        }
    }

    fn open_prompt(&mut self, kind: PromptKind, r: &Rental) {
        let (title, text, label, hint, input, confirm_label, danger) = match &kind {
            PromptKind::Extend => ("Przedłuż wypożyczenie", "Najem zostanie przedłużony od obecnego końca. Rób to po dopłacie klienta.", "O ile dni?", "1–365", "7", "Przedłuż", false),
            PromptKind::Deposit => (
                "Kaucja zwrócona",
                "Potwierdź, że kaucja wróciła do klienta. Jeśli coś potrąciłeś, wpisz ile i za co (puste = zwrot w całości).",
                "Potrącenia (opcjonalnie)",
                "np. potrącono 30 zł za brak pudełka",
                "",
                "Kaucja zwrócona",
                false,
            ),
            PromptKind::Cancel => ("Anulować wypożyczenie?", "Np. zwrot pieniędzy przed wysyłką. Tej operacji nie da się cofnąć.", "Powód anulowania", "np. klient zrezygnował", "", "Anuluj wypożyczenie", true),
            PromptKind::ChargePaid(_) => (
                "Obciążenie zapłacone ręcznie",
                "Zapłacone poza linkiem P24 (np. zwykły przelew)? Wpisz jak i kiedy.",
                "Jak / kiedy",
                "przelew na konto",
                "przelew na konto",
                "Oznacz jako zapłacone",
                false,
            ),
            PromptKind::ChargeCancel(_) => (
                "Anulować obciążenie?",
                "Powód zostanie zapisany (np. klient wykazał niższy koszt — wyślij nowe obciążenie).",
                "Powód",
                "np. błędna pozycja",
                "",
                "Anuluj obciążenie",
                true,
            ),
        };
        self.prompt = Prompt {
            open: true,
            fresh: true,
            id: Some(egui::Id::unique("rentals_prompt")),
            kind: Some(kind),
            rental_id: r.id.clone(),
            title: format!("{title} · {}", r.rental_number),
            text: text.into(),
            label: label.into(),
            hint: hint.into(),
            input: input.into(),
            confirm_label: confirm_label.into(),
            danger,
        };
    }

    fn submit_prompt(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        let Some(kind) = self.prompt.kind.clone() else { return };
        let id = self.prompt.rental_id.clone();
        let number = self.items.iter().find(|r| r.id == id).map(|r| r.rental_number.clone()).unwrap_or_default();
        let text = self.prompt.input.trim().to_string();
        match kind {
            PromptKind::Extend => match text.parse::<i64>() {
                Ok(d) if (1..=365).contains(&d) => {
                    self.run(ctx, cx, &id, &number, json!({ "action": "extend", "days": d }), &format!("przedłużono o {d} dni."), false);
                }
                _ => cx.toasts.error("Podaj liczbę dni 1–365."),
            },
            PromptKind::Deposit => self.run(ctx, cx, &id, &number, json!({ "action": "deposit", "note": text }), "kaucja rozliczona.", false),
            PromptKind::Cancel => self.run(ctx, cx, &id, &number, json!({ "action": "cancel", "reason": text }), "anulowane.", false),
            PromptKind::ChargePaid(cid) => {
                self.run(ctx, cx, &id, &number, json!({ "action": "chargePaid", "chargeId": cid, "reason": text }), "obciążenie oznaczone jako zapłacone.", false)
            }
            PromptKind::ChargeCancel(cid) => {
                self.run(ctx, cx, &id, &number, json!({ "action": "chargeCancel", "chargeId": cid, "reason": text }), "obciążenie anulowane.", false)
            }
        }
    }

    /// Wysyła PATCH w tle.
    #[allow(clippy::too_many_arguments)]
    fn run(&mut self, ctx: &egui::Context, cx: &mut Ctx, id: &str, number: &str, body: Value, ok_text: &str, charge: bool) {
        if self.act.is_running() {
            return;
        }
        self.pending = Some(Pending { number: number.into(), ok_text: ok_text.into(), charge });
        self.notice = None;
        let api = cx.api.clone();
        let path = format!("/api/admin/rentals/{}", enc(id));
        self.act.start(ctx, move || api.patch(&path, &body));
    }

    /// Prosi o potwierdzenie, po czym wykonuje akcję.
    #[allow(clippy::too_many_arguments)]
    fn ask(&mut self, r: &Rental, title: &str, text: &str, label: &str, danger: bool, body: Value, ok: &str) {
        self.confirm.open(title, text, label, danger, "rental");
        self.confirm_ctx = Some((r.id.clone(), r.rental_number.clone(), body, ok.into()));
    }

    // --- lista ----------------------------------------------------------------------------

    fn list_ui(&mut self, ui: &mut egui::Ui, items: &[Rental], shown: &[usize]) {
        let p = pal(ui);
        ui::card(ui, |ui| {
            if shown.is_empty() {
                ui::empty(ui, icons::CALENDAR_CHECK, "Nic tu nie ma", "Zmień filtr, żeby zobaczyć inne wypożyczenia.");
                return;
            }
            let selected = self.selected.clone();
            let mut clicked: Option<String> = None;
            ui::table(ui, "rentals_table")
                .sense(egui::Sense::click())
                .column(egui_extras::Column::exact(104.0))
                .column(egui_extras::Column::exact(104.0))
                .column(egui_extras::Column::remainder().at_least(90.0).clip(true))
                .column(egui_extras::Column::exact(88.0))
                .column(egui_extras::Column::exact(150.0).clip(true))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "Numer"));
                    h.col(|ui| ui::th(ui, "Status"));
                    h.col(|ui| ui::th(ui, "Klient"));
                    h.col(|ui| ui::th(ui, "Koniec najmu"));
                    h.col(|ui| ui::th(ui, "Wymaga uwagi"));
                })
                .body(|body| {
                    body.rows(ui::ROW_HEIGHT, shown.len(), |mut row| {
                        let r = &items[shown[row.index()]];
                        row.set_selected(selected.as_deref() == Some(r.id.as_str()));
                        row.col(|ui| {
                            ui.label(theme::mono(&r.rental_number).color(p.text));
                        });
                        row.col(|ui| {
                            let (t, tone) = status_label(&r.status);
                            ui::badge(ui, t, tone);
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(&r.customer_name).color(p.text));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(date_of(&r.end_at)).color(p.text_muted));
                        });
                        row.col(|ui| {
                            if let Some((t, tone)) = flags(r).into_iter().next() {
                                ui::badge(ui, &t, tone);
                            }
                        });
                        if row.response().clicked() {
                            clicked = Some(r.id.clone());
                        }
                    });
                });
            if let Some(id) = clicked {
                self.selected = Some(id);
            }
        });
    }

    fn detail_slot(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, items: &[Rental]) {
        let Some(r) = self.selected.as_ref().and_then(|id| items.iter().find(|r| &r.id == id)) else {
            if ui.available_width() >= DETAIL_WIDTH - 1.0 && self.selected.is_none() {
                ui::card(ui, |ui| ui::empty(ui, icons::HAND_POINTING, "Wybierz wypożyczenie", "Szczegóły i akcje pojawią się tutaj."));
            }
            return;
        };
        self.detail_ui(ui, cx, r);
    }

    // --- szczegóły ------------------------------------------------------------------------

    fn detail_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, r: &Rental) {
        let p = pal(ui);
        let busy = self.act.is_running();
        if self.device_input_for != r.id {
            self.device_input_for = r.id.clone();
            self.device_input.clear();
        }

        ui::card(ui, |ui| {
            ui.horizontal_wrapped(|ui| {
                ui.label(theme::mono(&r.rental_number).size(18.0).color(p.text));
                let (t, tone) = status_label(&r.status);
                ui::badge(ui, t, tone);
                for (t, tone) in flags(r) {
                    ui::badge(ui, &t, tone);
                }
                if let Some(s) = &r.identity_status {
                    let (t, tone) = identity_label(s);
                    let text = match &r.identity_name {
                        Some(n) => format!("{t} · {n}"),
                        None => t.to_string(),
                    };
                    ui::badge(ui, &text, tone);
                }
            });
            ui.add_space(8.0);
            ui.spacing_mut().item_spacing.y = 6.0;
            let col = (ui.available_width() - 24.0 - 120.0).max(120.0);
            egui::Grid::new("rental_kv").num_columns(2).spacing([24.0, 8.0]).min_col_width(120.0).max_col_width(col).show(ui, |ui| {
                ui::kv(ui, "Klient", RichText::new(&r.customer_name).family(theme::medium()));
                ui::kv(ui, "Telefon", RichText::new(&r.customer_phone));
                ui.label(RichText::new("E-mail").color(p.text_muted));
                ui.horizontal(|ui| {
                    ui.label(RichText::new(&r.customer_email).color(p.text));
                    if ui::icon_button(ui, icons::COPY, "Kopiuj e-mail").clicked() {
                        ui.ctx().copy_text(r.customer_email.clone());
                    }
                });
                ui.end_row();
                ui::kv(ui, "Adres", RichText::new(format!("{}, {} {}", r.address_street, r.address_postcode, r.address_city)));
                ui::kv(ui, "Paczkomat", RichText::new(format!("{} — {}", r.pickup_point, r.pickup_point_address)));
                ui::kv(ui, "Plan", RichText::new(format!("{} dni · najem {} · kaucja {}", r.days, pln(r.fee_grosze), pln(r.deposit_grosze))));
                let period = if r.status == "active" && r.picked_up_at.is_none() {
                    format!("liczy się od odbioru paczki (tymczasowo do {})", date_of(&r.end_at))
                } else {
                    let picked = r.picked_up_at.as_ref().map(|_| format!(" · odebrano {}", date_of(&r.picked_up_at))).unwrap_or_default();
                    format!("{} → {}{picked}", date_of(&r.start_at), date_of(&r.end_at))
                };
                ui::kv(ui, "Okres", RichText::new(period));
                ui::kv(ui, "Kalkulator", theme::mono(r.device_id.as_deref().unwrap_or("—")));
                if let Some(pid) = &r.pending_device_id {
                    ui::kv(ui, "Czeka na rejestrację", RichText::new(format!("{pid} — przypisze się sam po włączeniu z WiFi")));
                }
                ui::kv(ui, "Utworzono", RichText::new(date_of(&r.created_at)));
                if r.paid_at.is_some() {
                    ui::kv(ui, "Opłacono", RichText::new(date_of(&r.paid_at)));
                }
                if r.returned_at.is_some() {
                    ui::kv(ui, "Zwrócono", RichText::new(date_of(&r.returned_at)));
                }
                if r.deposit_refunded_at.is_some() {
                    ui::kv(ui, "Kaucja rozliczona", RichText::new(date_of(&r.deposit_refunded_at)));
                }
            });
            if let Some(oid) = &r.order_id
                && ui::button(ui, icons::PACKAGE, "Zamówienie (wysyłka, paragon)").clicked()
            {
                cx.navigate(Route::OrderDetail(oid.clone()));
            }

            if let Some(notes) = r.notes.as_deref().filter(|n| !n.trim().is_empty()) {
                ui.add_space(6.0);
                egui::Frame::new().fill(p.surface_alt).corner_radius(8).inner_margin(10).show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.label(theme::mono(notes).color(p.text_muted));
                });
            }

            self.charges_ui(ui, r, busy);
        });

        self.actions_ui(ui, cx, r, busy);

        if self.form.as_ref().is_some_and(|f| f.rental_id == r.id) {
            self.charge_form_ui(ui, cx, r, busy);
        }
    }

    fn charges_ui(&mut self, ui: &mut egui::Ui, r: &Rental, busy: bool) {
        if r.charges.is_empty() {
            return;
        }
        let p = pal(ui);
        ui.add_space(10.0);
        ui::divider(ui);
        ui.add_space(6.0);
        ui.label(theme::h2("Obciążenia").color(p.text));
        for c in &r.charges {
            egui::Frame::new().fill(p.surface_alt).corner_radius(8).inner_margin(10).show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.horizontal_wrapped(|ui| {
                    let (t, tone) = match c.status.as_str() {
                        "paid" => ("zapłacone", Tone::Success),
                        "cancelled" => ("anulowane", Tone::Neutral),
                        _ => ("niezapłacone", Tone::Warning),
                    };
                    ui::badge(ui, t, tone);
                    ui.label(theme::mono(pln(c.amount_grosze)).color(p.text));
                });
                let lines = c.lines.iter().map(|l| if l.qty > 1 { format!("{} ×{}", l.label, l.qty) } else { l.label.clone() }).collect::<Vec<_>>().join(", ");
                ui.label(RichText::new(lines).color(p.text_muted));
                if !c.note.trim().is_empty() {
                    ui::faint(ui, format!("Opis: {}", c.note));
                }
                let mut meta = format!("{}{}", date_of(&c.created_at), if c.emailed_at.is_some() { " · mail wysłany" } else { " · mail NIE wysłany" });
                if c.paid_at.is_some() {
                    let how = if c.paid_how.as_deref().is_some_and(|h| h.starts_with("ręcznie")) { "ręcznie" } else { "P24" };
                    meta.push_str(&format!(" · zapłacone {} ({how})", date_of(&c.paid_at)));
                }
                ui::faint(ui, meta);
                if c.status == "open" {
                    ui.horizontal_wrapped(|ui| {
                        if ui.add_enabled_ui(!busy, |ui| ui::button(ui, icons::CHECK, "Zapłacone ręcznie")).inner.clicked() {
                            self.open_prompt(PromptKind::ChargePaid(c.id.clone()), r);
                        }
                        if ui.add_enabled_ui(!busy, |ui| ui::button_danger(ui, icons::X, "Anuluj")).inner.clicked() {
                            self.open_prompt(PromptKind::ChargeCancel(c.id.clone()), r);
                        }
                    });
                }
            });
        }
    }

    fn actions_ui(&mut self, ui: &mut egui::Ui, _cx: &mut Ctx, r: &Rental, busy: bool) {
        let p = pal(ui);
        let can_assign = r.status == "paid" || r.status == "active";
        let can_charge = matches!(r.status.as_str(), "active" | "returned" | "cancelled") && r.device_id.is_some();
        let can_cancel = matches!(r.status.as_str(), "pending" | "paid" | "active");
        let any = can_assign || r.status == "active" || r.deposit_refundable() || can_charge || can_cancel;
        if !any {
            return;
        }
        ui::section(ui, "Akcje", |_| {}, |ui| {
            if can_assign {
                ui.horizontal(|ui| {
                    let r_edit = ui.add(
                        egui::TextEdit::singleline(&mut self.device_input)
                            .hint_text("Device ID (12 znaków)")
                            .char_limit(12)
                            .font(egui::TextStyle::Monospace)
                            .desired_width(190.0),
                    );
                    if r_edit.changed() {
                        self.device_input = self.device_input.to_uppercase();
                    }
                    let id = self.device_input.trim().to_string();
                    let label = if r.device_id.is_some() { "Zmień kalkulator" } else { "Przypisz kalkulator" };
                    let enabled = !busy && !id.is_empty();
                    let clicked = ui
                        .add_enabled_ui(enabled, |ui| if r.device_id.is_none() { ui::button_primary(ui, icons::DEVICE_MOBILE, label) } else { ui::button(ui, icons::DEVICE_MOBILE, label) })
                        .inner
                        .clicked();
                    if clicked {
                        let ok = if r.picked_up_at.is_some() { "kalkulator zmieniony." } else { "kalkulator przypisany — najem ruszy po odbiorze paczki." };
                        self.confirm.open(
                            if r.device_id.is_some() { "Zmienić kalkulator?" } else { "Przypisać kalkulator?" },
                            &format!("Kalkulator {id} zostanie powiązany z wypożyczeniem {}.", r.rental_number),
                            "Przypisz",
                            false,
                            "rental",
                        );
                        self.confirm_ctx = Some((r.id.clone(), r.rental_number.clone(), json!({ "action": "assign", "deviceId": id }), ok.into()));
                    }
                });
                ui::faint(ui, "Device ID: menu kalkulatora → Device ID. Jeśli kalkulator nie był jeszcze włączony z WiFi, przypisze się sam przy pierwszym połączeniu.");
                ui.add_space(6.0);
            }
            // dwa wiersze przycisków (węższy panel nie zawija tekstu w przyciskach)
            ui.horizontal(|ui| {
                if r.status == "active" && r.picked_up_at.is_none() {
                    let resp = ui.add_enabled_ui(!busy, |ui| ui::button(ui, icons::PACKAGE, "Odebrano")).inner;
                    if resp.on_hover_text("Normalnie zapisuje się samo, gdy InPost zgłosi odbiór (sprawdzane co godzinę)").clicked() {
                        self.ask(r, "Klient odebrał paczkę?", "Najem zacznie się liczyć od teraz.", "Odebrano", false, json!({ "action": "pickup" }), "odbiór zapisany — najem liczy się od teraz.");
                    }
                }
                if r.status == "active" {
                    if ui.add_enabled_ui(!busy, |ui| ui::button(ui, icons::CALENDAR_PLUS, "Przedłuż")).inner.clicked() {
                        self.open_prompt(PromptKind::Extend, r);
                    }
                    if ui.add_enabled_ui(!busy, |ui| ui::button_primary(ui, icons::ARROW_U_DOWN_LEFT, "Przyjmij zwrot")).inner.clicked() {
                        self.ask(
                            r,
                            "Przyjąć zwrot?",
                            "Kalkulator dotarł z powrotem? Zostanie odpięty od konta najemcy i zablokowany do następnego najmu.",
                            "Przyjmij zwrot",
                            false,
                            json!({ "action": "return" }),
                            "zwrot przyjęty — zrób reset fabryczny i zwróć kaucję.",
                        );
                    }
                }
                if r.deposit_refundable() && ui.add_enabled_ui(!busy, |ui| ui::button_primary(ui, icons::HAND_COINS, "Kaucja zwrócona")).inner.clicked() {
                    self.open_prompt(PromptKind::Deposit, r);
                }
            });
            let show_charge = can_charge && self.form.as_ref().is_none_or(|f| f.rental_id != r.id);
            if show_charge || can_cancel {
                ui.add_space(4.0);
            }
            ui.horizontal(|ui| {
                if show_charge {
                    let resp = ui.add_enabled_ui(!busy, |ui| ui::button(ui, icons::RECEIPT, "Obciąż najemcę")).inner;
                    if resp.on_hover_text("Braki, uszkodzenia, opóźnienie — mail z rozpiską, zdjęciami i linkiem P24").clicked() {
                        self.form = Some(ChargeForm::new(&r.id));
                    }
                }
                if can_cancel && ui.add_enabled_ui(!busy, |ui| ui::button_danger(ui, icons::PROHIBIT, "Anuluj wypożyczenie")).inner.clicked() {
                    self.open_prompt(PromptKind::Cancel, r);
                }
            });
            if busy {
                ui.add_space(4.0);
                ui::spinner_row(ui, "Zapisuję…");
            }
            let _ = p;
        });
    }

    // --- formularz „Obciąż najemcę” ------------------------------------------------------------

    fn charge_form_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, r: &Rental, busy: bool) {
        let old_terms = r.old_terms();
        let picking = self.photo_pick.is_running();
        let mut close = false;
        let mut pick = false;
        let mut send: Option<(Vec<Value>, i64, String, Vec<Photo>)> = None;
        let Some(form) = self.form.as_mut() else { return };

        let (lines, total) = form.lines();
        ui::section(
            ui,
            &format!("Obciąż najemcę · {}", r.rental_number),
            |ui| {
                if ui::icon_button(ui, icons::X, "Zamknij formularz").clicked() {
                    close = true;
                }
            },
            |ui| {
                let p = pal(ui);
                ui.spacing_mut().item_spacing.y = 6.0;
                ui::faint(ui, format!("Cennik z regulaminu · limit za braki i uszkodzenia {}", pln(CHARGES_CAP_GROSZE)));
                if old_terms {
                    ui::callout(
                        ui,
                        Tone::Warning,
                        &format!(
                            "Najem zawarty przed {} — obowiązuje regulamin z dnia zawarcia: zwrot „kompletny, z kablem”, 10 zł/dzień opóźnienia od 8. dnia i udokumentowany koszt naprawy uszkodzeń z winy najemcy. Pudełka, instrukcji i czyszczenia nie można doliczyć.",
                            CHARGES_SINCE.split('-').rev().collect::<Vec<_>>().join(".")
                        ),
                    );
                }
                ui.add_space(4.0);
                for (i, (_, label, grosze, unit, new_only)) in CHARGE_ITEMS.iter().enumerate() {
                    let disabled = old_terms && *new_only;
                    ui.add_enabled_ui(!disabled, |ui| {
                        ui.horizontal_top(|ui| {
                            let mut on = form.qty[i] > 0;
                            if ui.checkbox(&mut on, "").changed() {
                                form.qty[i] = u32::from(on);
                            }
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 2.0;
                                ui.add(egui::Label::new(RichText::new(*label).color(p.text)).wrap());
                                ui.horizontal(|ui| {
                                    let price = if unit.is_empty() { pln(*grosze) } else { format!("{} / {unit}", pln(*grosze)) };
                                    ui.label(theme::mono(price).color(p.text_muted));
                                    if !unit.is_empty() && form.qty[i] > 0 {
                                        let mut q = form.qty[i];
                                        if ui.add(egui::DragValue::new(&mut q).range(1..=365).speed(0.2).suffix(format!(" {unit}"))).changed() {
                                            form.qty[i] = q;
                                        }
                                    }
                                });
                            });
                        });
                    });
                }

                ui.add_space(8.0);
                ui.label(RichText::new("Własne pozycje").color(p.text_muted).family(theme::medium()));
                let mut remove = None;
                for (i, c) in form.custom.iter_mut().enumerate() {
                    ui.horizontal(|ui| {
                        ui.add(egui::TextEdit::singleline(&mut c.label).hint_text("Opis (np. udokumentowana naprawa)").desired_width(ui.available_width() - 190.0));
                        ui.add(egui::TextEdit::singleline(&mut c.qty).hint_text("szt.").desired_width(34.0));
                        ui.add(egui::TextEdit::singleline(&mut c.zl).hint_text("zł").desired_width(60.0));
                        if ui::icon_button(ui, icons::TRASH, "Usuń pozycję").clicked() {
                            remove = Some(i);
                        }
                    });
                }
                if let Some(i) = remove {
                    form.custom.remove(i);
                }
                if ui::button_ghost(ui, icons::PLUS, "Własna pozycja").clicked() {
                    form.custom.push(CustomLine { label: String::new(), zl: String::new(), qty: "1".into() });
                }

                ui.add_space(8.0);
                ui::field(ui, "Opis dla klienta (trafia do maila)", |ui| {
                    ui.add(
                        egui::TextEdit::multiline(&mut form.note)
                            .desired_rows(3)
                            .desired_width(f32::INFINITY)
                            .char_limit(1500)
                            .hint_text("np. kalkulator wrócił bez pudełka i kabla, brak 2 śrubek tylnej obudowy, głębokie rysy na froncie…"),
                    );
                });

                ui.add_space(8.0);
                ui.horizontal_wrapped(|ui| {
                    let can_add = form.photos.len() < MAX_PHOTOS && !picking;
                    if ui.add_enabled_ui(can_add, |ui| ui::button(ui, icons::CAMERA, "Dodaj zdjęcia")).inner.clicked() {
                        pick = true;
                    }
                    ui::faint(ui, format!("{}/{MAX_PHOTOS} — idą do maila jako załączniki", form.photos.len()));
                    if picking {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                });
                let mut del = None;
                ui.horizontal_wrapped(|ui| {
                    for (i, ph) in form.photos.iter().enumerate() {
                        ui.vertical(|ui| {
                            ui.add(egui::Image::from_bytes(ph.uri.clone(), egui::load::Bytes::Shared(ph.jpeg.clone())).fit_to_exact_size(Vec2::splat(56.0)).corner_radius(6));
                            if ui::button_ghost(ui, icons::X, "").on_hover_text(format!("Usuń {}", ph.name)).clicked() {
                                del = Some(i);
                            }
                        });
                    }
                });
                if let Some(i) = del {
                    form.photos.remove(i);
                }

                if !form.error.is_empty() {
                    ui::callout(ui, Tone::Danger, &form.error.clone());
                }
                ui.add_space(8.0);
                ui::divider(ui);
                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    ui.label(theme::h2(format!("Razem: {}", pln(total))).color(p.text));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        let ok = !busy && !lines.is_empty();
                        if ui.add_enabled_ui(ok, |ui| ui::button_primary(ui, icons::PAPER_PLANE_TILT, "Wyślij rozliczenie")).inner.clicked() {
                            send = Some((lines.clone(), total, form.note.clone(), form.photos.clone()));
                        }
                    });
                });
                if lines.is_empty() {
                    ui::faint(ui, "Zaznacz co najmniej jedną pozycję.");
                }
            },
        );

        if close {
            self.form = None;
            return;
        }
        if pick {
            let have = self.form.as_ref().map_or(0, |f| f.photos.len());
            self.photo_pick.start(ui.ctx(), move || Ok(pick_photos(MAX_PHOTOS.saturating_sub(have))));
        }
        if let Some((lines, total, note, photos)) = send {
            if total < 100 {
                if let Some(f) = &mut self.form {
                    f.error = "Kwota obciążenia musi wynosić co najmniej 1 zł.".into();
                }
                return;
            }
            let photos_json: Vec<Value> = photos.iter().map(|p| json!({ "dataUrl": p.data_url })).collect();
            let extra = if photos.is_empty() { "\n\nBez zdjęć — regulamin wymaga udokumentowania, lepiej dodać zdjęcia." } else { "" };
            self.confirm.open(
                "Wysłać rozliczenie?",
                &format!("Do {} zostanie wysłane rozliczenie na {} z linkiem do zapłaty.{extra}", r.customer_email, pln(total)),
                "Wyślij",
                false,
                "rental-charge",
            );
            self.confirm_ctx = Some((r.id.clone(), r.rental_number.clone(), json!({ "action": "charge", "lines": lines, "note": note, "photos": photos_json }), String::new()));
            let _ = cx;
        }
    }
}

/// Plakietki „co wymaga uwagi” (w kolejności ważności).
fn flags(r: &Rental) -> Vec<(String, Tone)> {
    let mut out = Vec::new();
    if r.is_overdue() {
        out.push((format!("po terminie {} dni", r.days_left().unwrap_or(0).abs()), Tone::Danger));
    } else if r.status == "active"
        && let Some(left) = r.days_left()
    {
        out.push((format!("zostało {left} dni"), Tone::Neutral));
    }
    if r.open_charges().next().is_some() {
        out.push((format!("do zapłaty {}", pln(r.open_charges_total())), Tone::Warning));
    }
    if r.deposit_due() {
        out.push(("kaucja do zwrotu".into(), Tone::Warning));
    }
    if r.status == "paid" {
        out.push(("przypisz kalkulator".into(), Tone::Warning));
    }
    if r.status == "active" && r.picked_up_at.is_none() {
        out.push(("czeka na odbiór".into(), Tone::Info));
    }
    out
}

// --- zdjęcia ---------------------------------------------------------------------------------

/// Okno wyboru zdjęć (WOŁAJ W WĄTKU TŁA). Zmniejsza do 1600 px dłuższego boku, JPEG 80%.
fn pick_photos(room: usize) -> (Vec<Photo>, Vec<String>) {
    let files = desktop::open_many_dialog("Zdjęcia", &["jpg", "jpeg", "png"]);
    let mut photos = Vec::new();
    let mut errors = Vec::new();
    for (name, bytes) in files.into_iter().take(room) {
        match shrink_photo(&bytes) {
            Ok(jpeg) if jpeg.len() <= MAX_PHOTO_BYTES => {
                let data_url = format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(&jpeg));
                let uri = format!("bytes://rental-photo-{}.jpg", PHOTO_SEQ.fetch_add(1, Ordering::Relaxed));
                photos.push(Photo { name, data_url, jpeg: jpeg.into(), uri });
            }
            Ok(_) => errors.push(format!("Zdjęcie {name} jest za duże (max 3 MB).")),
            Err(e) => errors.push(format!("Nie da się odczytać zdjęcia {name}: {e}")),
        }
    }
    (photos, errors)
}

fn shrink_photo(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let img = image::load_from_memory(bytes).map_err(|e| e.to_string())?;
    let longest = img.width().max(img.height()).max(1);
    let scale = (1600.0 / longest as f32).min(1.0);
    let img = if scale < 1.0 {
        img.resize_exact(((img.width() as f32 * scale).round() as u32).max(1), ((img.height() as f32 * scale).round() as u32).max(1), image::imageops::FilterType::Triangle)
    } else {
        img
    };
    let rgb = img.to_rgb8();
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 80)
        .encode(rgb.as_raw(), rgb.width(), rgb.height(), image::ExtendedColorType::Rgb8)
        .map_err(|e| e.to_string())?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_zl_accepts_comma_and_dot() {
        assert_eq!(parse_zl("12,50"), 1250);
        assert_eq!(parse_zl(" 7.5 "), 750);
        assert_eq!(parse_zl("abc"), 0);
        assert_eq!(parse_zl("-3"), 0);
    }

    #[test]
    fn form_lines_use_price_list_and_units() {
        let mut f = ChargeForm::new("r");
        let screw = CHARGE_ITEMS.iter().position(|i| i.0 == "screw").unwrap();
        let cable = CHARGE_ITEMS.iter().position(|i| i.0 == "cable").unwrap();
        f.qty[screw] = 2;
        f.qty[cable] = 5; // pozycja bez jednostki — zawsze 1 szt.
        f.custom.push(CustomLine { label: "Naprawa".into(), zl: "10,50".into(), qty: "2".into() });
        f.custom.push(CustomLine { label: "".into(), zl: "5".into(), qty: "1".into() });
        let (lines, total) = f.lines();
        assert_eq!(lines.len(), 3);
        assert_eq!(total, 2 * 1000 + 2500 + 2 * 1050);
    }

    #[test]
    fn old_terms_by_creation_date() {
        let mut r = Rental { created_at: Some("2026-12-01T10:00:00.000Z".into()), ..Default::default() };
        assert!(r.old_terms());
        r.created_at = Some("2026-12-09T00:00:00.000Z".into());
        assert!(!r.old_terms());
    }

    #[test]
    fn needs_work_rules() {
        let paid = Rental { status: "paid".into(), ..Default::default() };
        assert!(paid.needs_work());
        let returned = Rental { status: "returned".into(), deposit_grosze: 30000, ..Default::default() };
        assert!(returned.deposit_due() && returned.needs_work());
        let done = Rental { status: "returned".into(), deposit_grosze: 30000, deposit_refunded_at: Some("x".into()), ..Default::default() };
        assert!(!done.needs_work());
    }
}
