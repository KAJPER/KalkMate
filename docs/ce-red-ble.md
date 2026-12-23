# CE / RED — co trzeba zrobić, zanim firmware 3.0.0 (Bluetooth LE) trafi do kanału stable

Praktyczna lista kontrolna dla właściciela. Dotyczy firmware `firmware-idf/` 3.0.0, który po raz pierwszy
uruchamia radio Bluetooth Low Energy w module ESP32-S3-WROOM-1-N16R8 (dotychczasowy firmware Arduino 2.x
używa tylko Wi-Fi, a dokumentacja CE stwierdza, że BLE jest nieużywane).

> **To nie jest porada prawna.** Dokument porządkuje wymagania dyrektywy RED 2014/53/UE i stan dokumentacji
> w repozytorium. Decyzję o zakresie badań i o tym, czy wystarczy moduł A (wewnętrzna kontrola produkcji),
> podejmuje producent — najlepiej po konsultacji z akredytowanym laboratorium. W niektórych sytuacjach
> (opisanych niżej) potrzebna może być jednostka notyfikowana. Nie wpisujemy tu numerów raportów, których
> nie mamy — miejsca do uzupełnienia oznaczono **TODO**.

**Zasada na teraz:** dopóki punkty z rozdziału 9 nie są zamknięte, 3.0.0 zostaje **wyłącznie w kanale beta**
(panel admina → Firmware → Beta; `website/src/lib/firmwareChannels.ts`) i na egzemplarzach testowych.

---

## 1. Co się zmienia z punktu widzenia RED

| Obszar RED | Przed (fw 2.x) | Po (fw 3.0.0) | Co zrobić |
|---|---|---|---|
| Art. 3.2 — efektywne wykorzystanie widma | Wi-Fi 2412–2472 MHz | Wi-Fi + **BLE 2402–2480 MHz** (to samo pasmo 2400–2483,5 MHz) | Rozdz. 3 |
| Art. 3.1(b) — EMC | Wi-Fi | Wi-Fi + BLE | Rozdz. 4 |
| Art. 3.1(a) — bezpieczeństwo i zdrowie (ekspozycja RF) | Wi-Fi | Wi-Fi + BLE (nie nadają jednocześnie — jedno radio, podział czasu) | Rozdz. 5 |
| Art. 3.3(d)(e)(f) — cyberbezpieczeństwo (rozp. 2022/30, EN 18031) | brak interfejsu BLE | **nowy interfejs przyjmujący połączenia (serwer GATT)**, tunel internetu przez telefon, OTA przez telefon | `docs/cybersecurity_assessment.md` (rewizja 3 — projekt) |
| Deklaracja Zgodności UE | „Bluetooth LE modułu nieużywany” | trzeba wymienić BLE, pasmo i moc | Rozdz. 7 |
| Instrukcja (art. 10 ust. 8) | „Wi-Fi 2,4 GHz” bez mocy | pasma + maks. moc **dla Wi-Fi i BLE** | Rozdz. 8 |
| Opis oprogramowania (dokumentacja techniczna) | „Bluetooth LE nieużywany” | sekcja BLE | Rozdz. 9 |

---

## 2. Dane radiowe — co wiemy (z dokumentów w repo i z kodu)

### 2.1 Moduł — certyfikat CE w repozytorium

Plik: `certyfikacja/certyfikaty-esp/ESP32-S3-WROOM-1 CE Certification.pdf` — EU Type Examination Certificate
(RED, Annex III moduł B), jednostka notyfikowana nr 0980, wydany 2022-01-26, sprzęt modułu V1.3.

| Parametr | Bluetooth LE | Wi-Fi |
|---|---|---|
| Pasmo | 2402–2480 MHz | 2412–2472 MHz |
| Moc znamionowa (rated) | **10 dBm EIRP** | 19,9 dBm EIRP |
| Modulacja | GFSK | DSSS, OFDM |
| Odstęp kanałów | 2 MHz | 5 MHz |
| Antena | PCB, **3,26 dBi** | PCB, 3,26 dBi |

