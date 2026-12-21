// data/kalk_entries.cpp — wspolne helpery JSON / UTF-8 / plikow wpisow
// [{"t":"..","c":".."},...] na SPIFFS i UI list wpisow (notatki + sprawdziany).
// Port 1:1 z src/notes.h:63-454, 570-675 (szablony _kalkSpiffsWriteAtomic
// i _kalkDrawEntryList sa w naglowku).
#include "data/kalk_entries.h"

#include <cstdlib>
#include <cstring>

#include "esp_heap_caps.h"

#include "app/i18n_extra.h"
#include "app/settings.h"
#include "data/kalk_translit.h"

namespace {

// TODO(platform): brak ps_malloc w kalk/core.h — odpowiednik Arduino
// (esp32-hal-psram.c): heap_caps_malloc(SPIRAM | 8BIT); bez PSRAM zwraca nullptr.
void* ps_malloc(size_t size) {
    return heap_caps_malloc(size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
}

// TODO(platform): brak String::lastIndexOf(char, fromIndex) w kalk/core.h —
// semantyka Arduino (WString.cpp): szukanie wstecz od fromIndex wlacznie,
// -1 gdy fromIndex >= length() albo brak znaku.
int _strLastIndexOf(const String& s, char c, unsigned fromIndex) {
    if (fromIndex >= s.length()) return -1;
    const char* b = s.c_str();
    for (int i = (int)fromIndex; i >= 0; i--) {
        if (b[i] == c) return i;
    }
    return -1;
}

// =====================================================================
//  JSON-aware helpery (notes + tests). Wszystkie pomijaja zawartosc
//  stringow — nawiasy/cudzyslowy w tresci (LaTeX "\left\{", przedzialy
//  "[a, b)" itp.) nie psuja indeksowania obiektow.
// =====================================================================

// q = indeks otwierajacego ". Zwraca indeks zamykajacego " albo -1.
// Escape (\x) zawsze zajmuje 2 znaki, wiec \\" konczy string poprawnie.
int _jsonSkipStr(const char* s, int len, int q) {
    if (q < 0 || q >= len || s[q] != '"') return -1;
    int i = q + 1;
    while (i < len) {
        char c = s[i];
        if (c == '\\') i += 2;
        else if (c == '"') return i;
        else i++;
    }
    return -1;
}

// Pasujacy nawias zamykajacy dla otwierajacego na openPos. -1 gdy brak.
int _jsonMatch(const char* s, int len, int openPos, char open, char close) {
    int depth = 0;
    for (int i = openPos; i < len; i++) {
        char c = s[i];
        if (c == '"') {
            i = _jsonSkipStr(s, len, i);
            if (i < 0) return -1;
            continue;
        }
        if (c == open) depth++;
        else if (c == close) {
            depth--;
            if (depth == 0) return i;
        }
    }
    return -1;
}

// Nastepny obiekt {...} od pozycji from (pomija stringi). Zwraca indeks '{'
// (objEnd = indeks pasujacego '}') albo -1.
int _jsonNextObj(const char* s, int len, int from, int& objEnd) {
    for (int i = from; i < len; i++) {
        char c = s[i];
        if (c == '"') {
            i = _jsonSkipStr(s, len, i);
            if (i < 0) return -1;
            continue;
        }
        if (c == '{') {
            objEnd = _jsonMatch(s, len, i, '{', '}');
            return objEnd < 0 ? -1 : i;
        }
    }
    return -1;
}

// Pole "name":"..." na PIERWSZYM poziomie obiektu [objS..objE] (objS = '{').
// vS/vE = zakres wartosci bez cudzyslowow (vE wylacznie), nadal JSON-encoded.
// false gdy brak pola albo wartosc nie jest stringiem (np. null).
bool _jsonFindField(const char* s, int objS, int objE,
                                  const char* name, int& vS, int& vE) {
    const int nameLen = (int)strlen(name);
    const int lim = objE + 1;
    int depth = 0;
    for (int i = objS; i <= objE; i++) {
        char c = s[i];
        if (c == '"') {
            int e = _jsonSkipStr(s, lim, i);
            if (e < 0) return false;
            if (depth == 1 && e - i - 1 == nameLen && memcmp(s + i + 1, name, nameLen) == 0) {
                int j = e + 1;
                while (j <= objE && (s[j] == ' ' || s[j] == '\t' || s[j] == '\r' || s[j] == '\n')) j++;
                if (j <= objE && s[j] == ':') {   // klucz (wartosc nigdy nie ma ':' po sobie)
                    j++;
                    while (j <= objE && (s[j] == ' ' || s[j] == '\t' || s[j] == '\r' || s[j] == '\n')) j++;
                    if (j > objE || s[j] != '"') return false;
                    int ve = _jsonSkipStr(s, lim, j);
                    if (ve < 0) return false;
                    vS = j + 1;
                    vE = ve;
                    return true;
                }
            }
            i = e;
            continue;
        }
        if (c == '{' || c == '[') depth++;
        else if (c == '}' || c == ']') depth--;
    }
    return false;
}

// Dopisuje code point jako UTF-8 (\u0000 pomijamy — ucialby C-string).
void _kalkAppendUtf8(String& out, uint32_t cp) {
    if (cp == 0) return;
    if (cp < 0x80) {
        out += (char)cp;
    } else if (cp < 0x800) {
        out += (char)(0xC0 | (cp >> 6));
        out += (char)(0x80 | (cp & 0x3F));
    } else if (cp < 0x10000) {
        out += (char)(0xE0 | (cp >> 12));
        out += (char)(0x80 | ((cp >> 6) & 0x3F));
        out += (char)(0x80 | (cp & 0x3F));
    } else {
        out += (char)(0xF0 | (cp >> 18));
        out += (char)(0x80 | ((cp >> 12) & 0x3F));
        out += (char)(0x80 | ((cp >> 6) & 0x3F));
        out += (char)(0x80 | (cp & 0x3F));
    }
}

// 4 cyfry hex -> wartosc, -1 gdy niepoprawne.
int _kalkHex4(const char* s) {
    int v = 0;
    for (int k = 0; k < 4; k++) {
        char c = s[k];
        v <<= 4;
        if (c >= '0' && c <= '9') v |= c - '0';
        else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10;
        else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10;
        else return -1;
    }
    return v;
}

// Dekoder escape'ow JSON — JEDNOPRZEBIEGOWY, znak po znaku. Poprzednia
// wersja (seria String::replace) zamieniala "\n" takze wewnatrz "\\neq",
// "\\nu", "\\nabla", "\\notin", "\\neg" (LaTeX) i psula je.
// Wynik: UTF-8 (\uXXXX zamieniane na bajty UTF-8; transliteracja do ASCII
// osobno w _kalkUtf8ToAscii). \t -> spacja (OLED nie ma tabulatora), \r pomijane.
String _jsonUnescape(const char* s, int len) {
    String out;
    out.reserve(len);
    for (int i = 0; i < len; i++) {
        char c = s[i];
        if (c != '\\' || i + 1 >= len) { out += c; continue; }
        char e = s[++i];
        switch (e) {
            case '"':  out += '"';  break;
            case '\\': out += '\\'; break;
            case '/':  out += '/';  break;
            case 'n':  out += '\n'; break;
            case 't':  out += ' ';  break;
            case 'r':  break;
            case 'b':  break;
            case 'f':  break;
            case 'u': {
                int cp = (i + 4 < len) ? _kalkHex4(s + i + 1) : -1;
                if (cp < 0) { out += '?'; break; }      // uszkodzone \u
                i += 4;
                uint32_t full = (uint32_t)cp;
                if (cp >= 0xD800 && cp <= 0xDBFF) {     // para surogatow (np. emoji)
                    int lo = -1;
                    if (i + 6 < len && s[i + 1] == '\\' && s[i + 2] == 'u') lo = _kalkHex4(s + i + 3);
                    if (lo >= 0xDC00 && lo <= 0xDFFF) {
                        full = 0x10000 + (((uint32_t)cp - 0xD800) << 10) + ((uint32_t)lo - 0xDC00);
                        i += 6;
                    } else {
                        full = '?';
                    }
                } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
                    full = '?';                          // samotny surogat
                }
                _kalkAppendUtf8(out, full);
                break;
            }
            default:   out += e; break;                  // nieznany escape — zostaw znak
        }
    }
    return out;
}


// =====================================================================
//  Pliki wpisow [{"t":"..","c":".."},...] na SPIFFS (notes + tests)
// =====================================================================

// Caly plik do bufora (PSRAM gdy jest). nullptr gdy blad. Zwolnic free().
char* _kalkLoadFile(const char* path, int& outLen) {
    outLen = 0;
    File f = SPIFFS.open(path, "r");
    if (!f) return nullptr;
    size_t sz = f.size();
    char* buf = (char*)ps_malloc(sz + 1);
    if (!buf) buf = (char*)malloc(sz + 1);
    if (!buf) { f.close(); return nullptr; }
    size_t n = sz ? f.read((uint8_t*)buf, sz) : 0;
    f.close();
    buf[n] = '\0';
    outLen = (int)n;
    return buf;
}

bool _kalkPutN(File& f, const char* s, size_t n) {
    return n == 0 || f.write((const uint8_t*)s, n) == n;
}
bool _kalkPut(File& f, const char* s) { return _kalkPutN(f, s, strlen(s)); }

}  // namespace

