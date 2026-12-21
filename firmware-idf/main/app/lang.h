#pragma once
// ========================================================================
// app/lang.h — tlumaczenia UI: T()/mT(), lista jezykow
// Zrodlo: src/settings_screen.h:142-185 (T, jezyki) + src/main.cpp:61 (mT)  |  Grupa portu: G5
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"

// Najwiekszy indeks jezyka (kalkSettings.language).
#define _LANG_MAX 11

// ---------------------------------------------------------------------------
// Pomocnik tlumaczen (0=PL, 1=EN, 2=DE, 3=CS). cs == nullptr -> EN
// (kompatybilnosc z wywolaniami 3-argumentowymi). Jezyki 4..11 -> tabela
// wyszukiwana po tekscie EN (i18n_extra.h, generowana z tools/i18n); jezyk
// bez pliku fw_<kod>.json (11=ko) dostaje wszedzie EN.
// ---------------------------------------------------------------------------
const char* T(const char* pl, const char* en, const char* de, const char* cs = nullptr);

const char* mT(const char* pl, const char* en, const char* de, const char* cs = nullptr);

// Nazwy jezykow (ASCII) i kody ISO 639-1 (kolejnosc = flasher/i18n).

extern const char* const _LANG_NAMES[_LANG_MAX + 1];

extern const char* const KALK_LANG_CODES[_LANG_MAX + 1];

// Kod jezyka UI ("pl".."ko"); poza zakresem -> "en".
const char* kalkLangCode(uint8_t lang);
