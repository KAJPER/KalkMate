#pragma once
// ========================================================================
// ui/ui_kit.h — wspolny wyglad ekranow: naglowek, wiersze, dialogi, ikony, fast flush
// Zrodlo: src/ui_kit.h  |  Grupa portu: G1
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"
#include "kalk/display.h"

#define UI_FONT        u8g2_font_6x10_tf
#define UI_FONT_SMALL  u8g2_font_5x7_tf
#define UI_FONT_BIG    u8g2_font_10x20_tf

#define UI_W           256
#define UI_H           64
#define UI_HEADER_LINE 12
#define UI_ROW_Y0      24      // baseline pierwszego wiersza listy
#define UI_ROW_H       12
#define UI_ROWS        4       // wierszy listy bez stopki
#define UI_ROWS_FOOTER 3       // wierszy listy ze stopka
#define UI_VALUE_R     240     // prawa krawedz wartosci (przed ">")
#define UI_CHEVRON_X   243
#define UI_FOOTER_LINE 55

// Ikony 8x8 (XBM: bit 0 = lewy piksel wiersza).
inline constexpr uint8_t UI_ICO_DISPLAY[8] = {0xFF, 0x81, 0x81, 0x81, 0xFF, 0x18, 0x3C, 0x00};
inline constexpr uint8_t UI_ICO_CAMERA[8]  = {0x1C, 0xFF, 0x99, 0xA5, 0xA5, 0x99, 0xFF, 0x00};
inline constexpr uint8_t UI_ICO_GLOBE[8]   = {0x3C, 0x5A, 0x99, 0xFF, 0x99, 0x5A, 0x3C, 0x00};
inline constexpr uint8_t UI_ICO_WIFI[8]    = {0x7E, 0x81, 0x3C, 0x42, 0x18, 0x24, 0x00, 0x18};
inline constexpr uint8_t UI_ICO_LOCK[8]    = {0x3C, 0x42, 0x42, 0xFF, 0xE7, 0xE7, 0xFF, 0x00};
inline constexpr uint8_t UI_ICO_BATTERY[8] = {0x00, 0x7F, 0x41, 0xDD, 0xDD, 0x41, 0x7F, 0x00};
inline constexpr uint8_t UI_ICO_GEAR[8]    = {0x18, 0x7E, 0x66, 0xC3, 0xC3, 0x66, 0x7E, 0x18};
inline constexpr uint8_t UI_ICO_PULSE[8]   = {0x00, 0x08, 0x14, 0x14, 0xD3, 0x20, 0x00, 0x00};
inline constexpr uint8_t UI_ICO_INFO[8]    = {0x3C, 0x66, 0xFF, 0xE7, 0xE7, 0xE7, 0x7E, 0x3C};
inline constexpr uint8_t UI_ICO_NOTES[8]   = {0x7E, 0x42, 0x5A, 0x42, 0x5A, 0x42, 0x7E, 0x00};
inline constexpr uint8_t UI_ICO_CHECK[8]   = {0x00, 0xC0, 0xE0, 0x70, 0x3B, 0x1F, 0x0E, 0x04};
inline constexpr uint8_t UI_ICO_CROSS[8]   = {0x00, 0x42, 0x24, 0x18, 0x18, 0x24, 0x42, 0x00};
inline constexpr uint8_t UI_ICO_WARN[8]    = {0x18, 0x18, 0x3C, 0x24, 0x66, 0x7E, 0xE7, 0xFF};
inline constexpr uint8_t UI_ICO_CLOUD[8]   = {0x00, 0x18, 0x3C, 0x7E, 0xFF, 0xFF, 0x7E, 0x00};
inline constexpr uint8_t UI_ICO_KEY[8]     = {0x0E, 0x11, 0x11, 0x0E, 0x04, 0x0C, 0x04, 0x0C};
inline constexpr uint8_t UI_ICO_CLOCK[8]   = {0x3C, 0x42, 0x89, 0x89, 0xB9, 0x81, 0x42, 0x3C};

