# KalkMate firmware (ESP-IDF): architektura aplikacji

Wersja ESP-IDF jest portem 1:1 firmware Arduino z `../src`. Zachowanie,
klucze NVS i pliki SPIFFS się nie zmieniają. Zmienia się układ kodu.
W `src/` była jedna jednostka kompilacji: `main.cpp` includował ~33
nagłówki z definicjami, a wynik zależał od kolejności includów. Tutaj każdy
moduł to para `main/<grupa>/<modul>.h` (tylko kontrakt) +
`main/<grupa>/<modul>.cpp` (implementacja).

```
firmware-idf/
├── components/kalk_platform/   warstwa „Arduino-like” na IDF (String, Preferences, SPIFFS,
│                                Wire, MCP23017, U8G2, WiFi, HTTP, Update) — osobne agenty
├── components/u8g2/            biblioteka C u8g2
├── components/qrcode/          ricmoo/QRCode 0.0.1 (MIT) — QR z Device ID
└── main/
    ├── main.cpp                app_main() — docelowo: kalkPlatformInit(); appStart();
    ├── CMakeLists.txt          GLOB_RECURSE *.cpp (nie edytować przy porcie)
    ├── idf_component.yml       espressif/esp32-camera 2.2.0
    ├── app/    config.h, key_obfuscate(.example).h, globals, settings, lang, i18n_extra, app
    ├── hw/     input, battery, power, camera (+ prywatny ov5640_af_fw.h)
    ├── ui/     ui_kit, seg7, splash_screen, panic, calculator, settings_screen,
    │           about_screen, info_screen, screen_test
    ├── net/    certs, wifi_persist, wifi_settings, server_select, device_account,
    │           account_screen, remote_session, ota_update
    ├── solve/  solve_common, solve_screen, solve_math2d, offline_solver, offline_screen
    └── data/   event_log, history, offline_queue, factory_reset, kalk_translit,
                kalk_entries, notes, tests
```

Jest 39 modułów (`.h` + `.cpp`) oraz pliki `app/config.h` i `app/key_obfuscate*.h`,
które są tylko nagłówkami. Wszystkie nagłówki już istnieją i kompilują się
razem (`-Wall -Wextra`, bez ostrzeżeń). Każdy `.cpp` to na razie pusta
zaślepka `// TODO(port)`, która includuje tylko swój nagłówek.

## 1. Zasady (obowiązują wszystkie grupy)

1. **Nagłówek = kontrakt.** Zawiera tylko deklaracje publiczne, typy, makra
   i stałe. Definicje są dozwolone wyłącznie jako `inline constexpr` (ikony,
   `SEG7_*`) oraz szablony (`data/kalk_entries.h`). Sygnatury zostały
   skopiowane z definicji w `src/` (typy, `const`, referencje, argumenty
   domyślne). Nie zmieniaj ich bez zgody koordynatora, bo od nich zależą inne grupy.
2. **Argumenty domyślne są tylko w `.h`.** Przy przenoszeniu usuń je
   z definicji w `.cpp`, np. `void uiHeader(U8G2 &d, const char* title, bool back, const char* right)`.
   Bez tego kompilator zgłosi błąd „default argument given … after previous specification”.
3. **Funkcje publiczne nie mogą być `static`.** Usuń `static`/`inline` z definicji
   symboli zadeklarowanych w nagłówku. Wszystko inne (helpery, stan modułu) zostaje
   wewnętrzne: `static` albo anonimowa przestrzeń nazw. W jednym TU kolizje nazw
   nie wychodziły, a w osobnych TU symbol zewnętrzny o tej samej nazwie da błąd linkera.
4. **Globalne zmienne współdzielone** mają `extern` w nagłówku właściciela
   i dokładnie jedną definicję w jego `.cpp` (tabela w punkcie 3). Typ musi się
   zgadzać 1:1, łącznie z `volatile`.
