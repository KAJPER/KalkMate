//! Tokeny z pudełka: po udanym programowaniu sztuki z zamówienia serwer wiąże licencję
//! z MAC kalkulatora (`POST /api/admin/orders/<id>/box-license`), a klient dostaje tokeny
//! sam przy przypięciu kalkulatora do konta.
//!
//! Bez dodatkowej czynności: licencję tworzy serwer i kartki się nie wkłada. Kto chce włożyć
//! kartkę, wpisuje jej kod — wtedy to on jest powiązany i nie da się odebrać tokenów dwa razy.
//!
//! Nieudane powiązania zostają na liście (z „Ponów”) także po następnym urządzeniu —
//! PROD_REL nie da się przeprogramować, żeby spróbować jeszcze raz.

use kalkmate_core::egui;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::{enc, icons, ui, Action, Api, ApiError, Tone};

use crate::order_pick::Source;

#[derive(Clone, PartialEq, Debug)]
enum State {
    Saving,
    /// Powiązano; `true` = kod utworzony automatycznie (bez kartki).
    Linked(bool),
    /// Serwer świadomie nic nie powiązał (wypożyczenie, tokeny już odebrane).
    Skipped(String),
    Unlinked,
    Failed(String),
}

struct Job {
    label: String,
    order_id: String,
    unit: usize,
    mac: String,
    /// Kod przepisany z kartki (wrażliwy — nie logować).
    card: String,
    state: State,
    action: Action<State>,
}

#[derive(Default)]
pub struct BoxLinks {
    jobs: Vec<Job>,
}

fn path(order_id: &str) -> String {
    format!("/api/admin/orders/{}/box-license", enc(order_id))
}

/// Odpowiedź serwera → stan. Nieznany kształt = błąd, nigdy „powiązano”.
fn parse_state(v: &Value) -> Result<State, ApiError> {
    match v.get("linked").and_then(Value::as_bool) {
        Some(true) => Ok(State::Linked(v.pointer("/link/auto").and_then(Value::as_bool).unwrap_or(false))),
        Some(false) => Ok(State::Skipped(v.get("message").and_then(Value::as_str).unwrap_or("Licencji nie powiązano.").to_string())),
        None => Err(ApiError::Decode("brak pola linked".into())),
    }
}

fn body(mac: &str, unit: usize, card: &str) -> Value {
    let mut b = json!({ "deviceId": mac, "unit": unit });
    let card = card.trim();
    if !card.is_empty() {
        b["code"] = json!(card);
    }
    b
}

impl Job {
    fn link(&mut self, ctx: &egui::Context, api: &Api) {
        self.state = State::Saving;
        let (api, path, body) = (api.clone(), path(&self.order_id), body(&self.mac, self.unit, &self.card));
        self.action.start(ctx, move || parse_state(&api.post::<Value, _>(&path, &body)?));
    }

    fn unlink(&mut self, ctx: &egui::Context, api: &Api) {
        self.state = State::Saving;
        let (api, path) = (api.clone(), format!("{}?unit={}", path(&self.order_id), self.unit));
        self.action.start(ctx, move || api.delete::<Value>(&path).map(|_| State::Unlinked));
    }
}

impl BoxLinks {
    pub fn start(&mut self, ctx: &egui::Context, api: &Api, source: &Source, mac: &str) {
        // Zostają tylko sprawy do załatwienia; ta sama sztuka = nowa próba zamiast starej.
        self.jobs.retain(|j| matches!(j.state, State::Saving | State::Failed(_)) && !(j.order_id == source.order_id && j.unit == source.unit));
        let mut job = Job {
            label: format!("{} · {mac}", source.label()),
            order_id: source.order_id.clone(),
            unit: source.unit,
            mac: mac.to_string(),
            card: String::new(),
            state: State::Saving,
            action: Action::default(),
        };
        job.link(ctx, api);
        self.jobs.push(job);
    }

    /// Odbiera wyniki; zwraca powiadomienia o błędach.
    pub fn poll(&mut self) -> Vec<(Tone, String)> {
        let mut out = Vec::new();
        for j in &mut self.jobs {
            if let Some(res) = j.action.poll() {
                j.state = res.unwrap_or_else(|e| {
                    out.push((Tone::Danger, format!("Tokeny z pudełka nie są powiązane ({}): {e}", j.label)));
                    State::Failed(e.to_string())
                });
            }
        }
        out
    }

    pub fn show(&mut self, ui: &mut egui::Ui, api: Option<&Api>) {
        let ctx = ui.ctx().clone();
        for (i, j) in self.jobs.iter_mut().enumerate() {
            ui.push_id(("box_link", i), |ui| {
                match &j.state {
                    State::Saving => ui::spinner_row(ui, "Wiążę tokeny z pudełka z kalkulatorem…"),
                    State::Linked(true) => ui::callout(
                        ui,
                        Tone::Success,
                        &format!("Tokeny dodadzą się same po przypięciu kalkulatora ({}). NIE wkładaj kartki z kodem — albo wpisz jej kod poniżej.", j.label),
                    ),
                    State::Linked(false) => ui::callout(
                        ui,
                        Tone::Success,
                        &format!("Kod z kartki powiązany ({}). Tokeny dodadzą się same po przypięciu — włóż TĘ kartkę do pudełka.", j.label),
                    ),
                    State::Skipped(m) => ui::callout(ui, Tone::Info, &format!("{m} ({})", j.label)),
                    State::Unlinked => ui::callout(ui, Tone::Warning, &format!("Powiązanie cofnięte ({}) — tokeny nie dodadzą się same.", j.label)),
                    State::Failed(e) => ui::callout(ui, Tone::Warning, &format!("Tokeny z pudełka NIE są powiązane ({}): {e}", j.label)),
                }
                let Some(api) = api else { return };
                if matches!(j.state, State::Saving | State::Skipped(_)) {
                    return;
                }
                ui.horizontal(|ui| {
                    ui::search(ui, &mut j.card, "Kod z kartki (tylko gdy ją wkładasz)", 280.0);
                    let linked = matches!(j.state, State::Linked(_));
                    let text = if j.card.trim().is_empty() { "Ponów powiązanie" } else { "Przypisz kod z kartki" };
                    let needed = !linked || !j.card.trim().is_empty();
                    if needed && ui::button(ui, icons::LINK, text).clicked() {
                        j.link(&ctx, api);
                    } else if linked && ui::button_ghost(ui, icons::X, "Cofnij powiązanie").clicked() {
                        j.unlink(&ctx, api);
                    }
                });
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_has_code_only_from_card() {
        assert_eq!(body("AABBCCDDEEFF", 1, "  "), json!({"deviceId": "AABBCCDDEEFF", "unit": 1}));
        assert_eq!(body("AABBCCDDEEFF", 0, " ABCD EFGH ")["code"], "ABCD EFGH");
        assert_eq!(path("a/b"), format!("/api/admin/orders/{}/box-license", enc("a/b")));
    }

    #[test]
    fn unknown_reply_is_never_linked() {
        assert_eq!(parse_state(&json!({"linked": true, "link": {"auto": true}})).unwrap(), State::Linked(true));
        assert_eq!(parse_state(&json!({"linked": true, "link": {"auto": false}})).unwrap(), State::Linked(false));
        assert_eq!(parse_state(&json!({"linked": false, "message": "Wypożyczenie"})).unwrap(), State::Skipped("Wypożyczenie".into()));
        assert!(parse_state(&json!({"ok": true})).is_err());
    }
}
