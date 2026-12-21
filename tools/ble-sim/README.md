# tools/ble-sim — symulator kalkulatora i narzędzia testowe protokołu BLE

Implementacja rozdz. 19 `docs/ble-protocol.md` (protokół `p = 1`). Cel: zespoły
**iOS** i **Android** pracują bez kalkulatora i bez firmware z BLE, zespół **FW**
sprawdza firmware bez aplikacji. Wszystko w Pythonie ≥ 3.11.

| Pakiet | Co to jest | Zależności |
|---|---|---|
| `kmproto/` | **Implementacja referencyjna** protokołu: ramki, CRC32, fragmentacja/reasemblacja CTRL, strumienie (okno kredytowe, bloki z CRC, ACK/NAK/RST, generacje, wznawianie), silnik RPC (`Endpoint`), katalog komend, wektory Załącznika A | tylko stdlib |
| `kmsim/` | **Emulator kalkulatora** (peryferium GATT): pełny katalog komend z rozdz. 9, dialogi „OLED”, OTA z weryfikacją ECDSA, tunel z TLS po stronie kalkulatora, kolejka offline, wstrzykiwanie błędów | `bless` (radio), `cryptography`, `PyYAML` |
| `kmctl/` | **Klient (central)** — wzorzec zachowania aplikacji (rozdz. 7.1): hello, unlock, bloby, OTA, tunel (lista hostów), pobieranie firmware z `Range`; zestaw zgodności `conformance` | `bleak` (radio), `aiohttp` |
| `kmmock/` | **Atrapa serwera** `api.kalkmate.pl`: solve (`x-resp-stream: 2`, idempotencja `x-request-id`, błędy 429/5xx), bilet firmware + pobieranie z `Range`/`ETag`, notatki (200/409), sprawdziany, konto; testowe CA | `aiohttp`, `cryptography` |
| `testkeys/` | **TESTOWA** para ECDSA P-256 do podpisywania obrazów (patrz `testkeys/README.md`) — nigdy produkcyjna | — |

Transporty symulatora (ta sama logika urządzenia, różne „radio”):

| Transport | Kiedy | Bezpieczeństwo |
|---|---|---|
| `ble` (bless) | test aplikacji na **prawdziwym telefonie** | Linux/BlueZ: LESC passkey + bond jak w kalkulatorze; macOS: tylko `--insecure` |
| `tcp:HOST:PORT` | testy międzyprocesowe bez radia (kmsim na jednym PC, kmctl na drugim / CI) | model parowania odwzorowany (kod z „OLED” wpisywany w kmctl) |
| pętla w procesie (`LoopbackLink`) | pytest, `kmctl conformance --target sim` | j.w. |

## Instalacja

```bash
cd tools/ble-sim
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python -m pytest            # testy T0–T3 bez radia (~15 s)
```

## Szybki start

```bash
# 1) Symulator na radiu BLE + wbudowana atrapa serwera + wydania testowe firmware,
#    od razu okno parowania 120 s; dialogi OLED potwierdzane automatycznie:
python -m kmsim run --mock --fw-release stable:3.0.1 --fw-release beta:3.1.0 --pair --auto-confirm

# 2) Bez radia: GATT przez TCP + atrapa serwera
python -m kmsim run --transport tcp:0.0.0.0:7777 --mock --auto-confirm
python -m kmctl conformance --target tcp:127.0.0.1:7777 --code 1234

# 3) Zestaw zgodności w procesie (T1, bez radia)
python -m kmctl conformance --target sim

# 4) Testowy obraz firmware (nagłówek 0xE9, chip 0x0009, esp_app_desc, podpis TESTOWYM kluczem)
python -m kmsim mkimage --version 3.0.1 --out v3.0.1.bin   # + v3.0.1.bin.sig, na stdout JSON „biletu”

# 5) Pojedyncze komendy
python -m kmctl call --target ble:AA:BB:CC:DD:EE:FF --code 1234 settings.get
python -m kmctl call --target ble:AA:BB:CC:DD:EE:FF --code 1234 hist.get '{"idx":0}'
```

Konsola `kmsim run` (stdin) zastępuje klawiaturę kalkulatora: `pair`, `ok`, `c`,
`code 5678`, `key MU`, `ai`, `state camera`, `solve 2+2`, `photo zad.jpg`, `panic`,
`battery 3600`, `battery 3600 usb`, `wifi on|off`, `status`. Bez `--auto-confirm`
każdy dialog (`sec.setAiCode`, `sec.setPanicKey`, `ota.prepare`, `queue.flush`,
„Wysłać przez telefon?”) czeka na odpowiedź w konsoli — tak testuje się anulowanie
(C/CE) i timeout (60 s).

