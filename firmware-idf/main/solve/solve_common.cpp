// solve/solve_common.cpp — wewnetrzne API pakietu solve: przyciski, rysowanie
// komunikatow, UTF-8/LaTeX, JSON, bufory PSRAM, linia matematyczna.
// Port 1:1 z src/solve_screen.h:44-855 (bez _solDeviceId — w solve_screen.cpp).
#include "solve/solve_common.h"

#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "app/i18n_extra.h"
#include "app/settings.h"
#include "data/kalk_translit.h"
#include "hw/input.h"
#include "hw/power.h"
#include "kalk/core.h"
#include "kalk/display.h"
#include "ui/panic.h"
#include "ui/ui_kit.h"


// UTF-8 -> ASCII dla fontow 6x10/5x7 (drawStr — nie maja diakrytykow ani
// cyrylicy): podglad historii, komunikaty bledow. Wspolna tabela z notatkami
// (kalk_translit.h): PL/DE/CS/SK/LT/ES/PT/FR/IT + cyrylica (BE) -> lacinka,
// typografia, symbole matematyczne; nieznany znak -> "?".
// Sygnatura jak _testsTitleToAscii w tests.h.
String _solUtf8ToAscii(String s) {
    return _kalkUtf8ToAscii(s);
}

// ---------------------------------------------------------------------------
// Debounce
// ---------------------------------------------------------------------------
unsigned long _solLastPress = 0;
#define _SOL_DEBOUNCE_MS 200

bool _solBtn(int pin) {
    if (inputBtn(pin) == LOW) {
        unsigned long now = millis();
        if (now - _solLastPress > _SOL_DEBOUNCE_MS) {
            _solLastPress = now;
            return true;
        }
    }
    return false;
}

// Czeka na puszczenie klawiszy nawigacji — max 2 s (zablokowany/zwarty
// klawisz membrany nie moze zawiesic ekranu na zawsze).
void _solWaitRelease() {
    unsigned long t0 = millis();
    while ((inputBtn(BTN_UP)    == LOW ||
            inputBtn(BTN_DOWN)  == LOW ||
            inputBtn(BTN_LEFT)  == LOW ||
            inputBtn(BTN_RIGHT) == LOW ||
            inputBtn(BTN_OK)    == LOW) &&
           millis() - t0 < 2000) {
        delay(10);
    }
    _solLastPress = millis();
}

// Wspolny "tick" petli UI w tym pliku: skan klawiatury + panic key +
// auto-sleep, jak w reszcie UI. Wczesniej czesc petli sprawdzala tylko
// panicTriggered(), a samo wykrywanie klawisza panic (panicCheck) siedzi
// w powerCheckSleep() — wiec panic i sen tam nie dzialaly.
// Zwraca true, gdy urzadzenie wlasnie sie obudzilo: wolajacy przerysowuje
// ekran (klawisz budzacy polyka input.h — nie wywola akcji).
// NIE wolac przy wlaczonej kamerze (light sleep z esp_camera niesprawdzony).
bool _solTick() {
    inputScan();
    panicCheck();
    if (powerCheckSleep()) {
        _solWaitRelease();
        return true;
    }
    return false;
}

// 0=PL, 1=EN, 2=DE, 3=CS (czeski bez diakrytykow); brak cs -> EN
const char* _solT(const char* pl, const char* en, const char* de, const char* cs) {
    if (kalkSettings.language >= KALK_TR_EXTRA_FIRST) return kalkTrExtra(en, kalkSettings.language);  // 4..11 (11=ko: en)
    if (kalkSettings.language == 0) return pl;
    if (kalkSettings.language == 1) return en;
    if (kalkSettings.language == 3) return cs ? cs : en;
    return de;
}

// ---------------------------------------------------------------------------

// Etykieta do naglowka/wiersza z istniejacego tekstu (te same klucze
// tlumaczen co dawniej): "[1] Zdjecie" -> "Zdjecie", "=== Ciagi ===" ->
// "Ciagi", "! Blad !" -> "Blad". Zwraca s, wskaznik w s albo jeden z dwoch
// rotowanych buforow statycznych (wystarczy na tytul + 1 tekst naraz).
const char* _solLabel(const char* s) {
    static char bufs[2][56];
    static uint8_t k = 0;
    if (!s) return "";
    if (s[0] == '[' && s[1] >= '0' && s[1] <= '9' && s[2] == ']' && s[3] == ' ') return s + 4;
    const char* b = s;
    while (*b == '=' || *b == '!' || *b == ' ') b++;
    size_t n = strlen(b);
    while (n > 0 && (b[n - 1] == '=' || b[n - 1] == '!' || b[n - 1] == ' ')) n--;
    if (b == s && n == strlen(s)) return s;
    k ^= 1;
    if (n >= sizeof(bufs[0])) n = sizeof(bufs[0]) - 1;
    memcpy(bufs[k], b, n);
    bufs[k][n] = '\0';
    return bufs[k];
}

// Tekst przyciety ".." do maxW px w AKTUALNYM foncie (3 rotowane bufory).
const char* _solFit(U8G2 &d, const char* s, int maxW) {
    static char bufs[3][96];
    static uint8_t k = 0;
    if (!s) return "";
    if (d.getStrWidth(s) <= maxW) return s;
    k = (k + 1) % 3;
    char* out = bufs[k];
    snprintf(out, sizeof(bufs[0]), "%s", s);
    int len = strlen(out);
    while (len > 2 && d.getStrWidth(out) > maxW) {
        len--;
        out[len - 2] = '.';
        out[len - 1] = '.';
        out[len] = '\0';
    }
    return out;
}

