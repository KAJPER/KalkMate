//! Sekcja „Etykieta produktowa”: numery seryjne sztuk, druk etykiet 100×150 mm
//! (VEVOR, PDF generowany natywnie) i etykieta „Tył SN” 50×30 mm (Niimbot B1 Pro).
//! Odpowiednik `orders/[id]/etykieta/page.tsx` + `ProductLabelLink.tsx` z panelu WWW
//! i `kalkmate:niimbot-back` z aplikacji Electron.
//! API: `/api/admin/product-serials` (GET ?orderId=, POST assign / set / setCounter).

use std::io::Read;
use std::process::Stdio;
use std::time::{Duration, Instant};

use kalkmate_core::egui::{self, TextEdit};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, icons, ui, Action, Ctx, Remote, Tone};
use kalkmate_product_label::{render_product_labels, LabelUnit};

use crate::model::Order;
use crate::ux::{err_msg, gated, show_msg, Msg};
use crate::OrderDetailPage;

const SERIALS_PATH: &str = "/api/admin/product-serials";
/// Maks. długość imienia na etykiecie (jak `maxLength` w polu WWW).
const NAME_MAX: usize = 40;

// --- model ----------------------------------------------------------------------------------

/// Odpowiedź API numerów seryjnych: `{ last, maxAssigned, serials: [{ unitIndex, serial }] }`.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct SerialState {
    pub last: i64,
    pub max_assigned: Option<i64>,
    /// (indeks sztuki od 0, numer seryjny)
    pub serials: Vec<(usize, i64)>,
}

fn json_int(v: Option<&Value>) -> Option<i64> {
    match v? {
        Value::Number(n) => n.as_i64().or_else(|| n.as_f64().map(|f| f as i64)),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }
}

impl SerialState {
    pub fn from_value(v: &Value) -> SerialState {
        let serials = v
            .get("serials")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|u| Some((usize::try_from(json_int(u.get("unitIndex"))?).ok()?, json_int(u.get("serial"))?)))
                    .collect()
            })
            .unwrap_or_default();
        SerialState { last: json_int(v.get("last")).unwrap_or(0), max_assigned: json_int(v.get("maxAssigned")), serials }
    }
}

/// Numer seryjny na etykiecie: min. 2 cyfry („06”, „43”, „105”).
pub(crate) fn fmt_sn(n: i64) -> String {
    format!("{n:02}")
}

/// „SN 43” / „SN 43–45” (kolejne) / „SN 43, 45” — jak `formatSerialRange()` w ProductLabelLink.tsx.
pub(crate) fn format_serial_range(serials: &[i64]) -> String {
    if serials.is_empty() {
        return String::new();
    }
    let mut s = serials.to_vec();
    s.sort_unstable();
    if s.len() == 1 {
        return format!("SN {}", fmt_sn(s[0]));
    }
    let contiguous = s.windows(2).all(|w| w[1] == w[0] + 1);
    if contiguous {
        format!("SN {}–{}", fmt_sn(s[0]), fmt_sn(s[s.len() - 1]))
    } else {
        format!("SN {}", s.iter().map(|n| fmt_sn(*n)).collect::<Vec<_>>().join(", "))
    }
}

