# KalkMate — aplikacja klienta na iPhone (SwiftUI + Bluetooth)

Aplikacja dla uczniów i rodziców: łączy się z kalkulatorem KalkMate przez Bluetooth Low Energy
wg specyfikacji [`docs/ble-protocol.md`](../../docs/ble-protocol.md) (protokół `p = 1`, firmware ≥ 3.0.0).

| Funkcja | Co robi | Spec. |
|---|---|---|
| Dodawanie kalkulatora | skan w trybie PAIRING, parowanie kodem z OLED (dialog iOS), ostrzeżenie „method confusion” | 4.3, 15.1 |
| Kalkulator | status połączenia, bateria, wersja i kanał, ekran kalkulatora, Wi-Fi, konto, kolejka offline | 9.2, 9.7 |
| Internet przez telefon | tunel TCP (`NWConnection`) tylko do `api/ca.kalkmate.pl`, `kalkmate.pl`:443, TLS końcówka-końcówka kalkulator ↔ serwer, powiadomienia z `evt solve` | 3, 10 |
| Ustawienia | jasność, obrót, język, uśpienie, Wi-Fi w uśpieniu, tryb odpowiedzi, wysiłek AI, kamera, **kanał beta** (i powrót do stabilnej) | 9.3 |
| Wi-Fi | lista zapisanych sieci, dodaj (z testem połączenia), usuń, skan | 9.5 |
| Bezpieczeństwo | odblokowanie kodem AI (opcjonalnie Keychain + Face ID), zmiana kodu AI / klawisza panic z potwierdzeniem na klawiaturze | 7.3, 9.4 |
| Bluetooth | tryb BLE kalkulatora (AI / zawsze / wył.), preferencja wysyłki zadań | 9.3 |
| Sparowane telefony | lista (maks. 3), usuwanie, instrukcja „Zapomnij to urządzenie” | 9.6 |
| Zeszyt | historia (wzory: prosty render LaTeX → Unicode), notatki (edycja, podgląd wzorów, limity UTF-16), sprawdziany | 12 |
| Aktualizacja | bilet `fw.ticket` → pobranie w tle (wznawianie Range/If-Range) → SHA-256 → `ota.*` z postępem → wznawianie po zerwaniu → `account.refresh` po restarcie | 11 |
| Konto KalkMate | logowanie e-mail + hasło i **Zaloguj się przez Apple**, rejestracja, reset hasła, wylogowanie, **usunięcie konta**; zamówienia z osią czasu i śledzeniem, kalkulatory na koncie (przypisanie kodem AI / odpięcie), saldo i historia tokenów AI (bez zakupu w aplikacji), historia rozwiązań ze wzorami, notatki i sprawdziany, Poleć znajomemu (ShareLink), program partnerski, powiadomienia e-mail i **push** (zamówienia, tokeny AI, aktualizacje kalkulatora — zgoda dopiero po zalogowaniu, kliknięcie otwiera zamówienie/tokeny/aktualizację). Token sesji w Keychain (tylko to urządzenie) | [`website/docs/mobile-api.md`](../../website/docs/mobile-api.md) |
| Tryb demo | emulowany kalkulator w aplikacji (bez BLE), pełny stos protokołu; konto z danymi przykładowymi (bez sieci) | — |

