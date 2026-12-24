#pragma once
// ========================================================================
// solve/solve_common.h — wewnetrzne API pakietu solve: bufory, UTF-8/LaTeX, JSON, przyciski, rysowanie bledow
// Zrodlo: src/solve_screen.h:44-855 (wspolne helpery solve)  |  Grupa portu: G3
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"
#include "kalk/display.h"

#define _SOL_TEXT_MAX        2048   // max znakow zadania (input)

// Serwer daje modelowi do 18k tokenow odpowiedzi (~60-70 KB tekstu) — bufory
// w PSRAM (_SolBufs), wiec rozmiar nie obciaza wewnetrznego SRAM.
#define _SOL_SOLUTION_MAX    98304  // max bajtow odpowiedzi AI (96 KB, PSRAM)
#define _SOL_BODY_MAX        (_SOL_SOLUTION_MAX + 16384)  // surowy JSON (escape \n \" itd.)
// Czekanie na NAGLOWKI odpowiedzi (max HTTPClient, uint16). Od fw 2.1.4 serwer
// (x-resp-stream: 1) odsyla naglowki po ~3 s i co 10 s spacje, a tresc gdy AI
// skonczy — dlugie generowanie nie wpada juz w ten limit.
#define _SOL_HTTP_TIMEOUT_MS 65000
// Odbior tresci odpowiedzi: calkowity limit (serwer: timeout AI 240 s).
#define _SOL_BODY_TOTAL_MS   300000UL

// Wspolny debounce przyciskow solve (definicja w solve_common.cpp).

// (src/solve_screen.h:109)
extern unsigned long _solLastPress;

// UTF-8 -> ASCII dla fontow 6x10/5x7 (drawStr — nie maja diakrytykow ani
// cyrylicy): podglad historii, komunikaty bledow. Wspolna tabela z notatkami
// (kalk_translit.h): PL/DE/CS/SK/LT/ES/PT/FR/IT + cyrylica (BE) -> lacinka,
// typografia, symbole matematyczne; nieznany znak -> "?".
// Sygnatura jak _testsTitleToAscii w tests.h.
String _solUtf8ToAscii(String s);

bool _solBtn(int pin);

// Czeka na puszczenie klawiszy nawigacji — max 2 s (zablokowany/zwarty
// klawisz membrany nie moze zawiesic ekranu na zawsze).
void _solWaitRelease();

// Wspolny "tick" petli UI w tym pliku: skan klawiatury + panic key +
// auto-sleep, jak w reszcie UI. Wczesniej czesc petli sprawdzala tylko
// panicTriggered(), a samo wykrywanie klawisza panic (panicCheck) siedzi
// w powerCheckSleep() — wiec panic i sen tam nie dzialaly.
// Zwraca true, gdy urzadzenie wlasnie sie obudzilo: wolajacy przerysowuje
// ekran (klawisz budzacy polyka input.h — nie wywola akcji).
// NIE wolac przy wlaczonej kamerze (light sleep z esp_camera niesprawdzony).
bool _solTick();

// 0=PL, 1=EN, 2=DE, 3=CS (czeski bez diakrytykow); brak cs -> EN
const char* _solT(const char* pl, const char* en, const char* de, const char* cs = nullptr);

inline constexpr uint8_t _SOL_ICO_TEXT[8] = {0xFF, 0x99, 0x18, 0x18, 0x18, 0x18, 0x3C, 0x00};  // "T" = tekst
inline constexpr uint8_t _SOL_ICO_CALC[8] = {0x7F, 0x41, 0x7F, 0x55, 0x7F, 0x55, 0x7F, 0x00};  // kalkulator = offline

// Etykieta do naglowka/wiersza z istniejacego tekstu (te same klucze
// tlumaczen co dawniej): "[1] Zdjecie" -> "Zdjecie", "=== Ciagi ===" ->
// "Ciagi", "! Blad !" -> "Blad". Zwraca s, wskaznik w s albo jeden z dwoch
// rotowanych buforow statycznych (wystarczy na tytul + 1 tekst naraz).
const char* _solLabel(const char* s);

// Tekst przyciety ".." do maxW px w AKTUALNYM foncie (3 rotowane bufory).
const char* _solFit(U8G2 &d, const char* s, int maxW);

const char* _solTitleSolve();

const char* _solTitleCamera();

// Ekran komunikatu: naglowek, do 3 linii wysrodkowanych w pionie i poziomie
// (ikona przed pierwsza), opcjonalna stopka. smallMask: bit i = linia i
// malym fontem (5x7). Linia za szeroka na 6x10 przechodzi na 5x7, a gdy i to
// za malo — ucinana "..". Tylko rysuje (sendBuffer robi wolajacy).
void _solDrawNotice(U8G2 &d, const char* title, bool back, const uint8_t* icon,
                           const char* l1, const char* l2, const char* l3,
                           const char* footL = nullptr, const char* footR = nullptr,
                           uint8_t smallMask = 0x04);

// ---------------------------------------------------------------------------
// Pomocnik: ekran "trwa..." — naglowek, ikona + komunikat, kropki uiSpinner
// (animowane wg millis() — wolajacy odswieza co ~150 ms). frame zostal dla
// zgodnosci wywolan. title == nullptr -> "Rozwiaz zadanie".
// ---------------------------------------------------------------------------
void _solDrawLoading(U8G2 &d, const char* msg, int frame, const uint8_t* icon = nullptr,
                            const char* title = nullptr, const char* foot = nullptr);

