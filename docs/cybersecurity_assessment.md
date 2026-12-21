# Cybersecurity Assessment (Ocena Cyberbezpieczeństwa) — rewizja 3 (PROJEKT, firmware 3.0.0 z Bluetooth LE)

**Dokumentacja techniczna zgodności z Dyrektywą RED 2014/53/UE — art. 3 ust. 3 lit. d), e), f)**
**Podstawa:** Rozporządzenie delegowane Komisji (UE) 2022/30 (stosowane od 1.08.2025)
**Normy zharmonizowane:** EN 18031-1:2024 (art. 3(3)(d)), EN 18031-2:2024 (art. 3(3)(e)); EN 18031-3:2024 (art. 3(3)(f)) — nie dotyczy
**Produkt:** KalkMate — kalkulator edukacyjny z asystentem AI
**Model:** KalkMate-ESP32S3-v1
**Sprzęt / firmware:** PCB v4, ESP32-S3-WROOM-1-N16R8 / firmware **3.0.0** (`firmware-idf/`, ESP-IDF 5.5, stos Bluetooth NimBLE)
**Producent:** jak w Deklaracji Zgodności UE
**Data sporządzenia:** 2026-12-21 (rewizja 3 — **projekt do weryfikacji i podpisu**)

> **Status dokumentu.** Rewizja 2 (`certyfikacja/docs/cybersecurity_assessment.md`, 2026-10-25, firmware 2.0.2,
> „Bluetooth LE — stos BT nie jest uruchamiany”) pozostaje obowiązująca dla linii firmware Arduino 2.x.
> Niniejsza rewizja 3 rozszerza ocenę o **interfejs Bluetooth Low Energy** wprowadzony w firmware 3.0.0
> (ESP-IDF). Do czasu przeglądu, uzupełnienia pozycji „[DO POTWIERDZENIA]” i podpisu przez producenta
> firmware 3.0.0 jest udostępniany wyłącznie w kanale **beta** (patrz `docs/ce-red-ble.md`).
> Po podpisie: skopiować do `certyfikacja/docs/` i zaktualizować wpis w `certyfikacja/kalkmate_certyfikaty.html`.

Zmiany względem rewizji 2 oznaczono znacznikiem **[BLE]** albo **[IDF]** (różnica wynikająca z przejścia z rdzenia
Arduino na czyste ESP-IDF, bez związku z Bluetooth).

---

## 1. Zakres i metoda

Dokument stanowi element Teczki Technicznej urządzenia KalkMate i dokumentuje ocenę wymagań zasadniczych art. 3 ust. 3 lit. d), e) i f) dyrektywy RED w zakresie określonym rozporządzeniem delegowanym (UE) 2022/30.

Ocena oparta jest na przeglądzie kodu źródłowego firmware 3.0.0 (`firmware-idf/main/**`, `firmware-idf/components/kalk_platform`, `firmware-idf/sdkconfig.defaults`), specyfikacji protokołu BLE (`docs/ble-protocol.md` wraz z erratą), dokumentu zgodności migracji (`firmware-idf/docs/COMPAT.md`), aplikacji mobilnych (`mobile/ios`, `mobile/android` — w zakresie, w jakim wpływają na bezpieczeństwo urządzenia) oraz — w zakresie interfejsu urządzenie–serwer — kodu serwera `kalkmate.pl` (`website/`). Opisano wyłącznie mechanizmy faktycznie obecne w kodzie; odwołania do plików podano przy każdym mechanizmie BLE. Znane ograniczenia wymieniono w rozdziale 7 jako ryzyka rezydualne.

Przypisanie do mechanizmów norm EN 18031 (ACM, AUM, SUM, SSM, SCM, RLM, NMM, TCM, CCK, GEC, CRY, LGM, DLM, UNM) ma charakter orientacyjny i wymaga weryfikacji z pełnym tekstem norm (p. 8). Rozdział 2.3 zawiera zestawienie mechanizmów dla nowego interfejsu BLE.

## 2. Opis urządzenia z punktu widzenia bezpieczeństwa

### 2.1 Interfejsy

| Interfejs | Opis | Ekspozycja |
|---|---|---|
| WiFi 2,4 GHz (802.11 b/g/n) | Wyłącznie tryb klienta (STA); brak trybu AP; moc TX ograniczona do 8,5 dBm (`KALK_WIFI_TX_POWER`, `net/wifi_persist.cpp`) | Tylko połączenia wychodzące do `kalkmate.pl` (HTTPS), DNS, NTP |
| **[BLE] Bluetooth Low Energy 5.0** (2402–2480 MHz) | **Rola GAP Peripheral / serwer GATT** (NimBLE). 1 serwis, 5 charakterystyk; maks. 1 połączenie; maks. 3 sparowane telefony; moc TX **+3 dBm** (`KALK_BLE_TX_POWER_DBM`, `app/config.h`). Stos uruchamiany wg ustawienia *Ustawienia → WiFi i konto → Telefon → Bluetooth*: Wyłączony / **Tylko w trybie AI (domyślnie)** / Zawsze | **Interfejs przyjmujący połączenia przychodzące** w zasięgu radiowym (kilka–kilkanaście metrów). Dostęp do danych GATT wyłącznie po sparowaniu LE Secure Connections z kodem z ekranu (p. 2.3) |
| USB-C (USB-Serial-JTAG) | Ładowanie, log diagnostyczny (poziom błędów), jednorazowe okno prowizjonowania 6 s przy pierwszym starcie (`app/app.cpp`) | Fizyczny dostęp |
| Klawiatura / OLED | Interfejs użytkownika; **[BLE]** wyświetlanie kodu parowania i potwierdzanie operacji zleconych z telefonu | Fizyczny dostęp |
| Kamera OV2640 | Zdjęcie zadania na żądanie użytkownika | Lokalnie; obraz wysyłany wyłącznie do `kalkmate.pl` (bezpośrednio albo tunelem TLS przez telefon) |

