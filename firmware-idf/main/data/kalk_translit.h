#pragma once
// ========================================================================
// data/kalk_translit.h — transliteracja UTF-8 -> ASCII (fonty OLED)
// Zrodlo: src/kalk_translit.h  |  Grupa portu: G4
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
// ========================================================================
#include "kalk/core.h"

String _kalkUtf8ToAscii(const String& in);
