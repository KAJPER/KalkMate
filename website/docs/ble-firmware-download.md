# Pobieranie firmware przez aplikację mobilną (bilet) + edge-nginx

Dotyczy aktualizacji kalkulatora **przez telefon** (aplikacja KalkMate, BLE) —
specyfikacja: `docs/ble-protocol.md` rozdz. 11.2 i 17.2. Ten dokument opisuje
stronę serwera: bilet, trasę pobierania, konfigurację edge-nginx, sekret
i środowisko testowe (staging) dla symulatora `tools/ble-sim`.

## 1. Przepływ

```
aplikacja --BLE fw.ticket--> kalkulator --HTTPS (Wi-Fi albo tunel przez telefon)-->
    POST /api/device/firmware/ticket   (x-api-key + x-device-id + x-device-token, x-fw-version, x-fw-channel)
    <- {ok, version, channel, downgrade, newer, notes, size, sha256, sig, url, expiresAt}
aplikacja --HTTPS (zwykły klient HTTP telefonu, bez sekretów)-->
    GET https://api.kalkmate.pl/api/app/firmware/v<X.Y.Z>.bin?t=<bilet>   (Range / wznawianie)
aplikacja --BLE ota.prepare/DATA/ota.commit--> kalkulator (SHA-256 + ECDSA jak OTA Wi-Fi)
```

| Element | Plik |
|---|---|
| Wydanie biletu | `src/app/api/device/firmware/ticket/route.ts` |
| Podpis/weryfikacja biletu, `Range`, SHA-256 pliku (cache), limity | `src/lib/firmwareTicket.ts` |
| Pobranie przez Next (zapas, lokalnie, testy) | `src/app/api/app/firmware/[file]/route.ts` |
| Cel `auth_request` dla edge-nginx (produkcja) | `src/app/api/app/firmware/auth/route.ts` |
| Kanał stable/beta (ten sam co OTA Wi-Fi) | `src/lib/firmwareChannels.ts` |

Bilet: `base64url(JSON {d: deviceId, v: "X.Y.Z", e: exp_unix_s}) + "." +
base64url(HMAC-SHA256(FW_TICKET_SECRET, część 1))`, ważny 24 h. Daje prawo
pobrania **jednej** wersji binarki (podpisanej ECDSA, weryfikowanej przez
kalkulator) — nie jest dowodem tożsamości i nie daje dostępu do niczego innego.

Kanał: `x-fw-channel: beta|stable` (albo `?channel=`) — ta sama logika co
`/api/device/firmware/check`: beta tylko gdy opublikowana w panelu, wyższa od
stabilnej i ma `.bin`; powrót z bety na stable → `downgrade: true`. Kanał
przysłany przez kalkulator jest zapisywany w `Device.otaChannel`.

## 2. Sekret `FW_TICKET_SECRET`

```
FW_TICKET_SECRET=$(openssl rand -hex 32)   # w .env.local / env systemd, NIE w repo
```

- Min. 32 bajty. Brak albo za krótki → `POST …/ticket` zwraca **503** (`Bilety wylaczone`),
  pobieranie i `auth` odmawiają (`X-Fw-Deny: unavailable`). OTA Wi-Fi działa bez zmian.
- Rotacja: zmiana sekretu unieważnia wszystkie wydane bilety (aplikacja po prostu
  poprosi kalkulator o nowy). Pobrany już plik w telefonie dalej można zainstalować —
  kalkulator weryfikuje `sig`/`sha256`, nie bilet.
- Sekret wyłącznie na serwerze Next; edge-nginx go nie potrzebuje (pyta Next przez `auth_request`).

## 3. Dlaczego edge-nginx

Next.js ≥ 16.4.5 wycina `Content-Length` (oraz `Content-Encoding`,
`Transfer-Encoding`) z odpowiedzi route handlerów
(`node_modules/next/dist/server/send-response.js`, `FORBIDDEN_HEADERS`) — odpowiedź
idzie jako `chunked`. To samo zepsuło kiedyś OTA Wi-Fi (`download/[version]/route.ts`),
dlatego urządzenia pobierają `.bin` bezpośrednio z edge-nginx.

Aplikacja **poradzi sobie** z `chunked` (rozmiar zna z biletu, przy 206 z
`Content-Range`), więc trasa Next działa jako zapas. Ale do pewnego wznawiania
w tle (iOS `URLSession` background, Android `DownloadManager`/WorkManager) potrzebne
są `Content-Length`, `Accept-Ranges` i stabilny walidator dla `If-Range` —
produkcyjnie plik podaje nginx, a Next tylko autoryzuje bilet.

