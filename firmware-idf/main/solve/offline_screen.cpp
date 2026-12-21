// solve/offline_screen.cpp — menu i formularze solverow offline
// Port 1:1 z src/solve_screen.h:2314-2936 (UI solverow offline, runOfflineSolver).
#include "solve/offline_screen.h"

#include "data/history.h"
#include "hw/input.h"
#include "solve/offline_solver.h"
#include "solve/solve_common.h"
#include "ui/panic.h"
#include "ui/ui_kit.h"

#include "kalk/core.h"

#include <math.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace {

// ---------------------------------------------------------------------------
// Generyczne menu wyboru z listy (uzywane przez podmenu Offline).
// Zwraca wybrany indeks (0..count-1), albo -1 jesli uzytkownik wyszedl (LEFT).
// Rysowane tylko po zmianie.
// ---------------------------------------------------------------------------
// Kontekst (tytul naglowka) dla pol liczbowych bez wlasnego "Tytul: pole"
// (np. "b =") — ostatnio wybrana pozycja menu albo ostatni tytul pola.
static char _solNumCtx[48] = "";

static int _solListMenu(U8G2 &d, const char* title, const char* const* items, int count) {
    _solWaitRelease();
    int sel = 0;
    int scroll = 0;

    bool needRedraw = true;
    while (true) {
        if (_solTick()) needRedraw = true;
        if (panicTriggered()) return -1;

        if (needRedraw) {
            uiFitScroll(sel, count, scroll);

            d.clearBuffer();
            uiHeaderCount(d, title, true, sel, count);
            for (int row = 0; row < UI_ROWS; row++) {
                int i = scroll + row;
                if (i >= count) break;
                uiRow(d, row, i == sel, nullptr, items[i], nullptr, true);
            }
            uiScrollbar(d, scroll, count);
            d.sendBuffer();
            needRedraw = false;
        }

        if (_solBtn(BTN_UP)) {
            if (sel > 0) { sel--; needRedraw = true; }
        } else if (_solBtn(BTN_DOWN)) {
            if (sel < count - 1) { sel++; needRedraw = true; }
        } else if (_solBtn(BTN_OK)) {
            _solWaitRelease();
            snprintf(_solNumCtx, sizeof(_solNumCtx), "%s", items[sel]);
            return sel;
        } else if (_solBtn(BTN_LEFT)) {
            _solWaitRelease();
            return -1;
        }
        delay(20);
    }
}

// ---------------------------------------------------------------------------
// Dopisuje znak do bufora edycji pola liczbowego (styl _calcAppendDigit
// z calculator.h, ale na lokalnym buforze zamiast globalnego stanu _calc).
// ---------------------------------------------------------------------------
static void _numAppendChar(char* buf, size_t bufSize, bool &awaitingFirst, char c) {
    if (awaitingFirst) {
        buf[0] = (c == '.') ? '0' : c;
        buf[1] = '\0';
        if (c == '.') strcat(buf, ".");
        awaitingFirst = false;
    } else {
        size_t len = strlen(buf);
        if (c == '.' && strchr(buf, '.')) return;
        // "0" / "-0" + cyfra -> zastap zero (bez "-05")
        if (c != '.' && ((len == 1 && buf[0] == '0') || (len == 2 && buf[0] == '-' && buf[1] == '0'))) {
            buf[len - 1] = c;
            return;
        }
        if (len + 1 >= bufSize) return;
        buf[len] = c;
        buf[len + 1] = '\0';
    }
}