Normy zastosowane dla modułu (wg certyfikatu): EN 300 328 V2.2.2 (art. 3.2), ETSI EN 301 489-1 V2.2.3 i
EN 301 489-17 V3.2.4 + EN 55032:2015+A11:2020 + EN 55035:2017+A11:2020 (art. 3.1(b)),
EN IEC 62368-1:2020+A11:2020 (bezpieczeństwo), EN 50665:2017 + EN IEC 62311:2020 (zdrowie).
Raporty laboratorium wymienione w załączniku certyfikatu (TCF) są raportami **Espressif** dla modułu —
żeby się na nie powołać, poproś Espressif/dystrybutora o ich kopie (TODO: zdobyć raporty
radiowy, EMC, zdrowie i bezpieczeństwo wymienione w załączniku certyfikatu albo aktualniejsze).

Kartę katalogową modułu (datasheet ESP32-S3-WROOM-1) warto dołączyć do teczki technicznej; zakres mocy
możliwy do ustawienia w układzie jest szerszy niż wartość znamionowa z certyfikatu — **liczy się, żeby
firmware nie przekraczał wartości, dla których moduł badano** (TODO: dołączyć aktualny datasheet z
espressif.com do `certyfikacja/certyfikaty-esp/`).

### 2.2 Moc nadawania ustawiona w firmware 3.0.0 (sprawdzone w kodzie)

| Radio | Ustawienie | Gdzie | Wartość |
|---|---|---|---|
| **BLE** | `KALK_BLE_TX_POWER_DBM` | `firmware-idf/main/app/config.h:40` | **+3 dBm** (przewodzone) |
| BLE | mapowanie na poziom kontrolera | `firmware-idf/main/ble/ble_core.cpp: txPowerLevel()` | `ESP_PWR_LVL_P3` |
| BLE | zastosowanie | `ble_core.cpp: onSync()` — `esp_ble_tx_power_set()` dla `DEFAULT`, `ADV`, `CONN_HDL0` | przed startem advertisingu |
| BLE | blokada kompilacji | `static_assert(KALK_BLE_TX_POWER_DBM <= 9, …)` | maks. +9 dBm |
| BLE | domyślny poziom kontrolera (sdkconfig) | `firmware-idf/sdkconfig.esp32s3-idf`: `CONFIG_BT_CTRL_DFT_TX_POWER_LEVEL_P9=y` | **+9 dBm** (nadpisywany w `onSync`) |
| Wi-Fi | `KALK_WIFI_TX_POWER` | `firmware-idf/main/net/wifi_persist.cpp:40` | `WIFI_POWER_8_5dBm` (8,5 dBm) |

Szacunek EIRP = moc przewodzona + zysk anteny 3,26 dBi (bez strat dopasowania — wartość orientacyjna,
**do potwierdzenia pomiarem**):

| | Przewodzona | EIRP (szac.) | Limit z certyfikatu modułu |
|---|---|---|---|
| BLE (fw 3.0.0) | +3 dBm | ≈ 6,3 dBm (≈ 4,3 mW) | 10 dBm |
| BLE przy maks. dopuszczonym przez `static_assert` | +9 dBm | ≈ 12,3 dBm | **10 dBm — przekroczone** |
| Wi-Fi | 8,5 dBm | ≈ 11,8 dBm (≈ 15 mW) | 19,9 dBm |

Oba radia mieszczą się też w ogólnym limicie dla szerokopasmowej transmisji danych 2,4 GHz w UE
(100 mW EIRP, decyzja 2006/771/WE z późn. zm. / ERC/REC 70-03 zał. 3). W paśmie 2400–2483,5 MHz nie ma
w UE ograniczeń wprowadzania do użytku — informacja o ograniczeniach z art. 10 ust. 10 nie jest potrzebna.

### 2.3 Zalecenia dla firmware przed stable (do decyzji właściciela, nie zmieniane w tym dokumencie)

