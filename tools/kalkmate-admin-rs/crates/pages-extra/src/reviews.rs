//! Opinie klientów — odpowiednik `/admin/opinie` w panelu WWW (website/src/app/admin/opinie).
//!
//! API: `GET /api/admin/reviews` (do moderacji + historia + statystyki) oraz
//! `PATCH /api/admin/reviews?id=…` z `{status: "approved" | "rejected"}` oraz
//! `POST /api/admin/reviews` z `{id, action: "resend"}` — ponowna prośba o opinię, gdy problem
//! klienta jest już załatwiony (nowy link + mail „zajęliśmy się zgłoszeniem”; opinia wraca do
//! „czeka na odpowiedź”). Opinie powstają wyłącznie z linku od klienta — tu się ich nie tworzy ani nie edytuje.

use kalkmate_core::egui::{self, RichText};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{enc, fmt, icons, ui, Action, ApiError, Ctx, Page, Remote, Tone};

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Review {
    id: String,
    order_id: String,
    order_number: Option<String>,
    email: String,
    name: String,
    rating: Option<u8>,
    text: Option<String>,
    lang: String,
    status: String,
    requested_at: Value,
    submitted_at: Value,
    moderated_at: Value,
    resend_count: i64,
    resent_at: Value,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default, rename_all = "camelCase")]
struct Stats {
    requested: i64,
    responded: i64,
    response_rate: f64,
    avg_rating: Option<f64>,
    approved: i64,
    avg_approved_rating: Option<f64>,
}

#[derive(Deserialize, Clone, Default)]
#[serde(crate = "kalkmate_core::serde", default)]
struct ReviewsData {
    pending: Vec<Review>,
    history: Vec<Review>,
    /// Ponowione prośby czekające na odpowiedź (starszy serwer: brak pola = pusto).
    resent: Vec<Review>,
    stats: Stats,
}

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum HistoryFilter {
    #[default]
    All,
    Approved,
    Rejected,
}

/// Wynik moderacji: (nazwa autora, czy zatwierdzono).
type Moderated = (String, bool);

#[derive(Default)]
pub struct ReviewsPage {
    data: Remote<ReviewsData>,
    filter: HistoryFilter,
    moderate: Action<Moderated>,
    /// Id opinii, której zapis trwa (blokuje jej przyciski).
    busy: Option<String>,
    /// Ponowna prośba o opinię: potwierdzenie + wysyłka (wynik = adres e-mail).
    confirm: ui::Confirm,
    confirm_review: Option<Review>,
    resend: Action<String>,
}

enum Decision {
    Approve,
    Reject,
    Resend,
}

impl ReviewsPage {
    fn drive(&mut self, ctx: &egui::Context, cx: &mut Ctx) {
        if self.data.needs_load() {
            let api = cx.api.clone();
            self.data.request(ctx, move || api.get::<ReviewsData>("/api/admin/reviews"));
        }
        if let Some(err) = self.data.poll_error() {
            cx.toasts.error(format!("Nie udało się pobrać opinii: {err}"));
        }
        if let Some(res) = self.moderate.poll() {
            self.busy = None;
            match res {
                Ok((name, true)) => cx.toasts.success(format!("Opublikowano opinię: {name}")),
                Ok((name, false)) => cx.toasts.success(format!("Odrzucono opinię: {name}")),
                Err(e) => cx.toasts.error(format!("Nie udało się zapisać: {e}")),
            }
            // jak w WWW: po każdej próbie odświeżamy listę
            self.data.invalidate();
        }
        if let Some(res) = self.resend.poll() {
            self.busy = None;
            match res {
                Ok(email) => cx.toasts.success(format!("Wysłano ponownie prośbę o opinię do {email}")),
                Err(e) => cx.toasts.error(format!("Nie wysłano prośby: {e}")),
            }
            self.data.invalidate();
        }
    }

    fn ask_resend(&mut self, r: &Review) {
        let text = format!(
            "Do {} pójdzie nowa prośba o opinię („zajęliśmy się Twoim zgłoszeniem — zaktualizujesz opinię?”).\n\n\
             Obecna opinia zniknie z moderacji i ze statystyk do czasu odpowiedzi, a stary link przestanie działać. \
             Użyj, gdy problem klienta jest już załatwiony.",
            r.email
        );
        self.confirm.open("Wysłać ponownie prośbę o opinię?", &text, "Wyślij prośbę", false, r.id.clone());
        self.confirm_review = Some(r.clone());
    }

