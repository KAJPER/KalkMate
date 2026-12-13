//! Base Courier: wycena, nadanie (krajowe i zagraniczne), podjazd kuriera,
//! dokumenty celne, etykieta, powiązanie ręcznie nadanej paczki, eksport CSV.

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, icons, ui, Ctx, Tone};

use crate::addr::{needs_state_code, split_city_state};
use crate::csv;
use crate::model::{BcPreview, Order, RecvEdit};
use crate::ux::{edit, edit_hint, err_msg, gated, group_label, inner_box, show_msg};
use crate::{DocMode, LabelMode, OrderDetailPage, PickupMode};

fn minutes(t: &str) -> Option<i32> {
    let (h, m) = t.trim().split_once(':')?;
    let h: i32 = h.parse().ok()?;
    let m: i32 = m.parse().ok()?;
    ((0..24).contains(&h) && (0..60).contains(&m)).then_some(h * 60 + m)
}

fn is_pdf(bytes: &[u8]) -> bool {
    bytes.starts_with(b"%PDF")
}

impl OrderDetailPage {
    // --- walidacja ---------------------------------------------------------------------------

    fn recv_error(&self, p: &BcPreview) -> String {
        self.recv.as_ref().map(|r| r.error(p)).unwrap_or_default()
    }

    fn pickup_error(&self, p: &BcPreview) -> String {
        if self.pickup_mode != PickupMode::Courier {
            return String::new();
        }
        if self.pickup_addr.is_empty() {
            return "Wybierz adres odbioru.".into();
        }
        if self.pickup_date.trim().is_empty() {
            return "Wybierz dzień odbioru.".into();
        }
        if chrono::NaiveDate::parse_from_str(self.pickup_date.trim(), "%Y-%m-%d").is_err() {
            return "Podaj dzień odbioru w formacie RRRR-MM-DD.".into();
        }
        if let Some(pk) = &p.pickup {
            if !pk.min_date.is_empty() && self.pickup_date.trim() < pk.min_date.as_str() {
                return "Dzień odbioru nie może być w przeszłości.".into();
            }
        }
        let (Some(from), Some(to)) = (minutes(&self.pickup_from), minutes(&self.pickup_to)) else {
            return "Podaj godziny podjazdu (od – do) w formacie GG:MM.".into();
        };
        if to - from < 120 {
            return "Okno podjazdu musi trwać co najmniej 2 godziny.".into();
        }
        String::new()
    }

    fn pickup_is_weekend(&self) -> bool {
        use chrono::Datelike;
        self.pickup_mode == PickupMode::Courier
            && chrono::NaiveDate::parse_from_str(self.pickup_date.trim(), "%Y-%m-%d")
                .map(|d| matches!(d.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun))
                .unwrap_or(false)
    }

    fn pickup_label(&self, p: &BcPreview) -> String {
        p.pickup
            .as_ref()
            .and_then(|pk| pk.addresses.iter().find(|(k, _)| *k == self.pickup_addr))
            .map(|(_, l)| l.clone())
            .unwrap_or_default()
    }

    fn pickup_confirm_line(&self, p: &BcPreview) -> String {
        if self.pickup_mode == PickupMode::Courier {
            format!(
                "Podjazd kuriera: {}, {}–{}\nAdres odbioru: {}\n",
                self.pickup_date,
                self.pickup_from,
                self.pickup_to,
                self.pickup_label(p)
            )
        } else {
            "Odbiór: nadajesz sam (bez podjazdu kuriera)\n".into()
        }
    }

    // --- stan po wycenie ----------------------------------------------------------------------

    pub(crate) fn apply_preview(&mut self, p: BcPreview) {
        if self.recv.is_none() {
            self.recv = Some(RecvEdit::from_receiver(&p.receiver));
        }
        if let Some(pk) = &p.pickup {
            if self.pickup_addr.is_empty() {
                self.pickup_addr = pk.addresses.first().map(|(k, _)| k.clone()).unwrap_or_default();
            }
            if self.pickup_date.is_empty() {
                self.pickup_date = pk.default_date.clone();
            }
        }
        if let Some(v) = p.customs_value {
            if self.customs_value.is_empty() {
                self.customs_value = format!("{v}");
            }
        }
        self.bc_preview = Some(p);
    }