1. **Obniżyć limit w `static_assert` do +6 dBm** (6 + 3,26 ≈ 9,3 dBm EIRP < 10 dBm). Obecne +9 dBm pozwala
   przypadkowo wyjść poza wartość, dla której moduł badano. Komentarz w `config.h` („nigdy powyżej +9 dBm
   — deklaracja CE”) i w `docs/ble-protocol.md` 4.2/18 trzeba poprawić tak samo.
2. **Ustawić domyślny poziom kontrolera na P3** w `sdkconfig.defaults`
   (`CONFIG_BT_CTRL_DFT_TX_POWER_LEVEL_P3=y`) — dziś domyślnie jest P9 i tylko wywołanie w `onSync()`
   obniża moc; jego wynik nie jest sprawdzany.
3. Sprawdzać wynik `esp_ble_tx_power_set()` i wypisać odczyt `esp_ble_tx_power_get(ESP_BLE_PWR_TYPE_ADV)`
   w logu startu stosu (`[BLE] start: …`) — łatwy dowód dla laboratorium i dla testu sprzętowego.
4. Dla laboratorium przygotować build testowy z trybem ciągłej emisji / BLE Direct Test Mode
   (Espressif udostępnia narzędzia RF test dla ESP32-S3) — laboratorium zwykle o to prosi (TODO: ustalić
   z laboratorium, jakiego trybu testowego potrzebuje).

---

## 3. Art. 3.2 — radio: podejście „moduł wbudowany w produkt”

ESP32-S3-WROOM-1 jest modułem z własną oceną zgodności RED (certyfikat w 2.1). Typowa praktyka
(m.in. ETSI EG 203 367 — wytyczne stosowania norm zharmonizowanych do urządzeń wieloradiowych i
urządzeń z wbudowanymi modułami) pozwala wykorzystać badania modułu, **jeśli** spełnione są warunki:

- [ ] Moduł jest używany **bez modyfikacji** (fabryczny ekran, ta sama wersja sprzętowa lub zgodna — sprawdź oznaczenie na module vs „Hardware version V1.3” w certyfikacie).
- [ ] **Ta sama antena** — wbudowana antena PCB modułu, bez zewnętrznej anteny, bez złącza antenowego.
- [ ] Antena ma zachowany **obszar wolny od miedzi/elementów** zgodnie z wytycznymi Espressif (hardware design guidelines ESP32-S3) — sprawdzić projekt PCB v4 i obudowę (brak metalu przy antenie, odległość od baterii, OLED, taśm FFC). TODO: zdjęcie/rysunek rozmieszczenia do teczki.
- [ ] Konfiguracja radiowa w granicach badanych dla modułu: moc (2.2 — po wdrożeniu zaleceń 2.3), te same tryby (BLE: legacy advertising, PHY 1M/2M; brak Coded PHY; Wi-Fi 802.11 b/g/n 20 MHz) i oprogramowanie radiowe Espressif (kontroler BT / PHY z ESP-IDF 5.5).
- [ ] Zasilanie modułu w zakresie z karty katalogowej (3,3 V z regulatora; spadki przy nadawaniu — brownout jest wyłączony programowo, R11 w ocenie cyberbezpieczeństwa).

Nawet przy spełnieniu warunków na poziomie **produktu** zwykle wykonuje się / dokumentuje:

- [ ] **EN 300 328 V2.2.2 — emisje niepożądane (spurious) promieniowane** nadajnika i odbiornika dla kompletnego urządzenia (moduł + płytka + kamera, OLED z przetwornicą 12 V, ładowarka). To zależy od produktu, nie od modułu. Badanie dla Wi-Fi **i** BLE (dwie technologie). TODO: laboratorium, numer raportu.
- [ ] Ocena, czy badania przewodzone modułu (moc, gęstość widmowa mocy, zajmowane pasmo, hopping/adaptywność) można przenieść — EG 203 367; laboratorium może poprosić o pomiar mocy promieniowanej (EIRP) na produkcie. EN 300 328 ma różne wymagania zależnie od mocy (m.in. dla urządzeń ≤ 10 dBm EIRP) — kolejny powód, by BLE nie przekraczało 10 dBm EIRP (sprawdzić z laboratorium zakres zwolnień).
- [ ] **Praca jednoczesna** Wi-Fi + BLE: radio jest jedno (koegzystencja programowa, podział czasu — `CONFIG_ESP_COEX_SW_COEXIST_ENABLE`), więc nie ma jednoczesnej emisji na dwóch nadajnikach; opisać to w dokumentacji i pozwolić laboratorium zdecydować, czy potrzebny jest test w trybie „oba włączone”.
- [ ] Wersja normy: sprawdzić w aktualnym wykazie norm zharmonizowanych RED (Dz.U. UE), czy EN 300 328 V2.2.2 nadal jest cytowana (TODO).

