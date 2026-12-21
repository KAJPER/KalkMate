# Test sprzętowy firmware ESP-IDF 3.0.0 (z Bluetooth LE) na prawdziwym kalkulatorze

Lista do odhaczania krok po kroku. Cel: potwierdzić na PCB v4 to, czego nie dało się sprawdzić w QEMU ani
w symulatorze (`tools/ble-sim`): flash i SPIFFS, NVS po przejściu z Arduino, sprzęt (OLED, klawiatura,
kamera, bateria, prąd), radio (Wi-Fi, BLE, koegzystencja, zasięg) i ścieżki aktualizacji tam i z powrotem.

Źródła: `firmware-idf/docs/COMPAT.md` (rozdz. 6–7), `firmware-idf/ARCHITECTURE.md`, `docs/ble-protocol.md`,
`website/src/lib/firmwareChannels.ts`. Linie logu w cudzysłowach są skopiowane z kodu — jeżeli w logu
zobaczysz inne, zanotuj je.

**Kolejność egzemplarzy (jak w COMPAT 7):** najpierw **DEV z USB** (bez Flash Encryption albo FE
Development), dopiero po zaliczeniu wszystkiego — **PROD_REL właściciela** (tylko OTA), na końcu mała grupa
klientów przez kanał beta. Na PROD_REL nie ma ścieżki USB — jedyny ratunek to kolejne OTA, więc punkt 3
(powrót na Arduino 2.4.0) musi przejść na DEV, zanim cokolwiek trafi na PROD_REL.

---

## 0. Przygotowanie

- [ ] Egzemplarz DEV, kabel USB-C z danymi, naładowany akumulator (> 3,8 V).
- [ ] Zanotuj wariant baterii: z MAX17048 czy starszy v4 z dzielnikiem ADC (log `[BAT] …` w kroku 2).
- [ ] Telefon iOS z aplikacją KalkMate (`mobile/ios`) i telefon Android z aplikacją (`mobile/android`, `applicationId pl.kalkmate.app`); trzeci i czwarty telefon (dowolne, mogą być z aplikacją z TestFlight / APK) do testu limitu bondów.
- [ ] Opcjonalnie: aplikacja nRF Connect (podgląd advertisingu, RSSI), multimetr w szereg z akumulatorem (pomiar prądu), drugi router/hotspot.
- [ ] Na serwerze: `v3.0.0.bin` + `v3.0.0.sig` w `firmware-private`; dla testu OTA→OTA także wyższa wersja testowa (np. `v3.0.1.bin` + `.sig`) — podpisane tym samym kluczem co dotąd (`COMPAT.md` rozdz. 5). Beta ustawiana w panelu admina (wymaga `.sig` i wersji wyższej niż stabilna).
- [ ] Na DEV przygotuj „prawdziwe” dane w firmware **Arduino 2.4.0**: 2–3 zapamiętane sieci Wi-Fi, własny kod AI (nie `1111`), klawisz panic, zmieniony język i jasność, 3–5 wpisów historii, notatki i sprawdziany z konta, 1 zadanie w kolejce offline (wyślij zadanie bez Wi-Fi). Zrób zdjęcie/listę tych danych.
- [ ] **Kopia flasha DEV** (tylko egzemplarz bez FE — na FE odczyt jest zaszyfrowany):
  `esptool.py --chip esp32s3 read_flash 0 0x1000000 dev_backup_arduino.bin` — gdyby SPIFFS albo NVS zostały wyczyszczone, da się wrócić do stanu sprzed testu.
- [ ] Monitor portu przez cały test (zapis do pliku):
  `pio device monitor -b 115200 -f log2file -f time` (z katalogu, w którym jest odpowiedni `platformio.ini`).

## 1. Wgranie firmware 3.0.0

Wybierz **jedną** drogę (zalecana A — sprawdza prawdziwą migrację OTA z danymi z Arduino).

