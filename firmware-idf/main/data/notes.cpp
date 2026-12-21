// data/notes.cpp — offline notatki uzytkownika synchronizowane z serwera.
// Port 1:1 z src/notes.h (bez wspolnych helperow — te sa w data/kalk_entries).
//
//  Storage: SPIFFS. Format: jeden plik /notes.json zawiera tablice obiektow:
//    [{"t":"tytul","c":"tresc"},{"t":"...","c":"..."}]
//  (wartosci t/c nadal JSON-encoded — skopiowane 1:1 z odpowiedzi serwera)
//
//  Sync: notesSync(licenseCode) wykonuje GET /api/device/notes,
//  parsuje i zapisuje do SPIFFS.
#include "data/notes.h"

#include <cstring>
#include <vector>

#include "esp_mac.h"

#include "app/config.h"
#include "app/globals.h"
#include "data/kalk_entries.h"
#include "hw/input.h"
#include "hw/power.h"
#include "net/certs.h"
#include "net/wifi_persist.h"
#include "ui/panic.h"
#include "ui/ui_kit.h"

#include "kalk/core.h"
#include "kalk/fs.h"
#include "kalk/http.h"
#include "kalk/wifi.h"

#define _NOTES_FILE         "/notes.json"
#define _NOTES_TMP_FILE     "/notes.tmp"
#define _NOTES_ENDPOINT     KALK_SERVER_URL "/api/device/notes"
#define _NOTES_HTTP_TIMEOUT 30000
#define _NOTES_MAX_BYTES    (60 * 1024)    // limit pliku na SPIFFS — bezpiecznie < 192 KB
#define _NOTES_MAX_RESPONSE (256 * 1024)   // limit odpowiedzi serwera w RAM

namespace {

struct NoteEntry {
    String title;
    String content;
};

bool _notesFsReady = false;

bool _notesEnsureFs() {
    if (_notesFsReady) return true;
    if (!SPIFFS.begin(true)) {   // true = format if mount fails
        Serial.println("[NOTES] SPIFFS mount failed");
        return false;
    }
    _notesFsReady = true;
    return true;
}

// =====================================================================
//  API notatek
// =====================================================================

// Cache tytulow (lista rysowana bez czytania pliku). Budowany przy wejsciu
// na ekran i po synchronizacji.
std::vector<String> _notesTitleCache;

void notesBuildTitleCache() {
    _notesTitleCache.clear();
    if (!_notesEnsureFs()) return;
    _kalkEntriesScan(_NOTES_FILE, &_notesTitleCache);
}

// Liczba notatek aktualnie zapisanych offline (JSON-aware).
[[maybe_unused]] uint16_t notesCount() {
    if (!_notesEnsureFs()) return 0;
    return (uint16_t)_kalkEntriesScan(_NOTES_FILE, nullptr);
}

// Notatka nr idx (0-based, kolejnosc z JSON-a). Tytul/tresc zdekodowane
// z JSON i przetransliterowane do ASCII (ekran nie ma polskich glyphow).
bool notesGet(uint16_t idx, NoteEntry &out) {
    if (!_notesEnsureFs()) return false;
    return _kalkEntryGet(_NOTES_FILE, idx, out.title, out.content);
}

}  // namespace

