#pragma once
// ========================================================================
// ble/ble.h — modul BLE (NimBLE): polaczenie z aplikacja KalkMate na
// telefonie. Specyfikacja: docs/ble-protocol.md (protokol v1, p=1).
// Tylko deklaracje publiczne (kontrakt — patrz firmware-idf/ARCHITECTURE.md).
//
// Podzial (rozdz. 14.4):
//   ble/proto/*     — czyste C++ (ramki, CRC, strumienie, JSON, polityka) + testy hostowe
//   ble/ble_core    — NimBLE: GAP, advertising, SM/passkey, bondy, GATT, parametry lacza
//   ble/ble_link    — zadanie bleLink: ramki, reasemblacja, strumienie, notyfikacje
//   ble/ble_rpc     — zadanie bleRpc: komendy JSON (rozdz. 9), dialogi przez watek UI
//   ble/ble_tunnel  — tunel TCP przez telefon (KalkTransport dla WiFiClientSecure)
//   ble/ble_ota     — aktualizacja firmware przez telefon (ota.*)
//   ui/phone_screen — Ustawienia -> Telefon, parowanie, dialogi modalne BLE
// ========================================================================
#include <cstddef>
#include <cstdint>

#include "kalk/display.h"

// Tryb BLE (NVS kalkble/mode, u8; rozdz. 4.2).
enum : uint8_t { BLE_MODE_OFF = 0, BLE_MODE_AI = 1, BLE_MODE_ALWAYS = 2 };
// Wysylka zadan (NVS kalkble/netPref, u8; rozdz. 10.2).
enum : uint8_t { BLE_NET_ASK = 0, BLE_NET_AUTO = 1, BLE_NET_WIFI = 2, BLE_NET_PHONE = 3 };
// Stany kalkulatora raportowane telefonowi (rozdz. 7.2) — wartosci = km::CalcState.
enum : uint16_t {
    BLE_ST_CALC = 1u << 0, BLE_ST_MENU = 1u << 1, BLE_ST_PHONE = 1u << 2, BLE_ST_SETTINGS = 1u << 3,
    BLE_ST_SOLVE = 1u << 4, BLE_ST_CAMERA = 1u << 5, BLE_ST_OTA = 1u << 6, BLE_ST_PAIRING = 1u << 7,
    BLE_ST_BUSY = 1u << 8,
};

// ---- cykl zycia (app/app) ----
// Raz w appSetup(): NVS kalkble, hooki transportu. Stos NimBLE NIE startuje.
void bleInit();
// Po wpisaniu kodu AI (wejscie w menu): start stosu wg trybu (Wyl./AI/Zawsze).
void bleEnterAiMode();
// Przed runCalculator(): tryb AI -> stos stop; Zawsze -> RECONNECT, sesja zablokowana.
void bleEnterCalcMode();
// Panic (ui/panic): bye{panic} (<= 20 ms), RST tuneli, rozlaczenie, advertising OFF.
void blePanic();
// Auto-usypianie (hw/power): rozlaczenie + advertising OFF / po wybudzeniu RECONNECT.
void bleOnSleep();
void bleOnWake();
// Trwa transfer (tunel, OTA, blob) — hw/power nie usypia.
bool bleTransferActive();
// Reset fabryczny (data/factory_reset): bondy NimBLE + namespace kalkble.
void bleFactoryReset();

// ---- stan UI (7.2) ----
void bleSetState(uint16_t st);
uint16_t bleState();

// ---- ustawienia ----
uint8_t bleMode();
void bleSetMode(uint8_t m);
uint8_t bleNetPref();
void bleSetNetPref(uint8_t p);
bool bleStackRunning();

// ---- telefon ----
bool bleConnected();     // sesja po hello
bool blePhoneOnline();   // + telefon ma internet (hello.net / evt net)
bool bleHasBonds();
void blePhoneName(char* out, size_t n);   // nazwa z hello, ASCII (OLED)
void bleAdvertiseFast();                  // RECONNECT 30 ms (czekanie na telefon, 10.3)

// ---- „Internet przez telefon" (rozdz. 10) ----
// Przypina biezace zadanie do tunelu: WiFiClientSecure w tym zadaniu laczy sie
// przez telefon (kalkTransportActive()). Zwraca false, gdy telefon niegotowy.
bool bleRelayBegin();
void bleRelayEnd();
// evt solve (bez tresci zadania): phase "connecting"/"sending"/"waiting"/"done"/"queued"/"error".
void bleSolveEvent(const char* phase, bool viaPhone, const char* rid, int http = 0);

// ---- watek UI ----
// Z inputScan(): krotkie akcje UI zlecone przez telefon (ustawienia, kontrast...).
void bleUiPump();
// Dialog modalny dla telefonu czeka (sec.*, ota.prepare, queue.flush) —
// uruchamia go tylko menu glowne i ekran Telefon (stany menu/phone).
bool bleModalPending();
void bleModalRun(U8G2& d);
