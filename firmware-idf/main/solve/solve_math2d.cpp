// solve/solve_math2d.cpp — rozwiazania ze wzorami 2D (LaTeX $...$)
// Port 1:1 z src/solve_math2d.h.
// =====================================================================
//  solve_math2d.h — wzory 2D na OLED (fw 2.3.0)
//
//  Serwer (fw >= 2.3.0) wysyla wzory w LaTeX miedzy $...$, tekst opisowy
//  zwyklym tekstem. Tu: maly parser podzbioru LaTeX -> drzewo elementow
//  (ulamek z kreska, pierwiastek z daszkiem, calka z granicami, suma/
//  iloczyn, lim z dolnym zapisem, potegi/indeksy, nawiasy rozciagane do
//  wysokosci zawartosci), pomiar i rysowanie, a nad tym zawijanie akapitow
//  (slowa + wzory) w wiersze o ROZNEJ wysokosci i przegladarka z
//  przewijaniem po wierszach.
//
//  Dolaczany z solve_screen.h ZA _solDrawMathLine / _solFormatMath (korzysta
//  z nich dla tekstu opisowego i jako awaryjny zapis liniowy).
//  Rozwiazanie bez '$' (starszy serwer, solvery offline, stara historia)
//  idzie dotychczasowa sciezka w _solDisplaySolution.
//
//  Pamiec: pule w PSRAM alokowane raz przy pierwszym uzyciu (~0.9 MB z ~7.5).
//  Gdy pula wezlow sie skonczy, kolejne wzory ida zapisem liniowym.
// =====================================================================

#include "solve/solve_math2d.h"

#include "hw/input.h"
#include "hw/power.h"
#include "solve/solve_common.h"
#include "ui/panic.h"
#include "ui/ui_kit.h"

#include "kalk/core.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>