/// Numer na tył Niimbot: `^[A-Za-z0-9-]{1,12}$`.
pub(crate) fn valid_back_sn(s: &str) -> bool {
    (1..=12).contains(&s.len()) && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Numer seryjny sztuki jak w API: liczba 1–999999.
fn parse_serial(s: &str) -> Option<i64> {
    let t = s.trim();
    if t.is_empty() || t.len() > 6 || !t.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    t.parse().ok().filter(|n| (1..=999_999).contains(n))
}

/// Tekst błędu z wyjścia programatora: ostatnia linia „BLAD: …” (bez prefiksu),
/// a gdy jej nie ma — ostatnia niepusta linia; w ostateczności kod wyjścia.
pub(crate) fn niimbot_error(output: &str, code: Option<i32>) -> String {
    let lines: Vec<&str> = output.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let line = lines.iter().rev().find(|l| l.starts_with("BLAD:")).or(lines.last());
    match line {
        Some(l) => l.trim_start_matches("BLAD:").trim().to_string(),
        None => format!("Kod wyjścia {}", code.map_or_else(|| "?".to_string(), |c| c.to_string())),
    }
}

/// Drukuje `copies` kopii TEGO SAMEGO numeru na Niimbot B1 Pro (Bluetooth) przez
/// programator: `--niimbot-back <SN> <kopie>`. Limit czasu: 30 s + 20 s na kopię.
pub(crate) fn run_niimbot_back(sn: &str, copies: u32) -> Result<(), String> {
    let mut cmd = desktop::flasher_command(&["--niimbot-back", sn, &copies.to_string()])?;
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("Nie udało się uruchomić programatora: {e}"))?;

    fn drain(pipe: Option<impl Read + Send + 'static>) -> std::thread::JoinHandle<String> {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            if let Some(mut p) = pipe {
                let _ = p.read_to_end(&mut buf);
            }
            String::from_utf8_lossy(&buf).into_owned()
        })
    }
    let out_t = drain(child.stdout.take());
    let err_t = drain(child.stderr.take());

    let deadline = Instant::now() + Duration::from_secs(30 + 20 * u64::from(copies));
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                break None;
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(100)),
            Err(e) => return Err(format!("Błąd programatora: {e}")),
        }
    };
    let output = format!("{}\n{}", out_t.join().unwrap_or_default(), err_t.join().unwrap_or_default());
    match status {
        Some(st) if st.success() => Ok(()),
        Some(st) => Err(niimbot_error(&output, st.code())),
        None => Err("Przekroczono czas oczekiwania na drukarkę Niimbot".into()),
    }
}

// --- stan strony ------------------------------------------------------------------------------

#[derive(Debug, Clone, Default)]
struct UnitRow {
    include: bool,
    sn_draft: String,
    saved: Option<i64>,
    name: String,
}

impl UnitRow {
    fn saved_text(&self) -> String {
        self.saved.map(fmt_sn).unwrap_or_default()
    }

    /// Numer wpisany inaczej niż zapisany na serwerze.
    fn dirty(&self) -> bool {
        self.sn_draft.trim() != self.saved_text()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PrintMode {
    Print,
    Open,
    Save,
}

impl PrintMode {
    fn tag(self) -> &'static str {
        match self {
            PrintMode::Print => "label_print",
            PrintMode::Open => "label_open",
            PrintMode::Save => "label_save",
        }
    }

    pub fn from_tag(tag: &str) -> Option<PrintMode> {
        [PrintMode::Print, PrintMode::Open, PrintMode::Save].into_iter().find(|m| m.tag() == tag)
    }
}

pub(crate) struct PrintOut {
    msg: String,
    state: Option<SerialState>,
}

#[derive(Default)]
pub(crate) struct LabelState {
    /// Id zamówienia, dla którego zbudowano listę sztuk.
    init_for: String,
    units: Vec<UnitRow>,
    serials: Remote<SerialState>,
    state: Option<SerialState>,
    counter_draft: String,
    save_unit: Action<(usize, SerialState)>,
    save_counter: Action<SerialState>,
    print: Action<PrintOut>,
    msg: Option<Msg>,
    back_sn: String,
    back_edited: bool,
    back_print: Action<(u32, String)>,
    back_msg: Option<Msg>,
}

impl LabelState {
    /// Wczytuje świeży stan serwera, nie ruszając niezapisanych edycji.
    fn apply_state(&mut self, s: SerialState) {
        let dirty: Vec<bool> = self.units.iter().map(UnitRow::dirty).collect();
        let counter_dirty = self.state.as_ref().is_some_and(|st| self.counter_draft.trim() != st.last.to_string());
        for (i, u) in self.units.iter_mut().enumerate() {
            u.saved = s.serials.iter().find(|(idx, _)| *idx == i).map(|(_, sn)| *sn);
            if !dirty[i] {
                u.sn_draft = u.saved_text();
            }
        }
        if !counter_dirty {
            self.counter_draft = s.last.to_string();
        }
        self.state = Some(s);
    }