    // --- akcje --------------------------------------------------------------------------------

    fn start_quote(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        self.bc_msg = None;
        let api = cx.api.clone();
        let path = self.path("/basecourier");
        self.bc_quote.start(ctx, move || api.get::<Value>(&path));
    }

    pub(crate) fn start_bc_create(&mut self, ctx: &egui::Context, cx: &mut Ctx, intl: bool) {
        let Some(p) = self.bc_preview.clone() else { return };
        let recv = self.recv.clone().unwrap_or_default();
        let mut body = json!({
            "receiver": {
                "name": recv.name, "phone": recv.phone, "email": recv.email,
                "street": recv.street, "postal": recv.postal, "city": recv.city, "state": recv.state,
            },
            "saveToOrder": !self.skip_save_to_order && recv.changed(&p),
        });
        if intl {
            body["courierCode"] = json!(self.selected_courier);
        }
        if self.pickup_mode == PickupMode::Courier {
            body["pickup"] = json!({
                "addressKey": self.pickup_addr, "date": self.pickup_date.trim(),
                "from": self.pickup_from.trim(), "to": self.pickup_to.trim(),
            });
        }
        self.bc_msg = None;
        let api = cx.api.clone();
        let path = self.path("/basecourier");
        self.bc_create.start(ctx, move || api.post::<Value, Value>(&path, &body));
    }

    fn start_label(&mut self, ctx: &egui::Context, cx: &mut Ctx, o: &Order, mode: LabelMode) {
        let api = cx.api.clone();
        let path = self.path("/basecourier/label");
        let printer = cx.settings.label_printer.clone();
        let name = format!("etykieta-{}.pdf", o.order_number);
        self.label_mode = Some(mode);
        self.label_msg = None;
        self.label.start(ctx, move || {
            let file = api.get_bytes(&path)?;
            if !is_pdf(&file.bytes) {
                return Err(err_msg("Base Courier nie zwrócił etykiety PDF"));
            }
            match mode {
                LabelMode::Print => {
                    desktop::print_pdf(&file.bytes, &printer).map_err(err_msg)?;
                    Ok(format!("Wysłano do druku ({printer})"))
                }
                LabelMode::Open => {
                    desktop::open_bytes("etykieta", "pdf", &file.bytes).map_err(err_msg)?;
                    Ok(String::new())
                }
                LabelMode::Save => match desktop::save_dialog(&name, "PDF", &["pdf"], &file.bytes).map_err(err_msg)? {
                    Some(p) => Ok(format!("Zapisano {}", p.display())),
                    None => Ok(String::new()),
                },
            }
        });
    }

    fn start_doc(&mut self, ctx: &egui::Context, cx: &mut Ctx, path: String, name: String, mode: DocMode) {
        let api = cx.api.clone();
        self.doc.start(ctx, move || {
            let file = api.get_bytes(&path)?;
            if !is_pdf(&file.bytes) {
                return Err(err_msg("Serwer nie zwrócił pliku PDF"));
            }
            match mode {
                DocMode::Open => {
                    desktop::open_bytes(name.trim_end_matches(".pdf"), "pdf", &file.bytes).map_err(err_msg)?;
                    Ok(String::new())
                }
                DocMode::Save => match desktop::save_dialog(&name, "PDF", &["pdf"], &file.bytes).map_err(err_msg)? {
                    Some(p) => Ok(format!("Zapisano {}", p.display())),
                    None => Ok(String::new()),
                },
            }
        });
    }

    // --- sekcja Base Courier ---------------------------------------------------------------------

    pub(crate) fn bc_section(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        ui::section(ui, "Base Courier — nadaj przesyłkę", |_| {}, |ui| {
            ui::faint(
                ui,
                "InPost Paczkomat / kurier zagraniczny przez API basecourier.com · pudełko 18×12×4 cm, 1 kg · nadanie samodzielne lub z podjazdem kuriera",
            );
            if self.is_bc(o) {
                self.bc_done_view(ui, cx, o);
            } else {
                self.bc_form(ui, cx, o);
            }
            if self.bc_msg.is_some() {
                ui.add_space(4.0);
            }
            show_msg(ui, &self.bc_msg);
        });
    }