## 4. Konfiguracja edge-nginx

Zakładamy (jak dla OTA urządzeń, `/opt/edge-nginx/conf/kalkmate-fw.inc`), że
`firmware-private` jest zamontowany w kontenerze edge-nginx tylko do odczytu, np.
jako `/srv/firmware-private`, a Next słucha na `127.0.0.1:3000` (dostosuj do
istniejącego `upstream`). Nowy plik `/opt/edge-nginx/conf/kalkmate-appfw.inc`,
dołączany `include`-em w blokach `server` dla **`api.kalkmate.pl`** (URL w bilecie)
i `kalkmate.pl` (gdy kalkulator pytał przez ten host):

```nginx
# Pobranie firmware przez aplikację mobilną (bilet) — website/docs/ble-firmware-download.md
# Regex location ma pierwszeństwo przed zwykłym prefiksem "location /api/ { proxy_pass … }",
# ale NIE przed "location ^~ /api/" — jeśli taki istnieje, dodaj przed nim
# "location ^~ /api/app/firmware/v { … }" z tą samą treścią i wyrażeniem w try_files.
location ~ ^/api/app/firmware/v(?<appfw_ver>\d{1,4}\.\d{1,4}\.\d{1,4})\.bin$ {
    # Bilet do zmiennej PRZED auth_request (faza rewrite < access); subrequest
    # współdzieli zmienne z żądaniem głównym, ale ma własne (puste) $args.
    set $appfw_t $arg_t;

    auth_request /_appfw_auth;
    auth_request_set $appfw_deny   $upstream_http_x_fw_deny;
    auth_request_set $appfw_sha256 $upstream_http_x_fw_sha256;
    error_page 403 = @appfw_denied;

    root /srv/firmware-private;
    try_files /v$appfw_ver.bin =404;

    types { }
    default_type application/octet-stream;
    gzip off;                 # Range + Content-Length na surowym pliku
    etag on;                  # nginx: "<mtime>-<size>" — If-Range działa natywnie
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Fw-Sha256 $appfw_sha256 always;
    add_header Content-Disposition 'attachment; filename="v$appfw_ver.bin"' always;
    # Accept-Ranges, 206/Content-Range, 416 i Content-Length — natywnie (static).
}

location = /_appfw_auth {
    internal;
    proxy_pass http://127.0.0.1:3000/api/app/firmware/auth?v=$appfw_ver&t=$appfw_t;
    proxy_pass_request_body off;
    proxy_set_header Content-Length "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;           # limit per IP przy złym bilecie (lib/rate-limit.ts)
    proxy_set_header X-Original-Method $request_method; # HEAD nie zużywa limitu pobrań
    # Range oryginalnego żądania subrequest dziedziczy sam — Next rozróżnia
    # nowe pobranie (od bajtu 0, limit 10/bilet/dobę) od wznowienia.
}

# auth_request rozumie tylko 2xx / 401 / 403 — szczegóły odmowy niesie X-Fw-Deny.
location @appfw_denied {
    default_type text/plain;
    add_header Cache-Control "no-store" always;
    if ($appfw_deny = "rate")        { return 429 "Too many requests\n"; }
    if ($appfw_deny = "unavailable") { return 503 "Unavailable\n"; }
    return 403 "Forbidden\n";
}
```

Sprawdzenie po wdrożeniu (bilet weź z odpowiedzi `POST /api/device/firmware/ticket`
testowego urządzenia, rozdz. 6):

```bash
U='https://api.kalkmate.pl/api/app/firmware/v3.0.1.bin?t=<bilet>'
curl -sSI "$U"                                   # 200, Content-Length, Accept-Ranges: bytes, ETag, X-Fw-Sha256
curl -sS -r 1000-1999 -o /dev/null -D - "$U"     # 206, Content-Range: bytes 1000-1999/<size>, Content-Length: 1000
curl -sS -r 999999999- -o /dev/null -D - "$U"    # 416, Content-Range: bytes */<size>
curl -sS -o v.bin "$U" && sha256sum v.bin        # == sha256 z biletu
curl -sSI 'https://api.kalkmate.pl/api/app/firmware/v3.0.1.bin?t=zly'   # 403
```

### Różnice nginx vs trasa Next