    fn lowest_serial(&self) -> Option<i64> {
        self.units.iter().filter_map(|u| u.saved).min()
    }
}

// --- logika strony -----------------------------------------------------------------------------

impl OrderDetailPage {
    /// Odbiera wyniki akcji sekcji etykiet (każdy dokładnie raz).
    pub(crate) fn label_poll(&mut self, cx: &mut Ctx) {
        let l = &mut self.plabel;
        if l.serials.just_loaded()
            && let Some(s) = l.serials.data().cloned() {
                l.apply_state(s);
            }
        if let Some(e) = l.serials.poll_error() {
            l.msg = Msg::err(format!("Numery seryjne: {e}"));
        }

        if let Some(res) = l.save_unit.poll() {
            match res {
                Ok((i, s)) => {
                    l.apply_state(s);
                    if let Some(u) = l.units.get_mut(i) {
                        u.sn_draft = u.saved_text();
                        l.msg = Msg::ok(format!("Sztuka {}: zapisano SN {}", i + 1, u.saved_text()));
                    }
                }
                Err(e) => l.msg = Msg::err(e.to_string()),
            }
        }

        if let Some(res) = l.save_counter.poll() {
            match res {
                Ok(s) => {
                    l.counter_draft = s.last.to_string();
                    l.msg = Msg::ok(format!(
                        "Ostatni wydany SN = {} — następna nowa sztuka dostanie {} (lub kolejny wolny).",
                        fmt_sn(s.last),
                        fmt_sn(s.last + 1)
                    ));
                    l.state = Some(SerialState { serials: l.state.as_ref().map(|o| o.serials.clone()).unwrap_or_default(), ..s });
                }
                Err(e) => l.msg = Msg::err(e.to_string()),
            }
        }

        if let Some(res) = l.print.poll() {
            match res {
                Ok(out) => {
                    if let Some(s) = out.state {
                        l.apply_state(s);
                    }
                    if !out.msg.is_empty() {
                        cx.toasts.success(out.msg.clone());
                        l.msg = Msg::ok(out.msg);
                    }
                }
                Err(e) => {
                    cx.toasts.error(e.to_string());
                    l.msg = Msg::err(e.to_string());
                }
            }
        }

        if let Some(res) = l.back_print.poll() {
            match res {
                Ok((n, sn)) => {
                    let text = format!("Wysłano do Niimbot: SN {sn} × {n}");
                    cx.toasts.success(text.clone());
                    l.back_msg = Msg::ok(text);
                }
                Err(e) => {
                    cx.toasts.error(format!("Niimbot: {e}"));
                    l.back_msg = Msg::err(e.to_string());
                }
            }
        }
    }