5. **Include tylko tego, czego używasz.** Każdy `.cpp` zaczyna się od swojego nagłówka
   (to sprawdza jego samowystarczalność), potem nagłówki modułów, od których zależy
   (tabela w punkcie 4), potem platforma (`kalk/*.h`) i IDF. Zakazane:
   `#include` innego `.cpp`, poleganie na kolejności includów, forward-deklaracje
   `extern` obcych funkcji w `.cpp` (zamiast tego include nagłówka właściciela).
6. **Usuń fallbacki z `src/`.** Chodzi o `#ifndef BTN_UP / #define BTN_UP 26`
   (settings_screen, solve_screen, wifi_settings), `#ifndef FW_VERSION`,
   `KALK_SERVER_URL` i `KALK_API_KEY` (about_screen, device_account, solve_screen)
   oraz forward-deklaracje typu `extern volatile bool _panicRequested;`. Jedyne źródło to:
   `hw/input.h` (BTN_*, KEY_*, I2C_*), `app/config.h` (FW_VERSION, KALK_SERVER_URL,
   KALK_WEB_URL, KALK_API_KEY, KALKMATE_HOST) i `ui/panic.h` (`_panicRequested`).
7. **Dane trwałe bez zmian.** Ten sam namespace NVS, klucze, typy wpisów
   (`putUChar` ≠ `putInt`), ścieżki SPIFFS i formaty plików. Urządzenia przechodzą
   OTA Arduino → IDF.
8. **Platforma** (`kalk/core.h`, `prefs.h`, `fs.h`, `wire.h`, `mcp23017.h`,
   `display.h`, `wifi.h`, `http.h`, `update.h`, `platform.h`) ma zachować semantykę
   Arduino. Jeśli czegoś brakuje, zgłoś to koordynatorowi. Nie dopisuj obejść w `main/`.
9. Kod w C++ (gnu++2b), bez wyjątków i RTTI. Komentarze krótkie, po polsku.
   Niepewne miejsca sprzętowe oznacz `// TODO(hw):`.
10. Build: `cd firmware-idf && PLATFORMIO_BUILD_DIR=/home/user/.pio-build-<grupa> pio run`.
    `main` jest archiwum statycznym, a dopóki `main.cpp` nie woła `appStart()`,
    linker nie wciąga modułów. Pojedyncze grupy sprawdzają więc **kompilację** swoich
    `.cpp` (zero błędów i ostrzeżeń). Pełne linkowanie nastąpi po przełączeniu `main.cpp` (G6, na końcu).

## 2. Mapa `src/` → moduły

