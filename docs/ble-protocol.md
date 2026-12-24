# KalkMate — protokół BLE kalkulator ↔ aplikacja klienta (v1)

| | |
|---|---|
| Status | Specyfikacja do implementacji (wersja dokumentu 1.0, 2026-12-21) |
| Wersja protokołu | `p = 1` |
| Firmware | tylko `firmware-idf/` (ESP-IDF 5.5, NimBLE). Proponowana pierwsza wersja z BLE: **3.0.0**. Firmware Arduino (`src/`) nie dostaje BLE. |
| Aplikacje | iOS (SwiftUI + CoreBluetooth), Android (Kotlin + `android.bluetooth`) |
| Serwer | `website/` (Next.js) — drobne zmiany, rozdz. 17 |
| Odbiorcy | 4 niezależne zespoły: **FW** (firmware IDF), **iOS**, **AND** (Android), **SRV** (serwer). Każdy zespół implementuje wyłącznie na podstawie tego dokumentu. |

Słowa **MUSI / NIE WOLNO / POWINIEN / MOŻE** mają znaczenie jak w RFC 2119.
Kalkulator = peryferium GATT (serwer GATT), telefon = central (klient GATT).
„Kalkulator wysyła” = notyfikacja, „telefon wysyła” = zapis bez odpowiedzi
(Write Without Response), o ile nie napisano inaczej. Wszystkie liczby
wielobajtowe w ramkach binarnych są **little-endian**.

---

## Spis treści

1. Zakres i funkcje v1
2. Kluczowe decyzje (skrót)
3. Model zaufania — „Internet przez telefon”
4. Warstwa radiowa: GAP, advertising, parowanie, parametry połączenia
5. GATT: serwis i charakterystyki
6. Ramkowanie, fragmentacja, strumienie, kontrola przepływu
7. Sesja: stany, `hello`, odblokowanie, timeouty
8. Format payloadu (JSON vs CBOR), konwencje, kody błędów
9. Katalog komend i zdarzeń
10. Internet przez telefon — przebieg i UX na OLED
11. Aktualizacja firmware przez telefon
12. Historia, notatki, sprawdziany
13. Koegzystencja radia, kamera, energia
14. Zasoby ESP32-S3 i integracja w `firmware-idf`
15. Ograniczenia mobilne (iOS, Android)
16. Bezpieczeństwo — zagrożenia i środki
17. Zmiany po stronie serwera
18. CE/RED — wpływ na dokumentację radiową
19. Symulator kalkulatora i narzędzia testowe
20. Podział pracy i kolejność testów integracyjnych
21. Otwarte kwestie / TODO(hw)
- Załącznik A. Wektory testowe ramek

---

## 1. Zakres i funkcje v1

| # | Funkcja | Opis | Rozdz. |
|---|---|---|---|
| F1 | Internet przez telefon | Brak Wi-Fi → kalkulator wysyła **to samo** żądanie `POST /api/device/solve` (tekst albo zdjęcie JPEG 100–400 KB) przez telefon; rozwiązanie wraca na OLED. Także rejestracja, status konta, notatki, sprawdziany, bilet firmware i kolejka offline. | 3, 10 |
| F2 | Ustawienia z telefonu | Pola `KalkMateSettings`, Wi-Fi (lista, dodaj, usuń, skan), zmiana kodu AI / panic key (z podaniem obecnego kodu AI), status (bateria, wersja, Wi-Fi, konto), zarządzanie sparowanymi telefonami. | 9.3–9.6 |
| F3 | Historia i notatki | Odczyt historii (5 wpisów), notatek i sprawdzianów; dodawanie, edycja i usuwanie notatek z zachowaniem formatu `/notes.json` i limitów. | 12 |
| F4 | Aktualizacja przez telefon | Telefon pobiera podpisany `.bin` (kanał stable/beta), przesyła przez BLE; kalkulator weryfikuje ECDSA P-256 **identycznie** jak OTA Wi-Fi, bramka baterii jak dziś, wznawianie po zerwaniu. | 11 |

Poza zakresem v1: zdalna pomoc (`remote_session`) przez telefon, uruchamianie
rozwiązywania z telefonu, przesyłanie zdjęć z kamery telefonu, więcej niż jedno
jednoczesne połączenie BLE.

---

## 2. Kluczowe decyzje (skrót)

| Temat | Decyzja | Dlaczego |
|---|---|---|
| Model zaufania F1 | **Tunel TCP przez BLE, TLS końcówka-końcówka kalkulator ↔ serwer.** Telefon przekazuje tylko zaszyfrowane bajty do `api.kalkmate.pl:443`. | Token urządzenia i treść zadania nigdy nie są widoczne dla telefonu; serwer bez zmian w auth; ścieżka HTTP w firmware (`HTTPClient` + `WiFiClientSecure`, `x-request-id`, RETRY/FATAL, kolejka offline) zostaje ta sama — zmienia się tylko transport pod mbedTLS. Rozdz. 3. |
| Payload | **Kompaktowy JSON (UTF-8)** dla komend; dane masowe (firmware, tunel, długie teksty) jako **surowe bajty** w strumieniach. | Natywny w Swift (`Codable`) i Kotlin (`kotlinx.serialization`); na ESP32 cJSON w PSRAM, komunikaty rzadkie i małe. CBOR nie daje tu realnego zysku. Rozdz. 8. |
| Parowanie | LE Secure Connections, **Passkey Entry: kod 6 cyfr na OLED** (kalkulator DisplayOnly), bonding, max **3** telefony, legacy pairing wyłączony. | Wymóg właściciela; odporność na podsłuch i MITM. Rozdz. 4.3. |
| Dostęp | Wszystkie charakterystyki: szyfrowanie + uwierzytelnienie (MITM) + bond. Dodatkowo operacje wrażliwe wymagają **odblokowania sesji kodem AI** (`auth.unlock`). | Zasada z `CLAUDE.md`: wejście do menu wymaga kodu AI — BLE jej nie osłabia. Rozdz. 7.3. |
| GATT | 1 serwis, 5 charakterystyk: `CTRL_RX`, `CTRL_TX`, `DATA_RX`, `DATA_TX`, `INFO`. | Komendy i dane masowe w osobnych kolejkach; `INFO` (odczyt szyfrowany) wymusza parowanie na iOS. Rozdz. 5. |
| Ramka | Nagłówek 12 B + payload + opcjonalny CRC32 (IEEE). Strumienie z oknem kredytowym, blokami 4 KB z CRC32 i ACK/NAK. | Wznawianie, kontrola przepływu, wykrywanie błędów warstwy aplikacji. Rozdz. 6. |
| Radio | MTU 517 (żądane), DLE 251, 2M PHY (preferowane), interwał 15–30 ms przy transferze, 45–75 ms w spoczynku. | Przepustowość przy zgodności z wytycznymi Apple. Rozdz. 4.4. |
| Dyskrecja | Advertising z nazwą „KalkMate-XXXX” **tylko w trybie parowania** (120 s). Ponowne łączenie: adres RPA, bez nazwy i UUID, tylko sparowani (Filter Accept List). Domyślnie BLE aktywne tylko w trybie AI; **panic = natychmiastowe rozłączenie i koniec advertisingu**. | Kalkulator nie może się „zdradzać” w trybie kalkulatora. Rozdz. 4.2. |
| Firmware przez telefon | Telefon dostaje od serwera **bilet pobrania** (przez kalkulator, uwierzytelniony tokenem urządzenia); w aplikacji nie ma żadnego sekretu. Kalkulator weryfikuje SHA-256 + ECDSA tym samym kodem co OTA Wi-Fi, sprawdza `esp_app_desc` i wymaga potwierdzenia na OLED. | Bez skrótów bezpieczeństwa. Rozdz. 11. |
| Energia | BLE wyłączone w auto-uśpieniu i deep sleep; brak advertisingu podczas połączenia; tryb parowania ograniczony czasowo. | Bateria. Rozdz. 13. |

---

## 3. Model zaufania — „Internet przez telefon”

### 3.1 Dzisiejsza ścieżka (stan z `firmware-idf/main/solve/solve_screen.cpp`)

Żądanie budowane przez `_solBeginRequest()` / `_solPostSolve()`:

- `POST https://<serverHost(i)>/api/device/solve` (`api.kalkmate.pl`, zapasowo `ca.kalkmate.pl` — `net/server_select`), HTTP/1.0 (`useHTTP10(true)`), connect timeout 12 s, do 2 prób połączenia.
- Body: tekst `{"mode":"text","text":"…"}` (`application/json`, ≤ 2048 znaków `_SOL_TEXT_MAX`) albo `multipart/form-data; boundary=KalkMateB` z polem `image` (`photo.jpg`, JPEG z PSRAM).
- Nagłówki: `Content-Type`, `x-api-key` (klucz floty — traktowany jako publiczny, audyt 2026-10-16), `x-device-id` (MAC STA, 12 hex), `x-fw-version`, `x-license-key` (jeśli jest), `x-solve-mode`, `x-ai-effort` (opcjonalnie), `x-language`, `x-device-token` (jedyny realny dowód tożsamości), `x-request-id` (16 hex, ten sam przy wszystkich ponowieniach — idempotencja 20 min po stronie serwera), `x-resp-stream: 2`, `x-figures: 1` (fw 2.5.0 / 3.1.0: kalkulator umie pokazać rysunek, linia `@IMG <szer> <wys> <base64 XBM>` w treści rozwiązania).
- Odpowiedź: przy `x-resp-stream: 2` spacje keepalive co 10 s, `\x02` treść na bieżąco `\x16`… `\x03`, na końcu JSON `{ok,status,streamed}` albo `{ok:false,error,status}`.
- Klasyfikacja: `_SOL_RES_OK`; `_SOL_RES_RETRY` (transport ≤ 0, 429, 5xx, ucięta treść, brak pamięci) → kolejka offline (`data/offline_queue`, max 3, ten sam `x-request-id`); `_SOL_RES_FATAL` (pozostałe 4xx, 200 bez rozwiązania) → nie kolejkować.

### 3.2 Rozważone modele

| | A. Przekaźnik HTTP z nagłówkami urządzenia | B. Osobny token „relay” dla telefonu | **C. Tunel TCP (TLS kalkulator↔serwer)** |
|---|---|---|---|
| Co widzi telefon | Całe żądanie: `x-device-token`, treść zadania, zdjęcie, rozwiązanie | Treść zadania i rozwiązanie; własny token relay | Tylko: host, port, rozmiary i czasy pakietów TLS |
| Token urządzenia poza kalkulatorem | Tak (w pamięci aplikacji przy każdym żądaniu; łatwo go utrwalić) | Nie, ale token relay daje te same uprawnienia (wydawanie tokenów AI właściciela) | **Nie** |
| Zmiany serwera | Brak (tylko statystyki) | Duże: wydawanie/odwoływanie tokenów relay, nowe ścieżki auth we wszystkich endpointach urządzenia | Brak w auth; nagłówek `x-transport` do statystyk |
| Zmiany firmware | Serializacja żądania do formatu relay; osobny parser odpowiedzi | Jak A + przechowywanie tokenu relay | Transport (BIO mbedTLS) nad strumieniem BLE; **reszta ścieżki HTTP bez zmian** |
| Zmiany aplikacji | Klient HTTP, mapowanie nagłówków, strumieniowanie odpowiedzi | Jak A + zarządzanie tokenem | Rura bajtów TCP ↔ BLE z listą dozwolonych hostów (najprostsze) |
| Weryfikacja certyfikatu serwera | Telefon (kalkulator musi mu ufać) | Telefon | **Kalkulator** (ten sam `KALKMATE_CA_CERT` co dziś) |
| Koszt | — | — | Handshake TLS przez BLE: ~5–7 KB, 2 RTT (szac. 0,3–1 s). RAM mbedTLS — ten sam co przy Wi-Fi (Wi-Fi jest wtedy wyłączone). |

**Decyzja: C.** Parowanie kodem z ekranu czyni telefon „zaufanym przez
właściciela”, więc model A byłby dopuszczalny — ale C daje silniejszą
gwarancję (kompromitacja telefonu nie ujawnia tokenu ani treści) przy
**mniejszej** pracy po stronie aplikacji i serwera, a firmware zachowuje jedną,
przetestowaną ścieżkę HTTP (`_solPostSolve`, `notesSync`, `accountRegister`,
`accountFetchStatus`, `testsSync`, bilet firmware). Ten sam tunel obsługuje
każde żądanie HTTPS kalkulatora, nie tylko `solve`.

Konsekwencje:

1. Kalkulator buduje żądanie identycznie jak przy Wi-Fi i **dodaje** dwa nagłówki: `x-transport: ble` oraz `x-relay-app: <platforma>/<wersja aplikacji>` (z `hello`). Przy Wi-Fi nagłówka `x-transport` nie ma albo ma wartość `wifi` (opcjonalnie).
2. Telefon MUSI dopuszczać tunel wyłącznie do hostów z listy: `api.kalkmate.pl`, `ca.kalkmate.pl`, `kalkmate.pl`, port `443`. Inne → `E_FORBIDDEN`. Lista jest wbudowana w aplikację (aktualizacja z wydaniem aplikacji). Dzięki temu nawet przejęty kalkulator nie zrobi z telefonu proxy do dowolnego hosta.
3. Telefon NIE WOLNO modyfikować, buforować na dysku ani logować treści tunelu (wolno logować: host, liczba bajtów, czas, kod błędu gniazda).
4. Kalkulator przez tunel łączy się z hostem indeksu 0 (`api.kalkmate.pl`); `server_select` (pomiar TCP) dotyczy tylko Wi-Fi. Druga próba połączenia (jak dziś) też idzie do `api.kalkmate.pl`.
5. Odpowiedź HTTP 200 odebrana przez tunel jest „HTTPS 200 z api.kalkmate.pl” w rozumieniu `otaConfirmServerOk()` (walidacja firmware po OTA) — TLS i serwer są te same.

---

## 4. Warstwa radiowa: GAP, advertising, parowanie, parametry połączenia

### 4.1 Role i adresy

- Kalkulator: GAP Peripheral, **tylko** rola peripheral (bez central/observer/broadcaster poza advertisingiem). Maks. **1 połączenie**. Podczas połączenia advertising jest wyłączony.
- Adres własny: **RPA** (`BLE_OWN_ADDR_RPA_PUBLIC_DEFAULT`), rotacja co 15 min (`ble_hs_pvcy`). IRK i adres tożsamości są przekazywane przy bondingu, więc iOS/Android rozpoznają kalkulator mimo zmian adresu.
- Nazwa urządzenia (GAP Device Name, scan response): `KalkMate-XXXX`, gdzie `XXXX` = **ostatnie 4 znaki Device ID** (MAC STA, wielkie hex, ten sam co w `x-device-id` i w QR z Ustawień), np. Device ID `68FE71E43B94` → `KalkMate-3B94`. Uwaga: adres BLE ≠ MAC STA (przy `ESP32S3_UNIVERSAL_MAC_ADDRESSES_TWO` BT używa adresu bazowego+1, a i tak ogłaszamy RPA) — aplikacje NIE MOGĄ wyprowadzać Device ID z adresu BLE; Device ID przychodzi w `hello`.

### 4.2 Tryby advertisingu

| Tryb | Kiedy | PDU | Interwał | Dane advertisingu | Scan response | Filtr połączeń |
|---|---|---|---|---|---|---|
| **PAIRING** | Użytkownik wybrał na kalkulatorze *Ustawienia → Telefon → Połącz z telefonem* (menu jest za kodem AI). Max **120 s**, potem OFF/RECONNECT. | `ADV_IND` (legacy) | 30 ms przez 30 s, potem 100 ms | Flags `0x06` + *Complete List of 128-bit Service UUIDs* (serwis z rozdz. 5) — 21 B | *Complete Local Name* `KalkMate-XXXX` | brak (każdy może się połączyć; dostęp do GATT dopiero po parowaniu) |
| **RECONNECT** | Są bondy **i** tryb BLE pozwala (tabela niżej) **i** brak połączenia. | `ADV_IND` | 30 ms przez 15 s po wejściu w tryb AI / po rozłączeniu / gdy kalkulator czeka na telefon (rozdz. 10); potem 1000 ms | tylko Flags (3 B) — **bez nazwy i UUID** | pusta | **Filter Accept List** = sparowane tożsamości (resolving list z IRK). Rezerwa, gdy filtr nie działa na danym kontrolerze: akceptuj połączenie, natychmiast `ble_gap_security_initiate()`, rozłącz po 5 s bez szyfrowania znanym bondem. |
| **OFF** | Brak bondów i brak trybu parowania; tryb BLE = Wył.; tryb kalkulatora przy trybie „Tylko w trybie AI”; po panic; auto-uśpienie; deep sleep; podczas połączenia. | — | — | — | — | — |

Tryb BLE (nowe ustawienie, NVS `kalkble/mode`, u8):

| Wartość | Nazwa (OLED) | Zachowanie |
|---|---|---|
| 0 | Wyłączony | Stos NimBLE zatrzymany (`nimble_port_stop` + deinit), zero radia BLE. |
| 1 | **Tylko w trybie AI** (domyślny) | Stos startuje po wpisaniu kodu AI (wejście w menu), zatrzymuje się przy powrocie do trybu kalkulatora i przy panic. |
| 2 | Zawsze | RECONNECT także w trybie kalkulatora (ekran „0”). Panic i tak rozłącza i wyłącza advertising do następnego wejścia w tryb AI. Uwaga: umożliwia zmianę kodu AI z wcześniej sparowanego telefonu, gdy klawisz z cyfrą kodu jest uszkodzony (rozdz. 9.4). |