    /// Drukuje / otwiera / zapisuje PDF z etykietami zaznaczonych sztuk. Gdy któraś ma
    /// numer niezapisany na serwerze, najpierw pyta (`force` = już potwierdzone).
    pub(crate) fn start_label_print(&mut self, ctx: &egui::Context, cx: &mut Ctx, mode: PrintMode, force: bool) {
        let l = &self.plabel;
        let selected: Vec<usize> = (0..l.units.len()).filter(|i| l.units[*i].include).collect();
        if selected.is_empty() || l.print.is_running() {
            return;
        }
        if !force {
            let unsaved: Vec<String> =
                selected.iter().filter(|i| l.units[**i].dirty() && !l.units[**i].sn_draft.trim().is_empty()).map(|i| (i + 1).to_string()).collect();
            if !unsaved.is_empty() {
                self.confirm.open(
                    "Numer seryjny niezapisany",
                    &format!("Sztuka {}: numer seryjny nie jest zapisany na serwerze.\n\nDrukować mimo to?", unsaved.join(", ")),
                    "Drukuj mimo to",
                    false,
                    mode.tag(),
                );
                return;
            }
        }
        // (indeks, SN do wydruku — puste = przydzielić na serwerze, imię)
        let units: Vec<(usize, String, String)> =
            selected.iter().map(|i| (*i, l.units[*i].sn_draft.trim().to_string(), l.units[*i].name.trim().to_string())).collect();
        let api = cx.api.clone();
        let order_id = self.id.clone();
        let printer = cx.settings.label_printer.clone();
        let file = format!("etykieta-{}.pdf", self.order.data().map_or("zamowienie", |o| o.order_number.as_str()));
        self.plabel.msg = None;
        self.plabel.print.start(ctx, move || {
            let mut units = units;
            let mut state = None;
            if units.iter().any(|u| u.1.is_empty()) {
                // przydział brakujących SN (idempotentny — ponowny druk = te same numery)
                let v: Value = api.post(SERIALS_PATH, &json!({ "action": "assign", "orderId": order_id }))?;
                let s = SerialState::from_value(&v);
                for u in units.iter_mut().filter(|u| u.1.is_empty()) {
                    if let Some((_, sn)) = s.serials.iter().find(|(i, _)| *i == u.0) {
                        u.1 = fmt_sn(*sn);
                    }
                }
                state = Some(s);
            }
            if let Some(u) = units.iter().find(|u| u.1.is_empty()) {
                return Err(err_msg(format!("Brak numeru seryjnego dla sztuki {}", u.0 + 1)));
            }
            let n = units.len();
            let label_units: Vec<LabelUnit> = units.into_iter().map(|(_, serial, name)| LabelUnit { serial, name }).collect();
            let pdf = render_product_labels(&label_units).map_err(err_msg)?;
            let msg = match mode {
                PrintMode::Print => desktop::print_pdf(&pdf, &printer).map(|()| format!("Wysłano do drukarki {printer} ({n} szt. = {} etykiet)", 2 * n)),
                PrintMode::Open => desktop::open_bytes("kalkmate-etykieta", "pdf", &pdf).map(|()| String::new()),
                PrintMode::Save => desktop::save_dialog(&file, "PDF", &["pdf"], &pdf)
                    .map(|p| p.map(|p| format!("Zapisano {}", p.display())).unwrap_or_default()),
            }
            .map_err(err_msg)?;
            Ok(PrintOut { msg, state })
        });
    }