    fn start_resend(&mut self, ctx: &egui::Context, cx: &Ctx, r: &Review) {
        let id = r.id.clone();
        self.busy = Some(id.clone());
        let api = cx.api.clone();
        self.resend.start(ctx, move || {
            let v: Value = api.post("/api/admin/reviews", &json!({ "id": id, "action": "resend" }))?;
            if v.get("ok").and_then(Value::as_bool) != Some(true) {
                let message = v.get("error").and_then(Value::as_str).unwrap_or("Błąd serwera").to_string();
                return Err(ApiError::Http { status: 200, message });
            }
            Ok(v.get("email").and_then(Value::as_str).unwrap_or_default().to_string())
        });
    }

    fn start(&mut self, ctx: &egui::Context, cx: &Ctx, r: &Review, decision: Decision) {
        let approve = matches!(decision, Decision::Approve);
        let (id, name) = (r.id.clone(), if r.name.is_empty() { r.email.clone() } else { r.name.clone() });
        self.busy = Some(id.clone());
        let api = cx.api.clone();
        self.moderate.start(ctx, move || {
            let body = json!({ "status": if approve { "approved" } else { "rejected" } });
            let v: Value = api.patch(&format!("/api/admin/reviews?id={}", enc(&id)), &body)?;
            if v.get("ok").and_then(Value::as_bool) == Some(false) {
                let message = v.get("error").and_then(Value::as_str).unwrap_or("Błąd serwera").to_string();
                return Err(ApiError::Http { status: 200, message });
            }
            Ok((name, approve))
        });
    }
}

/// Pięć gwiazdek rysowanych jako wypełnione wielokąty (czcionka ikon ma tylko kontury).
fn stars(ui: &mut egui::Ui, rating: Option<u8>) {
    let p = pal(ui);
    let r = rating.unwrap_or(0).min(5) as usize;
    let (size, gap) = (15.0_f32, 2.0_f32);
    let (rect, resp) = ui.allocate_exact_size(egui::vec2(5.0 * size + 4.0 * gap, size), egui::Sense::hover());
    resp.on_hover_text(format!("{r} z 5"));
    if !ui.is_rect_visible(rect) {
        return;
    }
    for i in 0..5 {
        let c = egui::pos2(rect.min.x + i as f32 * (size + gap) + size / 2.0, rect.center().y + 0.5);
        let outer = size / 2.0;
        let inner = outer * 0.42;
        let pts: Vec<egui::Pos2> = (0..10)
            .map(|k| {
                let rad = if k % 2 == 0 { outer } else { inner };
                let ang = -std::f32::consts::FRAC_PI_2 + k as f32 * std::f32::consts::PI / 5.0;
                c + egui::vec2(ang.cos(), ang.sin()) * rad
            })
            .collect();
        let color = if i < r { p.warning } else { p.border_strong };
        // gwiazda jest wklęsła, a egui wypełnia tylko wypukłe — składamy ją z pięciokąta i 5 trójkątów
        let inner_ring: Vec<egui::Pos2> = (0..5).map(|k| pts[2 * k + 1]).collect();
        ui.painter().add(egui::Shape::convex_polygon(inner_ring, color, egui::Stroke::NONE));
        for k in 0..5 {
            let tri = vec![pts[(2 * k + 9) % 10], pts[2 * k], pts[2 * k + 1]];
            ui.painter().add(egui::Shape::convex_polygon(tri, color, egui::Stroke::NONE));
        }
    }
}

fn dt(v: &Value) -> String {
    fmt::datetime(v)
}

fn stat_tiles(ui: &mut egui::Ui, s: &Stats) {
    ui::columns(ui, 4, |cols| {
        ui::stat(&mut cols[0], "Wysłane prośby", &fmt::int(s.requested), "po dostawie, 5–14 dni", Tone::Neutral);
        ui::stat(
            &mut cols[1],
            "Odpowiedzi",
            &format!("{:.0}%", s.response_rate * 100.0),
            &format!("{} z {}", s.responded, s.requested),
            Tone::Neutral,
        );
        ui::stat(
            &mut cols[2],
            "Średnia ocena",
            &s.avg_rating.map(|a| format!("{a:.2}")).unwrap_or_else(|| "—".into()),
            "ze wszystkich odpowiedzi",
            Tone::Neutral,
        );
        let hint = match s.avg_approved_rating {
            Some(a) => format!("śr. {a:.2} · JSON-LD od 5 opinii"),
            None => "JSON-LD od 5 opinii".into(),
        };
        ui::stat(&mut cols[3], "Opublikowane", &fmt::int(s.approved), &hint, Tone::Success);
    });
}

