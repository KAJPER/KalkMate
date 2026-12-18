//! OpenRouter AI — odpowiednik `/admin/gemini`: realne zużycie tokenów, koszty,
//! aktywność, tabela użytkowników z doładowaniem tokenów, mnożniki modeli.
//! API: GET /api/admin/openrouter-stats, PATCH /api/admin/users/{id} (addTokens)

use kalkmate_core::egui::{self, RichText, Ui};
use kalkmate_core::egui_extras::Column;
use kalkmate_core::egui_plot::{Bar, BarChart, HoverPosition};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt, icons, ui, Action, Ctx, Page, Remote, Route, Tone};

use crate::common::{self, bar, date_axis, dec, int_y_axis, load, nearest, plot, tokens, usd, Refresh};

const TOKEN_GRANT: f64 = 1_000_000.0;
/// Maks. jednorazowe doładowanie (limit serwera, `api/admin/users/[id]`).
const MAX_TOPUP: i64 = 1_000_000_000;
/// Kurs orientacyjny USD→PLN użyty w panelu WWW.
const USD_PLN: f64 = 3.9;

/// Mnożniki kosztu modeli — kopia `website/src/lib/aiModels.ts` (id, nazwa, mnożnik).
/// Przy zmianie listy na serwerze trzeba zaktualizować także tutaj.
const MODELS: &[(&str, &str, f64)] = &[
    ("default", "Domyślny (Gemini 3.1 Pro)", 4.0),
    ("google/gemini-3.1-pro-preview", "Gemini 3.1 Pro", 5.0),
    ("google/gemini-4-argon", "Gemini 4 Argon", 8.6),
    ("google/gemini-4-hydrogen", "Gemini 4 Hydrogen", 3.2),
    ("google/gemini-3.8-flash", "Gemini 3.8 Flash", 1.8),
    ("anthropic/claude-fable-5.2", "Claude Fable 5.2", 17.1),
    ("anthropic/claude-opus-5.5", "Claude Opus 5.5", 8.6),
    ("anthropic/claude-sonnet-5.5", "Claude Sonnet 5.5", 4.3),
    ("anthropic/claude-haiku-5.5", "Claude Haiku 5.5", 0.2),
    ("openai/gpt-6.3-astra", "GPT-6.3 Astra", 17.1),
    ("openai/gpt-6.2-sol", "GPT-6.2 Sol", 4.3),
    ("openai/gpt-6-luna", "GPT-6 Luna", 0.2),
    ("x-ai/grok-4.7", "Grok 4.7", 2.9),
    ("qwen/qwen4-max", "Qwen4 Max", 2.0),
    ("qwen/qwen3.8-flash", "Qwen3.8 Flash", 0.2),
    ("deepseek/deepseek-v4.1-flash", "DeepSeek V4.1 Flash", 0.2),
    ("moonshotai/kimi-k3.1-pro", "Kimi K3.1 Pro", 3.0),
    ("z-ai/glm-5.4", "GLM 5.4", 2.1),
    ("meta/muse-spark-1.3", "Muse Spark 1.3", 2.0),
    ("mistralai/mistral-large-4-0", "Mistral Large 4", 1.0),
    ("google/gemini-2.5-flash-lite", "Gemini 2.5 Flash Lite", 0.18),
    ("openai/gpt-5-nano", "GPT-5 Nano", 0.16),
    ("meta-llama/llama-4-scout", "Llama 4 Scout", 0.14),
    ("perplexity/sonar-pro", "Sonar Pro", 6.4),
];

/// Kopia `MODEL_UPGRADES` z `website/src/lib/aiModels.ts`: stary zapisany model → następca.
const MODEL_UPGRADES: &[(&str, &str)] = &[
    ("anthropic/claude-opus-5", "anthropic/claude-opus-5.5"),
    ("anthropic/claude-sonnet-5", "anthropic/claude-sonnet-5.5"),
    ("anthropic/claude-fable-5.1", "anthropic/claude-fable-5.2"),
    ("openai/gpt-6-astra", "openai/gpt-6.3-astra"),
    ("openai/gpt-5.6-luna", "openai/gpt-6-luna"),
    ("openai/gpt-5.4", "openai/gpt-6.2-sol"),
    ("x-ai/grok-4.6", "x-ai/grok-4.7"),
    ("x-ai/grok-4.3", "x-ai/grok-4.7"),
    ("mistralai/mistral-medium-3-5", "mistralai/mistral-large-4-0"),
];

