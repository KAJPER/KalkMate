# Konektor Claude (zdalny serwer MCP) dla sklepu KalkMate

## Co to jest

Sklep wystawia **zdalny serwer MCP** (Model Context Protocol) pod adresem
`https://kalkmate.pl/api/mcp`. Po dodaniu go w claude.ai jako *custom connector*
możesz z przeglądarki albo telefonu pisać do Claude np. „przygotuj kampanię na
Mikołajki” — Claude sam sprawdzi statystyki, utworzy kupon, szkic banera
i szkic newslettera. **Nic nie trafia do klientów bez Twojej decyzji**:
banery powstają jako nieaktywne szkice (aktywacja tylko po Twoim „tak”),
newsletter wysyłasz sam przyciskiem w panelu, blog to wyłącznie szkice.

Dostęp chroni OAuth 2.1: przy łączeniu konektora claude.ai otwiera stronę
zgody na kalkmate.pl, na której logujesz się kodem z Authenticatora (konto
**właściciela** — moderatorzy dostają odmowę) i zaznaczasz uprawnienia.

Zgodność (sprawdzone 2026-12-19):

| Element | Wersja / dokument |
|---|---|
| Specyfikacja MCP | 2025-11-25 (Authorization, Streamable HTTP) |
| SDK | `@modelcontextprotocol/sdk` **1.32.2** (przypięte w package.json) |
| OAuth | OAuth 2.1 (draft-ietf-oauth-v2-1-13), RFC 8414, RFC 9728, RFC 7591 (DCR), RFC 7636 (PKCE S256), RFC 8707 (resource), RFC 7009 (revoke), RFC 9207 (`iss`) |
| Claude | DCR (claude.ai rejestruje się sam), callback `https://claude.ai/api/mcp/auth_callback` (+ `https://claude.com/...` na przyszłość) |

## Zmienne środowiskowe

| Zmienna | Domyślnie | Opis |
|---|---|---|
| `MCP_ENABLED` | brak | **`1` = włączone.** Bez tego wszystkie endpointy (`/api/mcp`, `/oauth/*`, `/.well-known/oauth-*`, `/api/admin/mcp/*`) zwracają 404. |
| `MCP_PUBLIC_URL` | `NEXTAUTH_URL`, potem `https://kalkmate.pl` | Publiczny adres strony = `issuer` OAuth; zasób = `<adres>/api/mcp`. **Ustaw na produkcji: `https://kalkmate.pl`** (bez `www`, bez `/` na końcu). |
| `MCP_ALLOWED_REDIRECTS` | callbacki claude.ai i claude.com + `loopback` | Dozwolone `redirect_uri` przy rejestracji klienta, po przecinku. `loopback` = `http://localhost:<port>/…` i `http://127.0.0.1:<port>/…` (MCP Inspector, Claude Code). Na produkcji można zawęzić do `https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback`. |
| `MCP_ALLOWED_ORIGINS` | — | Dodatkowe nagłówki `Origin` akceptowane przez `/api/mcp` (np. `http://localhost:6274` dla Inspectora w przeglądarce). Żądania bez `Origin` (serwer-serwer, jak claude.ai) są zawsze OK. |
| `MCP_OWNER_EMAIL` | `ADMIN_ALERT_EMAIL`, potem `kontakt@kalkmate.pl` | Jedyny adres, na który idzie `send_newsletter_test`. |
| `MCP_COUPON_MAX_PERCENT` | `30` | Najwyższy rabat %, jaki może utworzyć AI. Większy — ręcznie w panelu. |
| `MCP_COUPON_MAX_FIXED_PLN` | `100` | Najwyższy rabat kwotowy (zł) dla AI. |

Wymagane też istniejące `ADMIN_SESSION_TOKEN` (podpis formularza zgody) i `ADMIN_2FA_SECRET` (logowanie).

