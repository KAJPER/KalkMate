//! Kupony rabatowe: tworzenie, włącz/wyłącz, usuwanie, statystyki per kupon.
//! API: GET/POST/PATCH/DELETE /api/admin/coupons

use chrono::{Local, NaiveDate, TimeZone};
use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{Value, json};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{Action, Ctx, Page, Remote, Route, Tone, enc, fmt, icons, ui};

use crate::common::{bool_of, i64_of, opt_str, str_of};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Percent,
    Fixed,
}

#[derive(Clone)]
struct Currency {
    code: String,
    revenue: i64,
    discount: i64,
}

#[derive(Clone, Default)]
struct Stats {
    paid: i64,
    unpaid: i64,
    last_used: Value,
    currencies: Vec<Currency>,
}

#[derive(Clone)]
struct Coupon {
    id: String,
    code: String,
    percent: bool,
    value: i64,
    active: bool,
    max_uses: Option<i64>,
    used: i64,
    expires: Option<String>,
    created: Value,
    stats: Option<Stats>,
}

impl Coupon {
    fn describe(&self) -> String {
        if self.percent {
            format!("-{}%", self.value)
        } else {
            let zl = self.value as f64 / 100.0;
            let s = format!("{zl:.2}");
            format!(
                "-{} zł",
                s.strip_suffix(".00").unwrap_or(&s).replace('.', ",")
            )
        }
    }

    fn expired(&self) -> bool {
        let Some(d) = self
            .expires
            .as_deref()
            .and_then(|s| NaiveDate::parse_from_str(&s[..s.len().min(10)], "%Y-%m-%d").ok())
        else {
            return false;
        };
        let Some(end) = d
            .and_hms_opt(23, 59, 59)
            .and_then(|n| Local.from_local_datetime(&n).single())
        else {
            return false;
        };
        Local::now() > end
    }

    fn used_up(&self) -> bool {
        self.max_uses.is_some_and(|m| self.used >= m)
    }
}

fn parse(v: Value) -> Vec<Coupon> {
    let stats = v.get("stats").cloned().unwrap_or(Value::Null);
    v.get("coupons")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|c| {
                    let code = str_of(c, "code");
                    let st = stats.get(&code).map(|s| Stats {
                        paid: i64_of(s, "paidOrders"),
                        unpaid: i64_of(s, "unpaidOrders"),
                        last_used: s.get("lastUsedAt").cloned().unwrap_or(Value::Null),
                        currencies: s
                            .get("byCurrency")
                            .and_then(Value::as_object)
                            .map(|m| {
                                m.iter()
                                    .map(|(k, x)| Currency {
                                        code: k.clone(),
                                        revenue: i64_of(x, "revenueCents"),
                                        discount: i64_of(x, "discountCents"),
                                    })
                                    .collect()
                            })
                            .unwrap_or_default(),
                    });
                    Coupon {
                        id: str_of(c, "id"),
                        percent: str_of(c, "type") != "fixed",
                        value: i64_of(c, "value"),
                        active: bool_of(c, "active"),
                        max_uses: c
                            .get("maxUses")
                            .filter(|x| !x.is_null())
                            .map(|_| i64_of(c, "maxUses")),
                        used: i64_of(c, "usedCount"),
                        expires: opt_str(c, "expiresAt"),
                        created: c.get("createdAt").cloned().unwrap_or(Value::Null),
                        stats: st,
                        code,
                    }
                })
                .collect()
        })
        .unwrap_or_default()
}

enum Pending {
    Toggle(String, bool),
    Delete(String, String),
}

pub struct CouponsPage {
    list: Remote<Vec<Coupon>>,
    create: Action<Value>,
    act: Action<Value>,
    act_msg: String,
    confirm: ui::Confirm,
    // formularz
    code: String,
    kind: Kind,
    value: String,
    max_uses: String,
    expires: String,
    err: String,
}

impl Default for CouponsPage {
    fn default() -> Self {
        Self {
            list: Remote::default(),
            create: Action::default(),
            act: Action::default(),
            act_msg: String::new(),
            confirm: ui::Confirm::default(),
            code: String::new(),
            kind: Kind::Percent,
            value: String::new(),
            max_uses: String::new(),
            expires: String::new(),
            err: String::new(),
        }
    }
}

