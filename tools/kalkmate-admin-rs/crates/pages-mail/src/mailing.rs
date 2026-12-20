//! Mailing: automatyczne maile (flow) — włącz/wyłącz, statystyki, przychód, podgląd
//! i test; szkice newslettera z MCP do zatwierdzenia; połączenia MCP i dziennik.
//! API: GET/POST /api/admin/mailing, /api/admin/mcp/* (tylko właściciel).

use std::collections::BTreeMap;

use egui_extras::Column;
use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Action, Ctx, Page, Remote, Route, Tone};
use serde::Deserialize;

use crate::mailing_drafts::DraftsTab;
use crate::mailing_mcp::McpTab;
use crate::util::{check_ok, html_to_text, open_html};

/// Języki maili (EmailLocale na serwerze).
pub const LOCALES: &[(&str, &str)] = &[
    ("pl", "Polski"),
    ("en", "English"),
    ("de", "Deutsch"),
    ("cs", "Čeština"),
    ("sk", "Slovenčina"),
    ("lt", "Lietuvių"),
    ("be", "Беларуская"),
    ("es", "Español"),
    ("pt", "Português"),
    ("fr", "Français"),
    ("it", "Italiano"),
];

pub fn locale_name(code: &str) -> &str {
    LOCALES.iter().find(|(c, _)| *c == code).map_or(code, |(_, n)| n)
}

/// Kwoty per waluta (grosze/centy) -> „199,00 zł + 50,00 €”.
pub fn money_map(m: &BTreeMap<String, f64>) -> String {
    let parts: Vec<String> = m.iter().filter(|(_, v)| **v != 0.0).map(|(cur, cents)| fmt::money(cents.round() as i64, cur)).collect();
    if parts.is_empty() { "—".into() } else { parts.join(" + ") }
}

