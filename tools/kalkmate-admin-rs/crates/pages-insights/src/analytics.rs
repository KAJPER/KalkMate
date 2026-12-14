//! Analityka ruchu — odpowiednik `/admin/analytics`: wejścia, źródła i sprzedaż,
//! kampanie UTM + generator linków, lejek, urządzenia, godziny.
//! API: GET /api/admin/analytics/visits?days=7|30|90

use kalkmate_core::egui::{self, RichText, Sense, Ui, Vec2};
use kalkmate_core::egui_extras::Column;
use kalkmate_core::egui_plot::{Bar, BarChart, GridInput, GridMark, HoverPosition, Line, PlotPoints};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{fmt, icons, ui, Ctx, Page, Remote, Route, Tone};
use std::ops::RangeInclusive;

use crate::common::{self, bar, date_axis, dec, int_y_axis, legend_dot, load, nearest, pct, plot, Refresh};

// --- typy odpowiedzi -------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Overview {
    total_views: i64,
    unique_visitors: i64,
    today_views: i64,
    today_unique: i64,
    yesterday_views: i64,
    avg_daily_views: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Day {
    date: String,
    views: i64,
    unique: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct TopPage {
    page: String,
    views: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Referrer {
    source: String,
    count: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Devices {
    mobile: i64,
    desktop: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Hour {
    hour: i64,
    count: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Domain {
    domain: String,
    views: i64,
    unique: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Agg {
    sessions: i64,
    orders: i64,
    pln: i64,
    eur: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Channel {
    label: String,
    #[serde(flatten)]
    agg: Agg,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct TopSource {
    label: String,
    source: String,
    #[serde(flatten)]
    agg: Agg,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct Campaign {
    campaign: String,
    source: String,
    #[serde(flatten)]
    agg: Agg,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Sources {
    channels: Vec<Channel>,
    top: Vec<TopSource>,
    campaigns: Vec<Campaign>,
    total_orders: i64,
    unattributed: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default)]
struct FunnelStep {
    page: String,
    views: i64,
    unique: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct VisitData {
    overview: Overview,
    daily: Vec<Day>,
    top_pages: Vec<TopPage>,
    referrers: Vec<Referrer>,
    devices: Devices,
    funnel: Vec<FunnelStep>,
    hourly: Vec<Hour>,
    by_domain: Vec<Domain>,
    sources: Option<Sources>,
}

// --- strona -------------------------------------------------------------------------------------------

pub struct AnalyticsPage {
    data: Remote<VisitData>,
    days: u32,
    refresh: Refresh,
    utm: UtmBuilder,
}

impl Default for AnalyticsPage {
    fn default() -> Self {
        Self { data: Remote::default(), days: 30, refresh: Refresh::default(), utm: UtmBuilder::default() }
    }
}

impl Page for AnalyticsPage {
    fn on_enter(&mut self, _route: &Route) {
        self.data.invalidate();
        self.refresh.reset();
    }

    fn ui(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        if self.refresh.due(ui) {
            self.data.invalidate();
        }
        load(&mut self.data, ui.ctx(), cx.api, &format!("/api/admin/analytics/visits?days={}", self.days));
        let loading = self.data.is_loading();
        let mut refresh = false;
        let mut days_changed = false;

        ui::page(ui, |ui| {
            ui::page_header(ui, "Analityka", "Ruch na stronie i zachowanie użytkowników", |ui| {
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    refresh = true;
                }
                if loading {
                    ui.add(egui::Spinner::new().size(14.0));
                }
                days_changed = ui::tabs(ui, &mut self.days, &[(90, "90 dni"), (30, "30 dni"), (7, "7 dni")]);
            });

            if let Some(err) = self.data.error().map(str::to_string)
                && self.data.data().is_none() && ui::error_retry(ui, &err) {
                    refresh = true;
                }
            let Some(d) = self.data.data().cloned() else {
                if loading {
                    ui::card(ui, |ui| ui::spinner_row(ui, "Ładowanie danych…"));
                }
                return;
            };
            let days = self.days;
            let p = pal(ui);

            let ov = &d.overview;
            ui::columns(ui, 4, |c| {
                ui::stat(&mut c[0], "Wyświetlenia (okres)", &fmt::int(ov.total_views), &format!("śr. {}/dzień", fmt::int(ov.avg_daily_views)), Tone::Neutral);
                ui::stat(&mut c[1], "Unikalni odwiedzający", &fmt::int(ov.unique_visitors), &format!("ostatnie {days} dni"), Tone::Accent);
                ui::stat(&mut c[2], "Dzisiaj", &fmt::int(ov.today_views), &format!("{} unikalnych", fmt::int(ov.today_unique)), Tone::Neutral);
                let cmp = if ov.yesterday_views <= 0 {
                    "brak danych"
                } else if ov.today_views > ov.yesterday_views {
                    "▲ więcej niż wczoraj"
                } else {
                    "▼ mniej niż wczoraj"
                };
                ui::stat(&mut c[3], "Wczoraj", &fmt::int(ov.yesterday_views), cmp, Tone::Neutral);
            });

            if let Some(src) = &d.sources {
                ui::columns(ui, 2, |c| {
                    ui::section(&mut c[0], "Źródła i sprzedaż — kanały", |_| {}, |ui| {
                        let extra = if src.unattributed > 0 {
                            format!(" {} z {} zamówień bez źródła (sprzed włączenia śledzenia).", src.unattributed, src.total_orders)
                        } else {
                            String::new()
                        };
                        ui::muted(ui, format!("Wejścia na stronę i opłacone zamówienia wg ostatniego źródła przed zakupem.{extra}"));
                        let rows: Vec<SrcRow> = src.channels.iter().map(|x| SrcRow { name: x.label.clone(), sub: None, agg: x.agg.clone() }).collect();
                        sources_table(ui, "src_channels", "Kanał", &rows);
                    });
                    ui::section(&mut c[1], "Źródła — szczegóły", |_| {}, |ui| {
                        ui::muted(ui, "Konkretne serwisy (google, tiktok, chatgpt…) i strony polecające.");
                        let rows: Vec<SrcRow> = src.top.iter().map(|x| SrcRow { name: x.source.clone(), sub: Some(x.label.clone()), agg: x.agg.clone() }).collect();
                        sources_table(ui, "src_top", "Źródło", &rows);
                    });
                });
                ui::columns(ui, 2, |c| {
                    ui::section(&mut c[0], "Kampanie (UTM)", |_| {}, |ui| {
                        ui::muted(ui, "Linki z parametrem utm_campaign — newslettery, posty, reklamy.");
                        let rows: Vec<SrcRow> = src.campaigns.iter().map(|x| SrcRow { name: x.campaign.clone(), sub: Some(x.source.clone()), agg: x.agg.clone() }).collect();
                        sources_table(ui, "src_campaigns", "Kampania", &rows);
                    });
                    self.utm.ui(&mut c[1], cx);
                });
            }

            ui::section(ui, &format!("Ruch dzienny — ostatnie {days} dni"), |_| {}, |ui| daily_chart(ui, &d.daily));

            if !d.by_domain.is_empty() {
                ui::section(ui, "Ruch wg domeny", |_| {}, |ui| {
                    for pair in d.by_domain.chunks(2) {
                        ui::columns(ui, 2, |c| {
                            for (i, dm) in pair.iter().enumerate() {
                                ui::card(&mut c[i], |ui| {
                                    ui.horizontal(|ui| {
                                        ui.label(theme::mono(&dm.domain).color(p.text));
                                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                            ui::faint(ui, format!("{}%", pct(dm.views, ov.total_views)));
                                        });
                                    });
                                    ui.label(RichText::new(fmt::int(dm.views)).text_style(theme::ts_stat()).color(p.text));
                                    ui::faint(ui, format!("{} unikalnych", fmt::int(dm.unique)));
                                    let max = d.by_domain.first().map(|x| x.views).unwrap_or(1).max(1);
                                    bar(ui, dm.views as f32 / max as f32, p.accent);
                                });
                            }
                        });
                    }
                });
            }

            ui::columns(ui, 2, |c| {
                ui::section(&mut c[0], "Najpopularniejsze strony", |_| {}, |ui| {
                    let rows: Vec<(String, i64)> = d.top_pages.iter().map(|x| (page_label(&x.page), x.views)).collect();
                    share_table(ui, "top_pages", "Strona", "Wejścia", &rows, ov.total_views, true, p.accent);
                });
                ui::section(&mut c[1], "Źródła ruchu", |_| {}, |ui| {
                    let rows: Vec<(String, i64)> = d.referrers.iter().map(|x| (x.source.clone(), x.count)).collect();
                    let total: i64 = rows.iter().map(|r| r.1).sum();
                    share_table(ui, "referrers", "Źródło", "Wejścia", &rows, total, false, p.info);
                });
            });

            ui::columns(ui, 2, |c| {
                ui::section(&mut c[0], "Lejek konwersji", |_| {}, |ui| {
                    ui::muted(ui, "Ile unikalnych wizyt na kluczowych stronach");
                    funnel_table(ui, &d.funnel);
                });
                ui::section(&mut c[1], "Typy urządzeń", |_| {}, |ui| devices_view(ui, &d.devices));
                ui::section(&mut c[1], "Aktywność wg godziny", |_| {}, |ui| {
                    ui::muted(ui, "Kiedy użytkownicy odwiedzają stronę");
                    hourly_chart(ui, &d.hourly);
                });
            });
        });

        if refresh || days_changed {
            self.data.invalidate();
            self.refresh.reset();
        }
    }
}

// --- tabele -----------------------------------------------------------------------------------------------

struct SrcRow {
    name: String,
    sub: Option<String>,
    agg: Agg,
}

fn revenue_text(a: &Agg) -> String {
    let mut parts = Vec::new();
    if a.pln != 0 {
        parts.push(format!("{} zł", fmt::int((a.pln as f64 / 100.0).round() as i64)));
    }
    if a.eur != 0 {
        parts.push(format!("{} €", fmt::int((a.eur as f64 / 100.0).round() as i64)));
    }
    if parts.is_empty() { "—".into() } else { parts.join(" + ") }
}

fn conversion_text(a: &Agg) -> String {
    if a.sessions == 0 {
        return if a.orders > 0 { "—".into() } else { "0%".into() };
    }
    format!("{}%", dec(a.orders as f64 / a.sessions as f64 * 100.0, 1))
}

fn right(ui: &mut Ui, add: impl FnOnce(&mut Ui)) {
    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), add);
}

fn sources_table(ui: &mut Ui, id: &str, first: &str, rows: &[SrcRow]) {
    let p = pal(ui);
    if rows.is_empty() {
        ui::faint(ui, "Brak danych w tym okresie");
        return;
    }
    ui::table(ui, id).id_salt(id)
        .column(Column::remainder().at_least(130.0))
        .column(Column::exact(72.0))
        .column(Column::exact(96.0))
        .column(Column::exact(120.0))
        .column(Column::exact(86.0))
        .header(ui::HEADER_HEIGHT, |mut h| {
            h.col(|ui| ui::th(ui, first));
            h.col(|ui| right(ui, |ui| ui::th(ui, "Wejścia")));
            h.col(|ui| right(ui, |ui| ui::th(ui, "Zamówienia")));
            h.col(|ui| right(ui, |ui| ui::th(ui, "Przychód")));
            h.col(|ui| right(ui, |ui| ui::th(ui, "Konwersja")));
        })
        .body(|body| {
            body.rows(ui::ROW_HEIGHT, rows.len(), |mut row| {
                let r = &rows[row.index()];
                row.col(|ui| {
                    ui.add(egui::Label::new(RichText::new(&r.name).color(p.text)).truncate());
                    if let Some(sub) = &r.sub {
                        ui::faint(ui, sub);
                    }
                });
                row.col(|ui| right(ui, |ui| {
                    ui.label(theme::mono(fmt::int(r.agg.sessions)).color(p.text_muted));
                }));
                row.col(|ui| right(ui, |ui| {
                    ui.label(theme::mono(fmt::int(r.agg.orders)).color(if r.agg.orders > 0 { p.accent } else { p.text_faint }));
                }));
                row.col(|ui| right(ui, |ui| {
                    ui.label(theme::mono(revenue_text(&r.agg)).color(p.text));
                }));
                row.col(|ui| right(ui, |ui| {
                    ui.label(theme::mono(conversion_text(&r.agg)).color(p.text_muted));
                }));
            });
        });
}

fn page_label(page: &str) -> String {
    if page == "/" { "/ (Strona główna)".into() } else { page.to_string() }
}

/// Tabela „pozycja / liczba / udział” z paskiem.
#[allow(clippy::too_many_arguments)]
fn share_table(ui: &mut Ui, id: &str, first: &str, count_label: &str, rows: &[(String, i64)], total: i64, mono: bool, color: egui::Color32) {
    let p = pal(ui);
    if rows.is_empty() {
        ui::faint(ui, "Brak danych");
        return;
    }
    let max = rows.iter().map(|r| r.1).max().unwrap_or(1).max(1);
    ui::table(ui, id).id_salt(id)
        .column(Column::remainder().at_least(120.0))
        .column(Column::exact(70.0))
        .column(Column::exact(150.0))
        .header(ui::HEADER_HEIGHT, |mut h| {
            h.col(|ui| ui::th(ui, first));
            h.col(|ui| right(ui, |ui| ui::th(ui, count_label)));
            h.col(|ui| ui::th(ui, "Udział"));
        })
        .body(|body| {
            body.rows(ui::ROW_HEIGHT, rows.len(), |mut row| {
                let (name, n) = &rows[row.index()];
                row.col(|ui| {
                    let t = if mono { theme::mono(name).color(p.text) } else { RichText::new(name).color(p.text) };
                    ui.add(egui::Label::new(t).truncate()).on_hover_text(name);
                });
                row.col(|ui| right(ui, |ui| {
                    ui.label(theme::mono(fmt::int(*n)).color(p.text));
                }));
                row.col(|ui| {
                    ui.label(theme::mono(format!("{:>3}%", pct(*n, total))).color(p.text_muted));
                    bar(ui, *n as f32 / max as f32, color);
                });
            });
        });
}

fn funnel_label(page: &str) -> String {
    match page {
        "/" => "Strona główna".into(),
        "/koszyk" => "Koszyk".into(),
        "/auth/signin" => "Logowanie".into(),
        "/panel" => "Panel klienta".into(),
        other => other.to_string(),
    }
}

fn funnel_table(ui: &mut Ui, steps: &[FunnelStep]) {
    let p = pal(ui);
    if steps.is_empty() {
        ui::faint(ui, "Brak danych");
        return;
    }
    let base = steps.first().map(|s| s.unique).unwrap_or(0);
    ui::table(ui, "funnel").id_salt("funnel")
        .column(Column::remainder().at_least(110.0))
        .column(Column::exact(90.0))
        .column(Column::exact(90.0))
        .column(Column::exact(190.0))
        .header(ui::HEADER_HEIGHT, |mut h| {
            h.col(|ui| ui::th(ui, "Strona"));
            h.col(|ui| right(ui, |ui| ui::th(ui, "Unikalni")));
            h.col(|ui| right(ui, |ui| ui::th(ui, "Odsłony")));
            h.col(|ui| ui::th(ui, "% odwiedzających stronę główną"));
        })
        .body(|body| {
            body.rows(ui::ROW_HEIGHT, steps.len(), |mut row| {
                let s = &steps[row.index()];
                row.col(|ui| {
                    ui.label(RichText::new(funnel_label(&s.page)).color(p.text));
                });
                row.col(|ui| right(ui, |ui| {
                    ui.label(theme::mono(fmt::int(s.unique)).color(p.text));
                }));
                row.col(|ui| right(ui, |ui| {
                    ui.label(theme::mono(fmt::int(s.views)).color(p.text_muted));
                }));
                row.col(|ui| {
                    if base > 0 {
                        ui.label(theme::mono(format!("{:>3}%", pct(s.unique, base))).color(p.text_muted));
                        bar(ui, (s.unique as f32 / base as f32).max(0.02), p.accent);
                    } else {
                        ui.label(RichText::new("—").color(p.text_faint));
                    }
                });
            });
        });
}

// --- urządzenia i wykresy -----------------------------------------------------------------------------------

fn devices_view(ui: &mut Ui, dv: &Devices) {
    let p = pal(ui);
    let total = dv.desktop + dv.mobile;
    if total <= 0 {
        ui::faint(ui, "Brak danych");
        return;
    }
    let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 28.0), Sense::hover());
    let split = rect.left() + rect.width() * (dv.desktop as f32 / total as f32);
    let left = egui::Rect::from_min_max(rect.min, egui::pos2(split, rect.max.y));
    let right_r = egui::Rect::from_min_max(egui::pos2(split, rect.min.y), rect.max);
    ui.painter().rect_filled(left, egui::CornerRadius { nw: 6, sw: 6, ne: 0, se: 0 }, p.accent);
    ui.painter().rect_filled(right_r, egui::CornerRadius { nw: 0, sw: 0, ne: 6, se: 6 }, p.info);
    ui.horizontal(|ui| {
        legend_dot(ui, p.accent, &format!("Komputer — {} ({}%)", fmt::int(dv.desktop), pct(dv.desktop, total)));
        ui.add_space(12.0);
        legend_dot(ui, p.info, &format!("Telefon — {} ({}%)", fmt::int(dv.mobile), pct(dv.mobile, total)));
    });
}

fn hover_x(hp: &HoverPosition<'_>) -> f64 {
    match hp {
        HoverPosition::NearDataPoint { position, .. } => position.x,
        HoverPosition::Elsewhere { position } => position.x,
    }
}

fn daily_chart(ui: &mut Ui, daily: &[Day]) {
    let p = pal(ui);
    if daily.is_empty() {
        ui::faint(ui, "Brak danych");
        return;
    }
    let days: Vec<String> = daily.iter().map(|d| d.date.clone()).collect();
    let views: Vec<[f64; 2]> = daily.iter().enumerate().map(|(i, d)| [i as f64, d.views as f64]).collect();
    let uniq: Vec<[f64; 2]> = daily.iter().enumerate().map(|(i, d)| [i as f64, d.unique as f64]).collect();
    let rows = daily.to_vec();
    let pl = date_axis(int_y_axis(plot(ui, "an_daily", 260.0), "wejść"), &days).label_formatter(move |hp| {
        let d = rows.get(nearest(hover_x(hp), rows.len()))?;
        Some(format!("{}\nWyświetlenia: {}\nUnikalni: {}", common::full_day(&d.date), d.views, d.unique))
    });
    pl.show(ui, |pu| {
        pu.line(Line::new("Wyświetlenia", PlotPoints::new(views)).color(p.accent).width(2.5).fill(0.0).fill_alpha(0.10));
        pu.line(Line::new("Unikalni odwiedzający", PlotPoints::new(uniq)).color(p.success).width(2.0));
    });
}

fn hourly_chart(ui: &mut Ui, hourly: &[Hour]) {
    let p = pal(ui);
    if hourly.is_empty() {
        ui::faint(ui, "Brak danych");
        return;
    }
    let bars: Vec<Bar> = hourly.iter().map(|h| Bar::new(h.hour as f64, h.count as f64).fill(p.accent)).collect();
    let rows = hourly.to_vec();
    let pl = int_y_axis(plot(ui, "an_hourly", 170.0), "wejść")
        .x_grid_spacer(|_input: GridInput| (0..24).step_by(3).map(|h| GridMark { value: h as f64, step_size: 3.0 }).collect())
        .x_axis_formatter(|mark: GridMark, _r: &RangeInclusive<f64>| {
            if (mark.value - mark.value.round()).abs() > 0.01 { String::new() } else { format!("{}:00", mark.value.round() as i64) }
        })
        .x_axis_label("Godzina")
        .label_formatter(move |hp| {
            let h = rows.get(nearest(hover_x(hp), rows.len()))?;
            Some(format!("{}:00–{}:59\n{} wejść", h.hour, h.hour, h.count))
        });
    pl.show(ui, |pu| {
        pu.bar_chart(BarChart::new("Wejścia", bars).color(p.accent).width(0.7));
    });
    if let Some(peak) = hourly.iter().max_by_key(|h| h.count) {
        ui::faint(ui, format!("Szczyt: {}:00 ({} wejść)", peak.hour, fmt::int(peak.count)));
    }
}

// --- generator UTM ---------------------------------------------------------------------------------------------

const UTM_PRESETS: [(&str, &str, &str); 6] = [
    ("TikTok", "tiktok", "social"),
    ("Instagram", "instagram", "social"),
    ("YouTube", "youtube", "video"),
    ("Facebook", "facebook", "social"),
    ("Newsletter", "newsletter", "email"),
    ("Reklama Google", "google", "cpc"),
];

struct UtmBuilder {
    url: String,
    source: String,
    medium: String,
    campaign: String,
}

impl Default for UtmBuilder {
    fn default() -> Self {
        Self { url: "https://kalkmate.pl/".into(), source: "tiktok".into(), medium: "social".into(), campaign: String::new() }
    }
}

/// Jak w WWW: małe litery, bez polskich znaków, wszystko poza a-z0-9 -> „-”.
fn slug(v: &str) -> String {
    let mut out = String::new();
    let mut last_dash = true;
    for ch in v.trim().to_lowercase().chars() {
        let c = match ch {
            'ą' => 'a',
            'ć' => 'c',
            'ę' => 'e',
            'ł' => 'l',
            'ń' => 'n',
            'ó' => 'o',
            'ś' => 's',
            'ź' | 'ż' => 'z',
            other => other,
        };
        if c.is_ascii_alphanumeric() {
            out.push(c);
            last_dash = false;
        } else if !last_dash {
            out.push('-');
            last_dash = true;
        }
    }
    out.trim_matches('-').to_string()
}

impl UtmBuilder {
    fn link(&self) -> Option<String> {
        let mut u = url::Url::parse(self.url.trim()).ok()?;
        let mut pairs: Vec<(String, String)> = u.query_pairs().into_owned().collect();
        for (key, value) in [("utm_source", slug(&self.source)), ("utm_medium", slug(&self.medium)), ("utm_campaign", slug(&self.campaign))] {
            if value.is_empty() {
                continue;
            }
            if let Some(pos) = pairs.iter().position(|(k, _)| k == key) {
                pairs[pos].1 = value;
                let mut seen = false;
                pairs.retain(|(k, _)| {
                    if k == key {
                        let keep = !seen;
                        seen = true;
                        keep
                    } else {
                        true
                    }
                });
            } else {
                pairs.push((key.to_string(), value));
            }
        }
        if pairs.is_empty() {
            u.set_query(None);
        } else {
            u.query_pairs_mut().clear().extend_pairs(&pairs);
        }
        Some(u.to_string())
    }

    fn ui(&mut self, ui: &mut Ui, cx: &mut Ctx) {
        let p = pal(ui);
        let link = self.link();
        let mut copy = false;
        ui::section(ui, "Generator linków z UTM", |_| {}, |ui| {
            ui::muted(ui, "Wklejaj taki link w bio, opisy filmów i posty — wtedy w tabelach obok zobaczysz, ile z niego było wejść i zamówień.");
            let mut current = UTM_PRESETS.iter().position(|(_, s, m)| *s == self.source && *m == self.medium).unwrap_or(usize::MAX);
            let opts: Vec<(usize, &str)> = UTM_PRESETS.iter().enumerate().map(|(i, (l, _, _))| (i, *l)).collect();
            ui.horizontal_wrapped(|ui| {
                if ui::tabs(ui, &mut current, &opts) {
                    let (_, s, m) = UTM_PRESETS[current];
                    self.source = s.into();
                    self.medium = m.into();
                }
            });
            ui::columns(ui, 2, |c| {
                ui::field(&mut c[0], "Adres strony", |ui| {
                    ui.add(egui::TextEdit::singleline(&mut self.url).desired_width(f32::INFINITY));
                });
                ui::field(&mut c[1], "Kampania (utm_campaign)", |ui| {
                    ui.add(egui::TextEdit::singleline(&mut self.campaign).desired_width(f32::INFINITY).hint_text("np. film-promo-pazdziernik"));
                });
            });
            ui::columns(ui, 2, |c| {
                ui::field(&mut c[0], "Źródło (utm_source)", |ui| {
                    ui.add(egui::TextEdit::singleline(&mut self.source).desired_width(f32::INFINITY));
                });
                ui::field(&mut c[1], "Medium (utm_medium)", |ui| {
                    ui.add(egui::TextEdit::singleline(&mut self.medium).desired_width(f32::INFINITY));
                });
            });
            match &link {
                Some(l) => {
                    ui.add(egui::Label::new(theme::mono(l).color(p.accent)).wrap());
                }
                None => {
                    ui::callout(ui, Tone::Warning, "Nieprawidłowy adres strony (podaj pełny adres, np. https://kalkmate.pl/).");
                }
            }
            if ui.add_enabled_ui(link.is_some(), |ui| ui::button_primary(ui, icons::COPY, "Kopiuj link")).inner.clicked() {
                copy = true;
            }
        });
        if copy
            && let Some(l) = link {
                ui.ctx().copy_text(l);
                cx.toasts.success("Skopiowano link z UTM");
            }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utm_link() {
        let mut b = UtmBuilder { campaign: "Film Promo Październik".into(), ..Default::default() };
        assert_eq!(b.link().unwrap(), "https://kalkmate.pl/?utm_source=tiktok&utm_medium=social&utm_campaign=film-promo-pazdziernik");
        b.url = "https://kalkmate.pl/?a=1&utm_source=x".into();
        assert_eq!(b.link().unwrap(), "https://kalkmate.pl/?a=1&utm_source=tiktok&utm_medium=social&utm_campaign=film-promo-pazdziernik");
        b.url = "nie adres".into();
        assert!(b.link().is_none());
    }
}