**[BLE] Zmiana względem rewizji 2.** Urządzenie nadal nie uruchamia usług nasłuchujących w sieci IP (brak serwera HTTP/Telnet/FTP, brak gniazd nasłuchujących TCP/UDP, brak `softAP`). Natomiast **serwer GATT jest usługą przyjmującą połączenia** na interfejsie radiowym BLE i jako taki jest nową powierzchnią ataku, ocenianą w p. 2.3 i rozdz. 3–4. Wszystkie połączenia IP nadal inicjuje urządzenie — także te przekazywane przez telefon (tunel, p. 4.1).

Domyślnie (tryb „Tylko w trybie AI”) stos Bluetooth jest **zatrzymany** w trybie kalkulatora i uruchamiany dopiero po wpisaniu kodu AI na klawiaturze (`ble/ble_main.cpp`: `wantStack()`, `bleEnterAiMode()`, `bleEnterCalcMode()`). W trybie „Wyłączony” kontroler BT nie jest inicjalizowany (zero emisji BLE).

### 2.2 Aktywa chronione

| Aktywo | Lokalizacja | Klasa |
|---|---|---|
| Hasła zapamiętanych sieci WiFi (do 8) | NVS `kalkmate` | Dane wrażliwe użytkownika / zasób sieciowy |
| Token urządzenia (64 hex) | NVS `kalkid` | Poświadczenie urządzenia |
| Klucz licencji, kod AI, ustawienia | NVS `kalkmate` | Dane konfiguracyjne / poświadczenie lokalne |
| **[BLE] Klucze bondów BLE** (LTK, IRK i adresy tożsamości telefonów, maks. 3) | NVS `nimble_bond` (`CONFIG_BT_NIMBLE_NVS_PERSIST`) | Poświadczenia łącza radiowego |
| **[BLE] IRK urządzenia** (losowy, 16 B, generowany przy pierwszym użyciu) | NVS `kalkble/irk` (`ble/ble_core.cpp`: `genKey()`) | Klucz prywatności (rozwiązywanie adresów RPA) |
| **[BLE] Nazwy sparowanych telefonów i czas ostatniego połączenia** | NVS `kalkble` (`n_<id>`, `t_<id>`) | Dane użytkownika (nazwa telefonu może zawierać imię) |
| Historia (5 wpisów), notatki, sprawdziany, kolejka offline (w tym zdjęcia), log zdarzeń | SPIFFS | Dane użytkownika (mogą zawierać dane osobowe w treści) |
| Firmware | Partycje `app0`/`app1` | Integralność urządzenia |
| Klucz publiczny weryfikacji OTA, certyfikaty główne TLS | Firmware | Zasoby zabezpieczające (publiczne, integralność wymagana) |
| Klucz API floty (obfuskowany) | Firmware | Wspólny sekret — traktowany jako jawny (R1) |
| Zdjęcia/teksty zadań w transmisji | Sieć (WiFi albo tunel przez telefon) | Dane użytkownika |

Klucz prywatny podpisywania firmware i klucz Flash Encryption **nie znajdują się na urządzeniu** ani w aplikacjach mobilnych. **[BLE]** Aplikacje mobilne nie zawierają żadnego sekretu producenta (brak `x-api-key`; pobranie firmware przez telefon odbywa się na podstawie krótkotrwałego biletu wydanego urządzeniu — p. 6.1).

### 2.3 [BLE] Interfejs Bluetooth LE — opis i mechanizmy (zestawienie)

Źródła: `firmware-idf/main/ble/ble_core.cpp` (GAP, SM, GATT, bondy), `ble_link.cpp` (ramki, strumienie), `ble_rpc.cpp` + `proto/km_session.cpp` (komendy, polityka dostępu, limit prób kodu), `ble_tunnel.cpp` (tunel), `ble_ota.cpp` (aktualizacja), `ble_main.cpp` (tryby, panic, uśpienie), `ui/phone_screen.cpp` (UI parowania i potwierdzeń), `sdkconfig.defaults` (sekcja BLE).

