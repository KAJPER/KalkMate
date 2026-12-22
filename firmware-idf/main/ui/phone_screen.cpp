// ui/phone_screen.cpp — Ustawienia -> Telefon (BLE) i dialogi modalne w imieniu
// telefonu. Wszystko rysuje watek UI (14.4). docs/ble-protocol.md 4.2–4.3,
// 9.4, 10.2–10.5, 11.3–11.4. Teksty PL/EN/DE/CS przez T() — pozostale jezyki
// spadaja na EN (TODO: dopisac do tabeli tools/i18n -> app/i18n_extra).
#include "ui/phone_screen.h"

#include <cstdio>
#include <cstring>

#include "app/lang.h"
#include "app/settings.h"
#include "ble/ble.h"
#include "ble/ble_priv.h"
#include "data/factory_reset.h"
#include "data/kalk_translit.h"
#include "data/offline_queue.h"
#include "hw/input.h"
#include "hw/power.h"
#include "net/wifi_persist.h"
#include "solve/solve_screen.h"
#include "ui/panic.h"
#include "ui/settings_screen.h"
#include "ui/ui_kit.h"
#include "kalk/core.h"
#include "kalk/prefs.h"

#include "esp_mac.h"

namespace {

constexpr uint32_t kDialogTimeoutMs = 60000;   // 9.4 p.3, 11.3

const char* modeLabel(uint8_t m) {
    switch (m) {
        case BLE_MODE_OFF: return T("Wylaczony", "Off", "Aus", "Vypnuto");
        case BLE_MODE_ALWAYS: return T("Zawsze", "Always", "Immer", "Vzdy");
        default: return T("Tylko w trybie AI", "Only in AI mode", "Nur im KI-Modus", "Jen v rezimu AI");
    }
}

const char* netPrefLabel(uint8_t p) {
    switch (p) {
        case BLE_NET_AUTO: return T("Automatycznie", "Automatic", "Automatisch", "Automaticky");
        case BLE_NET_WIFI: return T("Tylko Wi-Fi", "Wi-Fi only", "Nur WLAN", "Jen Wi-Fi");
        case BLE_NET_PHONE: return T("Najpierw telefon", "Phone first", "Zuerst Telefon", "Nejdrive telefon");
        default: return T("Pytaj", "Ask", "Fragen", "Ptat se");
    }
}

void deviceName(char* out, size_t n) {
    uint8_t mac[6];
    esp_read_mac(mac, ESP_MAC_WIFI_STA);
    snprintf(out, n, "KalkMate-%02X%02X", mac[4], mac[5]);
}

void asciiName(const char* utf8, char* out, size_t n) {
    String a = _kalkUtf8ToAscii(String(utf8));
    snprintf(out, n, "%s", a.length() ? a.c_str() : "?");
}

// Klawisz cyfry -> znak ('\0' gdy to nie cyfra).
char digitOf(KalkKey k) {
    switch (k) {
        case KEY_0: return '0'; case KEY_1: return '1'; case KEY_2: return '2'; case KEY_3: return '3';
        case KEY_4: return '4'; case KEY_5: return '5'; case KEY_6: return '6'; case KEY_7: return '7';
        case KEY_8: return '8'; case KEY_9: return '9';
        default: return '\0';
    }
}

// Potwierdzenie OK / C/CE. true = OK.
bool confirm(U8G2& d, const char* title, const char* l1, const char* l2, uint32_t timeoutMs = kDialogTimeoutMs,
             volatile bool* cancel = nullptr, bool* timedOut = nullptr, const char* cancelLabel = nullptr) {
    _setWaitRelease();
    (void)inputKeyConsume(KEY_CCE);
    const uint32_t t0 = millis();
    if (timedOut) *timedOut = false;
    while (true) {
        d.clearBuffer();
        uiHeader(d, title, false);
        d.setFont(UI_FONT);
        if (l1) uiCenter(d, 28, l1);
        if (l2) uiCenter(d, 40, l2);
        _frDrawButtons(d, 60, cancelLabel ? cancelLabel : T("C/CE Anuluj", "C/CE Cancel", "C/CE Abbruch", "C/CE Zrusit"), T("OK", "OK", "OK", "OK"));
        d.sendBuffer();
        if (panicTriggered()) return false;
        if (cancel && *cancel) { if (timedOut) *timedOut = true; return false; }
        if (millis() - t0 > timeoutMs) { if (timedOut) *timedOut = true; return false; }
        if (_setBtn(BTN_OK) || inputKeyConsume(KEY_EQ)) { _setWaitRelease(); return true; }
        if (inputKeyConsume(KEY_CCE) || _setBtn(BTN_LEFT)) { _setWaitRelease(); return false; }
        delay(30);
    }
}

void info(U8G2& d, const char* title, const uint8_t* icon, const char* l1, const char* l2, uint32_t ms) {
    uiMessage(d, title, icon, l1, l2);
    const uint32_t t0 = millis();
    while (millis() - t0 < ms && !panicTriggered()) {
        inputScan();
        panicCheck();
        if (inputKeyConsume(KEY_CCE)) break;
        delay(30);
    }
}

// ---------------------------------------------------------------------
// Sparowane telefony
// ---------------------------------------------------------------------
void bondsScreen(U8G2& d) {
    const bool temp = !bleCoreRunning() && bleCoreStart();   // tryb Wyl.: stos tylko na chwile
    int cursor = 0, scroll = 0;
    _setWaitRelease();
    while (!panicTriggered()) {
        BleBond b[3];
        const int n = bleCoreBonds(b, 3);
        if (cursor >= n) cursor = n > 0 ? n - 1 : 0;
        d.clearBuffer();
        uiHeaderCount(d, T("Sparowane telefony", "Paired phones", "Gekoppelte Telefone", "Sparovane telefony"), true, cursor, n);
        d.setFont(UI_FONT);
        if (n == 0) {
            uiCenter(d, 36, T("Brak sparowanych telefonow", "No paired phones", "Keine gekoppelten Telefone", "Zadne sparovane telefony"));
        } else {
            uiFitScroll(cursor, n, scroll, UI_ROWS_FOOTER);
            for (int r = 0; r < UI_ROWS_FOOTER && scroll + r < n; r++) {
                const int i = scroll + r;
                char nm[28];
                asciiName(b[i].name[0] ? b[i].name : b[i].id, nm, sizeof(nm));
                uiRow(d, r, i == cursor, nullptr, nm, b[i].self ? T("polaczony", "connected", "verbunden", "pripojen") : nullptr, true);
            }
        }
        uiFooter(d, T("OK = usun", "OK = remove", "OK = entfernen", "OK = odebrat"));
        d.sendBuffer();
        if (_setBtn(BTN_UP) && cursor > 0) cursor--;
        else if (_setBtn(BTN_DOWN) && cursor < n - 1) cursor++;
        else if (_setBtn(BTN_LEFT) || inputKeyConsume(KEY_CCE)) break;
        else if (_setBtn(BTN_OK) && n > 0) {
            char nm[28];
            asciiName(b[cursor].name[0] ? b[cursor].name : b[cursor].id, nm, sizeof(nm));
            if (confirm(d, T("Usunac telefon?", "Remove phone?", "Telefon entfernen?", "Odebrat telefon?"), nm,
                        T("Telefon musi sparowac sie od nowa", "Phone must pair again", "Telefon muss neu koppeln", "Telefon se musi znovu sparovat"))) {
                bleCoreBondRemove(b[cursor].id);
            }
        }
        delay(20);
    }
    if (temp && bleMode() == BLE_MODE_OFF) bleCoreStop();
}

// ---------------------------------------------------------------------
// Parowanie (4.3): kod 6 cyfr na OLED
// ---------------------------------------------------------------------
void pairingScreen(U8G2& d) {
    if (bleMode() == BLE_MODE_OFF) {
        info(d, T("Polacz z telefonem", "Connect phone", "Telefon verbinden", "Pripojit telefon"), UI_ICO_WARN,
             T("Bluetooth jest wylaczony.", "Bluetooth is off.", "Bluetooth ist aus.", "Bluetooth je vypnuty."),
             T("Zmien pozycje Bluetooth ponizej.", "Change the Bluetooth item below.", "Bluetooth unten aendern.", "Zmente polozku Bluetooth nize."), 3000);
        return;
    }
    if (!bleCoreRunning() && !bleCoreStart()) {
        info(d, T("Polacz z telefonem", "Connect phone", "Telefon verbinden", "Pripojit telefon"), UI_ICO_WARN,
             T("Blad Bluetooth", "Bluetooth error", "Bluetooth-Fehler", "Chyba Bluetooth"), nullptr, 2500);
        return;
    }
    if (bleCoreBondCount() >= 3) {
        info(d, T("Limit 3 telefonow", "Limit: 3 phones", "Limit: 3 Telefone", "Limit 3 telefony"), UI_ICO_WARN,
             T("Usun jeden, aby dodac nowy.", "Remove one to add a new one.", "Eins entfernen, um neues hinzuzufuegen.", "Odeberte jeden pro pridani noveho."),
             nullptr, 2500);
        bondsScreen(d);
        if (bleCoreBondCount() >= 3) return;
    }
    char name[16];
    deviceName(name, sizeof(name));
    const uint16_t prev = bleState();
    bleSetState(BLE_ST_PAIRING);
    bleCorePairingStart();
    _setWaitRelease();
    (void)inputKeyConsume(KEY_CCE);
    while (true) {
        inputScan();
        panicCheck();
        if (panicTriggered()) break;
        BlePairInfo pi;
        bleCorePairingInfo(pi);
        if (pi.result == 1) {
            // Sukces — nazwa telefonu dojdzie z hello (do 10 s).
            const uint32_t t0 = millis();
            while (!g_bleSess.helloDone && millis() - t0 < 10000 && !panicTriggered()) { inputScan(); panicCheck(); delay(50); }
            char nm[28], l1[48];
            blePhoneName(nm, sizeof(nm));
            snprintf(l1, sizeof(l1), "%s %s", T("Sparowano:", "Paired:", "Gekoppelt:", "Sparovano:"), nm);
            bleCorePairingAck();
            info(d, T("Polacz z telefonem", "Connect phone", "Telefon verbinden", "Pripojit telefon"), UI_ICO_CHECK, l1, nullptr, 3000);
            break;
        }
        if (pi.result == 2) {
            bleCorePairingAck();
            info(d, T("Polacz z telefonem", "Connect phone", "Telefon verbinden", "Pripojit telefon"), UI_ICO_CROSS,
                 T("Parowanie nieudane", "Pairing failed", "Kopplung fehlgeschlagen", "Parovani selhalo"),
                 T("sprobuj ponownie", "try again", "erneut versuchen", "zkuste znovu"), 2000);
            continue;   // okno 120 s biegnie dalej
        }
        if (!pi.active) break;   // koniec okna 120 s
        d.clearBuffer();
        uiHeader(d, T("Parowanie z telefonem", "Pairing with phone", "Kopplung mit Telefon", "Parovani s telefonem"), false);
        if (pi.passkey >= 0) {
            char code[12];
            snprintf(code, sizeof(code), "%03ld %03ld", (long)(pi.passkey / 1000), (long)(pi.passkey % 1000));
            d.setFont(UI_FONT_BIG);
            uiCenter(d, 36, code);
            d.setFont(UI_FONT);
            uiCenter(d, 50, T("Wpisz ten kod w telefonie", "Enter this code on the phone", "Diesen Code am Telefon eingeben", "Zadejte tento kod v telefonu"));
            const uint32_t el = millis() - pi.passkeyAtMs;
            char t[32];
            snprintf(t, sizeof(t), "%s %lus", T("Masz", "Time left", "Noch", "Zbyva"), (unsigned long)(el < 30000 ? (30000 - el) / 1000 : 0));
            d.setFont(UI_FONT_SMALL);
            uiCenter(d, 62, t);
        } else {
            d.setFont(UI_FONT);
            uiCenter(d, 26, T("Otworz aplikacje KalkMate", "Open the KalkMate app", "KalkMate-App oeffnen", "Otevrete aplikaci KalkMate"));
            char l[48];
            snprintf(l, sizeof(l), "%s %s", T("i wybierz", "and choose", "und waehle", "a vyberte"), name);
            uiCenter(d, 38, l);
            char t[40];
            snprintf(t, sizeof(t), "%lus   C/CE = %s", (unsigned long)(pi.remainingMs / 1000), T("anuluj", "cancel", "abbrechen", "zrusit"));
            d.setFont(UI_FONT_SMALL);
            uiCenter(d, 58, t);
        }
        d.setFont(UI_FONT);
        d.sendBuffer();
        if (inputKeyConsume(KEY_CCE) || _setBtn(BTN_LEFT)) break;
        delay(50);
    }
    bleCorePairingStop();
    bleSetState(prev);
    _setWaitRelease();
}

// ---------------------------------------------------------------------
// Pickery trybu / wysylki
// ---------------------------------------------------------------------
int picker(U8G2& d, const char* title, int count, int cur, const char* (*label)(uint8_t)) {
    int c = cur, scroll = 0;
    _setWaitRelease();
    while (!panicTriggered()) {
        d.clearBuffer();
        uiHeader(d, title, true);
        uiFitScroll(c, count, scroll, UI_ROWS);
        d.setFont(UI_FONT);
        for (int r = 0; r < UI_ROWS && scroll + r < count; r++) {
            const int i = scroll + r;
            uiRow(d, r, i == c, i == cur ? UI_ICO_CHECK : nullptr, label((uint8_t)i));
        }
        d.sendBuffer();
        if (_setBtn(BTN_UP) && c > 0) c--;
        else if (_setBtn(BTN_DOWN) && c < count - 1) c++;
        else if (_setBtn(BTN_LEFT) || inputKeyConsume(KEY_CCE)) return -1;
        else if (_setBtn(BTN_OK)) { _setWaitRelease(); return c; }
        delay(20);
    }
    return -1;
}

}  // namespace

