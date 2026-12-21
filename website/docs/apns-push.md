# Powiadomienia push (APNs) — aplikacja admina na iPhone

Serwer wysyła powiadomienia bezpośrednio do Apple Push Notification service
(HTTP/2 + token JWT ES256), bez Firebase i bez zewnętrznych bibliotek.
Kod: `src/lib/apns.ts` (transport), `src/lib/adminPush.ts` (urządzenia,
zdarzenia, idempotencja), API `src/app/api/admin/push/*`.

## 1. Klucz APNs (.p8) w Apple Developer

1. https://developer.apple.com/account → **Certificates, Identifiers & Profiles**.
2. **Identifiers** → App ID aplikacji (`pl.kalkmate.admin`, albo inny bundle id
   z projektu Xcode) → zaznacz capability **Push Notifications** → Save.
3. **Keys** → **+** → nazwa np. „KalkMate APNs” → zaznacz
   **Apple Push Notifications service (APNs)** → Configure: środowisko
   **Sandbox & Production**, (opcjonalnie: ogranicz do swojego Team) → Continue → Register.
4. **Download** — plik `AuthKey_XXXXXXXXXX.p8`. Da się go pobrać **tylko raz**:
   zapisz go w menedżerze haseł. Zgubiony klucz → revoke i nowy klucz.
5. Zanotuj **Key ID** (10 znaków, widać na stronie klucza i w nazwie pliku)
   oraz **Team ID** (Membership details / prawy górny róg portalu).

Jeden klucz .p8 obsługuje wszystkie aplikacje zespołu i oba środowiska — nie
wygasa (w przeciwieństwie do certyfikatów .p12).

W Xcode: target aplikacji → **Signing & Capabilities** → **+ Capability** →
**Push Notifications** (dodaje `aps-environment` do entitlements).

## 2. Zmienne środowiskowe na serwerze

W `.env` strony (VPS), potem restart usługi (`systemctl restart …`):

```bash
# Klucz: sciezka do pliku (zalecane) ...
APNS_KEY_PATH=/home/ubuntu/kalkulator/secrets/AuthKey_ABC123DEFG.p8
# ... albo tresc PEM w jednej linii ze znakami \n:
# APNS_KEY="-----BEGIN PRIVATE KEY-----\nMIGT...\n-----END PRIVATE KEY-----"
APNS_KEY_ID=ABC123DEFG
APNS_TEAM_ID=TEAM123456
APNS_BUNDLE_ID=pl.kalkmate.admin   # domyslnie pl.kalkmate.admin
# APNS_CUSTOMER_BUNDLE_ID=pl.kalkmate.app  # aplikacja klienta (mobile/ios), domyslnie pl.kalkmate.app — ten sam klucz
APNS_ENV=production                # sandbox | production (domyslne dla urzadzen bez wlasnego env)
```

Plik .p8: `chmod 600`, właściciel = użytkownik usługi, poza katalogiem repo.

Bez kompletu zmiennych push jest wyłączony (jeden wpis `[apns] … powiadomienia
push wylaczone` w logu), a reszta strony działa normalnie. Sprawdzenie:
`GET /api/admin/push/register` → `configured: true`.

## 3. Sandbox vs production

Token urządzenia jest związany ze środowiskiem, w którym aplikacja została
podpisana — wysłanie go do złego hosta kończy się `400 BadDeviceToken`
(serwer wtedy **usuwa** token).

| Jak zainstalowana aplikacja | Środowisko | Host APNs |
|---|---|---|
| Run z Xcode (profil Development) | `sandbox` | api.sandbox.push.apple.com |
| TestFlight, App Store, Ad Hoc | `production` | api.push.apple.com |

Dlatego aplikacja przy rejestracji wysyła swoje `env` (w buildzie Debug
`sandbox`, w Release `production`) i serwer wybiera host **per urządzenie**.
`APNS_ENV` jest tylko wartością domyślną, gdy aplikacja go nie poda.

## 4. API dla aplikacji