// ---------------------------------------------------------------------------
// Edytor pojedynczego pola liczbowego (offline solver) — wpisywanie cyfr
// bezposrednio klawiszami 0-9/./+-  (jak w trybie kalkulatora), a nie przez
// UP/DOWN inkrementacje jak w _editAiCode. C/CE kasuje biezacy wpis; na
// nietknietym polu (nic wpisane) wychodzi z calego flow (return false).
// = (KEY_EQ) zatwierdza pole i przechodzi dalej (return true).
// Rysowane po zmianie / mrugnieciu kursora (co 400 ms), nie co 15 ms.
// ---------------------------------------------------------------------------
static bool _numEditField(U8G2 &d, const char* label, double &outValue) {
    char buf[16] = "0";
    bool awaitingFirst = true;
    _solWaitRelease();

    // "Rownanie ax+b=0:   a =" -> tytul "Rownanie ax+b=0" + pole "a =".
    // Bez ':' (np. "b =") tytulem zostaje kontekst (_solNumCtx).
    char title[48];
    const char* field = label;
    const char* colon = strrchr(label, ':');
    if (colon) {
        size_t n = (size_t)(colon - label);
        if (n >= sizeof(title)) n = sizeof(title) - 1;
        memcpy(title, label, n);
        title[n] = '\0';
        field = colon + 1;
        while (*field == ' ') field++;
        snprintf(_solNumCtx, sizeof(_solNumCtx), "%s", title);
    } else {
        snprintf(title, sizeof(title), "%s", _solNumCtx);
    }

    uint32_t blink = millis();
    bool blinkOn = true;
    bool needRedraw = true;

    while (true) {
        if (_solTick()) needRedraw = true;
        if (panicTriggered()) return false;
        if (millis() - blink > 400) { blinkOn = !blinkOn; blink = millis(); needRedraw = true; }

        if (needRedraw) {
            d.clearBuffer();
            d.setFont(UI_FONT);   // _solFit mierzy w aktualnym foncie
            uiHeader(d, _solFit(d, title, 244), false);

            // Nazwa pola duzym fontem z lewej, wartosc w zaokraglonej ramce
            d.setFont(UI_FONT_BIG);
            const char* fl = field;
            int fw = d.getStrWidth(fl);
            int fy = 40;
            if (fw > 96) { d.setFont(UI_FONT); fl = _solFit(d, field, 96); fw = d.getStrWidth(fl); fy = 38; }
            d.drawStr(6, fy, fl);
            const int bx = 6 + fw + 8, by = 17, bw = 250 - bx, bh = 34;
            d.drawRFrame(bx, by, bw, bh, 3);

            d.setFont(u8g2_font_logisoso22_tn);
            int textW = d.getStrWidth(buf);
            int x = bx + bw - 8 - textW - 4;   // do prawej, miejsce na kursor
            if (x < bx + 4) x = bx + 4;
            d.drawStr(x, 45, buf);
            if (blinkOn) d.drawBox(x + textW + 3, 23, 2, 23);

            uiFooter(d, _solT("+/- znak   =: dalej   C: kasuj/wyjdz",
                              "+/- sign   =: next   C: clear/exit",
                              "+/- Vorz.  =: weiter  C: loesch/raus",
                              "+/- znam.   =: dale   C: smazat/konec"));
            d.sendBuffer();
            needRedraw = false;
        }

        char add = 0;
        if      (inputKeyConsume(KEY_0))   add = '0';
        else if (inputKeyConsume(KEY_1))   add = '1';
        else if (inputKeyConsume(KEY_2))   add = '2';
        else if (inputKeyConsume(KEY_3))   add = '3';
        else if (inputKeyConsume(KEY_4))   add = '4';
        else if (inputKeyConsume(KEY_5))   add = '5';
        else if (inputKeyConsume(KEY_6))   add = '6';
        else if (inputKeyConsume(KEY_7))   add = '7';
        else if (inputKeyConsume(KEY_8))   add = '8';
        else if (inputKeyConsume(KEY_9))   add = '9';
        else if (inputKeyConsume(KEY_DOT)) add = '.';
        if (add) {
            _numAppendChar(buf, sizeof(buf), awaitingFirst, add);
            needRedraw = true;
            continue;
        }
        if (inputKeyConsume(KEY_00))  {
            _numAppendChar(buf, sizeof(buf), awaitingFirst, '0');
            _numAppendChar(buf, sizeof(buf), awaitingFirst, '0');
            needRedraw = true;
            continue;
        }

        if (inputKeyConsume(KEY_PLUSMINUS)) {
            // Zmiana znaku w tekscie — bez przeformatowania (offlineFmtNum
            // gubil cyfry, a "Error" nie istnieje w foncie logisoso22_tn).
            size_t len = strlen(buf);
            if (buf[0] == '-') {
                memmove(buf, buf + 1, len);              // razem z NUL
            } else if (len + 1 < sizeof(buf)) {
                memmove(buf + 1, buf, len + 1);
                buf[0] = '-';
            }
            awaitingFirst = false;
            needRedraw = true;
            continue;
        }
        if (inputKeyConsume(KEY_CCE)) {
            if (awaitingFirst) { _solWaitRelease(); return false; }  // nietkniete -> wyjscie
            strcpy(buf, "0");
            awaitingFirst = true;
            needRedraw = true;
            continue;
        }
        if (inputKeyConsume(KEY_EQ)) {
            outValue = atof(buf);
            _solWaitRelease();
            return true;
        }
        delay(15);
    }
}