fn resolve_model(id: &str) -> &str {
    let id = if id.is_empty() { "default" } else { id };
    MODEL_UPGRADES.iter().find(|(old, _)| *old == id).map_or(id, |(_, new)| *new)
}

// --- typy odpowiedzi ------------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct UserStat {
    id: String,
    email: String,
    name: Option<String>,
    token_balance: f64,
    tokens_consumed: f64,
    token_pct: f64,
    ai_model: String,
    model_label: String,
    ai_mode: String,
    chat_messages: i64,
    device_solves: i64,
    #[serde(rename = "estimatedCostUSD")]
    estimated_cost_usd: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Totals {
    total_users: i64,
    total_tokens_consumed: f64,
    total_chat_messages: i64,
    total_device_solves: i64,
    #[serde(rename = "totalEstimatedCostUSD")]
    total_estimated_cost_usd: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Day {
    date: String,
    chat: i64,
    device: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Account {
    ok: bool,
    error: Option<String>,
    #[serde(rename = "usageAllTimeUSD")]
    usage_all_time: f64,
    #[serde(rename = "usageDailyUSD")]
    usage_daily: f64,
    #[serde(rename = "usageWeeklyUSD")]
    usage_weekly: f64,
    #[serde(rename = "usageMonthlyUSD")]
    usage_monthly: f64,
    #[serde(rename = "limitUSD")]
    limit: Option<f64>,
    #[serde(rename = "limitRemainingUSD")]
    limit_remaining: Option<f64>,
    #[serde(rename = "isFreeTier")]
    is_free_tier: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct OrStats {
    users: Vec<UserStat>,
    totals: Totals,
    daily_activity: Vec<Day>,
    openrouter_account: Account,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Sort {
    Consumed,
    Chat,
    Device,
    Cost,
}

struct TopUp {
    id: String,
    email: String,
    amount: String,
}

// --- strona ----------------------------------------------------------------------------------------------

pub struct AiPage {
    data: Remote<OrStats>,
    refresh: Refresh,
    search: String,
    sort: Sort,
    topup: Option<TopUp>,
    topup_action: Action<(String, f64)>,
}

impl Default for AiPage {
    fn default() -> Self {
        Self { data: Remote::default(), refresh: Refresh::default(), search: String::new(), sort: Sort::Consumed, topup: None, topup_action: Action::default() }
    }
}

impl Page for AiPage {
    fn on_enter(&mut self, _route: &Route) {
        self.data.invalidate();
        self.refresh.reset();
    }

    fn ui(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        if self.refresh.due(ui) {
            self.data.invalidate();
        }
        load(&mut self.data, ui.ctx(), cx.api, "/api/admin/openrouter-stats");

        if let Some(res) = self.topup_action.poll() {
            match res {
                Ok((id, balance)) => {
                    cx.toasts.success(format!("Zaktualizowano saldo tokenów: {}", tokens(balance)));
                    if let Some(d) = self.data.data_mut()
                        && let Some(u) = d.users.iter_mut().find(|u| u.id == id) {
                            u.token_balance = balance;
                        }
                    self.data.invalidate();
                }
                Err(e) => cx.toasts.error(format!("Nie udało się doładować tokenów: {e}")),
            }
        }
        if let Some(e) = self.data.poll_error() {
            cx.toasts.error(e);
        }
        self.topup_modal(ui, cx);

        let loading = self.data.is_loading();
        let mut refresh = false;
        let p = pal(ui);

        ui::page(ui, |ui| {
            let subtitle = match self.data.data() {
                Some(d) => format!("Zużycie tokenów i koszty API · {} użytkowników z kontem", fmt::int(d.totals.total_users)),
                None => "Zużycie tokenów i koszty API".to_string(),
            };
            let economics = self.data.data().map(|d| {
                format!(
                    "Ekonomika tokenów: 1M efektywnych tokenów = ok. $1,40 kosztu API (niezależnie od modelu). Przy subskrypcji 30 zł (~$7,70) marża wynosi ok. 82%.\nSzacowany przychód przy pełnym zużyciu ({} użytkowników × 30 zł) = {} zł, koszt API {} zł.",
                    fmt::int(d.totals.total_users),
                    fmt::int(d.totals.total_users * 30),
                    dec(d.totals.total_users as f64 * 1.40 * USD_PLN, 2)
                )
            });
            ui::page_header(ui, "OpenRouter AI", &subtitle, |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    refresh = true;
                }
                if let Some(e) = &economics {
                    ui::icon_button(ui, icons::INFO, e);
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            if let Some(err) = self.data.error().map(str::to_string)
                && self.data.data().is_none() && ui::error_retry(ui, &err) {
                    refresh = true;
                }
            let Some(d) = self.data.data().cloned() else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie statystyk…"));
                }
                return;
            };
            let t = &d.totals;

            ui::columns(ui, 4, |c| {
                ui::stat(&mut c[0], "Tokeny skonsumowane", &tokens(t.total_tokens_consumed), &format!("z {} dostępnych", tokens(t.total_users as f64 * TOKEN_GRANT)), Tone::Accent);
                ui::stat(&mut c[1], "Wiadomości czatu", &fmt::int(t.total_chat_messages), "zapytań użytkowników", Tone::Success);
                ui::stat(&mut c[2], "Rozwiązania (kalkulator)", &fmt::int(t.total_device_solves), "rozwiązanych zadań", Tone::Warning);
                ui::stat(&mut c[3], "Koszt API (szac.)", &usd(t.total_estimated_cost_usd, 2), &format!("≈ {} zł", dec(t.total_estimated_cost_usd * USD_PLN, 2)), Tone::Danger);
            });

            account_card(ui, &d.openrouter_account, t.total_estimated_cost_usd);

            ui::section(ui, "Aktywność (ostatnie 7 dni)", |_| {}, |ui| activity_chart(ui, &d.daily_activity));

            // Tabela użytkowników
            let q = self.search.trim().to_lowercase();
            let mut users: Vec<&UserStat> = d
                .users
                .iter()
                .filter(|u| q.is_empty() || u.email.to_lowercase().contains(&q) || u.name.as_deref().unwrap_or("").to_lowercase().contains(&q))
                .collect();
            match self.sort {
                Sort::Consumed => users.sort_by(|a, b| b.tokens_consumed.total_cmp(&a.tokens_consumed)),
                Sort::Chat => users.sort_by_key(|u| std::cmp::Reverse(u.chat_messages)),
                Sort::Device => users.sort_by_key(|u| std::cmp::Reverse(u.device_solves)),
                Sort::Cost => users.sort_by(|a, b| b.estimated_cost_usd.total_cmp(&a.estimated_cost_usd)),
            }
            let mut open_topup: Option<TopUp> = None;
            ui::section(ui, "Użytkownicy — zużycie tokenów", |ui| {
                ui::tabs(ui, &mut self.sort, &[(Sort::Consumed, "Tokeny"), (Sort::Chat, "Czat"), (Sort::Device, "Urządzenie"), (Sort::Cost, "Koszt")]);
                ui::muted(ui, "Sortuj:");
                ui::search(ui, &mut self.search, "Szukaj po e-mailu lub imieniu…", 240.0);
            }, |ui| {
                if !q.is_empty() {
                    ui::faint(ui, format!("{} {} dla „{}”", users.len(), if users.len() == 1 { "wynik" } else { "wyników" }, q));
                }
                if users.is_empty() {
                    ui::empty(ui, icons::USERS, "Brak użytkowników", "Zmień frazę wyszukiwania.");
                    return;
                }
                ui::table(ui, "ai_users").id_salt("ai_users")
                    .column(Column::remainder().at_least(170.0).clip(true))
                    .column(Column::exact(165.0))
                    .column(Column::exact(170.0))
                    .column(Column::exact(80.0))
                    .column(Column::exact(50.0))
                    .column(Column::exact(80.0))
                    .column(Column::exact(130.0))
                    .column(Column::exact(44.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Użytkownik"));
                        h.col(|ui| ui::th(ui, "Model"));
                        h.col(|ui| ui::th(ui, "Zużycie"));
                        h.col(|ui| ui::th(ui, "Pozostało"));
                        h.col(|ui| ui::th(ui, "Czat"));
                        h.col(|ui| ui::th(ui, "Urządzenie"));
                        h.col(|ui| ui::th(ui, "Koszt API"));
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, users.len(), |mut row| {
                            let u = users[row.index()];
                            row.col(|ui| {
                                ui.label(RichText::new(&u.email).color(p.text)).on_hover_text(&u.email);
                                if let Some(n) = u.name.as_deref().filter(|n| !n.is_empty()) {
                                    ui::faint(ui, format!("({n})"));
                                }
                            });
                            row.col(|ui| {
                                let mode = if u.ai_mode == "raw" { "Czysty AI" } else { "Egzamin" };
                                ui::badge(ui, if u.model_label.is_empty() { "Domyślny" } else { &u.model_label }, Tone::Accent).on_hover_text(format!("Tryb: {mode}"));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(format!("{} · {}%", tokens(u.tokens_consumed), dec(u.token_pct, 1))).color(p.text));
                                let color = if u.token_pct > 80.0 { p.danger } else if u.token_pct > 50.0 { p.warning } else { p.success };
                                bar(ui, (u.token_pct / 100.0) as f32, color);
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(tokens(u.token_balance)).color(p.success));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(u.chat_messages.to_string()).color(p.accent));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(u.device_solves.to_string()).color(p.info));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(format!("{} ≈ {} zł", usd(u.estimated_cost_usd, 2), dec(u.estimated_cost_usd * USD_PLN, 2))).color(p.text_muted));
                            });
                            row.col(|ui| {
                                if ui::icon_button(ui, icons::PLUS, "Doładuj tokeny").clicked() {
                                    open_topup = Some(TopUp { id: u.id.clone(), email: u.email.clone(), amount: "1000000".into() });
                                }
                            });
                        });
                    });
            });
            if open_topup.is_some() {
                self.topup = open_topup;
            }

            // Mnożniki modeli (zwinięte — rzadko potrzebne)
            ui::card(ui, |ui| {
                egui::CollapsingHeader::new(theme::h2("Mnożniki modeli (koszt efektywny)").color(p.text))
                    .default_open(false)
                    .show(ui, |ui| {
                        ui::faint(ui, "Mnożnik ×1,0 = $1,40 za 1M tokenów (średnia cena wejścia i wyjścia). To szacunek do rezerwacji — faktyczne zużycie liczy się z kosztu podanego przez OpenRouter.");
                        ui.add_space(6.0);
                        ui::columns(ui, 3, |c| {
                            for (i, (id, label, mult)) in MODELS.iter().enumerate() {
                                let n = d.users.iter().filter(|u| resolve_model(&u.ai_model) == *id).count();
                                let tone = if *mult >= 6.0 { Tone::Danger } else if *mult >= 2.0 { Tone::Warning } else { Tone::Success };
                                let col = &mut c[i % 3];
                                col.horizontal(|ui| {
                                    ui.vertical(|ui| {
                                        ui.spacing_mut().item_spacing.y = 2.0;
                                        ui.label(RichText::new(*label).color(p.text));
                                        ui::faint(ui, if n == 0 { "nieużywany".to_string() } else { format!("użytkowników: {n}") });
                                    });
                                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                        ui::badge(ui, &format!("×{}", dec(*mult, 1).trim_end_matches(",0")), tone);
                                    });
                                });
                                col.add_space(4.0);
                            }
                        });
                    });
            });
        });

        if refresh {
            self.data.invalidate();
            self.refresh.reset();
        }
    }
}