// =====================================================================
// Pierwsza konfiguracja (docs/onboarding-plan.md, krok 3): po kodzie AI, gdy
// nie ma sparowanego telefonu. OK = parowanie, C/CE = nie pytaj wiecej (reset
// fabryczny czysci kalkble, wiec przywraca pytanie). Brak reakcji przez 60 s =
// zapytaj przy nastepnym wejsciu w tryb AI.
// =====================================================================
void phoneOfferSetup(U8G2& d) {
    if (panicTriggered() || bleMode() == BLE_MODE_OFF || bleHasBonds()) return;
    Preferences p;
    if (p.begin("kalkble", true)) {
        const bool declined = p.getUChar("noOffer", 0) != 0;
        p.end();
        if (declined) return;
    }
    bool timedOut = false;
    if (confirm(d, T("Polacz z telefonem", "Connect phone", "Telefon verbinden", "Pripojit telefon"),
                T("Polaczyc z telefonem?", "Connect to your phone?", "Mit Telefon verbinden?", "Pripojit k telefonu?"),
                T("Aplikacja KalkMate pomoze w ustawieniach", "The KalkMate app will help you set up", "Die KalkMate-App hilft beim Einrichten", "Aplikace KalkMate pomuze s nastavenim"),
                kDialogTimeoutMs, nullptr, &timedOut, T("C/CE Pozniej", "C/CE Later", "C/CE Spaeter", "C/CE Pozdeji"))) {
        pairingScreen(d);
        return;
    }
    if (timedOut || panicTriggered()) return;
    if (p.begin("kalkble", false)) {
        p.putUChar("noOffer", 1);
        p.end();
    }
}