// ---------------------------------------------------------------------------
// Offline: rownanie liniowe ax+b=0
// Postac rownania widoczna przy kazdym polu i w wyniku (wczesniej same
// "a =", "b =" — nie bylo wiadomo, ktory wspolczynnik to ktory).
// ---------------------------------------------------------------------------
static void _solOfflineLinear(U8G2 &d) {
    double a, b;
    if (!_numEditField(d, _solT("Rownanie ax+b=0:   a =", "Linear eq. ax+b=0:   a =", "Lin. Gl. ax+b=0:   a =", "Rovnice ax+b=0: a ="), a)) return;
    if (!_numEditField(d, _solT("Rownanie ax+b=0:   b =", "Linear eq. ax+b=0:   b =", "Lin. Gl. ax+b=0:   b =", "Rovnice ax+b=0: b ="), b)) return;

    LinearResult r = offlineSolveLinear(a, b);
    char aS[24], bS[24];
    offlineFmtNum(a, aS, sizeof(aS));
    offlineFmtNum(b, bS, sizeof(bS));

    String result = String("ax+b=0\na = ") + aS + ", b = " + bS + "\n\n";
    if (r.infinite) {
        result += _solT("Nieskonczenie wiele rozwiazan", "Infinitely many solutions", "Unendlich viele Loesungen", "Nekonecne mnoho reseni");
    } else if (r.none) {
        result += _solT("Brak rozwiazan", "No solution", "Keine Loesung", "Zadne reseni");
    } else {
        char xS[24];
        offlineFmtNum(r.x, xS, sizeof(xS));
        result += String("x = ") + xS;
    }

    historySave(String("[Offline] ax+b=0 a=") + aS + " b=" + bS, result);
    _solDisplaySolution(d, result.c_str(), "OFFLINE");
}

// ---------------------------------------------------------------------------
// Offline: rownanie kwadratowe ax^2+bx+c=0
// ---------------------------------------------------------------------------
static void _solOfflineQuadratic(U8G2 &d) {
    double a, b, c;
    if (!_numEditField(d, _solT("Rown. ax^2+bx+c=0:   a =", "Quadr. ax^2+bx+c=0:   a =", "Quadr. ax^2+bx+c=0:   a =", "Kvadr. ax^2+bx+c=0: a ="), a)) return;
    if (!_numEditField(d, _solT("Rown. ax^2+bx+c=0:   b =", "Quadr. ax^2+bx+c=0:   b =", "Quadr. ax^2+bx+c=0:   b =", "Kvadr. ax^2+bx+c=0: b ="), b)) return;
    if (!_numEditField(d, _solT("Rown. ax^2+bx+c=0:   c =", "Quadr. ax^2+bx+c=0:   c =", "Quadr. ax^2+bx+c=0:   c =", "Kvadr. ax^2+bx+c=0: c ="), c)) return;

    QuadraticResult r = offlineSolveQuadratic(a, b, c);
    char aS[24], bS[24], cS[24];
    offlineFmtNum(a, aS, sizeof(aS));
    offlineFmtNum(b, bS, sizeof(bS));
    offlineFmtNum(c, cS, sizeof(cS));

    String result = String("ax^2+bx+c=0\na=") + aS + " b=" + bS + " c=" + cS + "\n\n";

    if (r.usedLinear) {
        result += _solT("a=0 -> rownanie liniowe\n", "a=0 -> linear equation\n", "a=0 -> lineare Gleichung\n", "a=0 -> linearni rovnice\n");
        if (r.linear.infinite) {
            result += _solT("Nieskonczenie wiele rozwiazan", "Infinitely many solutions", "Unendlich viele Loesungen", "Nekonecne mnoho reseni");
        } else if (r.linear.none) {
            result += _solT("Brak rozwiazan", "No solution", "Keine Loesung", "Zadne reseni");
        } else {
            char xS[24];
            offlineFmtNum(r.linear.x, xS, sizeof(xS));
            result += String("x = ") + xS;
        }
    } else {
        char dS[24];
        offlineFmtNum(r.delta, dS, sizeof(dS));
        result += String("\\Delta = ") + dS + "\n";
        if (r.realRoots == 2) {
            char x1S[24], x2S[24];
            offlineFmtNum(r.x1, x1S, sizeof(x1S));
            offlineFmtNum(r.x2, x2S, sizeof(x2S));
            result += String("x_1 = ") + x1S + "\n" + "x_2 = " + x2S;
        } else if (r.realRoots == 1) {
            char xS[24];
            offlineFmtNum(r.x1, xS, sizeof(xS));
            result += String(_solT("x (podwojny) = ", "x (double) = ", "x (doppelt) = ", "x (dvojnasobny) = ")) + xS;
        } else {
            char reS[24], imS[24];
            offlineFmtNum(r.reP, reS, sizeof(reS));
            offlineFmtNum(fabs(r.imP), imS, sizeof(imS));
            result += _solT("Brak pierwiastkow rzeczywistych\n", "No real roots\n", "Keine reellen Nullstellen\n", "Zadne realne koreny\n");
            result += String("x = ") + reS + " \\pm " + imS + "i";
        }
    }

    historySave(String("[Offline] ax^2+bx+c=0 a=") + aS + " b=" + bS + " c=" + cS, result);
    _solDisplaySolution(d, result.c_str(), "OFFLINE");
}