const char* _solTitleSolve() {
    return _solT("Rozwiaz zadanie", "Solve problem", "Aufgabe loesen", "Resit ulohu");
}
const char* _solTitleCamera() {
    return _solLabel(_solT("[1] Zdjecie kamery", "[1] Camera photo", "[1] Kamerafoto", "[1] Foto kamerou"));
}

// Ekran komunikatu: naglowek, do 3 linii wysrodkowanych w pionie i poziomie
// (ikona przed pierwsza), opcjonalna stopka. smallMask: bit i = linia i
// malym fontem (5x7). Linia za szeroka na 6x10 przechodzi na 5x7, a gdy i to
// za malo — ucinana "..". Tylko rysuje (sendBuffer robi wolajacy).
void _solDrawNotice(U8G2 &d, const char* title, bool back, const uint8_t* icon,
                           const char* l1, const char* l2, const char* l3,
                    const char* footL, const char* footR, uint8_t smallMask) {
    d.clearBuffer();
    uiHeader(d, title, back);
    const char* ln[3] = {l1, l2, l3};
    int totalH = 0;
    for (int i = 0; i < 3; i++)
        if (ln[i] && ln[i][0]) totalH += ((smallMask >> i) & 1) ? 10 : 12;
    const bool foot = (footL && footL[0]) || (footR && footR[0]);
    const int top = 13, bot = foot ? 54 : 63;
    int y = top + ((bot - top) - totalH) / 2 + 1;   // gora pierwszej linii
    bool first = true;
    for (int i = 0; i < 3; i++) {
        if (!ln[i] || !ln[i][0]) continue;
        const bool sm = (smallMask >> i) & 1;
        const int lh = sm ? 10 : 12;
        const int iw = (icon && first) ? 12 : 0;
        d.setFont(sm ? UI_FONT_SMALL : UI_FONT);
        int base = y + (sm ? 8 : 9);
        if (!sm && d.getStrWidth(ln[i]) > 248 - iw) d.setFont(UI_FONT_SMALL);
        const char* s = _solFit(d, ln[i], 248 - iw);
        int x = (UI_W - (d.getStrWidth(s) + iw)) / 2;
        if (iw) {
            d.setBitmapMode(1);
            d.drawXBM(x, base - 8, 8, 8, icon);
            d.setBitmapMode(0);
            x += iw;
        }
        d.drawStr(x, base, s);
        y += lh;
        first = false;
    }
    if (foot) uiFooter(d, footL, footR);
    d.setFont(UI_FONT);
}

// ---------------------------------------------------------------------------
// Pomocnik: ekran "trwa..." — naglowek, ikona + komunikat, kropki uiSpinner
// (animowane wg millis() — wolajacy odswieza co ~150 ms). frame zostal dla
// zgodnosci wywolan. title == nullptr -> "Rozwiaz zadanie".
// ---------------------------------------------------------------------------
void _solDrawLoading(U8G2 &d, const char* msg, int frame, const uint8_t* icon,
                     const char* title, const char* foot) {
    (void)frame;
    d.clearBuffer();
    uiHeader(d, title ? title : _solTitleSolve(), false);
    const int bot = foot ? 54 : 63;
    const int base = (13 + bot) / 2 - 2;   // grupa tekst+kropki wysrodkowana
    d.setFont(UI_FONT);
    const int iw = icon ? 12 : 0;
    const char* s = _solFit(d, msg, 248 - iw);
    int x = (UI_W - (d.getStrWidth(s) + iw)) / 2;
    if (icon) {
        d.setBitmapMode(1);
        d.drawXBM(x, base - 8, 8, 8, icon);
        d.setBitmapMode(0);
        x += iw;
    }
    d.drawStr(x, base, s);
    uiSpinner(d, UI_W / 2, base + 10);
    if (foot) uiFooter(d, foot);
    d.sendBuffer();
}

// ---------------------------------------------------------------------------
// Pomocnik: ekran bledu. line3 (opcjonalna, mniejszy font) — np. co sie
// stalo z zadaniem (w kolejce / utracone). Wyjscie: OK, <, C/CE, panic;
// auto-sleep dziala (wczesniej petla czekala tylko na OK/<).
// ---------------------------------------------------------------------------
void _solDrawError(U8G2 &d, const char* line1, const char* line2, const char* line3) {
    if (panicTriggered()) return;
    // Polskie znaki w komunikatach z serwera -> ASCII (bo font nie ma glyphow)
    String l1 = _solUtf8ToAscii(String(line1 ? line1 : ""));
    String l2 = _solUtf8ToAscii(String(line2 ? line2 : ""));
    String l3 = _solUtf8ToAscii(String(line3 ? line3 : ""));
    _solDrawNotice(d, _solLabel(_solT("! Blad !", "! Error !", "! Fehler !", "! Chyba !")), false,
                   UI_ICO_WARN, l1.c_str(), l2.c_str(), l3.c_str(),
                   _solT("OK = powrot", "OK = back", "OK = zurueck", "OK = zpet"));
    d.sendBuffer();
    _solWaitRelease();
    while (true) {
        if (_solTick()) d.sendBuffer();   // po wybudzeniu: ta sama klatka
        if (panicTriggered()) return;
        if (_solBtn(BTN_OK) || _solBtn(BTN_LEFT) || inputKeyConsume(KEY_CCE)) break;
        delay(20);
    }
    _solWaitRelease();
}