Stan symulatora: `--config sim.yaml` (wzór: `sim.example.yaml` — wszystkie pola 9.3,
Wi-Fi, bateria, stan, konto). Fixtures w formatach SPIFFS (12.1–12.3):
`kmsim/fixtures/history/hist0.json` (= najnowszy; `{q,a,upS}`), `notes.json`
(`[{t,c,i?}]`), `tests.json` (`[{t,c}]`), `evlog.txt`.

### Wstrzykiwanie błędów (19.2)

| Opcja | Efekt |
|---|---|
| `--mtu-cap N` | efektywne MTU = min(MTU telefonu, N); `N < 104` → `hello` kończy się `E_PROTO {detail:"mtu"}` |
| `--drop-link-at ota:50%` / `tun:10KB` | zerwanie łącza po zapisaniu 50 % obrazu / po 10 KB w tunelu (test wznawiania OTA, kolejki offline) |
| `--crc-error-rate p` | z prawdopodobieństwem p psuje bajt w ramkach z CRC (oba kierunki) — ERR `E_CRC`, NAK bloków |
| `--nak-rate p` | odbiorca strumienia odrzuca poprawny blok (NAK) |
| `--ack-delay MS` | opóźnienie każdego ACK |
| `--window N` | okno odbiorcy kalkulatora (`rxWindow`, `ota.prepare.window`, `tun.open.window`) |
| `--slow-flash MS` | opóźnienie zapisu bloku OTA („flash”) |
| `--busy-state solve` | wymuszony stan → `E_BUSY {state}` |
| `--unlock-lockout` | start w blokadzie 60 s (`E_AUTH_LOCKOUT`) |
| `--server-error 429\|502` (+`--server-error-count N`) | z `--mock`: N kolejnych `solve` kończy się tym kodem → RETRY → kolejka offline |
| `--bond-lost` | symulator „po resecie fabrycznym” — telefon dostaje błąd parowania |
| `--log-frames` | log każdej ramki (kierunek, typ, flagi, `chan`, `seq`, `off`, `len`) i JSON — do porównania z logami aplikacji |

## Testowanie aplikacji na prawdziwym telefonie

iOS Simulator nie ma Bluetooth, a emulator Androida nie ma wiarygodnego BLE —
**aplikacje testujemy na fizycznych telefonach**, a kalkulator udaje PC.

### Wariant A (referencyjny): PC z Linuksem + adapter Bluetooth

Wymagania: **BlueZ ≥ 5.66** (`bluetoothctl --version`; Ubuntu 24.04 / Debian 12+
spełniają), adapter **BT 5.x z rolą peripheral** — np. Intel AX200/AX210 (wbudowane
w laptopy) albo USB Realtek RTL8761B (~40 zł). Do T1 (kmsim ↔ kmctl na jednym PC)
potrzebne są **dwa** adaptery (`--adapter hci0` / `--adapter hci1`).

1. Konfiguracja BlueZ (`/etc/bluetooth/main.conf`, potem `sudo systemctl restart bluetooth`):
   ```ini
   [General]
   Privacy = device              ; RPA jak w kalkulatorze (4.1)
   SecureConnections = only      ; legacy pairing odrzucany (4.3)
   JustWorksRepairing = never
   [GATT]
   KeySize = 16                  ; klucz 128 bit wymagany
   ```
   Opcjonalnie `bluetoothd --experimental` (interwały advertisingu 30 ms/1 s).
2. Uprawnienia: użytkownik w grupie `bluetooth` (albo `sudo`) — kmsim rejestruje
   aplikację GATT, ogłoszenia i agenta przez systemowy D-Bus. Zatrzymaj inne programy
   ogłaszające się przez BlueZ.
3. Start: `python -m kmsim run --mock --fw-release stable:3.0.1 --pair`
   (w konsoli `pair` otwiera kolejne okno 120 s).
4. Telefon: aplikacja skanuje po UUID `306e0100-…` → widzi `KalkMate-3B94` → odczyt
   `INFO` wymusza parowanie → **kod 6 cyfr pojawia się w terminalu kmsim** (duża ramka
   „KOD PAROWANIA”) → wpisz go w systemowym dialogu telefonu. Gdy telefon prosi
   tylko o *potwierdzenie liczby* — to błąd konfiguracji (method confusion, 16 Z2).
5. Ponowne łączenie: po rozłączeniu kmsim ogłasza się w trybie RECONNECT (bez nazwy
   i UUID); iOS łączy się po `CBPeripheral.identifier`, Android po adresie z bondu.
