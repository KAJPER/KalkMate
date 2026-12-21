# KalkMate IDF — kompatybilność z urządzeniami w terenie (Arduino → IDF)

Dotyczy obrazu `firmware-idf` (ESP-IDF 5.5.0, `espressif32@6.12.0`) wysyłanego przez
OTA na urządzenia, które dziś działają z firmware Arduino (`../src`, `framework = arduino`).
Część z nich ma Flash Encryption w trybie Release i **nie ma już ścieżki USB** — jedyną
drogą naprawy jest kolejne OTA. Każdy punkt poniżej to warunek, żeby ta droga nie zniknęła.

## 1. Co się NIE zmienia przy OTA

| Element | Zostaje z Arduino | Uwagi |
|---|---|---|
| Bootloader (0x0) | tak — OTA zapisuje tylko `app0`/`app1` | obraz IDF musi być bootowalny przez **stary** bootloader (pkt 4) |
| Tablica partycji (0x8000) | tak | `partitions.csv` = `default_16MB.csv` + coredump; **bez zmian** |
| otadata (0xe000) | format ten sam (IDF 4.4…6.1) | stany rollbacku: rozdz. 3 |
| NVS (0x9000) | tak, nieszyfrowane | checklista: rozdz. 6 |
| SPIFFS (`spiffs`, 0xc90000) | tak | ta sama etykieta, punkt montowania `/spiffs` (jak `SPIFFS.begin()`) |
| eFuse | aplikacja IDF niczego nie pali | `CONFIG_SECURE_*` wyłączone, rozdz. 2 |
| Klucz podpisu OTA | ten sam ECDSA P-256 | rozdz. 5 |

## 2. sdkconfig.defaults — decyzje (porównanie z rdzeniem Arduino)

Źródło po stronie Arduino: `~/.platformio/packages/framework-arduinoespressif32-esp32s3-libs/sdkconfig`
oraz `qio_opi/include/sdkconfig.h` (wariant `board_build.arduino.memory_type = qio_opi`).
Biblioteki w cache: **lib-builder release/v6.1, ESP-IDF v6.1.1** (patrz `versions.txt`).
„IDF dom.” = wartość domyślna ESP-IDF 5.5, gdy jej nie ustawimy.