// Pomocnik: krotki komunikat informacyjny (OK / < / C/CE albo ms).
// title == nullptr -> "Rozwiaz zadanie"; icon przed pierwsza linia.
void _solShowInfo(U8G2 &d, const char* l1, const char* l2, const char* l3, uint32_t ms,
                  const char* title, const uint8_t* icon) {
    if (panicTriggered()) return;
    _solDrawNotice(d, title ? title : _solTitleSolve(), false, icon, l1, l2, l3);
    d.sendBuffer();
    _solWaitRelease();
    uint32_t t0 = millis();
    while (millis() - t0 < ms) {
        if (_solTick()) break;
        if (panicTriggered()) return;
        if (_solBtn(BTN_OK) || _solBtn(BTN_LEFT) || inputKeyConsume(KEY_CCE)) break;
        delay(20);
    }
    _solWaitRelease();
}

// ---------------------------------------------------------------------------
// Konwerter LaTeX -> czytelny UTF-8 dla OLED (z polskimi znakami).
// Renderowane czcionka 6x12_te przez drawUTF8. UWAGA: ten font to okrojony
// font terminalowy — NIE MA greki ani wiekszosci symboli matematycznych
// Unicode (sprawdzone narzedziem dekodujacym dane fontu). Ma tylko:
// · × ÷ ± ~ ¬ ° * oraz Latin-1 (w tym ¹²³, ₀-₉). Grecki DZIALA mimo to —
// litery greckie dostaja prawdziwy Unicode (patrz tabela nizej), a
// _solDrawMathLine() przelacza font na u8g2_font_unifont_t_greek TYLKO dla
// znakow z bloku greckiego (dokladnie ta sama technika co dla wykladnikow:
// przelaczenie fontu w trakcie rysowania jednej linii). Wybrany po
// wizualnym teście 3 kandydatow na prawdziwym OLED (tools/greek_font_test).
// "Egzotyczne" symbole matematyczne (bez dedykowanego fontu) nadal
// zamieniane na czytelne ASCII — font ich nie ma i nie ma dla nich osobnej
// czcionki. Obsluga: \frac, \sqrt, ^ _ (potegi/indeksy), operatory,
// relacje, strzalki. Polskie znaki UTF-8 (font JE MA) przepisywane bez
// zmian.
// ---------------------------------------------------------------------------

// Dlugosc znaku UTF-8 wg bajtu wiodacego.
int _utf8Len(uint8_t b) {
    if (b < 0x80) return 1;
    if ((b >> 5) == 0x6) return 2;
    if ((b >> 4) == 0xE) return 3;
    if ((b >> 3) == 0x1E) return 4;
    return 1;
}

// Kodpunkt Unicode + dlugosc w bajtach (do wykrywania bloku greckiego).
uint32_t _utf8Decode(const char* s, int& len) {
    uint8_t b0 = (uint8_t)s[0];
    if (b0 < 0x80) { len = 1; return b0; }
    if ((b0 >> 5) == 0x6) { len = 2; return ((b0 & 0x1F) << 6) | ((uint8_t)s[1] & 0x3F); }
    if ((b0 >> 4) == 0xE) { len = 3; return ((b0 & 0x0F) << 12) | (((uint8_t)s[1] & 0x3F) << 6) | ((uint8_t)s[2] & 0x3F); }
    if ((b0 >> 3) == 0x1E) { len = 4; return ((b0 & 0x07) << 18) | (((uint8_t)s[1] & 0x3F) << 12) | (((uint8_t)s[2] & 0x3F) << 6) | ((uint8_t)s[3] & 0x3F); }
    len = 1; return b0;
}
bool _isGreek(uint32_t cp) { return cp >= 0x0370 && cp <= 0x03FF; }
bool _isCyrillic(uint32_t cp) { return cp >= 0x0400 && cp <= 0x04FF; }
// Sylaby Hangul (odpowiedzi po koreansku, jezyk 11) -> u8g2_font_gulim11_t_korean2
// (11x11, 2350 najczestszych sylab KS X 1001 — pokrywa zwykly tekst). Glif ma
// ~12 px szerokosci = 2 kolumny zwyklego fontu 6 px (zawijanie linii).
bool _isHangul(uint32_t cp) { return cp >= 0xAC00 && cp <= 0xD7A3; }

// Literalny Unicode superscript (model czasem wypisuje wprost, bez ^, np.
// kopiujac zapis "10⁻⁵" ze zdjecia zadania) -> zwykly znak ASCII, albo 0
// gdy cp nie jest supersriptem. Uzywane do awaryjnego "podniesienia" takich
// znakow w _solDrawMathLine, gdyby jednak ominely normalizacje na serwerze
// (device_account/offline solver itp.) — font OLED ma tylko ¹²³ z tego
// zakresu, reszta (w tym sam minus ⁻) byla niewidoczna.
static inline char _supToAscii(uint32_t cp) {
    switch (cp) {
        case 0x2070: return '0'; case 0x00B9: return '1'; case 0x00B2: return '2';
        case 0x00B3: return '3'; case 0x2074: return '4'; case 0x2075: return '5';
        case 0x2076: return '6'; case 0x2077: return '7'; case 0x2078: return '8';
        case 0x2079: return '9'; case 0x207A: return '+'; case 0x207B: return '-';
        case 0x207D: return '('; case 0x207E: return ')'; case 0x207F: return 'n';
        case 0x2071: return 'i';
        default: return 0;
    }
}