| `src/` (linie) | Moduł | Grupa |
|---|---|---|
| `main.cpp` (878): u8g2, `btnPressed`, `remoteGetScreenBuffer/remoteSendBuffer`, `_accGetUnlockCode` | `app/globals` | G6 |
| `main.cpp`: `mT` | `app/lang` | G5 |
| `main.cpp`: `_panicRequested` | `ui/panic` | G6 |
| `main.cpp`: reszta (setup, loop, menu, watchdogi, provisioning `kalkprov`) | `app/app` | G6 |
| `main.cpp:33-47` + `KALKMATE_HOST` z `wifi_persist.h` | `app/config.h` | — (gotowe) |
| `key_obfuscate.h` | `app/key_obfuscate.h` (w .gitignore) / `.example.h` | — (gotowe) |
| `settings_screen.h:51-140, 187-193` (struct, `kalkSettings`, NVS, rotacja, kontrast, `otaGetLanguage`, `camGet*`) | `app/settings` | G5 |
| `settings_screen.h:142-185` (`T`, `_LANG_NAMES`, `KALK_LANG_CODES`, `kalkLangCode`) | `app/lang` | G5 |
| `settings_screen.h:142` `_SET_SLEEP_LABELS` i `197-2110` (UI) | `ui/settings_screen` | G5 |
| `i18n_extra.h` (807, głównie tabela) | `app/i18n_extra` | G4 |
| `input.h` (760) | `hw/input` | G1 |
| `battery.h` (349) | `hw/battery` | G1 |
| `power.h` (293) | `hw/power` | G1 |
| `camera.h` (978) + `ov5640_af_fw.h` (268, dane) | `hw/camera` + prywatny `hw/ov5640_af_fw.h` (include tylko w camera.cpp) | G1 |
| `ui_kit.h` (440) | `ui/ui_kit` | G1 |
| `seg7.h` (126) | `ui/seg7` | G1 |
| `splash_screen.h` (168, w src nieużywany) | `ui/splash_screen` | G1 |
| `panic.h` (51) | `ui/panic` | G6 |
| `calculator.h` (527) | `ui/calculator` | G4 |
| `about_screen.h` (200), `info_screen.h` (301), `screen_test.h` (350) | `ui/about_screen`, `ui/info_screen`, `ui/screen_test` | G5 |
| `kalkmate_certs.h` (126) | `net/certs` (`extern const char KALKMATE_CA_CERT[]`) | G2 |
| `wifi_persist.h` (550) | `net/wifi_persist` | G2 |
| `wifi_settings.h` (799) | `net/wifi_settings` (z `_runKeyboard`) | G2 |
| `server_select.h` (117) | `net/server_select` | G2 |
| `device_account.h` (333) | `net/device_account` | G2 |
| `account_screen.h` (305) | `net/account_screen` | G2 |
| `remote_session.h` (372) | `net/remote_session` | G2 |
| `ota_update.h` (767) | `net/ota_update` | G2 |
| `solve_screen.h:44-855` (helpery: przyciski, `_solT`, rysowanie, UTF-8/LaTeX, JSON, `_SolBufs`, `_solDrawMathLine`) | `solve/solve_common` | G3 |
| `solve_screen.h:859-2320, 2944-3322` (AI tekst/zdjęcie, sieć, historia, kolejka, `_solDisplaySolution`) | `solve/solve_screen` | G3 |
| `solve_screen.h:2321-2943` (623: menu i formularze solverów offline, `runOfflineSolver`) | `solve/offline_screen` | G4 |
| `solve_math2d.h` (1114) | `solve/solve_math2d` | G4 |
| `offline_solver.h` (225) | `solve/offline_solver` | G4 |
| `offline_queue.h` (363) | `data/offline_queue` | G3 |
| `event_log.h` (84) | `data/event_log` | G6 |
| `history.h` (270) | `data/history` | G6 |
| `factory_reset.h` (234) | `data/factory_reset` | G5 |
| `kalk_translit.h` (142) | `data/kalk_translit` | G4 |
| `notes.h:41-44, 63-457, 572-676` (JSON, wpisy, zapis atomowy, `_notesTr`, listy/czytnik) | `data/kalk_entries` | G6 |
| `notes.h`: reszta (`_NOTES_*`, `NoteEntry`, `_notesEnsureFs`, API notatek, ekran) | `data/notes` | G6 |
| `tests.h` (843) | `data/tests` | G6 |

## 3. Kontrakty: kto definiuje globale i współdzielone stałe