Jeśli któryś warunek nie jest spełniony (np. obudowa/płytka wyraźnie wpływa na antenę, inna antena, moc
powyżej badanej) — potrzebne są pełne badania radiowe produktu. Jeśli producent **nie stosuje** w całości
norm zharmonizowanych dla art. 3.2, potrzebna jest jednostka notyfikowana (moduł B+C albo H).

---

## 4. Art. 3.1(b) — EMC

- [ ] **ETSI EN 301 489-1 + EN 301 489-17** na kompletnym produkcie — emisje (zasilanie USB, promieniowane) i odporność (ESD na klawiaturze/obudowie, pole RF, przepięcia na USB). Kryteria działania podczas testu: Wi-Fi połączone **oraz** BLE połączone z telefonem (tryb „Zawsze”, tunel/OTA w toku) — kryteria trzeba spisać przed testem (TODO).
- [ ] Moduł był badany także wg EN 55032/EN 55035 — dla produktu (kalkulator z kamerą i wyświetlaczem) laboratorium oceni, czy stosować je obok EN 301 489 (TODO: decyzja laboratorium).
- [ ] Obecna DoC wymienia EN 301 489-1 v2.2.3 i -17 v3.2.4 — jeśli powołujemy się na badanie produktu, wpisać numer raportu produktu (TODO), nie modułu.

---

## 5. Art. 3.1(a) — bezpieczeństwo i ekspozycja RF

- **Bezpieczeństwo elektryczne (EN IEC 62368-1)** — BLE nie zmienia oceny (te same zasilanie, akumulator, obudowa). Sprawdzić tylko, czy dokumentacja produktu (nie tylko modułu) istnieje: akumulator Li-Po, ładowarka MCP73831, ochrona DW01A (TODO: raport/ocena produktu, IEC 62133-2 dla ogniwa — dokument dostawcy ogniwa).
- **Ekspozycja RF** — urządzenie trzymane w dłoni, blisko ciała. Orientacyjnie:
  - suma maks. EIRP: Wi-Fi ≈ 15 mW + BLE ≈ 4,3 mW ≈ 19 mW, a w praktyce radia nie nadają jednocześnie (podział czasu), więc średnia moc jest niższa;
  - EN 62479 (urządzenia małej mocy) przewiduje wyłączenie z dalszej oceny przy średniej mocy nie większej niż 20 mW (ogół populacji) — **oba radia razem mieszczą się, ale bez dużego zapasu**; przy BLE +9 dBm (≈ 12,3 dBm EIRP ≈ 17 mW) suma przekroczyłaby 20 mW → kolejny argument za zaleceniem 2.3 p.1.
  - [ ] Spisać krótką ocenę wg EN 62479 / EN IEC 62311 dla kompletnego produktu z **oboma** radiami (moc średnia, cykl pracy, odległość od ciała) — może ją zrobić laboratorium albo producent na podstawie raportu modułu (TODO). DoC wymienia dziś „EN 62311:2020” — sprawdzić dokładne oznaczenie (EN IEC 62311:2020) i cytowanie w Dz.U.

---

## 6. Art. 3.3(d)(e) — cyberbezpieczeństwo (EN 18031)

