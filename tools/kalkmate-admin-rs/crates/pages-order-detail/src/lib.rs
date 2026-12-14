//! Strona: OrderDetailPage — szczegóły jednego zamówienia.
//! API: /api/admin/orders/{id} (+ basecourier, tracking-sync, invoice, email-draft,
//! send-email, customs-*). Fiskalizacja celowo pominięta.

mod addr;
mod bc;
mod csv;
mod details;
mod fulfil;
mod labels;
mod mail;
mod model;
mod ux;

use std::path::PathBuf;

use kalkmate_core::egui::{self, FontFamily};
use kalkmate_core::serde_json::Value;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, icons, ui, Action, Ctx, Page, Remote, Route};

use model::{fulfillment_label, fulfillment_tone, payment_label, payment_tone, vb, vs, BcPreview, Order, RecvEdit, TrackingInfo};
use ux::{err_msg, Msg};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub(crate) enum PickupMode {
    #[default]
    SelfSend,
    Courier,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum DocMode {
    Open,
    Save,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum LabelMode {
    Print,
    Open,
    Save,
}

#[derive(Default)]
pub struct OrderDetailPage {
    pub(crate) id: String,
    pub(crate) order: Remote<Order>,

    // realizacja
    pub(crate) fulfillment: String,
    pub(crate) tracking: String,
    pub(crate) notes: String,
    base_fulfillment: String,
    base_tracking: String,
    base_notes: String,
    pub(crate) save: Action<Value>,
    pub(crate) track_sync: Action<Value>,
    pub(crate) track_msg: Option<Msg>,
    pub(crate) track_info: Option<TrackingInfo>,

    // Base Courier
    pub(crate) bc_preview: Option<BcPreview>,
    pub(crate) bc_quote: Action<Value>,
    pub(crate) bc_create: Action<Value>,
    pub(crate) bc_msg: Option<Msg>,
    pub(crate) bc_done: bool,
    pub(crate) recv: Option<RecvEdit>,
    pub(crate) skip_save_to_order: bool,
    pub(crate) pickup_mode: PickupMode,
    pub(crate) pickup_addr: String,
    pub(crate) pickup_date: String,
    pub(crate) pickup_from: String,
    pub(crate) pickup_to: String,
    pub(crate) customs_value: String,
    pub(crate) customs_hs: String,
    pub(crate) customs_origin: String,
    pub(crate) selected_courier: String,
    pub(crate) link_open: bool,
    pub(crate) link_id: String,
    pub(crate) link: Action<Value>,
    pub(crate) link_msg: Option<Msg>,
    pub(crate) label: Action<String>,
    pub(crate) label_mode: Option<LabelMode>,
    pub(crate) label_msg: Option<Msg>,
    pub(crate) doc: Action<String>,
    pub(crate) csv: Action<Option<PathBuf>>,

    // faktura
    pub(crate) invoice_pick: Action<Option<(String, Vec<u8>)>>,
    pub(crate) invoice_file: Option<(String, Vec<u8>)>,
    pub(crate) invoice_send: Action<Value>,
    pub(crate) invoice_msg: Option<Msg>,

    // mail
    pub(crate) email_subject: String,
    pub(crate) email_instruction: String,
    pub(crate) email_body: String,
    pub(crate) email_gen: Action<Value>,
    pub(crate) email_gen_err: Option<String>,
    pub(crate) email_send: Action<Value>,
    pub(crate) email_msg: Option<Msg>,

    // etykiety (produktowa 100×150 + tył SN Niimbot)
    pub(crate) plabel: labels::LabelState,

    pub(crate) confirm: ui::Confirm,
}

impl OrderDetailPage {
    fn reset(&mut self, id: &str) {
        *self = Self::default();
        self.id = id.to_string();
        self.customs_hs = "8470.10".into();
        self.customs_origin = "PL".into();
        self.pickup_from = "10:00".into();
        self.pickup_to = "16:00".into();
    }

    pub(crate) fn path(&self, suffix: &str) -> String {
        format!("/api/admin/orders/{}{}", enc(&self.id), suffix)
    }

    /// Przesyłka nadana przez Base Courier (kolumny furgonetka* są współdzielone).
    pub(crate) fn is_bc(&self, o: &Order) -> bool {
        self.bc_done || o.furgonetka_status == "basecourier"
    }

    /// Pola formularza przejmują nowe wartości z serwera tylko, gdy nie były edytowane.
    fn sync_form(&mut self, o: &Order) {
        fn upd(form: &mut String, base: &mut String, new: &str) {
            if form == base {
                *form = new.to_string();
            }
            *base = new.to_string();
        }
        upd(&mut self.fulfillment, &mut self.base_fulfillment, &o.fulfillment_status);
        upd(&mut self.tracking, &mut self.base_tracking, &o.tracking_number);
        upd(&mut self.notes, &mut self.base_notes, &o.admin_notes);
        if self.email_subject.is_empty() {
            self.email_subject = format!("Zamówienie #{} - KalkMate", o.order_number);
        }
    }

    pub(crate) fn apply_tracking_sync(&mut self, sync: &Value) {
        if !sync.is_object() {
            return;
        }
        let new_status = vs(sync, "newStatus");
        let note = vs(sync, "note");
        self.track_msg = if vb(sync, "changed") && !new_status.is_empty() {
            self.fulfillment = new_status.clone();
            self.order.invalidate();
            Msg::ok(format!(
                "Status zamówienia zmieniony na „{}”{}",
                fulfillment_label(&new_status),
                if vb(sync, "emailSent") { " — mail do klienta wysłany" } else { "" }
            ))
        } else {
            match note.as_str() {
                "inpost_unavailable" => Msg::warn("InPost nie odpowiada / numer nieznany"),
                "basecourier_unavailable" => Msg::warn("Base Courier nie odpowiada"),
                "return_flagged" => Msg::warn("Zwrot/awizo — zobacz notatki, wymaga ręcznej decyzji"),
                _ => Msg::info("Bez zmian statusu"),
            }
        };
    }

    /// Odbiera wyniki wszystkich akcji w tle (każdy dokładnie raz).
    fn poll(&mut self, cx: &mut Ctx) {
        self.label_poll(cx);
        if self.order.just_loaded()
            && let Some(o) = self.order.data().cloned() {
                self.sync_form(&o);
            }

        if let Some(res) = self.save.poll() {
            match res {
                Ok(v) => {
                    cx.toasts.success("Zapisano");
                    if let Some(s) = v.get("trackingSync") {
                        self.apply_tracking_sync(s);
                    }
                    self.order.invalidate();
                }
                Err(e) => cx.toasts.error(format!("Błąd zapisu: {e}")),
            }
        }

        if let Some(res) = self.track_sync.poll() {
            match res {
                Ok(v) => {
                    let courier = vs(&v, "courier");
                    self.track_info = v.get("tracking").and_then(|t| TrackingInfo::from_value(&courier, t));
                    if let Some(s) = v.get("sync") {
                        self.apply_tracking_sync(s);
                    }
                }
                Err(e) => {
                    self.track_msg = Msg::err(e.to_string());
                }
            }
        }

        if let Some(res) = self.bc_quote.poll() {
            match res {
                Ok(v) => self.apply_preview(BcPreview::from_value(&v)),
                Err(e) => self.bc_msg = Msg::err(e.to_string()),
            }
        }

        if let Some(res) = self.bc_create.poll() {
            match res {
                Ok(v) => {
                    self.bc_done = true;
                    let tn = vs(&v, "trackingNumber");
                    if !tn.is_empty() {
                        self.tracking = tn.clone();
                    }
                    if let Some(s) = v.get("trackingSync") {
                        self.apply_tracking_sync(s);
                    }
                    self.bc_msg = if tn.is_empty() {
                        Msg::ok("Nadano — numer przesyłki nie wrócił w odpowiedzi, sprawdź w panelu Base Courier")
                    } else {
                        Msg::ok(format!("Nadano. Numer przesyłki: {tn}"))
                    };
                    self.order.invalidate();
                }
                Err(e) => self.bc_msg = Msg::err(e.to_string()),
            }
        }

        if let Some(res) = self.link.poll() {
            match res {
                Ok(v) => {
                    self.bc_done = true;
                    let tn = vs(&v, "trackingNumber");
                    if !tn.is_empty() {
                        self.tracking = tn.clone();
                    }
                    let courier = vs(&v, "courierName");
                    let warning = vs(&v, "warning");
                    let mut text = format!(
                        "Nadano — powiązano zlecenie {}{}",
                        vs(&v, "basecourierOrderId"),
                        if courier.is_empty() { String::new() } else { format!(" ({courier})") }
                    );
                    if tn.is_empty() {
                        text.push_str(". API nie podaje numeru przesyłki — wpisz go ręcznie w polu „Numer przesyłki” (np. 1Z…) i zapisz.");
                    } else {
                        text.push_str(&format!(", numer przesyłki: {tn}."));
                    }
                    self.bc_msg = if warning.is_empty() { Msg::ok(text) } else { Msg::warn(format!("{text} {warning}")) };
                    self.link_msg = None;
                    self.order.invalidate();
                }
                Err(e) => self.link_msg = Msg::err(e.to_string()),
            }
        }

        if let Some(res) = self.label.poll() {
            match res {
                Ok(text) if text.is_empty() => {}
                Ok(text) => {
                    cx.toasts.success(text.clone());
                    self.label_msg = Msg::ok(text);
                }
                Err(e) => {
                    self.label_msg = Msg::err(e.to_string());
                    cx.toasts.error(e.to_string());
                }
            }
            self.label_mode = None;
        }

        if let Some(res) = self.doc.poll() {
            match res {
                Ok(text) if text.is_empty() => {}
                Ok(text) => cx.toasts.success(text),
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }

        if let Some(res) = self.csv.poll() {
            match res {
                Ok(Some(path)) => cx.toasts.success(format!("Zapisano {}", path.display())),
                Ok(None) => {}
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }

        if let Some(res) = self.invoice_pick.poll()
            && let Ok(Some(file)) = res {
                self.invoice_file = Some(file);
                self.invoice_msg = None;
            }

        if let Some(res) = self.invoice_send.poll() {
            match res {
                Ok(v) => {
                    self.invoice_msg = Msg::ok(format!("Wysłano na {}", vs(&v, "sentTo")));
                    self.invoice_file = None;
                    self.order.invalidate();
                }
                Err(e) => self.invoice_msg = Msg::err(format!("Błąd: {e}")),
            }
        }

        if let Some(res) = self.email_gen.poll() {
            match res {
                Ok(v) => {
                    self.email_body = vs(&v, "draft");
                    self.email_gen_err = None;
                }
                Err(e) => self.email_gen_err = Some(e.to_string()),
            }
        }

        if let Some(res) = self.email_send.poll() {
            match res {
                Ok(_) => {
                    self.email_msg = Msg::ok("Wysłano.");
                    self.email_body.clear();
                }
                Err(e) => self.email_msg = Msg::err(e.to_string()),
            }
        }
    }

    pub(crate) fn start_save(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        let api = cx.api.clone();
        let path = self.path("");
        let body = kalkmate_core::serde_json::json!({
            "fulfillment_status": self.fulfillment,
            "tracking_number": self.tracking,
            "notes": self.notes,
        });
        self.save.start(ctx, move || api.patch(&path, &body));
    }

    fn handle_confirm(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        if self.confirm.show(ctx) == Some(true) {
            match self.confirm.tag.clone().as_str() {
                "save_cancel" => self.start_save(ctx, cx),
                "bc_domestic" => self.start_bc_create(ctx, cx, false),
                "bc_intl" => self.start_bc_create(ctx, cx, true),
                other => {
                    if let Some(mode) = labels::PrintMode::from_tag(other) {
                        self.start_label_print(ctx, cx, mode, true);
                    }
                }
            }
        }
    }

    fn header(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order, loading: bool) {
        let p = pal(ui);
        ui.horizontal_wrapped(|ui| {
            ui.label(theme::h1(&o.order_number).family(FontFamily::Monospace).color(p.text));
            if ui::icon_button(ui, icons::COPY, "Kopiuj numer zamówienia").clicked() {
                ui.ctx().copy_text(o.order_number.clone());
                cx.toasts.success("Skopiowano numer zamówienia");
            }
            ui::badge(ui, &payment_label(&o.status), payment_tone(&o.status));
            ui::badge(ui, &fulfillment_label(&o.fulfillment_status), fulfillment_tone(&o.fulfillment_status));
            if loading {
                ui.add(egui::Spinner::new().size(14.0));
            }
        });
    }

    fn left_col(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        details::details_section(ui, cx, o);
        details::customer_section(ui, cx, o);
        details::attribution_section(ui, o);
        self.invoice_section(ui, cx, o);
        self.mail_section(ui, cx, o);
    }

    fn right_col(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, o: &Order) {
        self.fulfil_section(ui, cx, o);
        self.bc_section(ui, cx, o);
        self.labels_section(ui, cx, o);
        self.csv_section(ui, o);
    }
}

impl Page for OrderDetailPage {
    fn on_enter(&mut self, route: &Route) {
        if let Route::OrderDetail(id) = route {
            if *id != self.id {
                self.reset(id);
            }
            self.order.invalidate();
        }
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.id.is_empty() {
            ui::page(ui, |ui| {
                if ui::button(ui, icons::ARROW_LEFT, "Zamówienia").clicked() {
                    cx.navigate(Route::Orders);
                }
                ui::empty(ui, icons::RECEIPT, "Nie wybrano zamówienia", "Wybierz zamówienie z listy.");
            });
            return;
        }

        if self.order.needs_load() {
            let api = cx.api.clone();
            let path = self.path("");
            self.order.request(ui.ctx(), move || {
                let v: Value = api.get(&path)?;
                match v.get("order") {
                    Some(o) if o.is_object() => Ok(Order::from_value(o)),
                    _ => Err(err_msg("Nie znaleziono zamówienia.")),
                }
            });
        }
        self.poll(cx);
        let ctx = ui.ctx().clone();
        self.handle_confirm(&ctx, cx);

        let loading = self.order.is_loading();
        let order = self.order.data().cloned();
        let error = self.order.error().map(str::to_string);

        ui::page(ui, |ui| {
            ui.horizontal(|ui| {
                if ui::button_ghost(ui, icons::ARROW_LEFT, "Zamówienia").clicked() {
                    cx.navigate(Route::Orders);
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież zamówienie").clicked() {
                        self.order.invalidate();
                    }
                });
            });

            if let Some(err) = error
                && ui::error_retry(ui, &err) {
                    self.order.invalidate();
                }

            let Some(o) = order else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie zamówienia…"));
                }
                return;
            };

            self.header(ui, cx, &o, loading);

            if ui.available_width() >= 980.0 {
                ui.columns(2, |c| {
                    self.left_col(&mut c[0], cx, &o);
                    self.right_col(&mut c[1], cx, &o);
                });
            } else {
                self.left_col(ui, cx, &o);
                self.right_col(ui, cx, &o);
            }
        });
    }
}
