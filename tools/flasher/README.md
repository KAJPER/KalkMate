# KalkMate Production Flasher

Narzędzie GUI do flashowania kalkulatorów na linii produkcyjnej.

## Co robi

1. Wykrywa ESP32-S3 automatycznie po podłączeniu USB (VID 0x303A)
2. Odczytuje MAC chipa (= Device ID)
3. Czyści NVS + otadata (DEV/PROD_DEV zawsze, PROD_REL opcjonalnie) — zakres liczony z `partitions.bin`
4. Flashuje bootloader + partitions + firmware
5. **Opcjonalnie** wypala Flash Encryption eFuse (chroni firmware przed extractem)
6. Resetuje i weryfikuje start firmware'u (log z portu USB, max ~15 s); wgrywa kod AI klienta (`KALKPROV`) z jedną automatyczną powtórką — wszystko poza `KALKPROV:OK` = FAIL
   oraz robi **test kamery** (`KALKPROV:CAMTEST`, patrz niżej) — błąd kamery = FAIL, a w PROD_REL Release NIE jest palony
7. Loguje wszystko do `production_log.csv`

Logika jest w `flasher_common.py` (wspólna dla GUI i CLI). CLI (`flasher_cli.py`) obsługuje **tylko DEV** — Flash Encryption wyłącznie przez GUI.

> Firmware jest budowany z `ARDUINO_USB_MODE=1` (USB-Serial-JTAG), więc po starcie ma ten sam VID:PID `303A:1001` co bootloader ROM — start sprawdzamy po logu firmware'u, nie po samym porcie.

## Programator w aplikacji KalkMate Admin (`--worker`)

Ekran **Programator** w aplikacji KalkMate Admin (Rust, `tools/kalkmate-admin-rs/crates/pages-flasher`)
używa TEGO SAMEGO silnika: uruchamia `KalkMateFlasher.exe --worker` (w dev: `python flasher.py --worker`)
i rozmawia z nim JSON-em linia po linii (stdin = komendy, stdout = zdarzenia). Protokół i walidacja
(potwierdzenia PROD_DEV/PROD_REL, klucz FE, kod AI) są w `flasher_worker.py`; esptool/eFuse/KALKPROV
dalej w `flasher_common.py`. Okno Tk (`python flasher.py`) zostaje jako zapas.

Testy protokołu (bez sprzętu): `python -m unittest discover -s tools/flasher/tests -v`

## Wymagania (Windows)

```powershell
# Python 3.9+
pip install pyserial

# Esptool — JUŻ MASZ z PlatformIO:
# C:\Users\Kacper\.platformio\penv\Scripts\esptool.py
# C:\Users\Kacper\.platformio\penv\Scripts\espefuse.py
```

## Pierwsze uruchomienie

```powershell
cd c:\Users\Kacper\Desktop\kalkmate\KalkMate\tools\flasher
python flasher.py
```

Przy pierwszym starcie utworzy się `config.json`. Jeśli `esptool.py` nie jest w PATH, edytuj config:

```json
{
  "esptool": "C:\\Users\\Kacper\\.platformio\\penv\\Scripts\\esptool.py",
  "espefuse": "C:\\Users\\Kacper\\.platformio\\penv\\Scripts\\espefuse.py"
}
```

Lub aktywuj venv PIO:
```powershell
& "C:\Users\Kacper\.platformio\penv\Scripts\Activate.ps1"
python flasher.py
```

## Tryby flashowania

| Tryb | Co robi | Odwracalne? | Kiedy używać |
|---|---|---|---|
| **DEV** | Tylko firmware (odmawia na zaszyfrowanym chipie) | TAK | Prototypy, testy, debug |
| **PROD_DEV** | Firmware + Flash Encryption (Development) | Jeszcze możesz rewrites (max 4×) | QC line — montaż + testy |
| **PROD_REL** | Firmware + FE Release mode (tylko chip po PROD_DEV) | ❌ **NIGDY** | Tylko ostateczne pakowanie do klienta |

Reflash urządzenia zwróconego od klienta: NVS (token urządzenia) jest czyszczony → w panelu admina kliknij **„Reset tokenu”** dla tego MAC.

## Workflow produkcyjny

### Codziennie (prototypy / iteracja):
1. `pio run -e esp32s3` żeby zbudować świeże firmware
2. Odpal `flasher.py`
3. Wybierz **DEV**
4. Wciskaj USB → klik FLASH → odłączaj → następny

### Linia produkcyjna (montaż):
1. Zbuduj firmware: `pio run -e esp32s3`
2. Odpal `flasher.py`, wybierz **PROD_DEV**
3. Każda płytka: USB → FLASH → eFuse wypalony → testy QC → odłącz
4. Płytki ktore przeszły QC: ponownie podłącz, wybierz **PROD_REL** → permanent lock

### Test kamery