    fn bc_done_view(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        let p = pal(ui);
        let ctx = ui.ctx().clone();
        ui::callout(ui, Tone::Success, "Przesyłka nadana przez Base Courier");
        ui::kv_grid(ui, "bc_done", |ui| {
            if !o.furgonetka_package_id.is_empty() {
                ui::kv(ui, "ID zlecenia", theme::mono(&o.furgonetka_package_id));
            }
            let number = if o.tracking_number.is_empty() { self.tracking.clone() } else { o.tracking_number.clone() };
            if !number.is_empty() {
                ui::kv(ui, "Numer przesyłki", theme::mono(number));
            }
        });
        ui.add_space(4.0);
        let busy = self.label.is_running();
        ui.horizontal_wrapped(|ui| {
            let printing = busy && self.label_mode == Some(LabelMode::Print);
            if gated(ui, !busy, |ui| ui::button_primary(ui, icons::PRINTER, if printing { "Drukuję…" } else { "Drukuj etykietę" })) {
                self.start_label(&ctx, cx, o, LabelMode::Print);
            }
            let opening = busy && self.label_mode == Some(LabelMode::Open);
            if gated(ui, !busy, |ui| ui::button(ui, icons::FILE_PDF, if opening { "Otwieram…" } else { "Otwórz PDF" })) {
                self.start_label(&ctx, cx, o, LabelMode::Open);
            }
            let saving = busy && self.label_mode == Some(LabelMode::Save);
            if gated(ui, !busy, |ui| ui::button(ui, icons::DOWNLOAD_SIMPLE, if saving { "Zapisuję…" } else { "Zapisz PDF" })) {
                self.start_label(&ctx, cx, o, LabelMode::Save);
            }
        });
        ui::faint(ui, format!("Drukarka etykiet: {} (pionowo, 1 kopia, mono, bez okna dialogowego)", cx.settings.label_printer));
        if self.label_msg.is_some() {
            ui.add_space(2.0);
        }
        show_msg(ui, &self.label_msg);
        let _ = p;
    }

