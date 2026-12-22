#pragma once
// ========================================================================
// ble/ble_priv.h — wewnetrzny kontrakt miedzy plikami ble/* i ui/phone_screen.
// Nie includowac spoza modulu BLE (publiczne API: ble/ble.h).
// ========================================================================
#include <cstddef>
#include <cstdint>

#include "ble/proto/km_stream.h"

class KalkTransport;

// ---------------------------------------------------------------------
// Sesja (jedno polaczenie). Pisze watek NimBLE (polaczenie/szyfrowanie)
// i bleRpc (hello, unlock); czytaja wszyscy — pola proste, volatile.
// ---------------------------------------------------------------------
struct BleSession {
    volatile bool connected = false;
    volatile bool secure = false;       // encrypted && authenticated && bonded && key 16
    volatile bool subscribed = false;   // CCCD CTRL_TX i DATA_TX
    volatile bool helloDone = false;
    volatile bool locked = true;
    volatile bool netOnline = false;
    volatile uint16_t mtu = 23;
    uint16_t connHandle = 0xFFFF;
    char netKind[8] = "none";
    char app[33] = "";      // hello.app (oczyszczone do [A-Za-z0-9./_-])
    char phone[25] = "";    // hello.phone (UTF-8)
    char os[25] = "";
    char bondId[9] = "";
};
extern BleSession g_bleSess;

// ---------------------------------------------------------------------
// ble_core — NimBLE
// ---------------------------------------------------------------------
bool bleCoreStart();
void bleCoreStop();
void bleCoreTick();             // z bleLink co ~20 ms (limity czasu, okno parowania)
bool bleAdvAllowed();           // ble_main: polityka RECONNECT (tryb, AI, panic, uspienie)
bool bleCoreRunning();
// Notyfikacja na CTRL_TX (data=false) albo DATA_TX (data=true). false = brak
// mbufow (BLE_HS_ENOMEM) — ponow po bleCoreWaitTx().
bool bleCoreNotify(bool data, const uint8_t* buf, size_t len);
void bleCoreWaitTx(uint32_t ms);
void bleCoreDisconnect();
// Parametry lacza: transfer (15–30 ms) / spoczynek (45–75 ms, latency 4).
bool bleCoreSetFast(bool fast);   // false = nie teraz (ponow pozniej)
// Advertising wg stanu (PAIRING/RECONNECT/OFF).
void bleCoreAdvUpdate();
void bleCoreAdvFast();          // RECONNECT 30 ms przez 15 s
// Tryb PAIRING (Ustawienia -> Telefon -> Polacz z telefonem), 120 s.
bool bleCorePairingStart();
void bleCorePairingStop();
struct BlePairInfo {
    bool active;
    uint32_t remainingMs;
    int32_t passkey;          // -1 = brak (czekamy na zadanie parowania)
    uint32_t passkeyAtMs;     // millis() wyswietlenia kodu (limit SMP 30 s)
    uint8_t result;           // 0 = trwa, 1 = sukces, 2 = porazka
    char peerName[25];
};
void bleCorePairingInfo(BlePairInfo& out);
void bleCorePairingAck();       // UI pokazalo wynik — wyzeruj result
// Bondy (max 3). id = 8 hex (SHA-256 typu+adresu tozsamosci, 4 B).
struct BleBond {
    char id[9];
    char name[25];
    uint32_t lastSeen;
    bool self;
};
int bleCoreBonds(BleBond* out, int max);
bool bleCoreBondRemove(const char* id);
int bleCoreBondCount();
// Nazwa telefonu dla biezacego bondu (z hello.phone) + lastSeen.
void bleCoreSaveBondName(const char* name, uint32_t unixTime);
// Reset fabryczny: bondy + kalkble (dziala tez przy zatrzymanym stosie).
void bleCoreWipe();

