//! Użytkownicy — odpowiednik `/admin/users`: lista z wyszukiwaniem po stronie serwera,
//! edycja (imię, e-mail, status subskrypcji), usuwanie, historia zakupów.
//! API: GET /api/admin/users?limit&offset&q, PATCH/DELETE /api/admin/users/{id},
//! GET /api/admin/users/{id}/purchases

use std::time::{Duration, Instant};

use kalkmate_core::egui::{self, RichText, Ui};
use kalkmate_core::egui_extras::Column;
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt, icons, ui, Action, Ctx, Page, Remote, Route, Tone};

use crate::common::{self, load, tokens, Refresh};

const LIMIT: usize = 50;

// --- typy odpowiedzi ---------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Subscription {
    status: String,
    trial_ends_at: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct User {
    id: String,
    email: String,
    name: Option<String>,
    created_at: String,
    subscription: Option<Subscription>,
    licenses_used: i64,
    orders_count: i64,
    token_balance: f64,
    tokens_purchased: f64,
    token_purchase_count: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct UserList {
    users: Vec<User>,
    total: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct PurchaseOrder {
    order_number: String,
    status: String,
    amount: i64,
    currency: String,
    payment_provider: String,
    created_at: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct TokenPurchase {
    provider: String,
    tokens: f64,
    amount: i64,
    currency: String,
    paid_at: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct LicenseUse {
    code: String,
    duration_days: i64,
    used_at: Option<String>,
    description: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Purchases {
    orders: Vec<PurchaseOrder>,
    token_purchases: Vec<TokenPurchase>,
    licenses: Vec<LicenseUse>,
}

struct EditState {
    id: String,
    name: String,
    email: String,
    status: String,
    orig_status: String,
    has_sub: bool,
}

struct PurchasesView {
    id: String,
    email: String,
    data: Remote<Purchases>,
}

// --- strona ----------------------------------------------------------------------------------------------

#[derive(Default)]
pub struct UsersPage {
    list: Remote<UserList>,
    refresh: Refresh,
    offset: usize,
    search: String,
    query: String,
    typed_at: Option<Instant>,
    edit: Option<EditState>,
    save: Action<()>,
    delete: Action<()>,
    confirm: ui::Confirm,
    purchases: Option<PurchasesView>,
}

fn sub_label(status: &str) -> (&str, Tone) {
    match status {
        "active" => ("Aktywna", Tone::Success),
        "trial" => ("Trial", Tone::Info),
        "cancelled" => ("Anulowana", Tone::Warning),
        "expired" => ("Wygasła", Tone::Neutral),
        other => (other, Tone::Neutral),
    }
}

impl Page for UsersPage {
    fn on_enter(&mut self, _route: &Route) {
        self.list.invalidate();
        self.refresh.reset();
    }

    fn ui(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        // Wyszukiwanie z opóźnieniem 300 ms -> zapytanie do serwera
        if let Some(t) = self.typed_at {
            let elapsed = t.elapsed();
            if elapsed >= Duration::from_millis(300) {
                self.typed_at = None;
                let q = self.search.trim().to_string();
                if q != self.query {
                    self.query = q;
                    self.offset = 0;
                    self.list.invalidate();
                }
            } else {
                ui.ctx().request_repaint_after(Duration::from_millis(300) - elapsed);
            }
        }
        if self.refresh.due(ui) {
            self.list.invalidate();
        }
        let mut path = format!("/api/admin/users?limit={LIMIT}&offset={}", self.offset);
        if !self.query.is_empty() {
            path.push_str(&format!("&q={}", enc(&self.query)));
        }
        load(&mut self.list, ui.ctx(), cx.api, &path);

        if let Some(e) = self.list.poll_error() {
            cx.toasts.error(e);
        }
        if let Some(res) = self.save.poll() {
            match res {
                Ok(()) => {
                    cx.toasts.success("Zapisano zmiany");
                    self.edit = None;
                    self.list.invalidate();
                }
                Err(e) => cx.toasts.error(format!("Nie udało się zapisać zmian: {e}")),
            }
        }
        if let Some(res) = self.delete.poll() {
            match res {
                Ok(()) => {
                    cx.toasts.success("Użytkownik usunięty");
                    let last_on_page = self.list.data().is_some_and(|l| l.users.len() == 1);
                    if last_on_page && self.offset > 0 {
                        self.offset = self.offset.saturating_sub(LIMIT);
                    }
                    self.list.invalidate();
                }
                Err(e) => cx.toasts.error(format!("Nie udało się usunąć użytkownika: {e}")),
            }
        }
        if self.confirm.show(ui.ctx()) == Some(true) {
            let api = cx.api.clone();
            let id = self.confirm.tag.clone();
            self.delete.start(ui.ctx(), move || {
                let _: Value = api.delete(&format!("/api/admin/users/{}", enc(&id)))?;
                Ok(())
            });
        }
        self.edit_modal(ui, cx);
        self.purchases_modal(ui, cx);

        let loading = self.list.is_loading();
        let list = self.list.data().cloned();
        let total = list.as_ref().map(|l| l.total).unwrap_or(0);
        let p = pal(ui);
        let mut refresh = false;
        let mut open_edit: Option<EditState> = None;
        let mut open_purchases: Option<(String, String)> = None;
        let mut ask_delete: Option<(String, String)> = None;
        let mut page_delta: i64 = 0;

        ui::page(ui, |ui| {
            ui::page_header(ui, "Użytkownicy", &format!("Zarządzanie kontami użytkowników ({} łącznie)", fmt::int(total)), |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    refresh = true;
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
                if ui::search(ui, &mut self.search, "Szukaj po e-mailu / imieniu…", 280.0) {
                    self.typed_at = Some(Instant::now());
                }
            });

            if let Some(err) = self.list.error().map(str::to_string)
                && list.is_none() && ui::error_retry(ui, &err) {
                    refresh = true;
                }
            let Some(list) = list else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie użytkowników…"));
                }
                return;
            };

            ui::card(ui, |ui| {
                if !self.query.is_empty() {
                    ui::faint(ui, format!("{} {} dla „{}”", fmt::int(total), if total == 1 { "wynik" } else { "wyników" }, self.query));
                }
                if list.users.is_empty() {
                    ui::empty(ui, icons::USERS, "Brak użytkowników", if self.query.is_empty() { "" } else { "Zmień frazę wyszukiwania." });
                    return;
                }
                ui::table(ui, "users_table").id_salt("users_table")
                    .column(Column::remainder().at_least(150.0))
                    .column(Column::remainder().at_least(180.0))
                    .column(Column::exact(100.0))
                    .column(Column::exact(100.0))
                    .column(Column::exact(70.0))
                    .column(Column::exact(90.0))
                    .column(Column::exact(110.0))
                    .column(Column::exact(90.0))
                    .column(Column::exact(120.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Użytkownik"));
                        h.col(|ui| ui::th(ui, "E-mail"));
                        h.col(|ui| ui::th(ui, "Subskrypcja"));
                        h.col(|ui| ui::th(ui, "Dołączył"));
                        h.col(|ui| ui::th(ui, "Licencje"));
                        h.col(|ui| ui::th(ui, "Saldo tokenów"));
                        h.col(|ui| ui::th(ui, "Kupił łącznie"));
                        h.col(|ui| ui::th(ui, "Zamówienia"));
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, list.users.len(), |mut row| {
                            let u = &list.users[row.index()];
                            row.col(|ui| {
                                ui.add(egui::Label::new(RichText::new(u.name.as_deref().filter(|n| !n.is_empty()).unwrap_or("Brak imienia")).color(p.text)).truncate());
                                ui::faint(ui, u.id.chars().take(8).collect::<String>());
                            });
                            row.col(|ui| {
                                ui.add(egui::Label::new(RichText::new(&u.email).color(p.text_muted)).truncate()).on_hover_text(&u.email);
                            });
                            row.col(|ui| match &u.subscription {
                                Some(s) => {
                                    let (t, tone) = sub_label(&s.status);
                                    ui::badge(ui, t, tone);
                                }
                                None => {
                                    ui::badge(ui, "Brak", Tone::Neutral);
                                }
                            });
                            row.col(|ui| {
                                ui.vertical(|ui| {
                                    ui.spacing_mut().item_spacing.y = 0.0;
                                    ui.label(RichText::new(fmt::date(&common::date_value(&u.created_at))).color(p.text_muted));
                                    if let Some(t) = u.subscription.as_ref().and_then(|s| s.trial_ends_at.as_deref()) {
                                        ui::faint(ui, format!("Trial do {}", fmt::date(&common::date_value(t))));
                                    }
                                });
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(u.licenses_used.to_string()).color(if u.licenses_used > 0 { p.accent } else { p.text_faint }));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(tokens(u.token_balance)).color(p.success));
                            });
                            row.col(|ui| {
                                let suffix = if u.token_purchase_count > 0 { format!(" ({}×)", u.token_purchase_count) } else { String::new() };
                                ui.label(theme::mono(format!("{}{suffix}", tokens(u.tokens_purchased))).color(p.text));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(u.orders_count.to_string()).color(if u.orders_count > 0 { p.text } else { p.text_faint }));
                            });
                            row.col(|ui| {
                                if ui::button_ghost(ui, icons::PENCIL_SIMPLE, "").on_hover_text("Edytuj").clicked() {
                                    let status = u.subscription.as_ref().map(|s| s.status.clone()).unwrap_or_default();
                                    open_edit = Some(EditState {
                                        id: u.id.clone(),
                                        name: u.name.clone().unwrap_or_default(),
                                        email: u.email.clone(),
                                        orig_status: status.clone(),
                                        status,
                                        has_sub: u.subscription.is_some(),
                                    });
                                }
                                if ui::button_ghost(ui, icons::RECEIPT, "").on_hover_text("Zakupy").clicked() {
                                    open_purchases = Some((u.id.clone(), u.email.clone()));
                                }
                                if ui::button_ghost(ui, icons::TRASH, "").on_hover_text("Usuń").clicked() {
                                    ask_delete = Some((u.id.clone(), u.email.clone()));
                                }
                            });
                        });
                    });

                ui::divider(ui);
                let from = self.offset + 1;
                let to = (self.offset + LIMIT).min(total as usize);
                ui.horizontal(|ui| {
                    ui::muted(ui, format!("Wyświetlono {}–{} z {}", fmt::int(from as i64), fmt::int(to as i64), fmt::int(total)));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let more = self.offset + LIMIT < total as usize;
                        if ui.add_enabled_ui(more, |ui| ui::button(ui, icons::CARET_RIGHT, "Następna")).inner.clicked() {
                            page_delta = 1;
                        }
                        if ui.add_enabled_ui(self.offset > 0, |ui| ui::button(ui, icons::CARET_LEFT, "Poprzednia")).inner.clicked() {
                            page_delta = -1;
                        }
                    });
                });
            });
        });

        if refresh {
            self.list.invalidate();
            self.refresh.reset();
        }
        if page_delta != 0 {
            self.offset = if page_delta > 0 { self.offset + LIMIT } else { self.offset.saturating_sub(LIMIT) };
            self.list.invalidate();
        }
        if let Some(e) = open_edit {
            self.edit = Some(e);
        }
        if let Some((id, email)) = open_purchases {
            self.purchases = Some(PurchasesView { id, email, data: Remote::default() });
        }
        if let Some((id, email)) = ask_delete {
            self.confirm.open("Usunąć użytkownika?", &format!("Konto {email} zostanie trwale usunięte razem z powiązanymi danymi. Tej operacji nie można cofnąć."), "Usuń", true, id);
        }
    }
}

