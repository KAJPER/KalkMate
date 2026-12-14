//! Praca w tle bez blokowania interfejsu.
//!
//! Wzorzec użycia na stronie:
//! ```ignore
//! struct Page { orders: Remote<Vec<Order>> }
//! fn ui(&mut self, ui: &mut Ui, cx: &mut Ctx) {
//!     if self.orders.needs_load() {
//!         let api = cx.api.clone();
//!         self.orders.request(ui.ctx(), move || api.get("/api/admin/orders"));
//!     }
//!     if let Some(err) = self.orders.poll_error() { cx.toasts.error(err); }
//!     match self.orders.data() { … }
//! }
//! ```
//! Wynik przychodzi kanałem; po zakończeniu wątek prosi egui o odrysowanie.

use std::sync::mpsc::{self, Receiver, TryRecvError};
use std::time::Instant;

use crate::api::ApiError;

/// Jednorazowe zadanie w wątku tła.
pub struct Task<T> {
    rx: Receiver<T>,
}

pub fn spawn<T: Send + 'static>(ctx: &egui::Context, f: impl FnOnce() -> T + Send + 'static) -> Task<T> {
    let (tx, rx) = mpsc::channel();
    let ctx = ctx.clone();
    std::thread::spawn(move || {
        let out = f();
        let _ = tx.send(out);
        ctx.request_repaint();
    });
    Task { rx }
}

impl<T> Task<T> {
    /// `Some` dokładnie raz — gdy zadanie się skończy.
    pub fn poll(&mut self) -> Option<T> {
        match self.rx.try_recv() {
            Ok(v) => Some(v),
            Err(TryRecvError::Empty) | Err(TryRecvError::Disconnected) => None,
        }
    }
}

/// Dane z serwera: ostatni wynik + trwające (ponowne) ładowanie.
/// Stare dane zostają widoczne w trakcie odświeżania (bez migania).
pub struct Remote<T> {
    data: Option<T>,
    error: Option<String>,
    fresh_error: Option<String>,
    task: Option<Task<Result<T, ApiError>>>,
    requested: bool,
    loaded_at: Option<Instant>,
    just_loaded: bool,
}

impl<T> Default for Remote<T> {
    fn default() -> Self {
        Self { data: None, error: None, fresh_error: None, task: None, requested: false, loaded_at: None, just_loaded: false }
    }
}

impl<T: Send + 'static> Remote<T> {
    /// Uruchamia ładowanie. Jeśli poprzednie jeszcze trwa, jego wynik zostanie
    /// pominięty — liczy się zawsze NAJNOWSZE żądanie (np. po zmianie filtra).
    pub fn request(&mut self, ctx: &egui::Context, f: impl FnOnce() -> Result<T, ApiError> + Send + 'static) {
        self.requested = true;
        self.task = Some(spawn(ctx, f));
    }

    /// Wymusza ponowne załadowanie przy następnym `needs_load()`.
    pub fn invalidate(&mut self) {
        self.requested = false;
    }

    /// `true`, gdy jeszcze nic nie załadowano (albo po `invalidate`).
    pub fn needs_load(&mut self) -> bool {
        self.poll();
        !self.requested && self.task.is_none()
    }

    /// `true`, gdy minęło `secs` od ostatniego udanego ładowania (do auto-odświeżania).
    pub fn older_than(&self, secs: f32) -> bool {
        self.loaded_at.is_none_or(|t| t.elapsed().as_secs_f32() > secs)
    }

    fn poll(&mut self) {
        if let Some(task) = &mut self.task
            && let Some(result) = task.poll() {
                self.task = None;
                match result {
                    Ok(v) => {
                        self.data = Some(v);
                        self.error = None;
                        self.loaded_at = Some(Instant::now());
                        self.just_loaded = true;
                    }
                    Err(e) => {
                        let msg = e.to_string();
                        self.error = Some(msg.clone());
                        self.fresh_error = Some(msg);
                    }
                }
            }
    }

    pub fn is_loading(&mut self) -> bool {
        self.poll();
        self.task.is_some()
    }

    pub fn data(&mut self) -> Option<&T> {
        self.poll();
        self.data.as_ref()
    }

    pub fn data_mut(&mut self) -> Option<&mut T> {
        self.poll();
        self.data.as_mut()
    }

    pub fn take(&mut self) -> Option<T> {
        self.poll();
        self.data.take()
    }

    pub fn set(&mut self, value: T) {
        self.data = Some(value);
        self.requested = true;
    }

    /// Ostatni błąd (zostaje do kolejnego udanego ładowania) — do pokazania na stronie.
    pub fn error(&mut self) -> Option<&str> {
        self.poll();
        self.error.as_deref()
    }

    /// Błąd zwracany tylko raz — wygodne do powiadomienia (toast).
    pub fn poll_error(&mut self) -> Option<String> {
        self.poll();
        self.fresh_error.take()
    }

    /// `true` tylko w klatce, w której przyszły świeże dane (np. by wyczyścić zaznaczenie).
    pub fn just_loaded(&mut self) -> bool {
        self.poll();
        std::mem::take(&mut self.just_loaded)
    }
}

/// Akcja (POST/PATCH/DELETE) z wynikiem odbieranym raz.
pub struct Action<T> {
    task: Option<Task<Result<T, ApiError>>>,
}

impl<T> Default for Action<T> {
    fn default() -> Self {
        Self { task: None }
    }
}

impl<T: Send + 'static> Action<T> {
    pub fn start(&mut self, ctx: &egui::Context, f: impl FnOnce() -> Result<T, ApiError> + Send + 'static) {
        if self.task.is_none() {
            self.task = Some(spawn(ctx, f));
        }
    }

    pub fn is_running(&self) -> bool {
        self.task.is_some()
    }

    /// `Some(wynik)` dokładnie raz, gdy akcja się skończy.
    pub fn poll(&mut self) -> Option<Result<T, ApiError>> {
        let r = self.task.as_mut()?.poll();
        if r.is_some() {
            self.task = None;
        }
        r
    }
}