// Tablica komend LaTeX -> UTF-8/ASCII.
namespace {
struct _SolSym { const char* cmd; const char* utf8; };
}  // namespace
static const _SolSym _SOL_SYMS[] = {
    // Litery greckie — prawdziwy Unicode, renderowane osobnym fontem
    // (u8g2_font_unifont_t_greek) przez _solDrawMathLine().
    {"alpha","α"},{"beta","β"},{"gamma","γ"},{"delta","δ"},{"epsilon","ε"},
    {"varepsilon","ε"},{"zeta","ζ"},{"eta","η"},{"theta","θ"},{"vartheta","θ"},
    {"iota","ι"},{"kappa","κ"},{"lambda","λ"},{"mu","μ"},{"nu","ν"},{"xi","ξ"},
    {"pi","π"},{"rho","ρ"},{"sigma","σ"},{"tau","τ"},{"upsilon","υ"},
    {"phi","φ"},{"varphi","φ"},{"chi","χ"},{"psi","ψ"},{"omega","ω"},
    {"Gamma","Γ"},{"Delta","Δ"},{"Theta","Θ"},{"Lambda","Λ"},{"Xi","Ξ"},
    {"Pi","Π"},{"Sigma","Σ"},{"Phi","Φ"},{"Psi","Ψ"},{"Omega","Ω"},
    // Operatory obecne w foncie OLED — prawdziwy Unicode.
    {"cdot","·"},{"times","×"},{"div","÷"},{"pm","±"},{"ast","*"},
    {"sim","~"},{"neg","¬"},{"lnot","¬"},{"deg","°"},{"circ","°"},{"degree","°"},
    // Reszta — font ich nie ma, zamiana na czytelne ASCII.
    {"mp","-+"},
    {"leq","<="},{"le","<="},{"geq",">="},{"ge",">="},{"neq","!="},{"ne","!="},
    {"approx","~="},{"equiv","==="},{"cong","~="},
    {"infty","inf"},{"partial","d"},{"prime","'"},
    {"rightarrow","->"},{"to","->"},{"leftarrow","<-"},{"leftrightarrow","<->"},
    {"Rightarrow","=>"},{"implies","=>"},{"Leftarrow","<-"},{"iff","<=>"},
    {"Leftrightarrow","<=>"},{"mapsto","->"},
    {"notin","not in"},{"emptyset","{}"},{"varnothing","{}"},{"forall","for all"},
    {"land","AND"},{"wedge","AND"},{"lor","OR"},{"vee","OR"},
    {"cup","union"},{"cap","intersect"},
    {"parallel","||"},{"ldots","..."},{"dots","..."},{"cdots","..."},
    {"mathbb",""},{"left",""},{"right",""},{"quad"," "},{"qquad","  "},
};
static const int _SOL_SYM_N = sizeof(_SOL_SYMS) / sizeof(_SOL_SYMS[0]);

// Znajduje koniec klamry. s wskazuje ZA '{'. Zwraca dlugosc zawartosci (do
// pasujacego '}'), z obsluga zagniezdzen.
int _solBraceSpan(const char* s, int n) {
    int depth = 1, i = 0;
    while (i < n) {
        if (s[i] == '{') depth++;
        else if (s[i] == '}') { if (--depth == 0) return i; }
        i++;
    }
    return n;
}