Panic (klawisz panic w dowolnym miejscu): kalkulator wysyła `evt bye {reason:"panic"}` (jeśli zdąży w ≤ 20 ms), zamyka tunele (RST), `ble_gap_terminate`, advertising OFF. Dopiero potem rysuje ekran kalkulatora — panic nie może czekać na BLE dłużej niż 20 ms.

Moc nadawania BLE: **+3 dBm** (`ESP_PWR_LVL_P3`) dla advertisingu i połączenia; stała w `app/config.h` (`KALK_BLE_TX_POWER`), nigdy powyżej +9 dBm (patrz rozdz. 18). Zasięg w sali lekcyjnej wystarcza, a mniejsza moc ogranicza wykrywalność.

### 4.3 Parowanie i bonding

**Parametry SM (NimBLE `ble_hs_cfg`):**

| Parametr | Wartość |
|---|---|
| `sm_io_cap` | `BLE_SM_IO_CAP_DISP_ONLY` (kalkulator wyświetla, telefon wpisuje) |
| `sm_sc` | 1 (LE Secure Connections) — **legacy pairing odrzucany** (`CONFIG_BT_NIMBLE_SM_LEGACY=n`; dodatkowo w `BLE_GAP_EVENT_ENC_CHANGE` rozłącz, gdy `!authenticated || key_size != 16`) |
| `sm_mitm` | 1 |
| `sm_bonding` | 1 |
| Klucze | `our_key_dist = their_key_dist = ENC | ID` (LTK + IRK/adres tożsamości) |
| Passkey | **losowy przy każdym parowaniu**: `esp_random() % 1000000`, wyświetlany z zerami wiodącymi („042 917”). Statyczny passkey jest zakazany (umożliwia odzyskanie klucza). |
| Liczba bondów | **3** telefony (`CONFIG_BT_NIMBLE_MAX_BONDS=3`) |

Parowanie jest akceptowane **wyłącznie** w trybie PAIRING (ekran parowania na
OLED). Poza nim: `BLE_GAP_EVENT_PASSKEY_ACTION` → `ble_sm_inject_io` z
błędem / rozłączenie; `BLE_GAP_EVENT_REPEAT_PAIRING` → `BLE_GAP_REPEAT_PAIRING_IGNORE`.
W trybie PAIRING przy `REPEAT_PAIRING` (telefon zgubił klucze) — usuń stary bond
tego peera i kontynuuj (`BLE_GAP_REPEAT_PAIRING_RETRY`).

**Ekran parowania (OLED):**

1. *Ustawienia → Telefon → Połącz z telefonem*. Gdy są już 3 bondy: „Limit 3 telefonów. Usuń jeden, aby dodać nowy” → lista do usunięcia (OK = usuń, C/CE = wróć).
2. „Parowanie z telefonem” / „Otwórz aplikację KalkMate i wybierz **KalkMate-3B94**” / licznik 120 s / C/CE = anuluj.
3. Po żądaniu parowania: duży kod „**042 917**” (font `UI_FONT_BIG`) / „Wpisz ten kod w telefonie”. Uwaga: SMP ma twardy limit 30 s na całą procedurę (specyfikacja Bluetooth) — tekst na OLED: „Masz 30 s”.
4. Sukces → „Sparowano: <nazwa telefonu z `hello`>” (transliteracja ASCII jak w notatkach). Porażka → „Parowanie nieudane — spróbuj ponownie” i powrót do kroku 2 (licznik 120 s biegnie dalej).

**Usuwanie bondów:**

- Na kalkulatorze: *Ustawienia → Telefon → Sparowane telefony* → wybór → „Usunąć?” OK. Usuwa wpis NimBLE (`ble_store_util_delete_peer`) i nazwę z `kalkble`.
- Z telefonu: `bonds.remove` (rozdz. 9.6). Usunięcie własnego bondu → odpowiedź, potem `evt bye {reason:"bond_removed"}` i rozłączenie.
- iOS nie pozwala aplikacji usunąć bondu z systemu; aplikacja MUSI poprowadzić użytkownika do *Ustawienia → Bluetooth → KalkMate-XXXX → Zapomnij to urządzenie* (rozdz. 15.1). Android: `removeBond` to ukryte API — NIE używać; prowadzić do ustawień Bluetooth (`Settings.ACTION_BLUETOOTH_SETTINGS`).
- **Reset fabryczny** (`factoryResetRun`, ten sam zakres w Ustawieniach i w trybie kalkulatora przez C/CE 5 s) MUSI dodatkowo: `ble_store_clear()` i wyczyścić namespace NVS `kalkble`. Dopisać do listy zakresu w `CLAUDE.md` przy wdrożeniu.

### 4.4 Parametry połączenia

| Parametr | Wartość | Kto ustala |
|---|---|---|
| ATT MTU | kalkulator: `CONFIG_BT_NIMBLE_ATT_PREFERRED_MTU=517`. Android: `requestMtu(517)` zaraz po połączeniu. iOS negocjuje sam (typowo 185–517). **Minimum protokołu: 104** — przy mniejszym `hello` kończy się `E_PROTO {detail:"mtu"}`. | obie strony |
| DLE | kalkulator: `ble_gap_set_data_len(conn, 251, 2120)` po połączeniu (i `ble_gap_write_sugg_def_data_len(251, 2120)` przy starcie) | kalkulator |
| PHY | kalkulator: `ble_gap_set_prefered_le_phy(conn, 2M|1M, 2M|1M, 0)`; Android: `setPreferredPhy(PHY_LE_2M_MASK, PHY_LE_2M_MASK, PHY_OPTION_NO_PREFERRED)`; iOS: brak kontroli (iPhone 8+ zwykle 2M). Działamy poprawnie także na 1M. | obie strony |
| Interwał — **transfer** (tunel, OTA, blob) | min 15 ms, max 30 ms, latency 0, supervision 5000 ms | kalkulator: `ble_gap_update_params` (L2CAP CPU); Android dodatkowo `requestConnectionPriority(HIGH)` |
| Interwał — **spoczynek** | min 45 ms, max 75 ms, latency 4, supervision 6000 ms | kalkulator; Android `BALANCED` |
| Przełączanie | Na transfer: przy otwarciu strumienia/tunelu. Na spoczynek: 3 s po zamknięciu ostatniego strumienia. Podczas pracy kamery i dużych transferów Wi-Fi: spoczynek. | kalkulator |

Wartości spełniają wytyczne Apple *Accessory Design Guidelines* (Interval Min ≥ 15 ms; Interval Min + 15 ms ≤ Interval Max; Interval Max × (Latency + 1) ≤ 2 s; latency ≤ 30; 2 s ≤ timeout ≤ 6 s; Interval Max × (Latency + 1) × 3 < timeout). iOS może odrzucić żądanie — protokół działa przy dowolnym interwale, zmienia się tylko przepustowość.

**Szacowana przepustowość aplikacyjna** (do zmierzenia, rozdz. 21): Android 2M/MTU 517: 60–150 KB/s; iOS: 30–90 KB/s; 1M PHY: ~½ tego. Firmware 1,41 MB: ~10–50 s. Zdjęcie 300 KB: ~3–10 s.

---

## 5. GATT: serwis i charakterystyki

UUID wygenerowane losowo (v4), rodzina `306eXXXX-9a17-448e-9484-63cf92cc0b29`:

| Nazwa | UUID | Właściwości | Uprawnienia (NimBLE) | Kierunek / zawartość |
|---|---|---|---|---|
| **Serwis KalkMate** | `306e0100-9a17-448e-9484-63cf92cc0b29` | primary | — | — |
| `CTRL_RX` | `306e0101-9a17-448e-9484-63cf92cc0b29` | Write Without Response, Write | `WRITE_ENC | WRITE_AUTHEN` | telefon → kalkulator: ramki REQ/RESP/EVT/ERR |
| `CTRL_TX` | `306e0102-9a17-448e-9484-63cf92cc0b29` | Notify | `READ_ENC | READ_AUTHEN` (+ CCCD tylko na łączu zaszyfrowanym) | kalkulator → telefon: ramki REQ/RESP/EVT/ERR |
| `DATA_RX` | `306e0103-9a17-448e-9484-63cf92cc0b29` | Write Without Response | `WRITE_ENC | WRITE_AUTHEN` | telefon → kalkulator: DATA (firmware, tunel ↓), ACK/NAK/RST dla strumieni kalkulator → telefon |
| `DATA_TX` | `306e0104-9a17-448e-9484-63cf92cc0b29` | Notify | `READ_ENC | READ_AUTHEN` | kalkulator → telefon: DATA (blob, tunel ↑), ACK/NAK/RST dla strumieni telefon → kalkulator |
| `INFO` | `306e0105-9a17-448e-9484-63cf92cc0b29` | Read | `READ_ENC | READ_AUTHEN` | JSON ≤ 64 B: `{"p":1,"pm":1,"fw":"3.0.0"}` — odczyt **wymusza parowanie** (iOS reaguje na *Insufficient Authentication* systemowym dialogiem) |

Dodatkowo standardowe serwisy GAP (0x1800) i GATT (0x1801) z charakterystyką
*Service Changed* (indikacja po zmianie tablicy GATT w nowym firmware).
Tablica GATT v1 jest **zamrożona**: nowe funkcje dodajemy komendami JSON, nie
charakterystykami. Zmiana tablicy = indikacja *Service Changed* + Android
odświeża cache usług (rozdz. 15.2).

Reguły:

- Subskrypcja (`BLE_GAP_EVENT_SUBSCRIBE`) na łączu bez `encrypted && authenticated && bonded` — ignorowana (żadnych notyfikacji). Zapis do `*_RX` na takim łączu — odrzucany przez stos (uprawnienia); przy Write Without Response telefon nie dostaje błędu, dlatego aplikacja MUSI najpierw odczytać `INFO`.
- Kalkulator wysyła notyfikacje tylko po subskrypcji obu `CTRL_TX` i `DATA_TX`.
- Długość wartości: ≤ ATT_MTU − 3. Ramka nigdy nie jest dzielona między dwie operacje ATT.

---

## 6. Ramkowanie, fragmentacja, strumienie, kontrola przepływu

### 6.1 Nagłówek ramki (12 B, LE)

| Off | Typ | Pole | Znaczenie |
|---|---|---|---|
| 0 | u8 | `type` | typ ramki (6.2) |
| 1 | u8 | `flags` | bity (6.3) |
| 2 | u16 | `chan` | `0` = CTRL; `1…0xFFFE` = strumień; `0xFFFF` zarezerwowane |
| 4 | u16 | `seq` | CTRL: id wiadomości; ramki strumienia: **generacja** strumienia (`gen`, ≥ 1) |
| 6 | u32 | `off` | CTRL: offset fragmentu w wiadomości; DATA: offset w strumieniu; ACK: liczba potwierdzonych bajtów; NAK: offset do ponowienia |
| 10 | u16 | `len` | długość payloadu |
| 12 | `len` B | payload | |
| 12+len | u32 | `crc32` | tylko gdy `flags & CRC` |

`maxPayload = ATT_MTU − 3 − 12 − 4`. Przy MTU 517: 498 B; przy MTU 185: 166 B.

CRC32: IEEE 802.3 (jak `zlib.crc32`; wielomian odwrócony `0xEDB88320`, init `0xFFFFFFFF`, xorout `0xFFFFFFFF`). Wektor: `CRC32("123456789") = 0xCBF43926`. Na ESP32: `esp_rom_crc32_le(0, buf, len)` — FW MUSI potwierdzić wektorem w teście jednostkowym. Dane objęte CRC: patrz 6.4/6.5.

### 6.2 Typy ramek

| `type` | Nazwa | Charakterystyki | Payload |
|---|---|---|---|
| `0x01` | REQ | `CTRL_RX`, `CTRL_TX` | fragment JSON żądania |
| `0x02` | RESP | `CTRL_RX`, `CTRL_TX` | fragment JSON odpowiedzi (`seq` = `seq` żądania) |
| `0x03` | EVT | `CTRL_RX`, `CTRL_TX` | fragment JSON zdarzenia (bez odpowiedzi) |
| `0x04` | ERR | `CTRL_RX`, `CTRL_TX` | błąd warstwy ramek dla wiadomości `seq`: `{"err":"E_CRC"}` / `E_TOO_BIG` / `E_PROTO` / `E_REASM_TIMEOUT` |
| `0x10` | DATA | `DATA_RX`, `DATA_TX` | bajty strumienia |
| `0x11` | ACK | przeciwna `DATA_*` | `u32 window` (4 B); `off` = potwierdzone bajty |
| `0x12` | NAK | przeciwna `DATA_*` | pusty; `off` = od którego bajtu nadać ponownie |
| `0x13` | RST | dowolna `DATA_*` | JSON `{"err":"E_…","msg":"…"}` — przerwanie strumienia (dla tunelu: obu kierunków) |

Ramka o typie nieprawidłowym dla danej charakterystyki albo z nieznanym `type` — odrzucić i zalogować (bez odpowiedzi).

### 6.3 Flagi

| Bit | Maska | Nazwa | Użycie |
|---|---|---|---|
| 0 | `0x01` | FIRST | CTRL: pierwszy fragment wiadomości |
| 1 | `0x02` | LAST | CTRL: ostatni fragment. DATA: koniec strumienia w tym kierunku (wymaga też BLOCK_END i CRC) |
| 2 | `0x04` | CRC | po payloadzie jest `crc32` |
| 3 | `0x08` | BLOCK_END | DATA: ramka zamyka blok; `crc32` obejmuje cały blok |
| 4–7 | | zarezerwowane | nadawca: 0; odbiorca: ignoruje |

Typowe wartości: wiadomość CTRL w 1 ramce `0x07`; pierwszy fragment `0x01`; środkowy `0x00`; ostatni `0x06`. DATA w środku bloku `0x00`; koniec bloku `0x0C`; koniec strumienia `0x0E`.

### 6.4 Wiadomości CTRL (REQ/RESP/EVT)

- Wiadomość = jeden obiekt JSON UTF-8, **≤ `maxMsg`** bajtów (`hello`: 32768 po obu stronach).
- Fragmentacja: kolejne ramki tej samej wiadomości mają ten sam `seq`, rosnący `off` (bez luk), FIRST na pierwszej, LAST+CRC na ostatniej. CRC32 liczony z **całej** wiadomości (wszystkie fragmenty, bez nagłówków).
- W jednym kierunku fragmenty jednej wiadomości NIE są przeplatane innymi wiadomościami CTRL (komunikaty są krótkie). Strumienie DATA płyną niezależnie.
- Odbiorca: FIRST zeruje bufor; `off` ≠ oczekiwany → `ERR E_PROTO`, porzuć; przekroczenie `maxMsg` → `ERR E_TOO_BIG`; brak kolejnego fragmentu przez 2 s → porzuć, `ERR E_REASM_TIMEOUT`; zły CRC → `ERR E_CRC`.
- Nadawca po `ERR E_CRC` ponawia wiadomość **raz** (ten sam `seq`); inne ERR = żądanie nieudane.
- Przestrzeń `seq`: telefon `0x0001…0x7FFF`, kalkulator `0x8000…0xFFFE` (zawijanie w obrębie przestrzeni; `0` i `0xFFFF` nieużywane). RESP używa `seq` żądania i jest wysyłany przez stronę, która żądanie otrzymała. EVT używa licznika nadawcy.
- Maks. 4 żądania w toku na kierunek. Kalkulator obsługuje żądania telefonu w kolejności (jeden wątek roboczy), z wyjątkiem `ping`, `status.get`, `ota.status`, które obsługuje natychmiast.

### 6.5 Strumienie (DATA/ACK/NAK/RST)

**Otwarcie.** Strumień zawsze powstaje przez komendę CTRL; **identyfikator `chan` przydziela kalkulator** (`ota.prepare`, `hist.get`, `tests.get`, `diag.evlog` → w RESP; `tun.open` → w REQ). Kalkulator nie używa ponownie `chan` otwartego strumienia. Maks. 4 otwarte strumienie. Pierwszą ramkę DATA wolno nadać dopiero po wysłaniu (nadawca = kalkulator) lub odebraniu (nadawca = telefon) RESP otwierającego — ATT gwarantuje kolejność w obrębie połączenia. DATA dla nieznanego `chan` → `RST E_NO_STREAM`.

**Kierunek.** Strumień telefon→kalkulator: DATA na `DATA_RX`, ACK/NAK na `DATA_TX`. Strumień kalkulator→telefon: odwrotnie. Tunel = dwa strumienie o tym samym `chan` (po jednym w każdą stronę).

**Bloki i CRC.** Nadawca dzieli strumień na bloki ≤ `block` (z `hello`, domyślnie 4096 B). Ostatnia ramka bloku ma BLOCK_END|CRC, a `crc32` obejmuje bajty `[początek bloku, off+len)`, gdzie początek bloku = koniec poprzedniego bloku (= potwierdzony offset w chwili rozpoczęcia bloku). Dla tuneli blok kończy się po `block` bajtach **albo** gdy nadawca nie ma więcej danych do wysłania (flush — np. koniec rekordu TLS). Koniec strumienia: ramka z LAST|BLOCK_END|CRC (dopuszczalny `len = 0`, wtedy CRC bloku pustego = `0x00000000`, o ile blok nie zawiera wcześniejszych bajtów).

> Reguły NAK/wznawiania z dwóch akapitów poniżej doprecyzowuje i zastępuje **Errata p.10** (na końcu dokumentu).

**Odbiorca.** Utrzymuje `expected`. Ramka z `off ≠ expected` → odrzuć; jeśli `off > expected`, wyślij `NAK(expected)` (najwyżej raz na 500 ms). Na BLOCK_END: sprawdź CRC bloku → OK: zatwierdź (zapis do flash / bufora pierścieniowego / pliku), wyślij `ACK(off = nowy expected, window)`; błąd: porzuć blok, `NAK(początek bloku)`. ACK wysyłany **po** trwałym przyjęciu danych (dla OTA: po `Update.write` i aktualizacji SHA-256).

