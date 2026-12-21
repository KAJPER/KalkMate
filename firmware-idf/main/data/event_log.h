#pragma once
// ========================================================================
// data/event_log.h — bufor zdarzen /evlog.txt (SPIFFS) wysylany do serwera
// Zrodlo: src/event_log.h  |  Grupa portu: G6
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include <cstddef>

#define _EVLOG_MAX_BYTES   3072   // ~kilkadziesiat linii — tani upload, nie zapycha SPIFFS

// Dopisz zdarzenie (tag krotki, np. "WIFI"/"TLS"/"CAM"/"BOOT"; msg bez
// znaku '|' ani nowej linii — oba sa zamieniane na spacje).
void logEvent(const char* tag, const char* msg);

void logEventf(const char* tag, const char* fmt, ...);

// Odczytaj caly bufor do przeslania (pusty string gdy brak/nic). buf musi
// miec min. _EVLOG_MAX_BYTES+1 bajtow.
size_t logEventRead(char* buf, size_t bufSize);

// Wolane PO potwierdzonej (HTTP 200) wysylce — zeby nie wyslac tych samych
// zdarzen drugi raz.
void logEventClear();