| Opcja | Arduino | IDF dom. | KalkMate IDF | Powód |
|---|---|---|---|---|
| `ESPTOOLPY_FLASHMODE_QIO` / `FLASHFREQ_80M` / `FLASHSIZE_16MB` | QIO, 80m, 16MB | DIO, 80m, 2MB | QIO, 80m, 16MB | moduł N16R8; nagłówek obrazu i tak dostaje „DIO” (esptool, jak Arduino) — bootloader ustawia QIO |
| `ESP32S3_REV_MIN_0`, `ESP_REV_MAX_FULL` | 0 / 99 | 0 / 99 | 0 / 99 | obraz bootuje na każdej rewizji układu, jak dotąd |
| `PARTITION_TABLE_OFFSET` | 0x8000 | 0x8000 | 0x8000 | tablica nie może się przesunąć |
| `BOOTLOADER_APP_ROLLBACK_ENABLE` | y | n | **y** | identyczne stany w otadata (NEW→PENDING_VERIFY) co Arduino; wymaga `kalkOtaBootInit()` (rozdz. 3) |
| `BOOTLOADER_APP_ANTI_ROLLBACK` | n | n | n | włączone zablokowałoby powrót na Arduino (secure_version w eFuse) |
| `BOOTLOADER_SKIP_VALIDATE_IN_DEEP_SLEEP` (+ RTC reserve 0x10) | y | n | **y** | aplikacja rezerwuje ten sam obszar RTC, którego używa bootloader Arduino |
| `BOOTLOADER_LOG_LEVEL` | ERROR | INFO | ERROR | dotyczy tylko bootloadera IDF (DEV z USB); flasher parsuje log startowy |
| `SECURE_FLASH_ENC_ENABLED` | n | n | **n** | FE włącza flasher (klucz z hosta, `espsecure encrypt_flash_data`). Aplikacja z `y` robiłaby własne kontrole/zapisy eFuse — niezgodność z istniejącymi chipami |
| `SECURE_BOOT`, `SECURE_SIGNED_APPS_NO_SECURE_BOOT` | n | n | **n** | z `y` obraz wymagałby podpisu Secure Boot, a OTA IDF→Arduino (obraz bez podpisu) zostałoby odrzucone |
| `SECURE_DISABLE_ROM_DL_MODE`, `SECURE_ENABLE_SECURE_ROM_DL_MODE`, `BOOT_ROM_LOG_ALWAYS_OFF` | n | n | **n** | każda z nich pali eFuse przy pierwszym starcie |
| `SPI_FLASH_ENABLE_ENCRYPTED_READ_WRITE` | y | y | **y (jawnie)** | bez tego `esp_ota_write`/NVS nie zapisują szyfrowanego flasha na chipach z FE |
| `SPI_FLASH_WRITE_CHUNK_SIZE` / `ERASE_YIELD_*` | 4096 / 10 ms / 2 | 8192 / 20 / 1 | jak Arduino | ten sam profil blokowania przy zapisie/kasowaniu podczas OTA |
| `ESP_SYSTEM_MEMPROT_FEATURE` | n | y | **n** | Arduino jej nie ma (kod wykonywany z RAM, bufory kamery); mniej niespodzianek po migracji |
| `ESP_DEFAULT_CPU_FREQ_MHZ` | 240 | 160 | **240** | timingi UI/SPI/kamery jak dotąd |
| `FREERTOS_HZ` | 1000 | 100 | **1000** | `delay(1..9)` w `core.cpp` (vTaskDelay) — przy 100 Hz zaokrąglane do 0 lub 10 ms: psuje RES# OLED (min. 100 µs → realnie 0) i pętle UI. Arduino ma tick 1 ms |
| `ESP_MAIN_TASK_STACK_SIZE` | 4096 (+ loopTask) | 3584 | **24576** | `setup()/loop()` w Arduino działały w loopTask z `SET_LOOP_TASK_STACK_SIZE(24*1024)` (`src/main.cpp`), a nie w app_main (4 KB). W IDF tę rolę przejmuje app_main |
| `ESP_MAIN_TASK_AFFINITY` | CPU0 (app_main), loopTask na CPU1 | CPU0 | **CPU1** | loopTask Arduino = rdzeń 1; przerwania alokowane w setup() (I2C, SPI, GPIO) były na CPU1 — tak zostaje |
| `ESP_TIMER_TASK_STACK_SIZE` | 8192 | 3584 | 8192 | callbacki esp_timer jak dotąd |
| `FREERTOS_TIMER_TASK_STACK_DEPTH` / `ISR_STACKSIZE` | 3120 / 2096 | 2048 / 1536 | jak Arduino | nie mniejsze niż było |
| `ESP_TASK_WDT_*` | TWDT 5 s, panic, idle CPU0 | to samo + idle CPU1 | **bez idle CPU1** | Arduino nie pilnuje idle na rdzeniu 1 — pętla UI może go zagłodzić bez resetu |
| `ESP_INT_WDT` 300 ms, brownout poziom 7 | y | y | y | bez zmian |
| `SPIRAM_MODE_OCT`, `SPIRAM_SPEED_80M` | OCT, 80M | QUAD, 40M | OCT, 80M | N16R8 = OPI PSRAM; 40 MHz spowolniłoby bufory kamery |
| `SPIRAM_USE_MALLOC`, `MALLOC_ALWAYSINTERNAL` | y, 4096 | y, 16384 | y, **4096** | malloc > 4 KB idzie do PSRAM jak w Arduino (duże bufory HTTP/JSON) |
| `SPIRAM_MALLOC_RESERVE_INTERNAL` | 0 | 32768 | **0** | parytet: firmware był testowany bez rezerwy (TODO(hw): przy błędach DMA/Wi-Fi podnieść do 32768) |
| `SPIRAM_IGNORE_NOTFOUND` / `SPIRAM_MEMTEST` | y / n | n / y | y / n | start bez PSRAM jak w Arduino; bez testu 8 MB przy każdym starcie (czas okna KALKPROV) |
| `SPIRAM_TRY_ALLOCATE_WIFI_LWIP`, `FREERTOS_TASK_CREATE_ALLOW_EXT_MEM` | y | n / y | y | jak Arduino |
| `ESP_CONSOLE` | UART0 + USJ wtórna; `Serial` = HWCDC (USJ) | UART0 | **USJ** | `ARDUINO_USB_MODE=1`, `CDC_ON_BOOT=1` — wszystko szło przez USB-Serial-JTAG (VID:PID 303A:1001, flasher) |
| `LOG_DEFAULT_LEVEL` | ERROR (`CORE_DEBUG_LEVEL=1`) | INFO | ERROR | konsola = kanał protokołu KALKPROV i logów firmware; bez szumu „I (…)” |
| `ESP32S3_UNIVERSAL_MAC_ADDRESSES` | TWO | FOUR | TWO | MAC STA (= Device ID `x-device-id`) jest taki sam w obu; parytet dla MAC AP |
| `COMPILER_OPTIMIZATION` | SIZE (-Os) | DEBUG (-Og) | SIZE | rozmiar i timingi jak w buildzie Arduino |
| `COMPILER_STACK_CHECK_MODE_NORM`, `HEAP_POISONING_LIGHT` | y | n | y | te same mechanizmy wykrywania błędów pamięci |
| `COMPILER_CXX_EXCEPTIONS` | y | n | **n** | decyzja projektu IDF (kod bez wyjątków) — **różnica**: `new` bez `nothrow` przy braku pamięci = abort |
| `ESP_COREDUMP_ENABLE_TO_FLASH`, `CHECK_BOOT` | y | n | y | partycja `coredump` już istnieje (0xFF0000) |
| `LWIP_MAX_SOCKETS` 16, `TCP_SYNMAXRTX` 6, `TCP_RTO_TIME` 3000, `TCP_MSS` 1436, `TCP_SND_BUF` 5744, tcpip na CPU0, Wi-Fi static RX 8 | jak w kolumnie | 10 / 12 / 1500 / 1440 / 5760 / brak / 10 | jak Arduino | czasy do błędu „Blad polaczenia” i liczba gniazd jak w terenie |
| Kamera: `OV2640/OV5640_SUPPORT`, `SCCB_HARDWARE_I2C_DRIVER_NEW`, `SCCB_CLK_FREQ` 100k, `CAMERA_TASK_STACK_SIZE` 4096, `CAMERA_CORE0`, `DMA_BUFFER_SIZE_MAX` 32768, `JPEG_MODE_FRAME_SIZE_AUTO`, `PSRAM_DMA` n, `CONVERTER` n | jak w kolumnie | to samo (Kconfig esp32-camera) | jawnie jak Arduino | `camera.h` używa `sccb_i2c_port=0` i istniejącej magistrali (nowy sterownik I2C) — wymaga `DRIVER_NEW` |
| `NVS_ENCRYPTION` | n | n | n | (dopisane przez moduł prefs) dane Arduino czytelne 1:1 |