// Synchronizacja z serwera. Wymaga aktywnego WiFi (albo tunelu BLE) + licencji.
// Zwraca: -1 = blad (stare notatki zostaja), 0+ = liczba zapisanych notatek
int notesSync(const char* licenseCode, const char* apiKey) {
    if (!_notesEnsureFs()) return -1;
    if (!kalkNetReady()) return -1;   // Wi-Fi albo tunel przez telefon (BLE)

    // fw 2.2.0: te same zabezpieczenia co solve — realny DNS (3 strategie),
    // connect 12 s (domyslne 5 s dawalo "start_ssl_client: -1" na slabym
    // lacu). Limit handshake'u TLS zostaje domyslny (120 s).
    if (!wifiEnsureDns()) return -1;
    WiFiClientSecure client;
    client.setCACert(KALKMATE_CA_CERT);
    client.setTimeout(30);
    HTTPClient http;
    http.setConnectTimeout(12000);
    http.begin(client, _NOTES_ENDPOINT);
    http.addHeader("x-api-key", apiKey);
    if (licenseCode && licenseCode[0])
        http.addHeader("x-license-key", licenseCode);
    {
        uint8_t mac[6];
        esp_read_mac(mac, ESP_MAC_WIFI_STA);
        char did[16];
        snprintf(did, sizeof(did), "%02X%02X%02X%02X%02X%02X",
                 mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
        http.addHeader("x-device-id", did);
    }
    { char dt[68]=""; wifiLoadDeviceToken(dt,sizeof(dt)); if(dt[0]) http.addHeader("x-device-token",dt); }
    http.setTimeout(_NOTES_HTTP_TIMEOUT);

    Serial.printf("[NOTES] sync GET %s\n", _NOTES_ENDPOINT);
    int code = http.GET();
    if (code != 200) {
        Serial.printf("[NOTES] sync HTTP %d\n", code);
        http.end();
        return -1;
    }

    const int expected = http.getSize();   // -1 = nieznany (chunked)
    if (expected > (int)_NOTES_MAX_RESPONSE) {
        Serial.printf("[NOTES] odpowiedz za duza (%d B)\n", expected);
        http.end();
        return -1;
    }
    String body = http.getString();
    http.end();
    // Ucieta / nieudana alokacja -> nie ruszaj starych notatek
    if (body.length() > _NOTES_MAX_RESPONSE ||
        (expected > 0 && (int)body.length() != expected)) {
        Serial.printf("[NOTES] niepelna odpowiedz (%u / %d B)\n",
                      (unsigned)body.length(), expected);
        return -1;
    }

    // fw 3.0.0 (docs/ble-protocol.md 12.2): urzadzenie bez konta — nie nadpisuj
    // lokalnych notatek (dawniej zapisywana byla pusta lista).
    if (strstr(body.c_str(), "\"userClaimed\":false")) {
        Serial.println("[NOTES] urzadzenie bez konta — lokalne notatki zostaja");
        return 0;
    }
    const char* b = body.c_str();
    const int blen = (int)body.length();
    std::vector<_KalkEnt> ents;
    size_t outBytes = 0;
    int pr = _kalkParseEntries(b, blen, "notes", _NOTES_MAX_BYTES, ents, outBytes, "NOTES");
    if (pr == 0) return 0;     // brak pola "notes" — jak dotad: stary plik zostaje
    if (pr < 0) return -1;     // uszkodzone dane — stary plik zostaje

    bool ok = _kalkSpiffsWriteAtomic(_NOTES_FILE, _NOTES_TMP_FILE, outBytes,
                                     [&](File& f) { return _kalkWriteEntries(f, b, ents); });
    if (!ok) {
        Serial.println("[NOTES] blad zapisu SPIFFS");
        return -1;
    }
    Serial.printf("[NOTES] zapisano %u notatek (%u B)\n",
                  (unsigned)ents.size(), (unsigned)outBytes);
    return (int)ents.size();
}

namespace {

// Nieuzywane w src/ (zachowane 1:1).
[[maybe_unused]] void notesClear() {
    if (!_notesEnsureFs()) return;
    if (SPIFFS.exists(_NOTES_FILE)) SPIFFS.remove(_NOTES_FILE);
    _notesTitleCache.clear();
}

}  // namespace

// =====================================================================
//  Ekran Notatki — lista offline + sync z serwera
//
//  btnPressed() z app/globals.
// =====================================================================

void showNotesScreen(U8G2 &d) {
    inputWaitRelease();
    notesBuildTitleCache();   // raz na wejscie — lista bez czytania pliku co klatke

    const char* screenTitle = _notesTr("Notatki", "Notes", "Notizen", "Poznamky");
    int listScroll = 0;

    auto drawList = [&](int cursor, int count) {
        if (count == 0) {
            uiMessage(d, screenTitle, UI_ICO_NOTES,
                _notesTr("Brak notatek. Dodaj je",
                   "No notes. Add them",
                   "Keine Notizen. Fuege sie",
                   "Zadne poznamky. Pridejte je"),
                _notesTr("w panelu klienta i zsynchron.",
                   "in user panel and sync.",
                   "im Kundenpanel hinzu und sync.",
                   "v zakaznickem panelu a synch."),
                nullptr,
                _notesTr("OK = sync   < = wyjscie",
                   "OK = sync   < = exit",
                   "OK = sync   < = beenden",
                   "OK = sync   < = konec"));
            return;
        }
        // Tytuly z cache — bez I/O
        _kalkDrawEntryList(d, screenTitle, cursor, count, listScroll,
            [&](int idx) {
                return (idx < (int)_notesTitleCache.size()) ? _notesTitleCache[idx] : String();
            },
            _notesTr("OK = otworz   v = sync   < = wyjscie",
               "OK = open   v = sync   < = exit",
               "OK = oeffnen  v = sync  < = beenden",
               "OK = otevrit   v = sync   < = konec"));
    };

    auto drawDetail = [&](const NoteEntry& n) {
        // User czyta — dluzszy timeout snu zamiast trwalej blokady
        powerSetMinTimeout(_KALK_READ_TIMEOUT_MS);
        // Rozbij content na linie (~42 znaki dla czcionki 6x10). Tresc jest
        // juz ASCII (notesGet), wiec ciecie nie trafi w srodek znaku UTF-8.
        std::vector<String> lines;
        _kalkWrapLines(n.content, 42, lines);
        int scrollLine = 0;
        bool needRedraw = true;   // rysuj tylko po zmianie (bez sendBuffer co 20 ms)
        while (true) {
            if (powerCheckSleep()) needRedraw = true;
            if (panicTriggered()) { powerSetMinTimeout(0); return; }

            if (needRedraw) {
                needRedraw = false;
                d.clearBuffer();
                _kalkViewerHeader(d, n.title, scrollLine, (int)lines.size());

                d.setFont(UI_FONT);
                for (int i = 0; i < 4; i++) {
                    int idx = scrollLine + i;
                    if (idx >= (int)lines.size()) break;
                    d.drawStr(2, _KALK_VIEW_Y(i), lines[idx].c_str());
                }
                _kalkViewerScrollbar(d, scrollLine, (int)lines.size(), 4);
                d.sendBuffer();
            }

            inputScan();
            if (inputKeyConsume(KEY_PLUS) || inputKeyConsume(KEY_8)) {
                if (scrollLine > 0) { scrollLine--; needRedraw = true; }
            }
            if (inputKeyConsume(KEY_MINUS) || inputKeyConsume(KEY_2)) {
                if (scrollLine < (int)lines.size() - 4) { scrollLine++; needRedraw = true; }
            }
            if (inputKeyConsume(KEY_PLUSMINUS) || inputKeyConsume(KEY_4) ||
                inputKeyConsume(KEY_CCE)) {
                powerSetMinTimeout(0);
                inputWaitRelease();
                return;
            }
            delay(20);
        }
    };

    auto syncFromServer = [&]() {
        auto drawSyncing = [&]() {
            _kalkDrawSyncing(d, screenTitle,
                _notesTr("Synchronizacja...", "Syncing...", "Synchronisiere...", "Synchronizace..."),
                _notesTr("Lacze z serwerem", "Connecting to server", "Verbinde mit Server", "Pripojuji k serveru"));
        };
        drawSyncing();

        // Ensure WiFi connected (uzyj zapisanego SSID/pass)
        if (WiFi.status() != WL_CONNECTED) {
            char ssid[33] = "", pass[64] = "";
            if (wifiLoadSaved(ssid, sizeof(ssid), pass, sizeof(pass))) {
                wifiConnectStart(ssid, pass);   // STA + TxPower; nie restartuje trwajacego laczenia
                uint32_t t0 = millis();
                while (WiFi.status() != WL_CONNECTED && millis() - t0 < 10000) {
                    // fw 2.2.0: panic dziala tez w trakcie laczenia (bylo 10 s gluchej petli)
                    inputScan();
                    panicCheck();
                    if (panicTriggered()) break;
                    delay(100);
                    drawSyncing();   // animacja kropek
                }
            }
            memset(pass, 0, sizeof(pass));
            if (panicTriggered()) return -1;
        }
        if (WiFi.status() != WL_CONNECTED) {
            uiMessage(d, screenTitle, UI_ICO_WIFI,
                _notesTr("Brak WiFi", "No WiFi", "Kein WLAN", "Bez WiFi"),
                _notesTr("Ustawienia -> WiFi i konto", "Settings -> WiFi & account",
                         "Einstellungen -> WLAN & Konto", "Nastaveni -> WiFi a ucet"));
            delay(2000);
            return -1;
        }

        // Licencja opcjonalna - nowy model uzywa deviceId. Stara licencja
        // moze byc dalej obecna jako fallback.
        char licKey[40];
        wifiLoadLicense(licKey, sizeof(licKey));
        int n = notesSync(licKey, KALK_API_KEY);
        notesBuildTitleCache();   // plik (moze) sie zmienil
        if (n < 0) {
            uiMessage(d, screenTitle, UI_ICO_WARN,
                _notesTr("Blad synchronizacji", "Sync error", "Sync-Fehler", "Chyba synchronizace"));
        } else {
            char buf[40];
            snprintf(buf, sizeof(buf),
                _notesTr("Pobrano: %d notatek", "Downloaded: %d notes", "Geladen: %d Notizen", "Stazeno: %d poznamek"),
                n);
            uiMessage(d, screenTitle, UI_ICO_CHECK, buf);
        }
        delay(1500);
        return n;
    };

    int cursor = 0;
    int count = (int)_notesTitleCache.size();
    drawList(cursor, count);

    while (true) {
        if (powerCheckSleep()) drawList(cursor, count);
        if (panicTriggered()) return;
        if (btnPressed(BTN_UP)) {
            if (cursor > 0) cursor--;
            drawList(cursor, count);
        }
        if (btnPressed(BTN_DOWN)) {
            if (count == 0) {
                // gdy lista pusta i naciskasz DOWN — sync
                syncFromServer();
                count = (int)_notesTitleCache.size();
                cursor = 0;
                drawList(cursor, count);
            } else {
                if (cursor < count - 1) cursor++;
                else {
                    // ostatnia pozycja + DOWN = sync
                    syncFromServer();
                    count = (int)_notesTitleCache.size();
                    if (cursor >= count) cursor = count > 0 ? count - 1 : 0;
                }
                drawList(cursor, count);
            }
        }
        if (btnPressed(BTN_OK)) {
            if (count == 0) {
                syncFromServer();
                count = (int)_notesTitleCache.size();
                cursor = 0;
                drawList(cursor, count);
            } else {
                NoteEntry n;
                if (notesGet(cursor, n)) drawDetail(n);
                drawList(cursor, count);
            }
        }
        if (btnPressed(BTN_LEFT) || btnPressed(BTN_BACK)) {
            return;
        }
        delay(20);
    }
}