| Obszar | Rozwiązanie w firmware 3.0.0 | Mechanizm EN 18031 (orientacyjnie) |
|---|---|---|
| Ekspozycja radiowa | Advertising tylko gdy potrzebny: PAIRING (maks. 120 s, uruchamiany ręcznie z menu za kodem AI; nazwa `KalkMate-XXXX` + UUID serwisu), RECONNECT (tylko gdy istnieją bondy; **bez nazwy i UUID**), poza tym OFF. Brak advertisingu podczas połączenia, w trybie kalkulatora (tryb domyślny), po panic, w uśpieniu. Role central/observer wyłączone w kompilacji. | GEC (ograniczenie usług), UNM |
| Adres i prywatność | Adres własny RPA (`BLE_OWN_ADDR_RPA_PUBLIC_DEFAULT`); **losowy IRK per urządzenie** zamiast domyślnego IRK stosu (który byłby wspólny dla wszystkich egzemplarzy). | GEC, SCM (prywatność) |
| Parowanie / uwierzytelnienie | LE Secure Connections (ECDH P-256), `sm_sc=1`, `sm_mitm=1`, `sm_bonding=1`, IO = **DisplayOnly** → wyłącznie Passkey Entry; **legacy pairing wyłączony w kompilacji** (`CONFIG_BT_NIMBLE_SM_LEGACY` nie ustawione). Passkey 6 cyfr **losowy przy każdym parowaniu** (`esp_random() % 1000000`), wyświetlany tylko na OLED. Żądanie passkey poza ekranem parowania albo inna metoda niż wyświetlenie → rozłączenie (`BLE_GAP_EVENT_PASSKEY_ACTION`). Po zestawieniu szyfrowania weryfikacja: `encrypted && authenticated && bonded && key_size == 16`, w przeciwnym razie rozłączenie (`checkSecure()`). Brak domyślnych ani stałych kodów. | AUM, CRY |
| Kontrola dostępu do GATT | Zapis `CTRL_RX`/`DATA_RX` wymaga ENC+AUTHEN (flagi `*_WRITE_ENC | *_WRITE_AUTHEN`); odczyt `INFO` wymaga ENC+AUTHEN; dodatkowo dane z zapisu trafiają do warstwy protokołu tylko na łączu oznaczonym `secure` (sprawdzony bond), notyfikacje wysyłane tylko na łączu `secure` z subskrypcją. Poza trybem parowania połączenie bez szyfrowania znanym bondem jest zrywane po **5 s**; w trybie parowania SMP ma limit 30 s. | ACM, AUM |
| Autoryzacja operacji wrażliwych | Druga warstwa: **odblokowanie sesji kodem AI** (`auth.unlock`). Komendy oznaczone w tabeli polityki (`proto/km_session.cpp`, kolumna „Unl.”) — m.in. ustawienia, Wi-Fi, bondy, historia, notatki, sprawdziany, kolejka, log, bilet firmware, OTA — zwracają `E_LOCKED` bez odblokowania. Porównanie kodu w stałym czasie (`ctEqual`). **Limit prób: 5, potem blokada 60 s podwajana do maks. 1 h** (`AuthGuard`), zła próba zapisywana w logu zdarzeń bez wartości kodu. Odblokowanie wygasa przy powrocie do trybu kalkulatora i przy panic. Zmiana kodu AI / klawisza panic z telefonu wymaga dodatkowo podania obecnego kodu AI i potwierdzenia na klawiaturze kalkulatora. | ACM, AUM |
| Ograniczenie liczby urządzeń | `CONFIG_BT_NIMBLE_MAX_CONNECTIONS=1`, `CONFIG_BT_NIMBLE_MAX_BONDS=3`; przy 3 bondach ekran parowania nie startuje — użytkownik musi najpierw usunąć telefon (`ui/phone_screen.cpp`). Usuwanie bondów: z kalkulatora (lista „Sparowane telefony”) lub z telefonu (`bonds.remove`, za odblokowaniem). | ACM |
| Ochrona komunikacji | Warstwa łącza: szyfrowanie AES-CCM BLE z kluczem 128 bit (LESC). Warstwa aplikacji: CRC32 ramek/bloków (wykrywanie błędów, nie zabezpieczenie). Ruch internetowy przez telefon: **TLS 1.2 końcówka-końcówka kalkulator ↔ serwer** z weryfikacją certyfikatu w kalkulatorze (p. 4.1). | SCM, CRY |
| Odporność | Limity protokołu (wiadomość ≤ 32 KB, ≤ 4 żądania w toku, ≤ 4 strumienie, ≤ 2 tunele, okno kredytowe), parser JSON z limitem, odrzucanie ramek o złym typie/rozmiarze, kolejki o stałej wielkości; żadna funkcja kalkulatora nie zależy od BLE (fallback: Wi-Fi / kolejka offline). | RLM, GEC |
| Aktualizacja przez telefon | Ten sam kod weryfikacji co OTA Wi-Fi: SHA-256 + ECDSA P-256 + kontrola nagłówka obrazu; potwierdzenie na OLED; p. 6.1. | SUM, CRY |
| Logowanie | Zdarzenia BLE w logu zdarzeń urządzenia (`/evlog.txt`): błędy startu stosu, usunięcie bondu, zła próba `auth.unlock`, start/przerwanie/sukces OTA przez telefon, błędy `tun.open`. Bez sekretów. | LGM |
| Usuwanie danych | Reset fabryczny kasuje bondy (`ble_store_clear()` albo `nvs_erase_all("nimble_bond")`) i cały namespace `kalkble` (z IRK urządzenia). | DLM |
| Panic | Klawisz panic: zamknięcie tuneli, przerwanie OTA, `evt bye`, rozłączenie, advertising OFF do następnego wejścia w tryb AI (`blePanic()`). | UNM, ACM |

## 3. Art. 3 ust. 3 lit. d) — ochrona sieci (EN 18031-1)

*Wymaganie: urządzenie nie szkodzi sieci ani jej funkcjonowaniu i nie wykorzystuje niewłaściwie zasobów sieci.*

