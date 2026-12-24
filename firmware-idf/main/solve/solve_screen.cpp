// solve/solve_screen.cpp — ekran "Rozwiaz zadanie": zdjecie/tekst -> AI (POST
// /api/device/solve na Core 0), tresc na biezaco, przegladarka rozwiazania,
// historia, kolejka offline, SPIFFS.
// Port 1:1 z src/solve_screen.h (44-53, 859-2312, 2937-3322). Linie 2321-2943
// (solvery offline, runOfflineSolver) sa w solve/offline_screen.cpp (G4).
#include "solve/solve_screen.h"

#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "app/config.h"
#include "app/i18n_extra.h"
#include "app/lang.h"
#include "app/settings.h"
#include "ble/ble.h"            // „Internet przez telefon" (docs/ble-protocol.md 10)
#include "data/event_log.h"
#include "data/history.h"
#include "data/kalk_translit.h"
#include "data/offline_queue.h"
#include "hw/camera.h"
#include "hw/input.h"
#include "hw/power.h"
#include "net/certs.h"
#include "net/device_account.h"
#include "net/server_select.h"
#include "net/wifi_persist.h"
#include "net/wifi_settings.h"
#include "solve/offline_screen.h"
#include "solve/offline_solver.h"
#include "solve/solve_common.h"
#include "solve/solve_math2d.h"
#include "ui/panic.h"
#include "ui/phone_screen.h"   // ekrany 10.3 (wybor transportu)
#include "ui/ui_kit.h"

#include "kalk/core.h"
#include "kalk/display.h"
#include "kalk/fs.h"
#include "kalk/http.h"
#include "kalk/wifi.h"

#include "esp_camera.h"
#include "esp_heap_caps.h"
#include "esp_mac.h"          // esp_read_mac
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lwip/sockets.h"     // shutdown() — przerwanie polaczenia TLS przy panic (fw 2.2.0)