**A. OTA z Arduino 2.4.0 przez kanał beta (zalecane, jedyna droga dla PROD_REL)**
- [ ] Panel admina: opublikuj 3.0.0 jako betę.
- [ ] Na kalkulatorze (2.4.0): *Ustawienia → System → Aktualizacja* → strzałka ^/v → potwierdź „Wersje beta mogą zawierać błędy” (OK) → nagłówek „Kanał: Beta” → OK sprawdź → „Dostępna: v3.0.0 (beta)” → OK zainstaluj.
- [ ] Postęp na OLED, potem restart. W logu Arduino przed restartem: podpis OK (`[OTA] podpis OK - firmware zaufany`).

**B. USB (tylko DEV)**
- [ ] `firmware-idf/main/app/key_obfuscate.h` = prawdziwy klucz (z atrapą `key_obfuscate.example.h` serwer odrzuci urządzenie).
- [ ] `cd firmware-idf && pio run -e esp32s3-idf -t upload` (env `esp32s3-idf`; `-t upload` nie kasuje NVS ani SPIFFS). Uwaga: wgrywa też bootloader i tablicę partycji z IDF — to **nie** jest stan klienta (klient ma stary bootloader z Arduino, `COMPAT.md` rozdz. 4). Dlatego droga A jest ważniejsza.

## 2. Pierwszy start 3.0.0 — log i dane z Arduino

Oczekiwane linie (kolejność orientacyjna):
- [ ] `=== KalkMate startup ===`
- [ ] `[FW] v3.0.0 build <data> <czas>`
- [ ] `[BOOT] reset=…` (po OTA zwykle `SW`)
- [ ] `[EARLY] VBAT = <mV> mV (…)` i `[BAT] MAX17048 wykryty: <mV> mV, <pct>%` **albo** `[BAT] brak MAX17048 -> pomiar ADC (GPIO3)`
- [ ] po OTA: `[OTA] boot po OTA (niezwalidowany) — proba 1/3`
- [ ] `[CFG] bright=… lang=… solveMode=… sleep=…/…` — **te same wartości co w Arduino** (porównaj z notatkami z kroku 0)
- [ ] `[BOOT-T] setup@…ms: …` (czasy startu — zapisz)
- [ ] **NIE może być:** `[NVS] korupcja — czyszcze i reinicjalizuje` (oznacza skasowanie całego NVS: Wi-Fi, kod AI → `1111`, token). Jeśli jest — STOP, wyślij log (rozdz. 12).
- [ ] **NIE może być** okna prowizjonowania (`[PROV] Pierwszy boot — okno 6s…`) — flaga `kalkprov/done` z Arduino ma zostać.
- [ ] Ekran „0” pojawia się tak szybko jak w Arduino (bez migania, bez pustego ekranu > 1 s).

Dane z Arduino (`COMPAT.md` rozdz. 6):
- [ ] Kod AI z Arduino otwiera menu (nie `1111`).
- [ ] Klawisz panic działa jak przed OTA.
- [ ] Język, jasność, obrót ekranu, tryb rozwiązań, usypianie — bez zmian.
- [ ] Wi-Fi: w trybie AI łączy się samo z zapamiętaną siecią (`[WiFi-auto] lacze z zapisanymi danymi`), lista 2–3 sieci widoczna w *Ustawienia → WiFi i konto → Sieć WiFi*; w logu `[WiFi] TX power: OK …`.
- [ ] Pierwsze zapytanie do serwera (rejestracja/status konta) **bez 401** — token urządzenia przeszedł. Po nim: `[OTA] niezwalidowany boot po OTA — rejestracja w celu walidacji` i `[OTA] firmware zawalidowany (HTTPS 200 z api.kalkmate.pl)`.
- [ ] *Status konta* pokazuje to samo konto co przed OTA.
- [ ] Restart ×3 (wyłącz/włącz) — dalej `[FW] v3.0.0`, brak `BOOT LOOP WYKRYTY — rollback!` (bootloader nie cofnął wersji).
- [ ] Szybki test wersji bez menu: wyślij w monitorze `KALKPING` → odpowiedź `KALKPONG:3.0.0`.

## 3. SPIFFS na prawdziwym flashu

W QEMU SPIFFS nie dało się zamontować, więc to jest **pierwszy** prawdziwy test. Parametry SPIFFS
(strona 256 B, nazwa 32, meta 4, magic) są takie same jak w Arduino, partycja `spiffs` @ 0xC90000 bez zmian.