// ---------------------------------------------------------------------------
// Offline: uklad 2 rownan liniowych (metoda Cramera)
//   a1x + b1y = c1
//   a2x + b2y = c2
// ---------------------------------------------------------------------------
static void _solOfflineSystem(U8G2 &d) {
    double a1, b1, c1, a2, b2, c2;
    if (!_numEditField(d, _solT("Rown.1 a1x+b1y=c1:   a1 =", "Eq.1 a1x+b1y=c1:   a1 =", "Gl.1 a1x+b1y=c1:   a1 =", "Rov.1 a1x+b1y=c1: a1 ="), a1)) return;
    if (!_numEditField(d, _solT("Rown.1 a1x+b1y=c1:   b1 =", "Eq.1 a1x+b1y=c1:   b1 =", "Gl.1 a1x+b1y=c1:   b1 =", "Rov.1 a1x+b1y=c1: b1 ="), b1)) return;
    if (!_numEditField(d, _solT("Rown.1 a1x+b1y=c1:   c1 =", "Eq.1 a1x+b1y=c1:   c1 =", "Gl.1 a1x+b1y=c1:   c1 =", "Rov.1 a1x+b1y=c1: c1 ="), c1)) return;
    if (!_numEditField(d, _solT("Rown.2 a2x+b2y=c2:   a2 =", "Eq.2 a2x+b2y=c2:   a2 =", "Gl.2 a2x+b2y=c2:   a2 =", "Rov.2 a2x+b2y=c2: a2 ="), a2)) return;
    if (!_numEditField(d, _solT("Rown.2 a2x+b2y=c2:   b2 =", "Eq.2 a2x+b2y=c2:   b2 =", "Gl.2 a2x+b2y=c2:   b2 =", "Rov.2 a2x+b2y=c2: b2 ="), b2)) return;
    if (!_numEditField(d, _solT("Rown.2 a2x+b2y=c2:   c2 =", "Eq.2 a2x+b2y=c2:   c2 =", "Gl.2 a2x+b2y=c2:   c2 =", "Rov.2 a2x+b2y=c2: c2 ="), c2)) return;

    System2x2Result r = offlineSolveSystem2x2(a1, b1, c1, a2, b2, c2);
    char eq[160];
    snprintf(eq, sizeof(eq), "a1x+b1y=c1, a2x+b2y=c2\na1=%.6g b1=%.6g c1=%.6g\na2=%.6g b2=%.6g c2=%.6g\n\n",
             a1, b1, c1, a2, b2, c2);
    String result = eq;
    if (r.infinite) {
        result += _solT("Nieskonczenie wiele rozwiazan", "Infinitely many solutions", "Unendlich viele Loesungen", "Nekonecne mnoho reseni");
    } else if (r.none) {
        result += _solT("Uklad sprzeczny (brak rozwiazan)", "Inconsistent system (no solution)", "Widerspruechliches System (keine Loesung)", "Soustava je sporna (bez reseni)");
    } else {
        char xS[24], yS[24];
        offlineFmtNum(r.x, xS, sizeof(xS));
        offlineFmtNum(r.y, yS, sizeof(yS));
        result += String("x = ") + xS + "\ny = " + yS;
    }

    char hq[96];
    snprintf(hq, sizeof(hq), "a1=%.4g b1=%.4g c1=%.4g / a2=%.4g b2=%.4g c2=%.4g", a1, b1, c1, a2, b2, c2);
    historySave(String("[Offline] ") + hq, result);
    _solDisplaySolution(d, result.c_str(), "OFFLINE");
}