// --- model -------------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Stats {
    sent7d: i64,
    sent30d: i64,
    sent_total: i64,
    failed30d: i64,
    last_sent_at: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct Coupons {
    issued: i64,
    used: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct Window {
    orders: i64,
    amount: BTreeMap<String, f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct Revenue {
    d30: Window,
    d90: Window,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct Flow {
    id: String,
    name: String,
    description: String,
    category: String,
    automatic: bool,
    enabled: bool,
    stats: Stats,
    coupons: Option<Coupons>,
    revenue: Option<Revenue>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct FlowsResp {
    flows: Vec<Flow>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct Preview {
    subject: String,
    html: String,
    /// Tekst wyciągnięty z HTML (liczony raz w wątku tła).
    #[serde(skip)]
    text: String,
    #[serde(skip)]
    key: (String, String),
}

// --- strona ------------------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum Tab {
    #[default]
    Flows,
    Drafts,
    Mcp,
}

#[derive(Default)]
pub struct MailingPage {
    tab: Tab,
    flows: FlowsTab,
    drafts: DraftsTab,
    mcp: McpTab,
}

impl Page for MailingPage {
    fn on_enter(&mut self, _route: &Route) {
        self.flows.flows.invalidate();
        self.drafts.invalidate();
        self.mcp.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        ui::page(ui, |ui| {
            let subtitle = match self.tab {
                Tab::Flows => "Automatyczne maile: włączanie, statystyki wysyłek, przychód, podgląd i test",
                Tab::Drafts => "Szkice newslettera przygotowane przez konektor MCP (Claude) — wysyłka tylko po Twojej akceptacji",
                Tab::Mcp => "Aplikacje połączone z konektorem MCP, zgody (tokeny) i dziennik wywołań",
            };
            ui::page_header(ui, "Mailing", subtitle, |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    match self.tab {
                        Tab::Flows => self.flows.flows.invalidate(),
                        Tab::Drafts => self.drafts.invalidate(),
                        Tab::Mcp => self.mcp.invalidate(),
                    }
                }
            });
            ui::tabs(ui, &mut self.tab, &[(Tab::Flows, "Automatyczne maile"), (Tab::Drafts, "Szkice z MCP"), (Tab::Mcp, "Połączenia MCP")]);
            match self.tab {
                Tab::Flows => self.flows.ui(ui, cx),
                Tab::Drafts => self.drafts.ui(ui, cx),
                Tab::Mcp => self.mcp.ui(ui, cx),
            }
        });
    }
}

// --- zakładka: flow ----------------------------------------------------------------------------

struct FlowsTab {
    flows: Remote<FlowsResp>,
    toggle: Action<(String, bool)>,
    selected: Option<String>,
    locale: String,
    preview: Remote<Preview>,
    test_to: String,
    test: Action<Value>,
    browser: Action<()>,
    confirm: ui::Confirm,
}

impl Default for FlowsTab {
    fn default() -> Self {
        Self {
            flows: Remote::default(),
            toggle: Action::default(),
            selected: None,
            locale: "pl".into(),
            preview: Remote::default(),
            test_to: String::new(),
            test: Action::default(),
            browser: Action::default(),
            confirm: ui::Confirm::default(),
        }
    }
}

fn category_badge(ui: &mut egui::Ui, category: &str) {
    if category == "marketing" {
        ui::badge(ui, "marketing", Tone::Accent).on_hover_text("Tylko do osób z aktywną zgodą marketingową, z linkiem wypisu");
    } else {
        ui::badge(ui, "transakcyjny", Tone::Info).on_hover_text("Mail serwisowy — bez treści promocyjnych");
    }
}

impl FlowsTab {
    fn start_toggle(&mut self, ctx: &egui::Context, cx: &Ctx, id: String, enabled: bool) {
        let api = cx.api.clone();
        self.toggle.start(ctx, move || {
            check_ok(api.post("/api/admin/mailing", &json!({ "action": "toggle", "flowId": id, "enabled": enabled }))?)?;
            Ok((id, enabled))
        });
    }

    fn load_preview(&mut self, ctx: &egui::Context, cx: &Ctx) {
        let Some(id) = self.selected.clone() else { return };
        let api = cx.api.clone();
        let locale = self.locale.clone();
        self.preview.request(ctx, move || {
            let mut p: Preview = api.post("/api/admin/mailing", &json!({ "action": "preview", "flowId": id, "locale": locale }))?;
            p.text = html_to_text(&p.html);
            p.key = (id, locale);
            Ok(p)
        });
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.flows.needs_load() {
            let api = cx.api.clone();
            self.flows.request(ui.ctx(), move || api.get("/api/admin/mailing"));
        }
        if let Some(res) = self.toggle.poll() {
            match res {
                Ok((id, enabled)) => {
                    if let Some(f) = self.flows.data_mut().and_then(|d| d.flows.iter_mut().find(|f| f.id == id)) {
                        f.enabled = enabled;
                    }
                    cx.toasts.success(if enabled { "Mail włączony" } else { "Mail wyłączony" });
                    self.flows.invalidate();
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.test.poll() {
            match res {
                Ok(v) => {
                    let status = v.get("status").and_then(Value::as_str).unwrap_or("");
                    if v.get("ok").and_then(Value::as_bool) == Some(true) {
                        cx.toasts.success(format!("Test wysłany na {}", self.test_to.trim()));
                    } else {
                        cx.toasts.error(match status {
                            "invalid" => "Nieprawidłowy adres e-mail".to_string(),
                            "failed" => "Nie udało się wysłać (błąd SMTP)".to_string(),
                            other => format!("Nie wysłano testu ({other})"),
                        });
                    }
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(Err(e)) = self.browser.poll() {
            cx.toasts.error(e.to_string());
        }
        if let Some(e) = self.preview.poll_error() {
            cx.toasts.error(e);
        }
        if self.confirm.show(ui.ctx()) == Some(true)
            && let Some(id) = self.confirm.tag.strip_prefix("enable:").map(str::to_string) {
                self.start_toggle(ui.ctx(), cx, id, true);
            }

        let p = pal(ui);
        if let Some(err) = self.flows.error().map(str::to_string)
            && ui::error_retry(ui, &err) {
                self.flows.invalidate();
            }
        let loading = self.flows.is_loading();
        let Some(data) = self.flows.data().cloned() else {
            if loading {
                ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie automatycznych maili…"));
            }
            return;
        };

        // Kafelki
        let enabled = data.flows.iter().filter(|f| f.enabled).count();
        let sent30: i64 = data.flows.iter().map(|f| f.stats.sent30d).sum();
        let failed30: i64 = data.flows.iter().map(|f| f.stats.failed30d).sum();
        let mut rev30: BTreeMap<String, f64> = BTreeMap::new();
        let mut orders30 = 0;
        let mut orders90 = 0;
        for f in &data.flows {
            if let Some(r) = &f.revenue {
                orders30 += r.d30.orders;
                orders90 += r.d90.orders;
                for (cur, v) in &r.d30.amount {
                    *rev30.entry(cur.clone()).or_default() += v;
                }
            }
        }
        ui::columns(ui, 4, |c| {
            ui::stat(&mut c[0], "Włączone", &format!("{enabled} / {}", data.flows.len()), "automatyczne maile", Tone::Neutral);
            ui::stat(&mut c[1], "Wysłane (30 dni)", &fmt::int(sent30), &if failed30 > 0 { format!("błędy: {failed30}") } else { String::new() }, if failed30 > 0 { Tone::Warning } else { Tone::Neutral });
            ui::stat(&mut c[2], "Przychód z maili (30 dni)", &money_map(&rev30), &format!("{orders30} zamówień"), Tone::Success);
            ui::stat(&mut c[3], "Zamówienia z maili (90 dni)", &fmt::int(orders90), "last-touch utm_campaign", Tone::Neutral);
        });

        let toggling = self.toggle.is_running();
        let mut toggle_req: Option<(String, String, String, bool)> = None;
        let mut select: Option<String> = None;
        ui::section(ui, "Automatyczne maile", |ui| {
            if loading {
                ui.add(egui::Spinner::new().size(14.0));
            }
        }, |ui| {
            if data.flows.is_empty() {
                ui::empty(ui, icons::PAPER_PLANE_TILT, "Brak automatycznych maili", "Serwer nie ma jeszcze zarejestrowanych flow.");
                return;
            }
            ui::table(ui, "mailing_flows")
                .sense(egui::Sense::click())
                .column(Column::exact(44.0))
                .column(Column::remainder().at_least(220.0).clip(true))
                .column(Column::exact(104.0))
                .column(Column::exact(120.0))
                .column(Column::exact(120.0))
                .column(Column::exact(80.0))
                .column(Column::exact(170.0).clip(true))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "Wł."));
                    h.col(|ui| ui::th(ui, "Mail"));
                    h.col(|ui| ui::th(ui, "Rodzaj"));
                    h.col(|ui| ui::th(ui, "Wysłane 7/30/∑"));
                    h.col(|ui| ui::th(ui, "Ostatnio"));
                    h.col(|ui| ui::th(ui, "Kody"));
                    h.col(|ui| ui::th(ui, "Przychód 30 / 90 dni"));
                })
                .body(|body| {
                    body.rows(52.0, data.flows.len(), |mut row| {
                        let f = &data.flows[row.index()];
                        row.set_selected(self.selected.as_deref() == Some(f.id.as_str()));
                        row.col(|ui| {
                            let mut on = f.enabled;
                            let r = ui.add_enabled(!toggling, egui::Checkbox::without_text(&mut on));
                            if r.changed() {
                                toggle_req = Some((f.id.clone(), f.name.clone(), f.category.clone(), on));
                            }
                            r.on_hover_text(if f.enabled { "Włączony — kliknij, by wyłączyć" } else { "Wyłączony — kliknij, by włączyć" });
                        });
                        row.col(|ui| {
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 2.0;
                                ui.horizontal(|ui| {
                                    ui.label(RichText::new(&f.name).color(p.text).family(theme::medium()));
                                    if !f.automatic {
                                        ui::badge(ui, "ręczny", Tone::Neutral).on_hover_text("Wysyłany z innego miejsca (np. przy zamówieniu), nie z crona");
                                    }
                                });
                                ui.label(theme::mono(&f.id).color(p.text_faint).size(11.0));
                            })
                            .response
                            .on_hover_text(&f.description);
                        });
                        row.col(|ui| category_badge(ui, &f.category));
                        row.col(|ui| {
                            let s = &f.stats;
                            ui.label(theme::mono(format!("{} / {} / {}", s.sent7d, s.sent30d, s.sent_total)).color(p.text));
                            if s.failed30d > 0 {
                                ui::badge(ui, &format!("{} bł.", s.failed30d), Tone::Danger).on_hover_text("Nieudane wysyłki w 30 dni");
                            }
                        });
                        row.col(|ui| {
                            let last = f.stats.last_sent_at.clone().map(Value::from).unwrap_or(Value::Null);
                            ui.label(RichText::new(fmt::relative(&last)).color(p.text_muted)).on_hover_text(fmt::datetime(&last));
                        });
                        row.col(|ui| {
                            match &f.coupons {
                                Some(c) => ui.label(theme::mono(format!("{} / {}", c.used, c.issued)).color(p.text)).on_hover_text("Użyte / wydane kody osobiste"),
                                None => ui.label(RichText::new("—").color(p.text_faint)),
                            };
                        });
                        row.col(|ui| {
                            match &f.revenue {
                                Some(r) => ui.vertical(|ui| {
                                    ui.spacing_mut().item_spacing.y = 2.0;
                                    ui.label(theme::mono(money_map(&r.d30.amount)).color(p.text));
                                    ui.label(theme::small(format!("{} zam. · 90 dni: {} zam.", r.d30.orders, r.d90.orders)).color(p.text_muted));
                                })
                                .response
                                .on_hover_text(format!("90 dni: {}", money_map(&r.d90.amount))),
                                None => ui.label(RichText::new("—").color(p.text_faint)),
                            };
                        });
                        if row.response().clicked() {
                            select = Some(f.id.clone());
                        }
                    });
                });
            ui::faint(ui, "Kliknij wiersz, by zobaczyć podgląd i wysłać test. Przychód: opłacone zamówienia, których ostatnie wejście miało utm_campaign = id maila.");
        });

        if let Some((id, name, category, on)) = toggle_req {
            if on {
                let kind = if category == "marketing" {
                    "Mail marketingowy — pójdzie tylko do osób z aktywną zgodą, z linkiem wypisu."
                } else {
                    "Mail serwisowy (transakcyjny)."
                };
                self.confirm.open(
                    &format!("Włączyć „{name}”?"),
                    &format!("Serwer zacznie automatycznie wysyłać ten mail klientom (sprawdza co godzinę). {kind}"),
                    "Włącz",
                    false,
                    format!("enable:{id}"),
                );
            } else {
                self.start_toggle(ui.ctx(), cx, id, false);
            }
        }
        if let Some(id) = select
            && self.selected.as_deref() != Some(id.as_str()) {
                self.selected = Some(id);
                self.load_preview(ui.ctx(), cx);
            }

        let Some(sel) = self.selected.clone() else { return };
        let Some(flow) = data.flows.iter().find(|f| f.id == sel).cloned() else { return };
        self.preview_ui(ui, cx, &flow);
    }

    fn preview_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, flow: &Flow) {
        let p = pal(ui);
        let ploading = self.preview.is_loading();
        let mut close = false;
        ui::section(ui, &format!("Podgląd: {}", flow.name), |ui| {
            if ui::icon_button(ui, icons::X, "Zamknij podgląd").clicked() {
                close = true;
            }
            if ploading {
                ui.add(egui::Spinner::new().size(14.0));
            }
        }, |ui| {
            ui::muted(ui, &flow.description);
            ui.horizontal(|ui| {
                let before = self.locale.clone();
                egui::ComboBox::from_id_salt("mailing_locale").width(160.0).selected_text(locale_name(&self.locale)).show_ui(ui, |ui| {
                    for (code, name) in LOCALES {
                        ui.selectable_value(&mut self.locale, code.to_string(), format!("{name} ({code})"));
                    }
                });
                if before != self.locale {
                    self.load_preview(ui.ctx(), cx);
                }
                let html = self.preview.data().filter(|pv| pv.key.0 == flow.id).map(|pv| pv.html.clone());
                let can_open = html.is_some() && !self.browser.is_running();
                if ui.add_enabled_ui(can_open, |ui| ui::button(ui, icons::ARROW_SQUARE_OUT, "Otwórz w przeglądarce")).inner.clicked()
                    && let Some(html) = html {
                        open_html(&mut self.browser, ui.ctx(), "mail-podglad", html);
                    }
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież podgląd").clicked() {
                    self.load_preview(ui.ctx(), cx);
                }
            });

            if let Some(err) = self.preview.error().map(str::to_string) {
                ui::callout(ui, Tone::Danger, &err);
            }
            let current = self.preview.data().filter(|pv| pv.key.0 == flow.id).cloned();
            match current {
                Some(pv) => {
                    if pv.key.1 != self.locale && !ploading {
                        ui::faint(ui, format!("Pokazano: {}", locale_name(&pv.key.1)));
                    }
                    ui::kv_grid(ui, "mailing_preview_kv", |ui| {
                        ui::kv(ui, "Temat", RichText::new(&pv.subject).color(p.text).family(theme::medium()));
                    });
                    egui::Frame::new()
                        .fill(p.surface_alt)
                        .corner_radius(egui::CornerRadius::same(8))
                        .inner_margin(egui::Margin::same(12))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            egui::ScrollArea::vertical().id_salt("mailing_preview_text").max_height(420.0).auto_shrink([false, true]).show(ui, |ui| {
                                ui.add(egui::Label::new(RichText::new(&pv.text).color(p.text)).wrap().selectable(true));
                            });
                        });
                }
                None if ploading => ui::spinner_row(ui, "Ładowanie podglądu…"),
                None => {}
            }

            ui::divider(ui);
            ui.label(theme::label("Wyślij test").color(p.text_muted));
            let sending = self.test.is_running();
            ui.horizontal(|ui| {
                ui.add(egui::TextEdit::singleline(&mut self.test_to).hint_text("adres@example.com").desired_width(280.0));
                let valid = self.test_to.trim().contains('@');
                if ui
                    .add_enabled_ui(valid && !sending, |ui| ui::button_primary(ui, icons::PAPER_PLANE_TILT, if sending { "Wysyłam…" } else { "Wyślij test" }))
                    .inner
                    .clicked()
                {
                    let api = cx.api.clone();
                    let body = json!({ "action": "test", "flowId": flow.id, "locale": self.locale, "to": self.test_to.trim() });
                    self.test.start(ui.ctx(), move || api.post("/api/admin/mailing", &body));
                }
            });
            ui::faint(ui, "Test idzie tylko na podany adres, z przykładowymi danymi (wybrany język). Nie liczy się do statystyk klientów.");
        });
        if close {
            self.selected = None;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn money_map_formats_currencies() {
        let mut m = BTreeMap::new();
        assert_eq!(money_map(&m), "—");
        m.insert("pln".to_string(), 19900.0);
        m.insert("eur".to_string(), 5000.0);
        assert_eq!(money_map(&m), "50,00\u{a0}€ + 199,00\u{a0}zł");
    }

    #[test]
    fn flows_json_with_missing_fields() {
        let v = kalkmate_core::serde_json::json!({ "flows": [{ "id": "a", "enabled": true, "stats": { "sent30d": 3 }, "coupons": null,
            "revenue": { "d30": { "orders": 1, "amount": { "pln": 19900 } }, "d90": { "orders": 2, "amount": {} } } }] });
        let r: FlowsResp = kalkmate_core::serde_json::from_value(v).unwrap();
        assert_eq!(r.flows[0].stats.sent30d, 3);
        assert_eq!(r.flows[0].revenue.as_ref().unwrap().d90.orders, 2);
        assert!(r.flows[0].coupons.is_none());
    }
}