impl UsersPage {
    fn edit_modal(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        let Some(mut e) = self.edit.take() else { return };
        let busy = self.save.is_running();
        let valid = !e.email.trim().is_empty() && e.email.contains('@');
        let mut close = false;
        let mut submit = false;
        let modal = egui::Modal::new(egui::Id::unique("insights_users_edit")).show(ui.ctx(), |ui| {
            ui.set_width(420.0);
            let p = pal(ui);
            ui.label(theme::h2("Edytuj użytkownika").color(p.text));
            ui.add_space(6.0);
            ui::field(ui, "Imię", |ui| {
                ui.add(egui::TextEdit::singleline(&mut e.name).desired_width(f32::INFINITY));
            });
            ui::field(ui, "E-mail", |ui| {
                ui.add(egui::TextEdit::singleline(&mut e.email).desired_width(f32::INFINITY));
            });
            if !valid {
                ui::faint(ui, "Podaj poprawny adres e-mail.");
            }
            if e.has_sub {
                ui::field(ui, "Status subskrypcji", |ui| {
                    egui::ComboBox::from_id_salt("users_sub_status").selected_text(sub_label(&e.status).0.to_string()).width(200.0).show_ui(ui, |ui| {
                        for s in ["trial", "active", "cancelled", "expired"] {
                            ui.selectable_value(&mut e.status, s.to_string(), sub_label(s).0);
                        }
                    });
                });
            }
            ui.add_space(8.0);
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if ui.add_enabled_ui(valid && !busy, |ui| ui::button_primary(ui, icons::FLOPPY_DISK, if busy { "Zapisuję…" } else { "Zapisz" })).inner.clicked() {
                    submit = true;
                }
                if ui::button(ui, "", "Anuluj").clicked() {
                    close = true;
                }
            });
        });
        if modal.should_close() && !busy {
            close = true;
        }
        if submit {
            let api = cx.api.clone();
            let path = format!("/api/admin/users/{}", enc(&e.id));
            let name = e.name.clone();
            let email = e.email.trim().to_string();
            let status = e.status.clone();
            let sub_changed = e.has_sub && e.status != e.orig_status;
            self.save.start(ui.ctx(), move || {
                let _: Value = api.patch(&path, &json!({ "action": "updateUser", "data": { "name": name, "email": email } }))?;
                if sub_changed {
                    let _: Value = api.patch(&path, &json!({ "action": "updateSubscription", "data": { "status": status } }))?;
                }
                Ok(())
            });
        }
        if !close {
            self.edit = Some(e);
        }
    }

    fn purchases_modal(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        let Some(mut v) = self.purchases.take() else { return };
        if v.data.needs_load() {
            let api = cx.api.clone();
            let path = format!("/api/admin/users/{}/purchases", enc(&v.id));
            v.data.request(ui.ctx(), move || api.get(&path));
        }
        let loading = v.data.is_loading();
        let err = v.data.error().map(str::to_string);
        let data = v.data.data().cloned();
        let mut close = false;
        let mut retry = false;
        let modal = egui::Modal::new(egui::Id::unique("insights_users_purchases")).show(ui.ctx(), |ui| {
            ui.set_width(760.0);
            let p = pal(ui);
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(theme::h2("Historia zakupów").color(p.text));
                    ui::muted(ui, &v.email);
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui::icon_button(ui, icons::X, "Zamknij").clicked() {
                        close = true;
                    }
                });
            });
            ui.add_space(6.0);
            egui::ScrollArea::vertical().max_height(520.0).auto_shrink([false, true]).show(ui, |ui| match (&data, &err) {
                (Some(d), _) => purchases_body(ui, d),
                (None, Some(e)) => {
                    if ui::error_retry(ui, e) {
                        retry = true;
                    }
                }
                (None, None) => {
                    if loading {
                        ui::spinner_row(ui, "Ładowanie historii…");
                    }
                }
            });
        });
        if modal.should_close() {
            close = true;
        }
        if retry {
            v.data.invalidate();
        }
        if !close {
            self.purchases = Some(v);
        }
    }
}