// Liczba wpisow; gdy titles != nullptr — takze tytuly (zdekodowane, ASCII).
int _kalkEntriesScan(const char* path, std::vector<String>* titles) {
    if (titles) titles->clear();
    if (!SPIFFS.exists(path)) return 0;
    int len = 0;
    char* buf = _kalkLoadFile(path, len);
    if (!buf) return 0;
    int count = 0, pos = 0, objE = 0;
    while (true) {
        int objS = _jsonNextObj(buf, len, pos, objE);
        if (objS < 0) break;
        if (titles) {
            int vS = 0, vE = 0;
            String t;
            if (_jsonFindField(buf, objS, objE, "t", vS, vE)) {
                t = _kalkUtf8ToAscii(_jsonUnescape(buf + vS, vE - vS));
            }
            titles->push_back(t);
        }
        count++;
        pos = objE + 1;
    }
    free(buf);
    return count;
}

// Wpis nr idx: tytul (zdekodowany, ASCII) + tresc (zdekodowana; ASCII gdy
// asciiContent — sprawdziany transliteruja dopiero po testsFormat, bo
// np. "∅" -> "{}" zniknalby przy usuwaniu nawiasow grupujacych LaTeX).
bool _kalkEntryGet(const char* path, int idx, String& title, String& content,
                                 bool asciiContent) {
    title = "";
    content = "";
    if (!SPIFFS.exists(path)) return false;
    int len = 0;
    char* buf = _kalkLoadFile(path, len);
    if (!buf) return false;
    int pos = 0, objE = 0, cur = 0;
    bool found = false;
    while (true) {
        int objS = _jsonNextObj(buf, len, pos, objE);
        if (objS < 0) break;
        if (cur == idx) {
            int vS = 0, vE = 0;
            if (_jsonFindField(buf, objS, objE, "t", vS, vE)) {
                title = _kalkUtf8ToAscii(_jsonUnescape(buf + vS, vE - vS));
            }
            if (_jsonFindField(buf, objS, objE, "c", vS, vE)) {
                content = _jsonUnescape(buf + vS, vE - vS);
                if (asciiContent) content = _kalkUtf8ToAscii(content);
            }
            found = true;
            break;
        }
        cur++;
        pos = objE + 1;
    }
    free(buf);
    return found;
}