6. Reset po stronie telefonu: iOS — *Ustawienia → Bluetooth → KalkMate-XXXX → Zapomnij*;
   Android — *Ustawienia → Bluetooth*. Po stronie PC: `bluetoothctl remove <adres>`
   albo `kmsim run --bond-lost`.

Różnice względem kalkulatora (świadome): BlueZ nie daje peryferium *Filter Accept
List* — symulator w RECONNECT przyjmie połączenie każdego, ale bez bondu nie
przeczyta/zapisze żadnej charakterystyki (flagi `encrypt-authenticated-*`); passkey
losuje jądro (DisplayOnly), nie `esp_random()`; parametry połączenia/PHY ustala
kontroler PC.

### Wariant B: Mac (macOS)

`bless` działa na macOS (backend CoreBluetooth, `CBPeripheralManager`), ale **macOS nie
pozwala peryferium sterować parowaniem**: nie da się wymusić Passkey Entry z kodem
wyświetlanym przez aplikację, a ogłoszenie zawiera tylko nazwę i UUID serwisu.
Dlatego na Macu symulator działa wyłącznie jako:

```bash
python -m kmsim run --insecure --mock --fw-release stable:3.0.1 --auto-confirm
```

Aplikacje łączą się z nim tylko w buildzie debug z flagą `KM_ALLOW_INSECURE_SIM`
(wycinaną z release; test CI sprawdza jej brak w buildzie release). Mac wystarcza do
pracy nad UI, komendami, tunelem, OTA i błędami; **parowanie, bondy, RPA i
odrzucanie obcych telefonów testujemy na Linuksie (wariant A) albo na PCB v4**.
Uwaga: na macOS symulator nie widzi rozłączenia — nowa sesja zaczyna się od odczytu
`INFO` (zgodnie z 7.1 aplikacja zawsze zaczyna od niego).

(Windows: `bless` ma backend WinRT, ale bez kontroli parowania — nie jest wspierany
przez ten zestaw.)

### Tunel i serwer w testach z telefonem

- Kalkulator (kmsim) wykonuje TLS do `api.kalkmate.pl` i weryfikuje certyfikat
  **testowym CA kmmock** (`--mock`) — telefon przekazuje tylko zaszyfrowane bajty.
- Telefon łączy się z `api.kalkmate.pl:443` (lista hostów 3.2). Żeby trafił w kmmock:
  1. **bez zmian w aplikacji**: wpis DNS w sieci testowej (router/Pi-hole)
     `api.kalkmate.pl → IP PC` i kmmock na porcie 443 (`--mock-port 443`, wymaga
     uprawnień: `sudo setcap cap_net_bind_service=+ep $(readlink -f .venv/bin/python)`
     albo przekierowanie `iptables`), albo
  2. **w buildzie debug** mapowanie hosta tunelu na `IP_PC:8443` (propozycja dla
     zespołów iOS/AND — odpowiednik `kmctl --resolve api.kalkmate.pl=IP:8443`; lista
     dozwolonych hostów sprawdzana nadal na nazwie logicznej).
  Do stagingu (T3): `kmsim run --server api-staging…:443` + `deviceToken`/`apiKey`
  ze stagingu w `sim.yaml` (zadanie SRV S4); CA systemowe.
- Pobieranie firmware przez aplikację: bilet z kmmock wskazuje
  `http://<IP PC>:8080/api/app/firmware/vX.Y.Z.bin?t=…` (`--mock-http-port`, Range/ETag
  jak w 17.2). Build debug musi dopuścić HTTP do adresu LAN (iOS: wyjątek ATS +
  `NSLocalNetworkUsageDescription`; Android: `network_security_config` z
  `cleartextTrafficPermitted` dla tego IP). Obrazy są podpisane **testowym** kluczem
  i przechodzą tylko w kmsim (prawdziwy kalkulator odrzuci je `E_SIG`).

## Testy (pytest) a etapy T0–T7 (rozdz. 20.5)

```bash
python -m pytest -q                     # wszystko bez radia
python -m pytest -q -k ota              # wybrane
KMCTL_BLE_TARGET=AA:BB:CC:DD:EE:FF KMCTL_CODE=1234 python -m pytest -m radio   # z radiem
```