void uiInstallTxCounter(U8G2& d);

void uiInstallFastFlush(U8G2& d);

void uiSendIfChanged(U8G2& d);

// Naglowek. back=true -> "<" przed tytulem (LEFT wraca). right: maly tekst
// z prawej (np. "3/9", "v2.0.5", "OK") albo nullptr.
void uiHeader(U8G2 &d, const char* title, bool back, const char* right = nullptr);

// Naglowek z licznikiem pozycji "pos+1/count".
void uiHeaderCount(U8G2 &d, const char* title, bool back, int pos, int count);

// Stopka z podpowiedziami: left z lewej, right z prawej (np. "OK zapisz").
void uiFooter(U8G2 &d, const char* left, const char* right = nullptr);

// Wiersz listy (row = 0..3 od gory). icon == nullptr -> bez ikony.
// value: tekst z prawej (ucinany ".." gdy sie nie miesci). chevron: ">".
// barVal 0..barMax >= 0 -> zamiast value pasek z liczba (np. jasnosc).
void uiRow(U8G2 &d, int row, bool sel, const uint8_t* icon, const char* label,
                  const char* value = nullptr, bool chevron = false, int barVal = -1, int barMax = 15);

// Pasek przewijania z prawej. rows = ile wierszy miesci sie na ekranie.
void uiScrollbar(U8G2 &d, int scroll, int count, int rows = UI_ROWS);

// Utrzymuje kursor w widocznym oknie listy.
void uiFitScroll(int cursor, int count, int &scroll, int rows = UI_ROWS);

// Tekst wysrodkowany w poziomie (aktualna czcionka).
void uiCenter(U8G2 &d, int y, const char* s);

// Pasek postepu: ramka w x,y o szerokosci w (wys. 8), pct 0..100.
void uiProgress(U8G2 &d, int x, int y, int w, int pct);

// Wskaznik "trwa..." — 3 kropki, aktywna wedlug millis(); x,y = srodek.
void uiSpinner(U8G2 &d, int cx, int cy);

// Ekran komunikatu: naglowek + ikona 8x8 (opcjonalna) i do 3 linii tresci
// wysrodkowanych w obszarze 13..54, opcjonalna stopka. Rysuje caly ekran
// (clearBuffer + sendBuffer).
void uiMessage(U8G2 &d, const char* title, const uint8_t* icon,
                      const char* l1, const char* l2 = nullptr, const char* l3 = nullptr,
                      const char* footL = nullptr, const char* footR = nullptr);

// Przycisk-etykieta w ramce (np. stopka dialogu): zwraca szerokosc.
int uiButton(U8G2 &d, int x, int y, const char* label, bool filled);

// Wiersz informacyjny bez zaznaczenia (rozstaw 10 px): etykieta malym
// fontem z lewej, wartosc (UI_FONT) wyrownana do prawej, ucinana "..".
// y = baseline. valueRight = prawa krawedz wartosci (domyslnie 250).
void uiInfoRow(U8G2 &d, int y, const char* label, const char* value, int valueRight = 250);

// Slupki zasiegu jak w telefonie: 4 slupki 2 px (szer. 11 px, wys. 8 px),
// x = lewa krawedz, yBottom = dolny wiersz. Rysuje biezacym kolorem
// (na zaznaczonym pasku wywolujacy ustawia setDrawColor(0)).
void uiSignalBars(U8G2 &d, int x, int yBottom, int rssi);

// Ekran "trwa...": naglowek, ikona + 1-2 linie wysrodkowane, kropki
// uiSpinner pod spodem. Rysuje caly ekran (clearBuffer + sendBuffer).
// Przy wywolaniach w petli kropki sie animuja.
void uiBusy(U8G2 &d, const char* title, const uint8_t* icon,
                   const char* l1, const char* l2 = nullptr);