impl ReviewsPage {
    /// Jedna opinia. Zwraca klikniętą decyzję.
    fn review_row(&self, ui: &mut egui::Ui, r: &Review, in_history: bool) -> Option<Decision> {
        let p = pal(ui);
        let mut decision = None;
        let busy = self.busy.as_deref() == Some(r.id.as_str());
        ui.horizontal_top(|ui| {
            let actions_w = 190.0;
            let text_w = (ui.available_width() - actions_w - ui.spacing().item_spacing.x).max(240.0);
            ui.vertical(|ui| {
                ui.set_width(text_w);
                ui.spacing_mut().item_spacing.y = 6.0;
                ui.horizontal_wrapped(|ui| {
                    stars(ui, r.rating);
                    ui.spacing_mut().item_spacing.x = 8.0;
                    ui.label(theme::strong(if r.name.is_empty() { "—" } else { &r.name }).color(p.text));
                    ui::badge(ui, &r.lang.to_uppercase(), Tone::Neutral);
                    match r.status.as_str() {
                        "approved" => {
                            ui::badge(ui, "Opublikowana", Tone::Success);
                        }
                        "rejected" => {
                            ui::badge(ui, "Odrzucona", Tone::Danger);
                        }
                        _ => {}
                    }
                });
                match r.text.as_deref().map(str::trim).filter(|t| !t.is_empty()) {
                    Some(t) => {
                        ui.add(egui::Label::new(RichText::new(t).color(p.text)).wrap());
                    }
                    None => {
                        ui.label(RichText::new("(sama ocena, bez treści)").italics().color(p.text_faint));
                    }
                }
                ui.horizontal_wrapped(|ui| {
                    ui.spacing_mut().item_spacing.x = 12.0;
                    ui.label(theme::small("Zamówienie").color(p.text_faint));
                    let order = r.order_number.clone().unwrap_or_else(|| r.order_id.clone());
                    ui.label(theme::mono(order).color(p.text_muted));
                    ui::faint(ui, format!("· {}", r.email));
                    ui::faint(ui, format!("· prośba: {}", dt(&r.requested_at)));
                    ui::faint(ui, format!("· opinia: {}", dt(&r.submitted_at)));
                    if !r.moderated_at.is_null() {
                        ui::faint(ui, format!("· decyzja: {}", dt(&r.moderated_at)));
                    }
                    if r.resend_count > 0 {
                        ui::faint(ui, format!("· ponowiono {}× ({})", r.resend_count, dt(&r.resent_at)));
                    }
                });
            });
            ui.vertical(|ui| {
                ui.set_width(actions_w);
                ui.add_enabled_ui(!busy && !self.moderate.is_running() && !self.resend.is_running(), |ui| {
                    ui.horizontal_wrapped(|ui| {
                        if (!in_history || r.status != "approved") && ui::button_primary(ui, icons::CHECK, "Zatwierdź").clicked() {
                            decision = Some(Decision::Approve);
                        }
                        if !in_history || r.status == "approved" {
                            let label = if in_history { "Ukryj (odrzuć)" } else { "Odrzuć" };
                            if ui::button_danger(ui, icons::X, label).clicked() {
                                decision = Some(Decision::Reject);
                            }
                        }
                        // problem klienta załatwiony → nowa prośba (opublikowanej nie cofamy)
                        if r.status != "approved"
                            && ui::button(ui, icons::PAPER_PLANE_TILT, "Wyślij ponownie")
                                .on_hover_text("Nowa prośba o opinię, gdy problem klienta jest już załatwiony")
                                .clicked()
                        {
                            decision = Some(Decision::Resend);
                        }
                    });
                });
                if busy {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });
        });
        decision
    }
}

impl Page for ReviewsPage {
    fn on_enter(&mut self, _route: &kalkmate_core::Route) {
        self.data.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let ctx = ui.ctx().clone();
        self.drive(&ctx, cx);

        let mut chosen: Option<(Review, Decision)> = None;
        let mut filter = self.filter;
        let mut refresh = false;
        ui::page(ui, |ui| {
            ui::page_header(
                ui,
                "Opinie klientów",
                "Zweryfikowane zakupy: prośba wysyłana 5–14 dni po dostawie. Na stronie pojawiają się tylko zatwierdzone.",
                |ui| {
                    if ui::button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                        refresh = true;
                    }
                },
            );

            if let Some(err) = self.data.error().map(str::to_string)
                && self.data.data().is_none()
            {
                if ui::error_retry(ui, &err) {
                    refresh = true;
                }
                return;
            }
            let loading = self.data.is_loading();
            let Some(d) = self.data.data().cloned() else {
                ui::spinner_row(ui, "Ładowanie opinii…");
                return;
            };
            if let Some(err) = self.data.error() {
                ui::callout(ui, Tone::Danger, &format!("Odświeżanie nie powiodło się: {err}"));
            }

            stat_tiles(ui, &d.stats);

            ui::section(
                ui,
                &format!("Do moderacji ({})", d.pending.len()),
                |ui| {
                    if loading {
                        ui.add(egui::Spinner::new().size(14.0));
                    }
                },
                |ui| {
                    if d.pending.is_empty() {
                        ui::empty(ui, icons::SEAL_CHECK, "Brak opinii czekających na moderację", "");
                    }
                    for (i, r) in d.pending.iter().enumerate() {
                        if i > 0 {
                            ui::divider(ui);
                        }
                        if let Some(dec) = self.review_row(ui, r, false) {
                            chosen = Some((r.clone(), dec));
                        }
                    }
                },
            );

            if !d.resent.is_empty() {
                ui::section(
                    ui,
                    &format!("Ponowione prośby — czekają na odpowiedź ({})", d.resent.len()),
                    |_| {},
                    |ui| {
                        let p = pal(ui);
                        for (i, r) in d.resent.iter().enumerate() {
                            if i > 0 {
                                ui::divider(ui);
                            }
                            ui.horizontal_wrapped(|ui| {
                                ui.spacing_mut().item_spacing.x = 10.0;
                                stars(ui, r.rating);
                                ui.label(theme::strong(if r.name.is_empty() { "—" } else { &r.name }).color(p.text));
                                ui::badge(ui, &r.lang.to_uppercase(), Tone::Neutral);
                                let order = r.order_number.clone().unwrap_or_else(|| r.order_id.clone());
                                ui.label(theme::mono(order).color(p.text_muted));
                                ui::faint(ui, format!("· {}", r.email));
                                ui::faint(ui, format!("· wysłano: {} ({}×)", dt(&r.resent_at), r.resend_count));
                            });
                        }
                    },
                );
            }

            let shown: Vec<&Review> = d
                .history
                .iter()
                .filter(|r| match filter {
                    HistoryFilter::All => true,
                    HistoryFilter::Approved => r.status == "approved",
                    HistoryFilter::Rejected => r.status == "rejected",
                })
                .collect();
            ui::section(
                ui,
                &format!("Historia ({})", d.history.len()),
                |ui| {
                    ui::tabs(
                        ui,
                        &mut filter,
                        &[(HistoryFilter::Rejected, "Odrzucone"), (HistoryFilter::Approved, "Zatwierdzone"), (HistoryFilter::All, "Wszystkie")],
                    );
                },
                |ui| {
                    if shown.is_empty() {
                        ui::empty(ui, icons::STAR, "Brak", "");
                    }
                    for (i, r) in shown.iter().enumerate() {
                        if i > 0 {
                            ui::divider(ui);
                        }
                        if let Some(dec) = self.review_row(ui, r, true) {
                            chosen = Some(((*r).clone(), dec));
                        }
                    }
                },
            );
        });

        self.filter = filter;
        if refresh {
            self.data.invalidate();
        }
        if let Some((r, dec)) = chosen {
            match dec {
                Decision::Resend => self.ask_resend(&r),
                dec => self.start(&ctx, cx, &r, dec),
            }
        }
        if self.confirm.show(&ctx) == Some(true)
            && let Some(r) = self.confirm_review.take()
            && r.id == self.confirm.tag
        {
            self.start_resend(&ctx, cx, &r);
        }
    }
}
