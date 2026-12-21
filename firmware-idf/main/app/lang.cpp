// app/lang.cpp — tlumaczenia UI: T()/mT(), lista jezykow
// Port 1:1 z src/settings_screen.h:142-185 (T, jezyki) + src/main.cpp:61 (mT).
#include "app/lang.h"

#include "app/i18n_extra.h"   // kalkTrExtra — jezyki 4..11
#include "app/settings.h"     // kalkSettings.language

const char* T(const char* pl, const char* en, const char* de, const char* cs) {
    if (kalkSettings.language >= KALK_TR_EXTRA_FIRST) return kalkTrExtra(en, kalkSettings.language);
    switch (kalkSettings.language) {
        case 0:  return pl;
        case 2:  return de;
        case 3:  return cs ? cs : en;
        default: return en;
    }
}

const char* mT(const char* pl, const char* en, const char* de, const char* cs) {
    return T(pl, en, de, cs);   // ta sama logika co T(); cs == nullptr -> EN
}

// Jezyki interfejsu: indeks = kalkSettings.language. Nazwy ASCII (fonty OLED
// _tf nie maja diakrytykow/cyrylicy), kody ISO 639-1 dla serwera (x-language)
// i KALKPROV:SETLANG — kolejnosc musi sie zgadzac z LANG_CODES we flasherze
// (tools/flasher/flasher_common.py) i LANGS w tools/i18n/gen_firmware_i18n.py.
// 11=Korean: fonty UI sa ASCII, wiec interfejs zostaje po angielsku (brak
// fw_ko.json) — zmienia sie tylko jezyk odpowiedzi AI (x-language: ko).
const char* const _LANG_NAMES[_LANG_MAX + 1] = {
    "Polski", "English", "Deutsch", "Cestina", "Slovencina", "Lietuviu",
    "Belaruskaja", "Espanol", "Portugues", "Francais", "Italiano", "Korean"
};
const char* const KALK_LANG_CODES[_LANG_MAX + 1] = {
    "pl", "en", "de", "cs", "sk", "lt", "be", "es", "pt", "fr", "it", "ko"
};
static_assert(KALK_TR_EXTRA_FIRST + KALK_TR_EXTRA_LANGS == _LANG_MAX + 1,
              "i18n_extra.h: liczba jezykow != _LANG_MAX + 1");

const char* kalkLangCode(uint8_t lang) {
    return lang <= _LANG_MAX ? KALK_LANG_CODES[lang] : "en";
}