| Symbol | Deklaracja | Definicja (jedyna) |
|---|---|---|
| `U8G2_SSD1322_NHD_256X64_F_4W_HW_SPI u8g2(U8G2_R2, 15, 2, 4)` | `app/globals.h` | `app/globals.cpp`. Ekrany dostają `U8G2&`, globala używają tylko `app/` i hooki. |
| `KalkMateSettings kalkSettings = {8,1,0,true,4,"1111",27,false,0,0,CAM_MODEL_AUTO,1,0}` | `app/settings.h` | `app/settings.cpp` |
| `volatile bool _panicRequested` | `ui/panic.h` | `ui/panic.cpp` |
| `const char* const _LANG_NAMES[]`, `KALK_LANG_CODES[]` | `app/lang.h` | `app/lang.cpp` |
| `Adafruit_MCP23X17 _inMcp`, `bool _inMcpReady` | `hw/input.h` | `hw/input.cpp` |
| `U8G2* _powerU8g2` | `hw/power.h` | `hw/power.cpp` |
| `uint32_t _wifiBeginAt`, `bool _wifiHintUsed`, `volatile uint16_t _wifiDiscCount`, `volatile bool _wifiHintStale` | `net/wifi_persist.h` | `net/wifi_persist.cpp` |
| `const char KALKMATE_CA_CERT[]` | `net/certs.h` | `net/certs.cpp` (treść PEM 1:1) |
| `unsigned long _solLastPress` | `solve/solve_common.h` | `solve/solve_common.cpp` |
| `UI_ICO_*`, `_SOL_ICO_*`, `SEG7_BIG/SMALL` | `inline constexpr` w nagłówku | — |
| makra `BTN_*`, `KalkKey`, `I2C_SDA/SCL`, `MCP_ADDR` | `hw/input.h` | — |
| makra `_WP_*` (klucze NVS) | `net/wifi_persist.h` | — |
| `FW_VERSION`, `KALK_*_URL`, `KALK_API_KEY`, `KALKMATE_HOST` | `app/config.h` | — |

Dawne „forward-deklaracje” z `src/` są teraz zwykłymi kontraktami:
`otaGetLanguage`/`camGet*` (`app/settings`), `remoteHeartbeatTick` (`net/remote_session`),
`remoteGetScreenBuffer`/`remoteSendBuffer`/`_accGetUnlockCode` (`app/globals`),
`showAccountStatusScreen`/`showDeviceIdQrScreen` (`net/account_screen`),
`_editRemoteHelp` (`net/remote_session`), `otaConfirmServerOk` (`net/ota_update`).

Pełne listy eksportów znajdziesz w nagłówkach. Każda deklaracja ma komentarz skopiowany ze `src/`.

## 4. Zależności modułów (czyje nagłówki includuje `.cpp`)

Nagłówki nie includują innych modułów. Wyjątki: `net/wifi_persist.h` → `app/config.h`
(argument domyślny `KALKMATE_HOST`) oraz `data/kalk_entries.h` → `ui/ui_kit.h` (szablon
listy). Na poziomie nagłówków nie ma więc cykli. Cykle wywołań istniejące w `src/`,
na przykład `hw/input` ↔ `net/remote_session`, `ui/settings_screen` ↔
`net/account_screen` / `net/remote_session` (`_setBtn`) czy `solve_screen` ↔
`solve_math2d` (`_solDisplaySolution`), rozwiązuje linker, bo każdy `.cpp` widzi
same deklaracje.