fn order_badge(ui: &mut Ui, status: &str) {
    let (t, tone) = match status {
        "paid" => ("Opłacone", Tone::Success),
        "pending" => ("Oczekuje", Tone::Warning),
        "cancelled" => ("Anulowane", Tone::Danger),
        "refunded" => ("Zwrócone", Tone::Neutral),
        other => (other, Tone::Neutral),
    };
    ui::badge(ui, t, tone);
}

fn purchases_body(ui: &mut Ui, d: &Purchases) {
    let p = pal(ui);
    ui.label(theme::strong(format!("Zamówienia — kalkulator ({})", d.orders.len())).color(p.text));
    if d.orders.is_empty() {
        ui::faint(ui, "Brak zamówień");
    } else {
        ui::table(ui, "purchases_orders").id_salt("purchases_orders")
            .column(Column::exact(120.0))
            .column(Column::exact(100.0))
            .column(Column::remainder().at_least(80.0))
            .column(Column::exact(100.0))
            .column(Column::exact(120.0))
            .header(ui::HEADER_HEIGHT, |mut h| {
                h.col(|ui| ui::th(ui, "Numer"));
                h.col(|ui| ui::th(ui, "Data"));
                h.col(|ui| ui::th(ui, "Płatność przez"));
                h.col(|ui| ui::th(ui, "Status"));
                h.col(|ui| ui::th(ui, "Kwota"));
            })
            .body(|body| {
                body.rows(ui::ROW_HEIGHT, d.orders.len(), |mut row| {
                    let o = &d.orders[row.index()];
                    row.col(|ui| {
                        ui.label(theme::mono(&o.order_number).color(p.text));
                    });
                    row.col(|ui| {
                        ui.label(RichText::new(fmt::date(&common::date_value(&o.created_at))).color(p.text_muted));
                    });
                    row.col(|ui| {
                        ui.label(RichText::new(&o.payment_provider).color(p.text_muted));
                    });
                    row.col(|ui| order_badge(ui, &o.status));
                    row.col(|ui| {
                        ui.label(theme::mono(fmt::money(o.amount, &o.currency)).color(p.text));
                    });
                });
            });
    }

    ui.add_space(8.0);
    ui.label(theme::strong(format!("Doładowania tokenów AI ({})", d.token_purchases.len())).color(p.text));
    if d.token_purchases.is_empty() {
        ui::faint(ui, "Brak doładowań");
    } else {
        ui::table(ui, "purchases_tokens").id_salt("purchases_tokens")
            .column(Column::exact(120.0))
            .column(Column::exact(100.0))
            .column(Column::remainder().at_least(80.0))
            .column(Column::exact(120.0))
            .header(ui::HEADER_HEIGHT, |mut h| {
                h.col(|ui| ui::th(ui, "Tokeny"));
                h.col(|ui| ui::th(ui, "Data"));
                h.col(|ui| ui::th(ui, "Płatność przez"));
                h.col(|ui| ui::th(ui, "Kwota"));
            })
            .body(|body| {
                body.rows(ui::ROW_HEIGHT, d.token_purchases.len(), |mut row| {
                    let t = &d.token_purchases[row.index()];
                    row.col(|ui| {
                        ui.label(theme::mono(tokens(t.tokens)).color(p.success));
                    });
                    row.col(|ui| {
                        let when = t.paid_at.as_deref().map(|s| fmt::date(&common::date_value(s))).unwrap_or_else(|| "—".into());
                        ui.label(RichText::new(when).color(p.text_muted));
                    });
                    row.col(|ui| {
                        ui.label(RichText::new(&t.provider).color(p.text_muted));
                    });
                    row.col(|ui| {
                        ui.label(theme::mono(fmt::money(t.amount, &t.currency)).color(p.text));
                    });
                });
            });
    }

    ui.add_space(8.0);
    ui.label(theme::strong(format!("Licencje AI Chat wykorzystane ({})", d.licenses.len())).color(p.text));
    if d.licenses.is_empty() {
        ui::faint(ui, "Brak");
    } else {
        ui::table(ui, "purchases_licenses").id_salt("purchases_licenses")
            .column(Column::exact(170.0))
            .column(Column::remainder().at_least(100.0))
            .column(Column::exact(80.0))
            .column(Column::exact(100.0))
            .header(ui::HEADER_HEIGHT, |mut h| {
                h.col(|ui| ui::th(ui, "Kod"));
                h.col(|ui| ui::th(ui, "Opis"));
                h.col(|ui| ui::th(ui, "Okres"));
                h.col(|ui| ui::th(ui, "Użyto"));
            })
            .body(|body| {
                body.rows(ui::ROW_HEIGHT, d.licenses.len(), |mut row| {
                    let l = &d.licenses[row.index()];
                    row.col(|ui| {
                        ui.label(theme::mono(&l.code).color(p.text));
                    });
                    row.col(|ui| {
                        ui.add(egui::Label::new(RichText::new(l.description.as_deref().unwrap_or("")).color(p.text_muted)).truncate());
                    });
                    row.col(|ui| {
                        ui.label(RichText::new(format!("{} dni", l.duration_days)).color(p.text_muted));
                    });
                    row.col(|ui| {
                        let when = l.used_at.as_deref().map(|s| fmt::date(&common::date_value(s))).unwrap_or_else(|| "—".into());
                        ui.label(RichText::new(when).color(p.text_muted));
                    });
                });
            });
    }
}