Wszystkie wymagają cookie `admin_session` (logowanie `POST /api/admin/auth`)
i działają na urządzeniach zalogowanej osoby (właściciel albo moderator).

| Metoda | Ścieżka | Body / wynik |
|---|---|---|
| POST | `/api/admin/push/register` | `{token, label?, env?, events?}` — rejestracja (wołać przy każdym starcie; bez `events` zostają dotychczasowe ustawienia, nowy telefon = wszystko włączone) |
| GET | `/api/admin/push/register` | `{configured, defaultEnv, eventTypes:[{type,label}], devices:[…]}` |
| PATCH | `/api/admin/push/register` | `{token, events:[…]}` — włącz/wyłącz typy |
| DELETE | `/api/admin/push/register` | `{token}` albo `?token=` — wylogowanie / wyłączenie pushy |
| POST | `/api/admin/push/test` | test na wszystkie telefony zalogowanej osoby → `{sent, failed, removed}` (503 bez konfiguracji) |
| GET | `/api/admin/mobile/summary` | ekran główny: sprzedaż dziś/7/30 dni (grosze, PLN i EUR osobno), kolejka realizacji wg statusów + 5 najstarszych, nieopłacone, konwersja start→paid 7 dni, odzyskane przez przypomnienia 30 dni |

Token: hex z `didRegisterForRemoteNotificationsWithDeviceToken`
(`deviceToken.map { String(format: "%02x", $0) }.joined()`).

## 5. Zdarzenia i payload

| `type` | Kiedy | Przykład |
|---|---|---|
| `order_paid` | zamówienie opłacone (P24: `settleP24OrderPayment`, Stripe: webhook `payment_intent.succeeded`) | „Nowe zamówienie” / „KM-… · 699 zł · Jan K. · Paczkomat” |
| `payment_recovered` | jw., ale po przypomnieniu o porzuconej płatności (P24 `PaymentReminder`, Stripe `AbandonedCheckout`) — urządzenie bez tego typu dostaje zwykłe `order_paid` | „Odzyskana płatność” |
| `order_stuck` | opłacone, niewysłane > 3 dni; raz dziennie od 08:00 z crona `/api/cron/tracking` | „3 zamówienia czekają > 3 dni” |
| `shipment_problem` | nowa flaga zwrotu/problemu (InPost / Base Courier) | „Problem z przesyłką KM-…” |
| `support_message` | wiadomość w czacie na stronie: pierwsza w rozmowie albo pierwsza po przeczytaniu przez admina | „Czat: klient@…” |

```json
{
  "aps": { "alert": { "title": "Nowe zamówienie", "body": "KM-… · 699 zł · Jan K. · Paczkomat" },
           "sound": "default", "badge": 4, "thread-id": "order_paid" },
  "type": "order_paid",
  "orderId": "…"
}
```

`badge` = liczba zamówień do realizacji (opłacone + unfulfilled/in_progress/packing).
`order_stuck` ma `view: "to_ship"` i `count`, `support_message` — `chatId`.
Każde zdarzenie ma klucz idempotencji w tabeli `AdminPushEvent` (powtórzony
webhook / kolejny przebieg crona nie wyśle drugi raz). Moderator dostaje tylko
typy ze swoich sekcji (zamówienia: `orders`/`dashboard`, czat: `support`).

Poczta (IMAP, `/admin/mailbox`) nie ma serwerowego miejsca zapisu nowych
wiadomości — skrzynka jest czytana na żądanie, więc pushy o mailach brak.

## 6. Diagnostyka

- `403 InvalidProviderToken` — zły Key ID / Team ID / klucz albo klucz odwołany.
- `400 DeviceTokenNotForTopic` — `APNS_BUNDLE_ID` ≠ bundle id aplikacji (token usuwany).
- `400 BadDeviceToken` — token z innego środowiska (sandbox/production) — token usuwany,
  aplikacja zarejestruje się ponownie przy starcie.
- `410 Unregistered` — aplikacja odinstalowana / wyłączone powiadomienia — token usuwany.
- JWT jest odświeżany co 50 min (Apple: nie częściej niż co 20, nie rzadziej niż co 60).