// =====================================================================
// Ustawienia -> Telefon
// =====================================================================
void showPhoneScreen(U8G2& d) {
    const uint16_t prev = bleState();
    bleSetState(BLE_ST_PHONE);
    int cursor = 0, scroll = 0;
    constexpr int kItems = 4;
    _setWaitRelease();
    while (!panicTriggered()) {
        if (bleModalPending()) { bleModalRun(d); _setWaitRelease(); continue; }
        d.clearBuffer();
        char st[32];
        if (bleConnected()) blePhoneName(st, sizeof(st));
        else snprintf(st, sizeof(st), "%s", bleStackRunning() ? T("niepolaczony", "not connected", "nicht verbunden", "nepripojen") : T("wylaczony", "off", "aus", "vypnuto"));
        uiHeader(d, T("Telefon", "Phone", "Telefon", "Telefon"), true, st);
        uiFitScroll(cursor, kItems, scroll, UI_ROWS);
        d.setFont(UI_FONT);
        for (int r = 0; r < UI_ROWS && scroll + r < kItems; r++) {
            const int i = scroll + r;
            char v[24] = "";
            const char* label = "";
            switch (i) {
                case 0: label = T("Polacz z telefonem", "Connect phone", "Telefon verbinden", "Pripojit telefon"); break;
                case 1:
                    label = T("Sparowane telefony", "Paired phones", "Gekoppelte Telefone", "Sparovane telefony");
                    if (bleStackRunning()) snprintf(v, sizeof(v), "%d/3", bleCoreBondCount());
                    break;
                case 2: label = "Bluetooth"; snprintf(v, sizeof(v), "%s", modeLabel(bleMode())); break;
                default: label = T("Wysylka zadan", "Sending tasks", "Aufgaben senden", "Odesilani uloh"); snprintf(v, sizeof(v), "%s", netPrefLabel(bleNetPref())); break;
            }
            uiRow(d, r, i == cursor, nullptr, label, v[0] ? v : nullptr, true);
        }
        d.sendBuffer();
        if (_setBtn(BTN_UP)) cursor = cursor > 0 ? cursor - 1 : kItems - 1;
        else if (_setBtn(BTN_DOWN)) cursor = cursor < kItems - 1 ? cursor + 1 : 0;
        else if (_setBtn(BTN_LEFT)) break;
        else if (_setBtn(BTN_OK) || _setBtn(BTN_RIGHT)) {
            _setWaitRelease();
            switch (cursor) {
                case 0: pairingScreen(d); break;
                case 1: bondsScreen(d); break;
                case 2: {
                    const int m = picker(d, "Bluetooth", 3, bleMode(), modeLabel);
                    if (m >= 0) bleSetMode((uint8_t)m);
                    break;
                }
                default: {
                    const int p = picker(d, T("Wysylka zadan", "Sending tasks", "Aufgaben senden", "Odesilani uloh"), 4, bleNetPref(), netPrefLabel);
                    if (p >= 0) bleSetNetPref((uint8_t)p);
                    break;
                }
            }
            _setWaitRelease();
        }
        delay(20);
    }
    bleSetState(prev == BLE_ST_PHONE ? (uint16_t)BLE_ST_SETTINGS : prev);
    _setWaitRelease();
}