Opcje Wi-Fi/mbedTLS/HTTP poza tabelą zostają domyślne IDF 5.5; ich właściciele modułów dopisują
własne linie na końcu `sdkconfig.defaults`.

## 3. OTA: Update na esp_ota_*, rollback

`kalk/update.h` — `UpdateClass Update` (podzbiór Arduino Update) + `kalkOtaBootInit()`.

* **Zapis:** `esp_ota_begin(OTA_WITH_SEQUENTIAL_WRITES)` — kasowanie sektor po sektorze jak w Arduino,
  bufor 4 KB, magic 0xE9 sprawdzany przy pierwszym sektorze (`UPDATE_ERROR_MAGIC_BYTE`).
* **Ochrona przed częściowym obrazem:** Arduino zapisuje pierwsze 16 B (magic) dopiero w `end()`.
  Tutaj: partycja startowa zmienia się wyłącznie po `esp_ota_end()` (pełne `esp_image_verify`:
  segmenty, suma, SHA-256 obrazu) i ponownej weryfikacji w `esp_ota_set_boot_partition()`; przy
  `abort()`/błędzie pierwszy sektor niedokończonego obrazu jest kasowany (brak 0xE9 = obraz nie do
  bootowania). Zanik zasilania w trakcie pobierania zostawia obraz z 0xE9, ale z niepoprawnym hashem
  — bootloader go odrzuca, a otadata dalej wskazuje stary firmware.