namespace {

#define _M2D_NODES_MAX   12000
#define _M2D_ITEMS_MAX   16000
#define _M2D_ROWS_MAX    6000
#define _M2D_ARENA       32768     // tekst po zapisie liniowym (awaryjnie)
#define _M2D_SCREEN_W    250       // szerokosc wiersza (px), margines 2 + pasek przewijania

enum : uint8_t { _MN_ROW = 0, _MN_TEXT, _MN_FRAC, _MN_SQRT, _MN_SCRIPT, _MN_BIGOP, _MN_DELIM, _MN_SPACE, _MN_OVER };
enum : uint8_t { _MB_INT = 1, _MB_SUM, _MB_PROD, _MB_LIM };

struct _MNode {
    uint8_t  type;
    uint8_t  small;    // 1 = male pismo (indeksy, granice)
    uint8_t  kind;     // BIGOP: _MB_*; DELIM: lewy znak; TEXT: 1 = odstep po nazwie funkcji
    uint8_t  kind2;    // DELIM: prawy znak; 1 w bicie 7 = \left..\right (zawsze rozciagaj)
    int16_t  w, asc, desc;
    int32_t  a, b, c;  // dzieci / -1
    int32_t  next;     // nastepny w wierszu (ROW)
    const char* s;     // TEXT
    uint16_t slen;
};

struct _MItem {
    const char* txt;   // slowo tekstu opisowego (nullptr = wezel wzoru)
    int32_t  node;
    uint16_t len;
    int16_t  w, asc, desc;
    uint8_t  spaceBefore;   // px
    uint8_t  breakBefore;   // mozna zlamac wiersz przed elementem
};

struct _MRow {
    int32_t  first;
    uint16_t n;
    int16_t  asc, desc;
    int16_t  w;        // szerokosc (px) — przewijanie w bok, gdy > ekran
};

struct _M2D {
    _MNode* nodes; int32_t nNodes;
    _MItem* items; int32_t nItems;
    _MRow*  rows;  int32_t nRows;
    char*   arena; int32_t arenaUsed;
    bool    ok;
};
static _M2D _m2d = {nullptr, 0, nullptr, 0, nullptr, 0, nullptr, 0, false};

static bool _m2dAlloc() {
    if (_m2d.ok) return true;
    _m2d.nodes = (_MNode*)ps_malloc(sizeof(_MNode) * _M2D_NODES_MAX);
    _m2d.items = (_MItem*)ps_malloc(sizeof(_MItem) * _M2D_ITEMS_MAX);
    _m2d.rows  = (_MRow*) ps_malloc(sizeof(_MRow)  * _M2D_ROWS_MAX);
    _m2d.arena = (char*)  ps_malloc(_M2D_ARENA);
    _m2d.ok = _m2d.nodes && _m2d.items && _m2d.rows && _m2d.arena;
    if (!_m2d.ok) {
        free(_m2d.nodes); free(_m2d.items); free(_m2d.rows); free(_m2d.arena);
        _m2d.nodes = nullptr; _m2d.items = nullptr; _m2d.rows = nullptr; _m2d.arena = nullptr;
        Serial.println("[M2D] brak PSRAM na wzory 2D — zapis liniowy");
    }
    return _m2d.ok;
}

// ---------------------------------------------------------------------
// Tekst wewnatrz wzoru: zwykle pismo = fonty jak _solDrawMathLine, male =
// 5x7 dla ASCII (znaki spoza ASCII zostaja zwyklym fontem — 5x7 ich nie ma).
// ---------------------------------------------------------------------
static int _m2dText(U8G2 &d, int x, int y, const char* s, int len, bool small, bool draw) {
    int xi = x, i = 0;
    while (i < len) {
        int cl;
        const uint32_t cp = _utf8Decode(s + i, cl);
        char ch[5];
        int q = 0;
        for (; q < cl && i < len && q < 4; q++) ch[q] = s[i++];
        ch[q] = '\0';
        if (small && cp < 0x80) d.setFont(u8g2_font_5x7_tf);
        else {
            d.setFont(_isGreek(cp) ? u8g2_font_unifont_t_greek
                    : _isCyrillic(cp) ? u8g2_font_6x12_t_cyrillic
                    : _isHangul(cp) ? u8g2_font_gulim11_t_korean2
                    : u8g2_font_6x12_te);
            if (!_isGreek(cp) && !_isCyrillic(cp) && cp > 0xFF && cp <= 0xFFFF &&
                !u8g2_IsGlyph(d.getU8g2(), (uint16_t)cp))
                d.setFont(u8g2_font_t0_11_t_all);
        }
        const int w = _solU8(d, draw, xi, y, ch);
        xi += (w > 0 ? w : (small ? 5 : 6));
    }
    return xi - x;
}

// ---------------------------------------------------------------------
// Parser podzbioru LaTeX
// ---------------------------------------------------------------------
struct _MSym { const char* cmd; const char* u; };
static const _MSym _M2D_SYMS[] = {
    {"alpha","α"},{"beta","β"},{"gamma","γ"},{"delta","δ"},{"epsilon","ε"},{"varepsilon","ε"},
    {"zeta","ζ"},{"eta","η"},{"theta","θ"},{"vartheta","θ"},{"iota","ι"},{"kappa","κ"},
    {"lambda","λ"},{"mu","μ"},{"nu","ν"},{"xi","ξ"},{"pi","π"},{"rho","ρ"},{"sigma","σ"},
    {"tau","τ"},{"upsilon","υ"},{"phi","φ"},{"varphi","φ"},{"chi","χ"},{"psi","ψ"},{"omega","ω"},
    {"Gamma","Γ"},{"Delta","Δ"},{"Theta","Θ"},{"Lambda","Λ"},{"Xi","Ξ"},{"Pi","Π"},
    {"Sigma","Σ"},{"Phi","Φ"},{"Psi","Ψ"},{"Omega","Ω"},
    {"cdot","·"},{"times","×"},{"div","÷"},{"pm","±"},{"mp","∓"},{"ast","*"},{"star","*"},
    {"leq","≤"},{"le","≤"},{"geq","≥"},{"ge","≥"},{"neq","≠"},{"ne","≠"},{"approx","≈"},
    {"equiv","≡"},{"cong","≅"},{"sim","~"},{"propto","∝"},
    {"infty","∞"},{"partial","∂"},{"nabla","∇"},{"prime","'"},{"degree","°"},{"circ","°"},
    {"to","→"},{"rightarrow","→"},{"longrightarrow","→"},{"mapsto","→"},{"leftarrow","←"},
    {"leftrightarrow","↔"},{"Rightarrow","⇒"},{"implies","⇒"},{"Leftarrow","⇐"},
    {"iff","⇔"},{"Leftrightarrow","⇔"},
    {"in","∈"},{"notin","∉"},{"subset","⊂"},{"subseteq","⊆"},{"cup","∪"},{"cap","∩"},
    {"emptyset","∅"},{"varnothing","∅"},{"forall","∀"},{"exists","∃"},
    {"land","∧"},{"wedge","∧"},{"lor","∨"},{"vee","∨"},{"neg","¬"},{"lnot","¬"},
    {"parallel","∥"},{"perp","⊥"},{"angle","∠"},
    {"ldots","…"},{"dots","…"},{"cdots","…"},{"vdots","…"},
    {"%","%"},{"$","$"},{"#","#"},{"&","&"},{"_","_"},{"{","{"},{"}","}"},{"|","‖"},
};
static const int _M2D_SYM_N = sizeof(_M2D_SYMS) / sizeof(_M2D_SYMS[0]);

static const char* const _M2D_FUNCS[] = {
    "sin","cos","tan","tg","cot","ctg","sec","csc","arcsin","arccos","arctan","arctg","arcctg",
    "sinh","cosh","tanh","ln","log","lg","exp","max","min","det","gcd","sup","inf","arg","deg",
};
static const int _M2D_FUNC_N = sizeof(_M2D_FUNCS) / sizeof(_M2D_FUNCS[0]);

static int32_t _m2dNew(uint8_t type, uint8_t small) {
    if (_m2d.nNodes >= _M2D_NODES_MAX) return -1;
    _MNode& n = _m2d.nodes[_m2d.nNodes];
    memset(&n, 0, sizeof(n));
    n.type = type; n.small = small;
    n.a = n.b = n.c = -1; n.next = -1;
    return _m2d.nNodes++;
}

static int32_t _m2dTextNode(const char* s, int len, uint8_t small, uint8_t fn = 0) {
    const int32_t id = _m2dNew(_MN_TEXT, small);
    if (id < 0) return -1;
    _m2d.nodes[id].s = s; _m2d.nodes[id].slen = (uint16_t)len; _m2d.nodes[id].kind = fn;
    return id;
}

static bool _m2dFail = false;   // pula pelna / zly zapis — wzor idzie liniowo
static bool _m2dInFrac = false; // parser jest wewnatrz ulamka (zagniezdzony ulamek -> male pismo)
// fw 2.3.3: wzor wyzszy niz ekran parsowany drugi raz "zwarto" — licznik
// i mianownik KAZDEGO ulamka malym pismem (ulamek w ulamku z pierwiastkiem
// mial ~60 px przy 50 px miejsca pod naglowkiem).
static bool _m2dCompact = false;
#define _M2D_MAX_H 46   // asc+desc wzoru, ktory miesci sie pod naglowkiem

static int32_t _m2dRow(const char* s, int n, uint8_t small, int depth);
static int32_t _m2dAtom(const char* s, int n, int& i, uint8_t small, int depth);
static int32_t _m2dAtomCore(const char* s, int n, int& i, uint8_t small, int depth);
static int _m2dMatch(const char* s, int n, int i, char open, char close);

// Argument komendy: {...} albo jeden atom.
static int32_t _m2dArg(const char* s, int n, int& i, uint8_t small, int depth) {
    while (i < n && s[i] == ' ') i++;
    if (i >= n) return _m2dNew(_MN_ROW, small);
    if (s[i] == '{') {
        i++;
        const int a = _solBraceSpan(s + i, n - i);
        const int32_t r = _m2dRow(s + i, a, small, depth + 1);
        i += a; if (i < n && s[i] == '}') i++;
        return r;
    }
    // fw 2.3.2: ^(...) — model czasem pisze potege w nawiasie zamiast klamer
    // (e^(x^2)). W TeX-ie wykladnikiem bylby sam "(", tu cala zawartosc.
    if (s[i] == '(') {
        const int m = _m2dMatch(s, n, i, '(', ')');
        if (m > i) {
            const int32_t r = _m2dRow(s + i + 1, m - i - 1, small, depth + 1);
            i = m + 1;
            return r;
        }
    }
    // Bez klamer: jak w TeX-u tylko JEDEN znak albo jedna komenda (x^2+1 =
    // x² + 1, nie x^(2+1)).
    if (s[i] == '\\') return _m2dAtomCore(s, n, i, small, depth + 1);
    const int cl = _utf8Len((uint8_t)s[i]);
    const int32_t id = _m2dTextNode(s + i, min(cl, n - i), small);
    i += cl;
    return id;
}

// Pasujacy zamykajacy nawias (ten sam poziom nawiasow i klamer) albo -1.
static int _m2dMatch(const char* s, int n, int i, char open, char close) {
    int depth = 0, brace = 0;
    for (int k = i; k < n; k++) {
        const char c = s[k];
        if (c == '\\' && k + 1 < n) { k++; continue; }
        if (c == '{') brace++;
        else if (c == '}') { if (--brace < 0) return -1; }
        else if (brace == 0 && c == open) depth++;
        else if (brace == 0 && c == close) { if (--depth == 0) return k; }
    }
    return -1;
}

// \left ... \right: indeks poczatku "\right" pasujacego do \left na i (za "\left").
static int _m2dMatchRight(const char* s, int n, int i) {
    int depth = 1;
    for (int k = i; k < n; k++) {
        if (s[k] != '\\') continue;
        if (k + 5 <= n && strncmp(s + k + 1, "left", 4) == 0) depth++;
        else if (k + 6 <= n && strncmp(s + k + 1, "right", 5) == 0) { if (--depth == 0) return k; }
    }
    return -1;
}

// Znak ogranicznika po \left / \right: ( ) [ ] | . \{ \} \langle ...
static char _m2dDelimChar(const char* s, int n, int& i) {
    while (i < n && s[i] == ' ') i++;
    if (i >= n) return '.';
    if (s[i] == '\\') {
        int j = i + 1;
        if (j < n && (s[j] == '{' || s[j] == '}' || s[j] == '|')) { i = j + 1; return s[j] == '|' ? '|' : s[j]; }
        while (j < n && isalpha((uint8_t)s[j])) j++;
        const int wl = j - i - 1;
        char r = '.';
        if (wl == 6 && strncmp(s + i + 1, "langle", 6) == 0) r = '(';
        else if (wl == 6 && strncmp(s + i + 1, "rangle", 6) == 0) r = ')';
        else if (wl == 6 && strncmp(s + i + 1, "lfloor", 6) == 0) r = '[';
        else if (wl == 6 && strncmp(s + i + 1, "rfloor", 6) == 0) r = ']';
        else if (wl == 5 && strncmp(s + i + 1, "lceil", 5) == 0) r = '[';
        else if (wl == 5 && strncmp(s + i + 1, "rceil", 5) == 0) r = ']';
        else if (wl == 5 && (strncmp(s + i + 1, "lvert", 5) == 0 || strncmp(s + i + 1, "rvert", 5) == 0)) r = '|';
        i = j;
        return r;
    }
    return s[i++];
}

static bool _m2dIsWordCmd(const char* s, int len, const char* w) {
    return (int)strlen(w) == len && strncmp(s, w, len) == 0;
}

// Jeden atom (bez indeksow). -2 = nic (komenda bez wyniku, np. \displaystyle).
static int32_t _m2dAtomCore(const char* s, int n, int& i, uint8_t small, int depth) {
    if (depth > 24) { _m2dFail = true; i = n; return -2; }
    const char c = s[i];
    if (c == '{') {
        i++;
        const int a = _solBraceSpan(s + i, n - i);
        const int32_t r = _m2dRow(s + i, a, small, depth + 1);
        i += a; if (i < n && s[i] == '}') i++;
        return r;
    }
    if (c == '}') { i++; return -2; }
    // fw 2.3.3: |...| jako ogranicznik rozciagany do wysokosci zawartosci
    // (|\frac{1+\sqrt{x}}{x}| mialo kreski wysokosci zwyklej litery).
    if (c == '|') {
        int brace = 0, paren = 0, m = -1;
        for (int k = i + 1; k < n; k++) {
            const char q = s[k];
            if (q == '\\' && k + 1 < n) { k++; continue; }
            if (q == '{') brace++;
            else if (q == '}') { if (--brace < 0) break; }
            else if (q == '(' || q == '[') paren++;
            else if (q == ')' || q == ']') { if (--paren < 0) break; }
            else if (q == '|' && brace == 0 && paren == 0) { m = k; break; }
        }
        if (m > i + 1) {
            const int32_t id = _m2dNew(_MN_DELIM, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            _m2d.nodes[id].a = _m2dRow(s + i + 1, m - i - 1, small, depth + 1);
            _m2d.nodes[id].kind = '|';
            _m2d.nodes[id].kind2 = '|';
            i = m + 1;
            return id;
        }
    }
    if (c == '(' || c == '[') {
        const char cl = c == '(' ? ')' : ']';
        const int m = _m2dMatch(s, n, i, c, cl);
        if (m > i) {
            const int32_t id = _m2dNew(_MN_DELIM, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            _m2d.nodes[id].a = _m2dRow(s + i + 1, m - i - 1, small, depth + 1);
            _m2d.nodes[id].kind = (uint8_t)c;
            _m2d.nodes[id].kind2 = (uint8_t)cl;
            i = m + 1;
            return id;
        }
        // bez pary — zwykly znak
    }
    if (c == '\\') {
        int j = i + 1;
        if (j >= n) { i = n; return -2; }
        if (!isalpha((uint8_t)s[j])) {   // \, \; \: \! \\ \{ \} \% ...
            const char e = s[j];
            i = j + 1;
            if (e == ',') { const int32_t id = _m2dNew(_MN_SPACE, small); if (id >= 0) _m2d.nodes[id].w = 2; return id; }
            if (e == ';' || e == ':' || e == ' ') { const int32_t id = _m2dNew(_MN_SPACE, small); if (id >= 0) _m2d.nodes[id].w = 4; return id; }
            if (e == '!' || e == '\\') return -2;
            for (int k = 0; k < _M2D_SYM_N; k++)
                if (_M2D_SYMS[k].cmd[0] == e && _M2D_SYMS[k].cmd[1] == '\0')
                    return _m2dTextNode(_M2D_SYMS[k].u, strlen(_M2D_SYMS[k].u), small);
            return _m2dTextNode(s + j, 1, small);
        }
        while (j < n && isalpha((uint8_t)s[j])) j++;
        const char* w = s + i + 1;
        const int wl = j - i - 1;
        i = j;
        if (_m2dIsWordCmd(w, wl, "frac") || _m2dIsWordCmd(w, wl, "dfrac") ||
            _m2dIsWordCmd(w, wl, "tfrac") || _m2dIsWordCmd(w, wl, "cfrac")) {
            const int32_t id = _m2dNew(_MN_FRAC, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            // Ulamek w ulamku -> male pismo (inaczej wiersz nie miesci sie na ekranie).
            const uint8_t sub = (_m2dInFrac || _m2dCompact) ? 1 : small;
            const bool prev = _m2dInFrac;
            _m2dInFrac = true;
            const int32_t num = _m2dArg(s, n, i, sub, depth);
            const int32_t den = _m2dArg(s, n, i, sub, depth);
            _m2dInFrac = prev;
            _m2d.nodes[id].a = num; _m2d.nodes[id].b = den;
            _m2d.nodes[id].kind2 = (small || _m2dCompact) ? 1 : 0;   // ciasny: 1 px od kreski
            return id;
        }
        // fw 2.3.4: \overset{H}{=} (regula de l'Hospitala), \stackrel, \underset —
        // maly zapis nad/pod znakiem.
        if (_m2dIsWordCmd(w, wl, "overset") || _m2dIsWordCmd(w, wl, "stackrel") ||
            _m2dIsWordCmd(w, wl, "underset")) {
            const int32_t id = _m2dNew(_MN_OVER, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            const int32_t note = _m2dArg(s, n, i, 1, depth);
            const int32_t base = _m2dArg(s, n, i, small, depth);
            _m2d.nodes[id].a = base;
            if (w[0] == 'u') _m2d.nodes[id].c = note; else _m2d.nodes[id].b = note;
            return id;
        }
        if (_m2dIsWordCmd(w, wl, "sqrt")) {
            const int32_t id = _m2dNew(_MN_SQRT, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            while (i < n && s[i] == ' ') i++;
            if (i < n && s[i] == '[') {
                const int m = _m2dMatch(s, n, i, '[', ']');
                if (m > i) { _m2d.nodes[id].b = _m2dRow(s + i + 1, m - i - 1, 1, depth + 1); i = m + 1; }
            }
            _m2d.nodes[id].a = _m2dArg(s, n, i, small, depth);
            return id;
        }
        if (_m2dIsWordCmd(w, wl, "left")) {
            const char lc = _m2dDelimChar(s, n, i);
            const int r = _m2dMatchRight(s, n, i);
            const int32_t id = _m2dNew(_MN_DELIM, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            const int bodyEnd = r >= 0 ? r : n;
            _m2d.nodes[id].a = _m2dRow(s + i, bodyEnd - i, small, depth + 1);
            _m2d.nodes[id].kind = (uint8_t)lc;
            i = bodyEnd;
            char rc = '.';
            if (r >= 0) { i = r + 6; rc = _m2dDelimChar(s, n, i); }
            _m2d.nodes[id].kind2 = (uint8_t)rc | 0x80;
            return id;
        }
        if (_m2dIsWordCmd(w, wl, "right")) { _m2dDelimChar(s, n, i); return -2; }
        if (_m2dIsWordCmd(w, wl, "int") || _m2dIsWordCmd(w, wl, "iint") || _m2dIsWordCmd(w, wl, "oint") ||
            _m2dIsWordCmd(w, wl, "sum") || _m2dIsWordCmd(w, wl, "prod") || _m2dIsWordCmd(w, wl, "lim") ||
            _m2dIsWordCmd(w, wl, "limsup") || _m2dIsWordCmd(w, wl, "liminf")) {
            const int32_t id = _m2dNew(_MN_BIGOP, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            _m2d.nodes[id].kind = w[0] == 's' ? _MB_SUM : w[0] == 'p' ? _MB_PROD : w[0] == 'l' ? _MB_LIM : _MB_INT;
            return id;
        }
        if (_m2dIsWordCmd(w, wl, "text") || _m2dIsWordCmd(w, wl, "mathrm") || _m2dIsWordCmd(w, wl, "textrm") ||
            _m2dIsWordCmd(w, wl, "textbf") || _m2dIsWordCmd(w, wl, "mathbf") || _m2dIsWordCmd(w, wl, "textit") ||
            _m2dIsWordCmd(w, wl, "mathit") || _m2dIsWordCmd(w, wl, "operatorname") || _m2dIsWordCmd(w, wl, "mbox")) {
            while (i < n && s[i] == ' ') i++;
            if (i < n && s[i] == '{') {
                i++;
                const int a = _solBraceSpan(s + i, n - i);
                const int32_t id = _m2dTextNode(s + i, a, small, w[0] == 'o' ? 1 : 0);
                i += a; if (i < n && s[i] == '}') i++;
                return id;
            }
            return -2;
        }
        if (_m2dIsWordCmd(w, wl, "boxed") || _m2dIsWordCmd(w, wl, "overline") || _m2dIsWordCmd(w, wl, "underline") ||
            _m2dIsWordCmd(w, wl, "vec") || _m2dIsWordCmd(w, wl, "hat") || _m2dIsWordCmd(w, wl, "bar") ||
            _m2dIsWordCmd(w, wl, "tilde") || _m2dIsWordCmd(w, wl, "mathbb") || _m2dIsWordCmd(w, wl, "mathcal") ||
            _m2dIsWordCmd(w, wl, "pmb") || _m2dIsWordCmd(w, wl, "bm"))
            return _m2dArg(s, n, i, small, depth);
        if (_m2dIsWordCmd(w, wl, "displaystyle") || _m2dIsWordCmd(w, wl, "textstyle") ||
            _m2dIsWordCmd(w, wl, "limits") || _m2dIsWordCmd(w, wl, "nolimits") ||
            _m2dIsWordCmd(w, wl, "big") || _m2dIsWordCmd(w, wl, "Big") || _m2dIsWordCmd(w, wl, "bigg") ||
            _m2dIsWordCmd(w, wl, "Bigg") || _m2dIsWordCmd(w, wl, "bigl") || _m2dIsWordCmd(w, wl, "bigr") ||
            _m2dIsWordCmd(w, wl, "Bigl") || _m2dIsWordCmd(w, wl, "Bigr"))
            return -2;
        if (_m2dIsWordCmd(w, wl, "quad")) { const int32_t id = _m2dNew(_MN_SPACE, small); if (id >= 0) _m2d.nodes[id].w = 8; return id; }
        if (_m2dIsWordCmd(w, wl, "qquad")) { const int32_t id = _m2dNew(_MN_SPACE, small); if (id >= 0) _m2d.nodes[id].w = 14; return id; }
        for (int k = 0; k < _M2D_FUNC_N; k++)
            if (_m2dIsWordCmd(w, wl, _M2D_FUNCS[k])) return _m2dTextNode(w, wl, small, 1);
        for (int k = 0; k < _M2D_SYM_N; k++)
            if (_m2dIsWordCmd(w, wl, _M2D_SYMS[k].cmd)) return _m2dTextNode(_M2D_SYMS[k].u, strlen(_M2D_SYMS[k].u), small);
        if (_m2dIsWordCmd(w, wl, "begin") || _m2dIsWordCmd(w, wl, "end")) { _m2dFail = true; i = n; return -2; }
        return _m2dTextNode(w, wl, small);   // nieznana komenda — sama nazwa
    }
    // fw 2.3.2: znaki Unicode zamiast komend (model pisze tez "∫ 2x · e^(x^2)",
    // "√(x+1)") — duza calka/suma/iloczyn i pierwiastek z daszkiem.
    {
        int cl;
        const uint32_t cp = _utf8Decode(s + i, cl);
        if (cp == 0x222B || cp == 0x222C || cp == 0x222E || cp == 0x2211 || cp == 0x220F) {
            const int32_t id = _m2dNew(_MN_BIGOP, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            _m2d.nodes[id].kind = cp == 0x2211 ? _MB_SUM : cp == 0x220F ? _MB_PROD : _MB_INT;
            i += cl;
            return id;
        }
        if (cp == 0x221A) {
            const int32_t id = _m2dNew(_MN_SQRT, small);
            if (id < 0) { _m2dFail = true; i = n; return -2; }
            i += cl;
            _m2d.nodes[id].a = _m2dArg(s, n, i, small, depth);
            return id;
        }
    }
    // Zwykle znaki: ciag do znaku specjalnego. Gdy po nim ^ lub _, ostatni
    // znak idzie osobno (indeks dotyczy tylko jego).
    const int start = i;
    int lastStart = i;
    while (i < n) {
        const char k = s[i];
        if (k == '\\' || k == '{' || k == '}' || k == '^' || k == '_' || k == '(' || k == '[' || k == ' ' || k == '$' || k == '|') break;
        if ((uint8_t)k == 0xE2) {   // ∫ ∑ ∏ √ przerywaja ciag (osobne elementy)
            int cl2;
            const uint32_t cp2 = _utf8Decode(s + i, cl2);
            if (cp2 == 0x222B || cp2 == 0x222C || cp2 == 0x222E || cp2 == 0x2211 ||
                cp2 == 0x220F || cp2 == 0x221A) break;
        }
        // Relacja = < > zawsze osobnym wezlem (odstepy wokol, lamanie wiersza przed nia).
        if (k == '=' || k == '<' || k == '>') {
            if (i == start) { i++; return _m2dTextNode(s + start, 1, small); }
            break;
        }
        lastStart = i;
        i += _utf8Len((uint8_t)k);
        if (k == ')' || k == ']') break;   // zamykajacy bez pary — sam
    }
    if (i > n) i = n;
    if (i == start) { i++; return -2; }   // spacja itp.
    if (i < n && (s[i] == '^' || s[i] == '_') && lastStart > start) {
        i = lastStart;
        return _m2dTextNode(s + start, lastStart - start, small);
    }
    return _m2dTextNode(s + start, i - start, small);
}

static int32_t _m2dAtom(const char* s, int n, int& i, uint8_t small, int depth) {
    const int32_t base = _m2dAtomCore(s, n, i, small, depth);
    if (base == -2 || base < 0) return base;
    int32_t sup = -1, sub = -1;
    for (int k = 0; k < 2; k++) {
        while (i < n && s[i] == ' ') i++;
        if (i < n && s[i] == '^' && sup < 0) { i++; sup = _m2dArg(s, n, i, 1, depth); }
        else if (i < n && s[i] == '_' && sub < 0) { i++; sub = _m2dArg(s, n, i, 1, depth); }
    }
    if (sup < 0 && sub < 0) return base;
    const int32_t id = _m2dNew(_MN_SCRIPT, small);
    if (id < 0) { _m2dFail = true; return base; }
    _m2d.nodes[id].a = base; _m2d.nodes[id].b = sup; _m2d.nodes[id].c = sub;
    return id;
}

static int32_t _m2dRow(const char* s, int n, uint8_t small, int depth) {
    const int32_t row = _m2dNew(_MN_ROW, small);
    if (row < 0) { _m2dFail = true; return -1; }
    int32_t last = -1;
    int i = 0;
    while (i < n && !_m2dFail) {
        if (s[i] == ' ' || s[i] == '$' || s[i] == '&') { i++; continue; }
        const int32_t a = _m2dAtom(s, n, i, small, depth);
        if (a == -2) continue;
        if (a < 0) { _m2dFail = true; break; }
        if (last < 0) _m2d.nodes[row].a = a; else _m2d.nodes[last].next = a;
        last = a;
    }
    return row;
}

// Relacja (=, ≈, ≤, →, ...) jako caly wezel tekstu — 2 px odstepu z kazdej
// strony, jak w zapisie podrecznikowym (monospace bez odstepow byl za ciasny).
static bool _m2dIsRel(const _MNode& n) {
    if (n.type == _MN_OVER && n.a >= 0) {
        // ROW z jednym elementem (argument w klamrach) albo sam tekst
        const _MNode& b = _m2d.nodes[n.a];
        const _MNode& t = (b.type == _MN_ROW && b.a >= 0 && _m2d.nodes[b.a].next < 0) ? _m2d.nodes[b.a] : b;
        return t.type == _MN_TEXT && _m2dIsRel(t);
    }
    if (n.type != _MN_TEXT || n.slen == 0 || n.kind != 0) return false;
    int cl;
    const uint32_t cp = _utf8Decode(n.s, cl);
    if (cl != n.slen) return false;
    return cp == '=' || cp == '<' || cp == '>' || cp == 0x2248 || cp == 0x2264 || cp == 0x2265 ||
           cp == 0x2260 || cp == 0x2192 || cp == 0x21D2 || cp == 0x21D4 || cp == 0x2261;
}

// ---------------------------------------------------------------------
// Pomiar (szerokosc, wysokosc nad i pod linia bazowa)
// ---------------------------------------------------------------------
#define _M2D_ASC(sm)  ((sm) ? 6 : 10)
#define _M2D_DESC(sm) ((sm) ? 1 : 2)
#define _M2D_AXIS(sm) ((sm) ? 3 : 4)   // os ulamka nad linia bazowa

static void _m2dMeasure(U8G2 &d, int32_t id) {
    if (id < 0) return;
    _MNode& n = _m2d.nodes[id];
    const uint8_t sm = n.small;
    switch (n.type) {
    case _MN_ROW: {
        int w = 0, asc = _M2D_ASC(sm), desc = _M2D_DESC(sm);
        for (int32_t c = n.a; c >= 0; c = _m2d.nodes[c].next) {
            _m2dMeasure(d, c);
            const _MNode& k = _m2d.nodes[c];
            w += k.w;
            if (k.asc > asc) asc = k.asc;
            if (k.desc > desc) desc = k.desc;
        }
        n.w = w; n.asc = asc; n.desc = desc;
        break;
    }
    case _MN_TEXT:
        n.w = _m2dText(d, 0, 0, n.s, n.slen, sm, false) + (n.kind == 1 ? 4 : 0) + (_m2dIsRel(n) ? (sm ? 2 : 4) : 0);
        n.asc = _M2D_ASC(sm); n.desc = _M2D_DESC(sm);
        break;
    case _MN_SPACE:
        n.asc = 0; n.desc = 0;
        break;
    case _MN_FRAC: {
        _m2dMeasure(d, n.a); _m2dMeasure(d, n.b);
        const _MNode& a = _m2d.nodes[n.a];
        const _MNode& b = _m2d.nodes[n.b];
        n.w = max(a.w, b.w) + 4;
        const int ax = _M2D_AXIS(sm);
        const int gap = n.kind2 ? 1 : 2;
        n.asc = ax + gap + a.desc + a.asc;
        n.desc = max(0, b.asc + b.desc + gap - ax);
        break;
    }
    case _MN_SQRT: {
        _m2dMeasure(d, n.a);
        const _MNode& a = _m2d.nodes[n.a];
        int idxW = 0;
        if (n.b >= 0) { _m2dMeasure(d, n.b); idxW = max(0, _m2d.nodes[n.b].w - 3); }
        n.w = a.w + 7 + idxW;
        n.asc = a.asc + (sm ? 2 : 3);
        n.desc = a.desc + 1;
        if (n.b >= 0) n.asc = max((int)n.asc, (int)(a.asc / 2 + _m2d.nodes[n.b].asc + _m2d.nodes[n.b].desc + 2));
        break;
    }
    case _MN_BIGOP:
        if (n.kind == _MB_INT)       { n.w = 7;  n.asc = sm ? 9 : 15; n.desc = sm ? 3 : 7; }
        else if (n.kind == _MB_LIM)  { n.w = _m2dText(d, 0, 0, "lim", 3, sm, false) + 2; n.asc = _M2D_ASC(sm); n.desc = _M2D_DESC(sm); }
        else                         { n.w = sm ? 7 : 10; n.asc = sm ? 7 : 12; n.desc = sm ? 2 : 3; }
        break;
    case _MN_SCRIPT: {
        _m2dMeasure(d, n.a);
        _MNode& base = _m2d.nodes[n.a];
        int supW = 0, supA = 0, supD = 0, subW = 0, subA = 0, subD = 0;
        if (n.b >= 0) { _m2dMeasure(d, n.b); const _MNode& k = _m2d.nodes[n.b]; supW = k.w; supA = k.asc; supD = k.desc; }
        if (n.c >= 0) { _m2dMeasure(d, n.c); const _MNode& k = _m2d.nodes[n.c]; subW = k.w; subA = k.asc; subD = k.desc; }
        if (base.type == _MN_BIGOP && base.kind != _MB_INT) {
            // Granice nad/pod (suma, iloczyn, lim); za lim odstep, zeby dlugi
            // dolny zapis (b→∞) nie dotykal nastepnego znaku.
            n.w = max((int)base.w, max(supW, subW)) + (base.kind == _MB_LIM ? 4 : 1);
            n.asc = base.asc + (n.b >= 0 ? supA + supD + 1 : 0);
            n.desc = base.desc + (n.c >= 0 ? subA + subD + 1 : 0);
        } else if (base.type == _MN_BIGOP) {
            // Calka: granice po prawej, gora i dol znaku
            n.w = base.w + max(supW, subW) + 2;
            n.asc = max((int)base.asc, supA + 1);
            n.desc = max((int)base.desc, subD + 1);
        } else {
            const int supShift = sm ? max((int)base.asc - 4, 3) : max((int)base.asc - 4, 4);
            const int subShift = sm ? max((int)base.desc + 1, 2) : max((int)base.desc + 2, 3);
            // Nazwa funkcji (cos^2 x): indeks tuz za nazwa, odstep dopiero za nim
            // (szerokosc ta sama — odstep 4 px przesuwa sie za indeks).
            n.w = base.w + max(supW, subW) + 1;
            n.asc = max((int)base.asc, n.b >= 0 ? supShift + supA : 0);
            n.desc = max((int)base.desc, n.c >= 0 ? subShift + subD : 0);
        }
        break;
    }
    case _MN_OVER: {
        _m2dMeasure(d, n.a);
        const _MNode& a = _m2d.nodes[n.a];
        const bool rel = _m2dIsRel(n);
        // Nad relacja (=) zapis tuz nad znakiem, nie nad pelna wysokoscia litery.
        const int baseTop = rel ? (sm ? 5 : 7) : a.asc;
        int w = a.w;
        n.asc = a.asc; n.desc = a.desc;
        if (n.b >= 0) {
            _m2dMeasure(d, n.b);
            const _MNode& o = _m2d.nodes[n.b];
            w = max(w, (int)o.w);
            n.asc = max((int)n.asc, baseTop + 1 + o.desc + o.asc);
        }
        if (n.c >= 0) {
            _m2dMeasure(d, n.c);
            const _MNode& u = _m2d.nodes[n.c];
            w = max(w, (int)u.w);
            n.desc = a.desc + 1 + u.asc + u.desc;
        }
        n.w = w + (rel ? (sm ? 2 : 4) : 0);
        break;
    }
    case _MN_DELIM: {
        _m2dMeasure(d, n.a);
        const _MNode& a = _m2d.nodes[n.a];
        const bool tall = (n.kind2 & 0x80) || (a.asc + a.desc > _M2D_ASC(sm) + _M2D_DESC(sm) + 1);
        const int lw = (char)n.kind == '.' ? 0 : (tall ? 5 : (sm ? 5 : 6));
        const int rw = (char)(n.kind2 & 0x7f) == '.' ? 0 : (tall ? 5 : (sm ? 5 : 6));
        n.w = a.w + lw + rw;
        n.asc = tall ? a.asc + 1 : max((int)a.asc, _M2D_ASC(sm));
        n.desc = tall ? a.desc + 1 : max((int)a.desc, _M2D_DESC(sm));
        break;
    }
    }
}

// ---------------------------------------------------------------------
// Rysowanie (x = lewa krawedz, y = linia bazowa)
// ---------------------------------------------------------------------
static void _m2dDelimDraw(U8G2 &d, char c, int x, int top, int bot, bool left) {
    if (c == '(' || c == ')') {
        const bool L = c == '(';
        const int xo = L ? x + 1 : x + 3;   // kolumna pionowej kreski
        const int xe = L ? x + 3 : x + 1;   // konce lukow
        d.drawPixel(xe, top); d.drawPixel(L ? xe - 1 : xe + 1, top + 1);
        d.drawVLine(xo, top + 2, max(1, bot - top - 3));
        d.drawPixel(L ? xe - 1 : xe + 1, bot - 1); d.drawPixel(xe, bot);
    } else if (c == '[' || c == ']') {
        const int xv = c == '[' ? x + 1 : x + 3;
        d.drawVLine(xv, top, bot - top + 1);
        d.drawHLine(c == '[' ? xv : xv - 2, top, 3);
        d.drawHLine(c == '[' ? xv : xv - 2, bot, 3);
    } else if (c == '|') {
        d.drawVLine(x + 2, top, bot - top + 1);
    } else if (c != '.') {
        char t[2] = {c, 0};
        d.setFont(u8g2_font_6x12_te);
        d.drawStr(x, (top + bot) / 2 + 4, t);
    }
    (void)left;
}

static void _m2dDraw(U8G2 &d, int32_t id, int x, int y) {
    if (id < 0) return;
    const _MNode& n = _m2d.nodes[id];
    const uint8_t sm = n.small;
    switch (n.type) {
    case _MN_ROW:
        for (int32_t c = n.a; c >= 0; c = _m2d.nodes[c].next) {
            _m2dDraw(d, c, x, y);
            x += _m2d.nodes[c].w;
        }
        break;
    case _MN_TEXT:
        _m2dText(d, x + (_m2dIsRel(n) ? (sm ? 1 : 2) : 0), y, n.s, n.slen, sm, true);
        break;
    case _MN_SPACE:
        break;
    case _MN_FRAC: {
        const _MNode& a = _m2d.nodes[n.a];
        const _MNode& b = _m2d.nodes[n.b];
        const int barY = y - _M2D_AXIS(sm);
        const int gap = n.kind2 ? 1 : 2;
        d.drawHLine(x + 1, barY, n.w - 2);
        _m2dDraw(d, n.a, x + (n.w - a.w) / 2, barY - gap - a.desc);
        _m2dDraw(d, n.b, x + (n.w - b.w) / 2, barY + gap + b.asc);
        break;
    }
    case _MN_SQRT: {
        const _MNode& a = _m2d.nodes[n.a];
        int idxW = 0;
        if (n.b >= 0) idxW = max(0, _m2d.nodes[n.b].w - 3);
        const int top = y - a.asc - (sm ? 1 : 2);
        const int bot = y + a.desc;
        const int x0 = x + idxW;
        d.drawLine(x0, y - 3, x0 + 2, bot);          // haczyk
        d.drawLine(x0 + 2, bot, x0 + 5, top);        // ramie
        d.drawHLine(x0 + 5, top, a.w + 2);           // daszek
        if (n.b >= 0) {
            const _MNode& k = _m2d.nodes[n.b];
            _m2dDraw(d, n.b, x, y - a.asc / 2 - 2 - k.desc);
        }
        _m2dDraw(d, n.a, x0 + 6, y);
        break;
    }
    case _MN_BIGOP:
        if (n.kind == _MB_INT) {
            // Znak calki rysowany kreskami na wysokosc asc+desc.
            const int top = y - n.asc, bot = y + n.desc;
            d.drawPixel(x + 5, top); d.drawPixel(x + 4, top); d.drawPixel(x + 6, top + 1);
            d.drawPixel(x + 3, top + 1);
            d.drawVLine(x + 3, top + 2, bot - top - 3);
            d.drawPixel(x + 2, bot - 1); d.drawPixel(x + 1, bot); d.drawPixel(x + 2, bot);
            d.drawPixel(x, bot - 1);
        } else if (n.kind == _MB_LIM) {
            _m2dText(d, x, y, "lim", 3, sm, true);
        } else {
            _m2dText(d, x, y + (sm ? 0 : 1), n.kind == _MB_SUM ? "Σ" : "Π", 2, false, true);
        }
        break;
    case _MN_SCRIPT: {
        const _MNode& base = _m2d.nodes[n.a];
        if (base.type == _MN_BIGOP && base.kind != _MB_INT) {
            const int cx = x + (n.w - (base.kind == _MB_LIM ? 4 : 1)) / 2;
            _m2dDraw(d, n.a, cx - base.w / 2, y);
            if (n.b >= 0) {
                const _MNode& k = _m2d.nodes[n.b];
                _m2dDraw(d, n.b, cx - k.w / 2, y - base.asc - 1 - k.desc);
            }
            if (n.c >= 0) {
                const _MNode& k = _m2d.nodes[n.c];
                _m2dDraw(d, n.c, cx - k.w / 2, y + base.desc + 1 + k.asc);
            }
        } else if (base.type == _MN_BIGOP) {
            _m2dDraw(d, n.a, x, y);
            if (n.b >= 0) _m2dDraw(d, n.b, x + base.w + 1, y - base.asc + _m2d.nodes[n.b].asc);
            if (n.c >= 0) _m2dDraw(d, n.c, x + base.w + 1, y + base.desc - _m2d.nodes[n.c].desc);
        } else {
            _m2dDraw(d, n.a, x, y);
            const int supShift = sm ? max((int)base.asc - 4, 3) : max((int)base.asc - 4, 4);
            const int subShift = sm ? max((int)base.desc + 1, 2) : max((int)base.desc + 2, 3);
            const int fnGap = (base.type == _MN_TEXT && base.kind == 1) ? 4 : 0;
            if (n.b >= 0) _m2dDraw(d, n.b, x + base.w - fnGap + 1, y - supShift);
            if (n.c >= 0) _m2dDraw(d, n.c, x + base.w - fnGap + 1, y + subShift);
        }
        break;
    }
    case _MN_OVER: {
        const _MNode& a = _m2d.nodes[n.a];
        const bool rel = _m2dIsRel(n);
        const int pad = rel ? (sm ? 1 : 2) : 0;
        const int inner = n.w - 2 * pad;
        // Wezel bazowy relacji ma wlasne odstepy (_m2dIsRel na tekscie) —
        // tu rysujemy go bez nich, wysrodkowany.
        _m2dDraw(d, n.a, x + pad + (inner - a.w) / 2, y);
        const int baseTop = rel ? (sm ? 5 : 7) : a.asc;
        if (n.b >= 0) {
            const _MNode& o = _m2d.nodes[n.b];
            _m2dDraw(d, n.b, x + pad + (inner - o.w) / 2, y - baseTop - 1 - o.desc);
        }
        if (n.c >= 0) {
            const _MNode& u = _m2d.nodes[n.c];
            _m2dDraw(d, n.c, x + pad + (inner - u.w) / 2, y + a.desc + 1 + u.asc);
        }
        break;
    }
    case _MN_DELIM: {
        const _MNode& a = _m2d.nodes[n.a];
        const char lc = (char)n.kind, rc = (char)(n.kind2 & 0x7f);
        const bool tall = (n.kind2 & 0x80) || (a.asc + a.desc > _M2D_ASC(sm) + _M2D_DESC(sm) + 1);
        const int lw = lc == '.' ? 0 : (tall ? 5 : (sm ? 5 : 6));
        if (tall) {
            const int top = y - a.asc, bot = y + a.desc;
            if (lc != '.') _m2dDelimDraw(d, lc, x, top, bot, true);
            _m2dDraw(d, n.a, x + lw, y);
            if (rc != '.') _m2dDelimDraw(d, rc, x + lw + a.w, top, bot, false);
        } else {
            char t[2] = {lc, 0};
            if (lc != '.') _m2dText(d, x, y, t, 1, sm, true);
            _m2dDraw(d, n.a, x + lw, y);
            t[0] = rc;
            if (rc != '.') _m2dText(d, x + lw + a.w, y, t, 1, sm, true);
        }
        break;
    }
    }
}

// ---------------------------------------------------------------------
// Akapity: slowa + wzory -> wiersze o roznej wysokosci
// ---------------------------------------------------------------------
static bool _m2dIsOpText(const _MNode& n) {
    if (n.type == _MN_OVER) return _m2dIsRel(n);
    if (n.type != _MN_TEXT || n.slen == 0) return false;
    int cl;
    const uint32_t cp = _utf8Decode(n.s, cl);
    return cp == '=' || cp == '+' || cp == '-' || cp == '<' || cp == '>' ||
           cp == 0x2264 || cp == 0x2265 || cp == 0x2260 || cp == 0x2248 || cp == 0x2192 ||
           cp == 0x21D2 || cp == 0x21D4 || cp == 0x2261 || cp == 0x00B7 || cp == 0x00D7;
}

static bool _m2dPushItem(const char* txt, int32_t node, int len, int w, int asc, int desc, int sp, bool brk) {
    if (_m2d.nItems >= _M2D_ITEMS_MAX) return false;
    _MItem& it = _m2d.items[_m2d.nItems++];
    it.txt = txt; it.node = node; it.len = (uint16_t)len;
    it.w = (int16_t)w; it.asc = (int16_t)asc; it.desc = (int16_t)desc;
    it.spaceBefore = (uint8_t)sp; it.breakBefore = brk ? 1 : 0;
    return true;
}

// Slowa tekstu opisowego (zapis liniowy ^(...) jak dotad — _solDrawMathLine).
static void _m2dPushWords(U8G2 &d, const char* s, int n, bool& spacePending, bool& first) {
    int i = 0;
    while (i < n) {
        if (s[i] == ' ') { spacePending = true; i++; continue; }
        int j = i;
        while (j < n && s[j] != ' ') j++;
        char tmp[_SOL_LINE_LEN + 1];
        const int len = min(j - i, (int)_SOL_LINE_LEN);
        memcpy(tmp, s + i, len); tmp[len] = '\0';
        const int w = _solDrawMathLine(d, 0, 0, tmp, false);
        _m2dPushItem(s + i, -1, len, w, 10, 2, (spacePending && !first) ? 6 : 0, true);
        spacePending = false; first = false;
        i = j;
    }
}

// ---------------------------------------------------------------------
// Rysunek od serwera (fw 2.5.0): linia "@IMG <szer> <wys> <base64 XBM>"
// (website/src/lib/figures). Element z node = _M2D_IMG, dane w arenie, sam
// w wierszu wysokim na caly ekran — przegladarka pokazuje go bez naglowka.
// ---------------------------------------------------------------------
#define _M2D_IMG (-2)

// base64 -> dst; true tylko gdy wyszlo dokladnie `want` bajtow.
static bool _m2dBase64(const char* s, int n, uint8_t* dst, int want) {
    uint32_t acc = 0;
    int bits = 0, out = 0;
    for (int i = 0; i < n; i++) {
        const char c = s[i];
        int v;
        if (c >= 'A' && c <= 'Z') v = c - 'A';
        else if (c >= 'a' && c <= 'z') v = c - 'a' + 26;
        else if (c >= '0' && c <= '9') v = c - '0' + 52;
        else if (c == '+') v = 62;
        else if (c == '/') v = 63;
        else if (c == '=' || c == '\r' || c == ' ') continue;
        else return false;
        acc = (acc << 6) | (uint32_t)v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            if (out >= want) return false;
            dst[out++] = (uint8_t)(acc >> bits);
        }
    }
    return out == want;
}

// false = linia uszkodzona/obcieta albo brak miejsca (wolajacy pokazuje podpis).
static bool _m2dPushImage(const char* p, int ln) {
    int i = 5, dim[2] = {0, 0};   // za "@IMG "
    for (int k = 0; k < 2; k++) {
        while (i < ln && p[i] >= '0' && p[i] <= '9' && dim[k] < 1000) dim[k] = dim[k] * 10 + (p[i++] - '0');
        if (i >= ln || p[i] != ' ') return false;
        i++;
    }
    const int w = dim[0], h = dim[1];
    if (w < 1 || w > UI_W || h < 1 || h > UI_H) return false;
    const int bytes = ((w + 7) / 8) * h;
    if (_m2d.nItems >= _M2D_ITEMS_MAX || _m2d.arenaUsed + bytes > _M2D_ARENA) return false;
    uint8_t* dst = (uint8_t*)_m2d.arena + _m2d.arenaUsed;
    if (!_m2dBase64(p + i, ln - i, dst, bytes)) return false;
    _m2d.arenaUsed += bytes;
    _MItem& it = _m2d.items[_m2d.nItems++];
    it.txt = (const char*)dst; it.node = _M2D_IMG; it.len = 0;
    it.w = (int16_t)w; it.asc = (int16_t)h; it.desc = 0;
    it.spaceBefore = 0; it.breakBefore = 1;
    return true;
}

static inline bool _m2dIsImg(const _MRow& r) {
    return r.n == 1 && _m2d.items[r.first].node == _M2D_IMG;
}

static void _m2dCloseRow(int32_t first, int asc, int desc, int w = 0) {
    if (_m2d.nRows >= _M2D_ROWS_MAX) return;
    _MRow& r = _m2d.rows[_m2d.nRows++];
    r.first = first;
    r.n = (uint16_t)(_m2d.nItems - first);
    r.asc = (int16_t)asc; r.desc = (int16_t)desc;
    r.w = (int16_t)min(w, 32000);
}

// Najszerszy niepodzielny kawalek glownego wiersza wzoru (miedzy miejscami
// lamania przed = + - ...). Szerszy niz ekran -> wersja zwarta / w bok.
static int _m2dWidestUnit(int32_t root) {
    int best = 0, cur = 0;
    bool firstChild = true;
    for (int32_t c = _m2d.nodes[root].a; c >= 0; c = _m2d.nodes[c].next) {
        const _MNode& cn = _m2d.nodes[c];
        if (!firstChild && _m2dIsOpText(cn)) { best = max(best, cur); cur = 0; }
        cur += cn.w;
        firstChild = false;
    }
    return max(best, cur);
}

// Uklad calego rozwiazania. false = brak pamieci (wolajacy uzywa starego widoku).
}  // namespace

bool _m2dLayout(U8G2 &d, const char* sol) {
    if (!_m2dAlloc()) return false;
    _m2d.nNodes = _m2d.nItems = _m2d.nRows = _m2d.arenaUsed = 0;
    const char* p = sol;
    while (*p && _m2d.nRows < _M2D_ROWS_MAX - 1) {
        const char* eol = strchr(p, '\n');
        const int ln = eol ? (int)(eol - p) : (int)strlen(p);
        const int32_t lineFirst = _m2d.nItems;
        bool spacePending = false, first = true;
        int i = 0;
        if (_solIsImgLine(p, ln)) {
            if (_m2dPushImage(p, ln)) {
                _m2dCloseRow(lineFirst, UI_H, 0, 0);
                if (!eol) break;
                p = eol + 1;
                continue;
            }
            const char* lb = _solImgLabel();
            _m2dPushWords(d, lb, strlen(lb), spacePending, first);
            i = ln;   // surowego base64 nigdy nie pokazujemy
        }
        while (i < ln) {
            // Tekst do '$'
            int j = i;
            while (j < ln && p[j] != '$') j++;
            if (j > i) _m2dPushWords(d, p + i, j - i, spacePending, first);
            if (j >= ln) break;
            // Wzor $...$
            int k = j + 1;
            while (k < ln && p[k] != '$') k++;
            const char* fs = p + j + 1;
            const int fn = k - j - 1;
            i = (k < ln) ? k + 1 : ln;
            if (fn <= 0) continue;
            const int32_t nodesBefore = _m2d.nNodes;
            _m2dFail = false;
            _m2dInFrac = false;
            int32_t root = _m2dRow(fs, fn, 0, 0);
            if (_m2dFail || root < 0) {
                // Zapis liniowy jak dotad (_solFormatMath) — w arenie.
                _m2d.nNodes = nodesBefore;
                if (_m2d.arenaUsed + fn * 2 + 8 < _M2D_ARENA) {
                    char* dst = _m2d.arena + _m2d.arenaUsed;
                    int di = 0;
                    _solLatexEmit(fs, fn, dst, di, fn * 2 + 6);
                    dst[di] = '\0';
                    _m2d.arenaUsed += di + 1;
                    _m2dPushWords(d, dst, di, spacePending, first);
                }
                continue;
            }
            _m2dMeasure(d, root);
            if (_m2d.nodes[root].asc + _m2d.nodes[root].desc > _M2D_MAX_H ||
                _m2dWidestUnit(root) > _M2D_SCREEN_W) {
                const int32_t firstTry = root;
                _m2dFail = false;
                _m2dInFrac = false;
                _m2dCompact = true;
                const int32_t r2 = _m2dRow(fs, fn, 0, 0);
                _m2dCompact = false;
                if (!_m2dFail && r2 >= 0) {
                    _m2dMeasure(d, r2);
                    const int h1 = _m2d.nodes[firstTry].asc + _m2d.nodes[firstTry].desc;
                    const int h2 = _m2d.nodes[r2].asc + _m2d.nodes[r2].desc;
                    if (h2 < h1 || _m2dWidestUnit(r2) < _m2dWidestUnit(firstTry)) root = r2;
                }
            }
            // Dzieci glownego wiersza wzoru = osobne elementy: lamanie wiersza
            // przed '=', '+', '-' itd., gdy wzor nie miesci sie na szerokosc.
            bool firstChild = true;
            for (int32_t c = _m2d.nodes[root].a; c >= 0; c = _m2d.nodes[c].next) {
                const _MNode& cn = _m2d.nodes[c];
                const int sp = firstChild ? ((spacePending && !first) ? 6 : 0) : 0;
                _m2dPushItem(nullptr, c, 0, cn.w, cn.asc, cn.desc, sp, firstChild || _m2dIsOpText(cn));
                firstChild = false;
                first = false;
            }
            spacePending = false;
        }
        // Wiersze ekranu z elementow tej linii (zachlannie).
        if (_m2d.nItems == lineFirst) {
            _m2dCloseRow(lineFirst, 4, 1, 0);    // pusta linia — niski odstep
        } else {
            int32_t rowFirst = lineFirst;
            int x = 0, asc = 10, desc = 2;
            for (int32_t q = lineFirst; q < _m2d.nItems; q++) {
                const _MItem& it = _m2d.items[q];
                const int add = (q == rowFirst ? 0 : it.spaceBefore) + it.w;
                // fw 2.3.5: przed miejscem lamania liczymy CALY kawalek az do
                // nastepnego miejsca lamania (np. "=" + e^{lim ...}) — wczesniej
                // miescil sie sam "=", a duzy wykladnik za nim wychodzil za ekran.
                int unit = add;
                if (it.breakBefore)
                    for (int32_t k = q + 1; k < _m2d.nItems && !_m2d.items[k].breakBefore; k++)
                        unit += _m2d.items[k].spaceBefore + _m2d.items[k].w;
                if (q > rowFirst && it.breakBefore && x + unit > _M2D_SCREEN_W) {
                    // Zamknij wiersz bez elementu q (sztuczka: tymczasowo nItems).
                    const int32_t save = _m2d.nItems;
                    _m2d.nItems = q;
                    _m2dCloseRow(rowFirst, asc, desc, x);
                    _m2d.nItems = save;
                    rowFirst = q; x = it.w; asc = max(10, (int)it.asc); desc = max(2, (int)it.desc);
                    continue;
                }
                x += add;
                if (it.asc > asc) asc = it.asc;
                if (it.desc > desc) desc = it.desc;
            }
            _m2dCloseRow(rowFirst, asc, desc, x);
        }
        if (!eol) break;
        p = eol + 1;
    }
    Serial.printf("[M2D] wezly=%ld elementy=%ld wiersze=%ld\n",
                  (long)_m2d.nNodes, (long)_m2d.nItems, (long)_m2d.nRows);
    return true;
}

namespace {

static inline int _m2dRowH(const _MRow& r) {
    if (_m2dIsImg(r)) return UI_H;   // rysunek = caly ekran
    // Wiersz tekstu = 12 px jak dotad; wyzsze wiersze (wzory) + 1 px odstepu.
    const int h = r.asc + r.desc;
    return h <= 12 ? 12 : h + 2;
}

static void _m2dDrawRow(U8G2 &d, const _MRow& r, int top, int hx = 0) {
    if (_m2dIsImg(r)) {
        const _MItem& it = _m2d.items[r.first];
        d.drawXBM(0, top + (UI_H - it.asc) / 2, it.w, it.asc, (const uint8_t*)it.txt);
        return;
    }
    const int base = top + (_m2dRowH(r) > 12 ? r.asc + 1 : 10);
    int x = 2 - hx;
    for (int32_t q = r.first; q < r.first + r.n; q++) {
        const _MItem& it = _m2d.items[q];
        if (q > r.first) x += it.spaceBefore;
        if (it.node >= 0) _m2dDraw(d, it.node, x, base);
        else {
            char tmp[_SOL_LINE_LEN + 1];
            memcpy(tmp, it.txt, it.len); tmp[it.len] = '\0';
            _solDrawMathLine(d, x, base, tmp);
        }
        x += it.w;
    }
}

// Przegladarka rozwiazania ze wzorami 2D (jak _solDisplaySolution, ale wiersze
// maja rozna wysokosc; przewijanie po wierszach).
// Pozycja w pikselach (fw 2.3.3): strzalka = do poczatku nastepnego wiersza;
// wiersz wyzszy niz ekran (wzor) przewija sie kawalkami po _M2D_STEP_PX,
// zamiast przeskakiwac caly (wczesniej jego dol byl niewidoczny).
#define _M2D_STEP_PX 24
static int32_t _m2dRowTop(int r) {
    int32_t y = 0;
    for (int k = 0; k < r && k < _m2d.nRows; k++) y += _m2dRowH(_m2d.rows[k]);
    return y;
}
static int32_t _m2dTotalH() { return _m2dRowTop(_m2d.nRows); }

static int32_t _m2dNextPos(int32_t pos, int area, int32_t maxPos) {
    int32_t y = 0;
    for (int r = 0; r < _m2d.nRows; r++) {
        const int h = _m2dRowH(_m2d.rows[r]);
        if (y + h > pos) {   // wiersz r widoczny u gory
            if (h > area && pos + area < y + h && !_m2dIsImg(_m2d.rows[r])) return min(maxPos, min(pos + _M2D_STEP_PX, y + h - area));
            return min(maxPos, y + h);
        }
        y += h;
    }
    return maxPos;
}
static int32_t _m2dPrevPos(int32_t pos, int area) {
    int32_t y = 0, prevTop = 0;
    for (int r = 0; r < _m2d.nRows; r++) {
        const int h = _m2dRowH(_m2d.rows[r]);
        if (y >= pos) {
            // pos na poczatku wiersza r -> poprzedni wiersz (od dolu, gdy wysoki)
            const int ph = y - prevTop;
            if (ph > area && !_m2dIsImg(_m2d.rows[r - 1])) return max(prevTop, pos - _M2D_STEP_PX);
            return prevTop;
        }
        if (y + h > pos) {   // pos w srodku wysokiego wiersza
            if (_m2dIsImg(_m2d.rows[r])) return y;
            return max(y, pos - _M2D_STEP_PX);
        }
        prevTop = y;
        y += h;
    }
    return prevTop;
}

}  // namespace

void _solDisplaySolution2D(U8G2 &d, const char* title, int startRow) {
    const int TOP = 14, AREA = UI_H - TOP;
    _solWaitRelease();
    delay(200);
    _solLastPress = millis();
    powerSetMinTimeout(_SOL_READ_SLEEP_MS);
    const int32_t totalH = _m2dTotalH();
    // Rysunek na koncu: zatrzymaj sie na nim (caly ekran), nie w polowie.
    const bool endImg = _m2d.nRows > 0 && _m2dIsImg(_m2d.rows[_m2d.nRows - 1]);
    const int32_t maxPos = endImg ? totalH - UI_H : max((int32_t)0, totalH - AREA);
    int32_t pos = min(_m2dRowTop(max(0, startRow)), maxPos);
    // fw 2.3.5: przewijanie w bok, gdy jakis wiersz jest szerszy niz ekran
    // (> = w prawo; < = w lewo, a przy lewej krawedzi — wyjscie jak dotad).
    int maxW = 0;
    for (int r = 0; r < _m2d.nRows; r++) maxW = max(maxW, (int)_m2d.rows[r].w);
    const int maxHx = max(0, maxW - (_M2D_SCREEN_W - 4));
    int hx = 0;
    bool needRedraw = true;
    unsigned long holdStart = 0;
    while (true) {
        if (_solTick()) needRedraw = true;
        if (panicTriggered()) { powerSetMinTimeout(0); return; }
        if (needRedraw) {
            d.clearBuffer();
            // Pierwszy wiersz na ekranie i ostatni widoczny w calosci -> "8/23".
            int first = 0;
            int32_t y = 0;
            while (first < _m2d.nRows && y + _m2dRowH(_m2d.rows[first]) <= pos) { y += _m2dRowH(_m2d.rows[first]); first++; }
            int last = first;
            int32_t yy = y;
            while (last < _m2d.nRows && yy + _m2dRowH(_m2d.rows[last]) <= pos + AREA) { yy += _m2dRowH(_m2d.rows[last]); last++; }
            if (y == pos && first < _m2d.nRows && _m2dIsImg(_m2d.rows[first])) {
                // Rysunek na wprost: caly ekran bez naglowka, sam pasek z prawej.
                _m2dDrawRow(d, _m2d.rows[first], 0);
                if (maxPos > 0) {
                    d.drawVLine(254, 0, UI_H);
                    d.drawBox(253, (int)((UI_H - 8) * pos / maxPos), 3, 8);
                }
                d.sendBuffer();
                needRedraw = false;
                continue;
            }
            char hp[16] = "";
            if (maxPos > 0) snprintf(hp, sizeof(hp), "%d/%d", max(last, first + 1), (int)_m2d.nRows);
            if (maxHx > 0) {   // jest co przewijac w bok: "<" i/lub ">" przy pozycji
                const size_t l = strlen(hp);
                snprintf(hp + l, sizeof(hp) - l, "%s%s%s", l ? " " : "", hx > 0 ? "<" : "", hx < maxHx ? ">" : "");
            }
            uiHeader(d, title, true, hp);
            d.setClipWindow(0, UI_HEADER_LINE + 1, UI_W - 1, UI_H - 1);
            for (int r = first; r < _m2d.nRows; r++) {
                const int top = TOP + (int)(y - pos);
                if (top >= UI_H) break;
                _m2dDrawRow(d, _m2d.rows[r], top, hx);
                y += _m2dRowH(_m2d.rows[r]);
            }
            d.setMaxClipWindow();
            if (maxPos > 0) uiScrollbar(d, (int)(pos / 4), (int)(maxPos / 4) + AREA / 4, AREA / 4);
            d.setFont(UI_FONT);
            d.sendBuffer();
            needRedraw = false;
        }
        const unsigned long now = millis();
        const bool upHeld = inputBtn(BTN_UP) == LOW, dnHeld = inputBtn(BTN_DOWN) == LOW;
        if (!upHeld && !dnHeld) holdStart = 0;
        else if (!holdStart) holdStart = now;
        const unsigned long held = holdStart ? now - holdStart : 0;
        const int step = held > 3000UL ? 12 : held > 800UL ? 3 : 1;
        const unsigned long interval = held > 800UL ? 110UL : 180UL;
        if (now - _solLastPress > interval) {
            if (upHeld) {
                _solLastPress = now;
                for (int k = 0; k < step && pos > 0; k++) pos = _m2dPrevPos(pos, AREA);
                needRedraw = true;
            } else if (dnHeld) {
                _solLastPress = now;
                for (int k = 0; k < step && pos < maxPos; k++) pos = _m2dNextPos(pos, AREA, maxPos);
                needRedraw = true;
            } else if (inputBtn(BTN_RIGHT) == LOW && hx < maxHx) {
                _solLastPress = now;
                hx = min(maxHx, hx + 48);
                needRedraw = true;
            } else if (inputBtn(BTN_LEFT) == LOW && hx > 0) {
                _solLastPress = now;
                hx = max(0, hx - 48);
                needRedraw = true;
            } else if (inputBtn(BTN_LEFT) == LOW || inputBtn(BTN_OK) == LOW) {
                _solLastPress = now;
                _solWaitRelease();
                delay(100);
                powerSetMinTimeout(0);
                return;
            }
        }
        delay(10);
    }
}
