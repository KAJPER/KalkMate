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
- Maks. 20 sesji na konto (najstarsze wypadają), wygasłe są sprzątane przy logowaniu.
- Aplikacja trzyma tokeny w Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, bez iCloud).

Błąd uwierzytelnienia: `401 {"ok":false,"code":"unauthorized"}` + `WWW-Authenticate: Bearer …`.
Klient wtedy raz próbuje `refresh`; gdy to też zwróci 401 — wylogowuje.
Wszystkie odpowiedzi mają `Cache-Control: no-store`.

## Logowanie i konto

| Metoda | Ścieżka | Body | Odpowiedź / uwagi |
|---|---|---|---|
| POST | `/api/mobile/auth/login` | `{email, password, deviceName?}` | `{ok, accessToken, refreshToken, tokenType, expiresIn, refreshExpiresIn, user}`. Reguły jak www (`checkPasswordLogin`): limit 30/IP i 10/e-mail na 15 min (429 + `Retry-After`), `401 code:"invalid"`, `403 code:"email_not_verified"` |
| POST | `/api/mobile/auth/apple` | `{identityToken, nonce, authorizationCode?, fullName?, deviceName?}` | jak login + `created`. Patrz niżej |
| POST | `/api/mobile/auth/refresh` | `{refreshToken}` | nowa para tokenów; `401 code:"invalid_refresh"` |
| POST | `/api/mobile/auth/logout` | `{refreshToken?}` (+ Bearer) | zawsze 200 |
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
   (domyślnie `pl.kalkmate.app`), `exp`/`iat` (±120 s), `nonce`.
3. Konto: najpierw powiązanie `Account(provider="apple", providerAccountId=sub)`.
   Gdy brak — po e-mailu, **tylko gdy Apple potwierdza adres** (`email_verified`).
   Niepotwierdzone konto z hasłem: hasło kasowane przed powiązaniem (jak przy Google).
   Nowe konto: e-mail potwierdzony, saldo startowe tokenów, podpięcie zamówień gościa.
4. „Ukryj mój e-mail” (`…@privaterelay.appleid.com`): konto na adres przekaźnikowy
   (`user.privateRelayEmail = true`). Żeby maile do takich kont dochodziły, domena
   nadawcy musi być zarejestrowana w Apple Developer → Certificates, Identifiers &
   Profiles → Services → **Sign in with Apple for Email Communication**.
5. Opcjonalnie (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`): wymiana
   `authorizationCode` na refresh token Apple (zapis w `Account.refresh_token`)
   i **odwołanie go przy usuwaniu konta** (`/auth/revoke`) — także przy usuwaniu z panelu www/admina.

## Dane konta (Bearer)

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/api/mobile/orders` | zamówienia konta (i złożone bez konta na ten e-mail): kwota, sztuki, dostawa, `tracking {number, carrier, url}`, `stage` + `steps[]` (`placed → paid → packing → shipped → delivered`, albo `stage:"cancelled"`). Bez notatek admina / ID płatności |
| GET | `/api/mobile/devices` | kalkulatory przypisane do konta (bez kodu AI/tokenów urządzenia) + licencja |
| POST | `/api/mobile/devices` | `{deviceId, unlockCode}` — przypisanie kodem AI (te same limity i blokady co www, `lib/userDevices.ts`) |
| DELETE | `/api/mobile/devices?deviceId=` | odpięcie od konta |
| GET | `/api/mobile/tokens` | `balance`, `estimatedTasks`, `credits[]` (`license`/`topup`/`affiliate`), `referralTokens`, `usage[]` (liczba rozwiązań dziennie, 30 dni). **Tylko odczyt** — aplikacja iOS nie sprzedaje tokenów i nie linkuje do płatności (App Store 3.1.1) |
| GET | `/api/mobile/solves?limit=30&before=ISO` | historia rozwiązań z kalkulatora zapisana na koncie (`question`/`answer` z LaTeX-em), stronicowanie `nextBefore` |
| GET | `/api/mobile/notes` | notatki z konta |
| GET | `/api/mobile/tests` | sprawdziany z konta |
| GET | `/api/mobile/referral` | „Poleć znajomemu”: kod (po pierwszym opłaconym zamówieniu), `shareUrl`, statystyki, zasady |
| GET | `/api/mobile/affiliate` | program partnerski — kształt jak `/api/user/affiliate` (`lib/affiliatePanel.ts`) |
| POST | `/api/mobile/affiliate/redeem` | `{kind:"tokens"|"cash", amountCents, iban?, holder?, adult?}` — jak www |
| GET | `/api/mobile/notifications` | `{marketing, marketingConsentedAt, affiliateSummaries}` (`null` = nie partner) |
| POST | `/api/mobile/notifications` | `{marketing?: bool, affiliateSummaries?: bool}` |

## Konfiguracja serwera (env)

| Zmienna | Wymagana | Opis |
|---|---|---|
| `APPLE_CLIENT_IDS` | nie | dozwolone `aud` tokenów Apple, po przecinku; domyślnie `pl.kalkmate.app` |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | zalecane | klucz „Sign in with Apple” (.p8, PEM; `\n` dozwolone) — odwołanie tokenów Apple przy usuwaniu konta |

Serwer musi mieć wyjście HTTPS do `appleid.apple.com` (JWKS, opcjonalnie token/revoke).

## Testy

`cd website && TMPDIR=/home/user/.tmpx npx vitest run tests/mobile-*.test.ts`