// Parsuje "<key>":[{"title":"..","content":".."},...] z odpowiedzi serwera.
// Zatrzymuje sie przed wpisem, ktory przekroczylby maxBytes pliku wyjsciowego
// (zapisuje pelne wpisy, nigdy uciety JSON). outBytes = dokladny rozmiar pliku.
// Zwraca: 1 = OK, 0 = brak pola key, -1 = uszkodzona / niepelna tablica.
int _kalkParseEntries(const char* b, int len, const char* key, size_t maxBytes,
                                    std::vector<_KalkEnt>& ents, size_t& outBytes,
                                    const char* tag) {
    ents.clear();
    outBytes = 2;   // "[" + "]"
    char pat[24];
    snprintf(pat, sizeof(pat), "\"%s\":", key);
    const char* p = (const char*)memmem(b, len, pat, strlen(pat));
    if (!p) return 0;
    int arrStart = -1;
    for (int i = (int)(p - b); i < len; i++) {
        if (b[i] == '[') { arrStart = i; break; }
    }
    if (arrStart < 0) return 0;
    // JSON-aware koniec tablicy — brak = ucieta odpowiedz
    int arrEnd = _jsonMatch(b, len, arrStart, '[', ']');
    if (arrEnd < 0) {
        Serial.printf("[%s] brak konca tablicy (ucieta odpowiedz?)\n", tag);
        return -1;
    }
    int cursor = arrStart + 1;
    while (true) {
        while (cursor < arrEnd &&
               (b[cursor] == ' ' || b[cursor] == '\t' || b[cursor] == '\n' ||
                b[cursor] == '\r' || b[cursor] == ',')) cursor++;
        if (cursor >= arrEnd) break;                 // koniec tablicy
        if (b[cursor] != '{') {
            Serial.printf("[%s] nieoczekiwany znak w tablicy @%d\n", tag, cursor);
            return -1;
        }
        int objEnd = _jsonMatch(b, len, cursor, '{', '}');
        if (objEnd < 0 || objEnd > arrEnd) {
            Serial.printf("[%s] obj parse fail @%d\n", tag, cursor);
            return -1;
        }
        _KalkEnt e = { -1, -1, -1, -1 };
        if (!_jsonFindField(b, cursor, objEnd, "title", e.tS, e.tE)) e.tS = e.tE = -1;
        if (!_jsonFindField(b, cursor, objEnd, "content", e.cS, e.cE)) e.cS = e.cE = -1;
        // {"t":"<t>","c":"<c>"} = 15 znakow + wartosci (+ przecinek)
        size_t entBytes = 15 + (e.tS >= 0 ? (size_t)(e.tE - e.tS) : 0)
                             + (e.cS >= 0 ? (size_t)(e.cE - e.cS) : 0)
                             + (ents.empty() ? 0 : 1);
        if (outBytes + entBytes > maxBytes) {
            Serial.printf("[%s] limit %u B — pomijam dalsze wpisy (zapisano %u)\n",
                          tag, (unsigned)maxBytes, (unsigned)ents.size());
            break;
        }
        outBytes += entBytes;
        ents.push_back(e);
        cursor = objEnd + 1;
    }
    return 1;
}