* **Flash Encryption:** `esp_ota_write` szyfruje zapis wg eFuse (bloki 16 B), jak `ESP.partitionWrite`.
* **Rollback — dwie warstwy, tak jak w Arduino:**
  1. bootloader (`CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE`): nowy obraz startuje jako PENDING_VERIFY.
     Rdzeń Arduino w `initArduino()` (`cores/esp32/esp32-hal-misc.c`) **od razu** woła
     `esp_ota_mark_app_valid_cancel_rollback()` (domyślne `verifyOta()==true`,
     `verifyRollbackLater()==false`; `../src` ich nie nadpisuje). Odpowiednik: `kalkOtaBootInit()`
     — **musi być pierwszym wywołaniem w `app_main`** (przed `kalkPlatformInit()`). Bez niego
     bootloader cofnie wersję IDF przy następnym restarcie, a `esp_ota_begin` odmówi kolejnej
     aktualizacji (`ESP_ERR_OTA_ROLLBACK_INVALID_STATE`). Dla bezpieczeństwa `Update.begin()` też
     je woła (idempotentne).
  2. własny mechanizm NVS `ota_rb` (`boot_cnt`, `pending`) z `ota_update.h` — bez zmian, działa
     niezależnie (ręczne `esp_ota_set_boot_partition` na drugą partycję po 3 nieudanych bootach).
* Różnice semantyki: `write()` odrzuca nadmiar względem `size` dokładnie (Arduino liczy bez bajtów
  w buforze); `begin()` wspiera tylko `U_FLASH`; brak `setMD5/setupCrypt/writeStream` (nieużywane);
  `esp_ota_begin` unieważnia wpis otadata nieaktywnej partycji już na starcie OTA (Arduino dopiero
  w `end()`) — bez znaczenia, bo Arduino i tak kasuje tę partycję w trakcie zapisu.

## 4. Ryzyko starego bootloadera

Bootloader nie jest aktualizowany przez OTA. Urządzenia mają ten, który wgrał flasher z buildu
Arduino; `platform = espressif32` w `../platformio.ini` **nie jest przypięty**, więc egzemplarze
z różnych serii mogą mieć bootloadery z różnych wersji IDF (Arduino 2.x = IDF 4.4, 3.x = IDF 5.1–5.5,
lib-builder w cache = IDF 6.1.1). Co z tego wynika:

* Format obrazu aplikacji (nagłówek v1, `esp_app_desc`, `min/max_chip_rev_full`) jest wspólny dla
  IDF 4.4–6.1; obraz IDF 5.5 ma `Maximal chip revision: v655.35` (bez limitu) i `min_rev 0`.
* Bootloader z IDF 4.4 nie zna `max_chip_rev_full` — ignoruje, OK.
* Jeśli bootloader jest **bez** rollbacku (stary Arduino 2.x mógł nie mieć) — stan NEW/PENDING
  jest ignorowany, działa tylko warstwa NVS `ota_rb`. `kalkOtaBootInit()` wtedy nic nie robi
  (`esp_ota_get_state_partition` zwraca stan ≠ PENDING_VERIFY).
* `BOOTLOADER_SKIP_VALIDATE_IN_DEEP_SLEEP`: jeśli stary bootloader go nie miał, rezerwa RTC w aplikacji
  jest zbędna, ale nieszkodliwa.