**Nadawca.** Wysyła, dopóki `wysłane − potwierdzone < window`. `ACK(x)` → `potwierdzone = x`, nowe okno. `NAK(x)` → cofnij do `x` (musi równać się `potwierdzone`). Brak ACK przez **2000 ms** od wysłania ostatniej ramki z niepotwierdzonymi danymi → cofnij do `potwierdzone` i nadaj ponownie; po 5 kolejnych timeoutach → `RST E_TIMEOUT`.

**Okno.** Początkowe okno odbiorcy: kalkulator — `rxWindow` z `hello` (16384 B) dla strumieni do kalkulatora, w `tun.open` dla tunelu; telefon — `window` w RESP `tun.open` (zalecane 65536 B) i 65536 B domyślnie dla blobów. Okno ≥ `block`. Okno 0 = wstrzymaj (odbiorca wyśle kolejny ACK z oknem > 0, gdy zwolni bufor; nadawca co 2 s wysyła ramkę DATA `len = 0` bez flag jako sondę, na którą odbiorca odpowiada bieżącym ACK).

**Generacja (`seq` w ramkach strumienia).** Startuje od 1; zwiększana przy wznowieniu strumienia (`ota.prepare` po zerwaniu). Ramki ze starą generacją — odrzucić bez odpowiedzi.

**RST.** Natychmiast zamyka strumień (dla tunelu oba kierunki). Odbiorca RST nie odpowiada. Rozłączenie BLE = niejawny RST wszystkich strumieni (OTA: patrz 11.4).

### 6.6 Timeouty warstwy łącza i sesji

| Zdarzenie | Limit | Akcja |
|---|---|---|
| Połączenie bez szyfrowania (poza PAIRING) | 5 s | kalkulator rozłącza |
| Połączenie w PAIRING bez ukończonego parowania | 30 s od żądania parowania (limit SMP) / 120 s okna | rozłącz / koniec trybu |
| Brak `hello` po zaszyfrowaniu i subskrypcji | 10 s | kalkulator rozłącza (`bye {reason:"no_hello"}`) |
| Fragmenty CTRL | 2 s między fragmentami | `ERR E_REASM_TIMEOUT` |
| ACK strumienia | 2 s, 5 prób | ponowienie / `RST E_TIMEOUT` |
| Odpowiedź RPC | wg komendy (rozdz. 9), domyślnie 5 s | po stronie żądającego: błąd `E_TIMEOUT` lokalnie (bez ramki) |
| `tun.open` (kalkulator czeka) | 15 s | traktuj jak błąd transportu (`httpCode = -1`) |
| Bezczynność sesji | brak (supervision timeout łącza wystarcza) | — |
| `evt keepalive` | co 5 s, gdy otwarty jest tunel albo kalkulator czeka na decyzję użytkownika w imieniu telefonu | utrzymuje aplikację iOS w tle |


---

## 7. Sesja: stany, `hello`, odblokowanie, timeouty

### 7.1 Kolejność po stronie telefonu (obie platformy)

1. Połącz (pierwszy raz: wynik skanu po UUID serwisu w trybie PAIRING; później: znany peryferium / bond).
2. (Android) `requestMtu(517)` → poczekaj na `onMtuChanged`.
3. `discoverServices`.
4. **Odczytaj `INFO`** — przy braku bondu system uruchomi parowanie (dialog wpisania kodu). Po sukcesie odczyt zwraca JSON. Porównaj `p`/`pm` z aplikacją.
5. Włącz notyfikacje `CTRL_TX`, potem `DATA_TX`.
6. Wyślij `hello` (rozdz. 9.1). Do odpowiedzi nie wysyłaj innych komend.
7. Jeśli `locked: true` i potrzebna operacja wrażliwa → `auth.unlock`.
8. Wyślij `evt net` przy każdej zmianie dostępności internetu w telefonie.

### 7.2 Stany kalkulatora (`state`)

Kalkulator raportuje stan w `hello`, `status.get` i `evt state`.

| `state` | Znaczenie |
|---|---|
| `calc` | tryb kalkulatora (ekran „0”, przed kodem AI) — możliwe tylko w trybie BLE „Zawsze” |
| `menu` | menu główne trybu AI (bezczynne) |
| `phone` | ekran *Ustawienia → Telefon* |
| `settings` | inne ekrany Ustawień |
| `solve` | rozwiązywanie (tekst, kolejka, wynik) |
| `camera` | kamera włączona (podgląd/zdjęcie) |
| `ota` | aktualizacja (Wi-Fi albo BLE) |
| `pairing` | ekran parowania |
| `busy` | inne ekrany (notatki, sprawdziany, historia, offline solver, zdalna pomoc…) |

**Komendy wymagające dialogu na OLED** (`sec.setAiCode`, `sec.setPanicKey`, `ota.prepare`, `queue.flush`) są dozwolone tylko w stanach `menu` i `phone`; w innych → `E_BUSY {state}` (aplikacja: „Wróć do menu głównego na kalkulatorze”). Pozostałe ograniczenia — kolumna „Stany” w rozdz. 9. Dialogi są wykonywane w wątku UI (rozdz. 14.4) — BLE nigdy nie rysuje bezpośrednio.

### 7.3 Odblokowanie sesji (`auth.unlock`)

- Po `hello` sesja jest **zablokowana** (`locked: true`). Bez odblokowania dozwolone są tylko: `hello`, `ping`, `auth.unlock`, `status.get` (zakres ograniczony), `bye`. Pozostałe → `E_LOCKED`. Wyjątek: komendy wysyłane **przez kalkulator** (`tun.open`) nie wymagają odblokowania — inicjuje je użytkownik, który już wpisał kod AI na klawiaturze.
- `auth.unlock {code}` porównuje z `kalkSettings.aiUnlockCode` w stałym czasie. Odblokowanie trwa do rozłączenia, `auth.lock`, panic albo powrotu kalkulatora do stanu `calc`.
- Ochrona przed zgadywaniem: 5 błędnych prób → blokada 60 s; każda kolejna błędna podwaja blokadę (max 3600 s). W czasie blokady → `E_AUTH_LOCKOUT {retryAfterMs}` bez sprawdzania kodu. Licznik w RAM; zerowany po poprawnym kodzie przez BLE **lub** na klawiaturze. Każda błędna próba → wpis do `event_log` (bez wartości kodu).
- Aplikacja MOŻE zapamiętać kod AI wyłącznie w Keychain (iOS: `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` + `SecAccessControl` `.biometryCurrentSet`) / Android Keystore (klucz AES z `setUserAuthenticationRequired(true)`), za zgodą użytkownika. Nigdy w zwykłych preferencjach ani w kopii zapasowej.
- Kalkulator nigdy nie zwraca kodu AI ani haseł Wi-Fi (pola tylko do zapisu).

### 7.4 Wersjonowanie

- `p` — wersja główna protokołu (liczba całkowita). Zmiany **zgodne wstecz** (nowe komendy, nowe pola, nowe zdarzenia, nowe kody błędów) NIE zmieniają `p`; odbiorca MUSI ignorować nieznane pola i zdarzenia; nieznana komenda → `E_UNKNOWN_CMD`.
- Zmiana niezgodna → `p+1`. Każda strona podaje `p` i `pm` (najstarsza obsługiwana). Wybierana wersja = `min(p_tel, p_kalk)`, o ile ≥ `max(pm_tel, pm_kalk)`; inaczej `E_PROTO {detail:"version"}` i aplikacja pokazuje „Zaktualizuj aplikację” (gdy `p_kalk > p_tel`) albo „Zaktualizuj kalkulator przez Wi-Fi” (odwrotnie). Ten sam `p`/`pm` jest w `INFO`, więc aplikacja wie to przed `hello`.
- `caps` (lista napisów) — funkcje opcjonalne. v1: `tun`, `ota`, `notes.w`, `hist`, `tests`, `wifi`, `queue`, `diag`. Aplikacja ukrywa funkcje, których kalkulator nie ogłasza.

---

## 8. Format payloadu (JSON vs CBOR), konwencje, kody błędów

### 8.1 Decyzja

| Kryterium | Kompaktowy JSON | CBOR |
|---|---|---|
| ESP32 — biblioteka | cJSON (komponent `json` ESP-IDF 5.5 albo `espressif/cjson`), alokacje przez `cJSON_InitHooks` do PSRAM; ~10 KB flash | `espressif/cbor` (tinycbor), ~8 KB flash; trzeba pisać enkodery/dekodery ręcznie |
| Obecny kod | `solve_common` ma tylko wyszukiwarkę kluczy (`_solJsonGetString`) — **nie** nadaje się do wejścia z zewnątrz; i tak potrzebny prawdziwy parser | brak |
| iOS | `JSONEncoder/Decoder` + `Codable` (natywne) | zewnętrzna biblioteka (np. SwiftCBOR) |
| Android | `kotlinx.serialization-json` (natywne w ekosystemie) | `kotlinx.serialization-cbor` (eksperymentalne) / Jackson |
| Rozmiar | komendy 20–600 B; przy 498 B na ramkę różnica 1–2 ramek | ~30–40 % mniej |
| Debug / symulator | czytelne logi, łatwe wektory | wymaga dekodera |
| Dane binarne | nie przenosimy w JSON (strumienie) | natywnie, ale niepotrzebne |

**Decyzja: JSON** dla REQ/RESP/EVT; wszystkie duże i binarne dane (firmware, tunel, historia, sprawdziany, log) — surowe bajty w strumieniach. Koszt CPU/RAM na ESP32 pomijalny (komunikaty rzadkie, ≤ 32 KB, bufor w PSRAM).

### 8.2 Konwencje JSON

- UTF-8 bez BOM. Nadawcy NIE escapują znaków spoza ASCII (`\uXXXX`) — wysyłają surowy UTF-8; odbiorcy MUSZĄ akceptować oba zapisy.
- Żądanie: `{"cmd":"<nazwa>", …argumenty…}`. Odpowiedź: `{"ok":true, …}` albo `{"ok":false,"err":"E_…","msg":"…opcjonalny opis…", …pola błędu…}`. Zdarzenie: `{"evt":"<nazwa>", …}`.
- Liczby: tylko całkowite (int32/uint32); brak float. Bool: `true/false`. Brak `null`, chyba że tabela mówi inaczej. Kolejność pól dowolna.
- Odbiorca MUSI ignorować nieznane pola. Maks. zagłębienie obiektów: 4 (kalkulator odrzuca głębsze `E_BAD_REQ`).
- Napisy mają limity bajtowe UTF-8 (podane w tabelach). Limity notatek liczone jak na serwerze — w **jednostkach UTF-16** (JS `String.length`), patrz 12.2.
- Czas: `time` = sekundy Unix (UTC); `upS` = sekundy od startu kalkulatora (historia zapisuje `millis()/1000` — po restarcie traci sens; aplikacja pokazuje „sesja X”, nie datę).
- Klawisze (`KalkKey`): nazwy enumu bez prefiksu `KEY_`: `MUL`, `DIV`, `MPLUS`, `MMINUS`, `MR`, `MC`, `SQRT`, `PERCENT`, `MU` (tylko te są dozwolone jako panic — `kalkPanicKeyAllowed`).

### 8.3 Kody błędów (`err`)

| Kod | Znaczenie | Dodatkowe pola |
|---|---|---|
| `E_PROTO` | Niezgodna wersja / naruszenie protokołu / MTU < 104 | `detail` |
| `E_BAD_REQ` | Brak/zły typ pola, poza zakresem | `field` |
| `E_UNKNOWN_CMD` | Nieznana komenda | — |
| `E_TOO_BIG` | Przekroczony `maxMsg` / limit rozmiaru | `max` |
| `E_LOCKED` | Wymaga `auth.unlock` | — |
| `E_AUTH` | Zły kod AI | `left` (próby do blokady) |
| `E_AUTH_LOCKOUT` | Blokada po błędnych próbach | `retryAfterMs` |
| `E_BUSY` | Niedozwolone w obecnym stanie | `state` |
| `E_CANCELLED` | Użytkownik anulował na kalkulatorze (C/CE) albo panic | — |
| `E_TIMEOUT` | Upłynął czas (dialog, strumień) | — |
| `E_NOT_FOUND` | Brak wpisu / sieci / bondu | — |
| `E_LIMIT` | Limit danych (liczba notatek, rozmiar pliku, liczba sieci) | `max` |
| `E_STORAGE` | Błąd SPIFFS/NVS | — |
| `E_NET` | Brak internetu / błąd połączenia (kalkulator: brak Wi-Fi i tunelu; telefon: gniazdo) | `detail`: `offline`, `dns`, `refused`, `timeout`, `reset` |
| `E_FORBIDDEN` | Host/port spoza listy (tunel) | — |
| `E_SERVER` | Serwer zwrócił błąd | `http`, `msg` (komunikat serwera) |
| `E_NOT_CLAIMED` | Urządzenie nie jest połączone z kontem | — |
| `E_BATTERY` | Za słaba bateria do aktualizacji | `mv`, `minMv` (3700) |
| `E_VERSION` | Wersja niedozwolona (ta sama / downgrade bez zgody) | `current` |
| `E_IMAGE` | Zły obraz (magic, chip, `esp_app_desc`, rozmiar) | `detail` |
| `E_HASH` | SHA-256 obrazu ≠ zadeklarowany | — |
| `E_SIG` | Podpis ECDSA niepoprawny / brak | — |
| `E_NO_STREAM` | Nieznany kanał | — |
| `E_INTERNAL` | Błąd wewnętrzny (brak pamięci itp.) | `detail` |

---

## 9. Katalog komend i zdarzeń

Kolumny: **Kier.** T→K (telefon → kalkulator) / K→T. **Unl.** = wymaga `auth.unlock`. **Stany** = dozwolone `state` (`*` = wszystkie poza `ota`, `pairing`). **TO** = timeout odpowiedzi po stronie żądającego.

### 9.1 Sesja

| Komenda | Kier. | Żądanie | Odpowiedź (`ok:true`) | Błędy | Unl. | Stany | TO |
|---|---|---|---|---|---|---|---|
| `hello` | T→K | `p` int, `pm` int, `app` str ≤ 24 (`"ios/1.0.0"`, `"android/1.0.0"`), `phone` str ≤ 24 (nazwa urządzenia podana przez użytkownika/OS), `os` str ≤ 24, `mtu` int (ATT MTU widziane przez telefon), `time` uint32 (Unix), `net` `{online:bool, kind:"wifi"|"cell"|"other"|"none"}`, `caps` [str] | `p`, `pm`, `fw` (np. `"3.0.0"`), `dev` (Device ID 12 hex), `name` (`"KalkMate-3B94"`), `hw` (`"s3"`), `caps` [str], `maxMsg` (32768), `block` (4096), `rxWindow` (16384), `locked` bool, `state`, `bondId` (8 hex — id tego telefonu w `bonds.list`) | `E_PROTO` | nie | wszystkie | 5 s |
| `ping` | T→K, K→T | — | `time` (Unix wg kalkulatora albo 0), `upS` | — | nie | wszystkie | 3 s |
| `auth.unlock` | T→K | `code` str 1–11 cyfr | `locked:false` | `E_AUTH`, `E_AUTH_LOCKOUT`, `E_BAD_REQ` | nie | wszystkie | 5 s |
| `auth.lock` | T→K | — | `locked:true` | — | nie | wszystkie | 3 s |
| `bye` | T→K | `reason` str | — (kalkulator odpowiada i rozłącza po 200 ms) | — | nie | wszystkie | 3 s |

`hello.time`: jeśli kalkulator nie ma czasu z SNTP, ustawia zegar systemowy (`settimeofday`) na `time` (tylko dla znaczników `event_log`; TLS nie sprawdza dat — `CONFIG_MBEDTLS_HAVE_TIME_DATE` nieustawione).

`hello.phone` jest zapisywane jako nazwa bondu (NVS `kalkble`, rozdz. 14.3) i pokazywane na OLED po transliteracji do ASCII.

### 9.2 Status i konto

| Komenda | Kier. | Żądanie | Odpowiedź | Błędy | Unl. | Stany | TO |
|---|---|---|---|---|---|---|---|
| `status.get` | T→K | — | `fw`, `otaChannel` (`"stable"`/`"beta"` — ustawienie), `state`, `upS`, `bat` `{mv, pct (0–100 albo -1), charging, usb, src:"max17048"|"adc"|"none"}`, `queue` `{count, max:3}`; **tylko po odblokowaniu** dodatkowo: `wifi` `{saved:int, connected:bool, ssid?, rssi?}`, `account` (ostatni znany stan, może być `null`): `{paired, email?, licenseStatus?, daysLeft?, aiModel?, at (upS pobrania)}` | — | częściowo | wszystkie | 3 s |
| `account.refresh` | T→K | — | `account` jak wyżej (świeże: `GET /api/device/account-status` przez Wi-Fi albo tunel) | `E_NET`, `E_SERVER` | tak | `*` poza `solve`, `camera` | 30 s |
| `fw.info` | T→K | — | `version`, `otaChannel`, `partition` (`"app0"`/`"app1"`), `pendingValidation` bool (`otaIsPendingValidation()`), `idf` (np. `"5.5.0"`) | — | tak | wszystkie | 3 s |

### 9.3 Ustawienia

`settings.get` → `{ok, values:{…}, langs:[{i, code, name}]}`. `settings.set {values:{…}}` — dowolny podzbiór pól; walidacja **całości przed zapisem** (wszystko albo nic); zapis przez `kalkSaveSettings()` w wątku UI; natychmiastowe zastosowanie (kontrast `kalkContrastFor`, `kalkApplyRotation`, język). Odpowiedź = pełne `values` po zmianie.