Uwaga: kilka modułów (`data/notes`, `data/tests`, `solve/solve_screen`, `data/offline_queue`) montuje
SPIFFS z **formatowaniem przy nieudanym montażu**, a na czas formatowania logi są wyciszone. Nieudany
montaż = ciche skasowanie notatek, historii, sprawdzianów, kolejki i logu zdarzeń. Dlatego porównuj
dane, nie tylko log.

- [ ] W logu **nie ma**: `E (…) FS: Mounting SPIFFS failed! Error: …`, `[NOTES] SPIFFS mount failed`, `[HIST] brak SPIFFS — wpis pominiety`, `[HIST] BLAD …`.
- [ ] Historia: te same 3–5 wpisów co w Arduino, treść rozwiązań się otwiera.
- [ ] Notatki i sprawdziany: ta sama liczba i treść (przed synchronizacją z serwerem — wejdź do nich zanim połączysz Wi-Fi, żeby nie pomylić z danymi pobranymi na nowo).
- [ ] Kolejka offline: zadanie z kroku 0 nadal jest („Kolejka offline” w Ustawieniach / propozycja wysłania), po połączeniu wysyła się (`[SOL] POST … req=<ten sam id>`, `[SOL] HTTP 200`).
- [ ] Nowy wpis historii zapisuje się i przetrwa restart.
- [ ] Synchronizacja notatek: `[NOTES] sync GET …`, `[NOTES] zapisano N notatek (… B)`.
- [ ] Jeśli cokolwiek zniknęło — STOP, wyślij log i (DEV) zrzut partycji: `esptool.py --chip esp32s3 read_flash 0xC90000 0x360000 spiffs_after.bin`.

## 4. Sprzęt

### 4.1 OLED i przetwornica 12 V
- [ ] Ekran startuje czysto (kolejność: boost GPIO47 → 20 ms → SPI → reset ≥ 100 µs → init). Brak śmieci, brak „śniegu”.
- [ ] *Ustawienia → Diagnostyka → Test ekranu* — wszystkie wzory poprawne, brak martwych linii.
- [ ] Jasność (min/max) i obrót 180° działają i są zapamiętywane po restarcie.
- [ ] Po auto-uśpieniu ekran gaśnie (`[POWER] sleep: OLED off + boost off`) i wraca po klawiszu (`[POWER] wake`).

### 4.2 Klawiatura (27 klawiszy)
- [ ] *Ustawienia → Diagnostyka → Test klawiatury* — licznik dochodzi do **27/27**.
- [ ] Brak podwójnych naciśnięć i klawiszy „duchów” przy szybkim pisaniu w trybie kalkulatora.
- [ ] Klawisz panic z dowolnego ekranu wraca do kalkulatora (`PANIC! -> tryb kalkulatora`).
- [ ] C/CE przytrzymane 5 s w trybie kalkulatora otwiera potwierdzenie resetu — **tu tylko anuluj (C/CE)**; pełny reset w kroku 9.

### 4.3 Kamera i rozwiązanie zadania (Wi-Fi)
- [ ] *Ustawienia → Diagnostyka → Test kamery* — wynik OK (log `[CAM] OK …`, `[CAM] test: …`).
- [ ] Zadanie ze zdjęcia: podgląd (`[CAM] OK GRAYSCALE/QQVGA (preview) …`), zdjęcie (`[CAM] … -> JPEG <KB> KB …`), kamera wyłączona przed Wi-Fi (`[CAM] deinit` przed łączeniem), wysyłka (`[SOL] POST …`), `[SOL] HTTP 200`, rozwiązanie czytelne na OLED, wpis w historii.
- [ ] Zadanie tekstowe — to samo bez kamery.
- [ ] Brak resetów watchdoga przy długim rozwiązaniu (`[BOOT] reset=TASK_WDT` po restarcie byłby błędem).