- [x] Ocena zaktualizowana o BLE: `docs/cybersecurity_assessment.md` — **rewizja 3 (projekt)**: nowy interfejs, parowanie LESC + passkey, kontrola dostępu (bond + `auth.unlock`), TLS end-to-end przez telefon z listą hostów, OTA przez telefon (bilet, SHA-256, ECDSA, potwierdzenie na OLED), logowanie, reset fabryczny kasujący bondy, polityka aktualizacji, ryzyka R12–R18.
- [ ] Przejrzeć rewizję 3, uzupełnić „[DO POTWIERDZENIA]/[DO UZUPEŁNIENIA]”, podpisać, skopiować do `certyfikacja/docs/cybersecurity_assessment.md` i zaktualizować wiersz w `certyfikacja/kalkmate_certyfikaty.html` (dziś: „rev. 2 (fw 2.0.2)”).
- [ ] **Ograniczenia publikacji EN 18031 w Dz.U. UE** (decyzja wykonawcza Komisji (UE) 2025/138): sprawdzić, czy któreś ograniczenie (m.in. dotyczące mechanizmów uwierzytelniania i haseł, kontroli rodzicielskiej) dotyczy KalkMate. Jeśli tak — sama norma nie daje domniemania zgodności i do art. 3(3)(d)(e) może być potrzebna **jednostka notyfikowana** (moduł B+C lub H) zamiast modułu A. Szczególnie: kod AI domyślny `1111` (R3) — jest on także bramką do trybu parowania BLE.
- [ ] Poza RED, ale istotne: rozporządzenie o cyberodporności (CRA, (UE) 2024/2847) — obowiązki zgłaszania aktywnie wykorzystywanych podatności i poważnych incydentów stosuje się od 11.09.2026, pełne stosowanie od 11.12.2027. Proces obsługi zgłoszeń z rozdz. 6.2 oceny warto już teraz opisać pod kątem CRA (TODO, konsultacja).

---

## 7. Deklaracja Zgodności UE — co zmienić

Pliki: `certyfikacja/EU_Declaration_of_Conformity_KalkMate.html` → PDF `certyfikacja/docs/ce-declaration.pdf`
oraz publikowana kopia `website/public/docs/ce-declaration.pdf` (adres z instrukcji:
`kalkmate.pl/docs/ce-declaration.pdf`). Starą wersję przenieść do `certyfikacja/docs/archiwum/`.

- [ ] **Wiersz „Radio”** — dziś: „…Bluetooth LE modułu nieużywany (stos BT nie jest uruchamiany)”. Propozycja (PL / EN):
  > WiFi IEEE 802.11 b/g/n, 2412–2472 MHz, tryb klienta (STA); moc nadawania ograniczona w firmware do 8,5 dBm (przewodzona), maks. **TODO** dBm EIRP. Bluetooth Low Energy (od firmware 3.0.0), 2402–2480 MHz, GFSK, moc ograniczona w firmware do +3 dBm (przewodzona), maks. **TODO** dBm EIRP. Antena PCB modułu (3,26 dBi). Wi-Fi i BLE nie nadają jednocześnie (jeden tor radiowy).
  > *WiFi IEEE 802.11 b/g/n, 2412–2472 MHz, station mode only; TX power limited in firmware to 8.5 dBm (conducted), max. **TODO** dBm EIRP. Bluetooth Low Energy (from firmware 3.0.0), 2402–2480 MHz, GFSK, TX power limited in firmware to +3 dBm (conducted), max. **TODO** dBm EIRP. Module PCB antenna (3.26 dBi). Wi-Fi and BLE do not transmit simultaneously (single radio path).*

  Wartości EIRP: wpisać **zmierzone** (raport laboratorium) albo bezpieczne górne granice z certyfikatu modułu (Wi-Fi ≤ 19,9 dBm, BLE ≤ 10 dBm EIRP) — te ostatnie tylko wtedy, gdy firmware nie może ich przekroczyć (zalecenie 2.3).