| Pole JSON | Pole `KalkMateSettings` / NVS `kalkmate` | Typ / zakres | Znaczenie |
|---|---|---|---|
| `brightness` | `brightness` / `bright` | 0–15 | jasność OLED (kontrast 25–105) |
| `language` | `language` / `lang` | 0–11 | 0 PL, 1 EN, 2 DE, 3 CS, 4 SK, 5 LT, 6 BE, 7 ES, 8 PT, 9 FR, 10 IT, 11 KO |
| `solveMode` | `solveMode` | 0–2 | 0 szczegółowy, 1 tylko obliczenia, 2 tylko wynik |
| `autoSleep` | `autoSleep` | bool | auto-uśpienie |
| `sleepMinutes` | `sleepMinutes` / `sleepMin` | 0–10 | indeks: 30 s, 1, 2, 3, 4, 5, 10, 15, 20, 25, 30 min |
| `rotate180` | `rotate180` | bool | obrót ekranu |
| `camWbMode` | `camWbMode` / `camWb` | 0–4 | 0 auto, 1 słonecznie, 2 pochmurno, 3 biuro, 4 dom |
| `camBrightness` | `camBrightness` / `camBright` | −2…2 | korekta jasności kamery |
| `camModel` | `camModel` | 0–2 | 0 auto, 1 OV2640, 2 OV5640 |
| `wifiKeep` | `wifiKeep` | 0–3 | Wi-Fi w uśpieniu: 0 rozłącz, 1 15 min, 2 1 h, 3 zawsze |
| `aiEffort` | `aiEffort` | 0–4 | 0 auto, 1 minimalne, 2 krótkie, 3 średnie, 4 długie (`x-ai-effort`) |
| `otaBeta` | `otaBeta` | 0–1 | kanał OTA: 0 stabilny, 1 beta |

Pola `aiUnlockCode` i `panicKey` **nie** są w `settings.*` (rozdz. 9.4). Pole `camJpegMode` (NVS) nie jest wystawiane w v1.

| Komenda | Kier. | Żądanie | Odpowiedź | Błędy | Unl. | Stany | TO |
|---|---|---|---|---|---|---|---|
| `settings.get` | T→K | — | `values`, `langs` | — | tak | wszystkie | 3 s |
| `settings.set` | T→K | `values` (obiekt) | `values` | `E_BAD_REQ {field}`, `E_STORAGE`, `E_BUSY` | tak | `*` poza `settings`, `camera`, `solve` | 5 s |
| `ble.get` | T→K | — | `mode`: `"off"`/`"ai"`/`"always"`; `netPref`: `"ask"`/`"auto"`/`"wifi"`/`"phone"` | — | tak | wszystkie | 3 s |
| `ble.set` | T→K | `mode?`, `netPref?` | jak `ble.get` | `E_BAD_REQ` | tak | `*` | 5 s |

`ble.set {mode:"off"}` → odpowiedź, potem `bye {reason:"off"}` i wyłączenie stosu; ponowne włączenie tylko z menu kalkulatora. Znaczenie `netPref` — rozdz. 10.2.

### 9.4 Bezpieczeństwo: kod AI i panic key

| Komenda | Kier. | Żądanie | Odpowiedź | Błędy | Unl. | Stany | TO |
|---|---|---|---|---|---|---|---|
| `sec.setAiCode` | T→K | `current` str (obecny kod AI — **wymagany zawsze**, także w odblokowanej sesji), `new` str 1–11 cyfr | — | `E_AUTH`, `E_AUTH_LOCKOUT`, `E_BAD_REQ`, `E_CANCELLED`, `E_TIMEOUT`, `E_BUSY`, `E_STORAGE` | tak | `menu`, `phone` | 75 s |
| `sec.setPanicKey` | T→K | `current` str, `key` (nazwa z 8.2) | — | jw. + `E_BAD_REQ {field:"key"}` gdy klawisz niedozwolony | tak | `menu`, `phone` | 75 s |

Przebieg `sec.setAiCode` (nie osłabia zasady „menu za kodem AI” i chroni przed zablokowaniem urządzenia — `CLAUDE.md`, „martwy klawisz”):

1. Kalkulator sprawdza `current` (liczy się do limitu prób 7.3).
2. OLED: „Telefon zmienia kod AI” / „Wpisz NOWY kod na klawiaturze i naciśnij =” (cyfry maskowane `*`). C/CE = anuluj.
3. Wpisany kod ≠ `new` → „Kody się różnią” (max 3 próby) → `E_CANCELLED`. Brak reakcji 60 s → `E_TIMEOUT`.
4. Zgodny → `saveAiCode(new)` + `kalkSettings.aiUnlockCode` → `ok`. Wymóg wpisania nowego kodu na klawiaturze gwarantuje, że da się go wpisać (nie zawiera martwego klawisza). Jednocześnie telefon sparowany wcześniej (tryb BLE „Zawsze”) pozwala odzyskać urządzenie, gdy klawisz z obecnego kodu przestał działać: obecny kod podaje telefon, nowy (z działających klawiszy) wpisuje się na klawiaturze.

`sec.setPanicKey`: analogicznie; OLED „Naciśnij nowy klawisz panic: [MU]”; użytkownik musi nacisnąć dokładnie ten klawisz (dowód, że działa) → `savePanicKey` + `kalkSettings.panicKey`.

### 9.5 Wi-Fi

| Komenda | Kier. | Żądanie | Odpowiedź | Błędy | Unl. | Stany | TO |
|---|---|---|---|---|---|---|---|
| `wifi.list` | T→K | — | `nets` [`{idx, ssid}`] (idx 0 = ostatnio używana; **bez haseł**), `max` (8) | — | tak | wszystkie | 3 s |
| `wifi.add` | T→K | `ssid` str 1–32 B, `pass` str: pusty (sieć otwarta) albo 8–63 znaki ASCII albo 64 hex, `test` bool (opcj.) | `idx` (0), `count`; przy `test:true` także `connected` bool, `reason` (kod rozłączenia `wifiLastDiscReason()` przy porażce) | `E_BAD_REQ {field}`, `E_STORAGE`, `E_BUSY` | tak | `*` poza `solve`, `camera` | 5 s; z `test` 30 s |
| `wifi.forget` | T→K | `idx` | `count` | `E_NOT_FOUND` | tak | `*` poza `solve`, `camera` | 3 s |
| `wifi.scan` | T→K | `max` int ≤ 20 (domyślnie 20) | `aps` [`{ssid, rssi, auth:"open"|"wep"|"wpa"|"wpa2"|"wpa3"|"wpa2-ent"|"other", ch, saved:bool}`] posortowane malejąco po `rssi`, bez duplikatów SSID | `E_BUSY` | tak | `*` poza `solve`, `camera` | 15 s |

`wifi.add` używa `wifiAddNetwork()` (sieć na początek listy, duplikat SSID przesuwany z nowym hasłem, max `_WP_MAX_NETS` = 8 — przy pełnej liście zachowanie jak w UI). Skan: `wifiStaOnLimited()` + skan; po skanie Wi-Fi wraca do stanu sprzed komendy. Hasło po zapisie jest zerowane w buforach (`memset`).

### 9.6 Sparowane telefony

| Komenda | Kier. | Żądanie | Odpowiedź | Błędy | Unl. | Stany | TO |
|---|---|---|---|---|---|---|---|
| `bonds.list` | T→K | — | `bonds` [`{id (8 hex = pierwsze 4 B SHA-256 z typu+adresu tożsamości), name, self:bool, lastSeen (Unix albo 0)}`], `max` (3) | — | tak | wszystkie | 3 s |
| `bonds.remove` | T→K | `id` | — (przy `self` potem `bye {reason:"bond_removed"}`) | `E_NOT_FOUND` | tak | `*` | 5 s |

### 9.7 Historia, notatki, sprawdziany, kolejka, diagnostyka

Szczegóły formatów — rozdz. 12. „Blob” = RESP z `blob:{chan, size, crc32 (u32), ctype}`, po którym kalkulator wysyła strumień DATA (`DATA_TX`); telefon potwierdza ACK; `crc32` = CRC całej treści (kontrola końcowa po złożeniu).

| Komenda | Kier. | Żądanie | Odpowiedź | Błędy | Unl. | Stany | TO |
|---|---|---|---|---|---|---|---|
| `hist.list` | T→K | — | `items` [`{idx (0 = najnowszy), q (≤ 80 B, ucięte na granicy UTF-8), qLen, aLen, upS}`], `max` (5) | `E_STORAGE` | tak | `*` | 5 s |
| `hist.get` | T→K | `idx`, `img?` (bool, fw ≥ 3.1.1) | blob `application/json`: `{"q":…, "a":…, "upS":…}` (`a` ≤ 65000 B). Rysunek w `a`: przy `img:true` linia `@IMG <szer> <wys> <base64 XBM>`, inaczej podpis „[Rysunek]” w języku kalkulatora | `E_NOT_FOUND` | tak | `*` | 5 s + strumień |
| `notes.list` | T→K | — | `notes` [`{idx, i (id serwera albo null), t (tytuł, UTF-8), cLen}`], `bytes`, `maxBytes` (61440), `max` (50), `claimed` (true/false/null — ostatnio znany) | `E_STORAGE` | tak | `*` | 5 s |
| `notes.get` | T→K | `idx` | `idx`, `i`, `t`, `c` (inline; ≤ 4000 jednostek UTF-16) | `E_NOT_FOUND` | tak | `*` | 5 s |
| `notes.put` | T→K | `i?` (brak = nowa), `t` ≤ 60, `c` ≤ 4000 (UTF-16) | `i` (id), `mode`: `"server"`/`"local"` | `E_LIMIT {max}`, `E_NET`, `E_SERVER`, `E_STORAGE`, `E_NOT_FOUND`, `E_BAD_REQ` | tak | `*` poza `solve`, `camera` | 45 s |
| `notes.delete` | T→K | `i` (gdy `claimed`) albo `idx` (tryb lokalny) | `mode` | jw. | tak | jw. | 45 s |
| `notes.sync` | T→K | — | `count`, `claimed` | `E_NET`, `E_SERVER`, `E_STORAGE` | tak | jw. | 45 s |
| `tests.list` | T→K | — | `tests` [`{idx, t, cLen}`] | `E_STORAGE` | tak | `*` | 5 s |
| `tests.get` | T→K | `idx` | blob `application/json`: `{"t":…, "c":…}` | `E_NOT_FOUND` | tak | `*` | 5 s + strumień |
| `tests.sync` | T→K | — | `count` | `E_NET`, `E_SERVER`, `E_STORAGE` | tak | jw. | 60 s |
| `queue.list` | T→K | — | `count`, `max` (3), `items` [`{idx, type:"text"|"photo", attempts, size}`] | — | tak | `*` | 3 s |
| `queue.flush` | T→K | — | `started:true` (od razu); dalej `evt solve` | `E_BUSY`, `E_NET` (telefon offline) | tak | `menu`, `phone` | 5 s |
| `diag.evlog` | T→K | — | blob `text/plain` (`/evlog.txt`) | `E_NOT_FOUND` | tak | `*` | 5 s + strumień |

### 9.8 Firmware

| Komenda | Kier. | Żądanie | Odpowiedź | Błędy | Unl. | Stany | TO |
|---|---|---|---|---|---|---|---|
| `fw.ticket` | T→K | — (kanał = ustawienie `otaBeta`) | wynik `POST /api/device/firmware/ticket` (rozdz. 17.2): `version`, `channel`, `downgrade` bool, `notes`, `size`, `sha256` (64 hex), `sig` (base64 DER), `url`, `expiresAt` (Unix), `newer` bool (wersja ≠ bieżącej i (wyższa albo `downgrade`)) | `E_NET`, `E_SERVER` | tak | `*` poza `solve`, `camera` | 45 s |
| `ota.prepare` | T→K | `version`, `size`, `sha256`, `sig`, `channel`, `downgrade` bool | `chan`, `gen`, `offset` (0 albo punkt wznowienia), `block`, `window` | `E_BATTERY`, `E_VERSION`, `E_IMAGE {detail:"size"}`, `E_SIG` (brak `sig`), `E_CANCELLED`, `E_TIMEOUT`, `E_BUSY` | tak | `menu`, `phone` (wznowienie: `ota`) | 75 s |
| `ota.status` | T→K | — | `state`: `"idle"`/`"receiving"`/`"waiting"` (zerwane, czeka na wznowienie)/`"verifying"`/`"done"`, `written`, `size`, `version` | — | tak | wszystkie | 3 s |
| `ota.commit` | T→K | — | `rebootInMs` (1500) | `E_IMAGE`, `E_HASH`, `E_SIG`, `E_STORAGE` | tak | `ota` | 30 s |
| `ota.abort` | T→K | — | — | — | tak | `ota` | 5 s |

### 9.9 Tunel (inicjuje kalkulator)

| Komenda | Kier. | Żądanie | Odpowiedź | Błędy | TO |
|---|---|---|---|---|---|
| `tun.open` | K→T | `chan` (przydzielony przez kalkulator), `host` str, `port` int, `window` (okno kalkulatora dla danych do niego, 16384), `connectMs` (12000) | `window` (okno telefonu, zalecane 65536) — po **udanym** połączeniu TCP | `E_FORBIDDEN`, `E_NET {detail}`, `E_BUSY` (telefon ma już 2 tunele) | 15 s |

Zamykanie: półzamknięcie = DATA z LAST (TCP FIN w danym kierunku); przerwanie = `RST`. Telefon po LAST od kalkulatora wykonuje `shutdown(SHUT_WR)`; gniazdo zamyka, gdy oba kierunki zakończone. Błąd gniazda → `RST {err:"E_NET",detail}`. Rozłączenie BLE → telefon zamyka wszystkie gniazda tunelu. Maks. 2 tunele jednocześnie.

### 9.10 Zdarzenia

| Zdarzenie | Kier. | Pola | Kiedy |
|---|---|---|---|
| `state` | K→T | `state`, `reason?` | zmiana stanu (7.2) |
| `keepalive` | K→T | — | co 5 s przy otwartym tunelu / dialogu dla telefonu |
| `battery` | K→T | jak `status.get.bat` | zmiana `pct` o ≥ 5, zmiana ładowania/USB |
| `solve` | K→T | `phase`: `"connecting"`/`"sending"`/`"waiting"`/`"done"`/`"queued"`/`"error"`, `transport`: `"wifi"`/`"ble"`, `rid` (x-request-id), `http?`, `bytes?` | postęp wysyłki zadania (bez treści!) — do UI aplikacji i powiadomień |
| `bye` | K→T | `reason`: `"panic"`, `"sleep"`, `"off"`, `"reboot"`, `"user"`, `"bond_removed"`, `"no_hello"`, `"calc_mode"` | przed rozłączeniem przez kalkulator |
| `net` | T→K | `online` bool, `kind` | zmiana dostępności internetu w telefonie |

---

## 10. Internet przez telefon — przebieg i UX na OLED

### 10.1 Warstwa transportu w firmware

`WiFiClientSecure` (platforma `kalk/http.h`) dostaje alternatywny transport:
mbedTLS `mbedtls_ssl_set_bio(ctx, tun, bleTunSend, bleTunRecv, nullptr)` zamiast
gniazda lwIP. `HTTPClient` i cały kod `solve`/`notes`/`tests`/`device_account`/
bilet firmware pozostają bez zmian, z wyjątkiem wyboru transportu i dwóch
nagłówków (3.2). Semantyka timeoutów jak w gnieździe: `connect` = `tun.open`
(≤ `connectMs`), odczyt/zapis z `SO_RCVTIMEO/SO_SNDTIMEO` = te same wartości co
dla Wi-Fi (`_SOL_HTTP_TIMEOUT_MS`, 12 s connect). Panic: zamiast `shutdown(fd)`
— `RST` tunelu, który budzi `bleTunRecv` z błędem (zadanie `solPost` kończy się
samo, wątek UI czeka na `ctx.done` jak dziś). Błąd `tun.open` / zerwanie łącza →
`POST()` zwraca −1 → `_SOL_RES_RETRY` → kolejka offline z **tym samym**
`x-request-id` (serwer odda wynik z cache idempotencji bez ponownego pobrania
tokenów).

### 10.2 Wybór transportu (`_solEnsureNet` zamiast `_solEnsureWifi`)

Ustawienie `netPref` (NVS `kalkble/netPref`, u8; *Ustawienia → Telefon → Wysyłka zadań*):

| Wartość | Nazwa | Algorytm |
|---|---|---|
| 0 `ask` (domyślne) | Pytaj | Wi-Fi jak dziś; gdy się nie da → pytanie „wysłać przez telefon?” |
| 1 `auto` | Automatycznie | Wi-Fi; gdy się nie da → telefon bez pytania |
| 2 `wifi` | Tylko Wi-Fi | zachowanie sprzed BLE |
| 3 `phone` | Najpierw telefon | gdy telefon gotowy (połączony + `net.online`) → od razu telefon; inaczej Wi-Fi, potem jak `ask` |

„Wi-Fi się nie da” = brak zapisanej sieci (natychmiast, bez ekranu „Brak WiFi! Ustaw sieć w menu”) **albo** nieudane łączenie (obecna logika `_solEnsureWifiImpl` z jej limitami) **albo** C/CE / `[>]` podczas łączenia. Podczas ekranu „Łączę z: <SSID>” przy gotowym telefonie pokazuj podpowiedź „[>] przez telefon” — klawisz ARROW przerywa łączenie Wi-Fi i wybiera telefon.

Przed wysyłką przez telefon: `WiFi.mode(WIFI_OFF)` (całe radio dla BLE), parametry łącza „transfer”.

### 10.3 Ekrany OLED (PL; pozostałe języki przez `_solT`/`i18n_extra`)