impl CouponsPage {
    /// Walidacja formularza (te same reguły co serwer) i zbudowanie ciała żądania.
    fn validate(&self) -> Result<Value, String> {
        let code = self.code.trim().to_uppercase();
        if code.chars().count() < 3 {
            return Err("Kod musi mieć min. 3 znaki.".into());
        }
        if !code
            .chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '-' || c == '_')
        {
            return Err("Kod: tylko A-Z, 0-9, - i _.".into());
        }
        let value: f64 = self
            .value
            .trim()
            .replace(',', ".")
            .parse()
            .map_err(|_| "Podaj wartość rabatu jako liczbę.".to_string())?;
        if !value.is_finite() || value <= 0.0 {
            return Err("Wartość musi być większa od 0.".into());
        }
        match self.kind {
            Kind::Percent if !(1.0..=100.0).contains(&value.round()) => {
                return Err("Procent musi być w zakresie 1–100.".into());
            }
            Kind::Fixed if (value * 100.0).round() < 1.0 => {
                return Err("Kwota musi być większa od 0.".into());
            }
            _ => {}
        }
        let max_uses = match self.max_uses.trim() {
            "" => Value::Null,
            s => match s.parse::<i64>() {
                Ok(n) if n > 0 => json!(n),
                _ => return Err("Limit użyć musi być liczbą całkowitą od 1.".into()),
            },
        };
        let expires = match self.expires.trim() {
            "" => Value::Null,
            s => {
                NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| {
                    "Data wygaśnięcia: format RRRR-MM-DD (np. 2027-05-15).".to_string()
                })?;
                json!(s)
            }
        };
        Ok(json!({
            "code": code,
            "type": if self.kind == Kind::Percent { "percent" } else { "fixed" },
            "value": value,
            "maxUses": max_uses,
            "expiresAt": expires,
        }))
    }
}

