#pragma once
// ========================================================================
// solve/offline_solver.h — lokalne solvery (bez WiFi) — czysta matematyka
// Zrodlo: src/offline_solver.h  |  Grupa portu: G4
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include <cstddef>

struct LinearResult {
    bool infinite;   // a==0 && b==0
    bool none;       // a==0 && b!=0
    double x;
};

struct QuadraticResult {
    bool usedLinear;   // a==0 -> policzono jako liniowe (bx+c=0)
    LinearResult linear;
    int realRoots;     // 0 (zespolone), 1 (podwojny), 2
    double delta;
    double x1, x2;     // wazne gdy realRoots >= 1
    double reP, imP;    // czesc rzeczywista/urojona gdy realRoots == 0
};

struct System2x2Result {
    bool none;
    bool infinite;
    double x, y;
};

// --- Punkty na plaszczyznie: odleglosc |AB| + srodek odcinka ---
struct PointsResult {
    double distance;
    double midX, midY;
};

// --- Twierdzenie Pitagorasa ---
struct PythagorasResult {
    bool valid;    // false gdy dane sprzeczne (np. przeciwprostokatna <= przyprostokatnej)
    double result;
};

// --- Ciagi arytmetyczne i geometryczne ---
struct SequenceResult {
    double nthTerm;
    double sumN;
};

struct AreaResult {
    bool valid;         // false gdy np. boki nie tworza trojkata
    double area;
    double perimeter;
    bool hasPerimeter;   // false gdy obwodu nie da sie policzyc z podanych danych (trapez bez ramion)
};

LinearResult offlineSolveLinear(double a, double b);

QuadraticResult offlineSolveQuadratic(double a, double b, double c);

System2x2Result offlineSolveSystem2x2(double a1, double b1, double c1,
                                                     double a2, double b2, double c2);

// X% z Y
double offlinePercentOf(double pct, double base);

// a:b = c:x  ->  x = (b*c)/a
double offlineProportion(double a, double b, double c);

// coeffs[0..degree] = a0 + a1*x + ... + a_degree*x^degree
// Wypelnia outCoeffs[0..degree-1] (pochodna). Zwraca stopien pochodnej
// (degree-1), albo -1 jesli degree <= 0 (pochodna stalej = 0, brak sensownego
// wyniku do pokazania jako wielomian).
int offlinePolyDerivative(const double* coeffs, int degree, double* outCoeffs);

PointsResult offlinePointsCalc(double x1, double y1, double x2, double y2);

PythagorasResult offlinePythagorasHypotenuse(double a, double b);

PythagorasResult offlinePythagorasLeg(double c, double a);

SequenceResult offlineArithmeticSeq(double a1, double r, int n);

SequenceResult offlineGeometricSeq(double a1, double q, int n);

AreaResult offlineRectangle(double a, double b);

AreaResult offlineTriangleHeron(double a, double b, double c);

AreaResult offlineCircle(double radius);

AreaResult offlineTrapezoid(double a, double b, double h);

// Formatuje liczbe bez zbednych zer po przecinku (kopia logiki z
// calculator.h _calcFormat, bez zaleznosci na ten naglowek).
void offlineFmtNum(double v, char* buf, size_t bufSize);