| Sytuacja | Ekran | Klawisze |
|---|---|---|
| `ask`, telefon gotowy | „Brak Wi-Fi” / „Wysłać przez telefon?” / „<nazwa telefonu>” | OK = wyślij, C/CE = do kolejki offline |
| Bond istnieje, telefon niepołączony | „Czekam na telefon…” / „Otwórz aplikację KalkMate” / licznik 20 s (advertising 30 ms) | C/CE = do kolejki |
| Telefon połączony, `net.online = false` | „Telefon bez internetu” → jak dziś „Zadanie w kolejce” | — |
| Brak bondów | jak dziś (kolejka offline, „Brak WiFi”) | — |
| Wysyłka | jak dziś „AI rozwiązuje zadanie” + licznik sekund, ikona telefonu zamiast chmury, mała linia „przez telefon” | panic jak dziś |
| Treść na bieżąco | bez zmian (`x-resp-stream: 2` działa identycznie przez tunel) | jak dziś |
| Błąd | `_solShowSendError` jak dziś; przy błędzie transportu tytuł „Błąd połączenia (telefon)” + notka kolejki | — |

Aplikacja w tym czasie: powiadomienie lokalne „Kalkulator wysyła zadanie przez telefon” (z `evt solve`, bez treści), w tle — patrz 15.

### 10.4 Sekwencja (zdjęcie, telefon połączony)

```mermaid
sequenceDiagram
  participant U as Uczeń
  participant K as Kalkulator
  participant T as Telefon (aplikacja)
  participant S as api.kalkmate.pl
  U->>K: zdjęcie (kamera ON→capture→OFF)
  K->>K: Wi-Fi niedostępne → „Wysłać przez telefon?” → OK
  K->>T: EVT solve {phase:"connecting", transport:"ble", rid}
  K->>T: REQ tun.open {chan:7, host:"api.kalkmate.pl", port:443, window:16384}
  T->>S: TCP connect :443
  T-->>K: RESP {ok:true, window:65536}
  K->>T: DATA chan 7 (ClientHello…)  [TLS end-to-end K↔S]
  T->>S: bajty bez zmian
  S-->>T: ServerHello…
  T-->>K: DATA chan 7 (DATA_RX), ACK na DATA_TX
  K->>T: DATA: POST /api/device/solve + nagłówki urządzenia + x-transport: ble + JPEG (multipart)
  K->>T: EVT keepalive co 5 s
  S-->>T: 200, spacje/\x02 treść…\x03 JSON (strumień)
  T-->>K: DATA (treść na OLED na bieżąco)
  S-->>T: FIN
  T-->>K: DATA LAST
  K->>T: DATA LAST (zamknięcie), EVT solve {phase:"done"}
```

### 10.5 Kolejka offline przez telefon

- Pozycje kolejki (`offline_queue`, max 3) są wysyłane tą samą ścieżką z zapisanym `x-request-id`; transport wybierany jak w 10.2.
- Gdy telefon połączy się (`hello` + `net.online`), kalkulator jest w `menu`, a kolejka nie jest pusta → OLED: „Wysłać N zaległych zadań przez telefon?” OK/C. Aplikacja może też wywołać `queue.flush` (te same reguły UI).
- Zasady RETRY/FATAL, licznik prób (`_OQ_MAX_ATTEMPTS` = 3) i usuwanie pozycji — bez zmian.

### 10.6 Kamera a BLE

Zdjęcie robione jest przed wyborem transportu (kamera OFF przed wysyłką — jak dziś przed Wi-Fi). Podczas pracy kamery łącze BLE pozostaje w parametrach „spoczynek” i nie przesyła danych (rozdz. 13.2).

---

## 11. Aktualizacja firmware przez telefon

### 11.1 Zasada

Kalkulator przyjmuje obraz przez BLE **tym samym kodem weryfikacji** co OTA
Wi-Fi (`net/ota_update`): strumieniowe SHA-256 całego `.bin`, ECDSA P-256 tym
samym kluczem publicznym (`_OTA_PUBLIC_KEY_PEM`, `mbedtls_pk_verify`
`MBEDTLS_MD_SHA256`), zapis przez `Update` (`esp_ota_*`), bramka baterii
`_otaBatteryOk` (≥ 3,70 V albo zasilanie zewnętrzne), `otaMarkPendingValidation()`
po `Update.end()`, mechanizm rollbacku bez zmian. FW MUSI wydzielić z
`otaInstall` wspólne funkcje (np. `otaVerifyBegin/Update/Finish(sigB64)`,
`otaBatteryGate()`), używane przez obie ścieżki — żadnej kopii logiki
kryptograficznej.

### 11.2 Pobranie przez telefon (bilet)

1. Aplikacja: `fw.ticket` → kalkulator wykonuje `POST /api/device/firmware/ticket` (Wi-Fi albo tunel; uwierzytelnienie tokenem urządzenia; kanał z `otaBeta`) i zwraca wynik.
2. Aplikacja pobiera `url` (HTTPS, zwykły klient HTTP telefonu; iOS: background `URLSession`; Android: `WorkManager`/`DownloadManager`), z obsługą `Range` (wznawianie), sprawdza `size` i `sha256` (kontrola integralności po stronie telefonu — **nie** zastępuje weryfikacji w kalkulatorze). Plik w katalogu aplikacji (bez kopii zapasowej), usuwany po instalacji albo po 7 dniach.
3. Bilet ważny 24 h; pobrany plik można zainstalować później (np. w szkole, bez internetu) — `ota.prepare` przekazuje `sig` i `sha256` z biletu.

### 11.3 Instalacja

```mermaid
sequenceDiagram
  participant T as Telefon
  participant K as Kalkulator
  T->>K: ota.prepare {version, size, sha256, sig, channel, downgrade}
  K->>K: stan menu/phone? bateria ≥3,70 V lub USB? size w (64 KB, 0x640000]? sig niepusty? polityka wersji
  K->>K: OLED „Aktualizacja z telefonu v2.4.0 > v3.0.1” [OK] Instaluj [C/CE] Anuluj
  K-->>T: RESP {chan:9, gen:1, offset:0, block:4096, window:16384}
  loop bloki 4 KB
    T->>K: DATA chan 9 (DATA_RX) … BLOCK_END+CRC
    K->>K: pierwszy blok: magic 0xE9, chip ESP32-S3, esp_app_desc.version == version
    K->>K: Update.write + SHA-256
    K-->>T: ACK(off, window)
  end
  T->>K: DATA LAST
  T->>K: ota.commit
  K->>K: SHA-256 == sha256? ECDSA(sig) OK? Update.end(true), otaMarkPendingValidation()
  K-->>T: RESP {rebootInMs:1500}
  K-->>T: EVT bye {reason:"reboot"}
  K->>K: restart → nowa wersja (PENDING) 
  T->>K: (po ponownym połączeniu) hello → fw nowa; account.refresh przez tunel → HTTPS 200 → otaConfirmServerOk()
```

Kontrole w kalkulatorze (w tej kolejności, każda ma swój błąd):

| Kontrola | Kiedy | Błąd |
|---|---|---|
| Stan `menu`/`phone`, brak trwającej OTA Wi-Fi | `ota.prepare` | `E_BUSY` |
| Bateria: `_otaBatteryOk` (≥ 3700 mV albo `batteryIsCharging() || batteryIsUsbPresent()`) | `ota.prepare` i ponownie przed `ota.commit` | `E_BATTERY {mv, minMv:3700}` |
| `64 KiB < size ≤ 0x640000`, `sig` niepusty (base64 DER ≤ 128 B), `version` = `\d+.\d+.\d+` | `ota.prepare` | `E_IMAGE`, `E_SIG`, `E_BAD_REQ` |
| Polityka wersji: `version > FW_VERSION` → OK; `==` → `E_VERSION`; `<` → wymaga `downgrade:true` (powrót z bety, zwraca go serwer w bilecie) **i** dodatkowego ekranu „STARSZA WERSJA v2.4.0 — kontynuować?”; dla `version < 3.0.0` dopisek „Ta wersja nie obsługuje telefonu” | `ota.prepare` | `E_VERSION {current}` |
| Potwierdzenie użytkownika na OLED (zawsze — telefon w kieszeni nie może sam wgrać firmware) | `ota.prepare` | `E_CANCELLED`, `E_TIMEOUT` (60 s) |
| Pierwszy blok: bajt 0 = `0xE9`; `chip_id` w rozszerzonym nagłówku obrazu = `0x0009` (ESP32-S3); `esp_app_desc_t` pod offsetem 32: `magic_word = 0xABCD5432`, `version` == `version` z żądania | pierwszy blok | `RST E_IMAGE {detail}` + `Update.abort()` |
| Suma bajtów == `size`; SHA-256 == `sha256`; ECDSA | `ota.commit` | `E_IMAGE`, `E_HASH`, `E_SIG` (+ `Update.abort()`) |

Podczas OTA: `powerSetInhibit(true)` (bez auto-uśpienia), Wi-Fi wyłączone, ekran postępu jak `_otaDrawProgress` z tytułem „Aktualizacja z telefonu”, C/CE = anuluj (potwierdzenie) → `RST E_CANCELLED`. Panic: przerywa OTA (`Update.abort()`), rozłącza BLE.

### 11.4 Wznawianie

- Zerwanie łącza w trakcie (stan `receiving`): kalkulator **nie** robi `Update.abort()`; zachowuje kontekst `Update` i SHA-256 w RAM, stan `waiting`, ekran „Połączenie z telefonem przerwane — czekam 5:00” (C/CE = anuluj), advertising RECONNECT 30 ms.
- Aplikacja po ponownym połączeniu (`hello` → `state:"ota"`) wysyła `ota.status`, potem `ota.prepare` z **tym samym** `sha256`/`size`/`version` → RESP `offset` = potwierdzone bajty, `gen+1`. Telefon nadaje od `offset`. Bez ponownego potwierdzenia na OLED (ta sama sesja aktualizacji).
- Inne `sha256` przy trwającej sesji → `E_BUSY`; aplikacja może wysłać `ota.abort` i zacząć od nowa.
- Po 5 min bez wznowienia, po restarcie albo przy panic → `Update.abort()` (pierwszy sektor skasowany — obraz nie do uruchomienia, `otadata` bez zmian). Wznowienie **po restarcie nie jest możliwe** (`esp_ota_begin` kasuje partycję); telefon ma plik lokalnie, więc wysyła od zera.

### 11.5 Po restarcie

Nowy obraz startuje jako PENDING (dwie warstwy rollbacku z `docs/COMPAT.md` rozdz. 3 — bez zmian). Zatwierdzenie: pierwsza odpowiedź HTTPS 200 z `api.kalkmate.pl` — przez Wi-Fi **albo przez tunel**. Aplikacja po aktualizacji MUSI od razu wywołać `account.refresh` (wymusza takie żądanie). Bez tego firmware nadal ma ochronę przed boot-loopem (3 nieudane starty → poprzednia partycja).

---

## 12. Historia, notatki, sprawdziany

### 12.1 Historia (`data/history`)

- 5 wpisów (`HIST_LIMIT`), pliki `/hist<N>.bin` (magic `KSH1`), pytanie ≤ 500 B (`HIST_Q_MAX`), odpowiedź ≤ 65000 B (`HIST_A_MAX`), znacznik `upS`. Zdjęcie zapisuje pytanie `"[Zdjecie]"`.
- v1 tylko odczyt: `hist.list`, `hist.get` (`historyCount`/`historyGet`). Treść odpowiedzi to tekst z serwera (UTF-8, wzory LaTeX między `$…$` — aplikacja MOŻE renderować LaTeX, np. iosMath/KaTeX w WebView, MathJax/`jlatexmath` na Androidzie).

### 12.2 Notatki (`data/notes`, `data/kalk_entries`)

- Plik `/notes.json`: tablica `[{"t":"tytuł","c":"treść"},…]`, ≤ 60 KB (`_NOTES_MAX_BYTES` = 61440), zapis atomowy (`_kalkSpiffsWriteAtomic`, `/notes.tmp`). Źródło prawdy, gdy urządzenie jest połączone z kontem: **serwer** (`Note`: tytuł ≤ 60, treść ≤ 4000, ≤ 50 notatek, ≤ 50 KB łącznie — `api/user/notes`); `notesSync` nadpisuje plik treścią z serwera.
- **Rozszerzenie formatu (zgodne wstecz):** obiekty dostają opcjonalne pole `"i":"<id notatki z serwera>"` — `[{"t":"…","c":"…","i":"clx…"}]`. Czytniki (`_kalkEntriesScan`, `_kalkEntryGet`) szukają pól `t`/`c` po kluczu i ignorują inne — także firmware Arduino po ewentualnym powrocie. `_kalkWriteEntries` przy synchronizacji zapisuje `i` z pola `id` odpowiedzi `GET /api/device/notes` (już zwracane). FW MUSI dodać test: plik z `i` czytany przez dotychczasowy parser.
- `notes.put` / `notes.delete` w kalkulatorze:
  1. Jest transport (Wi-Fi albo tunel) → wywołanie nowego endpointu urządzenia (`POST`/`PUT`/`DELETE /api/device/notes`, rozdz. 17.3) → przy 200: `notesSync` → plik zaktualizowany → `mode:"server"`.
  2. Serwer odpowiada 409 (`E_NOT_CLAIMED` — urządzenie bez konta) → edycja lokalna pliku (te same limity co serwer, liczone w jednostkach UTF-16; plik ≤ 60 KB) → `mode:"local"`.
  3. Brak transportu → `E_NET` (nie edytujemy lokalnie, gdy nie wiadomo, czy konto istnieje — inaczej następna synchronizacja nadpisałaby zmianę).
- Zmiana zachowania `notesSync` (fw ≥ 3.0.0): przy odpowiedzi `"userClaimed":false` **nie** nadpisywać lokalnego pliku (dziś zapisuje pustą listę i kasuje notatki lokalne).
- Tytuły na OLED są transliterowane do ASCII przy wyświetlaniu — w pliku i w protokole zawsze oryginalny UTF-8.

### 12.3 Sprawdziany (`data/tests`)

`/tests.json` (≤ 160 KB, ten sam format `t`/`c`), tylko odczyt i `tests.sync` (`GET /api/device/tests` przez Wi-Fi/tunel). Treść przez blob (może być duża).


---

## 13. Koegzystencja radia, kamera, energia

### 13.1 BLE + Wi-Fi (ESP32-S3, jedno radio 2,4 GHz)

- Koegzystencja programowa (time-division) — `CONFIG_ESP_COEX_SW_COEXIST_ENABLE=y` (włączana automatycznie przy BT+Wi-Fi). Oba działają naraz, ale dzielą czas anteny: przepustowość Wi-Fi spada, BLE gubi część zdarzeń połączenia (LL powtarza pakiety, supervision 5–6 s wystarcza).
- Zasady:
  - Relay przez telefon (F1) i OTA przez BLE (F4): **Wi-Fi OFF** na czas transferu (`WiFi.mode(WIFI_OFF)`; jeśli `wifiKeep` kazał trzymać skojarzenie, po transferze kalkulator wraca do poprzedniego stanu).
  - Duże transfery po Wi-Fi (solve ze zdjęciem, OTA Wi-Fi, sync notatek/sprawdzianów) przy aktywnym łączu BLE: BLE w parametrach „spoczynek”, bez strumieni (komendy telefonu, które wymagają strumienia → `E_BUSY {state:"solve"|"ota"}`).
  - `wifi.scan` przy połączonym BLE jest dozwolony (krótki, ~2–4 s).
- Moc Wi-Fi bez zmian (`KALK_WIFI_TX_POWER`, 8,5 dBm), BLE +3 dBm.

### 13.2 Kamera (XCLK zakłóca 2,4 GHz)

- Dziś: kamera OFF przed Wi-Fi ON. Dla BLE: przed `camBegin()`/`camBeginPreview()` kalkulator wysyła `evt state {state:"camera"}`, zamyka strumienie (nie powinno ich być — komendy strumieniowe w stanie `camera` → `E_BUSY`) i przełącza łącze na „spoczynek”. **Nie rozłącza** — supervision 6 s zwykle przetrwa zakłócenia.
- Jeśli łącze zerwie się w trakcie pracy kamery — nic nie robimy do `camEnd()`; potem advertising RECONNECT 30 ms przez 15 s. Telefon łączy się ponownie sam (pending connect / autoConnect), więc relay zdjęcia zwykle zastaje telefon połączony; jeśli nie — ekran „Czekam na telefon…” (10.3).
- TODO(hw): zmierzyć na PCB v4 odsetek zerwań BLE przy podglądzie QQVGA i UXGA JPEG (XCLK 10 MHz) oraz wpływ nadawania BLE na obraz (szum na liniach D0–D7).

### 13.3 Energia

| Stan | BLE | Szac. dodatkowy prąd (do zmierzenia) |
|---|---|---|
| Tryb kalkulatora, tryb BLE „Tylko w trybie AI” | stos zatrzymany | 0 |
| Menu AI, bond, brak połączenia | RECONNECT 1 s (30 ms przez pierwsze 15 s) | ~0,1–0,3 mA średnio |
| Połączenie bezczynne (45–75 ms, latency 4) | modem sleep kontrolera BT | ~1–3 mA |
| Transfer (15–30 ms, latency 0) | aktywne | ~10–25 mA |
| PAIRING (30/100 ms, max 120 s) | | ~2–5 mA |
| Auto-uśpienie (`powerCheckSleep`, light sleep co 80 ms) | **rozłączenie + advertising OFF** (`evt bye {reason:"sleep"}`); po wybudzeniu klawiszem: RECONNECT | 0 |
| Deep sleep (niska bateria) | OFF | 0 |