// ---------------------------------------------------------------------------
// Offline: procenty i proporcje (podmenu 2 pozycji)
// ---------------------------------------------------------------------------
static void _solOfflinePercent(U8G2 &d) {
    const char* items[2] = {
        _solT("X% z Y", "X% of Y", "X% von Y", "X% z Y"),
        _solT("Proporcja a:b=c:x", "Proportion a:b=c:x", "Verhaeltnis a:b=c:x", "Pomer a:b=c:x"),
    };
    int sel = _solListMenu(d, _solLabel(_solT("=== Procenty ===", "=== Percentages ===", "=== Prozente ===", "=== Procenta ===")), items, 2);
    if (sel < 0) return;

    if (sel == 0) {
        double pct, base;
        if (!_numEditField(d, _solT("X% z Y:   X (%) =", "X% of Y:   X (%) =", "X% von Y:   X (%) =", "X% z Y: X (%) ="), pct)) return;
        if (!_numEditField(d, _solT("X% z Y:   Y =", "X% of Y:   Y =", "X% von Y:   Y =", "X% z Y: Y ="), base)) return;
        double v = offlinePercentOf(pct, base);
        char pS[24], bS[24], vS[24];
        offlineFmtNum(pct, pS, sizeof(pS));
        offlineFmtNum(base, bS, sizeof(bS));
        offlineFmtNum(v, vS, sizeof(vS));
        const char* of = _solT("% z ", "% of ", "% von ", "% z ");   // wczesniej "% z" na sztywno (PL)
        String result = String(pS) + of + bS + " = " + vS;
        historySave(String("[Offline] ") + pS + of + bS, result);
        _solDisplaySolution(d, result.c_str(), "OFFLINE");
    } else {
        double a, b, c;
        if (!_numEditField(d, "a:b=c:x:   a =", a)) return;
        if (!_numEditField(d, "a:b=c:x:   b =", b)) return;
        if (!_numEditField(d, "a:b=c:x:   c =", c)) return;
        double x = offlineProportion(a, b, c);
        char aS[24], bS[24], cS[24], xS[24];
        offlineFmtNum(a, aS, sizeof(aS));
        offlineFmtNum(b, bS, sizeof(bS));
        offlineFmtNum(c, cS, sizeof(cS));
        offlineFmtNum(x, xS, sizeof(xS));
        String result = String(aS) + ":" + bS + " = " + cS + ":x\n\nx = " + xS;
        historySave(String("[Offline] ") + aS + ":" + bS + "=" + cS + ":x", result);
        _solDisplaySolution(d, result.c_str(), "OFFLINE");
    }
}

// ---------------------------------------------------------------------------
// Offline: pochodna wielomianu (stopien 2 lub 3)
// ---------------------------------------------------------------------------
static void _solOfflineDerivative(U8G2 &d) {
    const char* items[2] = {
        _solT("Stopien 2 (ax^2+bx+c)", "Degree 2 (ax^2+bx+c)", "Grad 2 (ax^2+bx+c)", "Stupen 2 (ax^2+bx+c)"),
        _solT("Stopien 3 (ax^3+bx^2+cx+d)", "Degree 3 (ax^3+bx^2+cx+d)", "Grad 3 (ax^3+bx^2+cx+d)", "Stupen 3 (ax^3+bx^2+cx+d)"),
    };
    int sel = _solListMenu(d, _solLabel(_solT("=== Pochodna ===", "=== Derivative ===", "=== Ableitung ===", "=== Derivace ===")), items, 2);
    if (sel < 0) return;

    int degree = (sel == 0) ? 2 : 3;
    double coeffs[4] = {0, 0, 0, 0};   // coeffs[0]=wyraz wolny ... coeffs[degree]=najwyzsza potega
    const char* labelsHi[4] = {"a =", "b =", "c =", "d ="};   // od najwyzszej potegi w dol

    for (int i = degree; i >= 0; i--) {
        if (!_numEditField(d, labelsHi[degree - i], coeffs[i])) return;
    }

    double deriv[4] = {0, 0, 0, 0};
    int dDeg = offlinePolyDerivative(coeffs, degree, deriv);

    String fx = "f(x) = ";
    for (int i = degree; i >= 0; i--) {
        char cS[24];
        offlineFmtNum(coeffs[i], cS, sizeof(cS));
        if (i < degree && coeffs[i] >= 0) fx += "+";
        fx += cS;
        if (i > 0) { fx += "x"; if (i > 1) { fx += "^"; fx += String(i); } }
    }

    String fpx = "f'(x) = ";
    if (dDeg >= 0) {
        for (int i = dDeg; i >= 0; i--) {
            char cS[24];
            offlineFmtNum(deriv[i], cS, sizeof(cS));
            if (i < dDeg && deriv[i] >= 0) fpx += "+";
            fpx += cS;
            if (i > 0) { fpx += "x"; if (i > 1) { fpx += "^"; fpx += String(i); } }
        }
    } else {
        fpx += "0";
    }

    String result = fx + "\n\n" + fpx;
    historySave(String("[Offline] ") + fx, result);
    _solDisplaySolution(d, result.c_str(), "OFFLINE");
}