impl AiPage {
    fn topup_modal(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        let Some(mut t) = self.topup.take() else { return };
        let busy = self.topup_action.is_running();
        // Serwer i tak odrzuci więcej niż 1 mld na raz (saldo > ~2,1 mld psuje odczyty w bazie).
        let tokens_val = t.amount.trim().replace([' ', '\u{a0}'], "").parse::<i64>().ok().filter(|n| *n != 0 && n.abs() <= MAX_TOPUP);
        let mut close = false;
        let mut submit = false;
        let modal = egui::Modal::new(egui::Id::unique("insights_ai_topup")).show(ui.ctx(), |ui| {
            ui.set_width(420.0);
            let p = pal(ui);
            ui.label(theme::h2("Doładuj tokeny").color(p.text));
            ui::muted(ui, &t.email);
            ui.add_space(6.0);
            ui::field(ui, "Liczba tokenów (ujemna = odejmij)", |ui| {
                ui.add(egui::TextEdit::singleline(&mut t.amount).desired_width(f32::INFINITY).hint_text("np. 1000000"));
            });
            ui.horizontal(|ui| {
                for (label, v) in [("+500 tys.", "500000"), ("+1 mln", "1000000"), ("−100 tys.", "-100000")] {
                    if ui::button_ghost(ui, "", label).clicked() {
                        t.amount = v.into();
                    }
                }
            });
            if tokens_val.is_none() {
                ui::faint(ui, "Podaj liczbę całkowitą różną od zera, najwyżej 1 000 000 000 na raz.");
            }
            ui.add_space(8.0);
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if ui.add_enabled_ui(tokens_val.is_some() && !busy, |ui| ui::button_primary(ui, icons::PLUS, if busy { "Dodaję…" } else { "Dodaj" })).inner.clicked() {
                    submit = true;
                }
                if ui::button(ui, "", "Anuluj").clicked() {
                    close = true;
                }
            });
        });
        if modal.should_close() {
            close = true;
        }
        if submit
            && let Some(n) = tokens_val {
                let api = cx.api.clone();
                let id = t.id.clone();
                self.topup_action.start(ui.ctx(), move || {
                    let res: Value = api.patch(&format!("/api/admin/users/{}", enc(&id)), &json!({ "action": "addTokens", "data": { "tokens": n } }))?;
                    Ok((id, res.get("tokenBalance").and_then(Value::as_f64).unwrap_or(0.0)))
                });
                close = true;
            }
        if !close {
            self.topup = Some(t);
        }
    }
}