| Moduł (.cpp) | Używa |
|---|---|
| `app/app` | app/config, app/globals, app/i18n_extra, app/lang, app/settings, data/event_log, data/notes, data/tests, hw/battery, hw/input, hw/power, net/device_account, net/ota_update, net/wifi_persist, solve/solve_screen, ui/calculator, ui/panic, ui/seg7, ui/settings_screen, ui/ui_kit |
| `app/settings`, `app/lang` | app/i18n_extra, hw/camera (CAM_MODEL_*) |
| `data/factory_reset` | app/lang, app/settings, hw/input, net/wifi_persist, ui/panic, ui/ui_kit |
| `data/kalk_entries` | app/i18n_extra, app/settings, data/kalk_translit, ui/ui_kit |
| `data/notes` | app/config, app/globals, app/i18n_extra, app/settings, data/kalk_entries, data/kalk_translit, hw/input, hw/power, net/certs, net/wifi_persist, ui/panic, ui/ui_kit |
| `data/tests` | app/config, app/globals, app/i18n_extra, app/settings, data/kalk_entries, data/kalk_translit, hw/input, hw/power, net/certs, net/wifi_persist, ui/panic, ui/ui_kit |
| `data/event_log`, `data/history`, `data/offline_queue`, `data/kalk_translit` | — (tylko platforma) |
| `hw/battery` | hw/input (I2C_*) |
| `hw/camera` | app/settings (`camGet*`), data/event_log, hw/input (`_inMcp`) |
| `hw/input` | app/globals (hooki ekranu), net/remote_session (`remoteHeartbeatTick`) |
| `hw/power` | app/i18n_extra, app/settings, hw/battery, hw/input, net/wifi_persist, ui/panic, ui/ui_kit |
| `net/account_screen` | app/lang, hw/input, hw/power, net/device_account, net/wifi_persist, ui/panic, ui/settings_screen, ui/ui_kit |
| `net/device_account` | app/config, app/globals, app/settings, data/event_log, net/certs, net/ota_update, net/wifi_persist |
| `net/ota_update` | app/config, app/i18n_extra, app/settings, hw/battery, net/certs, ui/ui_kit |
| `net/remote_session` | app/config, app/globals, app/lang, app/settings, hw/input, hw/power, net/certs, net/device_account, net/wifi_persist, solve/solve_common (`_solDrawError`), ui/panic, ui/settings_screen, ui/ui_kit |
| `net/server_select` | app/config, data/event_log |
| `net/wifi_persist` | app/config, data/event_log |
| `net/wifi_settings` | app/lang, app/settings, hw/input, hw/power, net/wifi_persist, ui/panic, ui/ui_kit |
| `solve/solve_common` | app/i18n_extra, app/settings, data/kalk_translit, hw/input, hw/power, ui/panic, ui/ui_kit |
| `solve/solve_screen` | app/config, app/i18n_extra, app/lang, app/settings, data/event_log, data/history, data/kalk_translit, data/offline_queue, hw/camera, hw/input, hw/power, net/certs, net/device_account, net/server_select, net/wifi_persist, net/wifi_settings (`_runKeyboard`), solve/offline_screen, solve/offline_solver, solve/solve_common, solve/solve_math2d, ui/panic, ui/ui_kit |
| `solve/solve_math2d` | hw/input, hw/power, solve/solve_common, ui/panic, ui/ui_kit |
| `solve/offline_screen` | hw/input, solve/offline_solver, solve/solve_common, ui/panic, ui/ui_kit |
| `ui/about_screen` | app/config, app/globals, app/i18n_extra, app/settings, hw/input, hw/power, ui/panic, ui/ui_kit |
| `ui/calculator` | app/settings, data/factory_reset, hw/input, hw/power, ui/panic, ui/seg7 |
| `ui/info_screen` | app/lang, hw/input, hw/power, ui/panic, ui/ui_kit |
| `ui/panic` | app/settings, hw/input, ui/seg7 (wspolrzedne 251/60 = `_CALC_*` wpisane liczbami) |
| `ui/screen_test` | app/i18n_extra, app/settings, hw/input, ui/panic, ui/ui_kit |
| `ui/seg7` | app/lang |
| `ui/settings_screen` | app/config, app/i18n_extra, app/lang, app/settings, data/factory_reset, data/offline_queue, hw/battery, hw/camera, hw/input, hw/power, net/account_screen, net/ota_update, net/remote_session, net/wifi_persist, net/wifi_settings, ui/about_screen, ui/info_screen, ui/panic, ui/screen_test, ui/ui_kit |
| `ui/ui_kit`, `ui/splash_screen`, `net/certs`, `solve/offline_solver`, `app/i18n_extra` | — |

Tabela powstała automatycznie z użyć symboli w `src/`. Jeśli przy porcie wyjdzie
dodatkowa zależność, po prostu dodaj include. Nowy **eksport** (symbol, który musi
pojawić się w cudzym nagłówku) zgłoś właścicielowi modułu albo koordynatorowi.

## 5. Kolejność startu (`app/app.cpp`, wg `src/main.cpp` i CLAUDE.md)

