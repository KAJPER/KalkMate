#pragma once
// ========================================================================
// ble/proto/km_stream.h — strumienie DATA/ACK/NAK/RST: bloki z CRC32,
// okno kredytowe, NAK, ponowienia po 2 s, generacje (wznawianie OTA).
// docs/ble-protocol.md rozdz. 6.5 + errata p.10 (jedna regula NAK/wznawiania
// dla FW/IOS/AND/SIM). Czyste C++ (testy hostowe).
// ========================================================================
#include <cstddef>
#include <cstdint>

#include "ble/proto/km_frame.h"

namespace km {

// ---------------------------------------------------------------------
// Odbiorca (strumien telefon -> kalkulator: OTA, tunel w dol).
// ---------------------------------------------------------------------
class StreamSink {
 public:
    virtual ~StreamSink() = default;
    // Zweryfikowany blok (CRC OK) od offsetu off. Trwale przyjecie danych
    // (np. Update.write + SHA). nullptr = OK, inaczej kod bledu "E_..." -> RST.
    virtual const char* commit(uint32_t off, const uint8_t* data, size_t len, bool last) = 0;
    // Biezace okno odbiorcy (wolne miejsce) wysylane w ACK.
    virtual uint32_t window() = 0;
};

struct StreamAction {
    enum Kind : uint8_t { None, Ack, Nak, Rst };
    Kind kind = None;
    uint32_t off = 0;        // ACK: potwierdzone bajty; NAK: od ktorego nadac
    uint32_t window = 0;     // ACK
    const char* err = nullptr;   // RST: kod bledu
    bool finished = false;   // ACK po ostatnim bloku (LAST)
};

class StreamRx {
 public:
    // blockBuf: bufor bloku (cap >= block z hello), w PSRAM.
    void init(uint8_t* blockBuf, size_t blockCap);
    // Otwarcie / wznowienie (gen+1, startOff = potwierdzone bajty).
    void open(uint16_t chan, uint16_t gen, uint32_t startOff);
    StreamAction onData(const FrameView& f, uint32_t nowMs, StreamSink& sink);
    // Biezacy ACK (np. po zwolnieniu bufora tunelu: okno 0 -> > 0).
    StreamAction currentAck(StreamSink& sink) const;

    uint16_t chan() const { return chan_; }
    uint16_t gen() const { return gen_; }
    uint32_t committed() const { return committed_; }
    bool finished() const { return finished_; }

 private:
    StreamAction nak(uint32_t nowMs);
    uint8_t* buf_ = nullptr;
    size_t cap_ = 0;
    uint16_t chan_ = 0;
    uint16_t gen_ = 0;
    uint32_t committed_ = 0;   // poczatek biezacego bloku = potwierdzone bajty
    uint32_t expected_ = 0;    // committed_ + bajty zbuforowane w bloku
    uint32_t blockCrc_ = 0;
    uint32_t lastNakMs_ = 0;
    bool nakPending_ = false;  // NAK wyslany, nadawca jeszcze nie nadal od committed_
    bool finished_ = false;
};

// ---------------------------------------------------------------------
// Nadawca (strumien kalkulator -> telefon: blob, tunel w gore).
// ---------------------------------------------------------------------
class StreamSource {
 public:
    virtual ~StreamSource() = default;
    // Kopiuje do len bajtow od offsetu off; zwraca liczbe skopiowanych.
    // Dane od potwierdzonego offsetu MUSZA byc dostepne (ponowienia).
    virtual size_t read(uint32_t off, uint8_t* dst, size_t len) = 0;
    // Koniec znanych danych (offset za ostatnim bajtem dostepnym teraz).
    virtual uint32_t avail() = 0;
    // true = po avail() nic juz nie przyjdzie (koniec strumienia / FIN).
    virtual bool ended() = 0;
};

class StreamTx {
 public:
    void open(uint16_t chan, uint16_t gen, uint32_t startOff, uint32_t window, uint32_t block);
    // Kolejna ramka do wyslania (DATA albo sonda przy oknie 0).
    // false = teraz nic (okno pelne / brak danych / koniec).
    bool next(uint8_t* out, size_t cap, size_t maxPayload, uint32_t nowMs, StreamSource& src, size_t& outLen);
    void onAck(uint32_t off, uint32_t window);
    // Errata p.10: off < acked -> ignoruj; off > najwyzszy nadany -> blad
    // (E_PROTO {detail:"nak"}); inaczej niejawny ACK(off) i cofniecie do off.
    // kNakMaxNoProgress kolejnych NAK bez postepu -> E_TIMEOUT {detail:"nak_limit"}.
    // false = strumien przerwany: wyslij RST z failErr()/failDetail().
    bool onNak(uint32_t off);
    // Timeout ACK (2 s): cofniecie do potwierdzonego. false = 5 kolejnych
    // timeoutow (albo wczesniejszy blad z onNak) -> RST z failErr().
    bool tick(uint32_t nowMs);

    bool done() const { return done_; }
    // Potwierdzono nowe bajty: 2 s na nastepny ACK liczymy od teraz (jak w aplikacji).
    void touch(uint32_t nowMs) { lastSendMs_ = nowMs; }
    uint32_t acked() const { return acked_; }
    uint32_t sent() const { return sent_; }
    uint32_t window() const { return window_; }
    uint16_t chan() const { return chan_; }
    uint16_t gen() const { return gen_; }
    int timeouts() const { return timeouts_; }
    int naks() const { return naks_; }
    bool failed() const { return failErr_ != nullptr; }
    const char* failErr() const { return failErr_; }         // "E_TIMEOUT" / "E_PROTO" / nullptr
    const char* failDetail() const { return failDetail_; }   // "nak_limit" / "nak" / nullptr

 private:
    void rewind();
    void advance(uint32_t off);
    uint16_t chan_ = 0;
    uint16_t gen_ = 0;
    uint32_t block_ = kBlock;
    uint32_t window_ = 0;
    uint32_t acked_ = 0;
    uint32_t sent_ = 0;
    uint32_t hi_ = 0;          // najwyzszy nadany offset (koniec ramki) — walidacja ACK/NAK
    uint32_t blockStart_ = 0;
    uint32_t crcState_ = 0;
    uint32_t lastSendMs_ = 0;
    uint32_t lastProbeMs_ = 0;
    bool probeSent_ = false;
    bool lastSent_ = false;
    uint32_t lastOff_ = 0;     // offset konca strumienia (po LAST)
    bool done_ = false;
    int timeouts_ = 0;
    int naks_ = 0;             // kolejne NAK bez postepu
    const char* failErr_ = nullptr;
    const char* failDetail_ = nullptr;
};

}  // namespace km