**Jak sprawdzić na urządzeniu** (DEV z USB):
1. `esptool.py --chip esp32s3 read_flash 0x0 0x8000 bl.bin` (na chipie z FE odczyt jest zaszyfrowany —
   wtedy tylko log), potem `esptool.py --chip esp32s3 image_info --version 2 bl.bin` (rewizje, tryb).
2. Log bootloadera: Arduino ma poziom ERROR, więc linia „ESP-IDF vX.Y 2nd stage bootloader” zwykle nie
   jest drukowana. Pewniejsze: wersja w `esp_app_desc` działającego firmware — w logu startu
   aplikacji / `esp_app_get_description()->idf_ver` (dla buildu Arduino = IDF, z którym zbudowano
   **ten sam** komplet bootloader+app w danej serii flashera).
3. Archiwum flashera (`tools/flasher`, log z `sha256_bootloader`) — porównaj SHA-256 bootloadera danej
   serii z `bootloader.bin` z buildów Arduino.
4. Na DEV: zanim OTA trafi do klientów, przetestuj je na egzemplarzu z **najstarszym** znanym
   bootloaderem.

## 5. Podpis OTA

Ten sam klucz ECDSA P-256 (`_OTA_PUBLIC_KEY_PEM` w `ota_update.h`, prywatny na serwerze
`keys/firmware_signing.pem`), ten sam format: base64(DER) z SHA-256 **całego** pliku `.bin`.
mbedTLS 3.6 (IDF 5.5): `mbedtls_sha256_starts/update/finish`, `mbedtls_pk_parse_public_key`,
`mbedtls_pk_verify(MBEDTLS_MD_SHA256)` — API zgodne, sprawdzone linkowaniem.
Serwer musi podpisywać `firmware.bin` z buildu IDF tak samo; `x-hw-variant: s3` bez zmian.
Ustaw `PROJECT_VER` = `FW_VERSION` (inaczej `esp_app_desc.version` = hash gita).

## 6. Checklista NVS (dane Arduino → IDF, 1:1)

`grep -ohE "begin\(\"[a-z_]+\"" src/*` → `kalkid`, `kalkmate`, `kalkprov`, `ota_rb`; przez makra
dochodzą `kalkhist` (`HIST_NS`), `kalkmap` (`_KALK_MAP_NS`), `kalkoq` (`_OQ_NS`).
Typy wg `Preferences` Arduino: UChar=u8, Char=i8, Int=i32, UInt=u32, Bool=**u8**, String=str, Bytes=blob.

Tabela wygenerowana skryptem z wywołań `put*/get*` w `../src` i w `main/` (przegląd wierności,
grudzień 2026) — **obie listy są identyczne** (namespace, klucz, typ). Typ = typ wpisu NVS.

| Namespace | Klucz | Typ | Gdzie |
|---|---|---|---|
| `kalkmate` | `wifi_ssid`, `wifi_pass`, `license`, `dev_token` (stara kopia, tylko odczyt+migracja), `ai_code`, `bssid_ssid` | str | wifi_persist, app |
| `kalkmate` | `n0_s`…`n7_s`, `n0_p`…`n7_p` (lista sieci; `n0` = ostatnio użyta) | str | wifi_persist |
| `kalkmate` | `netcnt` | u8 | wifi_persist |
| `kalkmate` | `bssid` (6 B) | blob | wifi_persist `wifiSaveBssidChannel` |
| `kalkmate` | **`chan`** (kanał Wi-Fi) | **i32** (`putInt`) | wifi_persist `wifiSaveBssidChannel` / `wifiLoadBssidChannel` |
| `kalkmate` | `bright`, `lang`, `solveMode`, `sleepMin`, `camWb`, `camModel`, `wifiKeep`, `aiEffort`, `otaBeta` (fw 2.4.0: 0=stabilny, 1=beta), `camJpegMode`, `panic_key` | u8 | app/settings, settings_screen |
| `kalkmate` | `autoSleep`, `rotate180` | u8 (bool) | app/settings |
| `kalkmate` | `camBright` | i8 (`putChar`) | app/settings |
| `kalkid` | `dev_token` | str | wifi_persist |
| `kalkid` | `unpair` | u8 (bool) | wifi_persist, factory_reset |
| `kalkprov` | `done` | u8 (bool) | app (provisioning) |
| `ota_rb` | `boot_cnt` | i32 | ota_update |
| `ota_rb` | `pending` | u8 (bool) | ota_update |
| `kalkhist` | `v`, `count`, `head` | u8 | history |
| `kalkhist` | `q<n>`, `a<n>` (format v1) | str | history |
| `kalkhist` | `t<n>` | u32 | history |
| `kalkmap` | `v1` (mapa klawiszy) | blob | input |
| `kalkoq` | `v`, `gen`, `count`, `t<n>`, `a<n>` | u8 | offline_queue |
| `kalkoq` | `q<n>`, `r<n>` (ścieżki SPIFFS) | str | offline_queue |

