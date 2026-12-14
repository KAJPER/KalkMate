//! KalkMate Admin — natywna aplikacja panelu administracyjnego.
//! Rozmawia z tym samym API co panel WWW (`/api/admin/*` na kalkmate.pl).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod shell;

fn main() -> eframe::Result {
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
    let options = eframe::NativeOptions { viewport, ..Default::default() };
    eframe::run_native("KalkMate Admin", options, Box::new(|cc| Ok(Box::new(shell::App::new(cc)))))
}
