# API aplikacji mobilnej (`/api/mobile/**`)

Konto KalkMate w aplikacji iOS (`mobile/ios`, bundle `pl.kalkmate.app`). Osobna
powierzchnia API z tokenem **Bearer** (zamiast cookie NextAuth z www). Logika i
reguły są wspólne z panelem www (`/panel`, `/api/user/**`) — te same funkcje w `src/lib`.

Dlaczego osobne trasy, a nie Bearer w `/api/user/**`: jawna lista tego, co może
aplikacja (np. bez zmiany e-maila/hasła, eksportu, ustawień AI), stałe kształty
odpowiedzi pod klienta Swift i brak ryzyka pomylenia trybu cookie/Bearer w
istniejących trasach.

## Sesje i tokeny (`src/lib/mobileSession.ts`)

| Token | Format | Ważność | Gdzie |
|---|---|---|---|
| access | `kma_` + 43 znaki base64url (32 losowe bajty) | 1 h | `Authorization: Bearer kma_…` |
| refresh | `kmr_` + 43 znaki | 60 dni, **jednorazowy** (rotacja) | tylko `POST /api/mobile/auth/refresh` |

- W bazie tylko `sha256` tokenów — tabela `MobileSession` (raw SQL, tworzona leniwie).
- Każda sesja pamięta `User.sessionVersion` z chwili wydania. Reset/zmiana hasła
  i usunięcie konta podbijają `sessionVersion` (`lib/auth.ts`) → tokeny aplikacji
  przestają działać razem z sesjami www.
- Ponowne użycie wymienionego refresh tokenu (kradzież) = usunięcie całej sesji.
  Wyjątek na zgubioną odpowiedź: **bezpośrednio poprzedni** refresh token przez **60 s** od rotacji
  zwraca tę samą, wydaną już parę (`REFRESH_REPLAY_MS`). Powtórka nie przedłuża okna; starszy token nie
  działa; wylogowanie i zmiana hasła zamykają okno. Równoległe odświeżenia dostają tę samą parę.
- Maks. 20 sesji na konto (najstarsze wypadają), wygasłe są sprzątane przy logowaniu.
- Aplikacja trzyma tokeny w Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, bez iCloud).

Błąd uwierzytelnienia: `401 {"ok":false,"code":"unauthorized"}` + `WWW-Authenticate: Bearer …`.
Klient wtedy raz próbuje `refresh`; gdy to też zwróci 401 — wylogowuje.
Wszystkie odpowiedzi mają `Cache-Control: no-store`.

## Logowanie i konto

| Metoda | Ścieżka | Body | Odpowiedź / uwagi |
|---|---|---|---|
| POST | `/api/mobile/auth/login` | `{email, password, deviceName?}` | `{ok, accessToken, refreshToken, tokenType, expiresIn, refreshExpiresIn, user}`. Reguły jak www (`checkPasswordLogin`): limit 30/IP i 10/e-mail na 15 min (429 + `Retry-After`), `401 code:"invalid"`, `403 code:"email_not_verified"` |
| POST | `/api/mobile/auth/apple` | `{identityToken, nonce, authorizationCode?, fullName?, deviceName?}` | jak login + `created`; `503 code:"unavailable"`, gdy nie da się pobrać kluczy Apple (ponów później). Patrz niżej |
| POST | `/api/mobile/auth/google` | `{idToken, nonce, deviceName?}` | jak login + `created`; `503 code:"not_configured"`, gdy serwer nie ma ID klienta Google. Patrz niżej |
| POST | `/api/mobile/auth/refresh` | `{refreshToken}` | nowa para tokenów; ponowienie w 60 s (zgubiona odpowiedź) zwraca tę samą parę; `401 code:"invalid_refresh"` |
| POST | `/api/mobile/auth/logout` | `{refreshToken?}` (+ Bearer) | zawsze 200; `refreshToken` może być też tym sprzed ostatniej rotacji |
| POST | `/api/mobile/auth/register` | `{email, password, name?, marketingConsent?}` | **ten sam handler co `/api/auth/register`** (201, neutralna odpowiedź, mail z linkiem potwierdzającym) |
| POST | `/api/mobile/auth/forgot-password` | `{email}` | handler z `/api/auth/forgot-password` (link resetu mailem → strona www) |
| POST | `/api/mobile/auth/resend-verification` | `{email}` | handler z `/api/auth/resend-verification` |
| GET | `/api/mobile/me` | — | `{user: {id, email, name, emailVerified, createdAt, hasPassword, providers[], privateRelayEmail, tokenBalance, isAffiliate, deviceCount}}` |
| PATCH | `/api/mobile/me` | `{name}` | zmiana imienia (max 100 znaków) |
| DELETE | `/api/mobile/account` | `{password}` albo `{confirm:"USUŃ KONTO"}` (konta bez hasła) | **usunięcie konta z aplikacji** (App Store 5.1.1(v)) — ten sam zakres co panel www (`deleteUserAccount`): konto, notatki, sprawdziany, rozmowy, historia z kalkulatora, zgody, sesje aplikacji; zamówienia zostają (obowiązek księgowy), odpięte od konta; odwołanie tokenów Apple |

