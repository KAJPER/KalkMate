#pragma once
// ========================================================================
// data/offline_queue.h — kolejka zadan offline (NVS "kalkoq" + SPIFFS)
// Zrodlo: src/offline_queue.h  |  Grupa portu: G3
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"

#define _OQ_NS            "kalkoq"
#define _OQ_MAX           3          // max zadan w kolejce
#define _OQ_MAX_ATTEMPTS  3          // nieudanych prob, po ktorych pozycja jest usuwana
#define _OQ_TEXT_MAX      2048       // max bajtow tekstu zadania (UTF-8)

enum OqAddResult : uint8_t { OQ_ADDED = 0, OQ_FULL = 1, OQ_ERROR = 2 };

struct OfflineTask {
    uint8_t type;      // 0 = text, 1 = photo
    String  text;      // tresc dla type==0 (wczytana z pliku)
    String  path;      // sciezka pliku SPIFFS (oba typy)
    String  reqId;     // x-request-id
    uint8_t attempts;  // nieudane proby do tej pory
};

// Nowy x-request-id: 16 znakow hex (serwer przyjmuje 8-64 znaki [A-Za-z0-9_-]).
void offlineMakeRequestId(char* out /* min. 17 B */);

// Ilosc zadan w kolejce (0 gdy brak lub blad NVS)
uint8_t offlineQueueCount();

// Dodaj zadanie tekstowe (tresc na SPIFFS). rid = x-request-id uzyty przy
// pierwszej probie (pusty -> nowy). attempts = ile prob juz sie nie udalo.
uint8_t offlineQueueAddText(const char* text, const char* rid, uint8_t attempts);

// Dodaj zdjecie JPEG (kopiowane do SPIFFS od razu — bufor mozna zwolnic).
uint8_t offlineQueueAddPhoto(const uint8_t* jpegBuf, size_t jpegLen,
                                    const char* rid, uint8_t attempts);

// Odczytaj zadanie o indeksie idx (0-based) bez usuwania. Dla tekstu
// wczytuje tresc z pliku. false = poza zakresem / blad NVS / brak SPIFFS /
// brak lub uszkodzony plik.
bool offlineQueuePeek(uint8_t idx, OfflineTask& out);

// Zwieksza licznik nieudanych prob pierwszej pozycji; zwraca nowa wartosc.
uint8_t offlineQueueBumpAttempts();

// Usun pierwsze zadanie z kolejki (FIFO — przesuwa pozostale w gore).
void offlineQueueRemoveFirst();

// Wyczysc cala kolejke (NVS + wszystkie pliki /oq* na SPIFFS, takze sieroty).
void offlineQueueClear();
