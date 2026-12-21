#pragma once
// ========================================================================
// ble/proto/km_session.h — logika sesji BLE niezalezna od sprzetu:
// stany kalkulatora (7.2), tabela komend z kolumnami Unl./Stany (rozdz. 9),
// negocjacja wersji (7.4), ochrona auth.unlock przed zgadywaniem (7.3),
// porownanie kodu w stalym czasie. Czyste C++ (testy hostowe).
// ========================================================================
#include <cstddef>
#include <cstdint>

namespace km {

// ---- stany kalkulatora (7.2) — bity, zeby tabela komend miala maske ----
enum CalcState : uint16_t {
    ST_CALC     = 1u << 0,
    ST_MENU     = 1u << 1,
    ST_PHONE    = 1u << 2,
    ST_SETTINGS = 1u << 3,
    ST_SOLVE    = 1u << 4,
    ST_CAMERA   = 1u << 5,
    ST_OTA      = 1u << 6,
    ST_PAIRING  = 1u << 7,
    ST_BUSY     = 1u << 8,
};
constexpr uint16_t ST_ALL = 0x01FF;
constexpr uint16_t ST_STAR = ST_ALL & ~(ST_OTA | ST_PAIRING);   // „*" z rozdz. 9

const char* stateName(uint16_t st);   // "calc", "menu", ...

// ---- tabela komend (rozdz. 9) ----
enum class CmdId : uint8_t {
    Unknown = 0,
    Hello, Ping, AuthUnlock, AuthLock, Bye,
    StatusGet, AccountRefresh, FwInfo,
    SettingsGet, SettingsSet, BleGet, BleSet,
    SecSetAiCode, SecSetPanicKey,
    WifiList, WifiAdd, WifiForget, WifiScan,
    BondsList, BondsRemove,
    HistList, HistGet, NotesList, NotesGet, NotesPut, NotesDelete, NotesSync,
    TestsList, TestsGet, TestsSync, QueueList, QueueFlush, DiagEvlog,
    FwTicket, OtaPrepare, OtaStatus, OtaCommit, OtaAbort,
    Count
};

struct CmdSpec {
    CmdId id;
    const char* name;
    bool unlock;          // kolumna Unl. (status.get: „czesciowo" = false)
    uint16_t states;      // dozwolone stany
    bool immediate;       // obslugiwane od razu (6.4: ping, status.get, ota.status)
    bool stream;          // wymaga strumienia (13.1: E_BUSY przy duzych transferach Wi-Fi)
};

const CmdSpec* findCmd(const char* name);
const CmdSpec* cmdSpec(CmdId id);

enum class PolicyResult : uint8_t { Ok, UnknownCmd, NeedHello, Locked, Busy };
// Kolejnosc sprawdzen: nieznana -> przed hello -> zablokowana sesja -> stan.
// helloDone=false: dozwolone tylko hello (7.1 p.6).
PolicyResult checkPolicy(const CmdSpec* spec, bool helloDone, bool locked, uint16_t state);

// ---- wersje (7.4) ----
// Zwraca wybrana wersje albo -1 (E_PROTO {detail:"version"}).
int negotiateVersion(int pTel, int pmTel, int pK, int pmK);

// ---- auth.unlock: limit prob (7.3) ----
class AuthGuard {
 public:
    static constexpr int kFreeTries = 5;
    static constexpr uint32_t kBaseLockMs = 60000;
    static constexpr uint32_t kMaxLockMs = 3600000;

    enum class Result : uint8_t { Ok, Bad, Lockout };
    // Sprawdz kod (codeOk policzone przez ctEqual) w chwili nowMs.
    Result attempt(bool codeOk, uint32_t nowMs);
    // W blokadzie? (nie sprawdza kodu)
    bool lockedOut(uint32_t nowMs) const;
    uint32_t retryAfterMs(uint32_t nowMs) const;
    int left() const { return failures_ >= kFreeTries ? 0 : kFreeTries - failures_; }
    void reset() { failures_ = 0; lockUntil_ = 0; locking_ = false; }   // poprawny kod (BLE lub klawiatura)
    int failures() const { return failures_; }

 private:
    int failures_ = 0;
    uint32_t lockUntil_ = 0;
    bool locking_ = false;
};

// Porownanie napisow w stalym czasie (dlugosc tez nie wycieka przez czas petli).
bool ctEqual(const char* a, const char* b, size_t maxLen = 32);

}  // namespace km