// ---------------------------------------------------------------------
// ble_link — zadanie bleLink (ramki, strumienie)
// ---------------------------------------------------------------------
bool bleLinkStart();
void bleLinkStop();
// Z watku NimBLE: zapis do CTRL_RX (data=false) / DATA_RX (data=true).
void bleLinkOnRx(bool data, const uint8_t* buf, size_t len);
void bleLinkOnConnect();
void bleLinkOnDisconnect();
void bleLinkOnReady();          // secure + subscribed: start licznika hello (10 s)
void bleLinkOnTxDone();         // BLE_GAP_EVENT_NOTIFY_TX
// Wiadomosci CTRL kalkulator -> telefon (kopiowane; wysyla bleLink).
bool bleLinkSendCtrl(uint8_t type, uint16_t seq, const char* json, size_t len);
uint16_t bleLinkNextSeq();
// REQ kalkulator -> telefon z oczekiwaniem na RESP (np. tun.open, 15 s).
bool bleLinkRequest(const char* json, size_t len, char* resp, size_t respCap, uint32_t timeoutMs);
// Blob (rozdz. 9.7): przydziela chan; strumien rusza po wczesniej
// zakolejkowanych RESP. Link przejmuje data (free()). 0 = brak miejsca.
uint16_t bleLinkAllocChan();
bool bleLinkStartBlob(uint16_t chan, uint8_t* data, size_t size);
// Strumien telefon -> kalkulator z ujsciem sink (OTA). chan!=0, gen>=1.
bool bleLinkOpenRx(uint16_t chan, uint16_t gen, uint32_t startOff, km::StreamSink* sink, void (*onReset)(const char* err));
void bleLinkCloseStream(uint16_t chan, const char* rstErr);   // rstErr != nullptr -> RST
bool bleLinkStreamsActive();
// Dialog na OLED w imieniu telefonu -> evt keepalive co 5 s (6.6).
void bleLinkKeepalive(bool on);
// Panic/sleep: bye + RST wszystkich strumieni, potem rozlaczenie.
void bleLinkBye(const char* reason, bool waitSent);

// Tunel (ble_tunnel <-> ble_link). Pierscienie w PSRAM; pola chronione
// mutexem modulu link (bleLinkLock/Unlock).
struct BleTunPipe {
    // kalkulator -> telefon (TLS w gore): dane od potwierdzonego offsetu
    uint8_t* txBuf = nullptr;
    uint32_t txCap = 0;
    uint32_t txBase = 0;       // offset strumienia = potwierdzone bajty
    uint32_t txEnd = 0;        // offset za ostatnim zapisanym bajtem
    bool txFin = false;        // polzamkniecie (DATA z LAST)
    // telefon -> kalkulator
    uint8_t* rxBuf = nullptr;
    uint32_t rxCap = 0;
    uint32_t rxHead = 0;       // licznik zapisanych bajtow (monotoniczny)
    uint32_t rxTail = 0;       // licznik odczytanych bajtow
    bool rxEof = false;        // telefon przyslal LAST (FIN serwera)
    bool reset = false;        // RST albo zerwane lacze
    bool wantAck = false;      // zwolnione miejsce -> nowe okno w ACK
    uint32_t lastWindow = 0;   // ostatnio ogloszone okno
    bool txReady = false;      // RESP tun.open odebrany — mozna nadawac
    uint32_t phoneWindow = 65536;
    bool orphan = false;       // obiekt tunelu zamkniety — link zwalnia pipe
    char err[24] = "";
};
void bleLinkLock();
void bleLinkUnlock();
bool bleLinkTunnelAttach(uint16_t chan, BleTunPipe* pipe);
// Obiekt tunelu konczy prace: link dosyla LAST/RST i zwalnia pipe (free()).
// rst = true -> RST {"err":"E_CANCELLED"}.
void bleLinkTunnelRelease(uint16_t chan, BleTunPipe* pipe, bool rst);
void bleTunPipeFree(BleTunPipe* pipe);
void bleLinkWake();             // nowe dane w pierscieniu / zwolnione miejsce

