#pragma once
// ========================================================================
// ble/proto/km_ctrl.h — wiadomosci CTRL (REQ/RESP/EVT/ERR): reasemblacja
// fragmentow i podzial na ramki. docs/ble-protocol.md rozdz. 6.4.
// Czyste C++ (testy hostowe). Czas wstrzykiwany (nowMs), bez zegara IDF.
// ========================================================================
#include <cstddef>
#include <cstdint>

#include "ble/proto/km_frame.h"

namespace km {

// Kody bledow warstwy ramek (payload ramki ERR: {"err":"E_..."}).
enum class CtrlErr : uint8_t { None, Proto, TooBig, Crc, ReasmTimeout };
const char* ctrlErrName(CtrlErr e);   // "E_PROTO", "E_TOO_BIG", "E_CRC", "E_REASM_TIMEOUT"

class CtrlReassembler {
 public:
    enum class Kind : uint8_t { None, Message, Error };
    struct Out {
        Kind kind = Kind::None;
        uint8_t type = 0;            // REQ/RESP/EVT/ERR
        uint16_t seq = 0;
        const uint8_t* data = nullptr;   // wazne do nastepnego push()
        size_t len = 0;
        CtrlErr err = CtrlErr::None;     // dla Kind::Error -> wyslij ramke ERR z tym seq
    };

    // buf = bufor na cala wiadomosc (cap = maxMsg, w PSRAM); +1 B na NUL.
    void init(uint8_t* buf, size_t cap);
    void reset();
    // Ramka CTRL (typ sprawdzony wczesniej przez frameTypeAllowed).
    Out push(const FrameView& f, uint32_t nowMs);
    // Wolac cyklicznie: brak kolejnego fragmentu przez 2 s -> E_REASM_TIMEOUT.
    Out tick(uint32_t nowMs);
    bool busy() const { return active_; }

 private:
    Out fail(uint16_t seq, CtrlErr e, bool swallowRest);
    uint8_t* buf_ = nullptr;
    size_t cap_ = 0;
    bool active_ = false;
    uint8_t type_ = 0;
    uint16_t seq_ = 0;
    size_t len_ = 0;
    uint32_t lastMs_ = 0;
    // Po E_TOO_BIG/E_PROTO reszte fragmentow tej wiadomosci polykamy po cichu
    // (jeden ERR na wiadomosc, nie jeden na fragment).
    bool dropping_ = false;
    uint16_t dropSeq_ = 0;
};

// Podzial wiadomosci na ramki: FIRST na pierwszej, LAST|CRC na ostatniej,
// CRC32 z calej wiadomosci (6.4). Uzycie: begin(); while (next(...)) wyslij.
class CtrlFragmenter {
 public:
    void begin(uint8_t type, uint16_t seq, const uint8_t* msg, size_t len, size_t maxPayload);
    // Koduje kolejna ramke do out. false = koniec (albo blad: za maly cap).
    bool next(uint8_t* out, size_t cap, size_t& outLen);
    bool done() const { return done_; }

 private:
    uint8_t type_ = 0;
    uint16_t seq_ = 0;
    const uint8_t* msg_ = nullptr;
    size_t len_ = 0;
    size_t off_ = 0;
    size_t maxPayload_ = 0;
    uint32_t crc_ = 0;
    bool done_ = true;
};

// Przestrzen seq (6.4): telefon 0x0001..0x7FFF, kalkulator 0x8000..0xFFFE.
class SeqGen {
 public:
    explicit SeqGen(bool calculator) : lo_(calculator ? 0x8000 : 0x0001), hi_(calculator ? 0xFFFE : 0x7FFF), next_(lo_) {}
    uint16_t next() {
        const uint16_t v = next_;
        next_ = (next_ >= hi_) ? lo_ : (uint16_t)(next_ + 1);
        return v;
    }
    static bool isPhoneSeq(uint16_t s) { return s >= 0x0001 && s <= 0x7FFF; }
    static bool isCalcSeq(uint16_t s) { return s >= 0x8000 && s <= 0xFFFE; }

 private:
    uint16_t lo_, hi_, next_;
};

}  // namespace km