### 4.4 Bateria
- [ ] *Ustawienia → Bateria*: napięcie i % zgodne z multimetrem na akumulatorze (± 50 mV).
- [ ] Wariant MAX17048: `[BAT] MAX17048 wykryty …`; ładowanie z USB pokazywane (CHRG GPIO3, VBUS GPIO38).
- [ ] Wariant ADC (starszy v4): `[BAT] brak MAX17048 -> pomiar ADC (GPIO3)`; odczyt sensowny. Jeśli masz oba warianty — przetestuj oba.
- [ ] Niska bateria (zasilacz laboratoryjny zamiast akumulatora, schodzenie napięcia): `[POWER] VBAT=… mV nisko — potwierdzam za … s`, potem ekran niskiej baterii i deep sleep (`[EARLY] LOW BATTERY -> splash + deep sleep` przy starcie).

### 4.5 Prąd (multimetr w szereg z akumulatorem, USB odłączone)
Zapisz wartości i porównaj z Arduino 2.4.0 na tym samym egzemplarzu:

| Stan | Arduino 2.4.0 | IDF 3.0.0 | Uwagi |
|---|---|---|---|
| Tryb kalkulatora, BLE „Tylko w trybie AI” (stos zatrzymany) | | | powinno być ≈ jak Arduino |
| Menu AI, bez sparowanego telefonu | | | |
| Menu AI, z bondem, bez połączenia (RECONNECT 1 s) | — | | szac. +0,1–0,3 mA |
| Połączony telefon, bezczynny | — | | szac. +1–3 mA |
| Transfer (tunel/OTA przez telefon) | — | | szac. +10–25 mA |
| Tryb parowania (pierwsze 30 s / potem) | — | | |
| Auto-uśpienie | | | BLE rozłączone i wyłączone |
| Deep sleep (niska bateria) | | | |

## 5. Aktualizacje Wi-Fi: stable ↔ beta i powrót na Arduino

- [ ] **IDF → IDF (beta):** opublikuj `3.0.1` jako betę; *Ustawienia → System → Aktualizacja* (kanał Beta) → „Dostępna: v3.0.1 (beta)” → instaluj → restart → `[FW] v3.0.1`, walidacja jak w kroku 2.
- [ ] **Przerwanie pobierania:** w trakcie pobierania wyłącz router → komunikat błędu, restart → stara wersja działa.
- [ ] **Zły podpis** (serwer testowy z podmienionym `.sig`) → „PODPIS NIEPOPRAWNY!”, w logu `[OTA] WERYFIKACJA PODPISU NIEUDANA: -0x…`, partycja startowa bez zmian.
- [ ] **Powrót na stabilną Arduino 2.4.0 przez OTA:** *Ustawienia → System → Aktualizacja* → ^/v → „Kanał: Stabilny” → kalkulator sam sprawdza serwer → „Powrót do stabilnej: v2.4.0” → OK zainstaluj. (Serwer zwraca `downgrade: true`, gdy kanał = stable, a wersja urządzenia jest wyższa — `website/src/app/api/device/firmware/check/route.ts`.)
  - [ ] Po restarcie: firmware Arduino 2.4.0, Wi-Fi, kod AI, historia, notatki, kolejka — działają (Arduino ignoruje nowe namespace `kalkble`, `nimble_bond` i pole `"i"` w `/notes.json`).
  - [ ] Z Arduino 2.4.0 ponownie OTA na 3.0.x (kanał Beta) — działa. **To jest droga ratunkowa dla PROD_REL — bez tego punktu nie wolno iść dalej.**
- [ ] **Powrót przez USB (tylko DEV):** z katalogu głównego repo `pio run -e esp32s3 -t upload` (Arduino) — dane NVS/SPIFFS zostają; potem ponownie krok 1.
- [ ] **Rollback po boot-loopie** (obraz testowy, który restartuje się w starcie): po 3 startach `[OTA] BOOT LOOP WYKRYTY — rollback!`, `[OTA] rollback -> app… @ 0x…`, poprzednia wersja działa.
- [ ] **Zanik zasilania przy ~50 % zapisu** (odłącz akumulator, USB odłączone) → start na starej wersji.

## 6. Bluetooth — parowanie i bondy

Domyślnie BLE działa „Tylko w trybie AI” — stos startuje po wpisaniu kodu AI. Przy starcie stosu w logu:
`[BLE] start: internal <A> -> <B> B (largest <C> -> <D>)` — **zapisz liczby** (budżet pamięci,
`docs/ble-protocol.md` 14.1); jeśli `<D>` < 40 960 B, w logu zdarzeń pojawi się wpis o małym bloku.
Przy powrocie do kalkulatora: `[BLE] stop: internal <N> B`.