impl Page for CouponsPage {
    fn on_enter(&mut self, _route: &Route) {
        self.list.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.list.needs_load() {
            let api = cx.api.clone();
            self.list.request(ui.ctx(), move || {
                api.get::<Value>("/api/admin/coupons").map(parse)
            });
        }
        if let Some(e) = self.list.poll_error() {
            cx.toasts
                .error(format!("Nie udało się pobrać kuponów: {e}"));
        }
        if let Some(res) = self.create.poll() {
            match res {
                Ok(v) => {
                    cx.toasts
                        .success(format!("Utworzono kupon {}", str_of(&v, "code")));
                    self.code.clear();
                    self.value.clear();
                    self.max_uses.clear();
                    self.expires.clear();
                    self.err.clear();
                    self.list.invalidate();
                }
                Err(e) => self.err = e.to_string(),
            }
        }
        if let Some(res) = self.act.poll() {
            match res {
                Ok(_) => {
                    cx.toasts.success(std::mem::take(&mut self.act_msg));
                    self.list.invalidate();
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if self.confirm.show(ui.ctx()) == Some(true) {
            let api = cx.api.clone();
            let id = self.confirm.tag.clone();
            self.act_msg = "Kupon usunięty".into();
            self.act.start(ui.ctx(), move || {
                api.delete::<Value>(&format!("/api/admin/coupons?id={}", enc(&id)))
            });
        }

        let loading = self.list.is_loading();
        let saving = self.create.is_running();
        let busy = self.act.is_running();
        let p = pal(ui);
        let coupons = self.list.data().cloned();
        let mut pending: Option<Pending> = None;

        ui::page(ui, |ui| {
            ui::page_header(
                ui,
                "Kupony rabatowe",
                "Rabaty do zakupu kalkulatora (procent lub kwota zł)",
                |ui| {
                    if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                        self.list.invalidate();
                    }
                },
            );

            ui::section(
                ui,
                "Nowy kupon",
                |ui| {
                    ui::icon_button(
                        ui,
                        icons::INFO,
                        "Kod: A-Z, 0-9, - i _ (min. 3 znaki). Kupon kwotowy działa tylko dla zamówień w PLN (kalkulator 699 zł). Limit i data wygaśnięcia są opcjonalne.",
                    );
                },
                |ui| {
                    ui.horizontal_wrapped(|ui| {
                        ui.spacing_mut().item_spacing.x = 16.0;
                        ui::field(ui, "Kod kuponu", |ui| {
                            let r = ui.add(
                                egui::TextEdit::singleline(&mut self.code)
                                    .hint_text("MATURA2026")
                                    .desired_width(180.0)
                                    .font(egui::TextStyle::Monospace),
                            );
                            if r.changed() {
                                self.code = self.code.to_uppercase();
                            }
                        });
                        ui::field(ui, "Typ rabatu", |ui| {
                            ui::tabs(
                                ui,
                                &mut self.kind,
                                &[(Kind::Percent, "Procent %"), (Kind::Fixed, "Kwota zł")],
                            );
                        });
                        let value_label = if self.kind == Kind::Percent {
                            "Wartość (%)"
                        } else {
                            "Wartość (zł)"
                        };
                        let hint = if self.kind == Kind::Percent {
                            "10"
                        } else {
                            "50"
                        };
                        ui::field(ui, value_label, |ui| {
                            ui.add(
                                egui::TextEdit::singleline(&mut self.value)
                                    .hint_text(hint)
                                    .desired_width(110.0),
                            );
                        });
                        ui::field(ui, "Limit użyć (opcj.)", |ui| {
                            ui.add(
                                egui::TextEdit::singleline(&mut self.max_uses)
                                    .hint_text("bez limitu")
                                    .desired_width(110.0),
                            );
                        });
                        ui::field(ui, "Wygasa (opcj., RRRR-MM-DD)", |ui| {
                            ui.add(
                                egui::TextEdit::singleline(&mut self.expires)
                                    .hint_text("2027-05-15")
                                    .desired_width(150.0),
                            );
                        });
                        ui::field(ui, " ", |ui| {
                            if ui
                                .add_enabled_ui(!saving, |ui| {
                                    ui::button_primary(
                                        ui,
                                        icons::PLUS,
                                        if saving {
                                            "Tworzenie…"
                                        } else {
                                            "Utwórz kupon"
                                        },
                                    )
                                })
                                .inner
                                .clicked()
                            {
                                match self.validate() {
                                    Ok(body) => {
                                        self.err.clear();
                                        let api = cx.api.clone();
                                        self.create.start(ui.ctx(), move || {
                                            api.post::<Value, _>("/api/admin/coupons", &body)
                                        });
                                    }
                                    Err(e) => self.err = e,
                                }
                            }
                        });
                    });
                    if !self.err.is_empty() {
                        ui::callout(ui, Tone::Danger, &self.err);
                    }
                },
            );

            if let Some(err) = self.list.error().map(str::to_string)
                && ui::error_retry(ui, &err)
            {
                self.list.invalidate();
            }

            let title = format!("Lista kuponów ({})", coupons.as_ref().map_or(0, Vec::len));
            ui::section(
                ui,
                &title,
                |ui| {
                    if loading {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                },
                |ui| {
                    let Some(list) = &coupons else {
                        if loading {
                            ui::spinner_row(ui, "Ładowanie kuponów…");
                        }
                        return;
                    };
                    if list.is_empty() {
                        ui::empty(
                            ui,
                            icons::TICKET,
                            "Brak kuponów",
                            "Utwórz pierwszy kupon w formularzu powyżej.",
                        );
                        return;
                    }
                    ui::table(ui, "coupons")
                        .column(egui_extras::Column::exact(150.0))
                        .column(egui_extras::Column::exact(80.0))
                        .column(egui_extras::Column::exact(100.0))
                        .column(egui_extras::Column::exact(120.0))
                        .column(egui_extras::Column::exact(110.0))
                        .column(egui_extras::Column::remainder().at_least(280.0).clip(true))
                        .column(egui_extras::Column::exact(70.0))
                        .header(ui::HEADER_HEIGHT, |mut h| {
                            h.col(|ui| ui::th(ui, "Kod"));
                            h.col(|ui| ui::th(ui, "Rabat"));
                            h.col(|ui| ui::th(ui, "Status"));
                            h.col(|ui| ui::th(ui, "Użycia"));
                            h.col(|ui| ui::th(ui, "Wygasa"));
                            h.col(|ui| ui::th(ui, "Statystyki"));
                            h.col(|_| {});
                        })
                        .body(|body| {
                            body.rows(ui::ROW_HEIGHT + 12.0, list.len(), |mut row| {
                                let c = &list[row.index()];
                                let expired = c.expired();
                                let live = c.active && !expired && !c.used_up();
                                row.col(|ui| {
                                    ui.label(theme::mono(&c.code).color(p.text));
                                    ui::faint(ui, format!("od {}", fmt::date(&c.created)));
                                });
                                row.col(|ui| {
                                    ui::badge(ui, &c.describe(), Tone::Accent);
                                });
                                row.col(|ui| {
                                    if live {
                                        ui::badge(ui, "Aktywny", Tone::Success);
                                    } else if !c.active {
                                        ui::badge(ui, "Wyłączony", Tone::Neutral);
                                    } else if expired {
                                        ui::badge(ui, "Wygasł", Tone::Danger);
                                    } else {
                                        ui::badge(ui, "Limit", Tone::Danger);
                                    }
                                });
                                row.col(|ui| {
                                    let t = match c.max_uses {
                                        Some(m) => format!("{} / {m}", c.used),
                                        None => format!("{} (bez limitu)", c.used),
                                    };
                                    ui.label(theme::mono(t).color(p.text_muted));
                                });
                                row.col(|ui| {
                                    ui.label(
                                        RichText::new(
                                            c.expires.clone().unwrap_or_else(|| "—".into()),
                                        )
                                        .color(p.text_muted),
                                    );
                                });
                                row.col(|ui| match &c.stats {
                                    Some(st) if st.paid > 0 || st.unpaid > 0 => {
                                        ui.vertical(|ui| {
                                            ui.spacing_mut().item_spacing.y = 2.0;
                                            let mut head =
                                                format!("Opłacone zamówienia: {}", st.paid);
                                            if st.unpaid > 0 {
                                                head.push_str(&format!(
                                                    " (+{} nieopłac.)",
                                                    st.unpaid
                                                ));
                                            }
                                            if !st.last_used.is_null() {
                                                head.push_str(&format!(
                                                    "  ·  ostatnio {}",
                                                    fmt::date(&st.last_used)
                                                ));
                                            }
                                            ui.label(RichText::new(head).color(p.text));
                                            for cur in &st.currencies {
                                                ui.horizontal(|ui| {
                                                    ui::faint(ui, "Przychód");
                                                    ui.label(
                                                        theme::mono(fmt::money(
                                                            cur.revenue,
                                                            &cur.code,
                                                        ))
                                                        .color(p.success),
                                                    );
                                                    ui::faint(ui, "Rabaty");
                                                    ui.label(
                                                        theme::mono(fmt::money(
                                                            cur.discount,
                                                            &cur.code,
                                                        ))
                                                        .color(p.warning),
                                                    );
                                                });
                                            }
                                        });
                                    }
                                    _ => {
                                        ui::faint(ui, "brak zamówień");
                                    }
                                });
                                row.col(|ui| {
                                    ui.add_enabled_ui(!busy, |ui| {
                                        if ui::icon_button(ui, icons::TRASH, "Usuń kupon").clicked() {
                                            pending =
                                                Some(Pending::Delete(c.id.clone(), c.code.clone()));
                                        }
                                        let (icon, tip) = if c.active {
                                            (icons::PAUSE, "Wyłącz kupon")
                                        } else {
                                            (icons::PLAY, "Włącz kupon")
                                        };
                                        if ui::icon_button(ui, icon, tip).clicked() {
                                            pending =
                                                Some(Pending::Toggle(c.id.clone(), !c.active));
                                        }
                                    });
                                });
                            });
                        });
                },
            );
        });

        match pending {
            Some(Pending::Toggle(id, active)) => {
                let api = cx.api.clone();
                self.act_msg = if active {
                    "Kupon włączony".into()
                } else {
                    "Kupon wyłączony".into()
                };
                self.act.start(ui.ctx(), move || {
                    api.patch::<Value, _>(
                        &format!("/api/admin/coupons?id={}", enc(&id)),
                        &json!({ "active": active }),
                    )
                });
            }
            Some(Pending::Delete(id, code)) => {
                self.confirm.open(
                    "Usunąć kupon?",
                    &format!("Kupon {code} zostanie usunięty bezpowrotnie."),
                    "Usuń kupon",
                    true,
                    id,
                );
            }
            None => {}
        }
    }
}
