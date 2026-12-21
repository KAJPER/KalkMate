#pragma once
// ========================================================================
// data/kalk_entries.h — wspolne helpery JSON/SPIFFS/listy wpisow dla notes i tests
// Zrodlo: src/notes.h:41-44, 63-457, 572-676 (wspolne helpery notatek i sprawdzianow)  |  Grupa portu: G6
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include <vector>
#include "kalk/core.h"
#include "kalk/display.h"
#include "kalk/fs.h"
#include "ui/ui_kit.h"


// Ekrany "do czytania" (notatka / sprawdzian): zamiast trwalej blokady snu
// dluzszy timeout — zapomniane urzadzenie w koncu zasnie.
#define _KALK_READ_TIMEOUT_MS  (10UL * 60UL * 1000UL)

struct _KalkEnt { int tS, tE, cS, cE; };

// Liczba wpisow; gdy titles != nullptr — takze tytuly (zdekodowane, ASCII).
int _kalkEntriesScan(const char* path, std::vector<String>* titles);

// Wpis nr idx: tytul (zdekodowany, ASCII) + tresc (zdekodowana; ASCII gdy
// asciiContent — sprawdziany transliteruja dopiero po testsFormat, bo
// np. "∅" -> "{}" zniknalby przy usuwaniu nawiasow grupujacych LaTeX).
bool _kalkEntryGet(const char* path, int idx, String& title, String& content,
                                 bool asciiContent = true);

// Parsuje "<key>":[{"title":"..","content":".."},...] z odpowiedzi serwera.
// Zatrzymuje sie przed wpisem, ktory przekroczylby maxBytes pliku wyjsciowego
// (zapisuje pelne wpisy, nigdy uciety JSON). outBytes = dokladny rozmiar pliku.
// Zwraca: 1 = OK, 0 = brak pola key, -1 = uszkodzona / niepelna tablica.
int _kalkParseEntries(const char* b, int len, const char* key, size_t maxBytes,
                                    std::vector<_KalkEnt>& ents, size_t& outBytes,
                                    const char* tag);

// Zapis wpisow w formacie pliku. false = blad zapisu (np. brak miejsca).
bool _kalkWriteEntries(File& f, const char* b, const std::vector<_KalkEnt>& ents);


// Zapis "atomowy": najpierw plik tymczasowy, podmiana (remove+rename) dopiero
// gdy calosc zapisana i rozmiar sie zgadza. Ucieta synchronizacja nie kasuje
// starych danych. Gdy na druga kopie brak miejsca (np. mala partycja
// SPIFFS) — dane sa juz kompletne i zwalidowane w RAM, wiec zapis wprost.
template <typename Writer>
inline bool _kalkSpiffsWriteAtomic(const char* path, const char* tmpPath,
                                          size_t expected, Writer writer) {
    auto writeTo = [&](const char* dst) -> bool {
        File f = SPIFFS.open(dst, "w");
        if (!f) return false;
        bool ok = writer(f);
        f.close();
        if (ok) {
            File r = SPIFFS.open(dst, "r");
            ok = r && (size_t)r.size() == expected;
            if (r) r.close();
        }
        return ok;
    };
    if (SPIFFS.exists(tmpPath)) SPIFFS.remove(tmpPath);
    if (writeTo(tmpPath)) {
        if (SPIFFS.exists(path)) SPIFFS.remove(path);   // rename nie nadpisuje
        if (SPIFFS.rename(tmpPath, path)) return true;
    }
    Serial.printf("[FS] zapis przez %s nieudany — zapis wprost do %s\n", tmpPath, path);
    if (SPIFFS.exists(tmpPath)) SPIFFS.remove(tmpPath);
    if (SPIFFS.exists(path)) SPIFFS.remove(path);
    if (writeTo(path)) return true;
    if (SPIFFS.exists(path)) SPIFFS.remove(path);       // nie zostawiaj polowki
    return false;
}

// Zawijanie tekstu ASCII do linii po maxCols znakow (lamanie na spacji gdy
// sie da). Tekst musi byc juz po _kalkUtf8ToAscii.
void _kalkWrapLines(const String& text, int maxCols, std::vector<String>& lines);

// Tlumaczenie PL/EN/DE/CS (+ kalkTrExtra dla 4..10) — notes, tests i helpery list.

const char* _notesTr(const char* pl, const char* en, const char* de, const char* cs);

const char* _kalkUntitled();

String _kalkFitText(U8G2 &d, const String& s, int maxW);

// Lista tytulow: naglowek z licznikiem, 3 wiersze z ">", pasek przewijania,
// stopka z podpowiedzia (sync = DOWN na ostatniej pozycji — nieoczywiste).
// titleAt(idx) -> String. scroll trzymany przez wywolujacego.
template <typename TitleAt>
inline void _kalkDrawEntryList(U8G2 &d, const char* title, int cursor, int count,
                                      int& scroll, TitleAt titleAt, const char* foot) {
    d.clearBuffer();
    uiHeaderCount(d, title, false, cursor, count);
    uiFitScroll(cursor, count, scroll, UI_ROWS_FOOTER);
    d.setFont(UI_FONT);
    for (int r = 0; r < UI_ROWS_FOOTER; r++) {
        int idx = scroll + r;
        if (idx >= count) break;
        String t = titleAt(idx);
        if (t.length() == 0) t = _kalkUntitled();
        t = _kalkFitText(d, t, UI_CHEVRON_X - 4 - 8);
        uiRow(d, r, idx == cursor, nullptr, t.c_str(), nullptr, true);
    }
    uiScrollbar(d, scroll, count, UI_ROWS_FOOTER);
    uiFooter(d, foot);
    d.sendBuffer();
}


// Naglowek czytnika: "< Tytul" + pozycja "linia/linii" z prawej.
void _kalkViewerHeader(U8G2 &d, const String& title, int pos, int total);

// Cienki pasek przewijania czytnika (x 254..255) — tekst zawijany na 42
// znaki (x 2..253) zostaje nietkniety.
void _kalkViewerScrollbar(U8G2 &d, int scroll, int total, int rows);

#define _KALK_VIEW_Y(i)  (UI_ROW_Y0 + (i) * UI_ROW_H)

// Ekran "trwa synchronizacja": naglowek, tekst, kropki, maly podpis.
void _kalkDrawSyncing(U8G2 &d, const char* title, const char* l1, const char* l2);