// ---------------------------------------------------------------------------
// Offline: punkty na plaszczyznie — odleglosc |AB| + srodek odcinka
// ---------------------------------------------------------------------------
static void _solOfflinePoints(U8G2 &d) {
    double x1, y1, x2, y2;
    if (!_numEditField(d, _solT("Punkt A: x1 =", "Point A: x1 =", "Punkt A: x1 =", "Bod A: x1 ="), x1)) return;
    if (!_numEditField(d, "y1 =", y1)) return;
    if (!_numEditField(d, _solT("Punkt B: x2 =", "Point B: x2 =", "Punkt B: x2 =", "Bod B: x2 ="), x2)) return;
    if (!_numEditField(d, "y2 =", y2)) return;

    PointsResult r = offlinePointsCalc(x1, y1, x2, y2);
    char x1S[24], y1S[24], x2S[24], y2S[24], dS[24], mxS[24], myS[24];
    offlineFmtNum(x1, x1S, sizeof(x1S));
    offlineFmtNum(y1, y1S, sizeof(y1S));
    offlineFmtNum(x2, x2S, sizeof(x2S));
    offlineFmtNum(y2, y2S, sizeof(y2S));
    offlineFmtNum(r.distance, dS, sizeof(dS));
    offlineFmtNum(r.midX, mxS, sizeof(mxS));
    offlineFmtNum(r.midY, myS, sizeof(myS));

    String result = String("|AB| = ") + dS + "\n" +
                     _solT("Srodek S = (", "Midpoint S = (", "Mittelpunkt S = (", "Stred S = (") + mxS + ", " + myS + ")";

    historySave(String("[Offline] A(") + x1S + "," + y1S + ") B(" + x2S + "," + y2S + ")", result);
    _solDisplaySolution(d, result.c_str(), "OFFLINE");
}

// ---------------------------------------------------------------------------
// Offline: twierdzenie Pitagorasa (podmenu 2 pozycji)
// ---------------------------------------------------------------------------
static void _solOfflinePythagoras(U8G2 &d) {
    const char* items[2] = {
        _solT("Znam obie przyprostokatne", "Know both legs", "Kenne beide Katheten", "Znam obe odvesny"),
        _solT("Znam przeciwprost.+bok", "Know hypotenuse+leg", "Kenne Hypotenuse+Kathete", "Znam preponu+odvesnu"),
    };
    int sel = _solListMenu(d, _solLabel(_solT("=== Pitagoras ===", "=== Pythagoras ===", "=== Pythagoras ===", "=== Pythagoras ===")), items, 2);
    if (sel < 0) return;

    if (sel == 0) {
        double a, b;
        if (!_numEditField(d, _solT("Przyprost.: a =", "Leg: a =", "Kathete: a =", "Odvesna: a ="), a)) return;
        if (!_numEditField(d, "b =", b)) return;
        PythagorasResult r = offlinePythagorasHypotenuse(a, b);
        char aS[24], bS[24], cS[24];
        offlineFmtNum(a, aS, sizeof(aS));
        offlineFmtNum(b, bS, sizeof(bS));
        offlineFmtNum(r.result, cS, sizeof(cS));
        String result = String("a=") + aS + " b=" + bS + "\n\nc = " + cS;
        historySave(String("[Offline] Pitagoras a=") + aS + " b=" + bS, result);
        _solDisplaySolution(d, result.c_str(), "OFFLINE");
    } else {
        double c, a;
        if (!_numEditField(d, _solT("Przeciwprost.: c =", "Hypotenuse: c =", "Hypotenuse: c =", "Prepona: c ="), c)) return;
        if (!_numEditField(d, _solT("Przyprost.: a =", "Leg: a =", "Kathete: a =", "Odvesna: a ="), a)) return;
        PythagorasResult r = offlinePythagorasLeg(c, a);
        char cS[24], aS[24];
        offlineFmtNum(c, cS, sizeof(cS));
        offlineFmtNum(a, aS, sizeof(aS));
        String result;
        if (!r.valid) {
            result = _solT("Blad: c musi byc dluzsze niz a", "Error: c must be longer than a", "Fehler: c muss laenger als a sein", "Chyba: c musi byt delsi nez a");
        } else {
            char bS[24];
            offlineFmtNum(r.result, bS, sizeof(bS));
            result = String("c=") + cS + " a=" + aS + "\n\nb = " + bS;
        }
        historySave(String("[Offline] Pitagoras c=") + cS + " a=" + aS, result);
        _solDisplaySolution(d, result.c_str(), "OFFLINE");
    }
}