Tabele (`McpOAuthClient`, `McpAuthCode`, `McpToken`, `McpAudit`, `McpNewsletterDraft`)
tworzą się same przy pierwszym użyciu (surowy SQL, jak reszta — bez `prisma migrate`).

## nginx

Serwer jest bezstanowy i odpowiada zwykłym JSON-em (bez długich strumieni SSE),
ale na wypadek strumieniowania w przyszłości wyłącz buforowanie dla `/api/mcp`:

```nginx
location = /api/mcp {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;          # Streamable HTTP / SSE
    proxy_cache off;
    proxy_read_timeout 300s;
    client_max_body_size 2m;
}
```

`/.well-known/oauth-protected-resource*`, `/.well-known/oauth-authorization-server`
i `/oauth/*` idą zwykłym `location /` do Next.js — upewnij się, że żadna reguła
nginx nie przechwytuje `/.well-known/` (np. pod certbota) w całości; certbot
potrzebuje tylko `/.well-known/acme-challenge/`. `X-Real-IP` jest potrzebne do
limitów (rate limit) na `/oauth/*`.

Anthropic łączy się z serwerem ze swoich adresów
(<https://platform.claude.com/docs/en/api/ip-addresses>) — jeśli masz firewall/WAF,
przepuść je na 443.

## Jak dodać konektor w claude.ai

1. Na serwerze: `MCP_ENABLED=1`, `MCP_PUBLIC_URL=https://kalkmate.pl`, restart.
   Sprawdź: `curl https://kalkmate.pl/.well-known/oauth-authorization-server` → JSON.
2. W claude.ai (przeglądarka): **Customize → Connectors**
   (<https://claude.ai/customize/connectors>) → **Add** → **Add custom connector**.
   (Plan Team/Enterprise: **Organization settings → Connectors** → Add, robi to Owner.)
3. **URL:** `https://kalkmate.pl/api/mcp` — dokładnie tak (bez `/` na końcu, bez `www`).
   Nazwa np. „KalkMate sklep”. Sposób logowania: zostaw wykryty **OAuth** i
   **Automatic registration (DCR)** — nie wpisuj client ID/secret.
4. **Add** → **Connect**. Otworzy się strona `kalkmate.pl/oauth/authorize`:
   - wpisz kod z Authenticatora (konto właściciela; jeśli panel wymaga hasła — też hasło),
   - sprawdź, że przekierowanie idzie do `claude.ai`, odznacz niepotrzebne uprawnienia,
   - **Zezwól**.
5. Gotowe — konektor działa też w aplikacji mobilnej Claude (to samo konto).
   W rozmowie włącz go przez **+ → Connectors**. W ustawieniach konektora możesz
   ustawić narzędzia piszące (np. `create_coupon`) na „Needs approval”.

Testy lokalne: MCP Inspector
`npx @modelcontextprotocol/inspector@2.17.0` (UI, przejdzie OAuth w przeglądarce) albo CLI:
`npx @modelcontextprotocol/inspector@2.17.0 --cli https://kalkmate.pl/api/mcp --transport http --header "Authorization: Bearer <token>" --method tools/list`.

## Jak odwołać dostęp

- **Panel (API dla aplikacji admina, tylko właściciel):**
  - `GET /api/admin/mcp/status` — adres konektora, zakresy, narzędzia, limity,
  - `GET /api/admin/mcp/clients` — połączone aplikacje i ich zgody (ostatnie użycie, zakres),
  - `DELETE /api/admin/mcp/clients/<clientId>` — odłącz aplikację (wszystkie tokeny),
  - `DELETE /api/admin/mcp/grants/<familyId>` — unieważnij jedną zgodę,
  - `DELETE /api/admin/mcp/clients?all=1` — awaryjnie: wszystkie tokeny MCP,
  - `GET /api/admin/mcp/audit?limit=100&before=<id>&tool=<nazwa>` — dziennik.
- W claude.ai: usuń konektor (Customize → Connectors → ⋯ → Remove) — to nie
  unieważnia tokenów po stronie sklepu, więc i tak odłącz go w panelu.
- Najszybciej: `MCP_ENABLED=0` + restart (wszystko 404).
- Wylogowanie z panelu admina **nie** odłącza konektora (to osobne tokeny).

### Newsletter — co musi zrobić aplikacja admina

Istniejący newsletter nie ma stanu „szkic/do akceptacji”, więc szkice z MCP
są w osobnej tabeli. Aplikacja admina powinna mieć widok „MCP → Newsletter”:

- `GET /api/admin/mcp/newsletter-drafts?status=awaiting_approval` — lista z pełną treścią
  (`content` w tym samym formacie co `/admin/newsletter`: subject, title, body, translations…),
- `POST /api/admin/mcp/newsletter-drafts/<id>` `{"action":"approve"}` — **startuje wysyłkę**
  (`createCampaign`, tylko osoby ze zgodą marketingową, idempotentnie),
- `POST … {"action":"reject"}` — odrzuca.

## Model bezpieczeństwa

- **Kto może dać dostęp:** tylko zalogowany właściciel (sesja admina z TOTP).
  Moderator → 403. Formularz zgody jest podpisany (HMAC, 10 min) i związany
  z Twoją sesją; POST z obcej strony odrzucany (Origin + SameSite=Lax).
- **Klienci:** rejestracja dynamiczna tylko z dozwolonymi `redirect_uri`
  (callback claude.ai/claude.com, loopback); limit 10 rejestracji/h na IP,
  nieużyci klienci kasowani po dobie. Strona zgody pokazuje host przekierowania
  i ostrzega przy kliencie wyłącznie lokalnym (`localhost`).
- **Kod autoryzacyjny:** PKCE **S256** obowiązkowe, ważny 60 s, jednorazowy;
  ponowne użycie unieważnia tokeny wydane z tego kodu.
- **Tokeny:** losowe, w bazie tylko SHA-256. Access 1 h, refresh 30 dni z
  rotacją; użycie starego refresh tokena (po 15 s oknie na wyścig klienta) =
  podejrzenie kradzieży → unieważniona cała zgoda. Token związany z zasobem
  `…/api/mcp` (RFC 8707) — inny zasób = 401.
- **Zakresy:** `stats:read`, `campaigns:write`, `coupons:write`, `banners:write`,
  `blog:write`, `partners:read`. Narzędzia bez zakresu są niewidoczne, a próba
  wywołania → HTTP 403 `insufficient_scope` + wpis „denied” w dzienniku.
- **Czego NIE ma:** zmiana cen, kopie zapasowe, moderatorzy, urządzenia,
  zamówienia/klienci, eksport danych osobowych. Statystyki są zagregowane,
  e-maile partnerów maskowane (`ja***@g***.com`).
- **Bezpieczniki:** kupon AI max 30% / 100 zł (konfigurowalne); baner tworzony
  jako nieaktywny, aktywacja tylko z `confirm: true`; newsletter nigdy nie
  wysyła się z MCP (test tylko na `MCP_OWNER_EMAIL`, 10/h); blog tylko szkice.
- **Dziennik:** każde wywołanie narzędzia (czas, aplikacja, narzędzie, skrócone
  argumenty bez sekretów, wynik, czas trwania) + zdarzenia OAuth → `McpAudit`
  (retencja 365 dni — sprzątane przy każdym nowym połączeniu, `purgeOldAudit`).
- **Limity:** `/oauth/token` 30/min/IP, `/oauth/authorize` 60/10 min/IP,
  `/api/mcp` 120/min na zgodę. Origin spoza listy → 403 (DNS rebinding).

## Narzędzia

| Narzędzie | Zakres | Co robi |
|---|---|---|
| `get_sales_stats` | stats:read | sprzedaż w okresie (today…365d, this/last_month), porównanie, kraje, kupony, seria dzienna |
| `get_conversion_funnel` | stats:read | lejek 7/30/90 dni: kroki, % przejść, urządzenia, źródła, błędy checkoutu |
| `get_traffic_sources` | stats:read | kanały i źródła ruchu, zamówienia i przychód per kanał |
| `list_campaign_results` | stats:read | kampanie UTM → odwiedzający/zamówienia/przychód, wyniki kuponów, newslettery |
| `list_coupons` / `create_coupon` / `disable_coupon` | coupons:write | kupony (z ważnością `validDays`/`expiresAt`, limitem użyć) |
| `list_banners` / `create_banner` / `update_banner` | banners:write | banery na stronie (szkic; aktywacja z `confirm: true`) |
| `create_newsletter_draft` / `update_newsletter_draft` / `list_newsletter_drafts` / `preview_newsletter` / `send_newsletter_test` / `request_newsletter_send` | campaigns:write | newsletter PL/EN/DE: szkic → podgląd → test do Ciebie → prośba o akceptację |
| `create_blog_draft` | blog:write | szkic wpisu (Markdown) |
| `list_partners` | partners:read | partnerzy: kod, maskowany e-mail, sprzedaż, poziom, saldo |

Nowe narzędzie (np. automatyzacje mailingu): obiekt `defineTool({...})` w
`src/lib/mcp/tools/<plik>.ts` z `scope`, `inputSchema` (zod) i `handler`
zwracającym `{ summary, data }`, dopisany w `src/lib/mcp/tools/registry.ts`.
Filtrowanie po zakresach, walidacja i dziennik działają automatycznie. Nowy
zakres = wpis w `src/lib/mcp/scopes.ts` (istniejące połączenia trzeba wtedy
połączyć ponownie, żeby go dostały).

## Przykładowe prośby do Claude

- „Przygotuj kampanię na Mikołajki dla rodziców z kodem −10% na 3 dni.”
  → statystyki, `create_coupon` (MIKOLAJKI10, validDays 3), szkic banera do
  6.12, szkic newslettera PL (+EN/DE), test na Twój mail, prośba o akceptację.
- „Jak poszła sprzedaż w tym miesiącu w porównaniu z poprzednim? Który kanał daje najwięcej zamówień?”
- „Który kod rabatowy zarobił najwięcej w ostatnich 90 dniach? Wyłącz te, które nie działają.”
- „Gdzie w lejku odpadają ludzie na telefonach? Zaproponuj 3 poprawki.”
- „Napisz szkic wpisu na bloga: ‘Jak powtórzyć funkcję kwadratową w tydzień przed maturą’.”
- „Pokaż 5 najlepszych partnerów i zaproponuj akcję dla nich.”
- „Włącz baner świąteczny, który przygotowaliśmy wczoraj” → Claude zapyta o potwierdzenie.

## Czego nie dało się sprawdzić lokalnie

Sam claude.ai (dodanie konektora, okno OAuth na telefonie) wymaga publicznego
HTTPS — przepływ przetestowano 1:1 skryptem (DCR → zgoda → PKCE → token →
oficjalny klient SDK) i MCP Inspector CLI na serwerze deweloperskim. Po
wdrożeniu zrób krok „Jak dodać konektor” i sprawdź dziennik (`/api/admin/mcp/audit`).

## Pliki

- `src/app/api/mcp/route.ts` — endpoint MCP; logika w `src/lib/mcp/server.ts`
- `src/app/.well-known/oauth-protected-resource/**`, `src/app/.well-known/oauth-authorization-server/route.ts` — metadane
- `src/app/oauth/{register,authorize,token,revoke}/route.ts` — serwer autoryzacji
- `src/app/api/admin/mcp/**` — API panelu (tylko właściciel)
- `src/lib/mcp/` — `config.ts`, `scopes.ts`, `oauth.ts`, `crypto.ts`, `db.ts`, `audit.ts`, `consentPage.ts`, `newsletterDrafts.ts`, `tools/*`
- `tests/mcp-oauth.test.ts`, `tests/mcp-tools.test.ts`, `tests/mcpFlow.ts`