Sprawdzić po OTA: Wi-Fi łączy się bez ponownej konfiguracji, kod AI działa, `x-device-token`
akceptowany (brak 401), historia/kolejka offline widoczne, język i jasność zachowane,
brak logu „NVS erased”. SPIFFS: pliki `/evlog.txt`, `/hist*.bin`, `/notes.json`, `/tests.json`,
`/oq*.*` czytelne.

## 7. Procedura testu OTA na sprzęcie

Kolejność egzemplarzy: **DEV z USB** → **PROD_REL właściciela** → **klienci** (stopniowo).

1. **DEV (USB, bez FE lub FE Development):**
   * Arduino → IDF: wgraj Arduino (bieżący release) przez USB, skonfiguruj Wi-Fi/kod AI/historię;
     OTA na IDF. Sprawdź rozdz. 6, log `kalk_ota` (brak błędów `mark_app_valid`), restart ×3 —
     dalej IDF (bootloader nie cofnął), `ota_rb.pending` wyczyszczone po pierwszym HTTPS 200.
   * IDF → IDF: kolejna wersja IDF (wyższy FW_VERSION). Test przerwania: wyłącz Wi-Fi w połowie
     pobierania → „Blad: utracono WiFi”, restart → stara wersja działa. Test złego podpisu (serwer
     testowy) → „PODPIS NIEPOPRAWNY”, partycja startowa bez zmian.
   * IDF → Arduino: OTA z powrotem na Arduino (wyższy numer wersji); dane NVS nadal czytelne,
     ponowne OTA na IDF działa. To jest droga ratunkowa — musi działać, zanim IDF trafi dalej.
   * Rollback: obraz IDF celowo resetujący się w `setup` → po 3 bootach wraca poprzednia wersja.
   * Zanik zasilania w trakcie zapisu (odłącz baterię przy ~50 %) → start na starej wersji.
2. **PROD_REL właściciela (FE Release, bez USB):** Arduino → IDF → IDF → Arduino → IDF przez serwer;
   kilka dni normalnego używania (kamera, solve, deep sleep przy niskiej baterii, notatki).
3. **Klienci:** najpierw mała grupa (panel admina: wersje firmware), potem reszta. Wersja Arduino
   z wyższym numerem trzymana w gotowości jako rollback serwerowy.

## 8. Rozmiar obrazu

Partycja app: 0x640000 = 6 553 600 B (6.25 MB).
* obecny build `firmware-idf` (szkielet main): 208 256 B (3.2 %)
* test linkowania (Update + esp32-camera + mbedTLS ECDSA): 373 760 B (5.7 %)
* pełny firmware (wszystkie moduły, przegląd wierności 12.2026): `firmware.bin` 1 407 984 B (21.5 % partycji)

Pełny firmware dojdzie do rzędu buildu Arduino (~1.5–2 MB) — duży zapas. Utrzymuj < 50 % partycji,
żeby pobieranie OTA na słabym Wi-Fi mieściło się w limicie 10 min z `ota_update.h`.

## 9. Semantyka platformy — świadome decyzje (przegląd wierności)

Rdzeń Arduino produkcji: `platform = espressif32` bez wersji → zainstalowany
`framework-arduinoespressif32` **4.40000.0** (Arduino-ESP32 4.x, lib-builder IDF 6.1.1).
Warstwa `kalk_platform` odwzorowuje TĘ wersję.