### Sign in with Apple (`src/lib/appleSignIn.ts`)

1. Aplikacja generuje losowy `nonce`, wysyła do Apple `sha256(nonce)`, a do nas surowy `nonce` + `identityToken`.
2. Serwer weryfikuje podpis RS256 kluczem z JWKS `https://appleid.apple.com/auth/keys`
   (cache 6 h, odświeżany przy nieznanym `kid`), `iss`, `aud` ∈ `APPLE_CLIENT_IDS`
   (domyślnie `pl.kalkmate.app`), `exp`/`iat` (±120 s), `nonce` (w tokenie musi być **skrót**
   SHA-256 przysłanej wartości). Każde zapytanie do Apple ma limit 5 s.
3. Konto: najpierw powiązanie `Account(provider="apple", providerAccountId=sub)`.
   Gdy brak — po e-mailu, **tylko gdy Apple potwierdza adres** (`email_verified`).
   Niepotwierdzone konto z hasłem: hasło kasowane przed powiązaniem (jak przy Google).
   Nowe konto: e-mail potwierdzony, saldo startowe tokenów, podpięcie zamówień gościa.
   Wielkość liter w zapisanym adresie nie ma znaczenia; gdy pasuje kilka kont: najpierw potwierdzone,
   potem zapisane małymi literami, potem najstarsze.
4. „Ukryj mój e-mail” (`…@privaterelay.appleid.com`): konto na adres przekaźnikowy
   (`user.privateRelayEmail = true`). Żeby maile do takich kont dochodziły, domena
   nadawcy musi być zarejestrowana w Apple Developer → Certificates, Identifiers &
   Profiles → Services → **Sign in with Apple for Email Communication**.