### 6.1 iOS
- [ ] Kalkulator: *Ustawienia → WiFi i konto → Telefon → Połącz z telefonem* → „Otwórz aplikację KalkMate i wybierz KalkMate-XXXX” (XXXX = 4 ostatnie znaki Device ID z *Device ID + QR*), licznik 120 s.
- [ ] nRF Connect (opcjonalnie): w tym oknie widać nazwę `KalkMate-XXXX` i UUID serwisu `306e0100-…`; poza oknem — **brak nazwy i UUID**, adres się zmienia (RPA).
- [ ] Aplikacja iOS: wybór urządzenia → systemowy dialog **wpisania** kodu (nie „potwierdź liczbę”!). Na OLED duży kod „123 456” + „Wpisz ten kod w telefonie” + odliczanie 30 s.
- [ ] Wpisz kod → OLED „Sparowano: <nazwa iPhone’a>”; aplikacja pokazuje status (bateria, wersja 3.0.0).
- [ ] Zły kod (wpisz inny) → OLED „Parowanie nieudane / spróbuj ponownie”, okno 120 s biegnie dalej; drugi raz z poprawnym kodem — działa.
- [ ] Wyjście z menu do kalkulatora → telefon rozłączony (stos zatrzymany); ponowne wejście w tryb AI → iPhone łączy się sam w ciągu kilku sekund (bez kodu).

### 6.2 Android
- [ ] To samo co 6.1 w aplikacji Android (`createBond` — dialog albo powiadomienie systemowe z polem kodu; na niektórych telefonach tylko powiadomienie).
- [ ] Ponowne łączenie w tle (`autoConnect`) po wyjściu i wejściu w tryb AI.

### 6.3 Limit 3 telefonów (4. bond)
- [ ] Sparuj 3. telefon → *Sparowane telefony* pokazuje 3/3.
- [ ] Próba „Połącz z telefonem” przy 3 bondach → „Limit 3 telefonów / Usuń jeden, aby dodać nowy.” i lista; **C/CE bez usuwania → parowanie się nie rozpoczyna**.
- [ ] Sprawdź, że **wszystkie 3 stare telefony nadal się łączą** (żaden bond nie został po cichu usunięty — stos ma politykę nadpisywania najstarszego przy przepełnieniu, `ble_store_util_status_rr`; UI ma do tego nie dopuścić).
- [ ] Usuń jeden telefon z listy (OK → „Usunąć telefon?” OK) → sparuj 4. telefon → działa; usunięty telefon nie może się połączyć (iOS: komunikat, że trzeba „Zapomnieć urządzenie” w ustawieniach Bluetooth).
- [ ] Usuwanie z telefonu (`bonds.remove` z aplikacji) — własny bond: aplikacja dostaje rozłączenie.

### 6.4 Bezpieczeństwo łącza (szybkie testy negatywne)
- [ ] Obcy telefon (nRF Connect, bez bondu) łączy się poza oknem parowania → rozłączenie po ok. 5 s, brak dostępu do charakterystyk.
- [ ] Odblokowanie: w aplikacji 5 złych kodów AI → blokada (komunikat z czasem), poprawny kod po upływie blokady działa. Kod AI nie pojawia się w logu.
- [ ] Panic podczas połączenia → telefon natychmiast rozłączony, kalkulator nie ogłasza się do następnego wejścia w tryb AI.
- [ ] Tryb Bluetooth „Wyłączony” → brak advertisingu (nRF Connect), w logu brak `[BLE] start`.
- [ ] Tryb „Zawsze” → telefon łączy się także w trybie kalkulatora („0”); operacje wrażliwe wymagają odblokowania.

## 7. Internet przez telefon (tunel)

