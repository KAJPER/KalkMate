# KalkMate Admin — iPhone (SwiftUI)

Natywna aplikacja admina sklepu KalkMate na iPhone'a: pulpit, kolejka realizacji,
zamówienia, szczegóły zamówienia (status, przesyłka, etykieta, notatki) i
powiadomienia push. Odpowiednik aplikacji desktop `tools/kalkmate-admin-rs`,
korzysta z tego samego API (`/api/admin/*`).

- iOS 17+, Swift 5.9+ (sprawdzanie współbieżności jak w Swift 6), SwiftUI + `@Observable`
- bez zewnętrznych zależności
- projekt Xcode generowany przez [XcodeGen](https://github.com/yonaskolb/XcodeGen) z `project.yml`
  (`KalkMateAdmin.xcodeproj` nie jest w repo)

## Uruchomienie

```bash
brew install xcodegen
cd ios
xcodegen            # tworzy KalkMateAdmin.xcodeproj
open KalkMateAdmin.xcodeproj
```

Po każdej zmianie `project.yml` albo dodaniu/usunięciu plików uruchom `xcodegen` ponownie.

### Podpisywanie i iPhone

1. **Team ID** — wpisz go w `project.yml` (`DEVELOPMENT_TEAM: AB12CD34EF`, znajdziesz go na
   developer.apple.com → Account → Membership) i uruchom `xcodegen`. Albo w Xcode:
   target **KalkMateAdmin → Signing & Capabilities → Team** (zmiana przepadnie po `xcodegen`).
2. **Bundle ID**: `pl.kalkmate.admin` (Xcode z „Automatically manage signing” sam założy App ID).
3. **Push Notifications** — capability jest już w entitlements (`aps-environment`). Jeśli Xcode
   pokaże błąd profilu, w Signing & Capabilities kliknij „+ Capability → Push Notifications”
   (albo włącz Push Notifications dla App ID `pl.kalkmate.admin` na developer.apple.com).
4. Podłącz iPhone'a, wybierz go jako cel, **Run** (⌘R). Pierwszy raz: na telefonie
   Ustawienia → Ogólne → VPN i urządzenia → zaufaj certyfikatowi dewelopera
   oraz włącz Ustawienia → Prywatność → Tryb dewelopera.
5. Na ekranie logowania: adres serwera (domyślnie `https://kalkmate.pl`) i 6-cyfrowy kod z
   Google Authenticator (jak w panelu WWW). Moderator — przełącznik „Loguję się jako moderator”.
   Jeśli serwer ma ustawione `ADMIN_PASSWORD_HASH`, aplikacja poprosi też o hasło.

### Powiadomienia push (APNs)

- Serwer: klucz APNs (.p8) i konfiguracja — patrz `website/docs/apns-push.md`.
- Build z Xcode (Debug) rejestruje się jako `env: "sandbox"`, wydanie / TestFlight (Release)
  jako `"production"` — serwer wysyła na właściwy host APNs.
- Ustawienia → Powiadomienia: zgoda, typy powiadomień, „Wyślij testowe powiadomienie”.
- Kliknięcie powiadomienia z `orderId` otwiera szczegóły zamówienia; `view: "to_ship"` —
  zakładkę Realizacja. Licznik na ikonie: `aps.badge` z payloadu, a po wczytaniu Realizacji —
  liczba zamówień w kolejce.

### TestFlight (opcjonalnie)

Product → Archive → Distribute App → App Store Connect. Wymaga aplikacji założonej w
App Store Connect z Bundle ID `pl.kalkmate.admin`. Przed każdym wysłaniem podbij
`CURRENT_PROJECT_VERSION` (i `MARKETING_VERSION` przy nowej wersji) w `project.yml`.

## Struktura

```
ios/
  project.yml                     konfiguracja XcodeGen (cele, Info.plist, entitlements)
  KalkMateAdmin/
    App/          wejście aplikacji, nawigacja, blokada Face ID, AppDelegate + push
    Core/         APIClient (sesja w Keychain), JSON (tolerancyjny dekoder), błędy, formatowanie
    Models/       zamówienia, pulpit, płatności, akcje (status, etykieta, nadanie InPost)
    UI/           wspólne komponenty (odznaki, kafelki, toast, podgląd PDF)
    Features/     ekrany: Login, Dashboard (Pulpit), Fulfillment (Realizacja), Orders,
                  OrderDetail, Settings
    Resources/    Assets.xcassets (ikona, kolor akcentu)
  KalkMateAdminTests/             testy dekodowania odpowiedzi API i formatowania
```

## API

| Ekran | Endpoint |
|-------|----------|
| Logowanie | `POST /api/admin/auth` `{token, password?, username?}` → ciasteczko `admin_session` (Keychain), `DELETE` = wyloguj |
| Pulpit | `GET /api/admin/mobile/summary`, `GET /api/admin/conversion/payments?days=7\|30\|90` |
| Realizacja | `GET /api/admin/orders?view=to_ship&sort=oldest`, `PATCH /api/admin/orders/{id}` |
| Zamówienia | `GET /api/admin/orders?view=&q=&limit=&offset=` |
| Szczegóły | `GET/PATCH /api/admin/orders/{id}`, `POST …/tracking-sync`, `POST …/basecourier`, `GET …/basecourier/label` |
| Push | `POST/PATCH/DELETE /api/admin/push/register`, `POST /api/admin/push/test` |

Z telefonu nadasz tylko **InPost Paczkomat** (krajowe, opłacone, z wybranym paczkomatem) —
po potwierdzeniu, bo nadanie jest płatne. Kurier i wysyłki zagraniczne (wybór przewoźnika,
dane celne) — w aplikacji desktop.

## Tryb demo (bez serwera)

Argument uruchomienia `-demo` (Xcode: Product → Scheme → Edit Scheme → Run → Arguments)
podmienia API na przykładowe dane (`Core/Demo.swift`), bez logowania i Face ID.
`-demoScreen pulpit|realizacja|zamowienia|szczegoly|szczegoly-realizacja|ustawienia|logowanie`
otwiera wskazany ekran. Bez `-demo` aplikacja zawsze łączy się z prawdziwym serwerem.

## CI

`.github/workflows/ios.yml` (macOS): `xcodegen` → build na symulator bez podpisu → testy
jednostkowe → zrzuty ekranu w trybie demo (artefakt `screenshots` w zakładce Actions —
można obejrzeć aplikację bez Maca). Uruchamia się przy zmianach w `ios/**`.

Lokalnie:

```bash
cd ios && xcodegen
xcodebuild -scheme KalkMateAdmin -destination 'platform=iOS Simulator,name=iPhone 16' test
```

> CI kończy się bez żadnego kroku, z adnotacją „The job was not acquired by Runner”? To brak wolnych
> maszyn macOS w GitHub Actions, a nie błąd kodu — uruchom workflow ponownie (*Re-run jobs*).
