# KalkMate Admin (Rust) — zasady dla osób/agentów piszących strony

Natywna aplikacja (egui 0.38 / eframe) zastępuje panel WWW `website/src/app/admin/*`
i aplikację Electron. Rozmawia z TYM SAMYM API serwera (`/api/admin/*` na kalkmate.pl);
serwera nie zmieniamy. **Fiskalizacji nie przenosimy.**

## Struktura

- `crates/core` — wspólny rdzeń. NIE zmieniaj go (jeśli czegoś brakuje — napisz helper
  w swoim crate'cie i zgłoś to w raporcie końcowym).
  - `Api` (`get/post/patch/put/delete/delete_with/post_multipart/get_bytes/post_bytes`) —
    BLOKUJĄCE, tylko w wątku tła. `enc()` do kodowania id/parametrów w URL.
  - `Remote<T>` (dane z serwera) i `Action<T>` (POST/PATCH/DELETE) — `task.rs`.
  - `ui::*` — komponenty: `page`, `page_header`, `card`, `section`, `stat`, `columns`,
    `badge(Tone)`, `button_primary/button/button_danger/button_ghost/icon_button`,
    `search`, `field`, `tabs`, `kv_grid/kv`, `table/th/ROW_HEIGHT/HEADER_HEIGHT`,
    `empty`, `callout`, `error_retry`, `spinner_row`, `Confirm`, `divider`, `muted/faint`.
  - `theme::*` — `pal(ui)` (kolory), `h1/h2/label/strong/mono/small`.
  - `fmt::*` — `money(cents, currency)`, `datetime/date/relative(&Value)`, `int`, `bytes`.
  - `desktop::*` — `save_dialog`, `open_dialog`, `open_many_dialog`, `open_bytes` (otwórz
    PDF/HTML w domyślnym programie), `open_url`, `print_pdf(bytes, printer)`, `printers()`.
  - `Ctx` — `cx.api`, `cx.toasts.success/info/error`, `cx.settings.label_printer`,
    `cx.navigate(Route::OrderDetail(id))`.
  - Ikony: `icons::NAZWA` (Phosphor, np. `icons::TRASH`, `icons::DOWNLOAD_SIMPLE`).
- `crates/pages-*` — strony. Każdy agent pracuje TYLKO w swoim crate'cie.
- **Wzorzec do skopiowania:** `crates/pages-tools/src/backups.rs` (ładowanie, akcja,
  tabela, potwierdzenie, pobieranie pliku, błędy).

## Zasady

1. **Pełna zgodność funkcji** z odpowiednią stroną WWW: przeczytaj CAŁY plik
   `website/src/app/admin/<strona>/page.tsx` (+ komponenty, których używa) i trasy
   `website/src/app/api/admin/...`, żeby znać dokładne pola JSON. Każdy przycisk,
   filtr, zakładka i akcja z WWW musi działać. Czego się nie da 1:1 (HTML w egui) —
   najbliższy odpowiednik (np. podgląd HTML jako tekst + „Otwórz w przeglądarce”
   przez `desktop::open_bytes(.., "html", ..)`).
2. **Nigdy nie blokuj `ui()`**: sieć i pliki tylko przez `Remote`/`Action`/`kalkmate_core::spawn`.
   Okna `rfd` (`save_dialog`, `open_dialog`) wołaj WEWNĄTRZ zadania w tle (jak w backups.rs).
3. **Serde**: przy `#[derive(Deserialize)]` dodaj `#[serde(crate = "kalkmate_core::serde")]`
   (albo dodaj `serde` do swojego Cargo.toml). Pola opcjonalne: `#[serde(default)]`,
   bo API bywa niekonsekwentne (liczby jako stringi, null). Gdy niepewne — `serde_json::Value`.
4. **Wygląd**: tylko komponenty z `ui::*` i kolory z `pal(ui)` — żadnych zakodowanych
   kolorów RGB. Jedna główna akcja (`button_primary`) na sekcję; akcje nieodwracalne
   przez `button_danger` + `ui::Confirm`. Statusy jako `ui::badge` z tonem
   (opłacone/wysłane = Success, oczekujące = Warning, błąd/anulowane = Danger,
   w trakcie = Info). Kwoty/identyfikatory `theme::mono`. Teksty po polsku.
5. **Wydajność**: tabele przez `ui::table` + `body.rows(...)` (wirtualizacja), bez
   animacji, auto-odświeżanie najwyżej co 30 s (wyjątek: zdalna pomoc) i tylko gdy
   strona jest widoczna (sprawdzaj `older_than()` w `ui()`, nie w wątkach).
6. **Jakość**: `cargo check -p <twój-crate>` bez błędów i bez ostrzeżeń, `cargo clippy -p
   <twój-crate>` bez błędów. Nie zmieniaj plików poza swoim crate'em (wyjątek: zależności
   w jego `Cargo.toml`). Nie commituj — zrobi to koordynator.
7. Publiczne typy stron (`XxxPage: Default + Page`) muszą zostać pod tymi samymi nazwami.
