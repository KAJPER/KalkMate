#pragma once
// ========================================================================
// app/app.h — cykl zycia aplikacji (dawne setup()/loop() Arduino)
// Zrodlo: src/main.cpp (setup/loop, menu glowne, watchdogi petli)  |  Grupa portu: G6
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================

// Odpowiednik setup() z src/main.cpp (kolejnosc init: kalkPlatformInit ->
// boost GPIO47 + ~20 ms -> SPI.begin(18,-1,11,15) -> u8g2.begin(); inputBegin()
// przed camBegin()).

void appSetup();

// Odpowiednik jednego obiegu loop().

void appLoop();

// Tworzy zadanie petli jak Arduino loopTask: stos 24 KB (src/main.cpp:
// SET_LOOP_TASK_STACK_SIZE(24*1024)), rdzen 1, prio 1; wola appSetup() raz,
// potem appLoop() w nieskonczonosc. Wywolywane z app_main() (main/main.cpp).

void appStart();