- Wyjątek od uśpienia: trwający transfer (tunel, OTA, blob) → `powerSetInhibit(true)` do końca transferu, jak przy innych długich operacjach.
- Light sleep z utrzymanym połączeniem BLE nie jest w v1 wspierany (wymaga konfiguracji LPCLK kontrolera BT i testów) — TODO na v2.
- Konfiguracja: `CONFIG_BT_CTRL_MODEM_SLEEP=y` (tryb ORIG, zegar z głównego XTAL) — do weryfikacji pomiarem.

---

## 14. Zasoby ESP32-S3 i integracja w `firmware-idf`

### 14.1 Budżet pamięci (szacunki do potwierdzenia pomiarem)

| Pozycja | Wewn. RAM | PSRAM | Flash |
|---|---|---|---|
| Kontroler BT (BLE only) | ~25–35 KB | — | ~120 KB |
| Host NimBLE (peripheral, 1 połączenie, `MEM_ALLOC_MODE_EXTERNAL`) | ~10–20 KB (stos zadania hosta 5 KB + struktury) | ~15–30 KB (mbufy, GATT) | ~100–150 KB |
| Warstwa KalkMate (`ble_link`, RPC, cJSON) | ~8 KB (stos workera 6 KB + kolejki) | ~200 KB: 2× bufor CTRL 32 KB, 2× pierścień tunelu 32 KB, bufor bloku 4 KB, blob | ~40–60 KB |
| **Razem** | **~45–65 KB** | **~250 KB** z 8 MB | **~260–330 KB** |

- Heap wewn. z testu QEMU ~213 KB (bez Wi-Fi) → po BLE ~150–165 KB. Sytuacja krytyczna: BLE + TLS (mbedTLS ~35–45 KB wewn. na sesję) + Wi-Fi (~50–60 KB). W relay Wi-Fi jest **wyłączone**, więc szczyt to BLE + TLS. Przy `wifi.scan`/Wi-Fi solve z aktywnym BLE nie ma TLS przez tunel naraz (strumienie zablokowane `E_BUSY`).
- FW MUSI zmierzyć na sprzęcie: `heap_caps_get_free_size(MALLOC_CAP_INTERNAL)` i `…largest_free_block` przed `nimble_port_init`, po nim, w trakcie relay ze zdjęciem 400 KB i w trakcie Wi-Fi solve z połączonym BLE. Próg alarmowy: largest internal < 40 KB → wpis `event_log`. Patrz też `SPIRAM_MALLOC_RESERVE_INTERNAL=0` (COMPAT TODO).
- Obraz: dziś 1 407 984 B (21,5 % partycji 6,25 MB) → po BLE ~1,7–1,75 MB (~27 %). Mieści się w zaleceniu < 50 % z `COMPAT.md` (limit 10 min OTA Wi-Fi). Tablica partycji bez zmian.
- NVS (partycja 20 KB, nie da się jej powiększyć przez OTA): NimBLE trzyma bondy w namespace `nimble_bond` (~10 wpisów × 32 B na telefon + CCCD) → ~1 KB dla 3 telefonów; `kalkble` ~6 wpisów. FW MUSI sprawdzić `nvs_get_stats()` na egzemplarzu z pełną historią/kolejką/8 sieciami: wolnych wpisów ≥ 60 po sparowaniu 3 telefonów.

### 14.2 sdkconfig (dopisać na końcu `sdkconfig.defaults`, zweryfikować w `menuconfig`)

```
CONFIG_BT_ENABLED=y
CONFIG_BT_NIMBLE_ENABLED=y
CONFIG_BT_CONTROLLER_ENABLED=y
CONFIG_BT_NIMBLE_ROLE_PERIPHERAL=y
CONFIG_BT_NIMBLE_ROLE_CENTRAL=n
CONFIG_BT_NIMBLE_ROLE_OBSERVER=n
CONFIG_BT_NIMBLE_ROLE_BROADCASTER=y
CONFIG_BT_NIMBLE_MAX_CONNECTIONS=1
CONFIG_BT_NIMBLE_MAX_BONDS=3
CONFIG_BT_NIMBLE_MAX_CCCDS=8
CONFIG_BT_NIMBLE_ATT_PREFERRED_MTU=517
CONFIG_BT_NIMBLE_SM_SC=y
CONFIG_BT_NIMBLE_SM_LEGACY=n
CONFIG_BT_NIMBLE_NVS_PERSIST=y
CONFIG_BT_NIMBLE_MEM_ALLOC_MODE_EXTERNAL=y
CONFIG_BT_NIMBLE_PINNED_TO_CORE_0=y
CONFIG_BT_NIMBLE_HOST_TASK_STACK_SIZE=5120
CONFIG_BT_NIMBLE_LOG_LEVEL_ERROR=y
CONFIG_BT_NIMBLE_GAP_SERVICE=y
CONFIG_BT_NIMBLE_EXT_ADV=n
CONFIG_BT_NIMBLE_50_FEATURE_SUPPORT=y        # 2M PHY, DLE
CONFIG_BT_NIMBLE_HOST_BASED_PRIVACY=n        # prywatność w kontrolerze (resolving list) — TODO weryfikacja
CONFIG_BT_CTRL_MODEM_SLEEP=y
CONFIG_ESP_COEX_SW_COEXIST_ENABLE=y
```

Nazwy opcji różnią się między wydaniami IDF — FW potwierdza je w IDF 5.5 i dopisuje komentarz do każdej (konwencja `COMPAT.md` rozdz. 2). `MSYS_1_BLOCK_COUNT/SIZE` dobrać tak, by mieściło się okno notyfikacji 16 KB (np. 24 × 292 B — do pomiaru).

### 14.3 NVS — nowe klucze (namespace `kalkble`)

| Klucz | Typ | Znaczenie |
|---|---|---|
| `mode` | u8 | tryb BLE 0/1/2 (domyślnie 1) |
| `netPref` | u8 | 0 ask, 1 auto, 2 wifi, 3 phone (domyślnie 0) |
| `n_<id8>` | str ≤ 24 B | nazwa telefonu dla bondu `id8` |
| `t_<id8>` | u32 | ostatnie połączenie (Unix, jeśli znany czas) |

Reset fabryczny czyści `kalkble` i `ble_store_clear()`. Namespace `kalkmate`/`kalkid`/inne — bez zmian (zasada 7 z `ARCHITECTURE.md`).

### 14.4 Moduły i wątki

Nowa grupa `main/ble/` (zasady z `ARCHITECTURE.md`: nagłówek = kontrakt):

| Moduł | Zawartość |
|---|---|
| `ble/ble_core` | init/stop NimBLE, GAP, tryby advertisingu, SM/passkey, bondy, nazwy, parametry połączenia, `bleSetMode`, `blePanic()`, `bleOnSleep()/bleOnWake()` |
| `ble/ble_link` | ramki, CRC32, reasemblacja CTRL, strumienie (okno, ACK/NAK/RST, generacje), kolejki notyfikacji (`BLE_HS_ENOMEM` → ponów po `BLE_GAP_EVENT_NOTIFY_TX`) |
| `ble/ble_rpc` | dispatcher JSON (cJSON w PSRAM), tabela komend z kolumnami Unl./Stany, limity `auth.unlock`, zdarzenia |
| `ble/ble_tunnel` | `tun.open`, pierścienie, BIO `bleTunSend/bleTunRecv` z timeoutami, RST przy panic |
| `ble/ble_ota` | `ota.*`, kontrole obrazu, wspólne funkcje weryfikacji z `net/ota_update` |
| `ui/phone_screen` | *Ustawienia → Telefon*: Połącz z telefonem (PAIRING), Sparowane telefony, Bluetooth (tryb), Wysyłka zadań (`netPref`); dialogi modalne BLE |

Zmiany w istniejących modułach: `kalk_platform` (`WiFiClientSecure::setTransport()`), `solve/solve_screen` (`_solEnsureNet`, nagłówki `x-transport`/`x-relay-app`, ekrany 10.3, kolejka przez telefon), `net/ota_update` (wydzielenie weryfikacji), `net/device_account`, `data/notes`, `data/tests` (transport, `i`, `userClaimed`), `data/factory_reset`, `hw/power` (sleep hooki), `ui/panic` (`blePanic()`), `hw/camera` (`evt state`), `ui/settings_screen` (pozycja „Telefon”), `app/app` (start/stop stosu wg trybu i `state`), `app/i18n_extra` (nowe teksty w 12 językach).

Wątki:

- Host NimBLE — rdzeń 0 (jak `solPost`). Callbacki GAP/GATT tylko kopiują ramki do kolejek; zero rysowania, zero SPIFFS.
- `bleWorker` — rdzeń 0, prio 2, stos 6 KB: reasemblacja, RPC po kolei, odczyty SPIFFS/NVS.
- Wątek UI (rdzeń 1): `bleUiPump()` wołane z `inputScan()` (jak `remoteHeartbeatTick()`) — krótkie akcje UI (zastosowanie ustawień, kontrast, rotacja). Dialogi modalne (`sec.*`, `ota.prepare`, `queue.flush`, PAIRING) uruchamia tylko pętla menu głównego i `phone_screen` (`bleModalPending()` → `bleModalRun(d)`), stąd ograniczenie stanów `menu`/`phone`.
- Tunel: BIO wywoływane z zadania `solPost` (blokuje się na event group pierścienia z timeoutem).

---

## 15. Ograniczenia mobilne

### 15.1 iOS (CoreBluetooth, SwiftUI)

- **Info.plist:** `NSBluetoothAlwaysUsageDescription` (PL: „KalkMate łączy się z kalkulatorem, aby wysyłać zadania przez internet telefonu, zmieniać ustawienia i aktualizować oprogramowanie.”), `UIBackgroundModes`: `bluetooth-central`.
- **Odkrywanie:** `scanForPeripherals(withServices: [306e0100-…])` — działa także w tle (tylko z filtrem UUID). Kalkulator ogłasza UUID tylko w PAIRING; później łączymy się z zapamiętanym `CBPeripheral.identifier` przez `retrievePeripherals(withIdentifiers:)` + `connect()` (połączenie oczekujące bez limitu czasu; iOS rozwiązuje RPA dzięki IRK). iOS 17+: opcja `CBConnectPeripheralOptionEnableAutoReconnect`.
- **Parowanie:** iOS nie ma API do jawnego parowania — wywołuje je odczyt `INFO` (Insufficient Authentication). Dialog systemowy wpisania kodu. iOS nie udostępnia stanu bondu; „sukces `INFO` + `hello`” = sparowany. Błąd `CBError.peerRemovedPairingInformation` (kalkulator po resecie / usunięciu bondu) → ekran instrukcji „Zapomnij urządzenie” w Ustawieniach iOS (aplikacja nie może tego zrobić sama).
- **MTU/PHY/interwał:** nie do ustawienia; używaj `maximumWriteValueLength(for: .withoutResponse)` jako ATT_MTU − 3. Kontrola przepływu zapisów: `canSendWriteWithoutResponse` + `peripheralIsReady(toSendWriteWithoutResponse:)`.
- **Tło i relay:** aplikacja zawieszona jest wybudzana przy notyfikacji — dlatego kalkulator wysyła `evt keepalive` co 5 s przy otwartym tunelu. Każdy `tun.open` w tle: `beginBackgroundTask` na czas tunelu; gniazdo `NWConnection` (Network.framework, TCP bez TLS — ATS nie dotyczy surowego TCP). Przywracanie stanu: `CBCentralManagerOptionRestoreIdentifierKey` + `centralManager(_:willRestoreState:)` — iOS wznowi aplikację po zabiciu przez system (nie po wymuszonym zamknięciu przez użytkownika — wtedy relay nie działa do ponownego otwarcia aplikacji; kalkulator czeka 20 s i kolejkuje).
- **Pobieranie firmware:** `URLSessionConfiguration.background` (działa przy zawieszonej aplikacji).
- **Przechowywanie:** kod AI tylko w Keychain z biometrią (7.3); `Device ID`, nazwa, `bondId` — `UserDefaults` OK.
- **Podgląd na Windows:** nie ma wiernego emulatora CoreBluetooth; zespół iOS testuje na urządzeniu z symulatorem kalkulatora z rozdz. 19 (iOS Simulator nie ma Bluetooth).

### 15.2 Android (Kotlin)

- **Uprawnienia:** API ≥ 31: `BLUETOOTH_SCAN` (`android:usesPermissionFlags="neverForLocation"`), `BLUETOOTH_CONNECT`; API ≤ 30: `BLUETOOTH`, `BLUETOOTH_ADMIN`, `ACCESS_FINE_LOCATION` (+ włączona lokalizacja do skanowania). API ≥ 33: `POST_NOTIFICATIONS`. Usługa pierwszoplanowa: `FOREGROUND_SERVICE` + (API ≥ 34) `FOREGROUND_SERVICE_CONNECTED_DEVICE`, `foregroundServiceType="connectedDevice"`. `INTERNET`.
- **Zalecane: Companion Device Manager** (`CompanionDeviceManager.associate` z `BluetoothLeDeviceFilter` po UUID serwisu): systemowy wybór urządzenia bez uprawnień lokalizacji, `startObservingDevicePresence` (API ≥ 31) budzi aplikację, gdy kalkulator jest w zasięgu, `REQUEST_COMPANION_RUN_IN_BACKGROUND` / `…USE_DATA_IN_BACKGROUND`. Fallback: zwykły skan z filtrem UUID.
- **Kolejność:** `createBond()` (BroadcastReceiver `ACTION_BOND_STATE_CHANGED`, systemowy dialog/powiadomienie z polem kodu — niektórzy producenci pokazują tylko powiadomienie: aplikacja wyświetla podpowiedź) → `connectGatt(ctx, false, cb, TRANSPORT_LE)` → `requestMtu(517)` → `setPreferredPhy(2M)` → `discoverServices()` → odczyt `INFO` → CCCD `CTRL_TX`, `DATA_TX` → `hello`. Ponowne połączenia w tle: `connectGatt(autoConnect = true)` na adresie tożsamości z bondu.
- **GATT:** jedna operacja naraz (kolejka); dla Write Without Response czekać na `onCharacteristicWrite` przed kolejną (API 33: `writeCharacteristic(char, value, WRITE_TYPE_NO_RESPONSE)` zwraca kod — `ERROR_GATT_WRITE_REQUEST_BUSY` → ponów). `requestConnectionPriority(CONNECTION_PRIORITY_HIGH)` przy transferach, `BALANCED` po nich.
- **Błąd 133 / `GATT_ERROR`:** `gatt.close()`, odczekać 0,5–2 s (backoff), max 3 próby; nigdy nie wołać `connectGatt` na niezamkniętym obiekcie. Po zmianie tablicy GATT (nowa wersja firmware) i braku *Service Changed* — jednorazowe `refresh()` przez refleksję jest dopuszczalne tylko jako ostatnia deska ratunku (ukryte API).
- **Producenci:** Samsung/Xiaomi/Huawei/OnePlus agresywnie zabijają usługi w tle — ekran w aplikacji z prośbą o wyłączenie optymalizacji baterii (`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` — zgodnie z polityką Google Play dla aplikacji „companion device” jest to dozwolone) i linkiem do instrukcji.
- **Tunel:** `java.net.Socket`/`SocketChannel` na `Dispatchers.IO`, połączenie przez `ConnectivityManager.activeNetwork` (`network.socketFactory`), `setTcpNoDelay(true)`.
- **Firmware:** `WorkManager` (zadanie z ograniczeniem sieci) albo `DownloadManager`; Range przy wznawianiu.
- **Przechowywanie:** kod AI — Android Keystore + `EncryptedSharedPreferences` albo własne AES-GCM z kluczem wymagającym uwierzytelnienia użytkownika; `android:allowBackup="false"` dla tych danych.

---

## 16. Bezpieczeństwo — zagrożenia i środki

