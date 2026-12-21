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

| Namespace | Klucze (typ) |
|---|---|
| `kalkmate` | `wifi_ssid`, `wifi_pass`, `license`, `dev_token` (kopia), `ai_code`, `bssid_ssid` (str); `n1_s`…`n8_s`, `n1_p`…`n8_p` (str); `netcnt`, `panic_key`, `bright`, `lang`, `solveMode`, `sleepMin`, `camWb`, `camModel`, `wifiKeep`, `aiEffort`, `camJpegMode` (u8); `camBright` (i8); `bssid` (blob 6 B) |
| `kalkid` | `dev_token` (str), `unpair` (bool=u8) |
| `kalkprov` | `done` (bool=u8) |
| `ota_rb` | `boot_cnt` (i32), `pending` (bool=u8) |
| `kalkhist` | `v`, `count`, `head` (u8); v1: `q<n>`, `a<n>` (str), `t<n>` (u32) |
| `kalkmap` | `v1` (blob) |
| `kalkoq` | `v`, `gen`, `count` (u8); `t<n>`, `a<n>` (u8); `q<n>`, `r<n>` (str); `a0` (u8) |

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

Pełny firmware dojdzie do rzędu buildu Arduino (~1.5–2 MB) — duży zapas. Utrzymuj < 50 % partycji,
żeby pobieranie OTA na słabym Wi-Fi mieściło się w limicie 10 min z `ota_update.h`.

## TODO(hw)

* Potwierdzić, że `kalkOtaBootInit()` zatwierdza obraz po OTA Arduino→IDF (log, `otadata` VALID).
* `SPIRAM_MALLOC_RESERVE_INTERNAL=0` — obserwować błędy alokacji DMA (kamera + Wi-Fi + TLS naraz).
* App_main na CPU1 z TWDT bez idle CPU1 — sprawdzić brak resetów WDT przy długim solve/OTA.
* Wersja bootloadera na najstarszych egzemplarzach w terenie (rozdz. 4).