// ---------------------------------------------------------------------------
// Offline: ciagi arytmetyczne i geometryczne (podmenu 2 pozycji)
// ---------------------------------------------------------------------------
static void _solOfflineSequence(U8G2 &d) {
    const char* items[2] = {
        _solT("Arytmetyczny", "Arithmetic", "Arithmetisch", "Aritmeticka"),
        _solT("Geometryczny", "Geometric", "Geometrisch", "Geometricka"),
    };
    int sel = _solListMenu(d, _solLabel(_solT("=== Ciagi ===", "=== Sequences ===", "=== Folgen ===", "=== Posloupnosti ===")), items, 2);
    if (sel < 0) return;

    double a1, diffOrRatio, nD;
    if (!_numEditField(d, "a1 =", a1)) return;
    if (!_numEditField(d, sel == 0 ? "r =" : "q =", diffOrRatio)) return;
    if (!_numEditField(d, "n =", nD)) return;
    int n = (int)(nD >= 0 ? nD + 0.5 : nD - 0.5);
    if (n < 1) n = 1;

    SequenceResult res = (sel == 0)
        ? offlineArithmeticSeq(a1, diffOrRatio, n)
        : offlineGeometricSeq(a1, diffOrRatio, n);

    char a1S[24], drS[24], anS[24], snS[24];
    offlineFmtNum(a1, a1S, sizeof(a1S));
    offlineFmtNum(diffOrRatio, drS, sizeof(drS));
    offlineFmtNum(res.nthTerm, anS, sizeof(anS));
    offlineFmtNum(res.sumN, snS, sizeof(snS));

    String result = String("a_") + n + " = " + anS + "\n" + "S_" + n + " = " + snS;
    historySave(String("[Offline] a1=") + a1S + (sel == 0 ? " r=" : " q=") + drS + " n=" + n, result);
    _solDisplaySolution(d, result.c_str(), "OFFLINE");
}

// ---------------------------------------------------------------------------
// Offline: pola i obwody podstawowych figur (podmenu 4 pozycji)
// ---------------------------------------------------------------------------
static void _solOfflineArea(U8G2 &d) {
    const char* items[4] = {
        _solT("Prostokat", "Rectangle", "Rechteck", "Obdelnik"),
        _solT("Trojkat (3 boki)", "Triangle (3 sides)", "Dreieck (3 Seiten)", "Trojuhelnik (3 strany)"),
        _solT("Kolo", "Circle", "Kreis", "Kruh"),
        _solT("Trapez", "Trapezoid", "Trapez", "Lichobeznik"),
    };
    int sel = _solListMenu(d, _solLabel(_solT("=== Pola i obwody ===", "=== Areas ===", "=== Flaechen ===", "=== Obsahy a obvody ===")), items, 4);
    if (sel < 0) return;

    String result, histLabel;

    if (sel == 0) {
        double a, b;
        if (!_numEditField(d, _solT("Prostokat: a =", "Rectangle: a =", "Rechteck: a =", "Obdelnik: a ="), a)) return;
        if (!_numEditField(d, "b =", b)) return;
        AreaResult r = offlineRectangle(a, b);
        char aS[24], bS[24], pS[24], oS[24];
        offlineFmtNum(a, aS, sizeof(aS));
        offlineFmtNum(b, bS, sizeof(bS));
        offlineFmtNum(r.area, pS, sizeof(pS));
        offlineFmtNum(r.perimeter, oS, sizeof(oS));
        result = String(_solT("Pole = ", "Area = ", "Flaeche = ", "Obsah = ")) + pS + "\n" +
                 _solT("Obwod = ", "Perimeter = ", "Umfang = ", "Obvod = ") + oS;
        histLabel = String(_solT("Prostokat", "Rectangle", "Rechteck", "Obdelnik")) + " a=" + aS + " b=" + bS;
    } else if (sel == 1) {
        double a, b, c;
        if (!_numEditField(d, _solT("Trojkat: a =", "Triangle: a =", "Dreieck: a =", "Trojuhelnik: a ="), a)) return;
        if (!_numEditField(d, "b =", b)) return;
        if (!_numEditField(d, "c =", c)) return;
        AreaResult r = offlineTriangleHeron(a, b, c);
        char aS[24], bS[24], cS[24];
        offlineFmtNum(a, aS, sizeof(aS));
        offlineFmtNum(b, bS, sizeof(bS));
        offlineFmtNum(c, cS, sizeof(cS));
        if (!r.valid) {
            result = _solT("Blad: takie boki nie tworza trojkata", "Error: these sides don't form a triangle", "Fehler: diese Seiten bilden kein Dreieck", "Chyba: tyto strany netvori trojuhelnik");
        } else {
            char pS[24], oS[24];
            offlineFmtNum(r.area, pS, sizeof(pS));
            offlineFmtNum(r.perimeter, oS, sizeof(oS));
            result = String(_solT("Pole = ", "Area = ", "Flaeche = ", "Obsah = ")) + pS + "\n" +
                     _solT("Obwod = ", "Perimeter = ", "Umfang = ", "Obvod = ") + oS;
        }
        histLabel = String(_solT("Trojkat", "Triangle", "Dreieck", "Trojuhelnik")) + " a=" + aS + " b=" + bS + " c=" + cS;
    } else if (sel == 2) {
        double rad;
        if (!_numEditField(d, _solT("Kolo: r =", "Circle: r =", "Kreis: r =", "Kruh: r ="), rad)) return;
        AreaResult r = offlineCircle(rad);
        char rS[24], pS[24], oS[24];
        offlineFmtNum(rad, rS, sizeof(rS));
        offlineFmtNum(r.area, pS, sizeof(pS));
        offlineFmtNum(r.perimeter, oS, sizeof(oS));
        result = String(_solT("Pole = ", "Area = ", "Flaeche = ", "Obsah = ")) + pS + "\n" +
                 _solT("Obwod = ", "Perimeter = ", "Umfang = ", "Obvod = ") + oS;
        histLabel = String(_solT("Kolo", "Circle", "Kreis", "Kruh")) + " r=" + rS;
    } else {
        double a, b, h;
        if (!_numEditField(d, _solT("Trapez: a =", "Trapezoid: a =", "Trapez: a =", "Lichobeznik: a ="), a)) return;
        if (!_numEditField(d, "b =", b)) return;
        if (!_numEditField(d, "h =", h)) return;
        AreaResult r = offlineTrapezoid(a, b, h);
        char aS[24], bS[24], hS[24], pS[24];
        offlineFmtNum(a, aS, sizeof(aS));
        offlineFmtNum(b, bS, sizeof(bS));
        offlineFmtNum(h, hS, sizeof(hS));
        offlineFmtNum(r.area, pS, sizeof(pS));
        result = String(_solT("Pole = ", "Area = ", "Flaeche = ", "Obsah = ")) + pS + "\n" +
                 _solT("(obwod wymaga dlugosci ramion)", "(perimeter needs leg lengths)", "(Umfang braucht Schenkellaengen)", "(obvod vyzaduje delky ramen)");
        histLabel = String(_solT("Trapez", "Trapezoid", "Trapez", "Lichobeznik")) + " a=" + aS + " b=" + bS + " h=" + hS;
    }

    historySave(String("[Offline] ") + histLabel, result);
    _solDisplaySolution(d, result.c_str(), "OFFLINE");
}

}  // namespace