* **`client.setTimeout(n)`** (`WiFiClient(Secure)`) — w Arduino 4.x to `Stream::setTimeout` w **ms**
  (w 2.x był to `WiFiClient::setTimeout` w sekundach; komentarz w `device_account` pochodzi z 2.x).
  Platforma: też ms (`_streamTimeout`). Efekt końcowy identyczny jak na produkcji: `HTTPClient`
  po `connect()` i tak nadpisuje go `_tcpTimeout` (`http.setTimeout`, ms, `uint16_t` — wartości
  > 65535 obcinane tak samo), a limit połączenia to `setConnectTimeout` (ms; to samo `_timeout`
  jest SO_RCV/SNDTIMEO). Handshake TLS 120 s jak `ssl_client`.
* **`WiFi.hostByName`** — Arduino 4.x zwraca 1 przy sukcesie, a przy porażce **kod błędu
  `lwip_getaddrinfo` (≠ 0)**, więc `if (WiFi.hostByName(...))` w `wifiEnsureDns` jest prawdziwe
  także przy błędzie DNS (strategie 8.8.8.8/brama nigdy nie ruszały). Platforma celowo zwraca
  **1/0** (semantyka Arduino 2.x/3.x, dla której ten kod napisano — logi „strategia N NIEUDANA”
  w komentarzach `wifi_persist` pochodzą z takiego rdzenia). Skutek na IDF: przy awarii DNS
  `wifiEnsureDns` próbuje kolejnych serwerów DNS (każda strategia to timeout lwIP, przerywalne `abortFlag`) i zwraca
  false zamiast „sukcesu” z adresem 0.0.0.0. TODO(hw): hotspot bez DNS — czas do komunikatu błędu.
* **`delay(ms)`** — `vTaskDelay(pdMS_TO_TICKS(ms))`, `CONFIG_FREERTOS_HZ=1000` → identycznie jak
  Arduino (`vTaskDelay(ms / portTICK_PERIOD_MS)`); `delay(0)` = yield w obu.
* **Brownout** — sdkconfig jak w Arduino (`ESP_BROWNOUT_DET=y`, poziom 7, przerwanie); `appSetup()`
  tak samo jak `setup()` wyłącza detektor `WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0)` po starcie.
  Okno od resetu do `appSetup()` chronione jak w Arduino. Bez zmian w sdkconfig.
* **`configTime(0, 0, "pool.ntp.org", "time.google.com")`** — `kalk/core.h` (jak `esp32-hal-time.c`):
  SNTP poll, serwery 0..2, `TZ=UTC0DST0`. `LWIP_SNTP_MAX_SERVERS=3` w obu (drugi serwer działa).
  Różnica techniczna: Arduino ma `LWIP_TCPIP_CORE_LOCKING=y`, IDF tutaj `n` — `esp_sntp_*`
  wykonuje wywołania przez wątek tcpip (kolejka FIFO), więc kolejność jest ta sama.
* **`ps_malloc`, `isDigit`, `String::lastIndexOf(char, from)`, `get/setCpuFrequencyMhz`** — jedna
  implementacja w `kalk/core.h` + `src/arduino_misc.cpp` (wcześniej 5 lokalnych kopii w `main/`;
  kopia w `camera` używała `MALLOC_CAP_SPIRAM` bez `8BIT` — ujednolicone z Arduino).
  `setCpuFrequencyMhz` odrzuca jak Arduino nie-całkowite dzielniki XTAL; APB przy 80/240 MHz = 80 MHz,
  więc callbacki APB Arduino nic nie zmieniały.
* **QRCode** — `components/qrcode` = ricmoo/QRCode 0.0.1 1:1 (MIT, `LICENSE`).

## 10. Synchronizacja z `src/` (Arduino)

