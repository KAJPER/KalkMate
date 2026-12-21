// data/event_log.cpp — kompaktowy log WAZNYCH zdarzen (bledy/resety/awarie
// polaczen), trzymany w SPIFFS i wysylany do serwera przy okazji istniejacej
// rejestracji urzadzenia (accountRegister()). Port 1:1 z src/event_log.h.
//
// Kazda linia w pliku: <epoch>|<tag>|<wiadomosc>\n
// epoch=0 gdy NTP jeszcze nie zsynchronizowane w momencie zdarzenia.
// Po przekroczeniu _EVLOG_MAX_BYTES nowe zdarzenia sa po cichu pomijane.
// Czyszczony dopiero po potwierdzonej (HTTP 200) wysylce w accountRegister().
#include "data/event_log.h"

#include <cstdarg>
#include <cstdio>
#include <ctime>

#include "kalk/core.h"
#include "kalk/fs.h"

#define _EVLOG_PATH        "/evlog.txt"

namespace {

// Wola SPIFFS.begin() jesli jeszcze nie zamontowany — bezpieczne wielokrotne
// wywolanie (offline_queue robi to samo przy swoich plikach).
bool _evlogFs() {
    static bool mounted = false;
    if (mounted) return true;
    mounted = SPIFFS.begin(false);
    return mounted;
}

}  // namespace

void logEvent(const char* tag, const char* msg) {
    if (!_evlogFs()) return;
    File f = SPIFFS.open(_EVLOG_PATH, FILE_APPEND);
    if (!f) return;
    if (f.size() >= _EVLOG_MAX_BYTES) { f.close(); return; }

    time_t now = time(nullptr);
    long epoch = (now > 1600000000L) ? (long)now : 0;   // >2020-09 = NTP juz zsynchronizowane

    char line[160];
    char cleanMsg[100];
    size_t j = 0;
    for (size_t i = 0; msg[i] && j < sizeof(cleanMsg) - 1; i++) {
        char c = msg[i];
        cleanMsg[j++] = (c == '|' || c == '\n' || c == '\r') ? ' ' : c;
    }
    cleanMsg[j] = '\0';
    int n = snprintf(line, sizeof(line), "%ld|%s|%s\n", epoch, tag, cleanMsg);
    if (n > 0) f.write((const uint8_t*)line, (size_t)min((size_t)n, sizeof(line) - 1));
    f.close();
}

void logEventf(const char* tag, const char* fmt, ...) {
    char buf[100];
    va_list args;
    va_start(args, fmt);
    vsnprintf(buf, sizeof(buf), fmt, args);
    va_end(args);
    logEvent(tag, buf);
}

size_t logEventRead(char* buf, size_t bufSize) {
    buf[0] = '\0';
    if (!_evlogFs() || !SPIFFS.exists(_EVLOG_PATH)) return 0;
    File f = SPIFFS.open(_EVLOG_PATH, FILE_READ);
    if (!f) return 0;
    size_t n = f.readBytes(buf, bufSize - 1);
    buf[n] = '\0';
    f.close();
    return n;
}

void logEventClear() {
    if (_evlogFs() && SPIFFS.exists(_EVLOG_PATH)) SPIFFS.remove(_EVLOG_PATH);
}