// ---------------------------------------------------------------------------
// Offline — dispatcher: menu 9 narzedzi, wraca do siebie po kazdym policzeniu
// ---------------------------------------------------------------------------
void runOfflineSolver(U8G2 &d) {
    const char* items[9] = {
        _solT("Rownanie liniowe", "Linear equation", "Lineare Gleichung", "Linearni rovnice"),
        _solT("Rownanie kwadratowe", "Quadratic equation", "Quadratische Gleichung", "Kvadraticka rovnice"),
        _solT("Uklad 2 rownan", "2-eq. system", "2er-Gleichungssystem", "Soustava 2 rovnic"),
        _solT("Procenty / proporcje", "Percentages / proportions", "Prozente / Verhaeltnisse", "Procenta / pomery"),
        _solT("Pochodna wielomianu", "Polynomial derivative", "Polynom-Ableitung", "Derivace polynomu"),
        _solT("Punkty na plaszczyznie", "Points on a plane", "Punkte in der Ebene", "Body v rovine"),
        _solT("Twierdzenie Pitagorasa", "Pythagorean theorem", "Satz des Pythagoras", "Pythagorova veta"),
        _solT("Ciagi (arytm./geom.)", "Sequences (arith./geom.)", "Folgen (arith./geom.)", "Posloupnosti (arit./geom.)"),
        _solT("Pola i obwody figur", "Areas and perimeters", "Flaechen und Umfaenge", "Obsahy a obvody utvaru"),
    };
    while (true) {
        if (panicTriggered()) return;
        int sel = _solListMenu(d, _solLabel(_solT("=== Offline ===", "=== Offline ===", "=== Offline ===", "=== Offline ===")), items, 9);
        if (sel < 0) return;   // wyjscie do _solModeSelect

        switch (sel) {
            case 0: _solOfflineLinear(d);     break;
            case 1: _solOfflineQuadratic(d);  break;
            case 2: _solOfflineSystem(d);     break;
            case 3: _solOfflinePercent(d);    break;
            case 4: _solOfflineDerivative(d); break;
            case 5: _solOfflinePoints(d);     break;
            case 6: _solOfflinePythagoras(d); break;
            case 7: _solOfflineSequence(d);   break;
            case 8: _solOfflineArea(d);       break;
        }
    }
}