1. **Powierzchnia ataku od strony sieci (GEC, TCM):** w sieci IP — tryb STA, brak usług nasłuchujących, brak trybu AP; komunikacja wyłącznie z serwerami producenta (`api.kalkmate.pl`, zapasowo `ca.kalkmate.pl`, `kalkmate.pl`). **[BLE]** Interfejs BLE udostępnia jeden serwis GATT wyłącznie sparowanym telefonom (p. 2.3); nie udostępnia dostępu do sieci IP innym urządzeniom (kalkulator nie jest routerem ani punktem dostępowym — tunel służy wyłącznie połączeniom **inicjowanym przez kalkulator** do jego serwera).
2. **[BLE] Telefon jako pośrednik (TCM):** tunel TCP przez telefon jest otwierany przez kalkulator wyłącznie dla jego własnych żądań HTTPS. Aplikacje mobilne dopuszczają tunel **tylko do hostów `api.kalkmate.pl`, `ca.kalkmate.pl`, `kalkmate.pl`, port 443** (lista wbudowana w aplikację; inne → `E_FORBIDDEN`; testy jednostkowe odrzucenia hosta w `mobile/android/kmproto`, `mobile/ios/Packages/KMProto`). Przejęty kalkulator nie może więc użyć telefonu jako otwartego proxy. Maks. 2 tunele naraz.
3. **Ograniczenie emisji i zużycia medium:** moc Wi-Fi 8,5 dBm przy każdym włączeniu STA (`wifiStaOnLimited()`); **[BLE]** moc BLE +3 dBm (`esp_ble_tx_power_set` dla DEFAULT/ADV/CONN, `ble/ble_core.cpp: onSync()`), interwały advertisingu 30 ms tylko w krótkich oknach (30 s parowania, 15 s po wejściu w tryb AI/rozłączeniu), potem 100 ms / 1000 ms; advertising wyłączony podczas połączenia. Radio Wi-Fi wyłączane w trybie kalkulatora, w uśpieniu, podczas pracy kamery i po zakończeniu operacji; **[BLE]** na czas tunelu i OTA przez telefon Wi-Fi jest wyłączane (jedno radio 2,4 GHz, koegzystencja programowa `CONFIG_ESP_COEX_SW_COEXIST_ENABLE`).
4. **Kontrola ruchu i odporność (RLM):** jak w rewizji 2 (limity czasu połączeń, maks. 2 próby wysyłki, kolejka offline ≤ 3 zadania × 3 próby, idempotentny `x-request-id`, jedno skojarzenie Wi-Fi naraz). **[BLE]** Ten sam kod HTTP jest używany przy transporcie przez telefon — limity i idempotencja obowiązują bez zmian; dodatkowe limity czasu warstwy BLE (`tun.open` 15 s, oczekiwanie na wznowienie OTA 5 min, okna dialogów 60 s).
5. **Ograniczenia po stronie serwera:** rate-limity i limity rozmiaru jak w rewizji 2. **[BLE]** Serwer rozpoznaje ruch przez telefon po nagłówku `x-transport: ble` (statystyka, `website/src/app/api/device/solve/route.ts`); bilet pobrania firmware ma limit wydań per urządzenie i limit pobrań per bilet (`docs/ble-protocol.md` 17.2). **[DO POTWIERDZENIA]**: stan wdrożenia limitów biletu na serwerze produkcyjnym.
6. **Uwierzytelnienie wobec usługi (AUM):** unikalny token urządzenia (p. 4.2) — także przez tunel (token nigdy nie opuszcza kalkulatora w postaci jawnej).
7. **Bezpieczna aktualizacja (SUM):** p. 6.1.

## 4. Art. 3 ust. 3 lit. e) — ochrona danych osobowych i prywatności (EN 18031-2)

### 4.1 Bezpieczna komunikacja (SCM, CRY)

- Wszystkie połączenia z serwerem używają HTTPS (mbedTLS 3.6, **TLS 1.2**) z **weryfikacją łańcucha certyfikatów i nazwy hosta** (`MBEDTLS_SSL_VERIFY_REQUIRED`, `components/kalk_platform/src/http.cpp`) wobec przypiętego pakietu certyfikatów głównych (`main/net/certs.cpp`, `KALKMATE_CA_CERT`). W kodzie aplikacji (`main/`) nie występuje `setInsecure()`.
- **[BLE] Tunel przez telefon:** kalkulator zestawia sesję TLS z serwerem **przez** telefon — mbedTLS używa BIO nad strumieniem BLE zamiast gniazda (`KalkTransport`, `ble/ble_tunnel.cpp`), z tą samą weryfikacją certyfikatu w kalkulatorze. Telefon widzi wyłącznie zaszyfrowane bajty TLS, nazwę hosta, rozmiary i czasy; nie widzi tokenu urządzenia, treści zadań, zdjęć ani rozwiązań. Aplikacje nie mogą modyfikować, buforować na dysku ani logować treści tunelu (wymaganie protokołu, `docs/ble-protocol.md` 3.2 p. 3).
- **[BLE] Łącze BLE:** szyfrowanie warstwy łącza AES-CCM kluczem 128-bitowym ustalonym w LESC (ECDH P-256) — odporne na podsłuch pasywny; MITM przy parowaniu ograniczony przez Passkey Entry z losowym kodem (prawdopodobieństwo powodzenia ≈ 10⁻⁶ na próbę). Dane przesyłane po BLE bez tunelu TLS (ustawienia, lista sieci Wi-Fi bez haseł, historia, notatki, sprawdziany, status) są chronione wyłącznie szyfrowaniem łącza i bondem.
- **[BLE] Dane, których BLE nie udostępnia:** w katalogu komend nie ma odczytu tokenu urządzenia, haseł Wi-Fi ani kodu AI (`docs/ble-protocol.md` 16, Z4). Hasło Wi-Fi może zostać **zapisane** z telefonu (`wifi.add`, za odblokowaniem), nie może zostać odczytane.
- Obraz aktualizacji może być pobrany przez urządzenie wyłącznie z domeny producenta; **[BLE]** telefon pobiera obraz z adresu z biletu (HTTPS); integralność weryfikuje kalkulator (p. 6.1).
- Ruchem nieszyfrowanym są jedynie zapytania DNS oraz NTP (bez zmian).

### 4.2 Uwierzytelnianie i kontrola dostępu (AUM, ACM)