| Etap | Pokrycie w tym katalogu |
|---|---|
| **T0** | `tests/test_t0_frames.py`, `tests/test_t0_streams.py`: wektory A.0–A.6, fragmentacja/reasemblacja (`E_PROTO`, `E_TOO_BIG`, `E_CRC`), strumienie: bloki/flagi, okno, NAK, błędy CRC, losowe straty, timeout → `RST E_TIMEOUT`, okno 0 + sonda, generacje/wznowienie, tunel (flush, półzamknięcie) |
| **T1** | `tests/test_conformance_sim.py` = `kmctl conformance --target sim`; ten sam zestaw przez TCP i przez radio (`--target ble:…`, dwa adaptery) |
| **T2** | `tests/test_t2_*.py` — `kmctl.PhoneClient` jako „aplikacja” przeciw kmsim + kmmock: parowanie kodem, limit 3 bondów, `hello`/wersje/MTU, unlock + lockout (podwajanie, max 1 h), wszystkie komendy z poprawnymi i błędnymi argumentami, stany `E_BUSY`, dialogi (OK/C/CE/timeout), bloby, OTA (pełna, zerwanie 50 % → wznowienie `gen+1` bez ponownego potwierdzenia, bateria, rozmiar, podpis, chip, `esp_app_desc`, SHA, downgrade z drugim dialogiem, abort), tunel: tekst, zdjęcie 400 KB przy MTU 185, `x-resp-stream: 2`, 429/502 → kolejka z tym samym `x-request-id`, 4xx → FATAL, panic (RST, `bye`, advertising OFF), keepalive, zerwanie w tunelu. **Z aplikacjami na telefonach** — ręcznie wg wariantu A/B |
| **T3** | `tests/test_t3_mock.py` + ścieżki tunelu: `x-transport: ble`, `x-relay-app`, bilet + Range/ETag/416/403/409, notatki 200/409/limity; ze stagingiem: `kmsim --server` |
| **T4** | `kmctl conformance --target ble:<adres PCB v4> --code <kod>` (scenariusze `sim_only` są pomijane) |
| **T5–T7** | sprzęt / właściciel / beta — poza tym narzędziem |

## Jak to jest zbudowane

- `kmproto.endpoint.Endpoint` — jeden silnik dla obu ról (`phone`/`calc`): przestrzenie
  `seq` (telefon `0x0001–0x7FFF`, kalkulator `0x8000–0xFFFE`), maks. 4 żądania w toku,
  ponowienie raz po `ERR E_CRC`, `E_REASM_TIMEOUT` po 2 s, kalkulator obsługuje żądania
  po kolei z wyjątkiem `ping`/`status.get`/`ota.status`, pompa strumieni z oknem.
  Aplikacje mogą traktować go jako specyfikację wykonywalną (log `--log-frames`).
- `kmsim.device.SimDevice` — logika kalkulatora niezależna od radia; transport woła
  `on_connect / on_write / read_info / on_disconnect`.
- `kmsim.net` — HTTP/1.0 + TLS (`ssl.MemoryBIO`) nad dowolnym kanałem bajtów: TCP („Wi-Fi”)
  albo tunel BLE — dokładnie jak `WiFiClientSecure` z alternatywnym BIO (10.1).

## Uwagi do specyfikacji (zgłoszone koordynatorowi)

1. **Załącznik A.3** — wydrukowane bajty drugiego fragmentu kończą się `d3 cc f6 16`
   (CRC32 samego 2. fragmentu); zgodnie z 6.4 i wartością w tekście (`0x03C827D2`)
   powinno być `d2 27 c8 03`. `kmproto/vectors.py` zawiera wersję poprawną i
   `A3_FRAG2_AS_PRINTED_IN_SPEC`.
2. **Okno a granice bloków (6.5)** — przy oknie, które nie jest wielokrotnością bloku
   (albo przy blokach „flush” w tunelu), nadawca nie może dosłać reszty bloku, a odbiorca
   nie potwierdzi niepełnego bloku → zakleszczenie do timeoutu. `kmproto` kończy blok
   (BLOCK_END|CRC) także, gdy ramka wyczerpuje okno.
3. Nawias „początek bloku = potwierdzony offset w chwili rozpoczęcia bloku” jest
   sprzeczny z wysyłaniem kilku bloków w oknie — przyjęto „koniec poprzedniego bloku”.
4. Brak kodów dla: komendy przed `hello` (przyjęto `E_PROTO {detail:"hello"}`),
   5. żądania w toku (przyjęto `E_BUSY {state:"inflight"}`), 5. otwartego strumienia
   (przyjęto `E_LIMIT {max:4}`).
5. `notes.put` w trybie lokalnym nie ma jak wskazać istniejącej notatki (tylko `i`,
   którego notatki lokalne nie mają) — symulator przyjmuje dodatkowo `idx`.
6. Stany komend strumieniowych: tabela 9.7 dopuszcza `camera` (`*`), a 13.2 każe
   `E_BUSY` — symulator zwraca `E_BUSY` w stanie `camera`.
7. 19.2 wymienia katalog `tools/ble-sim/keys/`; klucze testowe są w `testkeys/`.