- [ ] **Wiersz „Firmware”** — dziś „v2.0.2 — PlatformIO / Arduino-ESP32 Core 2.0.17…”. Wpisać linie firmware objęte deklaracją, np. „2.x (Arduino-ESP32) — tylko Wi-Fi; 3.x (ESP-IDF 5.5, NimBLE) — Wi-Fi + Bluetooth LE; aktualizacje podpisane ECDSA P-256”. TODO: sprawdzić też, czy „Core 2.0.17” odpowiada rzeczywistemu rdzeniowi buildu produkcyjnego (`firmware-idf/docs/COMPAT.md` rozdz. 9 mówi o Arduino-ESP32 4.x).
- [ ] **Tabela dyrektyw** — wiersz RED: „WiFi 2,4 GHz” → „WiFi i Bluetooth LE 2,4 GHz”.
- [ ] **Tabela norm** — te same normy (EN 300 328, EN 301 489-1/-17, EN 62368-1, EN 62311 lub EN 62479, EN 18031-1/-2) z dopiskiem, że obejmują Wi-Fi i BLE; jeśli są raporty produktu — ich numery (TODO). Sprawdzić wersje norm z aktualnym wykazem w Dz.U. (TODO).
- [ ] **Akapit o module** — zostaje (certyfikat modułu obejmuje BLE: 2402–2480 MHz, 10 dBm EIRP).
- [ ] **Data, numer rewizji, podpis.**
- [ ] Urządzenia **już sprzedane**, które dostaną 3.0.0 przez OTA: dostają nową funkcję radiową. DoC jest dostępna pod stałym adresem z instrukcji, więc nowa rewizja tam trafi — ale papierowej instrukcji nie zmienimy. Zalecenie: informacja o paśmie i mocy BLE w notatce do aktualizacji (wyświetlanej w aplikacji/na stronie) i w instrukcji online; skonsultować z laboratorium, czy aktualizacja oprogramowania dodająca funkcję radiową wymaga dla tych egzemplarzy dodatkowych działań (TODO).

---

## 8. Instrukcja obsługi — art. 10 ust. 8 RED (i załącznik VII)

Art. 10 ust. 8 lit. a): instrukcja musi zawierać **pasma częstotliwości, w których urządzenie pracuje,
i maksymalną moc w tych pasmach**. Stan dziś: wszystkie wersje mają tylko „Wi-Fi 2,4 GHz” w stopce
technicznej — **brak maks. mocy już teraz, dla Wi-Fi** (to luka niezależna od BLE — warto ją poprawić
przy najbliższym wydruku). Instrukcja odsyła też tylko adresem do pełnej DoC — warto dodać tekst
uproszczonej deklaracji zgodności z załącznika VII.

Pliki (HTML i PDF są **generowane** — nie edytować ręcznie):

| Język | HTML | PDF |
|---|---|---|
| pl | `docs/kalkmate_instrukcja_v4_pl.html` | `docs/kalkmate_instrukcja_v4_pl.pdf` (+ kopia `certyfikacja/docs/kalkmate_instrukcja_v4_pl.*`) |
| en | `docs/kalkmate_instrukcja_v4_en.html` | `docs/kalkmate_instrukcja_v4_en.pdf` |
| de | `docs/kalkmate_instrukcja_v4_de.html` | `docs/kalkmate_instrukcja_v4_de.pdf` |
| fr | `docs/kalkmate_instrukcja_v4_fr.html` | `docs/kalkmate_instrukcja_v4_fr.pdf` |
| cs | `docs/kalkmate_instrukcja_v4_cs.html` | `docs/kalkmate_instrukcja_v4_cs.pdf` |
| sk | `docs/kalkmate_instrukcja_v4_sk.html` | `docs/kalkmate_instrukcja_v4_sk.pdf` |
| lt | `docs/kalkmate_instrukcja_v4_lt.html` | `docs/kalkmate_instrukcja_v4_lt.pdf` |
| be | `docs/kalkmate_instrukcja_v4_be.html` | `docs/kalkmate_instrukcja_v4_be.pdf` |
| es | `docs/kalkmate_instrukcja_v4_es.html` | `docs/kalkmate_instrukcja_v4_es.pdf` |
| pt | `docs/kalkmate_instrukcja_v4_pt.html` | `docs/kalkmate_instrukcja_v4_pt.pdf` |
| it | `docs/kalkmate_instrukcja_v4_it.html` | `docs/kalkmate_instrukcja_v4_it.pdf` |