    pub(crate) fn labels_section(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        let ctx = ui.ctx().clone();
        let p = pal(ui);

        // lista sztuk z zamówienia (raz na zamówienie) + odczyt numerów (bez przydziału)
        if self.plabel.init_for != o.id {
            let first = !self.plabel.init_for.is_empty();
            self.plabel.init_for = o.id.clone();
            self.plabel.units = o.unit_names().into_iter().map(|name| UnitRow { include: true, name, ..UnitRow::default() }).collect();
            if first {
                self.plabel.serials.invalidate();
            }
        }
        if self.plabel.serials.needs_load() {
            let api = cx.api.clone();
            let path = format!("{SERIALS_PATH}?orderId={}", enc(&o.id));
            self.plabel.serials.request(&ctx, move || Ok(SerialState::from_value(&api.get::<Value>(&path)?)));
        }
        let loading = self.plabel.serials.is_loading();

        // domyślny numer na tył = najniższy SN zamówienia (dopóki nie edytowano ręcznie)
        if !self.plabel.back_edited {
            self.plabel.back_sn = self.plabel.lowest_serial().map(fmt_sn).unwrap_or_default();
        }

        let mut refresh = false;
        let mut save_unit: Option<usize> = None;
        let mut save_counter = false;
        let mut print_mode: Option<PrintMode> = None;
        let mut back_copies: Option<u32> = None;
        let printer = cx.settings.label_printer.clone();
        let l = &mut self.plabel;
        let print_busy = l.print.is_running();
        let unit_busy = l.save_unit.is_running();
        let counter_busy = l.save_counter.is_running();
        let back_busy = l.back_print.is_running();
        let selected = l.units.iter().filter(|u| u.include).count();
        let total = l.units.len();

        ui::section(
            ui,
            "Etykieta produktowa",
            |ui| {
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież numery seryjne").clicked() {
                    refresh = true;
                }
            },
            |ui| {
                ui::faint(ui, "100×150 mm, drukarka termiczna. Każda sztuka = 2 etykiety: tył, potem przód. Numery seryjne przydzielane są automatycznie przy pierwszym druku.");
                ui.add_space(6.0);

                // licznik „ostatni wydany SN”
                if let Some(st) = l.state.clone() {
                    ui.horizontal_wrapped(|ui| {
                        ui.label(theme::label("Ostatni wydany numer seryjny").color(p.text_muted));
                        ui.add(TextEdit::singleline(&mut l.counter_draft).desired_width(70.0).font(egui::TextStyle::Monospace));
                        let dirty = l.counter_draft.trim() != st.last.to_string();
                        if gated(ui, dirty && !counter_busy, |ui| ui::button(ui, icons::FLOPPY_DISK, "Zapisz")) {
                            save_counter = true;
                        }
                        let mut hint = format!("następna nowa sztuka: {}", fmt_sn(st.last + 1));
                        if let Some(m) = st.max_assigned {
                            hint.push_str(&format!(" · najwyższy przypisany: {}", fmt_sn(m)));
                        }
                        ui::faint(ui, hint);
                    });
                    ui.add_space(4.0);
                }

                let range = format_serial_range(&l.units.iter().filter_map(|u| u.saved).collect::<Vec<_>>());
                if !range.is_empty() {
                    ui.label(theme::mono(range).color(p.text_muted));
                    ui.add_space(4.0);
                }

                // sztuki
                if l.units.is_empty() {
                    ui::faint(ui, "Brak sztuk w zamówieniu.");
                } else {
                    egui::ScrollArea::vertical().max_height(360.0).id_salt("label_units_scroll").auto_shrink([false, true]).show(ui, |ui| {
                        egui::Grid::new("label_units").num_columns(4).spacing([12.0, 6.0]).show(ui, |ui| {
                            for h in ["Druk", "Sztuka", "Numer seryjny (SN)", "Imię / nick na etykiecie"] {
                                ui.label(theme::label(h).color(p.text_muted));
                            }
                            ui.end_row();
                            for (i, u) in l.units.iter_mut().enumerate() {
                                ui.checkbox(&mut u.include, "").on_hover_text(format!("Drukuj sztukę {}", i + 1));
                                ui.label(theme::mono(format!("{} / {}", i + 1, total)).color(p.text));
                                ui.horizontal(|ui| {
                                    let resp = ui.add(
                                        TextEdit::singleline(&mut u.sn_draft)
                                            .desired_width(70.0)
                                            .char_limit(12)
                                            .font(egui::TextStyle::Monospace)
                                            .hint_text("auto"),
                                    );
                                    resp.on_hover_text("Puste = numer zostanie przydzielony przy druku");
                                    let dirty = u.dirty();
                                    let can = dirty && !u.sn_draft.trim().is_empty() && !unit_busy;
                                    if gated(ui, can, |ui| ui::button(ui, icons::FLOPPY_DISK, "Zapisz")) {
                                        save_unit = Some(i);
                                    }
                                    if dirty && !u.sn_draft.trim().is_empty() {
                                        ui::badge(ui, "niezapisany", Tone::Warning);
                                    }
                                });
                                ui.add(TextEdit::singleline(&mut u.name).desired_width(240.0).char_limit(NAME_MAX).hint_text("(bez personalizacji)"));
                                ui.end_row();
                            }
                        });
                    });
                }

                ui.add_space(8.0);
                ui.horizontal_wrapped(|ui| {
                    let can = selected > 0 && !print_busy;
                    let text = if print_busy {
                        "Przygotowuję…".to_string()
                    } else {
                        format!("Drukuj ({selected} szt. = {} etykiet)", selected * 2)
                    };
                    if gated(ui, can, |ui| ui::button_primary(ui, icons::PRINTER, &text)) {
                        print_mode = Some(PrintMode::Print);
                    }
                    if gated(ui, can, |ui| ui::button(ui, icons::EYE, "Podgląd PDF")) {
                        print_mode = Some(PrintMode::Open);
                    }
                    if gated(ui, can, |ui| ui::button(ui, icons::FILE_PDF, "Zapisz PDF")) {
                        print_mode = Some(PrintMode::Save);
                    }
                    ui::faint(ui, format!("Drukarka: {printer}"));
                });
                show_msg(ui, &l.msg);

                // tył kalkulatora 50×30 mm na Niimbot B1 Pro
                ui.add_space(8.0);
                ui::divider(ui);
                ui.add_space(8.0);
                ui.label(theme::strong("Tył SN — Niimbot B1 Pro (50×30 mm, Bluetooth)").color(p.text));
                ui::faint(ui, "Etykieta na tył kalkulatora (CE, producent, SN). Wszystkie kopie mają TEN SAM numer.");
                ui.add_space(4.0);
                ui.horizontal_wrapped(|ui| {
                    ui.label(theme::label("Tył SN").color(p.text_muted));
                    let resp = ui.add(
                        TextEdit::singleline(&mut l.back_sn).desired_width(90.0).char_limit(12).font(egui::TextStyle::Monospace).hint_text("np. 47"),
                    );
                    if resp.changed() {
                        l.back_sn.retain(|c| c.is_ascii_alphanumeric() || c == '-');
                        l.back_edited = true;
                    }
                    let ok = valid_back_sn(l.back_sn.trim()) && !back_busy;
                    for n in [1u32, 5] {
                        let text = if back_busy { "…".to_string() } else { format!("Drukuj {n}") };
                        if gated(ui, ok, |ui| ui::button(ui, icons::PRINTER, &text)) {
                            back_copies = Some(n);
                        }
                    }
                    if back_busy {
                        ui.add(egui::Spinner::new().size(14.0));
                        ui::faint(ui, "Drukuję na Niimbot (może potrwać kilkanaście sekund)…");
                    }
                });
                show_msg(ui, &l.back_msg);
            },
        );