// Rekurencyjny emiter: przetwarza span [s, s+n) LaTeX -> UTF-8 do dst.
void _solLatexEmit(const char* s, int n, char* dst, int& di, int cap) {
    int i = 0;
    while (i < n && di < cap - 1) {
        char c = s[i];

        if (c == '\\') {
            // \\ -> nowa linia
            if (i + 1 < n && s[i + 1] == '\\') { if (di < cap - 1) dst[di++] = '\n'; i += 2; continue; }
            // \[ \] \( \) -> usun (delimitery)
            if (i + 1 < n && (s[i+1]=='['||s[i+1]==']'||s[i+1]=='('||s[i+1]==')')) { i += 2; continue; }
            // \{ \} -> dosłowna klamra
            if (i + 1 < n && (s[i+1]=='{'||s[i+1]=='}')) { if (di<cap-1) dst[di++]=s[i+1]; i += 2; continue; }
            // \, \; \: \! -> spacja / nic
            if (i + 1 < n && (s[i+1]==','||s[i+1]==';'||s[i+1]==':')) { if (di<cap-1) dst[di++]=' '; i += 2; continue; }
            if (i + 1 < n && s[i+1]=='!') { i += 2; continue; }
            // slowo komendy
            int j = i + 1;
            while (j < n && ((s[j]>='a'&&s[j]<='z')||(s[j]>='A'&&s[j]<='Z'))) j++;
            int wlen = j - i - 1;
            // \frac{A}{B} -> (A)/(B)
            if (wlen == 4 && strncmp(s+i+1,"frac",4)==0) {
                i = j;
                if (i<n && s[i]=='{') { i++; int a=_solBraceSpan(s+i,n-i); if(di<cap-1)dst[di++]='('; _solLatexEmit(s+i,a,dst,di,cap); if(di<cap-1)dst[di++]=')'; i+=a; if(i<n&&s[i]=='}')i++; }
                if (di<cap-1) dst[di++]='/';
                if (i<n && s[i]=='{') { i++; int b=_solBraceSpan(s+i,n-i); if(di<cap-1)dst[di++]='('; _solLatexEmit(s+i,b,dst,di,cap); if(di<cap-1)dst[di++]=')'; i+=b; if(i<n&&s[i]=='}')i++; }
                continue;
            }
            // \sqrt[n]{x} -> root_n(x) ; \sqrt{x} -> sqrt(x) — "√" (U+221A)
            // nie istnieje w foncie OLED (6x12_te), byla niewidoczna.
            if (wlen == 4 && strncmp(s+i+1,"sqrt",4)==0) {
                i = j;
                bool hasIdx = (i<n && s[i]=='[');
                const char* r = hasIdx ? "root_" : "sqrt"; while(*r && di<cap-1) dst[di++]=*r++;
                if (hasIdx) {
                    i++; while(i<n && s[i]!=']'){ if(di<cap-1)dst[di++]=s[i]; i++; } if(i<n&&s[i]==']')i++;
                }
                if (i<n && s[i]=='{') { i++; int a=_solBraceSpan(s+i,n-i); if(di<cap-1)dst[di++]='('; _solLatexEmit(s+i,a,dst,di,cap); if(di<cap-1)dst[di++]=')'; i+=a; if(i<n&&s[i]=='}')i++; }
                continue;
            }
            // \text{...} \mathrm{...} -> zawartosc
            if ((wlen==4 && strncmp(s+i+1,"text",4)==0) || (wlen==6 && strncmp(s+i+1,"mathrm",6)==0)) {
                i = j;
                if (i<n && s[i]=='{') { i++; int a=_solBraceSpan(s+i,n-i); _solLatexEmit(s+i,a,dst,di,cap); i+=a; if(i<n&&s[i]=='}')i++; }
                continue;
            }
            // tablica symboli
            int found = -1;
            for (int k=0;k<_SOL_SYM_N;k++){ const char* cm=_SOL_SYMS[k].cmd; int cl=(int)strlen(cm); if(cl==wlen && strncmp(s+i+1,cm,cl)==0){ found=k; break; } }
            if (found >= 0) {
                const char* u=_SOL_SYMS[found].utf8; while(*u && di<cap-1) dst[di++]=*u++;
                i = j;
                if (i<n && s[i]==' ') i++; // zjedz spacje po komendzie
                continue;
            }
            // nieznana \komenda -> usun backslash, zostaw slowo
            if (wlen > 0) { for(int k=i+1;k<j && di<cap-1;k++) dst[di++]=s[k]; i = j; continue; }
            i++; continue;  // samotny backslash
        }

        if (c == '$') { i++; continue; }
        if (c == '{' || c == '}') { i++; continue; }  // pojedyncze klamry -> usun
        if (c == '&') { if (di<cap-1) dst[di++]=' '; i++; continue; }  // separator w macierzach
        if (c == '*' && i+1<n && s[i+1]=='*') { i += 2; continue; }    // **bold** markdown -> usun

        // ^ potega
        if (c == '^') {
            i++;
            if (di<cap-1) dst[di++]='^';
            if (i<n && s[i]=='{') { i++; int a=_solBraceSpan(s+i,n-i);
                if (a>1) { if(di<cap-1)dst[di++]='('; _solLatexEmit(s+i,a,dst,di,cap); if(di<cap-1)dst[di++]=')'; }
                else { _solLatexEmit(s+i,a,dst,di,cap); }
                i+=a; if(i<n&&s[i]=='}')i++;
            } else if (i<n && (s[i]=='-' || (s[i]>='0'&&s[i]<='9'))) {
                // wykladnik bez klamer: "10^-12"/"10^12" (cyfry) ORAZ
                // "e^-x"/"2^-n" (ujemna zmienna, bez cyfr) — zjedz caly
                // ciag (opcjonalny minus + cyfry, LUB minus + jeden znak gdy
                // po minusie nie ma cyfr) jako jedna grupe. Inaczej tylko
                // "-" trafialoby do exponentu, a reszta zostawala na linii.
                int j2 = i;
                bool neg = false;
                if (s[j2]=='-') { neg = true; j2++; }
                int digitsStart = j2;
                while (j2<n && s[j2]>='0' && s[j2]<='9') j2++;
                if (neg && j2 == digitsStart && j2<n) {
                    int cl = _utf8Len((uint8_t)s[j2]); j2 += cl;
                }
                if (j2 - i > 1) { if(di<cap-1)dst[di++]='('; while(i<j2&&di<cap-1) dst[di++]=s[i++]; if(di<cap-1)dst[di++]=')'; }
                else { while(i<j2&&di<cap-1) dst[di++]=s[i++]; }
            } else if (i<n) { int cl=_utf8Len((uint8_t)s[i]); for(int q=0;q<cl&&i<n&&di<cap-1;q++) dst[di++]=s[i++]; }
            continue;
        }
        // _ indeks dolny
        if (c == '_') {
            i++;
            if (di<cap-1) dst[di++]='_';
            if (i<n && s[i]=='{') { i++; int a=_solBraceSpan(s+i,n-i); _solLatexEmit(s+i,a,dst,di,cap); i+=a; if(i<n&&s[i]=='}')i++; }
            else if (i<n) { int cl=_utf8Len((uint8_t)s[i]); for(int q=0;q<cl&&i<n&&di<cap-1;q++) dst[di++]=s[i++]; }
            continue;
        }

        // zwykly bajt (w tym UTF-8 wielobajtowy — polskie znaki kopiowane jak sa)
        dst[di++] = c; i++;
    }
}