// Zapis wpisow w formacie pliku. false = blad zapisu (np. brak miejsca).
bool _kalkWriteEntries(File& f, const char* b, const std::vector<_KalkEnt>& ents) {
    if (!_kalkPut(f, "[")) return false;
    for (size_t k = 0; k < ents.size(); k++) {
        const _KalkEnt& e = ents[k];
        if (k && !_kalkPut(f, ",")) return false;
        if (!_kalkPut(f, "{\"t\":\"")) return false;
        if (e.tS >= 0 && !_kalkPutN(f, b + e.tS, (size_t)(e.tE - e.tS))) return false;
        if (!_kalkPut(f, "\",\"c\":\"")) return false;
        if (e.cS >= 0 && !_kalkPutN(f, b + e.cS, (size_t)(e.cE - e.cS))) return false;
        if (!_kalkPut(f, "\"}")) return false;
    }
    return _kalkPut(f, "]");
}

// Zawijanie tekstu ASCII do linii po maxCols znakow (lamanie na spacji gdy
// sie da). Tekst musi byc juz po _kalkUtf8ToAscii.
void _kalkWrapLines(const String& text, int maxCols, std::vector<String>& lines) {
    lines.clear();
    String content = text;
    while (content.length() > 0) {
        int nl = content.indexOf('\n');
        String chunk = nl >= 0 ? content.substring(0, nl) : content;
        content = nl >= 0 ? content.substring(nl + 1) : "";
        while ((int)chunk.length() > maxCols) {
            int breakPos = maxCols;
            int spacePos = _strLastIndexOf(chunk, ' ', (unsigned)maxCols);
            if (spacePos > maxCols * 3 / 4) breakPos = spacePos;
            lines.push_back(chunk.substring(0, breakPos));
            chunk = chunk.substring(breakPos);
            if (chunk.length() > 0 && chunk[0] == ' ') chunk = chunk.substring(1);
        }
        lines.push_back(chunk);
    }
}