| | edge-nginx (produkcja) | Next `[file]/route.ts` (zapas) |
|---|---|---|
| `Content-Length` | tak | **nie** (wycinany przez Next) — rozmiar w `X-Fw-Size`, `Content-Range`, bilecie |
| `Range` / 206 / 416 | natywnie | tak (jeden zakres; wiele zakresów = cały plik) |
| `ETag` | nginx `"<mtime>-<size>"` | `"<sha256>"` |
| `If-Range` | natywnie (ETag/Last-Modified nginx) | porównanie z `"<sha256>"` |
| `X-Fw-Sha256` | tak (z `auth_request_set`) | tak |

`ETag` jest dla klienta **nieprzezroczysty** — integralność aplikacja sprawdza
`sha256` z biletu (a kalkulator i tak weryfikuje SHA-256 + ECDSA). Specyfikacja
17.2 mówi `ETag: "<sha256>"`; przy nginx podajemy natywny ETag, bo nadpisanie go
przez `add_header` psuje `If-Range` (wznowienie zawsze dostawałoby cały plik).
Zgłoszone jako uwaga do specyfikacji.

## 5. Limity

| Zakres | Limit | Uwagi |
|---|---|---|
| Wydanie biletu | 30/h per Device ID | `fwticket:<id>` |
| Pobranie, zły/brak biletu | 120/h per IP | `appfw:ip:<ip>` — anty zgadywanie |
| Pobranie, poprawny bilet | 120/h per Device ID z biletu | nie per IP — telefony w sieciach komórkowych za CGNAT |
| Nowe pobranie (bez `Range` albo od bajtu 0) | 10 / bilet / dobę | wznowienia (`Range` od > 0) i `HEAD` liczą się tylko do limitu godzinowego |

Limiter jest w pamięci procesu (`lib/rate-limit.ts`, jedna instancja PM2) — przy
`auth_request` liczy Next, więc nginx nie potrzebuje własnego `limit_req`.

## 6. Staging dla symulatora (S4)

Symulator kalkulatora (`tools/ble-sim`, `kmsim --server staging`) potrzebuje
testowego urządzenia z tokenem i testowego wydania podpisanego **testowym** kluczem.

1. Osobna instancja stagingu z własną bazą i katalogiem firmware, np.
   `CALCULATOR_FIRMWARE_DIR=/home/ubuntu/kalkulator-staging/firmware-private`,
   własne `FW_TICKET_SECRET`, `CALCULATOR_API_KEY` (może być ten sam co w `kmmock`).
   **Nigdy** nie wrzucaj testowo podpisanych binarek do produkcyjnego `firmware-private`.
2. Testowe urządzenie (Device ID spoza puli MAC Espressif, np. `02AABBCCDD01` —
   bit „locally administered”) i token:
   ```bash
   TOKEN=$(openssl rand -hex 32); echo "$TOKEN"   # przekaż do sim.yaml (deviceToken)
   HASH=$(printf %s "$TOKEN" | sha256sum | cut -d' ' -f1)
   sqlite3 prisma/staging.db "INSERT INTO Device (id, deviceId, unlockCode, firstSeen, lastSeen, requestCount, deviceTokenHash)
     VALUES ('sim-02AABBCCDD01', '02AABBCCDD01', '1234', strftime('%s','now')*1000, strftime('%s','now')*1000, 0, '$HASH');"
   ```
   Do testów notatek (`200` vs `409`) połącz je z testowym kontem w panelu stagingu
   (albo `UPDATE Device SET userId = …`) — bez konta serwer odpowiada 409.
3. Testowe wydanie: `kmsim mkimage --version 3.0.1` → `v3.0.1.bin` + `v3.0.1.sig`
   (klucz `tools/ble-sim/testkeys/TEST_ONLY_fw_signing_private.pem`) do katalogu
   stagingu, `FIRMWARE_LATEST_VERSION=3.0.1`. Betę ustawia się w panelu admina stagingu.
4. Kryterium T3: w bazie stagingu `DeviceSolve.transport = 'ble'`, `Device.lastBleRelayAt`
   ustawione, bilet + pobranie z `Range` działają, notatki 200/409.

## 7. Uwaga dla hosta `api.kalkmate.pl`

Jeśli `api.kalkmate.pl` przepuszcza do Next tylko `/api/device/*`, trzeba dopuścić
także `/api/app/firmware/` (pobieranie przez aplikację, sekcja 4) — URL w bilecie
wskazuje na `api.kalkmate.pl`, gdy kalkulator pytał przez ten host.
