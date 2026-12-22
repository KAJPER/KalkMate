# KalkMate — aplikacja klienta na Androida

Aplikacja łączy się z kalkulatorem KalkMate (firmware `firmware-idf` ≥ 3.0.0) przez Bluetooth LE
według protokołu z [`docs/ble-protocol.md`](../../docs/ble-protocol.md) (v1, łącznie z erratą).

| Funkcja | Gdzie |
|---|---|
| Parowanie kodem z OLED (LESC passkey, `createBond`), ponowne łączenie (`autoConnect`) | `app/.../ble/KmLink.kt`, `ble/Scanner.kt`, `core/ConnectionManager.kt` |
| Status (bateria, wersja, Wi-Fi, konto), odblokowanie kodem AI | `ui/screens/DashboardScreen.kt` |
| Internet przez telefon — tunel TCP do `api/ca.kalkmate.pl`, `kalkmate.pl:443` (TLS end-to-end kalkulator↔serwer) | `kmproto/.../Tunnel.kt`, `core/Platform.kt` (`Network.socketFactory`) |
| Ustawienia (język, jasność, uśpienie, kamera, kanał beta, tryb BLE, wysyłka zadań), Wi-Fi | `ui/screens/SettingsScreen.kt`, `WifiScreen.kt` |
| Kod AI / klawisz panic (potwierdzenie na klawiaturze kalkulatora), sparowane telefony | `ui/screens/SecurityScreens.kt` |
| Zeszyt: historia, notatki (edycja), sprawdziany — tylko w pamięci | `ui/screens/ContentScreens.kt` |
| Konto KalkMate: logowanie, rejestracja, reset hasła, Google, zamówienia z osią przesyłki, tokeny AI, kalkulatory konta, historia, notatki, polecenia, program partnerski, usunięcie konta | `account/`, `ui/account/` |
| Wzory (`$…$`, `$$…$$`, `x^2`) — ułamki, pierwiastki, indeksy | `kmproto/.../MathLite.kt`, `ui/MathText.kt` |
| Zakładki, stosy nawigacji, odnośniki z powiadomień | `ui/AppViewModel.kt`, `ui/Root.kt`, `MainActivity.openIntent` |
| Wygląd (wspólny z iOS: [`mobile/DESIGN.md`](../DESIGN.md)) | `ui/theme/`, `ui/Common.kt` |
| Aktualizacja: bilet → pobranie (WorkManager, `Range`/`If-Range`) → OTA przez BLE ze wznawianiem | `ota/FirmwareRepository.kt`, `kmproto/.../Ota.kt`, `ui/UpdateRoute.kt` |
| Usługa pierwszoplanowa `connectedDevice` + powiadomienia z `evt solve` (bez treści) | `service/LinkService.kt` |
| Kod AI w Android Keystore z biometrią (opcjonalnie) | `security/AiCodeVault.kt` |
| Powiadomienia push z serwera (FCM): zgoda, rejestracja, kategorie, otwieranie ekranu | `push/` (niżej: „Powiadomienia push”) |
| Tryb demo (emulowany kalkulator i przykładowe konto, bez BLE i sieci) | `kmproto/.../sim/DemoCalculator.kt`, `account/DemoAccountTransport.kt` |

## Moduły

- **`:kmproto`** — czysty Kotlin/JVM (bez Androida): ramki, CRC32, fragmentacja/reasemblacja CTRL,
  strumienie (okno, ACK/NAK/RST, generacje), RPC (`KmEndpoint`), typowane API (`KalkClient`), tunel,
  instalator OTA oraz **emulowany kalkulator** (`DemoCalculator`) — ten sam kod ramek po obu stronach.
  Testy: wektory z Załącznika A, błędy CRC/luki/okno 0/timeouty, scenariusze T2 (unlock + lockout,
  ustawienia, Wi-Fi, notatki, blob historii, OTA z przerwaniem i wznowieniem, tunel do lokalnego
  serwera TCP, odrzucenie hosta spoza listy).
- **`:app`** — Android (Kotlin, Jetpack Compose, Material 3), `minSdk 26`, `targetSdk 37`,
  `applicationId pl.kalkmate.app`. Bez bibliotek BLE firm trzecich — `android.bluetooth.le` z własną kolejką GATT.

## Budowanie

### Android Studio

1. *File → Open* → katalog `mobile/android` (nie korzeń repozytorium).
2. Studio zainstaluje brakujące SDK (Platform 37.2, Build-Tools). JDK 17+ (wbudowany JBR wystarcza).
3. Konfiguracja **app** → ▶ na telefonie (USB debugging) albo emulatorze.
   Emulator nie ma Bluetooth — użyj przycisku **Wypróbuj bez kalkulatora** na ekranie startowym.

### Linia poleceń

```bash
cd mobile/android
./gradlew assembleDebug                 # app/build/outputs/apk/debug/app-debug.apk
./gradlew :kmproto:test testDebugUnitTest lint
./gradlew :app:recordRoborazziDebug     # zrzuty ekranów (tryb demo) → app/build/outputs/roborazzi/
```