- [ ] Wyłącz Wi-Fi (albo wyjdź z zasięgu), telefon połączony z kalkulatorem i z internetem (LTE).
- [ ] *Ustawienia → WiFi i konto → Telefon → Wysyłka zadań*: sprawdź każdą opcję — „Pytaj” (pytanie „Wysłać przez telefon?”), „Automatycznie”, „Tylko Wi-Fi” (nie używa telefonu), „Najpierw telefon”.
- [ ] Zadanie tekstowe przez telefon → `[SOL] POST …`, `[SOL] HTTP 200`, rozwiązanie na OLED.
- [ ] Zadanie ze zdjęciem (100–400 KB) przez telefon → jw.; zanotuj czas wysyłki (iOS / Android).
- [ ] Panel admina: rozwiązanie zapisane z transportem `ble` (nagłówek `x-transport: ble`, jeśli serwer ma już kolumnę).
- [ ] Telefon bez internetu → komunikat błędu, zadanie trafia do kolejki offline; po przywróceniu internetu kalkulator proponuje „Wysłać N zaległych zadań…” — wysyła **tym samym** `req=` (bez podwójnego naliczenia).
- [ ] iOS: aplikacja w tle (ekran zablokowany) — tunel działa; aplikacja zamknięta wymuszenie (swipe up) → kalkulator po ok. 20 s pokazuje błąd/kolejkuje.
- [ ] Rejestracja / status konta przez tunel (bez Wi-Fi) → bez 401.

## 8. Synchronizacja z telefonem (ustawienia, historia, notatki)

- [ ] Ustawienia zmienione w aplikacji (jasność, język, usypianie, kanał beta, tryb BLE) — natychmiast widoczne na kalkulatorze i zapisane po restarcie.
- [ ] Wi-Fi z aplikacji: lista sieci (bez haseł), dodanie sieci z hasłem → kalkulator się łączy; usunięcie sieci.
- [ ] Zmiana kodu AI z aplikacji → wymaga obecnego kodu **i** potwierdzenia na klawiaturze kalkulatora; nowy kod działa na klawiaturze.
- [ ] Historia: lista 5 wpisów i treść w aplikacji zgodne z kalkulatorem.
- [ ] Notatki: dodanie, edycja, usunięcie z aplikacji (urządzenie powiązane z kontem → zmiana widoczna też w panelu www; bez konta → zmiana lokalna). Polskie znaki w tytułach — w aplikacji oryginał, na OLED transliteracja.
- [ ] Sprawdziany: lista i treść, „synchronizuj”.

## 9. Aktualizacja przez telefon (OTA przez BLE)

Przygotowanie: na serwerze wyższa wersja (np. 3.0.1) w kanale urządzenia.
- [ ] Aplikacja → Aktualizacja: pobiera bilet i plik (pasek pobierania w telefonie).
- [ ] Na OLED zawsze pytanie „Aktualizacja z telefonu” v3.0.0 > v3.0.1 — **bez OK na kalkulatorze nic się nie instaluje** (sprawdź też C/CE = anuluj i brak reakcji przez 75 s = anulowanie).
- [ ] Postęp na OLED i w aplikacji; Wi-Fi wyłączone na czas transferu; brak auto-uśpienia.
- [ ] **Przerwanie i wznowienie:** przy ~40 % wyłącz Bluetooth w telefonie → OLED „Połączenie przerwane - czekam m:ss” (5:00) → włącz Bluetooth → aplikacja wznawia **od miejsca przerwania**, nie od zera (sprawdź procent).
- [ ] Przerwanie > 5 min → aktualizacja przerwana (komunikat na OLED), urządzenie działa na starej wersji; ponowna próba od zera działa.
- [ ] Panic w trakcie → przerwanie, stara wersja działa.
- [ ] Bateria < 3,70 V bez USB → odmowa (aplikacja pokazuje napięcie); z USB → dozwolone.
- [ ] Sukces → restart → `[FW] v3.0.1`, `[OTA] boot po OTA (niezwalidowany) — proba 1/3`; aplikacja po ponownym połączeniu odświeża konto **przez tunel** → `[OTA] firmware zawalidowany (HTTPS 200 z api.kalkmate.pl)` (test bez Wi-Fi!).
- [ ] Downgrade przez telefon (np. do 2.4.0 po powrocie kanału na stable): dodatkowy ekran „STARSZA WERSJA v2.4.0” + „Ta wersja nie obsługuje telefonu” → po instalacji działa Arduino 2.4.0.
- [ ] Obraz z błędnym podpisem / SHA (serwer testowy) → odrzucony przy zatwierdzaniu, urządzenie zostaje na starej wersji.
- [ ] Log zdarzeń (`/evlog.txt`, wysyłany na serwer przy rejestracji): wpisy `OTA start 3.0.0 -> 3.0.1 (<B> B)`, `OTA OK 3.0.1` albo `OTA przerwana: <powód> (<x>/<y> B)`.