| # | Zagrożenie | Środki |
|---|---|---|
| Z1 | Obcy telefon w zasięgu łączy się z kalkulatorem | Parowanie tylko w trybie PAIRING włączanym z menu (za kodem AI), 120 s, kod 6 cyfr tylko na OLED; wszystkie charakterystyki ENC+AUTHEN; poza PAIRING Filter Accept List (tylko bondy) + rozłączenie po 5 s bez szyfrowania; max 1 połączenie; max 3 bondy; operacje wrażliwe dodatkowo za `auth.unlock`. |
| Z2 | MITM / podsłuch przy parowaniu | LE Secure Connections (ECDH P-256) — odporne na podsłuch pasywny; Passkey Entry z **losowym** kodem → szansa MITM 10⁻⁶ na próbę; legacy pairing wyłączony; klucz 128 bit wymagany. Ryzyko szczątkowe: *method confusion* (atak, w którym telefon prowadzi się do Numeric Comparison). Środek: kalkulator jest DisplayOnly (nigdy NC); aplikacja przed parowaniem pokazuje: „Telefon poprosi o **wpisanie** kodu z ekranu kalkulatora. Jeśli prosi tylko o potwierdzenie liczby — przerwij”. |
| Z3 | Podmiana firmware (złośliwa aplikacja, zmanipulowany plik, downgrade) | ECDSA P-256 tym samym kluczem i kodem co OTA Wi-Fi; SHA-256 całego obrazu; kontrola `esp_app_desc.version` i chipu; zapis do nieaktywnej partycji, przełączenie dopiero po weryfikacji; potwierdzenie na OLED zawsze, dodatkowe przy starszej wersji; bramka baterii; rollback NVS + bootloader bez zmian. Klucz prywatny wyłącznie na serwerze (`keys/firmware_signing.pem`). |
| Z4 | Wyciek tokenu urządzenia | Token nigdy nie opuszcza kalkulatora (TLS end-to-end w tunelu, weryfikacja `KALKMATE_CA_CERT` w kalkulatorze). BLE nie ma komendy odczytu tokenu, hasła Wi-Fi ani kodu AI. Aplikacja widzi tylko Device ID (MAC — nie jest sekretem). Bilet firmware: krótko żyjący, tylko do pobrania jednej wersji. |
| Z5 | Aplikacja/telefon przejęty | Brak sekretów w aplikacji (brak `x-api-key`); tunel tylko do 3 hostów; ataki ograniczone do uprawnień sparowanego właściciela (ustawienia, notatki) — i to po `auth.unlock`. |
| Z6 | Zgadywanie kodu AI przez BLE | Wymagany bond; limit 5 prób, potem blokada 60 s ×2 (max 1 h); log zdarzeń. |
| Z7 | DoS (zalewanie ramkami, wielkie wiadomości, blokowanie połączenia) | Limity: `maxMsg` 32 KB, 4 żądania w toku, 4 strumienie, 2 tunele; parser JSON z limitem głębokości; ramki z błędnym typem/rozmiarem odrzucane; obcy nie utrzyma połączenia (Z1); przy zakłóceniach radia — fallback do Wi-Fi/kolejki offline (żadna funkcja kalkulatora nie zależy od BLE). Fuzzing `ble_link` i `ble_rpc` na hoście (rozdz. 20). |
| Z8 | Śledzenie / ujawnienie kalkulatora AI (np. na sprawdzianie) | Nazwa i UUID tylko w PAIRING; RPA rotowane co 15 min; domyślnie BLE tylko w trybie AI; panic natychmiast wyłącza BLE; moc +3 dBm. Device Name czytelny tylko po połączeniu (którego obcy nie utrzyma). |
| Z9 | Replay / wstrzykiwanie na łączu | Szyfrowanie LL AES-CCM z licznikami pakietów; CRC32 dodatkowo wykrywa błędy warstwy aplikacji (nie jest zabezpieczeniem kryptograficznym). |
| Z10 | Stare bondy po resecie / sprzedaży urządzenia | Reset fabryczny kasuje bondy i `kalkble`; telefon dostaje błąd parowania → instrukcja „Zapomnij urządzenie”. |
| Z11 | Telefon jako proxy do dowolnych hostów (przejęty kalkulator) | Lista dozwolonych hostów/portów w aplikacji (`E_FORBIDDEN`). |
| Z12 | Wycieki w logach | Firmware: logi bez kodu AI, hasła, tokenu, treści zadań. Aplikacje: bez treści tunelu, bez kodu AI; logi diagnostyczne tylko metadane. |

Ocena cyberbezpieczeństwa (EN 18031) — patrz rozdz. 18.

---

## 17. Zmiany po stronie serwera

### 17.1 S1 — nagłówek transportu i statystyki

- Wszystkie endpointy `api/device/**` MUSZĄ akceptować (ignorować w auth) nagłówki `x-transport: wifi|ble` i `x-relay-app: <platforma>/<wersja>` (≤ 32 znaki, `[A-Za-z0-9./_-]`).
- `solve`: zapis transportu w `DeviceSolve` — nowa kolumna `transport TEXT NULL` (`'wifi'` / `'ble'`; brak nagłówka = `NULL` = Wi-Fi) oraz `relayApp TEXT NULL`. Zgodnie z praktyką repo można dodać ją leniwie (`ALTER TABLE … ADD COLUMN`, jak `deviceTokenHash`) albo migracją Prisma.
- `Device`: `lastTransport TEXT NULL`, `lastBleRelayAt TIMESTAMP NULL` (aktualizacja przy `register`/`solve` z `x-transport: ble`).
- Panel admina: udział `ble` w rozwiązaniach (dzień/tydzień), lista urządzeń z ostatnim relay. Panel użytkownika: opcjonalnie „Ostatnio przez telefon”.
- **Limity per IP:** ruch relay przychodzi z sieci komórkowych z CGNAT (wielu użytkowników z jednego IP). `register` ma `devreg:ip` 60/10 min — przy `x-transport: ble` i poprawnym tokenie urządzenia klucz limitu MUSI być per `deviceId` (limit per IP tylko dla żądań bez tokenu). To samo dla nowych endpointów.

### 17.2 S2 — bilet pobrania firmware dla aplikacji

**`POST /api/device/firmware/ticket`** (wywołuje kalkulator, Wi-Fi albo tunel)

- Auth: `verifyDeviceAuth` (x-api-key + x-device-id + **x-device-token wymagany** niezależnie od `DEVICE_AUTH_STRICT`); nagłówki `x-fw-version`, `x-fw-channel` (`stable|beta`), body puste.
- Logika wydania: identyczna jak `firmware/check` (`resolveRelease(channel)`, `downgrade` przy powrocie z bety, zapis `otaChannel` i `firmwareVersion`).
- Odpowiedź 200:
```json
{"ok":true,"version":"3.0.1","channel":"stable","downgrade":false,
 "notes":"…","size":1712345,"sha256":"<64 hex>","sig":"<base64 DER>",
 "url":"https://api.kalkmate.pl/api/app/firmware/v3.0.1.bin?t=<bilet>",
 "expiresAt":1766390400}
```
- `size`/`sha256` liczone z pliku `v<X.Y.Z>.bin` w `firmwareDir()` (cache w pamięci per wersja). Brak `.sig` → 409 `{ok:false,error:"Brak podpisu"}` (kalkulator i tak odrzuci obraz bez podpisu).
- Bilet: `base64url(JSON {d: deviceId, v: version, e: exp})` + `.` + `base64url(HMAC-SHA256(FW_TICKET_SECRET, część1))`; ważność 24 h; nowy sekret env `FW_TICKET_SECRET` (≥ 32 B losowe).
- Błędy: 401 (auth), 429 (limit 30/h per deviceId), 404 (brak pliku).

**`GET /api/app/firmware/v<X.Y.Z>.bin?t=<bilet>`** (wywołuje aplikacja)

- Bez `x-api-key`. Weryfikacja HMAC (stały czas), `e` > teraz, `v` == wersja z URL (`^\d+\.\d+\.\d+$`, anty path-traversal jak w `download/[version]`).
- Odpowiedź: `application/octet-stream`, `Content-Length`, `ETag: "<sha256>"`, `Accept-Ranges: bytes`, obsługa `Range` (206), `Cache-Control: no-store`.
- Zalecane podanie pliku przez edge-nginx (jak dla urządzeń, `auth_request` → nowa trasa `GET /api/app/firmware/auth?t=…&v=…` zwracająca 200/403), bo Next.js wycina `Content-Length` z odpowiedzi route handlerów (komentarz w `download/[version]/route.ts`). Telefon poradzi sobie z `chunked`, ale `Range` i `Content-Length` są potrzebne do wznawiania.
- Limit: 10 pobrań / bilet / doba, 120/h per IP (po weryfikacji biletu — limit per `d`).

### 17.3 S3 — zapis notatek przez urządzenie

`/api/device/notes` dostaje metody zapisu (auth jak `GET`: `verifyDeviceAuth`, **token wymagany**, bez fallbacku `x-license-key`):

| Metoda | Body | Odpowiedź 200 | Błędy |
|---|---|---|---|
| `POST` | `{title, content}` | `{ok, note:{id,title,content,position,updatedAt}}` | 400 limit (50 notatek / 50 KB), 409 `{error:"Urzadzenie niepolaczone z kontem"}` gdy `Device.userId` = null |
| `PUT` | `{id, title?, content?}` | `{ok, note}` | 404 (cudza/nieistniejąca), 400, 409 |
| `DELETE` | `?id=` | `{ok}` | 404, 409 |

Limity identyczne jak `api/user/notes` (tytuł 60, treść 4000, 50 notatek, 50 KB) — wydzielić wspólną logikę do `lib/notes.ts`, żeby oba API nie rozjechały się. Komunikaty `error` ASCII < 64 znaki (trafiają na OLED/telefon). `GET` bez zmian (już zwraca `id` i `userClaimed`).

### 17.4 S4 — bez zmian, ale do sprawdzenia

- `solve`: nic nie zmienia się w auth, idempotencji (`x-request-id`), strumieniowaniu (`x-resp-stream: 2`), limitach (`MAX_BODY_BYTES`). Tunel jest przezroczysty.
- nginx: brak buforowania strumienia (`X-Accel-Buffering: no` już jest); keepalive TCP przy długich odpowiedziach (2–4 min) — bez zmian.
- `account-status`, `register`, `tests` — tylko S1.

### 17.5 S5 — testy serwera

Testy jednostkowe biletu (podpis, wygaśnięcie, zła wersja, path traversal), Range/ETag, notatek przez urządzenie (limity, 409, cudze id), zapis `transport`. Endpoint staging z testowym urządzeniem (Device ID + token) dla symulatora (rozdz. 19).

---

## 18. CE/RED — wpływ na dokumentację radiową

Dziś deklaracja zgodności (`certyfikacja/EU_Declaration_of_Conformity_KalkMate.html`,
`certyfikacja/docs/ce-declaration.pdf`), ocena cyberbezpieczeństwa
(`certyfikacja/docs/cybersecurity_assessment.md`, wiersz „Bluetooth LE — stos BT
nie jest uruchamiany”) i opis oprogramowania (`certyfikacja/docs/opis_oprogramowania.md`
— „Bluetooth LE nieużywany”) stwierdzają, że BLE jest **wyłączone**. Firmware
z BLE uruchamia drugi tryb pracy radia, więc przed wydaniem 3.0.0 klientom
producent musi zaktualizować dokumentację techniczną (pliki certyfikacji nie są
zmieniane w ramach tej specyfikacji): (1) **nowa rewizja DoC** z opisem
„Bluetooth LE 2402–2480 MHz, GFSK, maks. moc EIRP … dBm (firmware: +3 dBm
przewodzone, nie więcej niż +9 dBm)” obok Wi-Fi; certyfikat CE modułu
ESP32-S3-WROOM-1 (`certyfikacja/certyfikaty-esp/`) obejmuje już BLE
(2402–2480 MHz, 10 dBm EIRP, EN 300 328 v2.2.2, EN 301 489-1/-17, EN IEC 62311),
a moduł pracuje bez zmian anteny i w granicach certyfikowanej mocy, więc
pozostajemy na tych samych normach zharmonizowanych — należy jednak dołączyć
ocenę (lub test) EN 300 328 dla BLE na poziomie produktu i ocenę ekspozycji
EN 62311/EN 50665 dla **jednoczesnej** emisji Wi-Fi + BLE; (2) **instrukcja
obsługi** (wszystkie wersje językowe, art. 10 ust. 8 RED): pasma i maks. moc
dla BLE oraz informacja o parowaniu z telefonem; (3) **EN 18031-1/-2**
(rozporządzenie delegowane 2022/30): nowy interfejs sieciowy — dopisać do oceny
mechanizmy uwierzytelniania (LESC passkey, bond, `auth.unlock`), kontrolę
dostępu, ochronę komunikacji (szyfrowanie LL + TLS end-to-end w tunelu),
aktualizacje (podpis ECDSA także przez BLE), logowanie i odporność (rozdz. 16);
(4) **opis oprogramowania** (wersja firmware objęta deklaracją) — zaktualizować
sekcję radia. Do czasu aktualizacji dokumentacji firmware z BLE może trafić
tylko do kanału beta/egzemplarzy testowych.

---

## 19. Symulator kalkulatora i narzędzia testowe

Cel: zespoły iOS i Android pracują **bez kalkulatora** i bez firmware z BLE;
zespół FW testuje firmware **bez aplikacji**. Wszystko w Pythonie ≥ 3.11,
katalog `tools/ble-sim/` (propozycja), licencja wewnętrzna.

### 19.1 Składniki

| Pakiet | Rola | Biblioteki |
|---|---|---|
| `kmproto` | Implementacja referencyjna protokołu: ramki, CRC32, reasemblacja CTRL, strumienie (okno, ACK/NAK/RST, generacje), modele JSON komend (dataclasses + walidacja z tabel rozdz. 9), wektory z Załącznika A | stdlib |
| `kmsim` | **Emulator kalkulatora (peryferium GATT)** — ten sam serwis/UUID/charakterystyki, pełny katalog komend | `bless` (BlueZ/D-Bus na Linuksie; macOS/Windows w trybie ograniczonym), `cryptography` |
| `kmctl` | **Klient (central)** do testowania prawdziwego kalkulatora i samego `kmsim`; zestaw testów zgodności | `bleak` |
| `kmmock` | Lokalny serwer HTTPS imitujący `api/device/*` (solve z `x-resp-stream: 2`, 402/429/5xx, idempotencja `x-request-id`, ticket, notatki) z własnym CA testowym | `aiohttp` |

### 19.2 `kmsim` — wymagania

- Platforma referencyjna: **Linux + BlueZ ≥ 5.66 + adapter BT 5.x** (np. Intel AX200/AX210, USB RTL8761B). Na macOS CoreBluetooth nie pozwala peryferium sterować parowaniem passkey — tam tylko tryb `--insecure`.
- Bezpieczeństwo jak w kalkulatorze: charakterystyki z `encrypt-authenticated-*` (BlueZ flags), agent D-Bus `org.bluez.Agent1` z capability `DisplayOnly`, metoda `DisplayPasskey` → kod 6 cyfr w terminalu (duży „OLED” w TUI). Tryby advertisingu: `pairing` (nazwa `KalkMate-<4 hex>` + UUID), `reconnect` (BlueZ: RPA/privacy `Privacy = device` w `main.conf`; bez nazwy — w miarę możliwości BlueZ), `off`.
- `--insecure`: bez szyfrowania — wyłącznie dla buildów debug aplikacji z flagą `KM_ALLOW_INSECURE_SIM` (wycinaną z release; test CI sprawdza brak flagi w buildzie release).
- Stan z pliku `sim.yaml`: `deviceId`, `fw`, `aiCode`, `panicKey`, `settings` (wszystkie pola 9.3), `wifi.saved`, `wifi.scan` (lista AP), `battery` (mV, ładowanie — do testów bramki), `state` (zmienialny z TUI: `menu`, `solve`, `camera`, `calc`…), `account`. Fixtures: `history/*.json`, `notes.json`, `tests.json` w **tych samych formatach** co SPIFFS (12.1–12.3).
- Dialogi „na OLED” (`sec.setAiCode`, `sec.setPanicKey`, `ota.prepare`, `queue.flush`, prompt relay) — pytania w TUI (klawisze emulujące OK / C/CE / wpisanie kodu) albo automatyczne odpowiedzi z `--auto-confirm`.
- **Tunel:** `kmsim solve --text "…"` / `--photo plik.jpg` / klawisz w TUI odtwarza ścieżkę kalkulatora: `evt solve`, `tun.open`, TLS po stronie symulatora (`ssl.MemoryBIO` + `SSLObject`) do `--server` (staging z testowym tokenem urządzenia albo `kmmock`), dokładnie te nagłówki co firmware (3.1 + `x-transport: ble`), odbiór `x-resp-stream: 2`, klasyfikacja RETRY/FATAL i kolejka offline (3 pozycje, ten sam `x-request-id`).
- **OTA:** przyjmuje strumień, sprawdza nagłówek obrazu i `esp_app_desc`, liczy SHA-256, weryfikuje ECDSA kluczem z `--pubkey` (do testów **testowa para kluczy** `tools/ble-sim/keys/` — nigdy klucz produkcyjny), symuluje bramkę baterii, wznawianie (stan `waiting` 5 min), restart (rozłączenie + nowa wersja w `hello` po 5 s). Generator testowych obrazów: `kmsim mkimage --version 3.0.1` (poprawny nagłówek 0xE9, chip 0x0009, `esp_app_desc`, losowa treść, podpis testowym kluczem).
- **Wstrzykiwanie błędów:** `--mtu-cap N`, `--drop-link-at {ota:50%|tun:10KB}`, `--crc-error-rate p`, `--ack-delay ms`, `--nak-rate p`, `--window N`, `--slow-flash ms/blok`, `--busy-state solve`, `--unlock-lockout`, `--server-error 429|502`, `--bond-lost` (symuluje reset fabryczny).
- Log: każda ramka (kierunek, typ, flagi, `chan`, `seq`, `off`, `len`, poprawność CRC) + JSON — do porównywania z logami aplikacji.

### 19.3 `kmctl` — zestaw zgodności

`kmctl conformance --target <adres|"sim">` uruchamia scenariusze z rozdz. 20 (T1–T6) przeciw kalkulatorowi albo `kmsim`: wektory ramek, `hello`/wersje, unlock + lockout, wszystkie komendy z poprawnymi i błędnymi argumentami, strumienie z błędami CRC/NAK/timeout, OTA z wznowieniem, tunel do `kmmock`, fuzzing ramek (losowe nagłówki, długości, typy). Parowanie z `kmctl` przez agenta BlueZ `KeyboardOnly` (wpisanie kodu z OLED w terminalu).

---

## 20. Podział pracy i kolejność testów integracyjnych

### 20.1 Zespół FW (firmware IDF)