`local.properties` z `sdk.dir=…` tworzy Android Studio; w CI SDK ustawia `android-actions/setup-android`.

Tryb demo z adb (tylko build debug): `adb shell am start -n pl.kalkmate.app/.MainActivity --ez demo true`.

Testy tunelu z symulatorem na PC (`tools/ble-sim`, `kmmock`) — **tylko build debug**:
`./gradlew assembleDebug -PkmDebugTunnelIp=192.168.1.50` przekierowuje połączenia tunelu do podanego IP
(biała lista hostów nadal sprawdzana; w release pole jest puste — sprawdza to CI).

## Konto i logowanie Google

- API: `website/docs/mobile-api.md` (te same trasy co iOS). Tokeny są w pamięci i w prywatnych preferencjach,
  zaszyfrowane AES-256-GCM kluczem z Android Keystore (`SessionVault`); bez kopii zapasowej i bez logów.
- Refresh token jest jednorazowy — `AccountStore` wykonuje jedno odświeżenie naraz, w zakresie życia aplikacji.
  401 po odświeżeniu = wylogowanie z komunikatem; brak sieci i błędy 5xx nie wylogowują.
- Zaczepy: `graph.account.addListener(SessionListener)` — `onSignedIn`, `onSigningOut` (token jeszcze działa),
  `onSessionInvalid`. Ekran z zewnątrz: `MainActivity.openIntent(ctx, "order" | "tokens" | "firmware", orderId)`.
- Zakupów w aplikacji nie ma i nic do nich nie odsyła (zasada jak w iOS).

Przycisk „Zaloguj się przez Google” jest ukryty, dopóki nie ma ID klienta:
1. Google Cloud Console (projekt logowania z www) → *Credentials* → klient **Android**: pakiet `pl.kalkmate.app` + SHA-1
   certyfikatu (Play App Signing i osobno klucz debug/testowy: `./gradlew signingReport`).
2. `kmGoogleWebClientId=<ID klienta typu „Web application”>` w `gradle.properties` (nie jest tajne), `-PkmGoogleWebClientId=…`
   albo zmienna `KM_GOOGLE_WEB_CLIENT_ID`. Sekretu klienta aplikacja nie potrzebuje.
3. Serwer: `GOOGLE_CLIENT_ID` (już jest) albo `GOOGLE_MOBILE_CLIENT_IDS`, gdy aplikacja używa innego klienta.

## Powiadomienia push (Firebase Cloud Messaging)

Zdarzenia i kategorie jak w iOS: zamówienia, tokeny AI, aktualizacje kalkulatora. API i format wiadomości:
[`website/docs/mobile-api.md`](../../website/docs/mobile-api.md); projekt Firebase i klucz serwera krok po kroku:
[`website/docs/fcm-push.md`](../../website/docs/fcm-push.md).

**Konfiguracja buildu** — cztery publiczne wartości z projektu Firebase, jako właściwości Gradle (`-P…`,
`~/.gradle/gradle.properties`) albo zmienne środowiskowe o tych samych nazwach:

| Nazwa | Pole w `google-services.json` |
|---|---|
| `kmFcmProjectId` | `project_info.project_id` |
| `kmFcmAppId` | `client[0].client_info.mobilesdk_app_id` |
| `kmFcmApiKey` | `client[0].api_key[0].current_key` |
| `kmFcmSenderId` | `project_info.project_number` |

```bash
./gradlew assembleDebug -PkmFcmProjectId=… -PkmFcmAppId=1:…:android:… -PkmFcmApiKey=… -PkmFcmSenderId=…
```

Pliku `google-services.json` ani wtyczki `google-services` nie używamy — `FirebaseApp` startuje ręcznie
(`push/FcmMessaging.kt`). Bez kompletu wartości build przechodzi, aplikacja działa, a ekran
Konto → Powiadomienia push pisze, że powiadomienia nie są dostępne w tej wersji.

**Prywatność** — tylko `firebase-messaging`, bez Analytics, Crashlytics i identyfikatora reklamowego
(`AD_ID` usuwany w manifeście, pilnuje tego `PushNotifierTest.manifestIsPrivate`). Auto-init i statystyki
dostarczenia FCM są wyłączone; token i identyfikator instalacji Firebase powstają dopiero po zalogowaniu
i zgodzie w aplikacji, a wylogowanie lub „Wyłącz na tym telefonie” usuwa token. Tokenów nie logujemy.
Na ekranie blokady z ukrytymi treściami widać tylko tytuł.

**Działanie** — `PushCenter` (logika, testy bez Androida) ← `PushApi`/`AccountPushHttp` (serwer z sesją konta),
`FcmMessaging` (token), `PushSyncWorker` (ponawianie bez sieci), `PushNotifier` (kanały, powiadomienie),
`PushMessage.parse` (sprawdzanie danych). Rejestracja przy każdym starcie z sesją i po zmianie tokenu.

## Instalacja APK na telefonie

1. Pobierz artefakt **mobile-android-debug-apk** z GitHub Actions (workflow `mobile-android`) albo zbuduj lokalnie.
2. Prześlij `app-debug.apk` na telefon i otwórz; zezwól na „instalowanie nieznanych aplikacji” dla przeglądarki/menedżera plików.
   Albo: `adb install -r app-debug.apk`.