// Lokalny helper tlumaczen: 0=PL, 1=EN, 2=DE, 3=CS (bez diakrytykow).
// Wlasny (nie mT() z main.cpp), zeby ten plik obslugiwal 4 jezyki niezaleznie.
const char* _notesTr(const char* pl, const char* en, const char* de, const char* cs) {
    if (kalkSettings.language >= KALK_TR_EXTRA_FIRST) return kalkTrExtra(en, kalkSettings.language);  // 4..11 (11=ko: brak tlumaczen -> en)
    switch (kalkSettings.language) {
        case 0:  return pl;
        case 2:  return de;
        case 3:  return cs;
        default: return en;
    }
}

// =====================================================================
//  Wspolne elementy UI list wpisow (notatki + sprawdziany, styl ui_kit.h)
// =====================================================================

const char* _kalkUntitled() {
    return _notesTr("(bez tytulu)", "(no title)", "(ohne Titel)", "(bez nazvu)");
}

// Tekst przyciety do maxW px (aktualna czcionka), z ".." na koncu.
String _kalkFitText(U8G2 &d, const String& s, int maxW) {
    if (d.getStrWidth(s.c_str()) <= maxW) return s;
    String t = s;
    while (t.length() > 0) {
        t.remove(t.length() - 1);
        while (t.length() > 0 && t[t.length() - 1] == ' ') t.remove(t.length() - 1);
        String c = t + "..";
        if (d.getStrWidth(c.c_str()) <= maxW) return c;
    }
    return String("..");
}

// Naglowek czytnika: "< Tytul" + pozycja "linia/linii" z prawej.
void _kalkViewerHeader(U8G2 &d, const String& title, int pos, int total) {
    char cnt[24] = "";   // src: 16 — wiecej tylko dla -Wformat-truncation (2x int)
    if (total > 0) snprintf(cnt, sizeof(cnt), "%d/%d", pos + 1, total);
    d.setFont(UI_FONT_SMALL);
    const int cw = cnt[0] ? d.getStrWidth(cnt) : 0;
    d.setFont(UI_FONT);
    String t = _kalkFitText(d, title.length() ? title : String(_kalkUntitled()),
                            250 - cw - 10 - 12);
    uiHeader(d, t.c_str(), true, cnt);
}

// Cienki pasek przewijania czytnika (x 254..255) — tekst zawijany na 42
// znaki (x 2..253) zostaje nietkniety.
void _kalkViewerScrollbar(U8G2 &d, int scroll, int total, int rows) {
    if (total <= rows) return;
    const int top = 14, h = 50;
    int barH = h * rows / total;
    if (barH < 4) barH = 4;
    const int maxScroll = total - rows;
    if (scroll > maxScroll) scroll = maxScroll;
    if (scroll < 0) scroll = 0;
    const int barY = top + (h - barH) * scroll / maxScroll;
    d.setDrawColor(1);
    for (int y = top; y < top + h; y += 2) d.drawPixel(255, y);
    d.drawBox(254, barY, 2, barH);
}

// Ekran "trwa synchronizacja": naglowek, tekst, kropki, maly podpis.
void _kalkDrawSyncing(U8G2 &d, const char* title, const char* l1, const char* l2) {
    d.clearBuffer();
    uiHeader(d, title, false);
    d.setFont(UI_FONT);
    d.setBitmapMode(1);
    const int w = d.getStrWidth(l1);
    const int x = (UI_W - (w + 12)) / 2;
    d.drawXBM(x, 23, 8, 8, UI_ICO_CLOUD);
    d.setBitmapMode(0);
    d.drawStr(x + 12, 31, l1);
    uiSpinner(d, UI_W / 2, 43);
    if (l2 && l2[0]) {
        d.setFont(UI_FONT_SMALL);
        uiCenter(d, 59, l2);
        d.setFont(UI_FONT);
    }
    d.sendBuffer();
}
