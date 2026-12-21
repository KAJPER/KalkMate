// ble/proto/km_session.cpp — tabela komend, polityka, wersje, limit prob.
#include "ble/proto/km_session.h"

#include <cstring>

namespace km {

const char* stateName(uint16_t st) {
    switch (st) {
        case ST_CALC: return "calc";
        case ST_MENU: return "menu";
        case ST_PHONE: return "phone";
        case ST_SETTINGS: return "settings";
        case ST_SOLVE: return "solve";
        case ST_CAMERA: return "camera";
        case ST_OTA: return "ota";
        case ST_PAIRING: return "pairing";
        default: return "busy";
    }
}

namespace {

constexpr uint16_t MP = ST_MENU | ST_PHONE;
constexpr uint16_t NO_SC = ST_STAR & ~(ST_SOLVE | ST_CAMERA);       // „* poza solve, camera"
constexpr uint16_t NO_SCS = ST_STAR & ~(ST_SETTINGS | ST_CAMERA | ST_SOLVE);

// Kolumny Unl./Stany 1:1 z rozdz. 9.1–9.8.
const CmdSpec kCmds[] = {
    {CmdId::Hello, "hello", false, ST_ALL, false, false},
    {CmdId::Ping, "ping", false, ST_ALL, true, false},
    {CmdId::AuthUnlock, "auth.unlock", false, ST_ALL, false, false},
    {CmdId::AuthLock, "auth.lock", false, ST_ALL, false, false},
    {CmdId::Bye, "bye", false, ST_ALL, false, false},
    {CmdId::StatusGet, "status.get", false, ST_ALL, true, false},
    {CmdId::AccountRefresh, "account.refresh", true, NO_SC, false, false},
    {CmdId::FwInfo, "fw.info", true, ST_ALL, false, false},
    {CmdId::SettingsGet, "settings.get", true, ST_ALL, false, false},
    {CmdId::SettingsSet, "settings.set", true, NO_SCS, false, false},
    {CmdId::BleGet, "ble.get", true, ST_ALL, false, false},
    {CmdId::BleSet, "ble.set", true, ST_STAR, false, false},
    {CmdId::SecSetAiCode, "sec.setAiCode", true, MP, false, false},
    {CmdId::SecSetPanicKey, "sec.setPanicKey", true, MP, false, false},
    {CmdId::WifiList, "wifi.list", true, ST_ALL, false, false},
    {CmdId::WifiAdd, "wifi.add", true, NO_SC, false, false},
    {CmdId::WifiForget, "wifi.forget", true, NO_SC, false, false},
    {CmdId::WifiScan, "wifi.scan", true, NO_SC, false, false},
    {CmdId::BondsList, "bonds.list", true, ST_ALL, false, false},
    {CmdId::BondsRemove, "bonds.remove", true, ST_STAR, false, false},
    {CmdId::HistList, "hist.list", true, ST_STAR, false, false},
    {CmdId::HistGet, "hist.get", true, ST_STAR, false, true},
    {CmdId::NotesList, "notes.list", true, ST_STAR, false, false},
    {CmdId::NotesGet, "notes.get", true, ST_STAR, false, false},
    {CmdId::NotesPut, "notes.put", true, NO_SC, false, false},
    {CmdId::NotesDelete, "notes.delete", true, NO_SC, false, false},
    {CmdId::NotesSync, "notes.sync", true, NO_SC, false, false},
    {CmdId::TestsList, "tests.list", true, ST_STAR, false, false},
    {CmdId::TestsGet, "tests.get", true, ST_STAR, false, true},
    {CmdId::TestsSync, "tests.sync", true, NO_SC, false, false},
    {CmdId::QueueList, "queue.list", true, ST_STAR, false, false},
    {CmdId::QueueFlush, "queue.flush", true, MP, false, false},
    {CmdId::DiagEvlog, "diag.evlog", true, ST_STAR, false, true},
    {CmdId::FwTicket, "fw.ticket", true, NO_SC, false, false},
    {CmdId::OtaPrepare, "ota.prepare", true, MP | ST_OTA, false, true},
    {CmdId::OtaStatus, "ota.status", true, ST_ALL, true, false},
    {CmdId::OtaCommit, "ota.commit", true, ST_OTA, false, false},
    {CmdId::OtaAbort, "ota.abort", true, ST_OTA, false, false},
};

}  // namespace

const CmdSpec* findCmd(const char* name) {
    if (!name) return nullptr;
    for (const CmdSpec& c : kCmds) {
        if (strcmp(c.name, name) == 0) return &c;
    }
    return nullptr;
}

const CmdSpec* cmdSpec(CmdId id) {
    for (const CmdSpec& c : kCmds) {
        if (c.id == id) return &c;
    }
    return nullptr;
}

PolicyResult checkPolicy(const CmdSpec* spec, bool helloDone, bool locked, uint16_t state) {
    if (!spec) return PolicyResult::UnknownCmd;
    if (!helloDone && spec->id != CmdId::Hello) return PolicyResult::NeedHello;
    if (locked && spec->unlock) return PolicyResult::Locked;
    if ((spec->states & state) == 0) return PolicyResult::Busy;
    return PolicyResult::Ok;
}

int negotiateVersion(int pTel, int pmTel, int pK, int pmK) {
    const int sel = pTel < pK ? pTel : pK;
    const int floor = pmTel > pmK ? pmTel : pmK;
    return sel >= floor ? sel : -1;
}

bool AuthGuard::lockedOut(uint32_t nowMs) const {
    return locking_ && (int32_t)(lockUntil_ - nowMs) > 0;
}

uint32_t AuthGuard::retryAfterMs(uint32_t nowMs) const {
    return lockedOut(nowMs) ? lockUntil_ - nowMs : 0;
}

AuthGuard::Result AuthGuard::attempt(bool codeOk, uint32_t nowMs) {
    if (lockedOut(nowMs)) return Result::Lockout;   // bez sprawdzania kodu
    if (codeOk) {
        reset();
        return Result::Ok;
    }
    failures_++;
    if (failures_ >= kFreeTries) {
        // 5. bledna -> 60 s, kazda kolejna podwaja (max 1 h).
        uint32_t ms = kBaseLockMs;
        for (int k = kFreeTries; k < failures_ && ms < kMaxLockMs; k++) ms *= 2;
        if (ms > kMaxLockMs) ms = kMaxLockMs;
        lockUntil_ = nowMs + ms;
        locking_ = true;
        return Result::Lockout;
    }
    return Result::Bad;
}

bool ctEqual(const char* a, const char* b, size_t maxLen) {
    // Zawsze maxLen iteracji; roznica dlugosci tez daje niezgodnosc.
    uint8_t diff = 0;
    bool endA = false, endB = false;
    for (size_t i = 0; i < maxLen; i++) {
        const uint8_t ca = endA ? 0 : (uint8_t)a[i];
        const uint8_t cb = endB ? 0 : (uint8_t)b[i];
        diff |= (uint8_t)(ca ^ cb);
        if (ca == 0) endA = true;
        if (cb == 0) endB = true;
    }
    // Napis dluzszy niz maxLen — niezgodnosc (kody AI maja <= 11 znakow).
    if (!endA || !endB) diff |= 1;
    return diff == 0;
}

}  // namespace km