3. Przy pierwszym parowaniu zezwól na „Urządzenia w pobliżu” (Android 12+) lub „Lokalizacja” (Android ≤ 11) oraz powiadomienia (13+).

Build debug jest podpisany kluczem debug — do sklepu potrzebny jest build `release` podpisany kluczem
wydania (Play App Signing). Klucza nie trzymamy w repozytorium.

## Google Play — uwagi do zgłoszenia

**Uprawnienia**
- `BLUETOOTH_SCAN` z `neverForLocation` + `BLUETOOTH_CONNECT` (Android 12+). Na Android ≤ 11 `ACCESS_FINE_LOCATION`
  (`maxSdkVersion=30`) — wymagane przez system do skanu BLE; nie ustalamy położenia. Opis w deklaracji uprawnień
  lokalizacji: „Wyszukiwanie kalkulatora KalkMate przez Bluetooth na Androidzie 11 i starszym”.
- `FOREGROUND_SERVICE_CONNECTED_DEVICE` — deklaracja typu usługi: *Connected device*; uzasadnienie: utrzymanie
  połączenia z kalkulatorem, który wysyła zadania przez internet telefonu, gdy nie ma Wi-Fi. Film z demonstracją:
  powiadomienie „Połączono z kalkulatorem” + powiadomienie z `evt solve`.
- `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` — dozwolone dla aplikacji towarzyszącej urządzeniu (companion device),
  wymaga uzasadnienia w Konsoli; jeśli Google odrzuci, usuń uprawnienie (zostaje instrukcja ręczna w „O aplikacji”).
- `POST_NOTIFICATIONS`, `USE_BIOMETRIC`, `INTERNET`, `ACCESS_NETWORK_STATE`.

**Bezpieczeństwo danych (Data safety)** — zgodnie z polityką prywatności (pkt 3.21):
- Brak reklam, analityki, Crashlytics i trackerów. Jedyna usługa Firebase to Cloud Messaging (powiadomienia push,
  dobrowolne, po zgodzie): zaznacz **Identyfikatory urządzenia lub inne** (token FCM / identyfikator instalacji Firebase)
  — cel „Funkcje aplikacji”, opcjonalne, szyfrowane w trakcie przesyłania.
- Dane z kalkulatora **nie są zbierane przez aplikację** w rozumieniu Google Play: tunel przekazuje zaszyfrowany (TLS) ruch
  kalkulatora do serwerów KalkMate — telefon nie widzi treści; historia i notatki są wyświetlane tylko w pamięci
  na czas połączenia i nie są zapisywane; edycja notatki trafia do kalkulatora (a przez niego na konto użytkownika).
- Konto (dobrowolne): aplikacja wysyła do kalkmate.pl e-mail, imię i hasło (logowanie, rejestracja) i pokazuje dane konta
  z serwera. Zadeklaruj zbieranie: *adres e-mail*, *imię* (opcjonalne), *identyfikatory użytkownika*; przy wypłacie z programu
  partnerskiego także *dane płatnicze* (IBAN, posiadacz konta). Cel: obsługa konta, bez udostępniania.
  Usunięcie konta: w aplikacji (Konto → Profil i logowanie → Usuń konto) i na kalkmate.pl.
  Zaznacz: „Dane szyfrowane w trakcie przesyłania: tak”; „Możliwość usunięcia danych”: tak.
- Na telefonie zostają: zaszyfrowana sesja konta, lista sparowanych kalkulatorów (nazwa, Device ID), opcjonalnie kod AI zaszyfrowany kluczem
  Keystore z biometrią, pobrany obraz firmware (usuwany po instalacji, najpóźniej po 7 dniach). Kopia zapasowa
  wyłączona (`allowBackup=false`, `data_extraction_rules`).

**Recenzja** — recenzent nie ma kalkulatora: w polu „Instrukcje dostępu do aplikacji” wpisz
„Na ekranie startowym naciśnij *Wypróbuj bez kalkulatora* — aplikacja połączy się z wirtualnym kalkulatorem i kontem
przykładowym; kod AI w demo: **1234**”.

## Uwagi / TODO

- **Companion Device Manager** (`associate` + `startObservingDevicePresence`, rozdz. 15.2) — jeszcze nie
  zaimplementowany; parowanie przez własny skan z filtrem UUID. TODO(hw): sprawdzić z RPA kalkulatora.
- Sign in with Apple na Androidzie — brak: serwer przyjmuje tokeny aplikacji iOS; Android wymaga Services ID w Apple
  Developer i powrotu przez stronę www. Konto założone przez Apple działa po ustawieniu hasła („Nie pamiętam hasła”).
- Tryb `--insecure` symulatora (flaga `KM_ALLOW_INSECURE_SIM`) nie jest obsługiwany — aplikacja wymaga parowania.
- TODO(hw): przepustowość, odsetek błędów 133, zachowanie powiadomienia z kodem parowania u producentów (T2: Android 9/12/14, Samsung, Pixel, Xiaomi).