`app_main()` woła `kalkPlatformInit()` (NVS jak `initArduino`, esp_netif, pętla
zdarzeń), a potem `appStart()`. `appStart()` tworzy zadanie pętli jak Arduino
`loopTask`: **stos 24 KB** (src: `SET_LOOP_TASK_STACK_SIZE(24 * 1024)`; 8 KB nie
wystarczy dla TLS i `solve`), rdzeń 1, prio 1. Zadanie woła raz `appSetup()`,
a potem w pętli `appLoop()`.

Kolejność w `appSetup()` jest 1:1 z `setup()`:
1. Serial i wyłączenie brownout.
2. Wczesny pomiar VBAT (`batteryInit`). Przy niskiej baterii: boost, SPI, u8g2, ekran „NISKA BATERIA” i deep sleep.
3. Boost GPIO47 HIGH + 20 ms, potem `SPI.begin(18, -1, 11, 15)`, potem szybki reset OLED, potem `u8g2.initDisplay()`/`begin`.
4. `uiInstallTxCounter`, `uiInstallFastFlush`, `powerSetU8g2(&u8g2)`.
5. `kalkLoadSettings()`, kontrast i rotacja, od razu „0” (seg7).
6. NVS i `otaBootCheck()`.
7. `inputBegin()` (MCP gotowy **przed** jakimkolwiek `camBegin()`) i `batteryInit()`.
8. Provisioning `kalkprov`, `loadAiCode`, `wifiInstallEventLog()`.
9. `runCalculator(u8g2)`, potem menu.

## 6. Grupy pracy (6 agentów równolegle)

Liczby to linie w `src/`. Każda grupa wypełnia **tylko swoje `.cpp`**
(i ewentualnie prywatne nagłówki w swoim katalogu). Nagłówki publiczne są zamrożone.

| Grupa | Pliki do wypełnienia | Źródło | Linie |
|---|---|---|---|
| **G1 hw + UI-kit** | `hw/input.cpp`, `hw/battery.cpp`, `hw/power.cpp`, `hw/camera.cpp` (+ `hw/ov5640_af_fw.h`), `ui/ui_kit.cpp`, `ui/seg7.cpp`, `ui/splash_screen.cpp` | input, battery, power, camera, ov5640_af_fw (dane), ui_kit, seg7, splash_screen | 3114 (+268 danych) |
| **G2 net** | `net/certs.cpp`, `net/wifi_persist.cpp`, `net/wifi_settings.cpp`, `net/server_select.cpp`, `net/device_account.cpp`, `net/account_screen.cpp`, `net/remote_session.cpp`, `net/ota_update.cpp` | kalkmate_certs, wifi_persist, wifi_settings, server_select, device_account, account_screen, remote_session, ota_update | 3369 |
| **G3 solve** | `solve/solve_common.cpp`, `solve/solve_screen.cpp`, `data/offline_queue.cpp` | solve_screen.h bez 2321-2943, offline_queue | 3062 |
| **G4 math / kalkulator** | `solve/solve_math2d.cpp`, `solve/offline_solver.cpp`, `solve/offline_screen.cpp`, `ui/calculator.cpp`, `data/kalk_translit.cpp`, `app/i18n_extra.cpp` | solve_math2d, offline_solver, solve_screen.h:2321-2943, calculator, kalk_translit, i18n_extra | 3438 (~770 to tabela) |
| **G5 ustawienia** | `app/settings.cpp`, `app/lang.cpp` (z `mT`), `ui/settings_screen.cpp`, `ui/info_screen.cpp`, `ui/about_screen.cpp`, `ui/screen_test.cpp`, `data/factory_reset.cpp` | settings_screen, info_screen, about_screen, screen_test, factory_reset (+ `mT` z main.cpp) | 3195 |
| **G6 dane + aplikacja** | `data/notes.cpp`, `data/kalk_entries.cpp`, `data/tests.cpp`, `data/history.cpp`, `data/event_log.cpp`, `ui/panic.cpp`, `app/globals.cpp`, `app/app.cpp` (+ na końcu `main/main.cpp`) | notes, tests, history, event_log, panic, main.cpp | 2985 |