W każdym trybie, zaraz po starcie firmware'u, urządzenie robi jedno zdjęcie. **Skieruj kamerę na dobrze
oświetloną, zadrukowaną kartkę** — firmware ocenia treść zdjęcia, nie tylko to, że powstał plik JPEG
(egzemplarz z martwą matrycą oddawał poprawny JPEG z samymi pionowymi pasami).

| Wynik | Co znaczy | Co zrobić |
|---|---|---|
| **OK** | zdjęcie ocenione, bez zastrzeżeń (tryb awaryjny 1–2 jest tylko wspomniany) | — |
| **OK z UWAGĄ** (zadanie przechodzi) | `W=NOFOCUS` brak ostrości, `W=COLOR` zafarb, `W=DARK` ciemno, tryb awaryjny 3–4, albo firmware nie ocenia treści zdjęcia (brak pola `Q1`) / nie zna testu (sprzed 2.3.9) | obejrzyj zdjęcie, zanim wyślesz |
| `STRIPES`, `ROWS` | pionowe / poziome pasy — matryca nie oddaje obrazu | moduł kamery, taśma FFC, zasilanie analogowe 2,8 V |
| `BLACK` | czarne — zakryty obiektyw albo martwa matryca | odsłoń obiektyw, oświetl kartkę, powtórz |
| `WHITE` | całe białe / prześwietlone | odwróć od lampy, powtórz |
| `FLAT` | jednolity obraz bez szczegółów | skieruj na kartkę z drukiem, powtórz; gdy wraca — kamera |
| `DATALINE:Dn` | linia danych stale 0/1 | przerwa / zwarcie na taśmie lub złączu FFC |
| `DATASHORT:Da-Db` | linie danych zwarte ze sobą | mostek cyny na złączu FFC |
| `DECODE`, `BADJPEG`, `SMALL` | uszkodzony JPEG | taśma / złącze FFC, moduł kamery |
| `NOSENSOR`, `INIT`, `NOFRAME`, `NOMCP`, `NOMEM` | kamera nie robi zdjęcia | taśma, zasilanie, moduł kamery |

Każdy kod błędu (`KALKPROV:CAM:ERR:<KOD>`) = FAIL, **nie wysyłaj**. W PROD_REL test jest przed Release, więc
urządzenie można po naprawie przeflashować.

### Klucz Flash Encryption

- **Nigdy nie generowany automatycznie.** Nowy klucz (= nowa seria) tylko jawnie: przycisk „Wygeneruj nowy klucz FE…” w GUI (z potwierdzeniem)
- Zapisany w `keys/flash_encryption_key.bin` — dokładnie **64 B** (XTS-AES-256); inny rozmiar = FAIL
- Odcisk SHA-256 przypięty w `keys/flash_encryption_key.sha256` (przy pierwszym użyciu flasher pyta o potwierdzenie); niezgodność = FAIL
- `Klucze kalkmate/` to **NIE** backup — leży tam stary, skompromitowany klucz 32 B
- **TEN SAM klucz dla wszystkich płytek tej serii** (alternatywa: per-device random — bezpieczniej ale wymaga DB)
- **BACKUP TEGO PLIKU NA OSOBNYM NOSNIKU!** Jeśli go zgubisz, nie sflashujesz nigdy więcej tej serii.

## Audit log

`production_log.csv` zawiera:
```
timestamp, mac, port, mode, result, error, fw_version, fw_version_in_image,
sha256_bootloader, sha256_partitions, sha256_firmware, fe_key_sha256,
nvs_erased, boot_check, prov_result, tool, camera_test
```

Otwórz w Excelu — lista wszystkich sflashowanych urządzeń z timestampem. Stary log (6 kolumn) jest automatycznie migrowany do nowego nagłówka. `prov_result` to wynik prowizjonowania (np. `OK`, `ERR:BADCODE|OK`, `NO_WINDOW`) — **bez samego kodu**. `camera_test` to wynik testu kamery: `OK 2048x1536 312345B tryb0 OV5640`, przy ostrzeżeniach z końcówką ` W=NOFOCUS,DARK`, błąd jako `FAIL:STRIPES:…`. Gdy plik jest otwarty w Excelu, wpis trafia do `production_log_PENDING.csv`.

## Troubleshooting

**"Nie znaleziono esptool.py"** → edytuj `config.json` z pełną ścieżką

**Chip nie wykrywany** → ESP32-S3 wymaga trybu bootloader przy pierwszym flashu (gdy nie ma jeszcze KalkMate firmware). Trzymaj BOOT, naciśnij RESET, puść RESET, puść BOOT.

**Timeout odczytu chipa** → kabel USB-C w którym oba D+ i D- są podłączone (niektóre tanie "tylko-do-ładowania" kable nie mają data lines).

**`A fatal error occurred: ESP32-S3 chip was placed into download mode using GPIO0`** → normalna informacja, esptool sobie radzi.

**Po PROD_REL nie da się juz nic zrobić** → tak miało być. eFuses nieodwracalne. Dlatego wymaga confirmation.