## 10. Reset fabryczny kasuje bondy

- [ ] Mając 2–3 sparowane telefony: tryb kalkulatora → **C/CE 5 s** → OK.
- [ ] Log: `[FACTORY] start`, `[FACTORY] NVS kalkmate: wyczyszczony` (i `kalkhist`, `kalkmap`, `kalkoq`), `[FACTORY] flaga unpair ustawiona`, **`[FACTORY] BLE: bondy i kalkble wyczyszczone`**, `[FACTORY] SPIFFS: usunieto <N> plikow`, `[FACTORY] done`.
- [ ] Po restarcie: kod AI `1111`, *Sparowane telefony* pusta (0/3), tryb Bluetooth wrócił do „Tylko w trybie AI”.
- [ ] Stare telefony **nie** mogą się połączyć; iOS pokazuje instrukcję „Zapomnij to urządzenie”, Android — prowadzi do ustawień Bluetooth. Po „zapomnieniu” można sparować od nowa.
- [ ] To samo z *Ustawienia → System → Reset fabryczny*.

## 11. Koegzystencja i zasięg

- [ ] Telefon połączony + rozwiązanie zadania przez **Wi-Fi** (ze zdjęciem) → działa; telefon nie rozłącza się (komendy z aplikacji w tym czasie mogą dostać „zajęte”).
- [ ] Skan Wi-Fi z aplikacji przy połączonym BLE → lista sieci, łącze BLE zostaje.
- [ ] Podgląd kamery przy połączonym telefonie (ok. 1 min) → zanotuj, czy BLE się rozłącza (kamera XCLK zakłóca 2,4 GHz); jeśli tak — telefon wraca sam po wyłączeniu kamery.
- [ ] Zdjęcie wysyłane przez telefon (kamera → tunel) — działa bez ręcznego łączenia.
- [ ] Zasięg (telefon w ręce, kalkulator na ławce, BLE +3 dBm): 1 m / 5 m / 10 m / 15 m w linii wzroku i 1 ściana. Dla każdej odległości: połączenie tak/nie, RSSI z nRF Connect, czas wysyłki zdjęcia przez telefon.

| Odległość | Łączy się | RSSI [dBm] | Zdjęcie przez telefon [s] |
|---|---|---|---|
| 1 m | | | |
| 5 m | | | |
| 10 m | | | |
| 15 m | | | |
| za ścianą | | | |

- [ ] Kilka dni normalnego używania na PROD_REL (po zaliczeniu wszystkiego na DEV): kamera, solve, deep sleep, notatki, telefon.

## 12. Co odesłać, gdy coś nie działa

- Numer kroku (np. „6.3, drugi punkt”) i co dokładnie się stało (co na OLED, co w aplikacji). Zdjęcie ekranu kalkulatora.
- **Pełny log z monitora od startu** (plik z `-f log2file`), nie tylko fragment.
- Wersja firmware (`KALKPONG:` albo *O programie*), egzemplarz (DEV/PROD_REL), wariant baterii (MAX17048/ADC).
- Telefon: model, wersja iOS/Androida, wersja aplikacji KalkMate.
- Po restarcie z błędem (`[BOOT] reset=PANIC` / `TASK_WDT`): zrzut coredump (DEV) — `esptool.py --chip esp32s3 read_flash 0xFF0000 0x10000 coredump.bin` oraz informacja, z którego commita był build (`firmware.elf` z `firmware-idf/.pio/build/esp32s3-idf/`).
- Dla problemów z SPIFFS/NVS: zrzut partycji (krok 3) i kopia sprzed testu (krok 0).
- Liczby z `[BLE] start: …` i pomiary prądu (tabela 4.5).
- **Nie wysyłaj:** kodu AI, haseł Wi-Fi, tokenu urządzenia, plików z `keys/`.