fn account_card(ui: &mut Ui, a: &Account, estimated: f64) {
    let p = pal(ui);
    if !a.ok {
        ui::callout(ui, Tone::Warning, &format!("Brak stanu konta OpenRouter: {}", a.error.as_deref().unwrap_or("nieznany błąd")));
        return;
    }
    let diff_pct = if a.usage_all_time > 0.0 { (a.usage_all_time - estimated) / a.usage_all_time * 100.0 } else { 0.0 };
    let big_gap = diff_pct.abs() > 15.0;
    ui::card(ui, |ui| {
        ui.horizontal_wrapped(|ui| {
            ui.spacing_mut().item_spacing.x = 20.0;
            ui.label(theme::h2("Konto OpenRouter (na żywo)").color(p.text));
            for (label, v) in [("Dziś", a.usage_daily), ("7 dni", a.usage_weekly), ("30 dni", a.usage_monthly), ("Łącznie", a.usage_all_time)] {
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = 6.0;
                    ui::muted(ui, label);
                    ui.label(theme::mono(usd(v, 2)).color(if label == "Łącznie" { p.danger } else { p.text }));
                });
            }
            if a.is_free_tier {
                ui::badge(ui, "free tier", Tone::Warning);
            }
            if let Some(l) = a.limit {
                let rest = a.limit_remaining.map(|r| format!(" · pozostało {}", usd(r, 2))).unwrap_or_default();
                ui::faint(ui, format!("limit {}{rest}", usd(l, 2)));
            }
            let (tone, text) = if big_gap {
                (Tone::Danger, format!("rozjazd szacunku {}%", dec(diff_pct.abs(), 0)))
            } else {
                (Tone::Success, "szacunek zgodny".to_string())
            };
            let tip = format!(
                "Nasz szacunek naliczony użytkownikom (od początku): {} vs realny koszt na OpenRouter: {}. {}",
                usd(estimated, 2),
                usd(a.usage_all_time, 2),
                if big_gap {
                    format!(
                        "Rozjazd {} ok. {}% — sprawdź, czy usage.cost przychodzi z OpenRoutera dla używanych modeli.",
                        if diff_pct > 0.0 { "niedoszacowania" } else { "przeszacowania" },
                        dec(diff_pct.abs(), 0)
                    )
                } else {
                    "Zgodne w granicach błędu.".to_string()
                }
            );
            ui::badge(ui, &text, tone).on_hover_text(tip);
        });
    });
}