// ---------------------------------------------------------------------------
// Pomocnik: ekran bledu. line3 (opcjonalna, mniejszy font) — np. co sie
// stalo z zadaniem (w kolejce / utracone). Wyjscie: OK, <, C/CE, panic;
// auto-sleep dziala (wczesniej petla czekala tylko na OK/<).
// ---------------------------------------------------------------------------
void _solDrawError(U8G2 &d, const char* line1, const char* line2, const char* line3 = nullptr);

// Pomocnik: krotki komunikat informacyjny (OK / < / C/CE albo ms).
// title == nullptr -> "Rozwiaz zadanie"; icon przed pierwsza linia.
void _solShowInfo(U8G2 &d, const char* l1, const char* l2, const char* l3, uint32_t ms,
                         const char* title = nullptr, const uint8_t* icon = nullptr);

// Dlugosc znaku UTF-8 wg bajtu wiodacego.
int _utf8Len(uint8_t b);

// Kodpunkt Unicode + dlugosc w bajtach (do wykrywania bloku greckiego).
uint32_t _utf8Decode(const char* s, int& len);

bool _isGreek(uint32_t cp);

bool _isCyrillic(uint32_t cp);

// Sylaby Hangul (odpowiedzi po koreansku, jezyk 11) -> u8g2_font_gulim11_t_korean2
// (11x11, 2350 najczestszych sylab KS X 1001 — pokrywa zwykly tekst). Glif ma
// ~12 px szerokosci = 2 kolumny zwyklego fontu 6 px (zawijanie linii).
bool _isHangul(uint32_t cp);

// Znajduje koniec klamry. s wskazuje ZA '{'. Zwraca dlugosc zawartosci (do
// pasujacego '}'), z obsluga zagniezdzen.
int _solBraceSpan(const char* s, int n);

// Rekurencyjny emiter: przetwarza span [s, s+n) LaTeX -> UTF-8 do dst.
void _solLatexEmit(const char* s, int n, char* dst, int& di, int cap);

// Sygnatura jak stary _solFormatMath (zachowane wywolania).
void _solFormatMath(const char* src, char* dst, int dstSize);

// ---------------------------------------------------------------------------
// JSON bez ArduinoJson (jak w innych modulach), ale z kompletna obsluga
// stringow: escapowanie tresci zadania w body + dekodowanie odpowiedzi.
// ---------------------------------------------------------------------------
// Dopisuje s do out jako zawartosc stringu JSON (bez cudzyslowow). Znaki
// kontrolne -> \n \r \t albo \u00XX (wczesniej surowy tab/CR psul JSON).
void _solJsonEscapeAppend(String& out, const char* s);

// Dekoduje string JSON. src = PIERWSZY znak tresci (za otwierajacym '"').
// Koniec na pierwszym NIEzescapowanym '"' — sekwencje sa zjadane po kolei,
// wiec `\\"` poprawnie konczy string (stary parser patrzyl tylko na
// poprzedni bajt i przy `\\"` czytal dalej). Obsluga: \" \\ \/ \n \t (->
// spacja) \r \b \f (pomijane), \uXXXX z parami surogatow -> UTF-8 (ten sam
// tor co surowe UTF-8 z serwera: fonty OLED / _solUtf8ToAscii; NUL
// i niesparowane surogaty -> '?', znaki kontrolne -> spacja).
// Wynik w dst (max cap-1 bajtow + NUL), bez urwanego znaku wielobajtowego.
// Zwraca false, gdy tresc obcieto do cap.
bool _solJsonUnescape(const char* src, char* dst, size_t cap);

bool _solJsonGetString(const char* json, const char* key, char* dst, size_t cap,
                              bool* truncated = nullptr);

// Liczba calkowita "key": 123 — false gdy brak klucza.
bool _solJsonGetInt(const char* json, const char* key, int* out);

#define _SOL_CONV_MAX     (_SOL_SOLUTION_MAX + 8192)   // LaTeX -> UTF-8 bywa nieco dluzsze
#define _SOL_LINES_MAX    4000  // linii ekranu (~96 KB / ~30 B na linie)
#define _SOL_LINE_LEN     160   // bajty/linie (UTF-8: polskie znaki i symbole 2-3 B)
#define _SOL_MARK_ROOM    48    // zapas na znacznik obciecia

struct _SolBufs {
    char     body[_SOL_BODY_MAX + 1];                    // surowa odpowiedz HTTP (JSON)
    char     resp[_SOL_SOLUTION_MAX + _SOL_MARK_ROOM];   // rozwiazanie z odpowiedzi serwera
    char     conv[_SOL_CONV_MAX + _SOL_MARK_ROOM];       // po konwersji LaTeX -> UTF-8
    uint32_t lineStart[_SOL_LINES_MAX];                  // offset linii w conv (> 64 KB)
    uint8_t  lineLen[_SOL_LINES_MAX];                    // dlugosc linii w bajtach
};

_SolBufs* _solGetBufs();

const char* _solTruncMark();

int _solU8(U8G2 &d, bool draw, int x, int y, const char* s);

int _solDrawMathLine(U8G2 &d, int x, int y, const char* text, bool draw = true);

// Czas bez auto-sleep przy czytaniu rozwiazania.
// Rysunek w rozwiazaniu: linia "@IMG <szer> <wys> <base64 XBM>" (fw 3.1.0).
bool _solIsImgLine(const char* p, int len);
const char* _solImgLabel();
bool _solHasImg(const char* s);
void _solImgToLabels(String& s);

#define _SOL_READ_SLEEP_MS  (10UL * 60UL * 1000UL)

// Przegladarka rozwiazania (linia po linii; z "$" -> solve_math2d). Implementacja:
// solve/solve_screen.cpp. Uzywana tez przez offline_screen i solve_math2d.

void _solDisplaySolution(U8G2 &d, const char* solution, const char* headerLabel = "AI", int startLine = 0);