5. Opcjonalnie (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`): wymiana
   `authorizationCode` na refresh token Apple (zapis w `Account.refresh_token`)
   i **odwołanie go przy usuwaniu konta** (`/auth/revoke`) — także przy usuwaniu z panelu www/admina.

### Logowanie Google w aplikacji Android (`src/lib/googleSignIn.ts`)

1. Aplikacja (Credential Manager) generuje losowy `nonce`, do Google wysyła `sha256(nonce)` (hex),
   a do nas surowy `nonce` + `idToken`. Token bez zgodnego nonce jest odrzucany.
2. Serwer weryfikuje podpis RS256 kluczem z JWKS `https://www.googleapis.com/oauth2/v3/certs`
   (cache 6 h, odświeżany przy nieznanym `kid`). Gdy pobranie kluczy się nie uda (serwer
   produkcyjny nie ma wyjścia do `www.googleapis.com`), podpis sprawdza Google:
   `https://oauth2.googleapis.com/tokeninfo?id_token=…`. Nieznany klucz lub zły podpis nigdy
   nie przechodzi do tej drugiej drogi.
3. W obu przypadkach sprawdzamy sami: `iss`, `aud` ∈ `GOOGLE_MOBILE_CLIENT_IDS`
   (domyślnie `GOOGLE_CLIENT_ID`), `exp`/`iat` (±120 s), `nonce`, `email_verified`.
4. Konto: te same reguły co Apple i www (`src/lib/oauthLink.ts`).

Konfiguracja w Google Cloud Console (ten sam projekt co logowanie na www):
- klient typu **Aplikacja internetowa** — jego ID to `GOOGLE_CLIENT_ID` na serwerze i
  `kmGoogleWebClientId` w `mobile/android/gradle.properties` (ID klienta nie jest tajne);
- klient typu **Android** z nazwą pakietu `pl.kalkmate.app` i odciskiem SHA-1 certyfikatu,
  którym podpisana jest aplikacja (osobno dla klucza Google Play App Signing i dla wersji
  testowych). Jego ID nigdzie nie wpisujemy — bez niego Google nie wyda tokenu aplikacji.

Sekret klienta (`GOOGLE_CLIENT_SECRET`) nie jest potrzebny aplikacji i nie może trafić do repo.

## Dane konta (Bearer)

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/api/mobile/orders` | zamówienia konta (i złożone bez konta na ten e-mail): kwota, sztuki, dostawa, `tracking {number, carrier, url}`, `stage` + `steps[]` (`placed → paid → packing → shipped → delivered`, albo `stage:"cancelled"`). Bez notatek admina / ID płatności |
| GET | `/api/mobile/devices` | kalkulatory przypisane do konta (bez kodu AI/tokenów urządzenia) + licencja |
| POST | `/api/mobile/devices` | `{deviceId, unlockCode}` — przypisanie kodem AI (te same limity i blokady co www, `lib/userDevices.ts`). Na **inne** konto kalkulator przechodzi najwyżej raz na 30 dni (pierwsza zmiana od razu, powrót na ostatnie konto zawsze — `lib/deviceSwitch.ts`); po poprawnym kodzie: 409 `{code:"device_switch_locked", availableAt: ISO, error}` — `error` po polsku, aplikacja w innym języku buduje własny tekst z `availableAt` |
| DELETE | `/api/mobile/devices?deviceId=` | odpięcie od konta |
| GET | `/api/mobile/tokens` | `balance`, `estimatedTasks`, `credits[]` (`license`/`topup`/`affiliate`), `referralTokens`, `usage[]` (liczba rozwiązań dziennie, 30 dni). **Tylko odczyt** — aplikacja iOS nie sprzedaje tokenów i nie linkuje do płatności (App Store 3.1.1) |
| GET | `/api/mobile/solves?limit=30&before=ISO` | historia rozwiązań z kalkulatora zapisana na koncie (`question`/`answer` z LaTeX-em), stronicowanie `nextBefore`; `mode` = `text`/`image`, `photo` = nazwa pliku zdjęcia zadania albo `null` |
| GET | `/api/mobile/captures/<photo>` | zdjęcie zadania (JPEG) — tylko z własnego konta, inaczej 404 |
| GET | `/api/mobile/notes` | notatki z konta |
| GET | `/api/mobile/tests` | sprawdziany z konta |
| GET | `/api/mobile/referral` | „Poleć znajomemu”: kod (po pierwszym opłaconym zamówieniu), `shareUrl`, statystyki, zasady |
| GET | `/api/mobile/affiliate` | program partnerski — kształt jak `/api/user/affiliate` (`lib/affiliatePanel.ts`) |
| POST | `/api/mobile/affiliate/redeem` | `{kind:"tokens"|"cash", amountCents, iban?, holder?, adult?}` — jak www |
| GET | `/api/mobile/notifications` | `{marketing, marketingConsentedAt, affiliateSummaries}` (`null` = nie partner) |
| POST | `/api/mobile/notifications` | `{marketing?: bool, affiliateSummaries?: bool}` |

## Powiadomienia push (Bearer) — `src/lib/customerPush.ts`

Aplikacja prosi o zgodę na powiadomienia **dopiero po zalogowaniu** (albo przyciskiem w
Konto → Powiadomienia push), potem rejestruje token przy każdym starcie z sesją.
iOS: token APNs (`src/lib/apns.ts`). Android: token rejestracji Firebase Cloud Messaging
(`src/lib/fcm.ts`, konfiguracja: `docs/fcm-push.md`) — także po `onNewToken`.

| Metoda | Ścieżka | Body | Odpowiedź / uwagi |
|---|---|---|---|
| POST | `/api/mobile/push/device` | `{token, platform?: "ios"\|"android", env?: "sandbox"\|"production", bundle?, lang?: "pl"\|"en", prefs?}` | `{ok, configured, device: {token, platform, env, lang, prefs, createdAt, lastSeenAt}}`. `platform` domyślnie `ios`; inna wartość → 400 `bad_platform`. Token iOS = hex z APNs (64–200 znaków); Android = token FCM (32–4096 znaków `A–Z a–z 0–9 _ : . -`, **wielkość liter ma znaczenie**; `env` i `bundle` ignorowane). `configured` = czy działa dostawca tej platformy. Telefon wiązany z **sesją** aplikacji (`MobileSession.id`). Bez `prefs` zostają dotychczasowe ustawienia; ten sam token na innym koncie przechodzi na nie z ustawieniami domyślnymi |
| DELETE | `/api/mobile/push/device` | `{token}` albo `?token=` | `{ok, removed}` — aplikacja woła przed wylogowaniem |
| GET | `/api/mobile/push/prefs?token=&platform=` | — | `{ok, configured, registered, categories: ["orders","tokens","firmware"], prefs: {orders, tokens, firmware}}`; `configured` wg platformy telefonu z `token`, a gdy nie jest zarejestrowany — wg `platform` (domyślnie `ios`) |
| PUT | `/api/mobile/push/prefs` | `{token?, prefs: {orders?, tokens?, firmware?}}` | `{ok, prefs}`; z tokenem — ten telefon (404 `not_registered`, gdy nie jest na koncie), bez — wszystkie telefony konta |
| POST | `/api/mobile/push/test` | `{token}` | `{ok, sent, failed, removed, skipped?}` — testowe powiadomienie na ten telefon (5 / 15 min) |

Wysyłka tylko na telefony z **ważną sesją** (wiersz `MobileSession`, zgodny `sessionVersion`,
refresh nie wygasł): wylogowanie (`/auth/logout`) i usunięcie konta kasują telefony od razu, zmiana
hasła wstrzymuje wysyłkę. Odpowiedź APNs 410 / `BadDeviceToken` / `DeviceTokenNotForTopic` usuwa token.
FCM: token usuwa tylko `UNREGISTERED` albo `INVALID_ARGUMENT` dotyczący tokenu. DELETE, prefs i test
przyjmują token obu platform (w adresie: URL-encode, token FCM zawiera `:`).
Każde zdarzenie wysyłane najwyżej raz na platformę (tabela `CustomerPushEvent`, klucz
`userId:typ:refKey`, dla Androida z końcówką `:android`). Platforma bez skonfigurowanego dostawcy jest
pomijana bez zapisu zdarzenia i nie wstrzymuje drugiej.
Gdy żaden telefon na pewno nie dostał powiadomienia z przyczyn chwilowych (brak połączenia z APNs/FCM,
429, 503, odrzucony token dostawcy), wpis zdarzenia jest zwalniany i następne wywołanie spróbuje
ponownie. Wynik niepewny (timeout, zerwanie po połączeniu) nie jest ponawiany — lepiej zgubić niż zdublować.
Teksty po polsku albo angielsku wg języka aplikacji (`lang`), bez niego wg `UserLanguage` konta.

Payload iOS: `aps.alert {title, body}`, `aps.thread-id` = kategoria, `type`, `category`, `screen`
(`order` / `tokens` / `firmware`) i np. `orderId`, `version`. Kliknięcie: `order` → szczegóły
zamówienia, `tokens` → Tokeny AI, `firmware` → Aktualizacja kalkulatora.

Android (FCM HTTP v1) — wiadomość **tylko z danymi** (bez `notification`), powiadomienie buduje aplikacja.
Te same pola co w iOS, wszystkie wartości to teksty:

```json
{ "message": { "token": "…",
  "data": { "type": "order_shipped", "category": "orders", "title": "Paczka w drodze 📦", "body": "…",
            "orderId": "…", "screen": "order" },
  "android": { "priority": "HIGH", "ttl": "259200s", "collapse_key": "order_…" } } }
```

| Kategoria | `priority` | `ttl` | `collapse_key` |
|---|---|---|---|
| `orders` (i `type: "test"`) | HIGH | 3 dni | `order_<orderId>` (test: `test`) |
| `tokens` | NORMAL | 1 dzień | `tokens` |
| `firmware` | NORMAL | 7 dni | `firmware` |

| Kategoria | `type` | Kiedy (hook) |
|---|---|---|
| `orders` | `order_paid` | opłacenie: `settleP24OrderPayment` (`lib/paymentReminders.ts`), webhook Stripe |
| `orders` | `order_shipped` | `applyFulfillmentStatus` → `shipped` (panel admina, śledzenie InPost / Base Courier); z przewoźnikiem i numerem |
| `orders` | `order_pickup_ready` / `order_delivered` | `applyFulfillmentStatus` → `fulfilled` (Paczkomat: InPost `ready_to_pickup`/`delivered`; kurier: dostarczone) |
| `tokens` | `tokens_credited` | doładowanie tokenów (webhooki P24 i Stripe, raz na płatność) |
| `tokens` | `tokens_low` | saldo spadło poniżej 32 000 (≈10 zadań) po rozwiązaniu zadania (`/api/device/solve`), najwyżej raz dziennie |
| `firmware` | `firmware_available` | cron `/api/cron/tracking`: kalkulator na kanale stabilnym starszy niż `FIRMWARE_LATEST_VERSION`, widziany w 180 dniach; raz na wersję, 10:00–20:00 (Warszawa) |

Zamówienie należy do konta przez `Order.userId` albo ten sam e-mail (jak `/api/mobile/orders`).
Błąd wysyłki nigdy nie psuje płatności/webhooka/crona (`pushInBackground`).

## Konfiguracja serwera (env)

| Zmienna | Wymagana | Opis |
|---|---|---|
| `APPLE_CLIENT_IDS` | nie | dozwolone `aud` tokenów Apple, po przecinku; domyślnie `pl.kalkmate.app` |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | zalecane | klucz „Sign in with Apple” (.p8, PEM; `\n` dozwolone) — odwołanie tokenów Apple przy usuwaniu konta |
| `GOOGLE_MOBILE_CLIENT_IDS` | nie | dozwolone `aud` tokenów Google z aplikacji Android, po przecinku; domyślnie `GOOGLE_CLIENT_ID` |
| `APNS_KEY` albo `APNS_KEY_PATH`, `APNS_KEY_ID`, `APNS_TEAM_ID` | do pushy | ten sam klucz APNs (.p8) co aplikacja admina — klucz jest per zespół (`docs/apns-push.md`); bez nich powiadomienia są wyłączone, reszta działa |
| `APNS_CUSTOMER_BUNDLE_ID` | nie | `apns-topic` aplikacji klienta, domyślnie `pl.kalkmate.app` (admin: `APNS_BUNDLE_ID`, domyślnie `pl.kalkmate.admin`) |
| `APNS_ENV` | nie | domyślne środowisko dla telefonów, które go nie podały (aplikacja wysyła `env`: Debug = `sandbox`, TestFlight/App Store = `production`) |
| `FCM_SERVICE_ACCOUNT_PATH` albo `FCM_SERVICE_ACCOUNT` | do pushy na Androida | klucz konta usługi Firebase: ścieżka do pliku JSON albo jego treść (JSON / base64) — **sekret**, `docs/fcm-push.md`; bez niego Android nie dostaje powiadomień, reszta działa |

W Apple Developer App ID `pl.kalkmate.app` musi mieć włączoną capability **Push Notifications**.

Serwer musi mieć wyjście HTTPS do `appleid.apple.com` (JWKS, opcjonalnie token/revoke),
`oauth2.googleapis.com` lub `www.googleapis.com` (logowanie Google), a do pushy na Androida —
do `oauth2.googleapis.com` i `fcm.googleapis.com`.

## Testy

`cd website && TMPDIR=/home/user/.tmpx npx vitest run tests/mobile-*.test.ts tests/customer-push*.test.ts`