| # | Zadanie |
|---|---|
| F0 | `tools/ble-sim`: `kmproto` + `kmsim` + `kmmock` (pierwsze 2 tygodnie — blokuje zespoły mobilne) + `kmctl` |
| F1 | sdkconfig NimBLE (14.2), pomiary RAM/flash/NVS (14.1) — raport przed dalszą pracą |
| F2 | `ble_core`: GAP, tryby advertisingu, RPA, Filter Accept List, SM LESC passkey, bondy (max 3, nazwy, usuwanie), parametry połączenia, panic/sleep hooki, moc TX |
| F3 | `ble_link`: ramki, CRC32 (test wektora), reasemblacja, strumienie, okno, timeouty; testy hosta (build linuksowy z mockiem NimBLE) + fuzzing (libFuzzer/AFL) |
| F4 | `ble_rpc` + handlery: sesja, unlock/lockout, status, ustawienia, `ble.*`, `sec.*` (dialogi), Wi-Fi, bondy, historia, notatki, sprawdziany, kolejka, diag |
| F5 | `kalk_platform`: transport `WiFiClientSecure` nad tunelem; `ble_tunnel` |
| F6 | `solve_screen`: `_solEnsureNet`, ekrany 10.3, nagłówki, kolejka przez telefon; `device_account`, `notes`, `tests` przez transport |
| F7 | `ble_ota` + wydzielenie wspólnej weryfikacji z `ota_update`; wznawianie |
| F8 | `ui/phone_screen`, pozycja w Ustawieniach, PAIRING UI, teksty i18n (12 języków) |
| F9 | Reset fabryczny (bondy, `kalkble`), `notes` (`i`, `userClaimed`), `CLAUDE.md`/`COMPAT.md` (nowe NVS, zakres resetu) |
| F10 | Testy sprzętowe T5 (koegzystencja, kamera, energia) |

### 20.2 Zespół iOS

| # | Zadanie |
|---|---|
| I1 | Warstwa protokołu w Swift (`KMProto`): ramki, CRC32, reasemblacja, strumienie, okno; testy jednostkowe z Załącznikiem A |
| I2 | `KMLink` na CoreBluetooth: skan w PAIRING, połączenie, odczyt `INFO`/parowanie, CCCD, `hello`, kontrola zapisu WWR, ponowne łączenie, state restoration, background |
| I3 | Ekrany: parowanie (instrukcje, method confusion), status, ustawienia, Wi-Fi, kod AI/panic, telefony, historia (z renderowaniem LaTeX), notatki (edycja), sprawdziany |
| I4 | Tunel (`NWConnection`, lista hostów, `beginBackgroundTask`, powiadomienia z `evt solve`) |
| I5 | Aktualizacja: `fw.ticket`, background download z Range, `ota.*`, wznawianie, `account.refresh` po restarcie |
| I6 | Keychain z biometrią dla kodu AI; obsługa `peerRemovedPairingInformation` |

### 20.3 Zespół Android

| # | Zadanie |
|---|---|
| A1 | `kmproto` w Kotlinie: ramki, CRC32 (`java.util.zip.CRC32`), strumienie; testy z Załącznikiem A |
| A2 | `KmLink`: CDM/skan, `createBond`, kolejka GATT, MTU/PHY/priorytet, 133-retry, autoConnect |
| A3 | Usługa pierwszoplanowa `connectedDevice` (relay w tle), `startObservingDevicePresence` |
| A4 | Ekrany jak I3 |
| A5 | Tunel (`Socket` na `Dispatchers.IO`, lista hostów) |
| A6 | Aktualizacja (WorkManager + Range, `ota.*`, wznawianie) |
| A7 | Keystore dla kodu AI, `allowBackup`, optymalizacja baterii (instrukcje per producent) |

### 20.4 Zespół SRV

| # | Zadanie |
|---|---|
| S1 | `x-transport`/`x-relay-app`, kolumny, statystyki, limity per `deviceId` (17.1) |
| S2 | Bilet + pobieranie aplikacji (17.2), konfiguracja edge-nginx, `FW_TICKET_SECRET` |
| S3 | Zapis notatek przez urządzenie, wspólne `lib/notes.ts` (17.3) |
| S4 | Staging: testowe urządzenie i token dla `kmsim`, testowe wydanie firmware podpisane **testowym** kluczem w osobnym katalogu stagingu |
| S5 | Testy (17.5) |

### 20.5 Kolejność testów integracyjnych

| Etap | Uczestnicy | Zakres | Kryterium wyjścia |
|---|---|---|---|
| T0 | każdy zespół osobno | Wektory Załącznika A, testy jednostkowe ramek/strumieni (CRC, fragmentacja, NAK, okno 0, generacje) | 100 % wektorów, pokrycie ścieżek błędów |
| T1 | FW (F0) | `kmctl conformance --target sim` (dwa adaptery na jednym PC) | symulator zgodny ze specyfikacją |
| T2 | iOS, AND + `kmsim` + `kmmock` | Parowanie, `hello`/wersje, unlock + lockout, wszystkie komendy, strumienie z wstrzykiwaniem błędów, OTA testowym obrazem (zerwanie 50 % → wznowienie), tunel: tekst, zdjęcie 400 KB, `x-resp-stream: 2`, 429/502 → kolejka, panic (RST) | scenariusze zielone na: iPhone (iOS 16, 17, 18), Android 9, 12, 14 (Samsung, Pixel, Xiaomi) |
| T3 | S1–S3 + `kmsim --server staging` | Tunel do stagingu, `x-transport`, bilet + Range, notatki 200/409 | dane w bazie stagingu poprawne |
| T4 | FW + `kmctl` | Ten sam zestaw zgodności na prawdziwym kalkulatorze (PCB v4) | jak T1 |
| T5 | FW (sprzęt) | Koegzystencja (Wi-Fi solve przy połączonym BLE), kamera (podgląd/UXGA), pomiary prądu, auto-sleep, deep sleep, heap w szczycie, NVS | limity z rozdz. 13–14, brak resetów WDT |
| T6 | wszyscy | Kalkulator + aplikacje + staging: pełne scenariusze F1–F4; testy bezpieczeństwa (parowanie poza oknem, zły kod, obcy telefon, zgadywanie kodu, fuzzing przez `kmctl`, obraz ze złym podpisem/wersją/chipem, downgrade bez zgody) | zero ścieżek obejścia; raport do oceny EN 18031 |
| T7 | właściciel + beta | Kanał beta OTA (Wi-Fi) z fw 3.0.x na egzemplarzach DEV → PROD_REL właściciela → mała grupa klientów (procedura `COMPAT.md` rozdz. 7) + aplikacje w TestFlight / Play internal testing | brak regresji Wi-Fi/OTA; dokumentacja CE (rozdz. 18) zaktualizowana przed kanałem stable |

---

## 21. Otwarte kwestie / TODO(hw)

1. Przepustowość BLE na PCB v4 z iPhone/Androidem (MTU, PHY, interwał) — potwierdzić szacunki 4.4.
2. Heap wewnętrzny w szczycie (BLE + TLS przez tunel + zdjęcie 400 KB; BLE + Wi-Fi solve) — 14.1.
3. Działanie Filter Accept List + resolving list w kontrolerze ESP32-S3 z RPA iPhone/Android; inaczej fallback „rozłącz po 5 s”.
4. Odporność łącza BLE na XCLK kamery (13.2) i wpływ BLE na obraz.
5. Prąd w stanach z 13.3; decyzja o light sleep z BLE w v2.
6. Wolne wpisy NVS po 3 bondach na egzemplarzu z pełnymi danymi.
7. Weryfikacja nazw opcji sdkconfig w IDF 5.5 (14.2) i dostępności komponentu `json` (cJSON) w IDF 5.5 albo `espressif/cjson`.
8. Moc BLE a deklarowana EIRP w DoC (pomiar albo ocena producenta, 18).
9. Ewentualna przyszła wersja: podpisany przez serwer manifest wersji (anti-downgrade bez dialogu), light sleep z utrzymanym BLE, relay zdalnej pomocy.

---

## Załącznik A. Wektory testowe ramek

Wszystkie bajty szesnastkowo, little-endian. Do testów jednostkowych każdego zespołu.

**A.0** `CRC32("123456789") = 0xCBF43926`.

**A.1 `ping` (REQ, telefon → kalkulator, 1 ramka, `seq` = 1)** — payload `{"cmd":"ping"}` (14 B), CRC `0xDB010DF0`:

```
01 07 00 00 01 00 00 00 00 00 0e 00 7b 22 63 6d 64 22 3a 22 70 69 6e 67 22 7d f0 0d 01 db
```

**A.2 Odpowiedź (RESP, `seq` = 1)** — payload `{"ok":true}` (11 B):

```
02 07 00 00 01 00 00 00 00 00 0b 00 7b 22 6f 6b 22 3a 74 72 75 65 7d 90 5f d4 a7
```

**A.3 Wiadomość we fragmentach (REQ, `seq` = 2)** — `{"cmd":"wifi.scan","max":20}` (28 B, CRC `0x03C827D2`) podzielona 20 + 8 B:

```
01 01 00 00 02 00 00 00 00 00 14 00 7b 22 63 6d 64 22 3a 22 77 69 66 69 2e 73 63 61 6e 22 2c 22
01 06 00 00 02 00 14 00 00 00 08 00 6d 61 78 22 3a 32 30 7d d2 27 c8 03
```

**A.4 Strumień 8 B w jednej ramce (DATA, `chan` = 3, `gen` = 1, koniec strumienia)** — bajty `00…07`, CRC bloku `0x88AA689F`:

```
10 0e 03 00 01 00 00 00 00 00 08 00 00 01 02 03 04 05 06 07 9f 68 aa 88
```

**A.5 Potwierdzenie (ACK, `chan` = 3, `gen` = 1, `off` = 8, okno 16384)**:

```
11 00 03 00 01 00 08 00 00 00 04 00 00 40 00 00
```

**A.6 Przykład `hello` (treść JSON, bez ramki):**

```json
{"cmd":"hello","p":1,"pm":1,"app":"ios/1.0.0","phone":"iPhone Kasi","os":"iOS 18.2",
 "mtu":185,"time":1766300000,"net":{"online":true,"kind":"cell"},"caps":["tun","ota"]}
```

```json
{"ok":true,"p":1,"pm":1,"fw":"3.0.0","dev":"68FE71E43B94","name":"KalkMate-3B94","hw":"s3",
 "caps":["tun","ota","notes.w","hist","tests","wifi","queue","diag"],"maxMsg":32768,
 "block":4096,"rxWindow":16384,"locked":true,"state":"menu","bondId":"a1b2c3d4"}
```


## Errata (2026-12-21, po implementacji referencyjnej w `tools/ble-sim`)

Wiążące dla wszystkich zespołów (FW, IOS, AND, SIM); w razie sprzeczności z treścią wyżej obowiązuje errata.

1. **Załącznik A.3** — ostatnie 4 B drugiego fragmentu to CRC32 CAŁEJ wiadomości (`0x03C827D2` → `d2 27 c8 03`), nie samego fragmentu. Wektor poprawiony powyżej.
2. **Okno a granice bloków (6.5)** — nadawca kończy blok (`BLOCK_END|CRC`) także wtedy, gdy ramka wyczerpuje bieżące okno kredytowe (oraz przy „flush” w tunelu). Bez tego okno niebędące wielokrotnością bloku blokuje transfer do timeoutu.
3. **Początek bloku** = koniec poprzedniego bloku (nie „potwierdzony offset”) — w jednym oknie może być kilka bloków.
4. **Kody błędów**: komenda przed `hello` → `E_PROTO {detail:"hello"}`; 5. równoczesne żądanie → `E_BUSY {state:"inflight"}`; 5. otwarty strumień → `E_LIMIT {max:4}`.
5. **`notes.put` dla notatek lokalnych** (bez `i`) — dodatkowe pole `idx` (indeks na liście z `notes.list`) wskazuje edytowaną notatkę.
6. **Stan `camera`** — komendy strumieniowe/blob zwracają `E_BUSY` (rozdz. 13.2 ma pierwszeństwo przed tabelą 9.7).
7. **Klucze testowe symulatora**: `tools/ble-sim/testkeys/` (nie `keys/`).
8. **Serwer (SRV)**: przy pobieraniu przez nginx `ETag` jest nieprzezroczysty (natywny nginx), SHA-256 obrazu w nagłówku `X-Fw-Sha256`; `newer` w odpowiedzi biletu liczy serwer; bilet zawiera jednorazowe `n` (nonce); limit „10 pobrań/bilet/dobę” liczy tylko pobrania od bajtu 0.
9. **Debug (IOS/AND)**: tylko w buildach debug dopuszczalne mapowanie `api.kalkmate.pl` → IP PC z symulatorem (`kmmock`) do testów tunelu; w release biała lista hostów bez zmian.
10. **NAK i wznawianie strumienia (6.5) — jedna reguła dla FW/IOS/AND/SIM.** Wcześniejsze implementacje różniły się (NAK ze środka bloku, nadawca przyjmujący tylko NAK = potwierdzony offset, brak limitu NAK, ponowny ACK po zakończeniu na dowolną ramkę) i potrafiły zakleszczyć transfer. Obowiązuje:
    - **Pojęcia.** Odbiorca: `committed` = bajty trwale przyjęte i potwierdzone = koniec ostatniego zatwierdzonego bloku = **początek bieżącego bloku**; `expected` = `committed` + bajty zbuforowane w bieżącym (niepełnym) bloku. Nadawca: `acked`, `sent` (następny offset do nadania) i `hi` = najwyższy offset końca kiedykolwiek nadanej ramki w tej generacji (`sent` maleje po cofnięciu, `hi` nie).
    - **Odbiorca — ramka DATA bieżącej generacji, w tej kolejności:**
      1. sonda (`len = 0`, `flags = 0`) → `ACK(committed, window)` (także po zakończeniu strumienia);
      2. strumień już zakończony (przyjęty LAST): ramka z `BLOCK_END` (w tym zduplikowana LAST — zgubiony końcowy ACK) → ponów `ACK(committed)`; każda inna ramka → zignoruj;
      3. `off < expected` → duplikat (np. ponowienie po cofnięciu nadawcy): zignoruj **bez NAK**; wyjątek: ramka z `BLOCK_END` i `off + len ≤ committed` (koniec już zatwierdzonego bloku — zgubiony ACK) → ponów `ACK(committed)`;
      4. `off > expected` (luka) → **porzuć bieżący niepełny blok** (`expected = committed`) i wyślij `NAK(committed)`;
      5. `off == expected` → przyjmij (to kasuje stan „NAK w toku”); `LAST` bez `BLOCK_END`, przepełnienie bufora bloku albo na `BLOCK_END` brak/zły CRC bloku → jak w p. 4 (porzuć blok, `NAK(committed)`); CRC OK → zatwierdź blok (zapis), `committed = expected`, `ACK(committed, window)`.
    - **Tłumienie NAK.** Po wysłaniu NAK odbiorca jest w stanie „NAK w toku” do chwili przyjęcia ramki z `off == expected` (nadawca się cofnął). W tym stanie kolejne luki (ramki nadane przed cofnięciem, jeszcze „w powietrzu”) nie powodują nowego NAK, chyba że od poprzedniego minęło ≥ 500 ms (ponowienie zgubionego NAK). Poza tym stanem NAK wysyłany jest od razu. Zastępuje to „najwyżej raz na 500 ms” z 6.5. Odbiorca **nigdy** nie wysyła NAK z offsetem innym niż `committed`.
    - **Nadawca — `NAK(x)`:** `x < acked` → spóźniony, zignoruj (nie liczy się do limitu); `x > hi` → błąd protokołu: `RST {"err":"E_PROTO","detail":"nak"}`; w pozostałych przypadkach `x` oznacza „mam trwale wszystko do `x`”: jeśli `x > acked`, potraktuj jak `ACK(x)` z **niezmienionym oknem** (zwolnij bufor), po czym **cofnij do `x`** (`sent = początek bloku = x`; niepotwierdzona ramka LAST zostanie nadana ponownie).
    - **Limit.** Licznik kolejnych NAK bez postępu: +1 za każdy przyjęty NAK, zerowany, gdy rośnie `acked` (ACK albo niejawny ACK z NAK — wtedy ten NAK liczy się jako pierwszy). Przy **16** → `RST {"err":"E_TIMEOUT","detail":"nak_limit"}` (osobny kod `E_STREAM` nie jest potrzebny — w 8.3 „E_TIMEOUT: upłynął czas (dialog, strumień)” oznacza już wyczerpanie ponowień strumienia, obsługa po stronie aplikacji jest ta sama). Licznik timeoutów ACK (5 × 2 s → `RST E_TIMEOUT`) działa niezależnie i też zeruje się przy postępie. Pole `detail` jest informacyjne — odbiorca RST rozpoznaje błąd po `err`.
    - **`ACK(x)`:** `x < acked` albo `x > hi` → zignoruj; inaczej `acked = x`, nowe okno. Dotyczy to też ACK dla danych nadanych **przed** cofnięciem po timeoucie (`x > sent`) — jest ważny. Jeśli `x` wypada za początkiem bieżącego (otwartego) bloku nadawcy, nadawca zaczyna blok od nowa od `x` (`sent = początek bloku = x`).
    - **Spójność z resztą 6.5.** Okno: cofnięcie nie zmienia okna; po cofnięciu `sent = acked`, więc w locie jest 0 B i cały kredyt jest dostępny; okno 0 — sonda nie wywołuje NAK (p. 1). Wiele bloków w oknie (errata p.3): `committed` jest zawsze granicą bloku, więc NAK cofa najwyżej do początku pierwszego niepotwierdzonego bloku; bloki zatwierdzone przed luką nie są nadawane ponownie (ich ACK dotarł przed NAK — ATT zachowuje kolejność; jeśli zginął, NAK działa jak niejawny ACK). Generacje: NAK/ACK/DATA innej generacji — bez odpowiedzi i bez wpływu na liczniki; wznowienie (`ota.prepare`, gen+1, start od potwierdzonego offsetu) zaczyna z wyzerowanymi licznikami i `hi = start`. Ponowienie końcowego ACK nie zmienia stanu odbiorcy (strumień pozostaje zakończony; dla OTA obraz nie jest zapisywany ponownie).
    - **Testy.** Każda implementacja ma testy: luka w środku bloku, uszkodzony CRC bloku, zgubiony końcowy (i środkowy) ACK, uporczywe uszkodzenie (RST po limicie), duplikaty. FW↔SIM porównuje bajt po bajcie także przebiegi z zakłóceniami (`firmware-idf/test/host/interop.py`, sekcje `# fault`).