// =====================================================================
// Dialogi modalne (9.4, 11.3)
// =====================================================================
namespace {

int modalAiCode(U8G2& d, BleModal& m, volatile bool* cancel) {
    char entry[12] = "";
    int tries = 0;
    uint32_t lastAct = millis();
    const char* title = T("Telefon zmienia kod AI", "Phone changes AI code", "Telefon aendert KI-Code", "Telefon meni kod AI");
    while (true) {
        inputScan();
        panicCheck();
        if (panicTriggered()) return -1;
        if (*cancel) return -2;
        if (millis() - lastAct > kDialogTimeoutMs) return -2;
        const KalkKey k = inputAnyKeyConsume();
        if (k != KEY_NONE) lastAct = millis();
        const size_t len = strlen(entry);
        if (k == KEY_CCE) return -1;
        if (digitOf(k) && len < 11) { entry[len] = digitOf(k); entry[len + 1] = '\0'; }
        if (k == KEY_ARROW && len > 0) entry[len - 1] = '\0';
        if (k == KEY_EQ && len > 0) {
            const bool same = strcmp(entry, m.arg) == 0;
            memset(entry, 0, sizeof(entry));
            if (!same) {
                if (++tries >= 3) return -1;
                info(d, title, UI_ICO_CROSS, T("Kody sie roznia", "Codes differ", "Codes unterschiedlich", "Kody se lisi"), nullptr, 1500);
                continue;
            }
            if (!saveAiCode(m.arg)) return -3;
            strncpy(kalkSettings.aiUnlockCode, m.arg, sizeof(kalkSettings.aiUnlockCode) - 1);
            kalkSettings.aiUnlockCode[sizeof(kalkSettings.aiUnlockCode) - 1] = '\0';
            info(d, title, UI_ICO_CHECK, T("Kod AI zmieniony", "AI code changed", "KI-Code geaendert", "Kod AI zmenen"), nullptr, 1500);
            return 1;
        }
        char masked[12];
        const size_t n = strlen(entry);
        memset(masked, '*', n);
        masked[n] = '\0';
        d.clearBuffer();
        uiHeader(d, title, false);
        d.setFont(UI_FONT);
        uiCenter(d, 26, T("Wpisz NOWY kod i nacisnij =", "Type the NEW code and press =", "NEUEN Code eingeben und = druecken", "Zadejte NOVY kod a stisknete ="));
        d.setFont(UI_FONT_BIG);
        uiCenter(d, 48, n ? masked : "_");
        d.setFont(UI_FONT);
        uiFooter(d, T("C/CE = anuluj", "C/CE = cancel", "C/CE = abbrechen", "C/CE = zrusit"));
        d.sendBuffer();
        delay(30);
    }
}

int modalPanicKey(U8G2& d, BleModal& m, volatile bool* cancel) {
    const uint32_t t0 = millis();
    const KalkKey cur = (KalkKey)kalkSettings.panicKey;
    const KalkKey want = (KalkKey)m.argKey;
    (void)inputAnyKeyConsume();
    while (true) {
        inputScan();   // bez panicCheck: nowy klawisz moze byc obecnym panic key
        if (*cancel || millis() - t0 > kDialogTimeoutMs) return -2;
        const KalkKey k = inputAnyKeyConsume();
        if (k == want) {
            savePanicKey((uint8_t)want);
            kalkSettings.panicKey = (uint8_t)want;
            info(d, T("Klawisz panic", "Panic key", "Panik-Taste", "Panik klavesa"), UI_ICO_CHECK, T("Zapisano", "Saved", "Gespeichert", "Ulozeno"), kalkKeyLabel(want), 1500);
            return 1;
        }
        if (k == KEY_CCE) return -1;
        if (k == cur && cur != want) { _panicRequested = true; return -1; }
        char l[40];
        snprintf(l, sizeof(l), "%s [%s]", T("Nacisnij nowy klawisz panic:", "Press the new panic key:", "Neue Panik-Taste druecken:", "Stisknete novou panik klavesu:"), kalkKeyLabel(want));
        uiMessage(d, T("Telefon zmienia klawisz panic", "Phone changes panic key", "Telefon aendert Panik-Taste", "Telefon meni panik klavesu"), UI_ICO_KEY, l, nullptr, nullptr,
                  T("C/CE = anuluj", "C/CE = cancel", "C/CE = abbrechen", "C/CE = zrusit"));
        delay(30);
    }
}

int modalOta(U8G2& d, BleModal& m, volatile bool* cancel) {
    char l[96];
    snprintf(l, sizeof(l), "v%s > v%s", m.current, m.arg);
    bool to = false;
    const char* title = T("Aktualizacja z telefonu", "Update from phone", "Update vom Telefon", "Aktualizace z telefonu");
    if (!confirm(d, title, l, T("OK = instaluj", "OK = install", "OK = installieren", "OK = instalovat"), kDialogTimeoutMs, cancel, &to))
        return to ? -2 : -1;
    if (m.downgrade) {
        char l1[96];
        snprintf(l1, sizeof(l1), "%s v%s", T("STARSZA WERSJA", "OLDER VERSION", "AELTERE VERSION", "STARSI VERZE"), m.arg);
        const bool old = strcmp(m.arg, "3.0.0") < 0 && m.arg[1] == '.';   // X.Y.Z, X < 3
        if (!confirm(d, title, l1, old ? T("Ta wersja nie obsluguje telefonu", "This version has no phone support", "Diese Version ohne Telefon", "Tato verze nepodporuje telefon")
                                       : T("Kontynuowac?", "Continue?", "Fortfahren?", "Pokracovat?"),
                     kDialogTimeoutMs, cancel, &to))
            return to ? -2 : -1;
    }
    return 1;
}

}  // namespace