// Sygnatura jak stary _solFormatMath (zachowane wywolania).
void _solFormatMath(const char* src, char* dst, int dstSize) {
    int di = 0;
    _solLatexEmit(src, (int)strlen(src), dst, di, dstSize);
    dst[di] = '\0';
}

// ---------------------------------------------------------------------------
// JSON bez ArduinoJson (jak w innych modulach), ale z kompletna obsluga
// stringow: escapowanie tresci zadania w body + dekodowanie odpowiedzi.
// ---------------------------------------------------------------------------
// Dopisuje s do out jako zawartosc stringu JSON (bez cudzyslowow). Znaki
// kontrolne -> \n \r \t albo \u00XX (wczesniej surowy tab/CR psul JSON).
void _solJsonEscapeAppend(String& out, const char* s) {
    for (; *s; s++) {
        uint8_t c = (uint8_t)*s;
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n";  break;
            case '\r': out += "\\r";  break;
            case '\t': out += "\\t";  break;
            default:
                if (c < 0x20) {
                    char u[8];
                    snprintf(u, sizeof(u), "\\u%04x", (unsigned)c);
                    out += u;
                } else {
                    out += (char)c;   // UTF-8 bez zmian (poprawny JSON)
                }
                break;
        }
    }
}

static int _solHex4(const char* p) {
    int v = 0;
    for (int i = 0; i < 4; i++) {
        char c = p[i];
        int dg;
        if (c >= '0' && c <= '9')      dg = c - '0';
        else if (c >= 'a' && c <= 'f') dg = c - 'a' + 10;
        else if (c >= 'A' && c <= 'F') dg = c - 'A' + 10;
        else return -1;   // takze NUL — nie czytamy za koncem
        v = (v << 4) | dg;
    }
    return v;
}

static int _solUtf8Encode(uint32_t cp, char* out) {
    if (cp < 0x80)    { out[0] = (char)cp; return 1; }
    if (cp < 0x800)   { out[0] = (char)(0xC0 | (cp >> 6));
                        out[1] = (char)(0x80 | (cp & 0x3F)); return 2; }
    if (cp < 0x10000) { out[0] = (char)(0xE0 | (cp >> 12));
                        out[1] = (char)(0x80 | ((cp >> 6) & 0x3F));
                        out[2] = (char)(0x80 | (cp & 0x3F)); return 3; }
    out[0] = (char)(0xF0 | (cp >> 18));
    out[1] = (char)(0x80 | ((cp >> 12) & 0x3F));
    out[2] = (char)(0x80 | ((cp >> 6) & 0x3F));
    out[3] = (char)(0x80 | (cp & 0x3F));
    return 4;
}

// Dekoduje string JSON. src = PIERWSZY znak tresci (za otwierajacym '"').
// Koniec na pierwszym NIEzescapowanym '"' — sekwencje sa zjadane po kolei,
// wiec `\\"` poprawnie konczy string (stary parser patrzyl tylko na
// poprzedni bajt i przy `\\"` czytal dalej). Obsluga: \" \\ \/ \n \t (->
// spacja) \r \b \f (pomijane), \uXXXX z parami surogatow -> UTF-8 (ten sam
// tor co surowe UTF-8 z serwera: fonty OLED / _solUtf8ToAscii; NUL
// i niesparowane surogaty -> '?', znaki kontrolne -> spacja).
// Wynik w dst (max cap-1 bajtow + NUL), bez urwanego znaku wielobajtowego.
// Zwraca false, gdy tresc obcieto do cap.
bool _solJsonUnescape(const char* src, char* dst, size_t cap) {
    size_t di = 0;
    bool fit = true;
    const char* p = src;
    while (*p && *p != '"') {
        char tmp[4];
        int tn = 0;
        if (*p == '\\') {
            char e = p[1];
            if (e == '\0') break;   // urwany JSON
            p += 2;
            switch (e) {
                case 'n': tmp[tn++] = '\n'; break;
                case 't': tmp[tn++] = ' ';  break;
                case 'r': case 'b': case 'f': break;
                case 'u': {
                    int hi = _solHex4(p);
                    if (hi < 0) { tmp[tn++] = '?'; break; }
                    p += 4;
                    uint32_t cp = (uint32_t)hi;
                    if (cp >= 0xD800 && cp <= 0xDBFF) {
                        int lo = (p[0] == '\\' && p[1] == 'u') ? _solHex4(p + 2) : -1;
                        if (lo >= 0xDC00 && lo <= 0xDFFF) {
                            cp = 0x10000 + ((cp - 0xD800) << 10) + ((uint32_t)lo - 0xDC00);
                            p += 6;
                        } else {
                            cp = '?';
                        }
                    } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
                        cp = '?';
                    }
                    if (cp == 0)        cp = '?';
                    else if (cp < 0x20) cp = (cp == '\n') ? '\n' : ' ';
                    tn = _solUtf8Encode(cp, tmp);
                    break;
                }
                default: tmp[tn++] = e; break;   // \" \\ \/ i nieznane: sam znak
            }
        } else {
            tmp[tn++] = *p++;
        }
        if (di + (size_t)tn > cap - 1) { fit = false; break; }
        memcpy(dst + di, tmp, tn);
        di += tn;
    }
    if (!fit) {
        // Surowe UTF-8 kopiujemy bajt po bajcie — nie zostawiaj urwanego znaku.
        size_t k = di;
        while (k > 0 && (((uint8_t)dst[k - 1]) & 0xC0) == 0x80) k--;
        if (k > 0 && (uint8_t)dst[k - 1] >= 0xC0 &&
            (int)(di - (k - 1)) < _utf8Len((uint8_t)dst[k - 1])) di = k - 1;
    }
    dst[di] = '\0';
    return fit;
}