Źródło tekstu: `docs/instrukcja_v4/i18n.py` (klucz `"tech"` w każdym języku, np. PL:
„Model KalkMate-ESP32S3-v1 · akumulator Li-Po 3,7 V 1250 mAh · ładowanie USB-C 5 V · Wi-Fi 2,4 GHz”),
generator `docs/instrukcja_v4/build.py` (HTML + PDF przez Edge, kontrola układu `check_pdf.py`).
Starsze `docs/kalkmate_instrukcja_druk_v3*.html` nie są już aktualną instrukcją — jeśli nadal są
dołączane do paczek, wymagają tego samego.

**Dlaczego HTML nie został zmieniony w tym kroku:** (1) pliki są generowane z `i18n.py`, ręczna zmiana
zniknęłaby przy następnym buildzie; (2) aktualnie sprzedawany firmware 2.x nie używa BLE — wpis
„Bluetooth LE” w instrukcji dołączanej dziś do paczek byłby nieprawdziwy. Linię radiową dodać
w momencie przejścia 3.0.0 do stable (albo od razu — wtedy z dopiskiem „Bluetooth LE: od firmware 3.0.0”).

- [ ] Dodać w `i18n.py` nowy klucz (np. `"radio"`) albo rozszerzyć `"tech"` o linię radiową; wartości EIRP jak w DoC (TODO — zmierzone albo górne granice z modułu). Propozycje (z górnymi granicami z certyfikatu modułu; zmienić, jeśli będą pomiary):

| Język | Tekst |
|---|---|
| pl | Radio: Wi-Fi 2412–2472 MHz, maks. 20 dBm EIRP · Bluetooth LE 2402–2480 MHz, maks. 10 dBm EIRP |
| en | Radio: Wi-Fi 2412–2472 MHz, max. 20 dBm EIRP · Bluetooth LE 2402–2480 MHz, max. 10 dBm EIRP |
| de | Funk: WLAN 2412–2472 MHz, max. 20 dBm EIRP · Bluetooth LE 2402–2480 MHz, max. 10 dBm EIRP |
| fr | Radio : Wi-Fi 2412–2472 MHz, max. 20 dBm PIRE · Bluetooth LE 2402–2480 MHz, max. 10 dBm PIRE |
| cs | Rádio: Wi-Fi 2412–2472 MHz, max. 20 dBm EIRP · Bluetooth LE 2402–2480 MHz, max. 10 dBm EIRP |
| sk | Rádio: Wi-Fi 2412–2472 MHz, max. 20 dBm EIRP · Bluetooth LE 2402–2480 MHz, max. 10 dBm EIRP |
| lt | Radijas: Wi-Fi 2412–2472 MHz, maks. 20 dBm EIRP · Bluetooth LE 2402–2480 MHz, maks. 10 dBm EIRP |
| be | Радыё: Wi-Fi 2412–2472 MHz, макс. 20 dBm EIRP · Bluetooth LE 2402–2480 MHz, макс. 10 dBm EIRP |
| es | Radio: Wi-Fi 2412–2472 MHz, máx. 20 dBm PIRE · Bluetooth LE 2402–2480 MHz, máx. 10 dBm PIRE |
| pt | Rádio: Wi-Fi 2412–2472 MHz, máx. 20 dBm PIRE · Bluetooth LE 2402–2480 MHz, máx. 10 dBm PIRE |
| it | Radio: Wi-Fi 2412–2472 MHz, max 20 dBm EIRP · Bluetooth LE 2402–2480 MHz, max 10 dBm EIRP |

  (Tłumaczenia techniczne do sprawdzenia przez osobę znającą język — szczególnie lt i be.)