- **Token urządzenia** — bez zmian względem rewizji 2.
- **Dostęp do danych konta** z urządzenia — bez zmian.
- **Brak domyślnych haseł sieciowych:** urządzenie nie posiada konta, hasła ani usługi IP dla której istniałoby hasło domyślne. **[BLE]** Parowanie BLE nie używa stałego ani domyślnego kodu — passkey jest losowany przy każdym parowaniu i wyświetlany wyłącznie na ekranie urządzenia; tryb parowania wymaga fizycznego dostępu i znajomości kodu AI (wejście w menu).
- **[BLE] Dwuwarstwowy dostęp z telefonu:** (1) bond LESC z MITM — warunek jakiejkolwiek wymiany danych; (2) odblokowanie sesji kodem AI dla operacji wrażliwych, z limitem prób (5 + blokada rosnąca do 1 h). Operacje mogące zmienić stan bezpieczeństwa urządzenia (instalacja firmware, zmiana kodu AI / klawisza panic, wysłanie kolejki zadań przez telefon) wymagają **dodatkowego potwierdzenia na klawiaturze kalkulatora** — telefon w kieszeni nie może ich wykonać sam.
- **Kod AI (lokalna blokada interfejsu):** jak w rewizji 2 (kod domyślny `1111` gdy klient nie wybrał własnego oraz po resecie fabrycznym — R3). **[BLE]** Ten sam kod chroni tryb parowania i odblokowanie sesji BLE; po stronie BLE istnieje limit prób (na klawiaturze — nadal brak, R3).

### 4.3 Bezpieczne przechowywanie (SSM, CCK)

- Flash Encryption XTS-AES-256 na egzemplarzach produkcyjnych (PROD_DEV/PROD_REL) — bez zmian; obejmuje partycje firmware. **[IDF]** Aplikacja ESP-IDF nie zmienia stanu eFuse (`CONFIG_SECURE_*` wyłączone — `firmware-idf/docs/COMPAT.md` rozdz. 2) i zapisuje szyfrowany flash tak jak firmware Arduino (`CONFIG_SPI_FLASH_ENABLE_ENCRYPTED_READ_WRITE=y`).
- **Partycje danych NVS i SPIFFS nie są szyfrowane** (`CONFIG_NVS_ENCRYPTION=n` — świadomie, dla zgodności danych z firmware Arduino) — ryzyko rezydualne R2. **[BLE]** Dotyczy to także kluczy bondów BLE (LTK/IRK) i IRK urządzenia.
- Klucz publiczny OTA i certyfikaty główne są częścią obrazu firmware (integralność chroniona podpisem OTA).
- **[BLE] Po stronie telefonu** kod AI (jeśli użytkownik zgodzi się go zapamiętać) jest przechowywany w Keychain (iOS) / Android Keystore z uwierzytelnieniem użytkownika (`mobile/ios/KalkMate/Services/AICodeVault.swift`, `mobile/android/app/src/main/kotlin/pl/kalkmate/app/security/AiCodeVault.kt`); aplikacje nie przechowują tokenu urządzenia.

### 4.4 Minimalizacja danych i przejrzystość (UNM, GEC)

- Jak w rewizji 2 (brak danych identyfikujących właściciela na urządzeniu poza danymi treści; e-mail konta tylko do wyświetlenia; log diagnostyczny bez SSID, haseł i tokenów; kamera na żądanie z podglądem; zdalna pomoc tylko z inicjatywy użytkownika, ze wskaźnikiem).
- **[BLE] Dane przekazywane telefonowi:** Device ID (MAC Wi-Fi — nie jest sekretem), wersja firmware, stan baterii, stan Wi-Fi, ustawienia, oraz po odblokowaniu: historia, notatki, sprawdziany, lista zapamiętanych sieci (bez haseł), status konta (w tym e-mail konta, jeśli urządzenie jest z nim powiązane — R16). Telefon przekazuje kalkulatorowi swoją nazwę i wersję aplikacji (`hello`); nazwa jest zapisywana w NVS `kalkble` dla listy „Sparowane telefony”.
- **[BLE] Dyskrecja / śledzenie:** nazwa urządzenia i UUID serwisu są rozgłaszane tylko w oknie parowania; w pozostałym czasie advertising nie zawiera identyfikatorów, a adres RPA rotuje (rozwiązywalny tylko przez sparowane telefony dzięki losowemu IRK). Nazwa `KalkMate-XXXX` zawiera 4 ostatnie znaki Device ID (widoczne tylko w oknie parowania).
- **[BLE] Przejrzystość dla użytkownika:** stan połączenia i nazwa telefonu widoczne w *Ustawienia → WiFi i konto → Telefon*; ekrany OLED dla każdej operacji zleconej z telefonu wymagającej zgody; wysyłka zadania przez telefon jest sygnalizowana na OLED (ekrany „Czekam na telefon…”, „Wysłać przez telefon?” zależnie od ustawienia „Wysyłka zadań”). Użytkownik może całkowicie wyłączyć Bluetooth (tryb „Wyłączony”).
- Logi USB na poziomie błędów, bez wartości sekretów. **[BLE]** Stos NimBLE z logowaniem na poziomie ERROR (`CONFIG_BT_NIMBLE_LOG_LEVEL_ERROR`); passkey nie jest drukowany w logu.

### 4.5 Usuwanie danych (DLM)

Reset fabryczny (Ustawienia albo **C/CE przez 5 s** w trybie kalkulatora, z potwierdzeniem OK — `data/factory_reset.cpp`) usuwa: sieci Wi-Fi i hasła, klucz licencji, kod AI, panic key, ustawienia, historię, mapowanie klawiatury, kolejkę offline (NVS `kalkmate`, `kalkhist`, `kalkmap`, `kalkoq`), wszystkie pliki SPIFFS oraz wewnętrzną konfigurację Wi-Fi ESP-IDF; ustawia flagę `unpair` (serwer odpina urządzenie od konta). **[BLE]** Dodatkowo usuwa **wszystkie bondy BLE** (`ble_store_clear()` przy działającym stosie albo `nvs_erase_all("nimble_bond")`) oraz cały namespace `kalkble` (nazwy telefonów, tryb BLE, **IRK urządzenia** — po resecie urządzenie generuje nowy IRK, więc poprzedni właściciel nie może już rozwiązywać jego adresów RPA). Telefony poprzedniego właściciela otrzymują błąd parowania; aplikacje prowadzą do „Zapomnij urządzenie” w ustawieniach systemu. Zachowywany jest wyłącznie token urządzenia, stan walidacji OTA i znacznik prowizjonowania.