// Znajduje "key": "..." w odpowiedzi i dekoduje wartosc do dst.
// false = brak klucza (albo wartosc nie jest stringiem).
// Pozycja wartosci za "key": (po bialych znakach) albo nullptr. Pomija
// wystapienia poprzedzone '\' — czyli tekst \"key\": wewnatrz innego stringa
// (np. w tresci rozwiazania).
static const char* _solJsonFindValue(const char* json, const char* key) {
    char pat[24];
    int pl = snprintf(pat, sizeof(pat), "\"%s\":", key);
    if (pl <= 0 || pl >= (int)sizeof(pat)) return nullptr;
    const char* p = json;
    while ((p = strstr(p, pat)) != nullptr) {
        if (p == json || p[-1] != '\\') {
            p += pl;
            while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
            return p;
        }
        p += pl;
    }
    return nullptr;
}

bool _solJsonGetString(const char* json, const char* key, char* dst, size_t cap,
                       bool* truncated) {
    const char* v = _solJsonFindValue(json, key);
    if (!v || *v != '"') return false;
    bool fit = _solJsonUnescape(v + 1, dst, cap);
    if (truncated) *truncated = !fit;
    return true;
}

// Liczba calkowita "key": 123 — false gdy brak klucza.
bool _solJsonGetInt(const char* json, const char* key, int* out) {
    const char* v = _solJsonFindValue(json, key);
    if (!v || !(isdigit((uint8_t)*v) || *v == '-')) return false;
    *out = atoi(v);
    return true;
}
static _SolBufs* _solBufs = nullptr;

_SolBufs* _solGetBufs() {
    if (!_solBufs) {
        _solBufs = (_SolBufs*)ps_malloc(sizeof(_SolBufs));
        if (!_solBufs) _solBufs = (_SolBufs*)malloc(sizeof(_SolBufs));
        if (_solBufs) Serial.printf("[SOL] bufory rozwiazania: %u B\n", (unsigned)sizeof(_SolBufs));
        else          Serial.println("[SOL] BLAD: brak pamieci na bufory rozwiazania");
    }
    return _solBufs;
}

// Znacznik konca obcietego rozwiazania (ASCII — font OLED nie ma "…").
const char* _solTruncMark() {
    return _solT("...(obcieto)", "...(truncated)", "...(gekuerzt)", "...(zkraceno)");
}

// ---------------------------------------------------------------------------
// Wyswietlanie rozwiazania (przewijane UP/DOWN, wyjscie LEFT)
// Tekst jest zawijany reczne co ~40 znakow na linie ekranu 6x10
// ---------------------------------------------------------------------------