int phoneRunModal(U8G2& d, BleModal& m, volatile bool* cancel) {
    _setWaitRelease();
    switch (m.kind) {
        case BleModalKind::SetAiCode: return modalAiCode(d, m, cancel);
        case BleModalKind::SetPanicKey: return modalPanicKey(d, m, cancel);
        case BleModalKind::OtaConfirm: return modalOta(d, m, cancel);
        default: return -1;
    }
}

// Ekran postepu OTA przez telefon (11.3–11.4). Wraca po zakonczeniu/bledzie.
void phoneOtaProgress(U8G2& d) {
    const char* title = T("Aktualizacja z telefonu", "Update from phone", "Update vom Telefon", "Aktualizace z telefonu");
    const uint32_t t0 = millis();
    bool started = false;
    (void)inputKeyConsume(KEY_CCE);
    while (true) {
        inputScan();
        panicCheck();
        if (panicTriggered()) return;   // blePanic() przerwal OTA
        BleOtaUi u;
        bleOtaUiInfo(u);
        if (u.state != BLE_OTA_IDLE) started = true;
        if (!started && millis() - t0 > 5000) return;
        if (started && u.state == BLE_OTA_IDLE) return;
        if (u.state == BLE_OTA_FAILED) {
            bleOtaUiAckFailed();
            info(d, title, UI_ICO_CROSS, T("Aktualizacja przerwana", "Update aborted", "Update abgebrochen", "Aktualizace prerusena"), u.error, 3000);
            return;
        }
        d.clearBuffer();
        uiHeader(d, title, false, u.version);
        d.setFont(UI_FONT);
        const int pct = u.size ? (int)((uint64_t)u.written * 100 / u.size) : 0;
        if (u.state == BLE_OTA_WAITING) {
            char t[48];
            snprintf(t, sizeof(t), "%s %lu:%02lu", T("Polaczenie przerwane - czekam", "Connection lost - waiting", "Verbindung weg - warte", "Spojeni preruseno - cekam"),
                     (unsigned long)(u.waitLeftMs / 60000), (unsigned long)(u.waitLeftMs / 1000 % 60));
            uiCenter(d, 30, t);
        } else if (u.state == BLE_OTA_DONE) {
            uiCenter(d, 30, T("Sukces! Restart...", "Success! Restarting...", "Erfolg! Neustart...", "Hotovo! Restartuji..."));
        } else if (u.state == BLE_OTA_VERIFYING) {
            uiCenter(d, 30, T("Sprawdzam podpis...", "Checking signature...", "Pruefe Signatur...", "Kontroluji podpis..."));
        } else {
            uiCenter(d, 30, T("Odbieram firmware...", "Receiving firmware...", "Empfange Firmware...", "Prijimam firmware..."));
        }
        uiProgress(d, 28, 38, 200, pct);
        d.setFont(UI_FONT_SMALL);
        uiCenter(d, 62, T("Nie wylaczaj urzadzenia!  C/CE = anuluj", "Do not turn off!  C/CE = cancel", "Nicht ausschalten!  C/CE = Abbruch", "Nevypinejte!  C/CE = zrusit"));
        d.setFont(UI_FONT);
        d.sendBuffer();
        if (u.state != BLE_OTA_DONE && u.state != BLE_OTA_VERIFYING && inputKeyConsume(KEY_CCE)) {
            if (confirm(d, title, T("Przerwac aktualizacje?", "Abort the update?", "Update abbrechen?", "Prerusit aktualizaci?"), nullptr, 15000))
                bleOtaUserCancel();
        }
        delay(100);
    }
}