// Device ID = MAC ESP32 (12 hex znakow, np. "68FE71E43B94"). Stabilny —
// kazdy ESP32 ma fabrycznie inny MAC, niezmienny przez calos zycia chipu.
static String _solDeviceId() {
    uint8_t mac[6];
    esp_read_mac(mac, ESP_MAC_WIFI_STA);
    char buf[16];
    snprintf(buf, sizeof(buf), "%02X%02X%02X%02X%02X%02X",
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    return String(buf);
}


void _solDisplaySolution(U8G2 &d, const char* solution, const char* headerLabel, int startLine) {
    // fw 2.3.0: serwer wysyla wzory w LaTeX miedzy $...$ -> ulamki, pierwiastki,
    // calki i granice rysowane 2D. Bez '$' (starszy serwer, offline, stara
    // historia) — dotychczasowy widok liniowy ponizej.
    if ((strchr(solution, '$') || _solHasImg(solution)) && _m2dLayout(d, solution)) {
        const char* t2 = (headerLabel && strcmp(headerLabel, "OFFLINE") == 0)
            ? _solLabel(_solT("[4] Offline", "[4] Offline", "[4] Offline", "[4] Offline"))
            : _solT("Rozwiazanie", "Solution", "Loesung", "Reseni");
        _solDisplaySolution2D(d, t2, startLine);
        return;
    }
    _SolBufs* B = _solGetBufs();
    if (!B) {
        _solDrawError(d, _solT("Brak pamieci!", "Out of memory!", "Kein Speicher!", "Malo pameti!"), "");
        return;
    }

    // Ekran 256x64, tekst fontem 6x12 (drawUTF8)
    // Uklad: naglowek ui_kit (tytul "<", pozycja z prawej), linia y=12
    // Linie tekstu: y=24, 36, 48, 60 (4 widoczne, odstep 12px) — bez stopki
    // (UP/DN oczywiste, "<" w naglowku), pasek przewijania x=253..255.
    const int VISIBLE  = 4;   // 4 linie tekstu na raz
    const int LINE_H   = 12;  // wysokosc linii px
    const int LINE_Y0  = 24;  // y bazowe pierwszej linii
    // Maks znakow na linie przy foncie 6px: (256-4)/6 = 42
    const int LINE_CHARS = 41;

    // Konwersja LaTeX -> UTF-8. Polskie znaki ZACHOWANE (font 6x12_te je ma).
    int di = 0;
    if (!_solHasImg(solution)) {
        _solLatexEmit(solution, (int)strlen(solution), B->conv, di, _SOL_CONV_MAX);
    } else {   // brak pamieci na uklad 2D: podpis zamiast base64
        for (const char* p = solution; *p; ) {
            const char* nl = strchr(p, '\n');
            const int ln = nl ? (int)(nl - p) : (int)strlen(p);
            const char* src = _solIsImgLine(p, ln) ? _solImgLabel() : p;
            _solLatexEmit(src, src == p ? ln : (int)strlen(src), B->conv, di, _SOL_CONV_MAX);
            if (!nl) break;
            if (di < _SOL_CONV_MAX - 1) B->conv[di++] = '\n';
            p = nl + 1;
        }
    }
    B->conv[di] = '\0';
    bool truncated = (di >= _SOL_CONV_MAX - 1);   // konwerter doszedl do konca bufora

    // Podziel na linie — liczymy KODPUNKTY UTF-8 (nie bajty), zeby nie urwac w
    // srodku znaku wielobajtowego i zawijac po realnej liczbie widocznych znakow.
    // Linia = offset + dlugosc w B->conv (bez kopiowania tekstu).
    int lineCount = 0;
    const int slen = di;
    int pos  = 0;

    while (pos < slen && lineCount < _SOL_LINES_MAX - 1) {   // -1: miejsce na znacznik
        int end = pos;
        int cols = 0;
        int lastSpace = -1;
        bool full = false;   // linia zapelniona (dalszy znak sie nie miesci)
        while (end < slen) {
            if (B->conv[end] == '\n') break;
            if (B->conv[end] == ' ') lastSpace = end;
            // Sylaba Hangul ~12 px = 2 kolumny po 6 px; nie mieszczaca sie
            // przechodzi do nastepnej linii.
            int cl;
            int w = _isHangul(_utf8Decode(B->conv + end, cl)) ? 2 : 1;
            if (cols + w > LINE_CHARS) { full = true; break; }
            end += _utf8Len((uint8_t)B->conv[end]);
            cols += w;
        }
        if (end > slen) end = slen;
        // Zawroc do ostatniej spacji jesli urwalismy w srodku slowa
        if (end < slen && B->conv[end] != '\n' && full && lastSpace > pos)
            end = lastSpace;
        int len = end - pos;
        if (len > _SOL_LINE_LEN) len = _SOL_LINE_LEN;
        B->lineStart[lineCount] = (uint32_t)pos;
        B->lineLen[lineCount]   = (uint8_t)len;
        lineCount++;
        pos = end;
        if (pos < slen && (B->conv[pos] == '\n' || B->conv[pos] == ' '))
            pos++;
    }
    if (pos < slen) truncated = true;
    if (truncated) {
        // Znacznik za koncem tekstu (zapas _SOL_MARK_ROOM w conv) — wczesniej
        // dluga odpowiedz byla ucinana po cichu.
        int mpos = di + 1;
        strncpy(B->conv + mpos, _solTruncMark(), _SOL_MARK_ROOM - 2);
        B->conv[mpos + _SOL_MARK_ROOM - 2] = '\0';
        B->lineStart[lineCount] = (uint32_t)mpos;
        B->lineLen[lineCount]   = (uint8_t)strlen(B->conv + mpos);
        lineCount++;
    }

    Serial.printf("[SOL] lineCount=%d%s\n", lineCount, truncated ? " (obcieto)" : "");

    // Czekaj na puszczenie przyciskow (max 2 s)
    _solWaitRelease();
    delay(200);
    _solLastPress = millis();

    powerSetMinTimeout(_SOL_READ_SLEEP_MS);
    bool needRedraw = true;
    int scroll = min(max(0, startLine), max(0, lineCount - VISIBLE));
    unsigned long holdStart = 0;   // od kiedy trzymany UP/DN (0 = puszczony)
    // Tytul: "Rozwiazanie" (AI) albo "Offline" (lokalny solver).
    const char* title = (headerLabel && strcmp(headerLabel, "OFFLINE") == 0)
        ? _solLabel(_solT("[4] Offline", "[4] Offline", "[4] Offline", "[4] Offline"))
        : _solT("Rozwiazanie", "Solution", "Loesung", "Reseni");

    while (true) {
        // panicCheck + sen (po _SOL_READ_SLEEP_MS bez klawisza) w _solTick()
        if (_solTick()) needRedraw = true;
        if (panicTriggered()) {
            powerSetMinTimeout(0);
            return;
        }
        if (needRedraw) {
            d.clearBuffer();

            // Naglowek: "< Rozwiazanie" + przeczytane linie "8/23" (tylko gdy
            // tekst sie nie miesci na jednym ekranie)
            char pos[24] = "";   // IDF: 24 zamiast 16 (-Wformat-truncation; wynik bez zmian)
            if (lineCount > VISIBLE)
                snprintf(pos, sizeof(pos), "%d/%d", min(scroll + VISIBLE, lineCount), lineCount);
            uiHeader(d, title, true, pos);

            // Linie tekstu z obsluga poteg
            for (int i = 0; i < VISIBLE; i++) {
                int li = scroll + i;
                if (li >= lineCount) break;
                char lb[_SOL_LINE_LEN + 1];
                int ll = B->lineLen[li];
                memcpy(lb, B->conv + B->lineStart[li], ll);
                lb[ll] = '\0';
                _solDrawMathLine(d, 2, LINE_Y0 + i * LINE_H, lb);
            }

            uiScrollbar(d, scroll, lineCount, VISIBLE);

            d.sendBuffer();
            needRedraw = false;
        }

        // Przytrzymanie UP/DN przyspiesza: 1 linia, po 0.8 s strona (4 linie),
        // po 3 s 16 linii na krok — dlugie rozwiazania maja tysiace linii.
        unsigned long now = millis();
        bool upHeld = inputBtn(BTN_UP) == LOW, dnHeld = inputBtn(BTN_DOWN) == LOW;
        if (!upHeld && !dnHeld) holdStart = 0;
        else if (!holdStart) holdStart = now;
        unsigned long held = holdStart ? now - holdStart : 0;
        int step = held > 3000UL ? 16 : held > 800UL ? VISIBLE : 1;
        unsigned long interval = held > 800UL ? 110UL : 180UL;
        if (now - _solLastPress > interval) {
            if (upHeld) {
                _solLastPress = now;
                if (scroll > 0) { scroll = max(0, scroll - step); needRedraw = true; }
            } else if (dnHeld) {
                _solLastPress = now;
                int maxScroll = max(0, lineCount - VISIBLE);
                if (scroll < maxScroll) { scroll = min(maxScroll, scroll + step); needRedraw = true; }
            } else if (inputBtn(BTN_LEFT) == LOW || inputBtn(BTN_OK) == LOW) {
                _solLastPress = now;
                Serial.println("[SOL] EXIT");
                _solWaitRelease();
                delay(100);
                powerSetMinTimeout(0);   // przywroc zwykly czas auto-sleep
                return;
            }
        }
        delay(10);
    }
}

// ---------------------------------------------------------------------------
// Tresc rozwiazania na biezaco (x-resp-stream: 2).
// fw 2.2.8: od POCZATKU rozwiazania (jak w przegladarce), UP/DOWN przewija juz
// w trakcie pisania. Dojscie strzalka w dol do konca wlacza "podazanie" za
// nowymi liniami, strzalka w gore je wylacza. Po zakonczeniu przegladarka
// rozwiazania startuje w tym samym miejscu (fw 2.2.7 skakala na sam dol).
// Zawijanie przyrostowe: kazda pelna linia od serwera jest dzielona na linie
// ekranu raz (offsety w buforze odpowiedzi, B->lineStart/lineLen — przegladarka
// i tak przelicza je od nowa po zakonczeniu), wiec koszt nie rosnie z
// dlugoscia rozwiazania. Keepalive \x16 wystepuje tylko miedzy liniami.
struct _SolLive {
    int pos;        // pierwszy nieprzetworzony bajt tresci
    int lines;      // linii ekranu
    int scroll;     // pierwsza widoczna linia
    bool follow;    // przewijaj za nowymi liniami
    uint32_t lastKey;
};

#define _SOL_LIVE_IMG 0xFF   // lineLen linii z rysunkiem (zwykla linia <= _SOL_LINE_LEN)

static void _solLiveWrap(_SolBufs* B, _SolLive& L, int end, bool finished) {
    const int LINE_CHARS = 41;
    const char* buf = B->body;
    int limit = end;
    if (!finished) {   // tylko pelne linie — ostatnia moglaby urwac znak UTF-8
        while (limit > L.pos && buf[limit - 1] != '\n') limit--;
    }
    while (L.pos < limit && L.lines < _SOL_LINES_MAX - 1) {
        int a = L.pos;
        while (a < limit && buf[a] == '\x16') a++;
        int b = a;
        while (b < limit && buf[b] != '\n') b++;
        if (a == b) {   // pusta linia
            B->lineStart[L.lines] = (uint32_t)a;
            B->lineLen[L.lines] = 0;
            L.lines++;
        }
        int p = a;
        if (_solIsImgLine(buf + a, b - a)) {   // rysunek po zakonczeniu, tu podpis
            B->lineStart[L.lines] = (uint32_t)a;
            B->lineLen[L.lines] = _SOL_LIVE_IMG;
            L.lines++;
            p = b;
        }
        while (p < b && L.lines < _SOL_LINES_MAX - 1) {
            int e = p, cols = 0, lastSpace = -1;
            bool full = false;
            while (e < b) {
                if (buf[e] == ' ') lastSpace = e;
                int cl;
                const int w = _isHangul(_utf8Decode(buf + e, cl)) ? 2 : 1;
                if (cols + w > LINE_CHARS) { full = true; break; }
                e += _utf8Len((uint8_t)buf[e]);
                cols += w;
            }
            if (e > b) e = b;
            if (full && lastSpace > p) e = lastSpace;
            B->lineStart[L.lines] = (uint32_t)p;
            B->lineLen[L.lines] = (uint8_t)min(e - p, _SOL_LINE_LEN);
            L.lines++;
            p = e;
            if (p < b && buf[p] == ' ') p++;
        }
        L.pos = (b < limit) ? b + 1 : b;   // za '\n'
    }
}

static void _solLiveKeys(_SolLive& L) {
    const int VISIBLE = 4;
    const int maxScroll = max(0, L.lines - VISIBLE);
    if (millis() - L.lastKey < 180) return;
    if (inputBtn(BTN_UP) == LOW) {
        L.lastKey = millis();
        L.follow = false;
        if (L.scroll > 0) L.scroll--;
    } else if (inputBtn(BTN_DOWN) == LOW) {
        L.lastKey = millis();
        if (L.scroll < maxScroll) L.scroll++;
        if (L.scroll >= maxScroll) L.follow = true;
    }
}

static void _solDrawLive(U8G2 &d, _SolBufs* B, _SolLive& L, const char* el) {
    const int VISIBLE = 4, LINE_H = 12, LINE_Y0 = 24;
    const int maxScroll = max(0, L.lines - VISIBLE);
    if (L.follow) L.scroll = maxScroll;
    if (L.scroll > maxScroll) L.scroll = maxScroll;
    d.clearBuffer();
    char hdr[40];   // IDF: 40 zamiast 24 (-Wformat-truncation; wynik bez zmian)
    if (L.lines > VISIBLE) snprintf(hdr, sizeof(hdr), "%d/%d %s", min(L.scroll + VISIBLE, L.lines), L.lines, el);
    else snprintf(hdr, sizeof(hdr), "%s", el);
    uiHeader(d, _solT("AI pisze...", "AI writing...", "KI schreibt...", "AI pise..."), false, hdr);
    if (L.lines == 0) {
        uiSpinner(d, UI_W / 2, 40);
    } else {
        for (int i = 0; i < VISIBLE; i++) {
            const int li = L.scroll + i;
            if (li >= L.lines) break;
            if (B->lineLen[li] == _SOL_LIVE_IMG) {
                _solDrawMathLine(d, 2, LINE_Y0 + i * LINE_H, _solImgLabel());
                continue;
            }
            char lb[_SOL_LINE_LEN + 1];
            const int ll = B->lineLen[li];
            memcpy(lb, B->body + B->lineStart[li], ll);
            lb[ll] = '\0';
            // Wzory $...$ w trakcie pisania liniowo (ladne 2D po zakonczeniu).
            if (strchr(lb, '$') || strchr(lb, '\\')) {
                char lin[_SOL_LINE_LEN * 2 + 8];
                _solFormatMath(lb, lin, sizeof(lin));
                _solDrawMathLine(d, 2, LINE_Y0 + i * LINE_H, lin);
            } else {
                _solDrawMathLine(d, 2, LINE_Y0 + i * LINE_H, lb);
            }
        }
        uiScrollbar(d, L.scroll, L.lines, VISIBLE);
    }
    d.setFont(UI_FONT);
    d.sendBuffer();
}

// ---------------------------------------------------------------------------
// Sprawdz WiFi — polacz jesli nie jest polaczony (uzyj zapisanych danych)
// Zwraca true jesli polaczony. false takze po C/CE (anuluj) i panic —
// wolajacy kolejkuje wtedy zadanie jak przy braku WiFi.
// ---------------------------------------------------------------------------
// accountRegisterOnce / accountRegisterDone: net/device_account.h

// "Lacze z serwerem..." z kreconym [/-\|] — rejestracja (HTTPS, do kilkunastu
// sekund przy slabym lacu) biegnie w osobnym zadaniu na Core 0, a watek UI
// w tym czasie odswieza animacje. Wczesniej accountRegisterOnce() blokowalo
// petle UI i znaczek stal w miejscu (zgloszenie wlasciciela 2026-10-18).
//
// fw 2.2.0:
//  - stan zadania w zmiennej statycznej (nie na stosie), wiec panic moze wyjsc
//    OD RAZU — wczesniej petla czekala do konca rejestracji (do 2x pelny
//    timeout TLS), a ekran dalej pokazywal "Lacze z serwerem...",
//  - fw 2.2.1: rejestracja ZAWSZE przed pierwszym "Rozwiaz" po starcie.
//    Wycofane odkladanie jej na pozniej, gdy w NVS byl token i lokalny klucz
//    licencji: kalkulator jest przypisany do KONTA (licencje to tylko kody
//    doladowan tokenow na koncie), wiec lokalna "licencja" nic nie mowi
//    o tym, czy urzadzenie jest dalej sparowane i czy konto ma tokeny.
//    Szybsze laczenie dalo zamiast tego krzywe P-256/X25519 po stronie
//    nginx (2026-12-09). Gdy rejestracja juz trwa w tle, czekamy na nia.
static volatile bool _solRegRunning = false;
static void _solRegTaskFn(void*) {
    accountRegisterOnce();
    _solRegRunning = false;
    vTaskDelete(nullptr);
}
static void _solRegisterWithSpinner(U8G2 &d) {
    if (accountRegisterDone()) return;
    const char* msg = _solT("Lacze z serwerem...", "Contacting server...", "Verbinde mit Server...", "Pripojuji k serveru...");
    if (!_solRegRunning) {
        _solRegRunning = true;
        if (xTaskCreatePinnedToCore(_solRegTaskFn, "solReg", 16384, nullptr, 1, nullptr, 0) != pdPASS) {
            _solRegRunning = false;
            _solDrawLoading(d, msg, 0, UI_ICO_CLOUD);
            accountRegisterOnce();   // brak pamieci na zadanie — po staremu (blokujaco)
            return;
        }
    }
    int frame = 0;
    uint32_t last = 0;
    while (_solRegRunning) {
        panicCheck();
        if (panicTriggered()) return;   // zadanie dokonczy sie samo w tle
        if (last == 0 || millis() - last >= 150) {
            last = millis();
            _solDrawLoading(d, msg, frame++, UI_ICO_CLOUD);
        }
        delay(10);
    }
}

// Ustawiane przez _solNetTaskFn gdy wysylka nie dostala zadnej odpowiedzi HTTP
// (-1) — patrz komentarz tam. Kasowane po swiezym polaczeniu.
static volatile bool _solLinkSuspect = false;

// BLE (fw 3.0.0): biezaca wysylka idzie tunelem przez telefon (10.1).
// Ustawia _solEnsureNet / _solProcessQueue przed _solSendText/_solSendJpeg.
static bool _solViaPhone = false;
// [>] na ekranie „Lacze z: <SSID>" przy gotowym telefonie (10.2).
static bool _solWifiToPhone = false;

// WiFi bez oszczedzania energii na czas pracy sieciowej (fw 2.2.2).
// W domyslnym WIFI_PS_MIN_MODEM ramki do kalkulatora czekaja w AP do
// najblizszego DTIM (zwykle 100-300 ms) — przy kazdym oczekiwaniu na
// odpowiedz: SYN-ACK, odpowiedz serwera w handshake'u TLS, ACK-i przy wysylce
// zdjecia (okno TCP 5,7 KB), DNS. Wlaczane przed laczeniem/wysylka,
// przywracane zaraz po odebraniu odpowiedzi (nie na czas czytania wyniku).
// Szczyty pradu nadawania bez zmian, rosnie tylko sredni pobor na te kilka
// sekund. KALK_WIFI_FAST_PS=0 w build_flags wylacza.
#ifndef KALK_WIFI_FAST_PS
#define KALK_WIFI_FAST_PS 1
#endif
static inline void _solPsFast() {
#if KALK_WIFI_FAST_PS
    WiFi.setSleep(WIFI_PS_NONE);
#endif
}
static inline void _solPsNormal() {
#if KALK_WIFI_FAST_PS
    WiFi.setSleep(WIFI_PS_MIN_MODEM);
#endif
}

// Podpowiedz pod ekranem laczenia; nullptr = domyslna ("zadanie do kolejki").
// Ustawiana przez kalkEnsureWifi (ekran Aktualizacja — tam nie ma kolejki).
static const char* _solWifiCancelHint = nullptr;

static bool _solEnsureWifiImpl(U8G2 &d);
static bool _solEnsureWifi(U8G2 &d) {
    _solPsFast();
    const bool ok = _solEnsureWifiImpl(d);
    if (!ok) _solPsNormal();
    return ok;
}

static bool _solEnsureWifiImpl(U8G2 &d) {
    if (WiFi.status() == WL_CONNECTED) {
        const bool hasIp = WiFi.localIP() != IPAddress(0, 0, 0, 0);
        if (hasIp && !_solLinkSuspect) {
            _solRegisterWithSpinner(d);
            return !panicTriggered();
        }
        // WL_CONNECTED, ale brak IP albo poprzednia wysylka padla na transporcie:
        // zerwij skojarzenie i polacz od nowa (nizej, normalna sciezka).
        Serial.printf("[WiFi] lacze podejrzane (ip=%d suspect=%d) -> reconnect\n", (int)hasIp, (int)_solLinkSuspect);
        logEventf("WIFI", "reconnect: ip=%d suspect=%d rssi=%d", (int)hasIp, (int)_solLinkSuspect, WiFi.RSSI());
        WiFi.disconnect(false, false);
        for (int i = 0; i < 40 && WiFi.status() == WL_CONNECTED; i++) delay(25);   // begin() jest no-op, dopoki status==CONNECTED
        _solLinkSuspect = false;
        _wifiBeginAt = 0;   // swiadome rozlaczenie — nowy begin MA sie wykonac (nie "laczenie trwa")
    }

    // Sprobuj zaladowac zapisane dane
    char ssid[33] = "";
    char pass[64] = "";
    wifiLoadSaved(ssid, sizeof(ssid), pass, sizeof(pass));

    if (ssid[0] == '\0') {
        _solDrawError(d,
            _solT("Brak WiFi!", "No WiFi!", "Kein WLAN!", "Neni WiFi!"),
            _solT("Ustaw siec w menu.", "Set network in menu.", "WLAN im Menue einstellen.", "Nastavte sit v menu."));
        return false;
    }

    // Proba polaczenia (z cache BSSID+kanal dla szybszego reconnectu)
    char ln[48];
    snprintf(ln, sizeof(ln), _solT("Lacze z: %s", "Connecting: %s", "Verbinde: %s", "Pripojuji: %s"), ssid);

    // Auto-connect z loop() (3 s po wejsciu w menu) moze wlasnie trwac —
    // drugi WiFi.begin zerwalby swiezo nawiazane skojarzenie (ASSOC_LEAVE) i
    // hotspot iPhone odrzucalby kolejne proby przez kilkanascie sekund.
    const bool joining = wifiJoinInProgress();
    if (joining) {
        Serial.println("[WiFi] dolaczam do trwajacego laczenia (bez nowego begin)");
    } else {
        wifiStaOnLimited();         // STA + TxPower (KALK_WIFI_TX_POWER)
        wifiFastBegin(ssid, pass);  // cache BSSID+kanal pomija skan (~1-3s)
    }

    (void)inputKeyConsume(KEY_CCE);   // stare zbocze C/CE nie moze od razu anulowac
    unsigned long start = joining ? (unsigned long)_wifiBeginAt : millis();
    unsigned long lastFrame = 0;
    int frame = 0;
    bool fellBack = false;
    while (WiFi.status() != WL_CONNECTED) {
        unsigned long elapsed = millis() - start;
        // Panic / C/CE (anuluj) sprawdzane w trakcie czekania — bez snu:
        // to tylko kilkanascie sekund tuz po nacisnieciu klawisza.
        inputScan();
        panicCheck();
        if (panicTriggered() || inputKeyConsume(KEY_CCE)) {
            memset(pass, 0, sizeof(pass));
            return false;
        }
        if (blePhoneOnline() && bleNetPref() != BLE_NET_WIFI && inputKeyConsume(KEY_ARROW)) {
            memset(pass, 0, sizeof(pass));
            _solWifiToPhone = true;   // [>] przez telefon — przerwij laczenie Wi-Fi
            return false;
        }
        // Hint (BSSID+kanal) moze byc nieaktualny nawet dla tej samej sieci
        // (AP zmienil kanal, restart routera). Jesli po 6s wciaz nic — raz
        // sprobuj zwyklego begin bez hinta, zamiast czekac caly timeout i
        // oddawac "zle haslo" mimo poprawnych danych.
        // Tylko gdy hint faktycznie byl uzyty — bez niego fallback to tylko
        // zbedny disconnect+begin, ktory drazni AP.
        // fw 2.2.0: od razu, gdy sterownik zglosi NO_AP_FOUND (AP zmienil kanal) —
        // bez czekania pelnych 6 s.
        if (!fellBack && _wifiHintUsed && (elapsed > 6000 || _wifiHintStale)) {
            fellBack = true;
            Serial.printf("[WiFi] fast begin nie polaczyl (%s), fallback bez hinta\n", _wifiHintStale ? "NO_AP_FOUND" : "6s");
            WiFi.disconnect(false, false);
            delay(50);
            WiFi.begin(ssid, pass);
            _wifiHintUsed = false;
        }
        if (elapsed > 20000) {
            memset(pass, 0, sizeof(pass));
            logEventf("WIFI", "connect timeout 20s reason=%u n=%u", (unsigned)wifiLastDiscReason(), (unsigned)_wifiDiscCount);
            _solDrawError(d,
                _solT("Blad WiFi!", "WiFi failed!", "WLAN Fehler!", "Chyba WiFi!"),
                _solT("Sprawdz haslo.", "Check password.", "Passwort pruefen.", "Zkontrolujte heslo."));
            return false;
        }
        if (lastFrame == 0 || millis() - lastFrame >= 150) {
            lastFrame = millis();
            _solDrawLoading(d, ln, frame++, UI_ICO_WIFI, nullptr,
                _solWifiCancelHint ? _solWifiCancelHint :
                (blePhoneOnline() && bleNetPref() != BLE_NET_WIFI) ?
                _solT("[>] przez telefon   C/CE = do kolejki", "[>] via phone   C/CE = to queue", "[>] ueber Telefon   C/CE = Warteschlange", "[>] pres telefon   C/CE = do fronty") :
                _solT("C/CE = anuluj (zadanie do kolejki)", "C/CE = cancel (task to queue)", "C/CE = abbrechen (in Warteschlange)", "C/CE = zrusit (uloha do fronty)"));
        }
        delay(30);
    }
    memset(pass, 0, sizeof(pass));
    wifiSaveBssidChannel();      // zapisz BSSID+kanal do NVS na nastepny raz
    wifiApplyDnsFallback();      // zapasowy DNS (slot 1), DHCP nietkniete
    _solRegisterWithSpinner(d);  // zarejestruj device po pierwszym polaczeniu
    return !panicTriggered();
}

// Publiczne laczenie z WiFi dla innych ekranow (Ustawienia -> Aktualizacja):
// ta sama sciezka co przy rozwiazywaniu zadania (zapisane sieci, cache BSSID,
// ekran postepu, C/CE = anuluj, "Brak WiFi! Ustaw siec w menu.", rejestracja).
// Po sukcesie WiFi zostaje polaczone z oszczedzaniem energii wylaczonym na
// czas pracy sieciowej — po niej wolajacy wywoluje kalkWifiPsNormal()
// (jak ekran zadania po odebraniu odpowiedzi). Dalej WiFi zyje wg wifiKeep.
bool kalkEnsureWifi(U8G2 &d) {
    _solWifiCancelHint = _solT("C/CE = anuluj", "C/CE = cancel", "C/CE = abbrechen", "C/CE = zrusit");
    const bool ok = _solEnsureWifi(d);
    _solWifiCancelHint = nullptr;
    return ok;
}

void kalkWifiPsNormal() {
    _solPsNormal();
}

// ---------------------------------------------------------------------------
// Wybor transportu (docs/ble-protocol.md 10.2): Wi-Fi albo tunel przez telefon
// wg ustawienia „Wysylka zadan" (netPref). Zwraca true, gdy jest transport;
// _solViaPhone mowi ktory. false = do kolejki offline (jak dawniej).
// ---------------------------------------------------------------------------
static bool _solUsePhone(U8G2 &d) {
    if (!bleConnected()) {
        if (!bleHasBonds()) return false;
        if (!phoneWaitForPhone(d, 20000)) return false;   // „Czekam na telefon..."
    }
    if (!blePhoneOnline()) {
        phoneShowOffline(d);                               // „Telefon bez internetu"
        return false;
    }
    WiFi.mode(WIFI_OFF);   // cale radio dla BLE na czas wysylki (10.2, 13.1)
    _solViaPhone = true;
    return true;
}

static bool _solEnsureNet(U8G2 &d) {
    _solViaPhone = false;
    _solWifiToPhone = false;
    const uint8_t pref = bleNetPref();
    if (pref == BLE_NET_WIFI || !bleStackRunning() || !bleHasBonds()) return _solEnsureWifi(d);   // jak przed BLE
    if (pref == BLE_NET_PHONE && blePhoneOnline()) return _solUsePhone(d);
    if (WiFi.status() == WL_CONNECTED) return _solEnsureWifi(d);
    char ssid[33] = "", pass[64] = "";
    wifiLoadSaved(ssid, sizeof(ssid), pass, sizeof(pass));
    memset(pass, 0, sizeof(pass));
    if (ssid[0]) {
        // Wi-Fi jak dzis; brak zapisanej sieci = od razu telefon (bez „Brak WiFi!").
        if (_solEnsureWifi(d)) return true;
        if (panicTriggered()) return false;
    }
    // „Wi-Fi sie nie da": brak sieci / nieudane laczenie / C/CE / [>].
    if (pref == BLE_NET_ASK && !_solWifiToPhone) {
        if (!bleConnected() && !phoneWaitForPhone(d, 20000)) return false;
        if (!blePhoneOnline()) { phoneShowOffline(d); return false; }
        if (!phoneAskRelay(d)) return false;   // „Wyslac przez telefon?" (C/CE = kolejka)
    }
    return _solUsePhone(d);
}

// ---------------------------------------------------------------------------
// Wysylka zadania do /api/device/solve — JEDNA wspolna sciezka dla tekstu
// i zdjecia (wczesniej dwie kopie z osobnymi parserami).
//
// Wynik:
//   _SOL_RES_OK    — rozwiazanie dotarlo, zapisane w historii i pokazane,
//   _SOL_RES_RETRY — blad przejsciowy: transport (httpCode <= 0), 429, 5xx
//                    -> zadanie moze trafic do kolejki offline,
//   _SOL_RES_FATAL — blad trwaly: pozostale 4xx (402 tokeny, 403 licencja/
//                    blokada, 413 za duze...), 200 bez rozwiazania
//                    -> ponawianie nic nie da, NIE kolejkowac.
// Bledow nie rysuje (robi to wolajacy — wie, co sie stalo z zadaniem).
//
// x-request-id: to samo id przy pierwszej wysylce i przy kazdym ponowieniu
// z kolejki — serwer w ciagu ~20 min zwraca zapisany wynik bez ponownego
// pobierania tokenow (np. gdy odpowiedz zginela po stronie sieci).
// ---------------------------------------------------------------------------
enum : uint8_t { _SOL_RES_OK = 0, _SOL_RES_RETRY = 1, _SOL_RES_FATAL = 2 };
#define _SOL_HTTP_NOMEM  (-1000)   // lokalny brak pamieci (nie kod HTTP)

struct _SolSendRes {
    uint8_t kind;      // _SOL_RES_*
    int     http;      // kod HTTP (<= 0 = blad transportu, _SOL_HTTP_NOMEM)
    char    msg[64];   // komunikat bledu z serwera ("error"), moze byc pusty
};

// Kontekst dla _solNetTaskFn — http.POST() biegnie na Core 0, zeby petla UI
// (Core 1, main.cpp) mogla sprawdzac panic w trakcie najdluzszego czekania
// (serwer generuje odpowiedz AI — bywa to kilka-kilkanascie sekund). Watek
// glowny ZAWSZE czeka na ctx.done przed wyjsciem z _solPostSolve (zero
// wspoldzielonych buforow po powrocie — body/http/client zyja tylko
// wewnatrz tej funkcji, nigdy nie "uciekaja" do tla po jej zakonczeniu).
struct _SolNetTaskCtx {
    HTTPClient* http;
    WiFiClientSecure* client;
    const uint8_t* body;
    size_t bodyLen;
    // Naglowki zadania — HTTPClient::begin() je czysci, a przy przejsciu na
    // inny serwer (server_select.h) begin() wolamy drugi raz.
    const char* contentType;
    const char* licKey;
    const char* devToken;
    const char* reqId;
    char* rbuf;            // tresc odpowiedzi (PSRAM, _SOL_BODY_MAX + 1)
    size_t rlen;
    bool rOverflow;        // odpowiedz wieksza niz bufor (obcieta)
    bool rIncomplete;      // przerwane / limit czasu przed koncem tresci
    volatile size_t rProgress;   // odebrane bajty — do ekranu oczekiwania
    // x-resp-stream: 2 (fw 2.2.7): tresc rozwiazania na biezaco miedzy \x02 a \x03,
    // po \x03 koncowy JSON. -1 = jeszcze nie bylo znacznika.
    volatile int rTextStart;     // indeks pierwszego bajtu tresci (po \x02)
    volatile int rTextEnd;       // indeks znacznika \x03
    volatile bool done;
    volatile bool abort;   // panic — przerwij miedzy probami DNS
    int httpCode;
    bool viaPhone;         // tunel przez telefon (BLE) zamiast Wi-Fi
};

// Tresc odpowiedzi kawalkami (tyle ile jest w buforze TCP) prosto do PSRAM —
// zamiast http.getString(), ktore przy duzych odpowiedziach realokuje String
// w kolko (tests.h: przy 85+ KB zwracal uciete body). Zapytanie idzie jako
// HTTP/1.0 (useHTTP10), wiec serwer/nginx nie uzywa chunked: koniec tresci =
// Content-Length albo zamkniecie polaczenia. Przy odpowiedzi strumieniowej
// (x-resp-stream) przed JSON-em przychodza spacje co 10 s — JSON je toleruje.
static void _solReadBody(_SolNetTaskCtx* ctx) {
    HTTPClient& http = *ctx->http;
    const int expected = http.getSize();   // -1 = do zamkniecia polaczenia
    WiFiClient* stream = http.getStreamPtr();
    size_t total = 0;
    bool complete = false;
    const uint32_t tStart = millis();
    uint32_t lastData = tStart;
    while (stream && !ctx->abort) {
        if (expected >= 0 && total >= (size_t)expected) { complete = true; break; }
        // int, nie size_t: WiFiClientSecure::available() po zamknieciu TLS przez
        // serwer zwraca kod bledu < 0 (fw 2.1.4 bral to za "duzo danych", czytal
        // 0 B i uznawal pelna odpowiedz za niepelna -> "HTTP 200" jako blad).
        int avail = stream->available();
        if (avail > 0) {
            size_t room = _SOL_BODY_MAX - total;
            if (room == 0) { ctx->rOverflow = true; break; }
            int n = stream->readBytes(ctx->rbuf + total, (size_t)avail < room ? (size_t)avail : room);
            if (n <= 0) { complete = (expected < 0); break; }   // polaczenie wlasnie zamkniete
            // Znaczniki tresci strumieniowej (\x02 start, \x03 koniec) w nowych bajtach.
            if (ctx->rTextEnd < 0) {
                for (size_t q = total; q < total + (size_t)n; q++) {
                    const char c = ctx->rbuf[q];
                    if (c == '\x02' && ctx->rTextStart < 0) ctx->rTextStart = (int)q + 1;
                    else if (c == '\x03' && ctx->rTextStart >= 0) { ctx->rTextEnd = (int)q; break; }
                }
            }
            total += (size_t)n;
            ctx->rProgress = total;
            lastData = millis();
        } else if (avail < 0 || !stream->connected()) {
            complete = (expected < 0);       // zamkniecie = koniec (HTTP/1.0)
            break;
        } else {
            uint32_t now = millis();
            if (now - tStart > _SOL_BODY_TOTAL_MS) break;
            // Bez Content-Length: JSON zakonczony '}' i 1.5 s ciszy = koniec,
            // nawet gdyby zamkniecie polaczenia nie dotarlo (serwer po JSON-ie
            // niczego juz nie wysyla — spacje keepalive ida tylko PRZED nim).
            // W trakcie tresci strumieniowej (\x02 bez \x03) '}' moze byc czescia
            // rozwiazania — koniec rozpoznajemy dopiero po \x03.
            if (expected < 0 && total > 0 && now - lastData > 1500 &&
                (ctx->rTextStart < 0 || ctx->rTextEnd >= 0)) {
                size_t k = total;
                while (k > 0 && isspace((uint8_t)ctx->rbuf[k - 1])) k--;
                if (k > 0 && ctx->rbuf[k - 1] == '}') { complete = true; break; }
            }
            delay(5);
        }
    }
    ctx->rbuf[total] = '\0';
    ctx->rlen = total;
    ctx->rIncomplete = !complete && !ctx->rOverflow;
    Serial.printf("[SOL] tresc %u B / %d w %lu ms%s%s\n", (unsigned)total, expected,
                  (unsigned long)(millis() - tStart), ctx->rOverflow ? " (za duza)" : "",
                  ctx->rIncomplete ? " (niepelna)" : "");
}

// Adres + naglowki zadania solve na wskazany serwer (server_select.h).
static void _solBeginRequest(_SolNetTaskCtx* ctx, int srvIdx) {
    HTTPClient& http = *ctx->http;
    String url = String("https://") + serverHost(srvIdx) + "/api/device/solve";
    http.begin(*ctx->client, url);
    http.addHeader("Content-Type", ctx->contentType);
    http.addHeader("x-api-key", KALK_API_KEY);
    http.addHeader("x-device-id", _solDeviceId());
    http.addHeader("x-fw-version", FW_VERSION);
    if (ctx->licKey[0]) http.addHeader("x-license-key", ctx->licKey);
    http.addHeader("x-solve-mode", String((int)kalkSettings.solveMode));
    // "Myslenie AI" (Ustawienia -> Rozwiazywanie). Auto = bez naglowka (serwer
    // uzywa SOLVE_REASONING_EFFORT albo domyslnego zachowania modelu).
    {
        static const char* const effort[] = {nullptr, "minimal", "low", "medium", "high"};
        if (kalkSettings.aiEffort >= 1 && kalkSettings.aiEffort <= 4)
            http.addHeader("x-ai-effort", effort[kalkSettings.aiEffort]);
    }
    http.addHeader("x-language", kalkLangCode(kalkSettings.language));   // pl..it, ko (settings_screen.h)
    if (ctx->devToken[0]) http.addHeader("x-device-token", ctx->devToken);
    if (ctx->reqId && ctx->reqId[0]) http.addHeader("x-request-id", ctx->reqId);
    // Naglowki od razu, tresc gdy AI skonczy (+ spacje co 10 s) — patrz _solReadBody.
    // "2" (fw 2.2.7): dodatkowo tresc rozwiazania na biezaco — patrz
    // respondSolve w website/src/app/api/device/solve/route.ts.
    http.addHeader("x-resp-stream", "2");
    http.addHeader("x-figures", "1");   // umiem pokazac rysunek "@IMG ..." (fw 2.5.0)
    http.useHTTP10(true);
    http.setTimeout(_SOL_HTTP_TIMEOUT_MS);
    http.setConnectTimeout(12000);   // domyslnie 5000 ms -> "start_ssl_client: -1" na slabym lacu
}

#ifndef _SOL_NET_STACK
#define _SOL_NET_STACK 16384
#endif

static void _solNetTaskFn(void* arg) {
    _SolNetTaskCtx* ctx = (_SolNetTaskCtx*)arg;
    // Najpierw realny DNS (z 3 strategiami) — wczesniej "-1 connection
    // refused" bralo sie z "hostByName(): DNS Failed" w srodku HTTPClient::POST
    // po ~13 s; teraz gdy DNS naprawde nie dziala, od razu oddajemy blad
    // transportu (zadanie idzie do kolejki) zamiast czekac drugi raz.
    // Do 2 prob polaczenia: -1 oznacza, ze nic jeszcze nie poszlo do serwera
    // (timeout polaczenia / TLS), wiec powtorka nie dubluje zadania. Przy
    // slabym lacu (hotspot z telefonu, RSSI -60..-70) pierwsze SYN-y gina.
    //
    // Serwer: najszybszy z server_select.h (pomiar co kilka godzin). Gdy
    // serwer posredniczacy nie odpowie, druga proba idzie od razu do
    // glownego (x-request-id chroni przed podwojnym pobraniem tokenow).
    int code = -1;
    // Tunel (10.1): zawsze host indeksu 0 (server_select dotyczy tylko Wi-Fi),
    // DNS robi telefon. WiFiClientSecure w tym zadaniu laczy sie przez telefon.
    const bool phone = ctx->viaPhone && bleRelayBegin();
    if (!phone) serverRefreshIfStale(&ctx->abort);
    int srv = phone ? 0 : serverSolveIndex();
    for (int attempt = 0; attempt < 2 && !ctx->abort && (phone || !ctx->viaPhone); attempt++) {
        _solBeginRequest(ctx, srv);
        if (!phone && !wifiEnsureDns(serverHost(srv), &ctx->abort)) {
            if (srv != 0 && !ctx->abort) { serverMarkFailed(srv); srv = 0; continue; }
            break;
        }
        if (ctx->abort) break;
        code = ctx->http->POST((uint8_t*)ctx->body, ctx->bodyLen);
        if (code != -1) break;
        // Tekst bledu mbedTLS/gniazda rozroznia timeout TCP, timeout handshake'u
        // i blad weryfikacji certyfikatu (fw 2.2.0).
        char tlsErr[48] = "";
        ctx->client->lastError(tlsErr, sizeof(tlsErr));
        Serial.printf("[SOL] polaczenie z %s nieudane (proba %d/2): %s\n", serverHost(srv), attempt + 1, tlsErr);
        logEventf("SOL", "connect fail %s try %d/2 rssi=%d %s", serverHost(srv), attempt + 1, WiFi.RSSI(), tlsErr);
        if (srv != 0) { serverMarkFailed(srv); srv = 0; }
    }
    // Zero odpowiedzi HTTP mimo WL_CONNECTED = lacze prawdopodobnie martwe
    // (polowiczne skojarzenie, brak IP po DHCP). Oznacz, zeby nastepne
    // _solEnsureWifi() zerwalo i odnowilo polaczenie zamiast ufac fladze
    // WL_CONNECTED — wczesniej siec zostawala martwa do restartu.
    if (code == -1 && !ctx->abort && !phone) _solLinkSuspect = true;
    if (code > 0) _solReadBody(ctx);
    if (phone) bleRelayEnd();
    // Pomiar zapasu stosu (fw 2.2.2) — 32 KB to duzo wewnetrznego RAM, z ktorego
    // korzysta tez mbedTLS. Po kilku zadaniach (tekst + zdjecie) widac w logu,
    // ile realnie trzeba; zmniejszac dopiero na podstawie tych liczb.
    {
        const unsigned hw = (unsigned)uxTaskGetStackHighWaterMark(nullptr);
        Serial.printf("[SOL] stos solPost: zapas %u B z %u\n", hw, (unsigned)_SOL_NET_STACK);
        if (hw < 3072) logEventf("SOL", "stos solPost zapas tylko %u B", hw);   // ostrzezenie do panelu
    }
    ctx->httpCode = code;
    ctx->done = true;
    vTaskDelete(nullptr);
}

static _SolSendRes _solPostSolve(U8G2 &d, const char* contentType,
                                 const uint8_t* body, size_t bodyLen,
                                 const char* reqId, const String& histQuestion) {
    _SolSendRes res;
    res.kind = _SOL_RES_FATAL;
    res.http = 0;
    res.msg[0] = '\0';

    _SolBufs* B = _solGetBufs();
    if (!B) { res.kind = _SOL_RES_RETRY; res.http = _SOL_HTTP_NOMEM; return res; }

    char licKey[40];
    wifiLoadLicense(licKey, sizeof(licKey));

    // Diagnostyka start_ssl_client: -1 (2026-10-17) — TLS po 2x camera init/deinit
    // bywa failuje; sprawdzamy czy to faktycznie brak pamieci DMA-zdolnej (internal),
    // nie PSRAM (oba bufory, kamery i solve, juz sa w PSRAM).
    Serial.printf("[SOL] heap free=%u largest_internal=%u psram_free=%u\n",
        (unsigned)ESP.getFreeHeap(),
        (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL),
        (unsigned)ESP.getFreePsram());

    WiFiClientSecure client;
    client.setCACert(KALKMATE_CA_CERT);
    client.setTimeout(60);
    HTTPClient http;
    char devToken[68] = "";
    wifiLoadDeviceToken(devToken, sizeof(devToken));

    Serial.printf("[SOL] POST %u B, req=%s\n", (unsigned)bodyLen, (reqId && reqId[0]) ? reqId : "-");

    // POST na Core 0 — watek UI tu nizej tylko czeka i co ~30ms sprawdza
    // panic + odswieza animacje, zamiast siedziec zablokowany w http.POST()
    // (poprzednio: panic byl martwy przez caly czas generowania odpowiedzi
    // AI, czesto najdluzszy moment calego dzialania kalkulatora).
    _SolNetTaskCtx ctx;
    ctx.http = &http;
    ctx.client = &client;
    ctx.body = body;
    ctx.bodyLen = bodyLen;
    ctx.contentType = contentType;
    ctx.licKey = licKey;
    ctx.devToken = devToken;
    ctx.reqId = reqId;
    ctx.rbuf = B->body;
    ctx.rbuf[0] = '\0';
    ctx.rlen = 0;
    ctx.rOverflow = false;
    ctx.rIncomplete = false;
    ctx.rProgress = 0;
    ctx.rTextStart = -1;
    ctx.rTextEnd = -1;
    ctx.done = false;
    ctx.abort = false;
    ctx.httpCode = 0;
    ctx.viaPhone = _solViaPhone;
    TaskHandle_t netTask = nullptr;
    bleSolveEvent("sending", _solViaPhone, reqId);   // evt solve bez tresci (9.10)
    // 12288 B (jak w remote_session.h) wystarcza na malutka ramke (~2.7KB) —
    // tu TLS obsluguje payload do ~190KB (zdjecie), duzo wiecej wewnetrznego
    // buforowania w HTTPClient/mbedTLS. 12KB realnie przepelnialo stos i
    // korumpowalo pamiec (Guru Meditation "Stack canary watchpoint triggered
    // (loopTask)", zdjecie 2026-10-18, zero zwiazku z panic — crash przy
    // normalnym solve). Dajemy duzy zapas, ESP32-S3 ma na to miejsce.
    // fw 2.2.6: 16 KB zamiast 32 KB. Pomiar na sprzecie (zdjecie 100 KB, TLS,
    // 2026-12-11): zapas 29144 B z 32768, czyli uzyte ~3.6 KB — 16 KB to ponad
    // 4x zapasu, a odzyskane 16 KB wewnetrznego RAM zostaje dla mbedTLS.
    BaseType_t taskOk = xTaskCreatePinnedToCore(_solNetTaskFn, "solPost", _SOL_NET_STACK, &ctx, 1, &netTask, 0);
    if (taskOk != pdPASS) {
        // Brak pamieci na zadanie (bardzo malo prawdopodobne, ale bez tego
        // ponizsza petla czekalaby na ctx.done w nieskonczonosc) — wracamy
        // do zwyklego, blokujacego POST na tym samym watku.
        Serial.println("[SOL] xTaskCreate failed — fallback na blokujacy POST");
        logEvent("SOL", "xTaskCreate failed, fallback blocking POST");
        _solBeginRequest(&ctx, 0);
        ctx.httpCode = wifiEnsureDns() ? http.POST((uint8_t*)body, bodyLen) : -1;
        if (ctx.httpCode > 0) _solReadBody(&ctx);
        ctx.done = true;
    }

    bool panicAborted = false;
    uint32_t lastFrame = 0;
    const uint32_t waitStart = millis();   // licznik sekund w naglowku
    _SolLive live = {0, 0, 0, false, 0};
    _solPsFast();   // takze dla kolejki offline (bez _solEnsureWifi przed kazda pozycja)
    while (!ctx.done) {
        panicCheck();
        if (panicTriggered() && !panicAborted) {
            panicAborted = true;
            ctx.abort = true;   // przerwie petle prob DNS miedzy strategiami
            // fw 2.2.0: shutdown() gniazda zamiast client.stop() — stop() zwalnial
            // kontekst mbedTLS (bufory, memset) z TEGO watku, gdy zadanie na
            // Core 0 moglo byc wlasnie w mbedtls_ssl_read/handshake (ryzyko
            // use-after-free / Guru Meditation). Po shutdown() zadanie dostaje
            // blad recv/send i konczy sie samo; http.end() sprzata nizej.
            // TODO(hw): sprawdzic panic w trakcie POST — fd() z kalk/http.h musi byc
            // gniazdem lwIP, na ktorym mbedTLS w zadaniu solPost dostanie blad.
            const int fd = client.fd();
            if (fd >= 0) shutdown(fd, SHUT_RDWR);
            // Od razu pokaz kalkulator (zamiast zamrozonego "AI rozwiazuje" do
            // konca sprzatania w tle).
            panicShowCalculator(d);
        }
        if (!panicAborted && ctx.rTextStart >= 0) {
            // Tresc rozwiazania przychodzi na biezaco — od poczatku, z przewijaniem.
            inputScan();
            if (live.pos == 0) live.pos = ctx.rTextStart;
            const int scrollBefore = live.scroll;
            _solLiveKeys(live);
            if (live.scroll != scrollBefore || millis() - lastFrame >= 150) {
                lastFrame = millis();
                char el[12];
                snprintf(el, sizeof(el), "%lus", (unsigned long)((millis() - waitStart) / 1000UL));
                const bool fin = ctx.rTextEnd >= 0;
                _solLiveWrap(B, live, fin ? ctx.rTextEnd : (int)ctx.rProgress, fin);
                _solDrawLive(d, B, live, el);
            }
        } else if (!panicAborted && millis() - lastFrame >= 150) {
            lastFrame = millis();
            char el[12];
            snprintf(el, sizeof(el), "%lus", (unsigned long)((millis() - waitStart) / 1000UL));
            d.clearBuffer();
            uiHeader(d, _solTitleSolve(), false, el);
            d.setFont(UI_FONT);
            const char* m = _solFit(d, _solT("AI rozwiazuje zadanie", "AI solving problem", "KI loest die Aufgabe", "AI resi ulohu"), 236);
            int x = (UI_W - (d.getStrWidth(m) + 12)) / 2;
            d.setBitmapMode(1);
            d.drawXBM(x, 23, 8, 8, UI_ICO_CLOUD);
            d.setBitmapMode(0);
            d.drawStr(x + 12, 31, m);
            uiSpinner(d, UI_W / 2, 42);
            d.setFont(UI_FONT_SMALL);
            // Odbior dlugiej odpowiedzi — pokaz ile juz przyszlo (spacje
            // keepalive to pojedyncze bajty, wiec dopiero od 1 KB).
            size_t got = ctx.rProgress;
            char kb[24];
            if (got >= 1024) snprintf(kb, sizeof(kb), "%u KB", (unsigned)(got / 1024));
            uiCenter(d, 58, got >= 1024 ? kb : _solT("Prosze czekac", "Please wait", "Bitte warten", "Prosim cekejte"));
            d.setFont(UI_FONT);
            d.sendBuffer();
        }
        delay(30);
    }
    // UWAGA: petla czeka na ctx.done BEZ WYJATKU (zaden "safety break") —
    // ctx jest na stosie tej funkcji; task pisze do niej az do vTaskDelete().
    // Przedwczesny return zostawilby wskaznik-zombie dla wciaz dzialajacego
    // taska = realna korupcja stosu. client.stop() w praktyce odblokowuje
    // blokujace gniazdo lwIP niemal od razu; w najgorszym razie i tak czeka
    // sie nie dluzej niz standardowy timeout HTTPClienta sprzed tej zmiany.

    memset(devToken, 0, sizeof(devToken));   // task skonczyl — token juz niepotrzebny
    _solPsNormal();   // odpowiedz odebrana — z powrotem modem sleep

    int httpCode = ctx.httpCode;
    bleSolveEvent(httpCode == 200 ? "done" : "error", _solViaPhone, reqId, httpCode > 0 ? httpCode : 0);
    res.http = httpCode;
    if (httpCode <= 0) {
        http.end();
        if (panicAborted) {
            Serial.println("[SOL] przerwano przyciskiem panic");
            logEvent("SOL", "aborted by panic");
        } else {
            // RSSI dolaczony do diagnozy "start_ssl_client: -1" (2026-10-18) —
            // slaby sygnal to jeden z podejrzanych o powtarzalne zrywanie
            // polaczenia TLS mimo ze WiFi pokazuje "polaczone".
            Serial.printf("[SOL] blad transportu %d, RSSI=%d\n", httpCode, WiFi.RSSI());
            logEventf("SOL", "transport %d (body %u B) RSSI=%d", httpCode, (unsigned)bodyLen, WiFi.RSSI());
        }
        res.kind = _SOL_RES_RETRY;
        return res;
    }

    http.end();
    if (panicAborted) {   // panic w trakcie odbioru tresci
        Serial.println("[SOL] przerwano przyciskiem panic");
        logEvent("SOL", "aborted by panic");
        res.kind = _SOL_RES_RETRY;
        return res;
    }
    // Odpowiedz strumieniowa: HTTP 200 poszlo zanim AI skonczylo, prawdziwy
    // wynik (np. 502) jest w polu "status" na koncu tresci. Przy tresci na
    // biezaco (x-resp-stream: 2) koncowy JSON zaczyna sie po \x03 — szukamy
    // kluczy tylko tam, nie w samym rozwiazaniu.
    const char* json = ctx.rTextEnd >= 0 ? B->body + ctx.rTextEnd + 1 : B->body;
    int bodyStatus;
    if (_solJsonGetInt(json, "status", &bodyStatus) && bodyStatus >= 100 && bodyStatus <= 599) {
        httpCode = bodyStatus;
        res.http = httpCode;
    }
    Serial.printf("[SOL] HTTP %d, resp len=%u\n", httpCode, (unsigned)ctx.rlen);
    if (ctx.rIncomplete && !ctx.rOverflow) {
        // Polaczenie zerwane przed koncem tresci — jak blad transportu:
        // kolejka offline ponowi z tym samym x-request-id (serwer odda wynik
        // z cache bez ponownego pobrania tokenow).
        logEventf("SOL", "niepelna tresc %u B RSSI=%d", (unsigned)ctx.rlen, WiFi.RSSI());
        res.kind = _SOL_RES_RETRY;
        return res;
    }

    bool hasSol = false, solTrunc = false, streamed = false;
    if (httpCode == 200) {
        if (ctx.rTextStart >= 0 && ctx.rTextEnd >= 0 && strstr(json, "\"streamed\":true")) {
            // Rozwiazanie przyszlo strumieniem (bez pola "solution" w JSON-ie).
            streamed = true;
            size_t o = 0;
            for (int q = ctx.rTextStart; q < ctx.rTextEnd && o < _SOL_SOLUTION_MAX; q++) {
                const char c = B->body[q];
                if (c == '\x16') continue;   // keepalive w trakcie tresci
                B->resp[o++] = c;
            }
            while (o > 0 && (B->resp[o - 1] == '\n' || B->resp[o - 1] == ' ')) o--;
            B->resp[o] = '\0';
            hasSol = o > 0;
            solTrunc = (ctx.rTextEnd - ctx.rTextStart) > (int)_SOL_SOLUTION_MAX;
        } else {
            hasSol = _solJsonGetString(json, "solution", B->resp, _SOL_SOLUTION_MAX + 1, &solTrunc);
        }
        // Bufor surowego JSON-a przepelniony: string nie ma zamykajacego '"',
        // _solJsonUnescape konczy na NUL — mamy poczatek rozwiazania.
        if (ctx.rOverflow) solTrunc = true;
    } else {
        _solJsonGetString(json, "error", res.msg, sizeof(res.msg));
    }

    if (httpCode == 200) {
        if (!hasSol) return res;   // FATAL: "Brak odpowiedzi"
        if (solTrunc) {
            size_t l = strlen(B->resp);
            snprintf(B->resp + l, _SOL_MARK_ROOM, "\n%s", _solTruncMark());
        }
        res.kind = _SOL_RES_OK;
        if (!historySave(histQuestion, String(B->resp))) Serial.println("[SOL] historia: wpis pominiety");
        // Po tresci na biezaco uzytkownik juz czytal koniec — przegladarka
        // startuje tam, gdzie skonczyl podglad (strzalka w gore = poczatek).
        _solDisplaySolution(d, B->resp, "AI", streamed ? live.scroll : 0);
        return res;
    }
    if (httpCode == 429 || (httpCode >= 500 && httpCode <= 599)) res.kind = _SOL_RES_RETRY;
    return res;
}

static _SolSendRes _solSendText(U8G2 &d, const char* taskText, const char* reqId) {
    String body;
    body.reserve(strlen(taskText) + 48);
    body = "{\"mode\":\"text\",\"text\":\"";
    _solJsonEscapeAppend(body, taskText);
    body += "\"}";
    return _solPostSolve(d, "application/json", (const uint8_t*)body.c_str(), body.length(),
                         reqId, String(taskText));
}

// jpegBuf zarzadzany przez wywolujacego (nie zwalniany tu).
static _SolSendRes _solSendJpeg(U8G2 &d, const uint8_t* jpegBuf, size_t jpegLen, const char* reqId) {
    // Zbuduj multipart body w PSRAM
    static const char _mpHdr[] =
        "--KalkMateB\r\n"
        "Content-Disposition: form-data; name=\"image\"; filename=\"photo.jpg\"\r\n"
        "Content-Type: image/jpeg\r\n"
        "\r\n";
    static const char _mpFtr[] = "\r\n--KalkMateB--\r\n";
    const size_t hdrLen  = sizeof(_mpHdr) - 1;
    const size_t ftrLen  = sizeof(_mpFtr) - 1;
    size_t bodySize = hdrLen + jpegLen + ftrLen;
    uint8_t* bodyBuf = (uint8_t*)ps_malloc(bodySize);
    if (!bodyBuf) {
        _SolSendRes r;
        r.kind = _SOL_RES_RETRY;
        r.http = _SOL_HTTP_NOMEM;
        r.msg[0] = '\0';
        return r;
    }
    memcpy(bodyBuf,                    _mpHdr, hdrLen);
    memcpy(bodyBuf + hdrLen,           jpegBuf, jpegLen);
    memcpy(bodyBuf + hdrLen + jpegLen, _mpFtr, ftrLen);

    _SolSendRes r = _solPostSolve(d, "multipart/form-data; boundary=KalkMateB",
                                  bodyBuf, bodySize, reqId, String("[Zdjecie]"));
    free(bodyBuf);
    return r;
}

// Ekran bledu wysylki: tytul wg kodu HTTP, komunikat serwera, note = co sie
// stalo z zadaniem (np. "w kolejce").
static void _solShowSendError(U8G2 &d, const _SolSendRes& r, const char* note) {
    if (panicTriggered()) return;
    const int c = r.http;
    const char* l1;
    const char* l2 = r.msg;
    if (c == _SOL_HTTP_NOMEM)       l1 = _solT("Brak pamieci!", "Out of memory!", "Kein Speicher!", "Malo pameti!");
    else if (c <= 0 && _solViaPhone) l1 = _solT("Blad polaczenia (telefon)", "Connection error (phone)", "Verbindungsfehler (Telefon)", "Chyba pripojeni (telefon)");
    else if (c <= 0)                l1 = _solT("Blad polaczenia", "Connection error", "Verbindungsfehler", "Chyba pripojeni");
    else if (c == 200)              l1 = _solT("Brak odpowiedzi", "No answer", "Keine Antwort", "Zadna odpoved");
    else if (c == 402) {            l1 = _solT("Brak tokenow!", "Out of tokens!", "Keine Tokens mehr!", "Dosly tokeny!");
                                    l2 = _solT("Dokup w sklepie: kalkmate.pl", "Buy more at kalkmate.pl", "Nachkaufen: kalkmate.pl", "Dokupte na kalkmate.pl"); }
    else if (c == 403)              l1 = _solT("Brak dostepu (licencja/blokada)", "Access denied (license/lock)", "Kein Zugriff (Lizenz/Sperre)", "Pristup odepren (licence/zamek)");
    else if (c == 413)              l1 = _solT("Zadanie za duze", "Request too large", "Anfrage zu gross", "Uloha je prilis velka");
    else if (c == 429)              l1 = _solT("Limit zapytan - sprobuj pozniej", "Rate limit - try later", "Limit erreicht - spaeter", "Limit dotazu - zkuste pozdeji");
    else if (c >= 500)              l1 = _solT("Blad serwera / AI", "Server / AI error", "Server-/KI-Fehler", "Chyba serveru / AI");
    else                            l1 = _solT("Blad API:", "API error:", "API Fehler:", "Chyba API:");
    char codeBuf[24];
    if (!l2 || !l2[0]) {
        codeBuf[0] = '\0';
        if (c > 0)                               snprintf(codeBuf, sizeof(codeBuf), "HTTP %d", c);
        else if (c < 0 && c != _SOL_HTTP_NOMEM)  snprintf(codeBuf, sizeof(codeBuf), "(%d)", c);
        l2 = codeBuf;
    }
    _solDrawError(d, l1, l2, note);
}

// Co sie stalo z zadaniem po probie zakolejkowania (3. linia ekranu bledu).
static const char* _solQueueNote(uint8_t q) {
    if (q == OQ_ADDED) return _solT("Zadanie w kolejce - wysle ponownie pozniej",
                                    "Task queued - will retry later",
                                    "In Warteschlange - spaeter erneut",
                                    "Uloha ve fronte - odesle se pozdeji");
    if (q == OQ_FULL)  return _solT("Kolejka pelna (3) - zadanie NIE zapisane",
                                    "Queue full (3) - task NOT saved",
                                    "Warteschlange voll - NICHT gespeichert",
                                    "Fronta plna (3) - uloha NEULOZENA");
    return _solT("Blad zapisu kolejki - zadanie NIE zapisane",
                 "Queue write error - task NOT saved",
                 "Speicherfehler - NICHT gespeichert",
                 "Chyba zapisu fronty - uloha NEULOZENA");
}

// Po zakolejkowaniu bez WiFi: krotki komunikat; gdy sie nie udalo (pelna
// kolejka / blad zapisu) — ekran bledu do potwierdzenia (wczesniej cisza).
static void _solShowQueued(U8G2 &d, uint8_t q, bool photo) {
    if (panicTriggered()) return;
    if (q != OQ_ADDED) {
        _solDrawError(d, _solT("Brak WiFi.", "No WiFi.", "Kein WLAN.", "Neni WiFi."), "", _solQueueNote(q));
        return;
    }
    _solShowInfo(d,
        photo ? _solT("Zdjecie w kolejce.", "Photo queued.", "Foto in Warteschlange.", "Foto ve fronte.")
              : _solT("Zadanie w kolejce.", "Task queued.", "Aufgabe in Warteschlange.", "Uloha ve fronte."),
        _solT("Brak WiFi.", "No WiFi.", "Kein WLAN.", "Neni WiFi."),
        _solT("Wysylka po polaczeniu WiFi.", "Will send when WiFi available.", "Senden nach WLAN-Verbindung.", "Odeslani po pripojeni WiFi."),
        2500,
        _solT("Kolejka offline", "Offline queue", "Offline-Warteschlange", "Offline fronta"), UI_ICO_CHECK);
}

// ---------------------------------------------------------------------------
// Tryb TEXT: klawiatura → wyslij do API → pokaz wynik
// ---------------------------------------------------------------------------
// Opcjonalny prefill — gdy != nullptr, klawiatura otwiera sie z tym tekstem
// (uzywane przy "edytuj pytanie" z historii).
static void _solRunTextMode(U8G2 &d, const char* prefill = nullptr) {
    // Klawiatura: label "Zadanie:" zamiast "Haslo:"
    static char taskText[_SOL_TEXT_MAX + 1];
    if (prefill && prefill[0]) {
        strncpy(taskText, prefill, sizeof(taskText) - 1);
        taskText[sizeof(taskText) - 1] = '\0';
    } else {
        taskText[0] = '\0';
    }

    // Uzyj klawiatury z wifi_settings.h, zmien tylko naglowek
    bool saved = _runKeyboard(d, taskText, sizeof(taskText),
                              _solT("Zadanie: ", "Problem: ", "Aufgabe: ", "Uloha: "));
    if (!saved || taskText[0] == '\0') return;

    // Jedno x-request-id na cale zycie zadania (pierwsza wysylka + ponowienia).
    char rid[17];
    offlineMakeRequestId(rid);

    if (!_solEnsureNet(d)) {
        // Brak WiFi (albo anulowano / panic) — zakolejkuj, nic nie ginie
        uint8_t q = offlineQueueAddText(taskText, rid, 0);
        bleSolveEvent("queued", false, rid);
        _solShowQueued(d, q, false);
        return;
    }
    _SolSendRes r = _solSendText(d, taskText, rid);
    if (r.kind == _SOL_RES_RETRY) {
        // Blad przejsciowy (siec, 5xx, 429) — do kolejki z TYM SAMYM id
        uint8_t q = offlineQueueAddText(taskText, rid, 1);
        if (panicTriggered()) return;   // nie blokuj powrotu ekranem bledu
        _solShowSendError(d, r, _solQueueNote(q));
    } else if (r.kind == _SOL_RES_FATAL) {
        _solShowSendError(d, r, nullptr);   // trwaly blad — kolejka nic nie da
    }
}

// ---------------------------------------------------------------------------
// Pomocnik: bramki kadrowania (narozniki L) w trybie XOR — widoczne na kazdym tle
// ---------------------------------------------------------------------------
static void _solDrawCorners(U8G2 &d, int x, int y, int w, int h) {
    const int L = 8;            // dlugosc ramienia narożnika
    d.setDrawColor(2);          // XOR — narozniki widoczne i na jasnym, i na ciemnym
    d.drawHLine(x, y, L);                  d.drawVLine(x, y, L);                  // gora-lewo
    d.drawHLine(x + w - L, y, L);          d.drawVLine(x + w - 1, y, L);          // gora-prawo
    d.drawHLine(x, y + h - 1, L);          d.drawVLine(x, y + h - L, L);          // dol-lewo
    d.drawHLine(x + w - L, y + h - 1, L);  d.drawVLine(x + w - 1, y + h - L, L);  // dol-prawo
    d.setDrawColor(1);          // przywroc normalny tryb
}

// ---------------------------------------------------------------------------
// Podglad na zywo (mono viewfinder) przed zdjeciem.
// Kamera musi byc juz w trybie GRAYSCALE QQVGA (camBeginPreview()). Bierzemy
// srodkowy pas 160x64 z klatki 160x120, ditherujemy do 1-bit (ordered Bayer
// 4x4) i rysujemy 1:1 na lewej polowie OLED. Po prawej: pasek ostrosci +
// podpowiedzi.
// Zwraca: 1 = rob zdjecie, 0 = anuluj (<, C/CE, panic, bezczynnosc),
//        -1 = kamera nie daje klatek (wolajacy pokazuje blad PO camEnd()).
// Bez auto-sleep (kamera pracuje) — po _SOL_PREVIEW_IDLE_MS bez klawisza
// podglad sie zamyka, a dalej usypia juz zwykly ekran wyboru trybu.
// ---------------------------------------------------------------------------
#define _SOL_PREVIEW_IDLE_MS  120000UL

// Prawy panel podgladu (obraz zajmuje x 0..159): naglowek z ikona kamery,
// ostrosc (procent + pasek), przyciski OK (wypelniony) i < (ramka).
static void _solDrawPreviewPanel(U8G2 &d, int pct) {
    const int PX = 163, PW = UI_W - PX;   // 93 px
    d.setDrawColor(1);
    d.setBitmapMode(1);
    d.drawXBM(PX + 2, 2, 8, 8, UI_ICO_CAMERA);
    d.setBitmapMode(0);
    d.setFont(UI_FONT_SMALL);
    d.drawStr(PX + 14, 9, _solFit(d, _solT("PODGLAD", "PREVIEW", "VORSCHAU", "NAHLED"), PW - 16));
    d.drawHLine(PX, UI_HEADER_LINE, PW);

    char pctbuf[16];   // IDF: 16 zamiast 8 (-Wformat-truncation; pct 0..100)
    snprintf(pctbuf, sizeof(pctbuf), "%d%%", pct);
    d.drawStr(PX + 2, 23, _solFit(d, _solT("Ostrosc", "Sharp", "Schaerfe", "Ostrost"), PW - 26));
    d.drawStr(UI_W - 3 - d.getStrWidth(pctbuf), 23, pctbuf);
    uiProgress(d, PX + 2, 26, PW - 4, pct);

    // Przyciski na cala szerokosc panelu
    const char* ok  = _solFit(d, _solT("OK = foto", "OK = photo", "OK = Foto", "OK = foto"), PW - 8);
    const char* esc = _solFit(d, _solT("< = wyjdz", "< = exit", "< = raus", "< = konec"), PW - 8);
    d.setFont(UI_FONT_SMALL);
    d.drawRBox(PX + 2, 40, PW - 4, 11, 2);
    d.setDrawColor(0);
    d.drawStr(PX + (PW - d.getStrWidth(ok)) / 2, 48, ok);
    d.setDrawColor(1);
    d.drawRFrame(PX + 2, 53, PW - 4, 11, 2);
    d.drawStr(PX + (PW - d.getStrWidth(esc)) / 2, 61, esc);
    d.setFont(UI_FONT);
}

static int _solPreviewAndConfirm(U8G2 &d) {
    static const int PV_W = 160;                 // szerokosc viewfinder = szerokosc QQVGA
    static const int PV_H = 64;                  // wysokosc viewfinder = wysokosc OLED
    static const int XBM_STRIDE = (PV_W + 7) / 8; // 20 B/wiersz
    static uint8_t xbm[XBM_STRIDE * PV_H];        // 20*64 = 1280 B (BSS, nie stos)

    // Ordered Bayer 4x4 (wartosci 0..15)
    static const uint8_t bayer4[4][4] = {
        {  0,  8,  2, 10},
        { 12,  4, 14,  6},
        {  3, 11,  1,  9},
        { 15,  7, 13,  5}
    };

    float sharpMax = 1.0f;   // adaptacyjne maksimum metryki ostrosci (normalizacja paska)
    uint32_t lastFrameMs = millis();
    int fails = 0;

    _solWaitRelease();
    while (true) {
        // Klawisze i panic czytane w KAZDEJ iteracji — wczesniej przy padnietej
        // kamerze (fb == NULL) petla robila tylko continue i nie dalo sie wyjsc.
        inputScan();
        panicCheck();
        if (panicTriggered()) return 0;
        if (inputBtn(BTN_LEFT) == LOW || inputKeyConsume(KEY_CCE)) { _solWaitRelease(); return 0; }
        if (millis() - inputLastActivity() > _SOL_PREVIEW_IDLE_MS) {
            Serial.println("[SOL] podglad: bezczynnosc — zamykam kamere");
            return 0;
        }

        camera_fb_t* fb = esp_camera_fb_get();
        if (!fb || !fb->buf || fb->width < PV_W || fb->height < PV_H) {
            if (fb) esp_camera_fb_return(fb);
            // Kilka kolejnych porazek i > 3 s bez klatki = kamera nie dziala
            if (++fails >= 3 && millis() - lastFrameMs > 3000) {
                Serial.println("[SOL] podglad: brak klatek z kamery");
                return -1;
            }
            delay(10);
            continue;
        }
        fails = 0;
        lastFrameMs = millis();

        const int sw = fb->width;    // 160
        const int sh = fb->height;   // 120
        const int row0 = (sh - PV_H) / 2;   // srodkowy pas w pionie (= 28 dla 120)

        uint32_t sharp = 0;
        memset(xbm, 0, sizeof(xbm));
        for (int y = 0; y < PV_H; y++) {
            const uint8_t* row  = fb->buf + (size_t)(row0 + y) * sw;
            uint8_t*       xrow = xbm + (size_t)y * XBM_STRIDE;
            const uint8_t* brow = bayer4[y & 3];
            for (int x = 0; x < PV_W; x++) {
                // Dithering: piksel ON (papier jasny) gdy jasnosc > prog Bayera.
                // XBM: LSB w bajcie = lewy piksel, wiec bit = (x & 7).
                uint8_t thr = (uint8_t)(brow[x & 3] * 16);   // 0..240
                if (row[x] > thr) xrow[x >> 3] |= (1 << (x & 7));
                // Metryka ostrosci: suma |poziomego gradientu|
                if (x + 1 < PV_W) {
                    int g = (int)row[x] - (int)row[x + 1];
                    sharp += (g < 0 ? -g : g);
                }
            }
        }
        esp_camera_fb_return(fb);

        // Normalizacja ostrosci do adaptacyjnego maksimum -> pasek 0..100%
        float sf = (float)sharp;
        if (sf > sharpMax) sharpMax = sf;
        else               sharpMax = sharpMax * 0.97f + sf * 0.03f;  // powolny zanik
        int pct = (sharpMax > 1.0f) ? (int)(sf * 100.0f / sharpMax) : 0;
        if (pct > 100) pct = 100;

        // === Rysowanie ===
        d.clearBuffer();
        d.drawXBM(0, 0, PV_W, PV_H, xbm);     // obraz na lewej polowie
        _solDrawCorners(d, 0, 0, PV_W, PV_H); // bramki kadrowania (XOR)

        // Prawy panel (x:162..255): mini-naglowek, ostrosc, dwa "przyciski"
        _solDrawPreviewPanel(d, pct);
        d.sendBuffer();

        // Przyciski — po wolnej klatce kamery (~80ms) robimy krotki burst
        // skanowania na kadencji ~35ms. Debounce klawiatury wymaga 2 kolejnych
        // skanow (~60ms); bez tego burst'u petla skanowala raz na ~80ms i
        // POJEDYNCZE nacisniecie OK/LEFT sie gubilo — trzeba bylo TRZYMAC.
        // Uzywamy inputBtn()==LOW (bez throttle 200ms z _solBtn) dla responsywnosci.
        for (int k = 0; k < 3; k++) {
            if (inputBtn(BTN_OK)   == LOW) { _solWaitRelease(); return 1; }
            if (inputBtn(BTN_LEFT) == LOW) { _solWaitRelease(); return 0; }
            delay(35);
        }
    }
}

// ---------------------------------------------------------------------------
// Tryb ZDJECIE: zrob zdjecie → wyslij do API → pokaz wynik
// ---------------------------------------------------------------------------
// Ekran "Nie ruszaj - robie zdjecie" animowany w trakcie klatek rozgrzewki
// i AF (camWarmup) — wczesniej stal nieruchomo kilka sekund i wygladal na
// zawieszony. Takze panic dziala w tym czasie (fw 2.2.3).
//
// fw 2.2.4: po OK w podgladzie ekran sie NIE zmienia — jak w telefonie: kadr
// z podgladu zostaje zamrozony (lewa czesc bufora u8g2, x 0..159, ostatnia
// klatka podgladu), krotki blysk migawki, a w prawym panelu "Zdjecie..."
// z kropkami, az zdjecie JPEG bedzie gotowe. Samo zdjecie i tak musi byc
// robione od nowa w pelnej rozdzielczosci (podglad to 160x120 w odcieniach
// szarosci — AI by z tego nic nie odczytalo).
static U8G2* _solCamD = nullptr;
static bool  _solCamFrozen = false;   // w buforze jest zamrozony kadr z podgladu

static void _solDrawCaptureOverlay(U8G2 &d) {
    const int PX = 163, PW = UI_W - PX;
    d.setDrawColor(0);
    d.drawBox(160, 0, UI_W - 160, UI_H);   // czysci tylko prawy panel, kadr zostaje
    d.setDrawColor(1);
    d.setBitmapMode(1);
    d.drawXBM(PX + 2, 2, 8, 8, UI_ICO_CAMERA);
    d.setBitmapMode(0);
    d.setFont(UI_FONT_SMALL);
    d.drawStr(PX + 14, 9, _solFit(d, _solT("ZDJECIE", "PHOTO", "FOTO", "FOTO"), PW - 16));
    d.drawHLine(PX, UI_HEADER_LINE, PW);
    // fw 2.2.10: najwazniejsze jest "Nie ruszaj" (duze, w negatywie) — zdjecie
    // robi sie ok. 2 s po OK (start kamery + ekspozycja), a zamrozony kadr
    // sugerowal, ze juz po wszystkim; ruch reka dawal rozmazane zdjecia.
    d.setFont(UI_FONT);
    const char* h = _solFit(d, _solT("Nie ruszaj!", "Hold still!", "Stillhalten!", "Nehybejte!"), PW - 6);
    d.drawRBox(PX + 1, 17, PW - 2, 15, 2);
    d.setDrawColor(0);
    d.drawStr(PX + (PW - d.getStrWidth(h)) / 2, 28, h);
    d.setDrawColor(1);
    uiSpinner(d, PX + PW / 2, 42);
    d.setFont(UI_FONT_SMALL);
    const char* m = _solFit(d, _solT("Zdjecie...", "Capturing...", "Aufnahme...", "Fotim..."), PW - 4);
    d.drawStr(PX + (PW - d.getStrWidth(m)) / 2, 58, m);
    d.setFont(UI_FONT);
    d.sendBuffer();
}

// Blysk migawki: kadr na chwile w negatywie, potem z powrotem.
static void _solShutterFlash(U8G2 &d) {
    d.setDrawColor(2);   // XOR
    d.drawBox(0, 0, 160, UI_H);
    d.sendBuffer();
    delay(70);
    d.drawBox(0, 0, 160, UI_H);
    d.setDrawColor(1);
}

static void _solCaptureScreen(U8G2 &d, const char* msg) {
    if (_solCamFrozen) _solDrawCaptureOverlay(d);
    else _solDrawLoading(d, msg, 0, UI_ICO_CAMERA, _solTitleCamera());
}

static bool _solCamProgress(uint32_t) {
    inputScan();
    panicCheck();
    if (panicTriggered()) return false;
    if (_solCamD) _solCaptureScreen(*_solCamD, _solT("Nie ruszaj - robie zdjecie...", "Hold still - taking photo...",
                                                     "Stillhalten - Foto...", "Nehybejte - fotim..."));
    return true;
}

static void _solRunPhotoMode(U8G2 &d) {
    // WiFi OFF na czas pracy kamery (CLAUDE.md: kamera OFF -> WiFi ON).
    // Diagnoza 2026-10-18 (tcpdump na VPS + log serial): gdy STA bylo
    // skojarzone w trakcie preview/zdjecia, po camEnd() radio przestawalo
    // ODBIERAC (SYN wychodzil, SYN-ACK serwera nie docieral) na >1 min —
    // "Blad polaczenia", a potem nic do restartu. Gdy WiFi laczylo sie
    // dopiero PO wylaczeniu kamery, wysylka zawsze przechodzila.
    // _solEnsureWifi() polaczy od nowa po camEnd() (cache BSSID, ~1-3 s).
    // TODO(hw): sprawdzic na plytce, ze WiFi.mode(WIFI_OFF) z kalk/wifi.h naprawde
    // wylacza radio przed camBegin*() (XCLK vs 2.4 GHz, jak w wersji Arduino).
    if (WiFi.getMode() != WIFI_OFF) {
        WiFi.disconnect(true, false);
        WiFi.mode(WIFI_OFF);
        _wifiBeginAt = 0;          // swiadome wylaczenie — to nie "laczenie w toku"
        _solLinkSuspect = false;
        delay(50);
    }

    // === Faza 1: podglad na zywo (mono viewfinder) ===
    // Kamera w trybie GRAYSCALE QQVGA — uzytkownik kadruje zadanie i ustawia
    // odleglosc (pasek ostrosci pomaga trafic w sweet-spot stalej ostrosci).
    _solDrawLoading(d, _solT("Uruchamiam podglad...", "Starting preview...", "Starte Vorschau...", "Spoustim nahled..."), 0,
                    UI_ICO_CAMERA, _solTitleCamera());

    if (camBeginPreview()) {
        int pv = _solPreviewAndConfirm(d);
        _solCamFrozen = false;
        if (pv == 1) {
            // Ostatnia klatka podgladu jest jeszcze w buforze — zamroz ja od razu
            // (przed camEnd/camBegin, ktore trwaja), z blyskiem migawki.
            // Blysk migawki dopiero przy faktycznym zdjeciu (nizej, po camCapture).
            _solCamFrozen = true;
            _solDrawCaptureOverlay(d);
            camSaveFocus();   // pozycja soczewki z podgladu -> zdjecie bez ponownego AF
            camSaveAwb();     // balans bieli z podgladu -> zdjecie bez pomaranczowego odcienia
            camSaveAec();     // ekspozycja z podgladu -> krotsza rozgrzewka przed zdjeciem
        }
        camEnd();                 // KONIECZNE: zwolnij preview, inaczej camBegin() (JPEG) zrobi early-return
        if (pv < 0) {
            _solDrawError(d, _solT("Kamera nie odpowiada", "Camera not responding", "Kamera antwortet nicht", "Kamera neodpovida"),
                          _solT("Brak obrazu z kamery.", "No image from camera.", "Kein Kamerabild.", "Zadny obraz z kamery."));
            return;
        }
        if (pv == 0) return;      // anulowano w podgladzie
    } else {
        // Fallback (blad preview): statyczny ekran jak dawniej
        _solDrawNotice(d, _solTitleCamera(), true, UI_ICO_CAMERA,
            _solT("Skieruj na zadanie.", "Point at the problem.", "Auf Aufgabe richten.", "Namirte na ulohu."),
            nullptr, nullptr,
            _solT("< = anuluj", "< = cancel", "< = abbrechen", "< = zrusit"),
            _solT("OK = zrob zdjecie", "OK = take photo", "OK = Foto machen", "OK = vyfotit"));
        d.sendBuffer();

        _solWaitRelease();
        while (true) {
            if (_solTick()) d.sendBuffer();   // kamera tu wylaczona — sen OK
            if (panicTriggered()) return;
            if (_solBtn(BTN_OK)) break;
            if (_solBtn(BTN_LEFT) || inputKeyConsume(KEY_CCE)) { _solWaitRelease(); return; }
            delay(20);
        }
        _solWaitRelease();
    }

    // === Faza 2: finalne zdjecie JPEG/UXGA ===
    // camBegin: PWDN low, RESET pulse (przez MCP23017), esp_camera_init().
    // I2C dzielony z MCP23017 (sccb_i2c_port=0 w camera.h).
    _solCaptureScreen(d, _solT("Wlaczam kamere...", "Powering camera...", "Kamera wird gestartet...", "Zapinam kameru..."));

    // fw 2.3.6: gdy kamera w trybie JPEG nie oddaje klatek (niektore moduly
    // OV5640), zdjecie powtarzane w bezpieczniejszym trybie (camera.h,
    // camJpegModeFallback) — tryb zapamietany na nastepne zdjecia.
    size_t jpegLen = 0;
    uint8_t* jpegBuf = nullptr;
#ifdef KALK_CAM_TEST_MODES
    camTestClearQ();   // src: _camQValid = false
#endif
    for (int attempt = 0; attempt <= CAM_JPEG_MODE_MAX; attempt++) {
        if (!camBegin()) {
            _solDrawError(d, _solT("Init kamery!", "Camera init!", "Kamera-Init!", "Init kamery!"), "esp_camera_init");
            return;
        }
        // Warm-up - po switchu z podgladu AEC/AGC zbiega na nowo, na OV5640 tu
        // tez ostrzy — od tej chwili kadr musi stac, stad komunikat.
        _solCaptureScreen(d, _solT("Nie ruszaj - robie zdjecie...", "Hold still - taking photo...",
                                   "Stillhalten - Foto...", "Nehybejte - fotim..."));
        _solCamD = &d;
        const bool warmOk = camWarmup(3, _solCamProgress);
        if (!warmOk && !camLastNoFrame()) {   // panic
            camEnd();
            return;
        }
        bool capAborted = false;
        if (warmOk) {
            // Seria zdjec, wybierane najostrzejsze (camera.h, KALK_CAM_BURST),
            // od razu w PSRAM — bufor kamery zwolniony w srodku.
            jpegBuf = camCaptureBest(&jpegLen, _solCamProgress, &capAborted);
            if (capAborted) {
                free(jpegBuf);
                camEnd();
                return;
            }
            if (jpegBuf) break;
        }
        // Brak klatek: ponow w bezpieczniejszym trybie (jesli jest).
        camEnd();
        if (!camLastNoFrame() || !camJpegModeFallback()) break;
    }
#ifdef KALK_CAM_TEST_MODES
    {   // wersja testowa: wynik trybu na ekranie (OK = dalej), nastepne zdjecie = nastepny tryb
        camEnd();
        char l0[32], l1[48], l2[64];   // l0: src 24 — za malo dla %d wg -Wformat-truncation
        snprintf(l0, sizeof(l0), "TEST KAMERY %d/%d", camTestStep() + 1, CAM_TEST_STEPS);
        camTestReport(jpegBuf, jpegLen, l1, sizeof(l1), l2, sizeof(l2));
        _solDrawNotice(d, l0, false, UI_ICO_CAMERA, l1, l2, nullptr, nullptr, "OK = dalej", 0x06);
        d.sendBuffer();
        _solWaitRelease();
        const unsigned long tw = millis();
        while (millis() - tw < 20000 && !_solBtn(BTN_OK) && !panicTriggered()) delay(20);
        _solWaitRelease();
        camTestNext();
        _solCamFrozen = false;
        if (panicTriggered()) { free(jpegBuf); return; }
    }
#endif
    if (!jpegBuf) {
        camEnd();
        _solDrawError(d, _solT("Blad zdjecia!", "Capture error!", "Fotofehler!", "Chyba snimku!"), "");
        return;
    }
    // Teraz zdjecie naprawde jest — blysk migawki = mozna ruszyc kalkulatorem.
    if (_solCamFrozen) _solShutterFlash(d);
    camEnd();   // OFF kamery PRZED WiFi (anty-interference)

    // Jedno x-request-id na cale zycie zadania (pierwsza wysylka + ponowienia).
    char rid[17];
    offlineMakeRequestId(rid);

    // Teraz mozemy bezpiecznie wlaczyc WiFi
    if (!_solEnsureNet(d)) {
        // Brak WiFi (albo anulowano / panic) — zakolejkuj zdjecie w SPIFFS
        uint8_t q = offlineQueueAddPhoto(jpegBuf, jpegLen, rid, 0);
        bleSolveEvent("queued", false, rid);
        free(jpegBuf);
        _solShowQueued(d, q, true);
        return;
    }

    // WiFi "polaczone", ale samo wyslanie moze zawiesc. Bledy przejsciowe
    // (siec, 5xx, 429) -> kolejka z TYM SAMYM id; trwale (4xx) -> komunikat,
    // bez kolejki (ponawianie nic by nie dalo, a blokowalo kolejke).
    // offlineQueueAddPhoto kopiuje bajty do SPIFFS od razu.
    _SolSendRes r = _solSendJpeg(d, jpegBuf, jpegLen, rid);
    uint8_t q = OQ_ERROR;
    if (r.kind == _SOL_RES_RETRY) q = offlineQueueAddPhoto(jpegBuf, jpegLen, rid, 1);
    free(jpegBuf);
    if (panicTriggered()) return;   // nie blokuj powrotu ekranem bledu
    if (r.kind == _SOL_RES_RETRY)      _solShowSendError(d, r, _solQueueNote(q));
    else if (r.kind == _SOL_RES_FATAL) _solShowSendError(d, r, nullptr);
}

// ---------------------------------------------------------------------------
// Ekran wyboru trybu (zdjecie / tekst)
// Rysowany tylko po zmianie (wczesniej pelne clearBuffer/sendBuffer co 20 ms).
// ---------------------------------------------------------------------------
static void _solModeSelect(U8G2 &d, int &mode) {
    // mode: 0 = zdjecie, 1 = tekst, 2 = historia, 3 = offline (lokalne solvery)
    _solWaitRelease();

    // Liczba wpisow historii jako wartosc wiersza "Historia" (odczyt raz na wejscie)
    char histVal[6] = "";
    {
        uint8_t hc = historyCount();
        if (hc > 0) snprintf(histVal, sizeof(histVal), "%u", (unsigned)hc);
    }

    bool needRedraw = true;
    while (true) {
        if (_solTick()) needRedraw = true;
        if (panicTriggered()) return;
        if (needRedraw) {
            // Etykiety przez _solT (jezyki 4..10 -> i18n_extra.h po tekscie EN);
            // prefiks "[n] " obcinany przy rysowaniu (_solLabel).
            const char* labels[4] = {
                _solT("[1] Zdjecie kamery", "[1] Camera photo", "[1] Kamerafoto",    "[1] Foto kamerou"),
                _solT("[2] Wpisz tekst",    "[2] Enter text",   "[2] Text eingeben", "[2] Zadat text"),
                _solT("[3] Historia",       "[3] History",      "[3] Verlauf",       "[3] Historie"),
                _solT("[4] Offline",        "[4] Offline",      "[4] Offline",       "[4] Offline"),
            };
            const uint8_t* icons[4] = {UI_ICO_CAMERA, _SOL_ICO_TEXT, UI_ICO_CLOCK, _SOL_ICO_CALC};

            d.clearBuffer();
            uiHeaderCount(d, _solTitleSolve(), true, mode, 4);
            for (int i = 0; i < 4; i++)
                uiRow(d, i, mode == i, icons[i], _solLabel(labels[i]), i == 2 ? histVal : nullptr, true);
            d.sendBuffer();
            needRedraw = false;
        }

        if (_solBtn(BTN_UP)) {
            if (mode > 0) { mode--; needRedraw = true; }
        } else if (_solBtn(BTN_DOWN)) {
            if (mode < 3) { mode++; needRedraw = true; }
        } else if (_solBtn(BTN_OK)) {
            _solWaitRelease();
            return;
        } else if (_solBtn(BTN_LEFT)) {
            mode = -1;  // sygnalizuje wyjscie
            _solWaitRelease();
            return;
        }
        delay(20);
    }
}


// ---------------------------------------------------------------------------
// Tryb HISTORIA — lokalna lista (do 5) + opcjonalnie z serwera (TODO)
// Wpis czytany z pamieci i konwertowany TYLKO przy zmianie kursora (wczesniej
// co 20 ms: ~3,5 KB z NVS + ~35 replace() na Stringu), ekran rysowany po zmianie.
// ---------------------------------------------------------------------------
// Wpisy, ktorych nie da sie sensownie wyslac ponownie jako tekst do AI.
static bool _solHistResendable(const String& q) {
    if (q.length() == 0) return false;
    if (q == "[Zdjecie]") return false;          // zdjecie — tekstu zadania nie ma
    if (q.startsWith("[Offline]")) return false;  // wynik lokalnego solvera
    return true;
}

static void _solRunHistoryMode(U8G2 &d) {
    _solWaitRelease();
    const char* histTitle = _solLabel(_solT("[3] Historia", "[3] History", "[3] Verlauf", "[3] Historie"));

    uint8_t count = historyCount();
    if (count == 0) {
        _solDrawNotice(d, histTitle, true, UI_ICO_CLOCK,
            _solT("Brak zapisanych zadan", "No saved tasks", "Keine gespeicherten Aufgaben", "Zadne ulozene ulohy"),
            nullptr, nullptr,
            _solT("OK / < = powrot", "OK / < = back", "OK / < = zurueck", "OK / < = zpet"));
        d.sendBuffer();
        while (true) {
            if (_solTick()) d.sendBuffer();
            if (panicTriggered()) return;
            if (_solBtn(BTN_OK) || _solBtn(BTN_LEFT)) {
                _solWaitRelease();
                return;
            }
            delay(20);
        }
    }

    int cursor = 0;            // 0 = najnowszy
    int cachedIdx = -1;        // dla ktorego kursora jest cache (-1 = brak)
    bool cachedResend = false;
    uint8_t cachedKind = 0;    // ikona wpisu: 0 = tekst, 1 = zdjecie, 2 = offline
    String cq, cl1, cl2;       // gotowe do rysowania (ASCII; przyciecie do px przy rysowaniu)
    bool needRedraw = true;

    while (true) {
        if (_solTick()) needRedraw = true;
        if (panicTriggered()) return;

        if (cursor != cachedIdx) {
            HistoryEntry entry;
            cq = ""; cl1 = ""; cl2 = "";
            cachedResend = false;
            cachedKind = 0;
            if (historyGet(cursor, entry)) {
                // Polskie znaki UTF-8 -> ASCII (font 6x10/5x7 nie ma glyphow ą/ł/...).
                // Konwersja PRZED obcieciem, zeby nie urwac w srodku znaku wielobajtowego.
                if (entry.question == "[Zdjecie]") {
                    cachedKind = 1;
                    cq = _solTitleCamera();           // zamiast surowego "[Zdjecie]"
                } else {
                    cq = _solUtf8ToAscii(entry.question);
                    if (cq.startsWith("[Offline]")) { cachedKind = 2; cq = cq.substring(9); cq.trim(); }
                    if (cq.length() > 90) cq = cq.substring(0, 90);
                }
                // Pierwsze 2 linie odpowiedzi
                _solImgToLabels(entry.answer);   // rysunek ma ~2,7 KB base64 — tu sam podpis
                String a = _solUtf8ToAscii(entry.answer);
                int nl = a.indexOf('\n');
                cl1 = nl >= 0 ? a.substring(0, nl) : a;
                String rest = nl >= 0 ? a.substring(nl + 1) : "";
                int nl2 = rest.indexOf('\n');
                cl2 = nl2 >= 0 ? rest.substring(0, nl2) : rest;
                if (cl1.length() > 90) cl1 = cl1.substring(0, 90);
                if (cl2.length() > 90) cl2 = cl2.substring(0, 90);
                cachedResend = _solHistResendable(entry.question);
            }
            cachedIdx = cursor;
            needRedraw = true;
        }

        if (needRedraw) {
            d.clearBuffer();
            uiHeaderCount(d, histTitle, true, cursor, count);

            // Pytanie z ikona rodzaju wpisu, pod nim 2 linie odpowiedzi
            // (maly font, wciete, z pionowa kreska jak cytat).
            const uint8_t* ico = cachedKind == 1 ? UI_ICO_CAMERA
                               : cachedKind == 2 ? _SOL_ICO_CALC : _SOL_ICO_TEXT;
            d.setBitmapMode(1);
            d.drawXBM(4, 17, 8, 8, ico);
            d.setBitmapMode(0);
            d.setFont(UI_FONT);
            d.drawStr(17, 25, _solFit(d, cq.c_str(), 248 - 17));
            d.drawVLine(7, 30, 19);
            d.setFont(UI_FONT_SMALL);
            d.drawStr(17, 38, _solFit(d, cl1.c_str(), 248 - 17));
            d.drawStr(17, 48, _solFit(d, cl2.c_str(), 248 - 17));
            uiScrollbar(d, cursor, count, 1);

            uiFooter(d, _solT("^/v OK:pokaz  >:edytuj+wyslij  <:wstecz",
                              "^/v OK:show  >:edit+resend  <:back",
                              "^/v OK:zeigen >:bearb+senden <:zurueck",
                              "^/v OK:ukaz  >:upravit+odeslat  <:zpet"));
            d.sendBuffer();
            needRedraw = false;
        }

        if (_solBtn(BTN_UP)) {
            if (cursor > 0) cursor--;
        } else if (_solBtn(BTN_DOWN)) {
            if (cursor < count - 1) cursor++;
        } else if (_solBtn(BTN_OK)) {
            // Pokaz pelne rozwiazanie (wykorzystaj _solDisplaySolution)
            HistoryEntry entry;
            if (historyGet(cursor, entry)) {
                _solDisplaySolution(d, entry.answer.c_str());
            }
            needRedraw = true;   // po wyjsciu — wracamy do listy
        } else if (_solBtn(BTN_RIGHT)) {
            if (!cachedResend) {
                // "[Zdjecie]" / "[Offline] ..." to nie tresc zadania — nie
                // wysylamy tego jako tekstu do AI (marnowalo tokeny).
                _solShowInfo(d,
                    _solT("Tego wpisu nie mozna", "This entry cannot", "Dieser Eintrag kann", "Tento zaznam nelze"),
                    _solT("wyslac ponownie.", "be resent.", "nicht erneut gesendet werden.", "znovu odeslat."),
                    _solT("(zdjecie / wynik offline)", "(photo / offline result)", "(Foto / Offline-Ergebnis)", "(foto / offline vysledek)"),
                    2000, histTitle, UI_ICO_WARN);
                needRedraw = true;
            } else {
                // Edytuj pytanie z historii i wyslij ponownie do AI
                HistoryEntry entry;
                if (historyGet(cursor, entry)) {
                    _solWaitRelease();
                    _solRunTextMode(d, entry.question.c_str());
                    _solWaitRelease();
                }
                if (panicTriggered()) return;
                // Nowy wpis (jesli doszedl) jest najnowszy — odswiez licznik
                // i cache (wczesniej licznik z wejscia zostawal nieaktualny).
                count = historyCount();
                if (count == 0) return;
                cursor = 0;
                cachedIdx = -1;
                needRedraw = true;
            }
        } else if (_solBtn(BTN_LEFT)) {
            _solWaitRelease();
            return;
        }
        delay(20);
    }
}

// ---------------------------------------------------------------------------
// _solProcessQueue — wyslij zadania z kolejki offline, gdy WiFi dostepne.
// Wolana na wejsciu showSolveScreen. Widoczny ekran postepu; C/CE pomija
// wysylke na _SOL_QUEUE_SKIP_MS (wczesniej: do 8 s cichego laczenia + do
// 45 s POST bez mozliwosci przerwania przy KAZDYM wejsciu w "Rozwiaz").
//
// Zasady (offline_queue.h):
//   - sukces                 -> usun pozycje,
//   - blad trwaly (4xx)      -> usun pozycje + komunikat (nie blokuje kolejki),
//   - blad przejsciowy       -> +1 proba; po _OQ_MAX_ATTEMPTS usun; przerwij
//                               drain (siec/serwer i tak teraz nie dziala),
//   - nieczytelna pozycja    -> usun (wczesniej zatrute zadanie blokowalo
//                               kolejke na zawsze).
// Kazda proba wysyla zapisany x-request-id pozycji.
// ---------------------------------------------------------------------------
#define _SOL_QUEUE_SKIP_MS  (10UL * 60UL * 1000UL)
static uint32_t _solQueueSkipAt = 0;   // millis() ostatniego "pomin" (0 = brak)

static void _solQueueDraw(U8G2 &d, const char* status, int idx, int total) {
    char cnt[24] = "";   // IDF: 24 zamiast 12 (-Wformat-truncation; wynik bez zmian)
    if (idx > 0) snprintf(cnt, sizeof(cnt), "%d/%d", idx, total);
    d.clearBuffer();
    uiHeader(d, _solT("Kolejka offline", "Offline queue", "Offline-Warteschlange", "Offline fronta"), false, cnt);

    // Status z ikona (WiFi = laczenie, chmura = wysylka), pod nim postep
    // pozycji albo liczba zadan w kolejce.
    d.setFont(UI_FONT);
    const char* st = _solFit(d, status, 236);
    int x = (UI_W - (d.getStrWidth(st) + 12)) / 2;
    d.setBitmapMode(1);
    d.drawXBM(x, 22, 8, 8, idx > 0 ? UI_ICO_CLOUD : UI_ICO_WIFI);
    d.setBitmapMode(0);
    d.drawStr(x + 12, 30, st);
    if (idx > 0) {
        uiProgress(d, 48, 38, 160, idx * 100 / (total > 0 ? total : 1));
    } else {
        char ln[48];
        snprintf(ln, sizeof(ln), _solT("Kolejka offline: %d zadan", "Offline queue: %d tasks", "Offline-Warteschl.: %d Aufg.", "Offline fronta: %d uloh"), total);
        d.setFont(UI_FONT_SMALL);
        uiCenter(d, 45, _solFit(d, ln, 248));
    }
    uiFooter(d, _solT("C/CE = pomin (na 10 min)", "C/CE = skip (for 10 min)", "C/CE = ueberspringen (10 Min.)", "C/CE = preskocit (na 10 min)"));
    d.sendBuffer();
}

// Czeka do ms na C/CE (pomin) albo panic. true = przerwac.
static bool _solQueueWaitSkip(uint32_t ms) {
    uint32_t t0 = millis();
    while (millis() - t0 < ms) {
        inputScan();
        panicCheck();
        if (panicTriggered()) return true;
        if (inputKeyConsume(KEY_CCE)) return true;
        delay(20);
    }
    return false;
}

static bool _solQueueForcePhone = false;   // solveFlushQueue (OK na pytaniu 10.5)

static void _solProcessQueue(U8G2 &d) {
    uint8_t n = offlineQueueCount();
    if (n == 0) return;
    if (_solQueueSkipAt != 0 && millis() - _solQueueSkipAt < _SOL_QUEUE_SKIP_MS) return;
    _solQueueSkipAt = 0;
    if (!SPIFFS.begin(false)) return;   // tresc kolejki niedostepna — niczego nie usuwaj

    (void)inputKeyConsume(KEY_CCE);     // trzymany C/CE z wczesniej nie liczy sie jako "pomin"

    // WL_CONNECTED bez IP albo po nieudanej wysylce = martwe lacze (patrz
    // _solEnsureWifi) — zerwij, zeby ponizszy blok polaczyl od nowa.
    if (WiFi.status() == WL_CONNECTED &&
        (_solLinkSuspect || WiFi.localIP() == IPAddress(0, 0, 0, 0))) {
        Serial.println("[WiFi] kolejka: lacze podejrzane -> reconnect");
        WiFi.disconnect(false, false);
        for (int i = 0; i < 40 && WiFi.status() == WL_CONNECTED; i++) delay(25);
        _solLinkSuspect = false;
        _wifiBeginAt = 0;
    }

    // Kolejka przez telefon (10.5): gdy Wi-Fi niepolaczone, a telefon gotowy
    // i ustawienie pozwala (bez sieci Wi-Fi / „Najpierw telefon" / queue.flush).
    _solViaPhone = false;
    if (WiFi.status() != WL_CONNECTED && blePhoneOnline() && bleNetPref() != BLE_NET_WIFI) {
        char qs[33] = "", qp[64] = "";
        wifiLoadSaved(qs, sizeof(qs), qp, sizeof(qp));
        memset(qp, 0, sizeof(qp));
        if (qs[0] == '\0' || bleNetPref() == BLE_NET_PHONE || _solQueueForcePhone) {
            WiFi.mode(WIFI_OFF);
            _solViaPhone = true;
        }
    }

    // Polacz z WiFi jesli nie jest polaczony (max 8s, z ekranem i "pomin")
    if (!_solViaPhone && WiFi.status() != WL_CONNECTED) {
        char ssid[33] = "", pass[64] = "";
        wifiLoadSaved(ssid, sizeof(ssid), pass, sizeof(pass));
        if (ssid[0] == '\0') return;    // brak zapisanej sieci — nie ma jak wyslac
        _solQueueDraw(d, _solT("Lacze z WiFi...", "Connecting WiFi...", "Verbinde WLAN...", "Pripojuji WiFi..."), 0, n);
        if (!wifiJoinInProgress()) {    // nie restartuj trwajacego laczenia (patrz _solEnsureWifi)
            wifiStaOnLimited();         // STA + TxPower (KALK_WIFI_TX_POWER)
            wifiFastBegin(ssid, pass);
        }
        unsigned long t = millis();
        bool fellBack = false, skipped = false;
        while (WiFi.status() != WL_CONNECTED && millis() - t < 12000) {
            if (!fellBack && _wifiHintUsed && (millis() - t > 5000 || _wifiHintStale)) {
                fellBack = true;
                WiFi.disconnect(false, false);
                delay(50);
                WiFi.begin(ssid, pass);
                _wifiHintUsed = false;
            }
            if (_solQueueWaitSkip(200)) { skipped = true; break; }
        }
        memset(pass, 0, sizeof(pass));
        if (panicTriggered()) return;
        if (skipped) { _solQueueSkipAt = millis() | 1; return; }
        if (WiFi.status() != WL_CONNECTED) return;   // sprobuje przy nastepnym wejsciu
        wifiSaveBssidChannel();
        wifiApplyDnsFallback();
        _solRegisterWithSpinner(d);
    }

    const int total = n;
    int idx = 0;
    while (offlineQueueCount() > 0) {
        if (panicTriggered()) return;
        idx++;
        _solQueueDraw(d, _solT("Wysylam zadanie...", "Sending task...", "Sende Aufgabe...", "Odesilam ulohu..."), idx, total);
        if (_solQueueWaitSkip(800)) {   // chwila na "pomin" przed kazda pozycja
            if (!panicTriggered()) _solQueueSkipAt = millis() | 1;
            return;
        }

        OfflineTask task;
        if (!offlineQueuePeek(0, task)) {
            Serial.println("[OQ] nieczytelna pozycja — usuwam");
            offlineQueueRemoveFirst();
            continue;
        }

        _SolSendRes r;
        if (task.type == 0) {
            r = _solSendText(d, task.text.c_str(), task.reqId.c_str());
        } else {
            // Wczytaj JPEG z SPIFFS do PSRAM, wyslij, zwolnij
            File f = SPIFFS.open(task.path.c_str(), "r");
            size_t sz = f ? f.size() : 0;
            uint8_t* buf = sz ? (uint8_t*)ps_malloc(sz) : nullptr;
            if (sz > 0 && !buf) {
                // Brak pamieci to nie wina pozycji — zostaw ja na pozniej
                f.close();
                Serial.println("[OQ] brak pamieci na zdjecie — sprobuje pozniej");
                break;
            }
            size_t rd = buf ? f.read(buf, sz) : 0;
            if (f) f.close();
            if (!buf || rd != sz) {
                if (buf) free(buf);
                Serial.println("[OQ] nieczytelne zdjecie — usuwam");
                offlineQueueRemoveFirst();
                continue;
            }
            r = _solSendJpeg(d, buf, sz, task.reqId.c_str());
            free(buf);
        }

        if (panicTriggered()) return;   // nie blokuj powrotu ekranem bledu

        if (r.kind == _SOL_RES_OK) {
            offlineQueueRemoveFirst();
            continue;
        }
        if (r.kind == _SOL_RES_FATAL) {
            offlineQueueRemoveFirst();
            _solShowSendError(d, r, _solT("Zadanie usuniete z kolejki", "Task removed from queue", "Aufgabe aus Warteschlange entfernt", "Uloha odstranena z fronty"));
            continue;
        }
        // Blad przejsciowy — licznik prob; po _OQ_MAX_ATTEMPTS pozycja wypada
        uint8_t att = offlineQueueBumpAttempts();
        if (att >= _OQ_MAX_ATTEMPTS) {
            offlineQueueRemoveFirst();
            _solShowSendError(d, r, _solT("Usuniete po 3 nieudanych probach", "Removed after 3 failed attempts", "Nach 3 Fehlversuchen entfernt", "Odstraneno po 3 neuspesich"));
        } else {
            _solShowSendError(d, r, _solT("Zostaje w kolejce - kolejna proba pozniej", "Stays queued - will retry later", "Bleibt in Warteschlange", "Zustava ve fronte - dalsi pokus pozdeji"));
        }
        break;   // siec/serwer wlasnie nie dziala — reszta tez by nie przeszla
    }
}

// Kolejka offline przez telefon na zadanie (10.5: OK na „Wyslac N zaleglych
// zadan przez telefon?" albo queue.flush z aplikacji). Wolane z watku UI.
void solveFlushQueue(U8G2 &d) {
    _solQueueSkipAt = 0;
    _solQueueForcePhone = true;
    const uint16_t prev = bleState();
    bleSetState(BLE_ST_SOLVE);
    _solProcessQueue(d);
    _solQueueForcePhone = false;
    _solViaPhone = false;
    bleSetState(prev);
}

// ---------------------------------------------------------------------------
// SPIFFS dla historii i kolejki offline. Nieuzywana jeszcze partycja (nigdy
// nie formatowana) wymaga jednorazowego formatu — na 16 MB flash trwa to
// dlugo, wiec robimy to tu, z komunikatem, a nie po cichu w historySave()
// tuz po odpowiedzi AI. Raz na uruchomienie.
// ---------------------------------------------------------------------------
static bool _solFsFormatTried = false;

static void _solEnsureFs(U8G2 &d) {
    if (SPIFFS.begin(false)) return;
    if (_solFsFormatTried) return;
    _solFsFormatTried = true;
    _solDrawNotice(d, _solTitleSolve(), false, UI_ICO_CLOCK,
        _solT("Przygotowuje pamiec...", "Preparing storage...", "Speicher wird vorbereitet...", "Pripravuji pamet..."),
        _solT("Jednorazowo, moze potrwac do 1 min.", "One-time, may take up to 1 min.", "Einmalig, dauert bis zu 1 Min.", "Jednorazove, muze trvat az 1 min."),
        _solT("Nie wylaczaj kalkulatora.", "Do not switch off.", "Nicht ausschalten.", "Nevypinejte kalkulacku."),
        nullptr, nullptr, 0x06);
    d.sendBuffer();
    uint32_t t0 = millis();
    bool ok = SPIFFS.begin(true);   // format + mount
    Serial.printf("[SOL] SPIFFS format: %s (%lu ms)\n", ok ? "OK" : "BLAD", (unsigned long)(millis() - t0));
    inputActivityReset();
}

// ---------------------------------------------------------------------------
// Publiczna funkcja — glowny punkt wejscia
// ---------------------------------------------------------------------------
void showSolveScreen(U8G2 &display) {
    // pinMode(BTN_UP,    INPUT_PULLUP);
    // pinMode(BTN_DOWN,  INPUT_PULLUP);
    // pinMode(BTN_LEFT,  INPUT_PULLUP);
    // pinMode(BTN_RIGHT, INPUT_PULLUP);
    // pinMode(BTN_OK,    INPUT_PULLUP);

    _solEnsureFs(display);

    // Wyslij zadania z kolejki offline jesli WiFi dostepne (ekran + "pomin")
    _solProcessQueue(display);

    int mode = 0;  // domyslnie zdjecie (kamera) — najczestszy wybor

    while (true) {
        if (panicTriggered()) return;
        _solModeSelect(display, mode);

        if (mode < 0) return;  // wyjdz do menu

        if (mode == 0) {
            _solRunPhotoMode(display);
        } else if (mode == 1) {
            _solRunTextMode(display);
        } else if (mode == 2) {
            _solRunHistoryMode(display);
        } else if (mode == 3) {
            runOfflineSolver(display);
        }
        // Po powrocie z trybu → znow wybor trybu
    }
}
