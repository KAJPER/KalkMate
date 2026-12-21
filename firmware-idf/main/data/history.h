#pragma once
// ========================================================================
// data/history.h — historia rozwiazan (SPIFFS /histN.bin)
// Zrodlo: src/history.h  |  Grupa portu: G6
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"

struct HistoryEntry {
    String question;
    String answer;
    uint32_t timestamp;   // sekund od startu (millis()/1000)
};

// Zapisuje wpis. Zwraca false przy bledzie (brak SPIFFS, pelna pamiec,
// blad NVS) — historia jest pomocnicza, wolajacy tylko loguje.
bool historySave(const String& question, const String& answer);

// Zwraca liczbe wpisow (0..HIST_LIMIT)
uint8_t historyCount();

// Pobiera wpis o indeksie 0 = najnowszy, count-1 = najstarszy
bool historyGet(uint8_t newestIdx, HistoryEntry& out);