Usuwanie w NVS jest logiczne (R2). Dane po stronie serwera — jak w rewizji 2 (okres przechowywania zdjęć: **[DO UZUPEŁNIENIA]**).

## 5. Art. 3 ust. 3 lit. f) — ochrona przed oszustwami (EN 18031-3)

Bez zmian: urządzenie nie umożliwia przekazywania pieniędzy, wartości pieniężnej ani walut wirtualnych. **[BLE]** Interfejs BLE nie wprowadza funkcji płatniczych (aplikacja mobilna nie realizuje zakupów w imieniu urządzenia). Wymaganie uznaje się za **nie dotyczy**.

## 6. Integralność oprogramowania i zarządzanie podatnościami

### 6.1 Podpisane aktualizacje (SUM, CRY)

**Aktualizacja przez Wi-Fi** — jak w rewizji 2: obraz podpisany ECDSA P-256 (SHA-256 całego `.bin`), klucz publiczny w firmware; **[IDF]** `KALK_REQUIRE_SIGNED_OTA=1` domyślnie w `net/ota_update.cpp` — brak podpisu = odrzucenie; strumieniowy zapis do nieaktywnej partycji z liczeniem SHA-256, weryfikacja podpisu **przed** przełączeniem partycji startowej; pobranie tylko z domeny producenta po TLS; bramka baterii ≥ 3,70 V lub zasilanie zewnętrzne; rollback (bootloader `CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE` + własny licznik NVS `ota_rb`: 3 nieudane starty → poprzednia partycja); zatwierdzenie wersji po pierwszej odpowiedzi HTTPS 200 z serwera. **[IDF]** Dodatkowo `esp_ota_end()` wykonuje pełną weryfikację obrazu (segmenty, suma, SHA-256 obrazu) przed zmianą partycji startowej (`firmware-idf/docs/COMPAT.md` rozdz. 3).

**[BLE] Aktualizacja przez telefon** (`ble/ble_ota.cpp`, `docs/ble-protocol.md` rozdz. 11):

1. **Bilet:** aplikacja prosi kalkulator o bilet (`fw.ticket`, za odblokowaniem); kalkulator wykonuje uwierzytelnione tokenem urządzenia żądanie do serwera (Wi-Fi albo tunel TLS). Serwer zwraca adres pobrania z biletem HMAC (ważność 24 h, jedna wersja, powiązanie z urządzeniem), rozmiar, SHA-256 i podpis ECDSA. Aplikacja nie posiada żadnego sekretu producenta; sprawdzenie SHA-256 po stronie telefonu jest tylko kontrolą transportu.
2. **Kontrole przed zapisem** (`bleOtaPrepare`): wymagane odblokowanie sesji; stan urządzenia (brak innej aktualizacji); bramka baterii (`otaBatteryGate`, ta sama funkcja co OTA Wi-Fi); rozmiar w zakresie (64 KiB, 0x640000]; podpis niepusty i poprawny składniowo (DER ≤ 128 B); polityka wersji (ta sama → odmowa; starsza → tylko z flagą `downgrade` **i** dodatkowym ekranem „STARSZA WERSJA … — kontynuować?”); **potwierdzenie na OLED zawsze** (OK na klawiaturze, limit 75 s).
3. **Pierwszy blok:** magic `0xE9`, identyfikator układu ESP32-S3 i `esp_app_desc.version` **równy deklarowanej wersji** — wersja jest sprawdzana w treści obrazu objętej podpisem (`km::checkImageHeader`).
4. **Zapis i skrót:** `Update.write` (`esp_ota_*`) do nieaktywnej partycji, SHA-256 liczony strumieniowo **tym samym kodem co OTA Wi-Fi** (`otaVerifyBegin/Update/Finish` z `net/ota_update.cpp` — brak kopii logiki kryptograficznej); potwierdzenie bloku (ACK) dopiero po trwałym zapisie.
5. **Zatwierdzenie** (`bleOtaCommit`): ponowna bramka baterii; suma bajtów == rozmiar; SHA-256 == wartość z biletu; **weryfikacja ECDSA P-256** kluczem producenta; dopiero potem `Update.end(true)` (pełna weryfikacja obrazu ESP-IDF i przełączenie partycji) i `otaMarkPendingValidation()` przed restartem. Każdy błąd → `Update.abort()` (skasowanie pierwszego sektora — obraz nie do uruchomienia), partycja startowa bez zmian.
6. **Wznawianie:** przy zerwaniu łącza kontekst zapisu i skrótu pozostaje w RAM do 5 min; wznowienie tylko dla tej samej sesji (identyczne SHA-256/rozmiar/wersja), od potwierdzonego offsetu. Po 5 min, restarcie lub panic — przerwanie (`Update.abort()`).
7. **Po restarcie:** te same dwie warstwy rollbacku co po OTA Wi-Fi; zatwierdzenie wersji po pierwszej odpowiedzi HTTPS 200 z serwera (przez Wi-Fi albo tunel).

Podczas aktualizacji przez telefon Wi-Fi jest wyłączone, auto-uśpienie wstrzymane, a panic przerywa aktualizację.

**Polityka aktualizacji i kanały:** firmware udostępniany jest w kanałach `stable` i `beta` (`website/src/lib/firmwareChannels.ts`); publikacja bety wymaga pliku `.sig`. Powrót z bety do stabilnej (także na firmware Arduino 2.x) jest świadomym downgrade’em oznaczanym przez serwer flagą `downgrade` i wymaga zgody użytkownika. Ochrona anty-rollback w eFuse jest **celowo wyłączona** (`CONFIG_BOOTLOADER_APP_ANTI_ROLLBACK=n`), aby zachować ścieżkę powrotu na firmware Arduino (R7, R13).

