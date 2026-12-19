//! KalkMate Admin — natywna aplikacja panelu administracyjnego.
//! Rozmawia z tym samym API co panel WWW (`/api/admin/*` na kalkmate.pl).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod shell;

use std::io::Write;
use std::path::PathBuf;

/// Wybór sposobu rysowania. Domyślnie OpenGL (glow); gdy się nie uda (brak
/// sterownika karty, maszyna wirtualna, pulpit zdalny), program uruchamia się
/// ponownie z wgpu (DirectX 12 / Vulkan, w ostateczności programowy WARP).
/// Ręcznie: zmienna środowiskowa KALKMATE_RENDERER=wgpu albo glow.
const RENDERER_ENV: &str = "KALKMATE_RENDERER";

/// %APPDATA%\KalkMate\admin\crash.log — tu trafia powód, gdy okno się nie otworzy.
fn crash_log_path() -> PathBuf {
    let base = std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    base.join("KalkMate").join("admin").join("crash.log")
}

fn log_crash(msg: &str) {
    let path = crash_log_path();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(
            f,
            "[{}] v{} {}",
            chrono_like_now(),
            env!("CARGO_PKG_VERSION"),
            msg
        );
    }
}

/// Znacznik czasu bez dodatkowych zależności (sekundy od epoki, UTC).
fn chrono_like_now() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("unix {secs}")
}

fn show_error(text: &str) {
    rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title("KalkMate Admin — błąd uruchomienia")
        .set_description(text)
        .set_buttons(rfd::MessageButtons::Ok)
        .show();
}

fn main() {
    // Panika (błąd w programie) → log + okienko zamiast cichego zamknięcia.
    std::panic::set_hook(Box::new(|info| {
        let msg = format!("PANIC: {info}");
        log_crash(&msg);
        show_error(&format!(
            "Program napotkał błąd i musi się zamknąć.\n\n{info}\n\nSzczegóły zapisano w:\n{}",
            crash_log_path().display()
        ));
    }));

    let wanted = std::env::var(RENDERER_ENV).unwrap_or_default().to_lowercase();
    let renderer = if wanted == "wgpu" { eframe::Renderer::Wgpu } else { eframe::Renderer::Glow };

    let Err(err) = run(renderer) else { return };
    let name = if renderer == eframe::Renderer::Wgpu { "wgpu" } else { "OpenGL" };
    log_crash(&format!("start ({name}) nieudany: {err}"));

    // OpenGL nie wystartował → jeszcze raz w nowym procesie z wgpu (pętli zdarzeń
    // okna nie da się utworzyć drugi raz w tym samym procesie).
    if renderer == eframe::Renderer::Glow && wanted.is_empty() {
        if let Ok(exe) = std::env::current_exe() {
            let spawned = std::process::Command::new(exe)
                .args(std::env::args_os().skip(1))
                .env(RENDERER_ENV, "wgpu")
                .spawn();
            match spawned {
                Ok(_) => return,
                Err(e) => log_crash(&format!("ponowne uruchomienie z wgpu nieudane: {e}")),
            }
        }
    }
    show_error(&format!(
        "Nie udało się otworzyć okna programu ({name}).\n\n{err}\n\n\
         Najczęstsza przyczyna: brak sterownika karty graficznej albo praca przez pulpit zdalny / maszynę wirtualną. \
         Zaktualizuj sterownik grafiki i spróbuj ponownie.\n\nSzczegóły zapisano w:\n{}",
        crash_log_path().display()
    ));
}

fn run(renderer: eframe::Renderer) -> eframe::Result {
    let icon = image::load_from_memory(include_bytes!("../../../assets/icon.ico"))
        .ok()
        .map(|img| {
            let img = img.to_rgba8();
            let (w, h) = img.dimensions();
            egui::IconData { rgba: img.into_raw(), width: w, height: h }
        });
    let mut viewport = egui::ViewportBuilder::default()
        .with_title("KalkMate Admin")
        .with_inner_size([1440.0, 900.0])
        .with_min_inner_size([1024.0, 640.0]);
    if let Some(icon) = icon {
        viewport = viewport.with_icon(icon);
    }
    let options = eframe::NativeOptions { viewport, renderer, ..Default::default() };
    eframe::run_native("KalkMate Admin", options, Box::new(|cc| Ok(Box::new(shell::App::new(cc)))))
}
