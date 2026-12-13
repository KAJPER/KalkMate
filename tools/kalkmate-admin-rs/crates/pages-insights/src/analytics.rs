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

            if let Some(err) = self.data.error().map(str::to_string) {
                if self.data.data().is_none() && ui::error_retry(ui, &err) {
                    refresh = true;
                }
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
                let (left, right) = c.split_at_mut(1);
                let _ = right;
                ui::section(&mut left[0], "Typy urządzeń", |_| {}, |ui| {});
            });
        });

        if refresh || days_changed {
            self.data.invalidate();
            self.refresh.reset();
        }
    }
}
