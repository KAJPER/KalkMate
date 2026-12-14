# KalkMate Admin (Rust)

Natywny panel administracyjny KalkMate — następca aplikacji Electron
(`tools/kalkmate-admin-desktop`). Rysowany przez egui (GPU, bez przeglądarki),
rozmawia z tym samym API co panel WWW: `/api/admin/*` na `https://kalkmate.pl`.
Fiskalizacji tu nie ma (celowo usunięta).

## Funkcje

| Grupa | Ekrany |
|---|---|
| Sprzedaż | Dashboard, Zamówienia (+ szczegóły, Base Courier, etykiety, maile), Kupony, Analityka |
| Klienci | Użytkownicy, Poczta, Newsletter |
| Urządzenia | Urządzenia ESP32, Licencje (+ arkusz PDF), Zdalna pomoc, Galeria zdjęć, OpenRouter AI |
| Magazyn | Magazyn, Krajalnica etykiet |
| System | Kopie bazy, Ustawienia (motyw, drukarka etykiet), **Programator** (Ctrl+Shift+P) |

Logowanie: kod 2FA (TOTP) → cookie `admin_session`, zapamiętywane w katalogu
konfiguracji użytkownika (`%APPDATA%\KalkMate\KalkMate Admin` na Windows).

## Build

```bash
cargo run -p kalkmate-admin                 # dev
cargo build --release -p kalkmate-admin     # target/release/kalkmate-admin(.exe)
cargo clippy --workspace && cargo test --workspace
```

Linux potrzebuje: `libwayland-dev libxkbcommon-dev libgl1-mesa-dev libx11-dev
libxcursor-dev libxrandr-dev libxi-dev libgtk-3-dev pkg-config`.

Cross-build na Windows z Linuksa: `rustup target add x86_64-pc-windows-gnu`,
`apt install mingw-w64`, potem
`cargo build --release --target x86_64-pc-windows-gnu`.

## Paczka dla Windows

Na Windows: `powershell -ExecutionPolicy Bypass -File package.ps1`. Skrypt
składa `dist\KalkMate-Admin\` i zip:

```
KalkMate-Admin\
  kalkmate-admin.exe
  SumatraPDF.exe          # cichy druk etykiet (bez okna dialogu)
  flasher\KalkMateFlasher.exe ...   # programator (tools/flasher/build_exe.ps1)
```

- `SumatraPDF.exe` — bez niego reszta działa, tylko druk etykiet zgłosi błąd.
  Skrypt bierze go z `$env:SUMATRA_EXE` albo z `node_modules/pdf-to-printer`
  starej aplikacji Electron.
- Programator — najpierw zbuduj `tools/flasher` (`build_exe.ps1`). W trybie
  deweloperskim aplikacja uruchamia `tools/flasher/flasher.py` przez Pythona.

## Zmienne środowiskowe

| Zmienna | Do czego |
|---|---|
| `KALKMATE_URL` | inny serwer, np. `http://localhost:3000` (sesja trzymana osobno) |
| `KALKMATE_START` | ekran startowy: `orders`, `devices`, `order:<id>` … (testy/zrzuty) |

## Struktura

- `crates/core` — klient API, zadania w tle, motyw, komponenty UI, formatowanie, integracja z systemem
- `crates/app` — okno, logowanie, nawigacja, ustawienia
- `crates/pages-*` — ekrany (zasady pisania: `AGENTS.md`)