Uwagi dla grup:
- **G1:** `camera.cpp` ma tymczasowy `#if __has_include("esp_camera.h")`. Usuń go
  przy porcie (komponent esp32-camera pochodzi z `idf_component.yml`).
  `inputScan()` woła `remoteHeartbeatTick()` z `net/remote_session.h` i hooki ekranu
  z `app/globals.h`. Do linkowania potrzebne są G2 i G6.
- **G2:** `wifi_persist.cpp` dostaje `KALKMATE_HOST` z `app/config.h`. Usuń lokalne
  `#ifndef KALKMATE_HOST`. `device_account` woła `otaConfirmServerOk()` (`net/ota_update`,
  ta sama grupa).
- **G3:** `solve_common` to wewnętrzne API pakietu `solve`, czyli to, czego używają
  `solve_math2d` (G4), `offline_screen` (G4) i `remote_session` (G2). `_solDisplaySolution`
  jest zadeklarowane w `solve_common.h`, a zdefiniowane w `solve_screen.cpp`.
  `_solDeviceId`, `KALK_CAMERA_ENABLED` i sieć zostają wewnętrzne w `solve_screen.cpp`.
- **G4:** `offline_screen.cpp` korzysta z `_solBtn`, `_solT`, `_solLabel`, `_solFit`,
  `_solTick`, `_solWaitRelease` i `_solDisplaySolution` przez `solve/solve_common.h`.
  `_solListMenu`, `_numEditField`, `_solNumCtx` i `_solOffline*` są wewnętrzne.
- **G5:** `kalkPanicKeyAllowed`, `_SET_*`, `_SET_SLEEP_LABELS`, `_setPanicCheck`
  i `_SetNoSleepGuard` zostają wewnętrzne w `ui/settings_screen.cpp`. `app/settings.cpp`
  potrzebuje `CAM_MODEL_AUTO/OV5640` (`hw/camera.h`), `_LANG_MAX` (`app/lang.h`)
  i `static_assert` z `KALK_TR_EXTRA_*` (`app/i18n_extra.h`), który trafia do `app/lang.cpp`.
- **G6:** szablony `_kalkSpiffsWriteAtomic` i `_kalkDrawEntryList` są już w
  `data/kalk_entries.h` (treść 1:1). `.cpp` dostaje resztę helperów (`_json*`,
  `_kalkLoadFile`, `_kalkPut*`, `_kalkFitText`, `_kalkUntitled`, `_notesTr`). `main.cpp`
  przełącz na `kalkPlatformInit(); appStart();` dopiero gdy wszystkie grupy skończą,
  bo dopiero wtedy linker zobaczy wszystkie definicje.

## 7. Ryzyka i pułapki portu

- **Kolejność inicjalizacji statycznej.** Globalne obiekty (`u8g2`, `_inMcp`,
  `kalkSettings`) nie mogą w konstruktorach dotykać sprzętu, NVS ani innych globali.
  W `src/` tak jest. Nie dodawaj takiej logiki.
- **`static` stan w dawnych funkcjach `inline`** (np. `_evlogFs()` z `static bool mounted`)
  działa tak samo po przeniesieniu do jednego `.cpp`. Nie przenoś takich funkcji do nagłówków.
- **Debounce `lastPress`/`DEBOUNCE_MS`** zostaje w `app/globals.cpp` razem z `btnPressed`.
  Pozostałe ekrany mają własne (`_setLastPress`, `_solLastPress`).
- **Duplikaty nazw helperów** między plikami `src/` (np. lokalne `_t()`, `_drawX`) muszą
  zostać `static` albo w anonimowej przestrzeni nazw. W przeciwnym razie powstanie
  multiple definition przy linkowaniu.
- **Linkowanie dopiero na końcu** (punkt 1.10). Błędy „undefined reference” wyjdą przy
  przełączeniu `main.cpp`. Każda grupa powinna przed oddaniem porównać listę
  zdefiniowanych symboli z nagłówkami (`nm -C` obiektu w `.pio-build-<grupa>`).