fn hover_x(hp: &HoverPosition<'_>) -> f64 {
    match hp {
        HoverPosition::NearDataPoint { position, .. } => position.x,
        HoverPosition::Elsewhere { position } => position.x,
    }
}

fn activity_chart(ui: &mut Ui, daily: &[Day]) {
    let p = pal(ui);
    if daily.is_empty() {
        ui::faint(ui, "Brak danych");
        return;
    }
    let days: Vec<String> = daily.iter().map(|d| d.date.clone()).collect();
    let chat: Vec<Bar> = daily.iter().enumerate().map(|(i, d)| Bar::new(i as f64, d.chat as f64).fill(p.accent)).collect();
    let device: Vec<Bar> = daily.iter().enumerate().map(|(i, d)| Bar::new(i as f64, d.device as f64).fill(p.info)).collect();
    let rows = daily.to_vec();
    let pl = date_axis(int_y_axis(plot(ui, "ai_activity", 120.0), "zapytań"), &days).label_formatter(move |hp| {
        let d = rows.get(nearest(hover_x(hp), rows.len()))?;
        Some(format!("{}\nAI Chat: {}\nKalkulator (urządzenie): {}\nŁącznie: {}", common::full_day(&d.date), d.chat, d.device, d.chat + d.device))
    });
    pl.show(ui, |pu| {
        let chat_chart = BarChart::new("AI Chat", chat).color(p.accent).width(0.6);
        let device_chart = BarChart::new("Kalkulator (urządzenie)", device).color(p.info).width(0.6).stack_on(&[&chat_chart]);
        pu.bar_chart(chat_chart);
        pu.bar_chart(device_chart);
    });
}
