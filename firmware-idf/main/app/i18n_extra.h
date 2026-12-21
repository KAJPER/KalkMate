#pragma once
// ========================================================================
// app/i18n_extra.h — tlumaczenia jezykow 4..10 (tabela z tools/i18n)
// Zrodlo: src/i18n_extra.h  |  Grupa portu: G4
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include <cstdint>

#define KALK_TR_EXTRA_FIRST 4
#define KALK_TR_EXTRA_LANGS 8

// Tlumaczenie tekstu EN na jezyk `lang` (4..11). Zawsze zwraca niepusty
// wskaznik: tlumaczenie albo `en` (fallback).
const char* kalkTrExtra(const char* en, uint8_t lang);