void phoneOfferQueue(U8G2& d) {
    char l[48];
    snprintf(l, sizeof(l), T("Wyslac %u zaleglych zadan", "Send %u pending tasks", "%u Aufgaben senden", "Odeslat %u uloh"), (unsigned)offlineQueueCount());
    if (!confirm(d, T("Kolejka offline", "Offline queue", "Offline-Warteschlange", "Offline fronta"), l,
                 T("przez telefon?", "via phone?", "ueber Telefon?", "pres telefon?")))
        return;
    solveFlushQueue(d);
}

// =====================================================================
// Ekrany 10.3 (solve)
// =====================================================================
bool phoneAskRelay(U8G2& d) {
    char nm[28];
    blePhoneName(nm, sizeof(nm));
    return confirm(d, T("Brak Wi-Fi", "No Wi-Fi", "Kein WLAN", "Neni Wi-Fi"),
                   T("Wyslac przez telefon?", "Send via phone?", "Ueber Telefon senden?", "Odeslat pres telefon?"), nm, 30000);
}

bool phoneWaitForPhone(U8G2& d, uint32_t ms) {
    bleAdvertiseFast();   // advertising 30 ms
    const uint32_t t0 = millis();
    (void)inputKeyConsume(KEY_CCE);
    while (millis() - t0 < ms) {
        inputScan();
        panicCheck();
        if (panicTriggered() || inputKeyConsume(KEY_CCE)) return false;
        if (bleConnected()) return true;
        char t[24];
        snprintf(t, sizeof(t), "%lus", (unsigned long)((ms - (millis() - t0)) / 1000));
        d.clearBuffer();
        uiHeader(d, T("Czekam na telefon...", "Waiting for phone...", "Warte auf Telefon...", "Cekam na telefon..."), false, t);
        d.setFont(UI_FONT);
        uiCenter(d, 32, T("Otworz aplikacje KalkMate", "Open the KalkMate app", "KalkMate-App oeffnen", "Otevrete aplikaci KalkMate"));
        uiSpinner(d, UI_W / 2, 44);
        uiFooter(d, T("C/CE = do kolejki", "C/CE = to queue", "C/CE = in Warteschlange", "C/CE = do fronty"));
        d.sendBuffer();
        delay(50);
    }
    return bleConnected();
}

void phoneShowOffline(U8G2& d) {
    info(d, T("Telefon", "Phone", "Telefon", "Telefon"), UI_ICO_WARN,
         T("Telefon bez internetu", "Phone has no internet", "Telefon ohne Internet", "Telefon bez internetu"), nullptr, 2000);
}