// ---------------------------------------------------------------------
// ble_rpc — zadanie bleRpc (komendy)
// ---------------------------------------------------------------------
bool bleRpcStart();
void bleRpcStop();
// Pelna wiadomosc REQ od telefonu (kopiowana). false = 4 zadania w toku.
bool bleRpcEnqueue(uint16_t seq, const uint8_t* data, size_t len);
// ping / status.get / ota.status — od razu w watku bleLink (6.4).
bool bleRpcImmediate(uint16_t seq, const uint8_t* data, size_t len);
// EVT od telefonu (net).
void bleRpcOnEvent(const uint8_t* data, size_t len);
void bleRpcOnDisconnect();
// Kod AI wpisany poprawnie na klawiaturze — zeruje licznik prob (7.3).
void bleRpcAuthReset();
// evt state / battery (watek wolajacy dowolny).
void bleRpcSendState(const char* reason);
void bleRpcBatteryTick();       // bleLink co 5 s: evt battery przy zmianie
void bleRpcBatteryCache();      // watek UI (bleUiPump): odczyt baterii (I2C) do cache
// Proba wyslania odpowiedzi bledu (np. E_BUSY przy przepelnieniu kolejki).
void bleRpcSendError(uint16_t seq, const char* err, const char* extraKey = nullptr, const char* extraVal = nullptr);

// ---------------------------------------------------------------------
// ble_tunnel
// ---------------------------------------------------------------------
void bleTunnelInstallHooks();
void bleTunnelAbortAll(const char* err);   // panic / rozlaczenie
int bleTunnelCount();

// ---------------------------------------------------------------------
// ble_ota
// ---------------------------------------------------------------------
// Handlery komend (wolane z bleRpc). Wypelniaja odpowiedz przez writer.
namespace km { class JsonDoc; class JsonWriter; }
// Dodatkowe pola odpowiedzi bledu (np. E_BATTERY {mv,minMv}, E_VERSION {current}).
struct BleErrExtra {
    const char* sKey = nullptr;
    char sVal[24] = "";
    const char* iKey[2] = {nullptr, nullptr};
    int64_t iVal[2] = {0, 0};
};
const char* bleOtaPrepare(const km::JsonDoc& req, km::JsonWriter& w, BleErrExtra& ex);   // nullptr = ok
const char* bleOtaCommit(km::JsonWriter& w, BleErrExtra& ex);
void bleOtaAbort();
void bleOtaStatus(km::JsonWriter& w);
void bleOtaOnDisconnect();
void bleOtaTick();              // 5 min bez wznowienia -> abort
bool bleOtaActive();            // receiving/waiting/verifying
void bleOtaPanic();
// Ekran postepu (watek UI, ui/phone_screen): stan i anulowanie C/CE.
enum : uint8_t { BLE_OTA_IDLE = 0, BLE_OTA_RECEIVING, BLE_OTA_WAITING, BLE_OTA_VERIFYING, BLE_OTA_DONE, BLE_OTA_FAILED };
struct BleOtaUi {
    uint8_t state;
    uint32_t written;
    uint32_t size;
    uint32_t waitLeftMs;      // WAITING: ile zostalo z 5 min
    char version[16];
    char error[24];
};
void bleOtaUiInfo(BleOtaUi& out);
void bleOtaUserCancel();
void bleOtaUiAckFailed();       // blad pokazany na OLED -> IDLE

// ---------------------------------------------------------------------
// Dialogi modalne (ble_rpc <-> ui/phone_screen)
// ---------------------------------------------------------------------
enum class BleModalKind : uint8_t { None, SetAiCode, SetPanicKey, OtaConfirm, QueueFlush, RelayQueue };
struct BleModal {
    BleModalKind kind = BleModalKind::None;
    char arg[40] = "";          // nowy kod AI / nazwa klawisza / wersja OTA
    uint8_t argKey = 0;         // klawisz panic
    bool downgrade = false;     // OTA: starsza wersja
    char current[16] = "";      // OTA: wersja biezaca
    volatile int result = 0;    // 0 = trwa, 1 = OK, -1 = anulowano, -2 = timeout, -3 = blad zapisu
};
// Zlecenie dialogu z bleRpc; czeka do timeoutMs. Zwraca result.
int bleModalRequest(BleModal& m, uint32_t timeoutMs);
// ble_main: polityka i akcje odroczone do watku UI.
bool bleRelayIsBound();         // biezace zadanie przypiete do tunelu
void bleRequestModeChange(uint8_t m);   // ble.set {mode} — wykona bleUiPump
void bleRequestQueueOffer();    // 10.5: „Wyslac N zaleglych zadan przez telefon?"
// Akcja UI (bleUiPump): zastosuj ustawienia z telefonu w watku UI.
struct KalkMateSettings;
bool bleUiApplySettings(const KalkMateSettings& s, uint32_t timeoutMs);