// Rysuje linie UTF-8 (font 6x12_te przez drawUTF8 — ma polskie glyphy/greke/
// symbole) z obsluga poteg: "e^3" -> "e" + "3" malym fontem wyzej. Iteruje po
// kodpunktach UTF-8 (nie bajtach). Zwraca szerokosc w px.
// draw=false: tylko pomiar szerokosci (fw 2.3.0, zawijanie tekstu obok wzorow 2D).
// Pomiar = suma przesuniec glifow (jak drawUTF8). getUTF8Width bierze dla
// ostatniego znaku szerokosc samego ksztaltu, nie przesuniecie — liczone znak
// po znaku zanizalo szerokosc o ~1 px na znak (slowa nachodzily na siebie).
int _solU8(U8G2 &d, bool draw, int x, int y, const char* s) {
    if (draw) return d.drawUTF8(x, y, s);
    int w = 0;
    while (*s) {
        int cl;
        const uint32_t cp = _utf8Decode(s, cl);
        s += cl;
        w += u8g2_GetGlyphWidth(d.getU8g2(), (uint16_t)(cp > 0xFFFF ? '?' : cp));
    }
    return w;
}
int _solDrawMathLine(U8G2 &d, int x, int y, const char* text, bool draw) {
    int xi = x;
    int len = strlen(text);
    int i = 0;
    while (i < len) {
        if (text[i] == '^' && i + 1 < len) {
            i++; // pominij ^
            char exp[40] = "";
            int elen = 0;
            if (text[i] == '(') {
                // fw 2.3.1: nawiasy liczone parami — e^(x^(2)) to wykladnik
                // "x^(2)", a nie "x^(2" i osobne ")". Wewnetrzne ^(1|2|3) -> ¹²³
                // (font 5x7 je ma), inne ^(...) -> ^... bez nawiasow.
                i++;
                int depth = 1;
                while (i < len && elen < 34) {
                    if (text[i] == '(') depth++;
                    else if (text[i] == ')' && --depth == 0) break;
                    if (text[i] == '^' && i + 3 < len && text[i + 1] == '(' && text[i + 3] == ')' &&
                        text[i + 2] >= '1' && text[i + 2] <= '3') {
                        const char* sup = text[i + 2] == '1' ? "\xC2\xB9" : text[i + 2] == '2' ? "\xC2\xB2" : "\xC2\xB3";
                        exp[elen++] = sup[0]; exp[elen++] = sup[1];
                        i += 4;
                        continue;
                    }
                    exp[elen++] = text[i++];
                }
                if (i < len && text[i] == ')') i++;
            } else {
                // jeden kodpunkt (konwerter wstawia ^(...) dla wieloznakowych)
                int cl = _utf8Len((uint8_t)text[i]);
                for (int q = 0; q < cl && i < len && elen < 22; q++) exp[elen++] = text[i++];
            }
            exp[elen] = '\0';
            if (elen > 0) {
                d.setFont(u8g2_font_5x7_tf);
                int w = _solU8(d, draw, xi, y - 4, exp);
                xi += (w > 0 ? w : elen * 5) + 1;
            }
        } else {
            int cl;
            uint32_t cp = _utf8Decode(text + i, cl);
            char supAscii = _supToAscii(cp);
            if (supAscii) {
                // Awaryjne podniesienie literalnego superscriptu (patrz komentarz
                // przy _supToAscii) — ta sama technika co dla "^(...)".
                i += cl;
                char exp1[2] = { supAscii, '\0' };
                d.setFont(u8g2_font_5x7_tf);
                int w = _solU8(d, draw, xi, y - 4, exp1);
                xi += (w > 0 ? w : 5) + 1;
                continue;
            }
            char ch[5];
            int q = 0;
            for (; q < cl && i < len; q++) ch[q] = text[i++];
            ch[q] = '\0';
            // Litery greckie -> osobny font (u8g2_font_6x12_te ich nie ma).
            // Ten sam kodpunkt, ta sama linia bazowa — dokladnie jak w
            // tools/greek_font_test, gdzie wizualnie zweryfikowano ze tak
            // wygenerowany mix czyta sie dobrze mimo wiekszej wysokosci glifu.
            // Cyrylica (odpowiedzi po bialorusku, jezyk 6) -> 6x12_t_cyrillic:
            // ten sam font bazowy (Misc-Fixed 6x12) co 6x12_te, wiec identyczna
            // szerokosc/linia bazowa; 6x12_te nie ma bloku U+0400..04FF, a
            // 6x12_t_cyrillic nie ma Latin-ext (polskie/czeskie) — stad
            // przelaczanie per znak zamiast jednego fontu dla calego tekstu.
            d.setFont(_isGreek(cp) ? u8g2_font_unifont_t_greek
                    : _isCyrillic(cp) ? u8g2_font_6x12_t_cyrillic
                    : _isHangul(cp) ? u8g2_font_gulim11_t_korean2
                    : u8g2_font_6x12_te);
            // Symbole matematyczne spoza 6x12_te (≠ ≤ ≥ ≈ √ ∞ → ⇒ ∈ ∩ ∪ ∑ ∫ ∂ …)
            // -> t0_11_t_all (6x11, ta sama szerokosc; sprawdzone dekoderem
            // fontu, ma caly blok U+2190..22FF). Od fw 2.1.6 serwer wysyla je
            // jako Unicode — starszym zamienia na ASCII (normalizeForCalc).
            // Rzadka sylaba Hangul spoza 2350 z gulim11: t0_11 tez jej nie ma —
            // zostaje pusta pozycja (bez przesuniecia reszty linii).
            if (!_isGreek(cp) && !_isCyrillic(cp) && cp > 0xFF && cp <= 0xFFFF &&
                !u8g2_IsGlyph(d.getU8g2(), (uint16_t)cp))
                d.setFont(u8g2_font_t0_11_t_all);
            int w = _solU8(d, draw, xi, y, ch);
            xi += (w > 0 ? w : 6);
        }
    }
    return xi - x;
}

// Rysunek w rozwiazaniu (fw 2.5.0): osobna linia "@IMG <szer> <wys> <base64>".
// Serwer wysyla ja tylko na naglowek x-figures: 1. Rysuje ja solve_math2d;
// tam, gdzie rysunku nie da sie pokazac, zamiast base64 stoi podpis.
bool _solIsImgLine(const char* p, int len) {
    return len >= 5 && memcmp(p, "@IMG ", 5) == 0;
}
const char* _solImgLabel() {
    return _solT("[Rysunek]", "[Drawing]", "[Zeichnung]", "[Obrazek]");
}
bool _solHasImg(const char* s) {
    return strncmp(s, "@IMG ", 5) == 0 || strstr(s, "\n@IMG ") != nullptr;
}
void _solImgToLabels(String& s) {   // podglad historii, aplikacja w telefonie
    if (!_solHasImg(s.c_str())) return;
    String out;
    out.reserve(s.length());
    for (const char* p = s.c_str(); *p; ) {
        const char* nl = strchr(p, '\n');
        const int ln = nl ? (int)(nl - p) : (int)strlen(p);
        if (_solIsImgLine(p, ln)) out += _solImgLabel();
        else for (int i = 0; i < ln; i++) out += p[i];
        if (!nl) break;
        out += '\n';
        p = nl + 1;
    }
    s = out;
}