### 6.2 Zarządzanie podatnościami

- Poprawki bezpieczeństwa dystrybuowane są przez podpisane OTA (Wi-Fi albo przez telefon). Przeglądy bezpieczeństwa: czerwiec 2026, październik 2026 (`docs/security/`); **[BLE]** przegląd projektu protokołu BLE i model zagrożeń Z1–Z12 (`docs/ble-protocol.md` rozdz. 16) oraz implementacja referencyjna i testy interoperacyjności z zakłóceniami (`tools/ble-sim`, `firmware-idf/test/host`).
- **[BLE]** Komponenty zewnętrzne: ESP-IDF 5.5 (NimBLE, mbedTLS 3.6) — producent monitoruje biuletyny bezpieczeństwa Espressif (w tym dotyczące stosu Bluetooth i kontrolera) i wydaje poprawki przez OTA. **[DO POTWIERDZENIA]**: wskazanie osoby/procesu i częstotliwości przeglądu biuletynów.
- **[BLE]** Aplikacje mobilne są aktualizowane przez App Store / Google Play; lista dozwolonych hostów tunelu jest częścią wydania aplikacji.
- Kontakt w sprawie zgłaszania podatności: kontakt@kalkmate.pl.
- Deklarowany okres wsparcia aktualizacjami bezpieczeństwa: **[DO UZUPEŁNIENIA]**.

## 7. Ryzyka rezydualne i znane ograniczenia

R1–R11 — jak w rewizji 2, z następującymi uaktualnieniami dla firmware 3.0.0:

| ID | Ograniczenie | Zmiana w rewizji 3 |
|---|---|---|
| R1 | Wspólny klucz API floty (obfuskowany) | Bez zmian. **[BLE]** Klucz nie trafia do aplikacji mobilnych; przez tunel jest przesyłany wewnątrz TLS. |
| R2 | NVS i SPIFFS nieszyfrowane | **[BLE]** Obejmuje też klucze bondów BLE (LTK/IRK) i IRK urządzenia: osoba z fizycznym dostępem i odczytem pamięci mogłaby podszyć się pod sparowany telefon — nadal musiałaby jednak znać kod AI do operacji wrażliwych i zatwierdzić je na klawiaturze. |
| R3 | Kod AI domyślny `1111`, brak limitu prób na klawiaturze | **[BLE]** Dla BLE limit istnieje (5 prób + blokada do 1 h). Kod chroni także tryb parowania. |
| R4 | Brak Secure Boot | Bez zmian (świadomie — `COMPAT.md` rozdz. 2: obraz Arduino bez podpisu Secure Boot musi pozostać instalowalny). |
| R5 | TLS bez kontroli dat ważności i odwołań | **[IDF]** mbedTLS 3.6 z `CONFIG_MBEDTLS_HAVE_TIME_DATE` nie ustawionym — ograniczenie pozostaje; dotyczy także tunelu przez telefon. |
| R6 | Tryb przejściowy uwierzytelniania na serwerze | Bez zmian. **[BLE]** Endpoint biletu firmware wymaga tokenu niezależnie od trybu ścisłego. |
| R7 | Brak ochrony przed powrotem do starszej podpisanej wersji | **[BLE]** Przez telefon wersja jest wiązana z podpisanym obrazem (`esp_app_desc.version`), a downgrade wymaga flagi i dodatkowego potwierdzenia na OLED. Sparowany i odblokowany telefon z ważnym podpisanym starszym obrazem może jednak zaproponować downgrade — zgoda użytkownika na OLED jest jedyną barierą (R13). |
| R8 | Interfejsy debug / pobierania na USB | Bez zmian. |
| R9 | Zapasowy DNS i NTP bez uwierzytelnienia | Bez zmian; nie dotyczy tunelu (DNS rozwiązuje telefon). |
| R10 | Egzemplarze ze starym kluczem FE | Bez zmian. |
| R11 | Wyłączony detektor brownout | Bez zmian (ESP-IDF odtwarza zachowanie Arduino). |

Nowe ryzyka **[BLE]**:

| ID | Ograniczenie | Wpływ | Ocena / środki łagodzące |
|---|---|---|---|
| R12 | **Filter Accept List wyłączona** (`KALK_BLE_USE_FAL=0`): w trybie RECONNECT dowolne urządzenie może nawiązać połączenie (bez dostępu do danych). | Obce urządzenie może okresowo zajmować jedyny slot połączenia (DoS do 5 s na próbę); utrudnione ponowne łączenie właściciela. | Połączenie bez szyfrowania znanym bondem jest zrywane po 5 s; brak dostępu do GATT bez bondu; BLE domyślnie aktywne tylko w trybie AI; funkcje kalkulatora nie zależą od BLE. Włączenie FAL po weryfikacji resolving list na sprzęcie (TODO(hw), `docs/ble-protocol.md` rozdz. 21). |
| R13 | **Brak anty-rollbacku** (świadomie, ścieżka powrotu na Arduino). | Zob. R7. | Podpis producenta wymagany; potwierdzenie na OLED; bond + kod AI. |
| R14 | **Licznik prób `auth.unlock` w RAM** — restart urządzenia zeruje blokadę. | Atakujący ze sparowanym telefonem mógłby po blokadzie wymusić restart (np. wyładowanie baterii) i kontynuować zgadywanie. | Wymaga bondu (fizyczny dostęp + kod AI przy parowaniu) — w praktyce atakujący zna już kod. Zalecenie: utrwalić licznik w NVS (z ograniczeniem liczby zapisów). |
| R15 | **Metoda „method confusion”** przy parowaniu (telefon nakłoniony do Numeric Comparison). | Teoretyczny MITM przy parowaniu w zasięgu atakującego. | Kalkulator jest DisplayOnly (nigdy Numeric Comparison); okno parowania 120 s uruchamiane ręcznie; aplikacje ostrzegają, że telefon ma prosić o **wpisanie** kodu (`docs/ble-protocol.md` Z2). |
| R16 | **E-mail konta w odpowiedzi `status.get`** (bez odblokowania), jeśli wcześniej w sesji pobrano status konta. | Sparowany telefon może odczytać e-mail konta bez ponownego podania kodu AI. | Dostęp tylko dla sparowanego telefonu właściciela. Zalecenie: zwracać e-mail tylko w sesji odblokowanej. |
| R17 | **Moc BLE z marginesem do deklaracji modułu:** firmware ustawia +3 dBm, ale domyślny poziom kontrolera w `sdkconfig` to +9 dBm (`CONFIG_BT_CTRL_DFT_TX_POWER_LEVEL_P9`), a `static_assert` dopuszcza do +9 dBm; wyniki `esp_ble_tx_power_set` nie są sprawdzane. Przy zysku anteny modułu 3,26 dBi poziom +9 dBm dałby ok. 12,3 dBm EIRP — powyżej wartości znamionowej 10 dBm EIRP z certyfikatu modułu. | Ryzyko niezgodności radiowej (art. 3.2), nie cyberbezpieczeństwa. | Obecna konfiguracja (+3 dBm → ok. 6,3 dBm EIRP) mieści się w certyfikacie. Zalecenia: domyślny poziom kontrolera P3, limit `static_assert` ≤ +6 dBm, odczyt kontrolny `esp_ble_tx_power_get` w logu, pomiar w laboratorium — `docs/ce-red-ble.md` rozdz. 6. |
| R18 | **Aplikacja mobilna jako element systemu** (tunel, pobieranie firmware). | Przejęty telefon/aplikacja: odmowa usługi, próby downgrade’u, odczyt danych dostępnych po odblokowaniu. | Brak sekretów w aplikacji; TLS końcówka-końcówka; weryfikacja obrazu w kalkulatorze; potwierdzenia na OLED; lista dozwolonych hostów. |

## 8. Wnioski i elementy do potwierdzenia

Na podstawie przeglądu kodu firmware 3.0.0 stwierdza się, że KalkMate (model KalkMate-ESP32S3-v1, PCB v4) z interfejsem Bluetooth LE:
- nie udostępnia usług w sieci IP; serwer GATT jest dostępny wyłącznie dla telefonów sparowanych metodą LE Secure Connections z kodem wyświetlanym na urządzeniu (bez domyślnych/stałych kodów), z limitem 3 bondów i 1 połączenia; tunel przez telefon służy wyłącznie połączeniom urządzenia do serwerów producenta; moc i czas emisji są ograniczone (art. 3(3)(d)),
- chroni dane użytkownika w transmisji (TLS z weryfikacją certyfikatu w kalkulatorze także przy transporcie przez telefon, szyfrowanie łącza BLE), ogranicza ujawnianie identyfikatorów w advertisingu (RPA z losowym IRK), wymaga drugiego czynnika (kod AI) i potwierdzeń na urządzeniu dla operacji wrażliwych, a reset fabryczny usuwa także bondy BLE (art. 3(3)(e)),
- nie posiada funkcji finansowych (art. 3(3)(f) — nie dotyczy),
- zapewnia integralność oprogramowania przez podpisane aktualizacje ECDSA P-256 weryfikowane w urządzeniu tym samym kodem dla Wi-Fi i dla aktualizacji przez telefon, z potwierdzeniem na OLED i rollbackiem.

Ryzyka rezydualne R1–R18 oceniono jako akceptowalne dla urządzenia edukacyjnego tej klasy, z zaleceniami do kolejnych rewizji (R2, R3, R4, R8, R12, R14, R16, R17).

**Do potwierdzenia przez producenta przed podpisaniem rewizji 3 i przeniesieniem firmware 3.0.0 do kanału stable:**
1. Pozycje 1–4 z rewizji 2 (pełna ocena wg drzew decyzyjnych EN 18031-1/-2; **ograniczenia publikacji norm EN 18031 w Dz.U. UE — decyzja wykonawcza (UE) 2025/138** — jeżeli któreś z nich dotyczy produktu, sama norma nie daje domniemania zgodności i może być potrzebna jednostka notyfikowana zamiast modułu A; stan `DEVICE_AUTH_STRICT`; stan eFuse; okresy przechowywania i wsparcia).
2. **[BLE]** Ocena mechanizmu uwierzytelniania BLE (passkey losowy per parowanie + kod AI) w świetle wymagań dot. haseł/uwierzytelniania EN 18031-1/-2 i ewentualnych ograniczeń z decyzji 2025/138 — w szczególności czy kod AI `1111` (R3) wpływa na ocenę interfejsu BLE.
3. **[BLE]** Wyniki testów sprzętowych z `docs/hw-test-ble-idf.md` (parowanie, odrzucenie 4. telefonu, reset fabryczny kasujący bondy, OTA przez telefon z przerwaniem, nieudana weryfikacja podpisu).
4. **[BLE]** Stan wdrożenia na serwerze: endpoint biletu firmware z limitami (17.2), nagłówek `x-transport` (17.1).
5. **[BLE]** Wdrożenie zaleceń R17 (moc TX) przed wydaniem stable albo uzasadnienie pozostawienia.
6. Aktualizacja `opis_oprogramowania.md` (sekcja łączności: BLE) oraz Deklaracji Zgodności — zob. `docs/ce-red-ble.md`.

Podpis producenta: ______________________ data: __________