* **Ostatni zsynchronizowany commit `src/`: `d1279a8`** (zegar trybów 3-5,
  zdjęcia z testu kamery). Przy kolejnym porcie: `git diff d1279a8 HEAD -- src platformio.ini`
  i każdą zmianę przenieść 1:1 do `main/` (mapa: `ARCHITECTURE.md`), potem zaktualizować ten hash.
* Przeniesione w tej synchronizacji (od `075d4f7`): kanał beta OTA + downgrade, auto-łączenie Wi-Fi
  w Aktualizacji, tłumaczenia (388) — e2eca7a; `cam_quality`, tryby awaryjne 3-5, CAMTEST — właściciel;
  dokończone teraz: `KALKPING` → `KALKPONG:<wersja>` (`hw/input`, `serialPingEnable()` po oknie
  provisioningu w `app/app.cpp`), okno provisioningu 6 s, wersja testowa kamery `KALK_CAM_TEST_MODES`
  (`hw/camera`: `_camTestSeq`, `camTestNext`, `camTestReport`, `_camTestAll` w `camSelfTest`,
  `solve/solve_screen`: ekran „TEST KAMERY n/4”). Od `d1279a8`: zegar surowego obrazu jak w podglądzie
  (wariant B usunięty) i pobieranie zdjęć z testu kablem (`hw/cam_photos.h`, `KALKPROV:IMG:*`).
* Env `esp32s3-idf-camtest` (odpowiednik `esp32s3-camtest`): flaga przez
  `board_build.cmake_extra_args`, bo `PROJECT_VER` (esp_app_desc) liczy CMake — wersja
  `KALK_TEST_VERSION` z `app/config.h` (`3.0.0-test`). sdkconfig wspólny z produkcyjnym.
  NIE na OTA i NIE do klienta.
* Świadome różnice: statyczne `_camQValid`/`_camTestStep` z `src/camera.h` są w IDF prywatne w
  `camera.cpp` — `solve_screen` używa `camTestClearQ()` / `camTestStep()` (`CAM_TEST_STEPS` w
  `hw/camera.h`, `static_assert` z sekwencją); bufor tytułu testu `l0[32]` (src: 24 — GCC IDF
  zgłasza `-Wformat-truncation`).

## TODO(hw)

* Potwierdzić, że `kalkOtaBootInit()` zatwierdza obraz po OTA Arduino→IDF (log, `otadata` VALID).
* `SPIRAM_MALLOC_RESERVE_INTERNAL=0` — obserwować błędy alokacji DMA (kamera + Wi-Fi + TLS naraz).
* App_main na CPU1 z TWDT bez idle CPU1 — sprawdzić brak resetów WDT przy długim solve/OTA.
* Wersja bootloadera na najstarszych egzemplarzach w terenie (rozdz. 4).

## BLE (fw 3.0.0, docs/ble-protocol.md)

* Nowe namespace NVS: `kalkble` (`mode` u8, `netPref` u8, `irk` 16 B — losowy IRK urzadzenia,
  `n_<id8>` nazwa telefonu, `t_<id8>` ostatnie polaczenie) oraz `nimble_bond` (bondy NimBLE,
  `CONFIG_BT_NIMBLE_NVS_PERSIST`). Pozostale namespace bez zmian.
* Reset fabryczny dodatkowo kasuje bondy (`ble_store_clear()` albo `nvs_erase_all("nimble_bond")`
  przy zatrzymanym stosie) i caly `kalkble`.
* `sdkconfig.defaults`: sekcja BLE na koncu pliku; `sdkconfig.esp32s3-idf` wygenerowany od nowa —
  poza opcjami BT/NimBLE doszly tylko flagi koegzystencji Wi-Fi/BLE (`*_SW_COEXIST_ENABLE`).
* Obraz: 1 644 880 B (25,1 % partycji app, bylo 1 412 039 B / 21,5 %) — dalej < 50 % (limit OTA Wi-Fi).
* TODO(hw): pomiary z rozdz. 14.1 (heap wewn. przed/po `nimble_port_init`, w relay, w Wi-Fi solve
  z BLE), wolne wpisy NVS po 3 bondach (`nvs_get_stats`), Filter Accept List (`KALK_BLE_USE_FAL`).