- [ ] Opcjonalnie (art. 10 ust. 9 / zał. VII): uproszczona deklaracja, np. PL: „[Producent — nazwa jak w DoC] niniejszym oświadcza, że typ urządzenia radiowego KalkMate-ESP32S3-v1 jest zgodny z dyrektywą 2014/53/UE. Pełny tekst deklaracji zgodności UE jest dostępny pod adresem: kalkmate.pl/docs/ce-declaration.pdf”. Oficjalne brzmienie w każdym języku — załącznik VII dyrektywy w danej wersji językowej (EUR-Lex).
- [ ] Krótka informacja o funkcji Bluetooth (gdzie włączyć/wyłączyć: *Ustawienia → WiFi i konto → Telefon → Bluetooth*; parowanie kodem z ekranu) — nie jest wymagana przez art. 10 ust. 8, ale potrzebna użytkownikowi i spójna z oceną cyberbezpieczeństwa (przejrzystość).
- [ ] Przebudować: `python docs/instrukcja_v4/build.py` (11 języków, HTML + PDF), sprawdzić `check_pdf.py`, zaktualizować kopię PL w `certyfikacja/docs/`.

---

## 9. Lista „przed przeniesieniem 3.0.0 do stable”

Dokumenty:
- [ ] `docs/cybersecurity_assessment.md` rew. 3 — przegląd, uzupełnienie, podpis, kopia do `certyfikacja/docs/` (rozdz. 6).
- [ ] Deklaracja Zgodności UE — nowa rewizja z BLE, PDF na `kalkmate.pl/docs/ce-declaration.pdf` (rozdz. 7).
- [ ] Instrukcje 11 języków — pasma i maks. moc Wi-Fi + BLE (rozdz. 8).
- [ ] `certyfikacja/docs/opis_oprogramowania.md` (i nieaktualna kopia `docs/opis_oprogramowania.md`) — sekcja „Bluetooth LE nieużywany” → opis BLE: role, parowanie, tunel, OTA przez telefon, moc +3 dBm, tryby Wyłączony/Tylko AI/Zawsze; wersja firmware 3.0.0 / ESP-IDF 5.5.
- [ ] `certyfikacja/kalkmate_certyfikaty.html` — wiersze dokumentów (rewizje, daty).
- [ ] Teczka techniczna: certyfikat modułu (jest), raporty modułu od Espressif (TODO), datasheet modułu (TODO), raporty/oceny produktu: EN 300 328 spurious, EN 301 489, ekspozycja RF (TODO — laboratorium).

Firmware (decyzja właściciela; nie zmieniane tutaj):
- [ ] Zalecenia mocy BLE z rozdz. 2.3 (limit +6 dBm, domyślny poziom kontrolera P3, kontrola i log odczytu).
- [ ] Tłumaczenia nowych tekstów BLE we wszystkich językach (dodane w commicie b2bc0a1 — sprawdzić na OLED w każdym języku).
- [ ] Wszystkie punkty `docs/hw-test-ble-idf.md` zaliczone na prawdziwym kalkulatorze (w tym SPIFFS na prawdziwym flashu, NVS po OTA z Arduino, powrót na Arduino 2.4.0).

Serwer / aplikacje:
- [ ] Endpoint biletu firmware z limitami i pobieranie z `Range` (`docs/ble-protocol.md` 17.2) na produkcji; `FW_TICKET_SECRET` ustawiony.
- [ ] Aplikacje iOS/Android opublikowane (lista hostów tunelu, ostrzeżenie o „wpisz kod, nie potwierdzaj liczby”); opisy uprawnień Bluetooth w sklepach.
- [ ] Polityka prywatności / regulamin: wzmianka o aplikacji i Bluetooth we **wszystkich** wersjach językowych (dziś tylko PL/EN/DE — sprawa prowadzona osobno).

Laboratorium / jednostka notyfikowana (TODO — do ustalenia z laboratorium):
- [ ] Czy badania modułu wystarczają dla art. 3.2 przy warunkach z rozdz. 3 i jakie badania produktu są potrzebne (spurious, EIRP).
- [ ] EMC produktu z aktywnym BLE.
- [ ] Ocena ekspozycji RF z oboma radiami.
- [ ] Czy ograniczenia EN 18031 z decyzji 2025/138 wymuszają jednostkę notyfikowaną dla art. 3(3)(d)(e).