        // --- akcje zebrane w klatce ---
        if refresh {
            self.plabel.serials.invalidate();
        }
        if let Some(i) = save_unit {
            let draft = self.plabel.units[i].sn_draft.trim().to_string();
            match parse_serial(&draft) {
                None => self.plabel.msg = Msg::err("Numer seryjny musi być liczbą 1–999999 (np. 43 lub 06)."),
                Some(serial) => {
                    self.plabel.msg = None;
                    let api = cx.api.clone();
                    let order_id = self.id.clone();
                    self.plabel.save_unit.start(&ctx, move || {
                        let v: Value = api.post(SERIALS_PATH, &json!({ "action": "set", "orderId": order_id, "unitIndex": i, "serial": serial }))?;
                        Ok((i, SerialState::from_value(&v)))
                    });
                }
            }
        }
        if save_counter {
            let draft = self.plabel.counter_draft.trim().to_string();
            if draft.is_empty() || draft.len() > 6 || !draft.chars().all(|c| c.is_ascii_digit()) {
                self.plabel.msg = Msg::err("Ostatni numer seryjny musi być liczbą 0–999999.");
            } else {
                self.plabel.msg = None;
                let api = cx.api.clone();
                self.plabel.save_counter.start(&ctx, move || {
                    let v: Value = api.post(SERIALS_PATH, &json!({ "action": "setCounter", "last": draft }))?;
                    Ok(SerialState::from_value(&v))
                });
            }
        }
        if let Some(mode) = print_mode {
            self.start_label_print(&ctx, cx, mode, false);
        }
        if let Some(n) = back_copies {
            let sn = self.plabel.back_sn.trim().to_string();
            if valid_back_sn(&sn) && !self.plabel.back_print.is_running() {
                self.plabel.back_msg = None;
                self.plabel.back_print.start(&ctx, move || run_niimbot_back(&sn, n).map(|()| (n, sn)).map_err(err_msg));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serial_range_formats() {
        assert_eq!(format_serial_range(&[]), "");
        assert_eq!(format_serial_range(&[6]), "SN 06");
        assert_eq!(format_serial_range(&[43, 44, 45]), "SN 43–45");
        assert_eq!(format_serial_range(&[45, 43, 44]), "SN 43–45");
        assert_eq!(format_serial_range(&[43, 45]), "SN 43, 45");
        assert_eq!(format_serial_range(&[105]), "SN 105");
    }

    #[test]
    fn back_sn_validation() {
        assert!(valid_back_sn("47"));
        assert!(valid_back_sn("A-12"));
        assert!(valid_back_sn("123456789012"));
        assert!(!valid_back_sn(""));
        assert!(!valid_back_sn("1234567890123"));
        assert!(!valid_back_sn("4 7"));
        assert!(!valid_back_sn("zażółć"));
    }

    #[test]
    fn serial_parse_like_server() {
        assert_eq!(parse_serial("43"), Some(43));
        assert_eq!(parse_serial(" 06 "), Some(6));
        assert_eq!(parse_serial("0"), None);
        assert_eq!(parse_serial("1000000"), None);
        assert_eq!(parse_serial("4a"), None);
        assert_eq!(parse_serial(""), None);
    }

    #[test]
    fn serial_state_from_api() {
        let v = json!({"last": 44, "maxAssigned": "45", "serials": [{"unitIndex": 0, "serial": 43}, {"unitIndex": "1", "serial": 44.0}]});
        let s = SerialState::from_value(&v);
        assert_eq!(s, SerialState { last: 44, max_assigned: Some(45), serials: vec![(0, 43), (1, 44)] });
        assert_eq!(SerialState::from_value(&json!({})), SerialState::default());
    }

    #[test]
    fn niimbot_error_text() {
        assert_eq!(niimbot_error("start\nBLAD: Nie znaleziono drukarki\n", Some(1)), "Nie znaleziono drukarki");
        assert_eq!(niimbot_error("coś poszło nie tak\n\n", Some(2)), "coś poszło nie tak");
        assert_eq!(niimbot_error("BLAD: pierwszy\ninfo na końcu", Some(1)), "pierwszy");
        assert_eq!(niimbot_error("  \n", Some(3)), "Kod wyjścia 3");
    }

    #[test]
    fn apply_state_keeps_dirty_drafts() {
        let mut l = LabelState {
            units: vec![UnitRow { include: true, ..UnitRow::default() }, UnitRow { include: true, sn_draft: "99".into(), ..UnitRow::default() }],
            ..LabelState::default()
        };
        l.apply_state(SerialState { last: 44, max_assigned: Some(44), serials: vec![(0, 43), (1, 44)] });
        assert_eq!(l.units[0].sn_draft, "43");
        assert_eq!(l.units[1].sn_draft, "99"); // niezapisana edycja zostaje
        assert!(l.units[1].dirty());
        assert_eq!(l.counter_draft, "44");
        assert_eq!(l.lowest_serial(), Some(43));
    }

    #[test]
    fn unit_names_from_order() {
        let mut o = Order { quantity: 3, ..Order::default() };
        assert_eq!(o.unit_names(), vec!["", "", ""]);
        o.personalizations = vec![("A".into(), "Jan".into()), ("B".into(), "Ola".into())];
        assert_eq!(o.unit_names(), vec!["Jan", "Ola", ""]);
        let o2 = Order { quantity: 1, personalized_name: Some("Ewa".into()), ..Order::default() };
        assert_eq!(o2.unit_names(), vec!["Ewa"]);
    }
}
