//! Mailing → „Połączenia MCP”: adres konektora, połączone aplikacje (klienci OAuth)
//! z ich zgodami (rodziny tokenów) i dziennik wywołań (McpAudit).
//! API: GET /api/admin/mcp/status, GET/DELETE /api/admin/mcp/clients[?all=1],
//!      DELETE /api/admin/mcp/clients/{id}, DELETE /api/admin/mcp/grants/{familyId},
//!      GET /api/admin/mcp/audit?limit=&before=&tool=

use egui_extras::Column;
use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde_json::Value;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt, icons, ui, Action, Ctx, Remote, Tone};
use serde::Deserialize;

use crate::util::check_ok;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ToolInfo {
    name: String,
    title: String,
    scope: String,
    read_only: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Status {
    connector_url: String,
    scopes: std::collections::BTreeMap<String, String>,
    tools: Vec<ToolInfo>,
    test_email: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Grant {
    family_id: String,
    scope: String,
    created_at: Value,
    last_used_at: Value,
    refresh_expires_at: Value,
    active: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Client {
    id: String,
    name: String,
    redirect_uris: Vec<String>,
    created_at: Value,
    last_used_at: Value,
    revoked_at: Value,
    grants: Vec<Grant>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct ClientsResp {
    clients: Vec<Client>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct AuditRow {
    id: i64,
    at: Value,
    client_name: Option<String>,
    tool: String,
    args: Option<String>,
    status: String,
    message: Option<String>,
    duration_ms: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct AuditResp {
    entries: Vec<AuditRow>,
    next_before: Option<i64>,
}

const AUDIT_PAGE: usize = 100;

fn audit_url(tool: &str, before: Option<i64>) -> String {
    let mut q = format!("/api/admin/mcp/audit?limit={AUDIT_PAGE}");
    if let Some(b) = before {
        q.push_str(&format!("&before={b}"));
    }
    let t = tool.trim();
    if !t.is_empty() {
        q.push_str(&format!("&tool={}", enc(t)));
    }
    q
}

#[derive(Default)]
pub struct McpTab {
    status: Remote<Status>,
    clients: Remote<ClientsResp>,
    audit: Remote<AuditResp>,
    more: Action<AuditResp>,
    tool_filter: String,
    revoke: Action<String>,
    confirm: ui::Confirm,
    show_tools: bool,
}

fn audit_tone(status: &str) -> Tone {
    match status {
        "ok" => Tone::Success,
        "error" => Tone::Danger,
        "denied" => Tone::Warning,
        _ => Tone::Info,
    }
}

impl McpTab {
    pub fn invalidate(&mut self) {
        self.status.invalidate();
        self.clients.invalidate();
        self.audit.invalidate();
    }

    pub fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.status.needs_load() {
            let api = cx.api.clone();
            self.status.request(ui.ctx(), move || api.get("/api/admin/mcp/status"));
        }
        if self.clients.needs_load() {
            let api = cx.api.clone();
            self.clients.request(ui.ctx(), move || api.get("/api/admin/mcp/clients"));
        }
        if self.audit.needs_load() {
            let api = cx.api.clone();
            let url = audit_url(&self.tool_filter, None);
            self.audit.request(ui.ctx(), move || api.get(&url));
        }
        // Dziennik odświeżany co 30 s, gdy ekran jest otwarty.
        // Nie odświeżamy, gdy załadowano starsze strony (przewijanie historii).
        let first_page_only = self.audit.data().is_some_and(|a| a.entries.len() <= AUDIT_PAGE);
        if first_page_only && !self.audit.is_loading() && !self.more.is_running() && self.audit.older_than(30.0) {
            self.audit.invalidate();
        }
        if let Some(res) = self.more.poll() {
            match res {
                Ok(page) => {
                    if let Some(a) = self.audit.data_mut() {
                        a.entries.extend(page.entries);
                        a.next_before = page.next_before;
                    }
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.revoke.poll() {
            match res {
                Ok(msg) => {
                    cx.toasts.success(msg);
                    self.clients.invalidate();
                    self.audit.invalidate();
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if self.confirm.show(ui.ctx()) == Some(true) {
            let tag = self.confirm.tag.clone();
            let api = cx.api.clone();
            self.revoke.start(ui.ctx(), move || {
                let (kind, id) = tag.split_once(':').unwrap_or((tag.as_str(), ""));
                match kind {
                    "client" => {
                        check_ok(api.delete(&format!("/api/admin/mcp/clients/{}", enc(id)))?)?;
                        Ok("Aplikacja odłączona".to_string())
                    }
                    "grant" => {
                        let v = check_ok(api.delete(&format!("/api/admin/mcp/grants/{}", enc(id)))?)?;
                        Ok(format!("Zgoda unieważniona ({} tokenów)", v.get("revokedTokens").and_then(Value::as_i64).unwrap_or(0)))
                    }
                    _ => {
                        let v = check_ok(api.delete("/api/admin/mcp/clients?all=1")?)?;
                        Ok(format!("Unieważniono wszystkie tokeny ({})", v.get("revokedTokens").and_then(Value::as_i64).unwrap_or(0)))
                    }
                }
            });
        }

        if let Some(err) = self.status.error().map(str::to_string) {
            if err.contains("HTTP 404") {
                ui::callout(ui, Tone::Warning, "Konektor MCP jest wyłączony na serwerze (ustaw MCP_ENABLED=1) albo serwer nie ma jeszcze tej funkcji.");
                return;
            }
            if ui::error_retry(ui, &err) {
                self.invalidate();
            }
        }

        self.status_ui(ui);
        self.clients_ui(ui);
        self.audit_ui(ui, cx);
    }

    fn status_ui(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let Some(st) = self.status.data().cloned() else {
            if self.status.is_loading() {
                ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie konektora…"));
            }
            return;
        };
        ui::section(ui, "Konektor dla claude.ai", |_| {}, |ui| {
            ui.horizontal(|ui| {
                ui.label(theme::mono(&st.connector_url).color(p.text));
                if ui::icon_button(ui, icons::COPY, "Kopiuj adres").clicked() {
                    ui.ctx().copy_text(st.connector_url.clone());
                }
            });
            ui::faint(ui, format!(
                "Wklej ten adres w claude.ai → Ustawienia → Konektory. Maile testowe z MCP idą tylko na {}.",
                if st.test_email.is_empty() { "adres właściciela" } else { &st.test_email }
            ));
            ui.horizontal_wrapped(|ui| {
                for (scope, desc) in &st.scopes {
                    ui::badge(ui, scope, if scope.ends_with(":read") { Tone::Neutral } else { Tone::Accent }).on_hover_text(desc);
                }
            });
            if ui::button_ghost(ui, if self.show_tools { icons::CARET_UP } else { icons::CARET_DOWN }, &format!("Narzędzia ({})", st.tools.len())).clicked() {
                self.show_tools = !self.show_tools;
            }
            if self.show_tools {
                ui::kv_grid(ui, "mcp_tools", |ui| {
                    for t in &st.tools {
                        ui::kv(ui, &t.name, RichText::new(format!("{} · {}{}", t.title, t.scope, if t.read_only { " · odczyt" } else { "" })).color(p.text_muted));
                    }
                });
            }
        });
    }

    fn clients_ui(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        let busy = self.revoke.is_running();
        let loading = self.clients.is_loading();
        if let Some(err) = self.clients.error().map(str::to_string) {
            ui::callout(ui, Tone::Danger, &err);
        }
        let Some(data) = self.clients.data().cloned() else {
            if loading {
                ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie połączeń…"));
            }
            return;
        };
        let any_active = data.clients.iter().any(|c| c.grants.iter().any(|g| g.active));
        let mut ask: Option<(String, String, String)> = None;
        let mut ask_all = false;
        ui::section(ui, "Połączone aplikacje", |ui| {
            if ui.add_enabled_ui(any_active && !busy, |ui| ui::button_danger(ui, icons::PROHIBIT, "Unieważnij wszystko")).inner.clicked() {
                ask_all = true;
            }
            if loading {
                ui.add(egui::Spinner::new().size(14.0));
            }
        }, |ui| {
            if data.clients.is_empty() {
                ui::empty(ui, icons::PLUGS, "Brak połączeń", "Żadna aplikacja nie jest połączona z konektorem MCP.");
                return;
            }
            for (i, c) in data.clients.iter().enumerate() {
                if i > 0 {
                    ui::divider(ui);
                }
                ui.horizontal(|ui| {
                    ui.label(RichText::new(icons::PLUGS_CONNECTED).color(p.text_muted));
                    ui.label(RichText::new(&c.name).color(p.text).family(theme::medium()));
                    if !c.revoked_at.is_null() {
                        ui::badge(ui, "odłączona", Tone::Danger);
                    } else if c.grants.iter().any(|g| g.active) {
                        ui::badge(ui, "aktywna", Tone::Success);
                    } else {
                        ui::badge(ui, "bez aktywnych tokenów", Tone::Neutral);
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if c.revoked_at.is_null()
                            && ui.add_enabled_ui(!busy, |ui| ui::button_danger(ui, icons::PLUG, "Odłącz")).inner.clicked() {
                                ask = Some((
                                    format!("Odłączyć „{}”?", c.name),
                                    "Aplikacja zostanie odwołana, a wszystkie jej tokeny unieważnione. Ponowne połączenie wymaga nowej zgody.".into(),
                                    format!("client:{}", c.id),
                                ));
                            }
                    });
                });
                ui::faint(ui, format!(
                    "Zarejestrowana {} · ostatnio używana {} · {}",
                    fmt::datetime(&c.created_at),
                    fmt::relative(&c.last_used_at),
                    c.redirect_uris.join(", ")
                ));
                if c.grants.is_empty() {
                    continue;
                }
                ui::table(ui, ("mcp_grants", &c.id))
                    .column(Column::remainder().at_least(200.0).clip(true))
                    .column(Column::exact(140.0))
                    .column(Column::exact(140.0))
                    .column(Column::exact(140.0))
                    .column(Column::exact(110.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Zakresy"));
                        h.col(|ui| ui::th(ui, "Zgoda od"));
                        h.col(|ui| ui::th(ui, "Ostatnio"));
                        h.col(|ui| ui::th(ui, "Ważna do"));
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, c.grants.len(), |mut row| {
                            let g = &c.grants[row.index()];
                            row.col(|ui| {
                                ui.label(theme::mono(&g.scope).color(p.text)).on_hover_text(&g.family_id);
                            });
                            row.col(|ui| {
                                ui.label(RichText::new(fmt::datetime(&g.created_at)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(RichText::new(fmt::relative(&g.last_used_at)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(RichText::new(fmt::date(&g.refresh_expires_at)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                if g.active {
                                    if ui.add_enabled_ui(!busy, |ui| ui::button_ghost(ui, icons::PROHIBIT, "Unieważnij")).inner.clicked() {
                                        ask = Some((
                                            "Unieważnić tę zgodę?".into(),
                                            format!("Wszystkie tokeny tego połączenia ({}) przestaną działać. Aplikacja zostaje zarejestrowana.", g.scope),
                                            format!("grant:{}", g.family_id),
                                        ));
                                    }
                                } else {
                                    ui::badge(ui, "nieaktywna", Tone::Neutral);
                                }
                            });
                        });
                    });
            }
        });
        if ask_all {
            ask = Some((
                "Unieważnić WSZYSTKIE tokeny MCP?".into(),
                "Każda połączona aplikacja (claude.ai) straci dostęp i będzie musiała połączyć się od nowa ze zgodą.".into(),
                "all:".into(),
            ));
        }
        if let Some((title, text, tag)) = ask {
            let label = if tag.starts_with("client:") { "Odłącz" } else { "Unieważnij" };
            self.confirm.open(&title, &text, label, true, tag);
        }
    }

    fn audit_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        let loading = self.audit.is_loading();
        let mut reload = false;
        let mut load_more: Option<i64> = None;
        let mut filter = std::mem::take(&mut self.tool_filter);
        ui::section(ui, "Dziennik wywołań", |ui| {
            if loading {
                ui.add(egui::Spinner::new().size(14.0));
            }
            if ui::search(ui, &mut filter, "Narzędzie, np. mailing_toggle_flow", 260.0) {
                reload = true;
            }
        }, |ui| {
            if let Some(err) = self.audit.error().map(str::to_string) {
                ui::callout(ui, Tone::Danger, &err);
            }
            let Some(a) = self.audit.data().cloned() else { return };
            if a.entries.is_empty() {
                ui::empty(ui, icons::LIST_CHECKS, "Pusto", "Brak wpisów w dzienniku.");
                return;
            }
            ui::table(ui, "mcp_audit")
                .column(Column::exact(130.0))
                .column(Column::exact(120.0).clip(true))
                .column(Column::exact(190.0).clip(true))
                .column(Column::exact(80.0))
                .column(Column::remainder().at_least(220.0).clip(true))
                .header(ui::HEADER_HEIGHT, |mut h| {
                    h.col(|ui| ui::th(ui, "Kiedy"));
                    h.col(|ui| ui::th(ui, "Aplikacja"));
                    h.col(|ui| ui::th(ui, "Narzędzie"));
                    h.col(|ui| ui::th(ui, "Wynik"));
                    h.col(|ui| ui::th(ui, "Opis / argumenty"));
                })
                .body(|body| {
                    body.rows(ui::ROW_HEIGHT, a.entries.len(), |mut row| {
                        let e = &a.entries[row.index()];
                        row.col(|ui| {
                            ui.label(RichText::new(fmt::datetime(&e.at)).color(p.text_muted));
                        });
                        row.col(|ui| {
                            ui.label(RichText::new(e.client_name.as_deref().unwrap_or("panel")).color(p.text));
                        });
                        row.col(|ui| {
                            ui.label(theme::mono(&e.tool).color(p.text)).on_hover_text(format!("#{}{}", e.id, e.duration_ms.map(|d| format!(" · {d:.0} ms")).unwrap_or_default()));
                        });
                        row.col(|ui| {
                            ui::badge(ui, &e.status, audit_tone(&e.status));
                        });
                        row.col(|ui| {
                            let msg = e.message.clone().unwrap_or_default();
                            let args = e.args.clone().unwrap_or_default();
                            let shown = if msg.is_empty() { args.clone() } else { msg.clone() };
                            let tip = [msg, args].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join("\n\n");
                            let r = ui.label(RichText::new(shown).color(p.text_muted));
                            if !tip.is_empty() {
                                r.on_hover_text(tip);
                            }
                        });
                    });
                });
            if let Some(before) = a.next_before.filter(|_| a.entries.len() % AUDIT_PAGE == 0) {
                let more_running = self.more.is_running();
                if ui.add_enabled_ui(!more_running, |ui| ui::button(ui, icons::ARROW_DOWN, if more_running { "Ładuję…" } else { "Załaduj starsze" })).inner.clicked() {
                    load_more = Some(before);
                }
            }
        });
        self.tool_filter = filter;
        if let Some(before) = load_more {
            let api = cx.api.clone();
            let url = audit_url(&self.tool_filter, Some(before));
            self.more.start(ui.ctx(), move || api.get(&url));
        }
        if reload {
            self.audit.invalidate();
        }
    }
}