- iOS 17+, Swift 5.9+ (sprawdzanie współbieżności jak w Swift 6), bez zewnętrznych zależności.
- Projekt Xcode generowany przez [XcodeGen](https://github.com/yonaskolb/XcodeGen) z `project.yml`.
- UI po polsku i angielsku (`Resources/{pl,en}.lproj`; klucze = polskie teksty, kolejny język = nowy
  katalog `xx.lproj` + wpis w `CFBundleLocalizations`). Ciemny motyw marki (#0B0B0B / #D8FF3D),
  Dynamic Type, etykiety VoiceOver.

## Uruchomienie z Xcode

```bash
brew install xcodegen
cd mobile/ios
xcodegen                 # tworzy KalkMate.xcodeproj (nie jest w repo)
open KalkMate.xcodeproj
```

- **Symulator** nie ma Bluetooth — uruchom w trybie demo: *Product → Scheme → Edit Scheme → Run →
  Arguments* dodaj `-demo` (opcjonalnie `-demoScreen kalkulator|internet|zeszyt|wpis|notatki|notatka|ustawienia|wifi|bezpieczenstwo|bluetooth|telefony|aktualizacja|odblokuj|powitanie|parowanie`,
  kroki i warianty: `parowanie-szukanie|parowanie-kod|parowanie-ok|aktualizacja-postep|kalkulator-dol|ustawienia-dol`,
  konto: `konto|konto-logowanie|konto-logowanie-wypelnione|konto-rejestracja|zamowienia|zamowienie|kalkulatory-konta|tokeny|historia-konta|rozwiazanie|notatki-konta|polec|partner|powiadomienia|powiadomienia-push|profil|profil-usun`).
  Wygląd: tryb jasny/ciemny według systemu; zasady systemu wizualnego — `mobile/DESIGN.md`.
  Konto na lokalnym serwerze (Debug): argument `-kmApiBase http://192.168.1.10:3000`.
  Tryb demo można też włączyć w aplikacji: ekran powitalny → **Wypróbuj bez kalkulatora**.
- **iPhone** (prawdziwe BLE): podłącz telefon, wybierz go jako cel, ⌘R. Pierwszy raz: Ustawienia →
  Prywatność → **Tryb dewelopera** oraz zaufanie certyfikatowi dewelopera (Ogólne → VPN i urządzenia).
- Bez kalkulatora z firmware 3.0.0 testuj z symulatorem kalkulatora `tools/ble-sim` (`kmsim`, Linux +
  BlueZ) — rozdz. 19 specyfikacji.
- Tunel do `kmmock` na komputerze (tylko build Debug, errata 9): argument uruchomienia
  `-kmTunnelHostOverride 192.168.1.10` mapuje `api.kalkmate.pl` na IP komputera. W Release brak.
- Symulator `kmsim --insecure` (bez parowania, np. na Macu): aplikacja działa bez zmian — odczyt `INFO`
  po prostu nie wywoła parowania. Parowania kodem nie da się wtedy przetestować.
- Po dodaniu/usunięciu plików albo zmianie `project.yml` uruchom ponownie `xcodegen`.

### Testy

```bash
cd mobile/ios/Packages/KMProto && swift test     # protokół: wektory z Załącznika A, strumienie, sesja z emulatorem (działa też na Linuksie)
cd mobile/ios && python3 tools/check_strings.py  # każdy tekst UI ma tłumaczenie EN
xcodebuild -project KalkMate.xcodeproj -scheme KalkMate -destination 'platform=iOS Simulator,name=iPhone 16' test
```

CI: `.github/workflows/mobile-ios.yml` (macOS): `swift test`, sprawdzenie tłumaczeń, XcodeGen, build na
symulator bez podpisu, testy aplikacji, zrzuty ekranu w trybie demo (artefakt `mobile-ios-screenshots`).

> CI kończy się bez żadnego kroku, z adnotacją „The job was not acquired by Runner”? To brak wolnych
> maszyn macOS w GitHub Actions, a nie błąd kodu — uruchom workflow ponownie (*Re-run jobs*).

## Co ustawić w Apple Developer

Konto: [developer.apple.com/programs](https://developer.apple.com/programs/) → **Enroll** (99 USD/rok;
jako osoba fizyczna albo firma — dla firmy potrzebny numer D-U-N-S, sprzedawcą w App Store będzie
wtedy nazwa firmy).

1. **Team ID** — developer.apple.com → Account → Membership. Wpisz w `project.yml`
   (`DEVELOPMENT_TEAM: AB12CD34EF`) i uruchom `xcodegen` (albo wybierz zespół w Xcode: target
   **KalkMate → Signing & Capabilities**).
2. **Bundle ID**: `pl.kalkmate.app` — przy „Automatically manage signing” Xcode założy App ID sam.
   Jedyna capability: **Sign In with Apple** (`KalkMate/Resources/KalkMate.entitlements`) — przy
   automatycznym podpisie Xcode włączy ją w App ID sam (ręcznie: Certificates, Identifiers & Profiles →
   Identifiers → `pl.kalkmate.app` → zaznacz *Sign In with Apple*, „Enable as a primary App ID”).
   Dla natywnej aplikacji **nie trzeba** Service ID ani domen/return URL (to tylko dla logowania na www).
   Bluetooth w tle to `UIBackgroundModes` w Info.plist, nie entitlement; pobieranie w tle — zwykła `URLSession`.
   Zalecane (odwołanie tokenów Apple przy usuwaniu konta — wymóg App Store): Keys → **+** → *Sign in with
   Apple* (Primary App ID `pl.kalkmate.app`) → pobierz `.p8` i ustaw na serwerze `APPLE_TEAM_ID`,
   `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (patrz `website/docs/mobile-api.md`). Żeby maile dochodziły do
   adresów „Ukryj mój e-mail”: Services → *Sign in with Apple for Email Communication* → dodaj domenę
   nadawcy (kalkmate.pl) i adres(y) nadawcy z SPF/DKIM.
3. **App Store Connect** → My Apps → **+** → New App: platforma iOS, nazwa „KalkMate”, język główny
   polski, Bundle ID `pl.kalkmate.app`, SKU dowolne (np. `kalkmate-ios`).
4. **Archiwum**: w Xcode cel *Any iOS Device* → Product → **Archive** → Distribute App → App Store
   Connect → Upload. Przed każdym wysłaniem podbij `CURRENT_PROJECT_VERSION` (i `MARKETING_VERSION`
   przy nowej wersji) w `project.yml`.
5. **TestFlight** (beta, etap T7 specyfikacji): po przetworzeniu buildu dodaj testerów wewnętrznych
   (do 100 osób z zespołu) albo grupę zewnętrzną (wymaga krótkiej recenzji Beta App Review).

## Uwagi do recenzji App Store

**Opis użycia Bluetooth** (`NSBluetoothAlwaysUsageDescription`, w `{pl,en}.lproj/InfoPlist.strings`):

- PL: „KalkMate łączy się z kalkulatorem, aby wysyłać zadania przez internet telefonu, zmieniać
  ustawienia i aktualizować oprogramowanie.”
- EN: “KalkMate connects to your calculator to send tasks over your phone's internet connection,
  change its settings and update its software.”

`NSFaceIDUsageDescription` — tylko dla opcjonalnego zapamiętania kodu AI.

**Tryb tła `bluetooth-central`** — w polu *Notes* dla recenzenta wpisz uzasadnienie, np.:

> The app is a companion for the KalkMate calculator (BLE accessory). When the calculator has no
> Wi-Fi, it can send the student's task through the phone ("Internet via phone"): the calculator opens
> an end-to-end TLS connection to our server and the app only relays encrypted bytes. The calculator
> wakes the app with BLE notifications, so `bluetooth-central` is required to relay while the phone is
> locked. Without the hardware, please use the built-in demo mode: on the first screen tap
> **"Wypróbuj bez kalkulatora" / "Try without a calculator"** — it emulates a calculator inside the
> app (no Bluetooth needed) and shows every feature.

**Demo dla recenzenta**: tryb demo jest dostępny bez logowania; w trybie demo zakładka **Konto** ma
konto przykładowe (bez sieci). Konto jest opcjonalne (funkcje Bluetooth działają bez niego), ale dla
recenzji podaj w App Store Connect → *Sign-In Information* dane testowego konta (e-mail + hasło,
potwierdzony e-mail). Usunięcie konta (5.1.1(v)): Konto → Profil i logowanie → **Usuń konto**.
Tokenów AI aplikacja nie sprzedaje (3.1.1) — pokazuje tylko saldo, bez linków do płatności.
Można też dołączyć film z prawdziwym urządzeniem (App Review → *Attachment*), co przyspiesza
recenzję aplikacji akcesoriów.

**Prywatność** (zgodnie z polityką prywatności kalkmate.pl, pkt 3.21):

- App Privacy w App Store Connect: bez analityki, reklam i trackerów. Przy koncie (opcjonalnym):
  **Contact Info → Email Address**, **Contact Info → Name**, **Identifiers → User ID** — *linked to the
  user*, *not used for tracking*, cel: *App Functionality*. Plik `PrivacyInfo.xcprivacy` deklaruje to
  samo, brak śledzenia oraz powody użycia API `UserDefaults` (CA92.1) i `systemUptime` (35F9.1).
- Token sesji konta — Keychain `AfterFirstUnlockThisDeviceOnly` (bez iCloud), serwer zna tylko skrót.
- Historia, notatki i sprawdziany są tylko wyświetlane (w pamięci, na czas połączenia) — nic nie
  trafia na dysk telefonu.
- Kod AI — wyłącznie za zgodą, w Keychain `WhenUnlockedThisDeviceOnly` + `.biometryCurrentSet`
  (bez iCloud i kopii zapasowej).
- Plik firmware — `Application Support/Firmware` z wyłączoną kopią zapasową, kasowany po instalacji
  i najpóźniej po 7 dniach.
- Tunel: wbudowana lista hostów, treść nie jest logowana ani zapisywana (logi tylko: host, bajty).
- URL polityki prywatności do App Store Connect: `https://kalkmate.pl/polityka-prywatnosci`
  (EN: `https://kalkmate.pl/en/polityka-prywatnosci`).
- **Szyfrowanie eksportowe**: `ITSAppUsesNonExemptEncryption = false` — aplikacja sama nie szyfruje
  (HTTPS systemowy; bajty tunelu szyfruje kalkulator).
- Kategoria: *Education*; ocena wiekowa 4+ (brak treści generowanych przez użytkowników w aplikacji).

## Co realnie działa w tle (iOS)

| Sytuacja | Internet przez telefon | Aktualizacja |
|---|---|---|
| Aplikacja otwarta | ✅ | ✅ |
| W tle / ekran zablokowany | ✅ notyfikacja BLE budzi aplikację; `evt keepalive` co 5 s + `beginBackgroundTask` na czas tunelu | ✅ pobieranie (background `URLSession`); przesył do kalkulatora trwa, póki działa łącze BLE (iOS może wstrzymać — wznowienie od `offset`) |
| Aplikacja zabita przez system | ✅ state restoration (`CBCentralManagerOptionRestoreIdentifierKey`) wznawia aplikację przy zdarzeniu BLE | pobieranie dokończy system |
| **Wymuszone zamknięcie przez użytkownika** | ❌ iOS nie wznawia aplikacji — kalkulator czeka 20 s i kolejkuje zadanie | ❌ do ponownego otwarcia |
| Tryb niskiego zużycia energii | ✅, wolniej | ✅, wolniej |

Ponowne łączenie: `retrievePeripherals` + `connect` (połączenie oczekujące bez limitu czasu) z
`CBConnectPeripheralOptionEnableAutoReconnect` (iOS 17) — kalkulator ogłasza się bez nazwy (RPA),
iOS rozpoznaje go po IRK z bondu.

## Struktura

```
mobile/ios/
  project.yml                 XcodeGen (cele, Info.plist, tryb tła, lokalizacje)
  Packages/KMProto/           czysty Swift Package (tylko Foundation)
    Sources/KMProto/          ramki, CRC32, reasemblacja CTRL, strumienie z oknem/ACK/NAK/RST,
                              sesja RPC (KMSession), modele JSON, polityki (hosty, walidacja), SHA-256, LaTeX-lite
    Sources/KMDemo/           emulowany kalkulator (strona peryferium) — tryb demo i testy
    Tests/KMProtoTests/       wektory Załącznika A, strumienie z utratą/CRC, OTA ze wznowieniem, tunel
  KalkMate/
    App/                      start, AppModel (stan, połączenie, zdarzenia), nawigacja
    BLE/                      CoreBluetooth (BLECentral, BLEPipe), DemoDriver
    Services/                 tunel (NWConnection), aktualizacja (URLSession w tle), Keychain, sieć, powiadomienia
    Features/                 ekrany
    UI/                       motyw, komponenty, MathText
    Resources/                ikona, kolory, pl/en, PrivacyInfo.xcprivacy
  KalkMateTests/              testy aplikacji w trybie demo, zgodność formatów tłumaczeń
  tools/                      make_icon.py (ikona), check_strings.py (tłumaczenia)
```