    fn bc_form(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        let ctx = ui.ctx().clone();
        let quoting = self.bc_quote.is_running();
        let creating = self.bc_create.is_running();

        let Some(p) = self.bc_preview.clone() else {
            ui.add_space(4.0);
            ui::muted(ui, "Najpierw sprawdź dane i wycenę — zobaczysz odbiorcę, Paczkomat (albo kurierów dla zagranicy) i koszt nadania.");
            ui.add_space(4.0);
            if gated(ui, !quoting, |ui| ui::button_primary(ui, icons::MAGNIFYING_GLASS, if quoting { "Wyceniam…" } else { "Sprawdź dane i wycenę" })) {
                self.start_quote(&ctx, cx);
            }
            self.link_section(ui, cx);
            return;
        };

        ui.add_space(4.0);
        let recv_err = self.recv_error(&p);
        let pickup_err = self.pickup_error(&p);

        inner_box(ui, |ui| {
            self.receiver_editor(ui, &p, &recv_err);
            ui.add_space(8.0);
            ui::divider(ui);
            ui.add_space(8.0);
            if p.international {
                ui.horizontal(|ui| {
                    ui::muted(ui, "Kraj:");
                    ui.label(theme::mono(&p.country).color(pal(ui).warning));
                    ui::faint(ui, "— poza Polską, bez Paczkomatów");
                });
                if p.quotes.is_empty() {
                    ui::callout(ui, Tone::Danger, "Żaden kurier Base Courier nie zwrócił ceny dla tej paczki (1 kg, 18×12×4 cm) do tego kraju.");
                } else {
                    ui::muted(ui, "Wybierz kuriera (ceny brutto):");
                    for q in &p.quotes {
                        ui.horizontal(|ui| {
                            ui.radio_value(&mut self.selected_courier, q.code.clone(), &q.name);
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                let c = pal(ui);
                                ui.label(theme::mono(format!("({} netto)", q.price.netto)).color(c.text_faint));
                                ui.label(theme::mono(format!("{} zł", q.price.value)).color(c.text));
                            });
                        });
                    }
                }
            } else {
                ui.horizontal(|ui| {
                    ui::muted(ui, "Paczkomat:");
                    if p.receiver.locker_code.is_empty() {
                        ui.label(theme::mono("— BRAK —").color(pal(ui).danger));
                    } else {
                        ui.label(theme::mono(&p.receiver.locker_code).color(pal(ui).warning));
                    }
                });
                ui.horizontal(|ui| {
                    ui::muted(ui, "Koszt nadania:");
                    match &p.valuation {
                        Some(v) => ui.label(theme::mono(format!("{} zł brutto ({} netto)", v.value, v.netto)).color(pal(ui).text)),
                        None => ui.label("brak wyceny"),
                    };
                });
            }
        });

        if p.pickup.is_some() {
            ui.add_space(4.0);
            self.pickup_box(ui, &p, &pickup_err);
        }
        if p.international && p.needs_customs_docs {
            ui.add_space(4.0);
            self.customs_box(ui, cx, o, &p);
        }

        ui.add_space(8.0);
        let (can_ship, hint) = if p.international {
            let ok = !creating && !self.selected_courier.is_empty() && recv_err.is_empty() && pickup_err.is_empty();
            (ok, if self.selected_courier.is_empty() { "Najpierw wybierz kuriera" } else { "" })
        } else {
            let ok = !creating && !p.receiver.locker_code.is_empty() && recv_err.is_empty() && pickup_err.is_empty();
            (ok, "")
        };
        ui.horizontal_wrapped(|ui| {
            let label = if p.international { "Odśwież wycenę" } else { "Sprawdź dane i wycenę" };
            if gated(ui, !quoting && !creating, |ui| ui::button(ui, icons::ARROWS_CLOCKWISE, if quoting { "Wyceniam…" } else { label })) {
                self.start_quote(&ctx, cx);
            }
            let ship = ui
                .add_enabled_ui(can_ship, |ui| ui::button_primary(ui, icons::PAPER_PLANE_TILT, if creating { "Nadaję…" } else { "Nadaj przesyłkę (płatne)" }))
                .inner;
            if ship.clicked() {
                self.open_ship_confirm(&p, o);
            }
            if !hint.is_empty() {
                ui::faint(ui, hint);
            }
        });
        if !can_ship && !creating && (!recv_err.is_empty() || !pickup_err.is_empty()) {
            ui::faint(ui, if recv_err.is_empty() { &pickup_err } else { &recv_err });
        }
        ui::faint(
            ui,
            if p.international {
                "Adres drzwi-drzwi z zamówienia (bez Paczkomatu). Koszt pobierany ze Skarbonki na koncie Base Courier."
            } else {
                "Koszt pobierany ze Skarbonki na koncie Base Courier — pilnuj salda. Po nadaniu numer przesyłki zapisuje się w zamówieniu, a status aktualizuje się automatycznie ze śledzenia InPost."
            },
        );
        self.link_section(ui, cx);
    }

    fn open_ship_confirm(&mut self, p: &BcPreview, o: &Order) {
        let recv = self.recv.clone().unwrap_or_default();
        let name = if recv.name.is_empty() { o.customer_name.clone() } else { recv.name.clone() };
        if p.international {
            let q = p.quotes.iter().find(|q| q.code == self.selected_courier);
            let text = format!(
                "Kurier: {}\nKraj: {}\nOdbiorca: {} · {}\n{}{}Koszt: {} — pobierany z Twojego konta Base Courier.\n\nTej operacji nie da się cofnąć z panelu.",
                q.map(|q| q.name.as_str()).unwrap_or(&self.selected_courier),
                p.country,
                name,
                recv.phone,
                self.pickup_confirm_line(p),
                if p.needs_customs_docs { "Dokumenty celne: wersja papierowa — wydrukuj fakturę celną w 3 egz. i dołącz do paczki.\n" } else { "" },
                q.map(|q| format!("{} zł brutto", q.price.value)).unwrap_or_else(|| "wg cennika".into()),
            );
            self.confirm.open("Nadać przesyłkę zagraniczną?", &text, "Nadaj przesyłkę", true, "bc_intl");
        } else {
            let locker = if p.receiver.locker_code.is_empty() { o.pickup_point.clone() } else { p.receiver.locker_code.clone() };
            let text = format!(
                "Odbiorca: {} · {}\nPaczkomat: {}\n{}Koszt: {} — pobierany z Twojego konta Base Courier.\n\nTej operacji nie da się cofnąć z panelu.",
                name,
                recv.phone,
                locker,
                self.pickup_confirm_line(p),
                p.valuation.as_ref().map(|v| format!("{} zł brutto", v.value)).unwrap_or_else(|| "wg cennika".into()),
            );
            self.confirm.open("Nadać przesyłkę InPost Paczkomat?", &text, "Nadaj przesyłkę", true, "bc_domestic");
        }
    }

    fn receiver_editor(&mut self, ui: &mut egui::Ui, p: &BcPreview, error: &str) {
        let Some(r) = self.recv.as_mut() else { return };
        group_label(ui, "Odbiorca — możesz poprawić dane przed nadaniem");
        ui.horizontal_wrapped(|ui| {
            ui::field(ui, "Imię i nazwisko", |ui| edit(ui, &mut r.name, 210.0));
            ui::field(ui, "Telefon", |ui| edit_hint(ui, &mut r.phone, 150.0, if p.international { "+36 30 123 4567" } else { "600 123 456" }));
            ui::field(ui, "E-mail", |ui| edit(ui, &mut r.email, 210.0));
        });
        if p.international {
            ui.horizontal_wrapped(|ui| {
                ui::field(ui, "Ulica i numer", |ui| edit(ui, &mut r.street, 230.0));
                ui::field(ui, "Kod pocztowy", |ui| edit(ui, &mut r.postal, 100.0));
                ui::field(ui, "Miasto", |ui| edit(ui, &mut r.city, 160.0));
                if p.needs_state {
                    ui::field(ui, "Stan / prowincja (kod)", |ui| {
                        ui.add(egui::TextEdit::singleline(&mut r.state).desired_width(60.0).char_limit(2).hint_text("np. NY"))
                    });
                    r.state = r.state.to_uppercase();
                }
            });
        }
        if !error.is_empty() {
            ui::callout(ui, Tone::Danger, error);
        } else if p.international && !r.phone_clean().starts_with('+') {
            ui::callout(ui, Tone::Warning, "Do zagranicy numer najlepiej z kodem kraju, np. +36 30 123 4567.");
        }
        if r.changed(p) {
            let mut save = !self.skip_save_to_order;
            ui.checkbox(&mut save, "Zapisz poprawione dane także w zamówieniu (po udanym nadaniu)");
            self.skip_save_to_order = !save;
        }
    }

    fn pickup_box(&mut self, ui: &mut egui::Ui, p: &BcPreview, error: &str) {
        let Some(pk) = &p.pickup else { return };
        let weekend = self.pickup_is_weekend();
        inner_box(ui, |ui| {
            group_label(ui, "Odbiór paczki");
            ui.radio_value(
                &mut self.pickup_mode,
                PickupMode::SelfSend,
                format!("Nadam sam ({}) — bez kuriera", if p.international { "w punkcie kuriera" } else { "w Paczkomacie" }),
            );
            ui.radio_value(&mut self.pickup_mode, PickupMode::Courier, "Zamów podjazd kuriera");
            if self.pickup_mode == PickupMode::Courier {
                ui.add_space(4.0);
                ui::muted(ui, "Adres odbioru:");
                for (key, label) in &pk.addresses {
                    ui.radio_value(&mut self.pickup_addr, key.clone(), label);
                }
                ui.add_space(4.0);
                ui.horizontal_wrapped(|ui| {
                    ui::field(ui, "Dzień (RRRR-MM-DD)", |ui| edit_hint(ui, &mut self.pickup_date, 130.0, &pk.default_date));
                    ui::field(ui, "Od (GG:MM)", |ui| edit(ui, &mut self.pickup_from, 70.0));
                    ui::field(ui, "Do (GG:MM)", |ui| edit(ui, &mut self.pickup_to, 70.0));
                });
                if !error.is_empty() {
                    ui::callout(ui, Tone::Danger, error);
                } else if weekend {
                    ui::callout(ui, Tone::Warning, "Uwaga: to weekend — kurierzy zwykle nie odbierają paczek w soboty i niedziele.");
                }
                ui::faint(ui, "Okno podjazdu musi trwać co najmniej 2 godziny. Adres nadawcy w zleceniu = wybrany adres odbioru.");
            }
        });
    }

    fn customs_box(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order, p: &BcPreview) {
        let ctx = ui.ctx().clone();
        let busy = self.doc.is_running();
        let currency = if p.customs_currency.is_empty() { o.currency.to_uppercase() } else { p.customs_currency.clone() };
        let value: f64 = self.customs_value.replace(',', ".").trim().parse().unwrap_or(0.0);
        let to_eur = match currency.as_str() {
            "PLN" => 1.0 / 4.3,
            "USD" => 1.0 / 1.1,
            _ => 1.0,
        };
        let over_limit = value * to_eur > 1000.0;

        let from = if self.pickup_mode == PickupMode::Courier && !self.pickup_addr.is_empty() { self.pickup_addr.clone() } else { "choroszcz".into() };
        let recv_query = self
            .recv
            .as_ref()
            .map(|r| {
                [("name", &r.name), ("phone", &r.phone), ("email", &r.email), ("street", &r.street), ("postal", &r.postal), ("city", &r.city), ("state", &r.state)]
                    .iter()
                    .map(|(k, v)| format!("&{k}={}", enc(v)))
                    .collect::<String>()
            })
            .unwrap_or_default();
        let invoice_path = self.path(&format!(
            "/customs-invoice?value={}&hs={}&origin={}&from={}{}",
            enc(&self.customs_value),
            enc(&self.customs_hs),
            enc(&self.customs_origin),
            enc(&from),
            recv_query
        ));
        let card_path = self.path(&format!("/customs-card?value={}", enc(&self.customs_value)));
        let auth_path = self.path("/customs-authorization");
        let number = &o.order_number;

        let mut start: Option<(String, String, DocMode)> = None;
        inner_box(ui, |ui| {
            let c = pal(ui);
            ui.label(theme::strong("Dokumenty celne (kraj poza UE)").color(c.warning));
            ui::muted(
                ui,
                "Przesyłka zostanie nadana z opcją „wersja papierowa” dokumentów celnych. Wydrukuj fakturę celną w 3 egzemplarzach i włóż do foliowej kieszeni na paczce.",
            );
            ui.add_space(4.0);
            ui.horizontal_wrapped(|ui| {
                ui::field(ui, &format!("Wartość ({currency})"), |ui| edit(ui, &mut self.customs_value, 100.0));
                ui::field(ui, "Kod HS", |ui| edit(ui, &mut self.customs_hs, 90.0));
                ui::field(ui, "Kraj pochodzenia", |ui| {
                    let r = ui.add(egui::TextEdit::singleline(&mut self.customs_origin).desired_width(50.0).char_limit(2));
                    self.customs_origin = self.customs_origin.to_uppercase();
                    r
                });
            });
            ui.add_space(4.0);
            let mut doc_row = |ui: &mut egui::Ui, title: &str, path: &str, name: String| {
                ui.horizontal(|ui| {
                    ui.label(RichText::new(title).color(c.text));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if gated(ui, !busy, |ui| ui::button(ui, icons::DOWNLOAD_SIMPLE, "Zapisz")) {
                            start = Some((path.to_string(), name.clone(), DocMode::Save));
                        }
                        if gated(ui, !busy, |ui| ui::button(ui, icons::FILE_PDF, "Otwórz")) {
                            start = Some((path.to_string(), name.clone(), DocMode::Open));
                        }
                    });
                });
            };
            doc_row(ui, "Faktura celna (PDF)", &invoice_path, format!("faktura-celna-{number}.pdf"));
            doc_row(ui, "Karta odprawy celnej UPS (PDF)", &card_path, format!("karta-odprawy-celnej-{number}.pdf"));
            ui::faint(
                ui,
                "Kod HS, kraj pochodzenia i wartość to Twoja deklaracja celna — sprawdź je przed wydrukiem (podpowiedzi: kalkulator 8470.10, kraj PL, kwota zamówienia). Do paczki: faktura celna w 3 egz. + Karta odprawy celnej UPS.",
            );
            if over_limit {
                ui.add_space(4.0);
                ui::callout(
                    ui,
                    Tone::Warning,
                    "Wartość przekracza 1000 EUR — Karta nie zaznacza wtedy „IE599 nie jest wymagane”, a UPS wymaga upoważnienia celnego dla agencji celnej. Pobierz i dołącz podpisane upoważnienie (jednorazowe, tylko do tej przesyłki).",
                );
                doc_row(ui, "Upoważnienie celne UPS (PDF)", &auth_path, format!("upowaznienie-celne-{number}.pdf"));
                ui::faint(ui, "Wypełnia PESEL (z konfiguracji serwera) i zaznacza „WYRAŻAM zgodę na dalsze upoważnienie” — jeśli to się zmieni, popraw ręcznie przed podpisem.");
            } else {
                ui::faint(ui, "Do 1000 EUR i 1000 kg upoważnienie celne dla agencji UPS nie jest wymagane (warunek z samej Karty).");
            }
        });
        if let Some((path, name, mode)) = start {
            self.start_doc(&ctx, cx, path, name, mode);
        }
    }

    fn link_section(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let ctx = ui.ctx().clone();
        ui.add_space(8.0);
        ui::divider(ui);
        let (icon, text) = if self.link_open {
            (icons::CARET_DOWN, "Nadałeś paczkę ręcznie w panelu Base Courier? Powiąż ją z tym zamówieniem")
        } else {
            (icons::CARET_RIGHT, "Nadałeś paczkę ręcznie w panelu Base Courier? Powiąż ją z tym zamówieniem")
        };
        if ui::button_ghost(ui, icon, text).clicked() {
            self.link_open = !self.link_open;
        }
        if !self.link_open {
            return;
        }
        ui::muted(
            ui,
            "Podaj „Numer zamówienia” z panelu Base Courier (ten widoczny na górze strony zamówienia, np. 23729913). Potem działają tu: etykieta, śledzenie i automatyczne statusy (bez ponownego nadawania i bez kosztów).",
        );
        ui.horizontal(|ui| {
            edit_hint(ui, &mut self.link_id, 160.0, "np. 23729913");
            self.link_id.retain(|c| c.is_ascii_digit());
            let running = self.link.is_running();
            if gated(ui, !running && self.link_id.len() >= 4, |ui| ui::button(ui, icons::LINK, if running { "Łączę…" } else { "Powiąż zlecenie" })) {
                self.link_msg = None;
                let api = cx.api.clone();
                let path = self.path("/basecourier/link");
                let body = json!({ "basecourierOrderId": self.link_id });
                self.link.start(&ctx, move || api.post::<Value, Value>(&path, &body));
            }
        });
        show_msg(ui, &self.link_msg);
    }

    // --- eksport CSV ---------------------------------------------------------------------------------

    pub(crate) fn csv_section(&mut self, ui: &mut egui::Ui, o: &Order) {
        let ctx = ui.ctx().clone();
        ui::section(ui, "Eksport CSV (kurier)", |_| {}, |ui| {
            ui::faint(ui, "Do ręcznego wgrania przez „Importuj zamówienia z pliku CSV” w panelu kuriera.");
            ui::callout(
                ui,
                Tone::Success,
                "Wszystkie pola (rodzaj przesyłki, opakowanie, sposób nadania/doręczenia, waga, wymiary, dane nadawcy) zweryfikowane z formularzem importu.",
            );
            let country = o.country_code();
            if needs_state_code(&country) {
                let state = self
                    .recv
                    .as_ref()
                    .map(|r| r.state.clone())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| split_city_state(&o.city, &o.country).1);
                let state = if state.is_empty() { "(nie wykryto w adresie — sprawdź kod stanu odbiorcy)".to_string() } else { state };
                ui::callout(
                    ui,
                    Tone::Warning,
                    &format!(
                        "Szablon CSV nie ma kolumny na stan/prowincję — po imporcie wybierz w formularzu Furgonetki pole „Stan/Prowincja”: {state}. Miasto, ulica, numer budynku i mieszkania są rozdzielone automatycznie."
                    ),
                );
            }
            let busy = self.csv.is_running();
            if gated(ui, !busy, |ui| ui::button_primary(ui, icons::FILE_CSV, if busy { "Zapisuję…" } else { "Pobierz CSV" })) {
                let data = csv::build(o, self.recv.as_ref());
                let name = csv::file_name(o);
                self.csv.start(&ctx, move || desktop::save_dialog(&name, "CSV", &["csv"], data.as_bytes()).map_err(err_msg));
            }
        });
    }
}

