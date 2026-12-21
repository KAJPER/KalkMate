import Foundation

/// Powód przerwania strumienia przez nadawcę (errata p.10) — RST `{"err", "detail"}`.
public struct StreamFailure: Equatable, Sendable {
    public let err: String
    public let detail: String?

    public init(err: String, detail: String? = nil) {
        self.err = err
        self.detail = detail
    }
}

/// Nadawca strumienia DATA z oknem kredytowym, blokami z CRC32 i ponowieniami (rozdz. 6.5).
///
/// Bufor trzyma bajty od ostatniego potwierdzonego offsetu (`acked`), więc po NAK
/// albo timeoucie można nadać je ponownie. Dla OTA cały plik jest dopisywany od razu,
/// dla tunelu — porcjami z gniazda (blok kończy się też, gdy nie ma więcej danych: „flush”).
public struct StreamSender: Sendable {
    public enum TickAction: Equatable, Sendable {
        /// Cofnięto do `acked` — wywołaj `nextFrames`, aby nadać ponownie.
        case retransmit
        /// Okno 0 — wyślij sondę (DATA `len = 0` bez flag).
        case probe(Frame)
        /// 5 kolejnych timeoutów (albo wcześniejszy błąd z `handleNak`) — wyślij tę ramkę RST
        /// i zamknij strumień; powód w `failure`.
        case failed(Frame)
    }

    public static let ackTimeout: TimeInterval = 2
    public static let maxTimeouts = 5
    public static let probeInterval: TimeInterval = 2
    /// Errata p.10: tyle kolejnych NAK bez postępu → RST `E_TIMEOUT {detail:"nak_limit"}`.
    public static let maxNaks = 16

    public let chan: UInt16
    public let gen: UInt16
    public let block: Int
    public private(set) var acked: UInt32
    public private(set) var sent: UInt32
    public private(set) var window: UInt32
    /// Nadawca nie ma więcej danych (po nadaniu wszystkiego wyśle LAST).
    public private(set) var finished = false
    /// Ramka LAST została nadana.
    public private(set) var lastSent = false
    /// LAST potwierdzony przez odbiorcę — strumień zakończony.
    public private(set) var completed = false
    /// Kolejne NAK bez postępu (errata p.10).
    public private(set) var naks = 0
    /// Ustawione, gdy strumień trzeba przerwać (RST).
    public private(set) var failure: StreamFailure?

    private var buffer = Data()          // bajty [acked, acked + buffer.count)
    private var blockStart: UInt32
    private var blockCRC = CRC32()
    private var hi: UInt32               // najwyższy nadany offset (koniec ramki) — walidacja ACK/NAK
    private var lastTxAt: TimeInterval = 0
    private var lastProbeAt: TimeInterval = 0
    private var timeouts = 0

    public init(chan: UInt16, gen: UInt16, startOffset: UInt32 = 0, window: UInt32, block: Int = 4096) {
        self.chan = chan
        self.gen = gen
        self.block = max(1, block)
        self.acked = startOffset
        self.sent = startOffset
        self.blockStart = startOffset
        self.hi = startOffset
        self.window = window
    }

    /// Łączna liczba bajtów strumienia znana nadawcy (potwierdzone + w buforze).
    public var total: UInt32 { acked + UInt32(buffer.count) }
    public var unsentCount: Int { Int(total - sent) }
    public var inFlight: UInt32 { sent - acked }
    /// Bajty w buforze (do ograniczania odczytu z gniazda).
    public var bufferedCount: Int { buffer.count }

    public mutating func append(_ data: Data) {
        precondition(!finished, "append po finish")
        buffer.append(data)
    }

    public mutating func finish() { finished = true }

    /// Ramki, które wolno teraz nadać (okno, granice bloków, flush, LAST).
    public mutating func nextFrames(maxPayload: Int, now: TimeInterval) -> [Frame] {
        guard !completed, failure == nil, !lastSent, maxPayload > 0 else { return [] }
        var out: [Frame] = []
        while !lastSent {
            let avail = Int(total - sent)
            guard window > inFlight else { break }
            let room = Int(window - inFlight)
            let blockRemain = Int(blockStart) + block - Int(sent)
            let len = min(maxPayload, avail, room, blockRemain)
            if len == 0 {
                // Koniec strumienia bez danych w bieżącym bloku: pusta ramka LAST|BLOCK_END|CRC.
                if avail == 0 && finished {
                    out.append(Frame(type: .data, flags: [.last, .blockEnd, .crc], chan: chan, seq: gen,
                                     off: sent, payload: Data(), crc: blockCRC.value))
                    closeBlock()
                    lastSent = true
                }
                break
            }
            let start = Int(sent - acked)
            let payload = buffer.subdata(in: start..<(start + len))
            blockCRC.update(payload)
            let off = sent
            sent += UInt32(len)
            hi = max(hi, sent)
            let blockFull = Int(sent - blockStart) >= block
            let noMore = sent == total
            // Errata 2: blok kończy się też, gdy ramka wyczerpuje okno — inaczej odbiorca nie
            // potwierdzi (ACK tylko na BLOCK_END) i transfer stanie do timeoutu.
            let windowFull = len == room
            var flags: FrameFlags = []
            var crc: UInt32?
            if blockFull || noMore || windowFull {
                flags = [.blockEnd, .crc]
                if noMore && finished {
                    flags.insert(.last)
                    lastSent = true
                }
                crc = blockCRC.value
                closeBlock()
            }
            out.append(Frame(type: .data, flags: flags, chan: chan, seq: gen, off: off, payload: payload, crc: crc))
        }
        if !out.isEmpty { lastTxAt = now }
        return out
    }

    private mutating func closeBlock() {
        blockStart = sent
        blockCRC = CRC32()
    }

    /// ACK(off, window) od odbiorcy. Spóźniony (< `acked`) albo niemożliwy (> najwyższy
    /// nadany offset) — ignorowany.
    public mutating func handleAck(off: UInt32, window: UInt32, now: TimeInterval) {
        guard failure == nil, off >= acked, off <= hi else { return }
        advance(to: off, now: now)
        self.window = window
        if lastSent && acked == total { completed = true }
    }

    /// Potwierdzone bajty do `off` (ACK albo niejawnie NAK).
    private mutating func advance(to off: UInt32, now: TimeInterval) {
        if off > acked {
            timeouts = 0
            naks = 0
            lastTxAt = now
        }
        buffer.removeSubrange(0..<Int(off - acked))
        acked = off
        if blockStart < off {
            // ACK/NAK dla danych nadanych przed cofnięciem (timeout): odbiorca ma już bajty
            // do `off` — bieżący blok zaczynamy od nowa od `off`.
            sent = off
            blockStart = off
            blockCRC = CRC32()
        }
    }

    /// NAK(off) wg erraty p.10: `off` < `acked` → spóźniony, ignoruj; `off` > najwyższy nadany
    /// offset → błąd protokołu (`E_PROTO {detail:"nak"}`); inaczej `off` = potwierdzone bajty
    /// (niejawny ACK, okno bez zmian) i cofnięcie do `off`. `maxNaks` kolejnych NAK bez postępu
    /// → `E_TIMEOUT {detail:"nak_limit"}`. Zwraca ramkę RST do wysłania albo nil.
    @discardableResult
    public mutating func handleNak(off: UInt32, now: TimeInterval) -> Frame? {
        guard !completed, failure == nil else { return nil }
        if off < acked { return nil }
        if off > hi { return fail(StreamFailure(err: "E_PROTO", detail: "nak")) }
        advance(to: off, now: now)
        naks += 1
        if naks >= StreamSender.maxNaks { return fail(StreamFailure(err: "E_TIMEOUT", detail: "nak_limit")) }
        rewind()
        lastTxAt = now
        return nil
    }

    private mutating func fail(_ f: StreamFailure) -> Frame {
        failure = f
        completed = true
        return rstFrame
    }

    /// Ramka RST dla `failure`.
    public var rstFrame: Frame {
        Frame.rst(chan: chan, gen: gen, err: failure?.err ?? "E_TIMEOUT", detail: failure?.detail)
    }

    private mutating func rewind() {
        sent = acked
        blockStart = acked
        blockCRC = CRC32()
        lastSent = false
    }

    /// Wywoływane okresowo (np. co 200 ms).
    public mutating func tick(now: TimeInterval) -> TickAction? {
        guard !completed else { return nil }   // także po błędzie z handleNak (obsłużył go wołający)
        if window == 0 {
            guard now - lastProbeAt >= StreamSender.probeInterval else { return nil }
            lastProbeAt = now
            return .probe(Frame(type: .data, chan: chan, seq: gen, off: sent))
        }
        let waiting = sent > acked || lastSent
        guard waiting, now - lastTxAt >= StreamSender.ackTimeout else { return nil }
        timeouts += 1
        if timeouts >= StreamSender.maxTimeouts {
            return .failed(fail(StreamFailure(err: "E_TIMEOUT")))
        }
        rewind()
        lastTxAt = now
        return .retransmit
    }
}

/// Odbiorca strumienia DATA (rozdz. 6.5): kolejność, CRC bloków, ACK/NAK, sondy.
public struct StreamReceiver: Sendable {
    public struct Result: Equatable, Sendable {
        /// Bajty zatwierdzone (poprawny blok) — do zapisania / przekazania dalej.
        public var data = Data()
        /// Ramka odpowiedzi (ACK albo NAK) do wysłania na przeciwnej charakterystyce.
        public var reply: Frame?
        /// Odebrano koniec strumienia (LAST w poprawnym bloku).
        public var finished = false
    }

    public static let nakInterval: TimeInterval = 0.5

    public let chan: UInt16
    public private(set) var gen: UInt16
    public private(set) var committed: UInt32
    public private(set) var expected: UInt32
    public private(set) var finished = false
    /// Okno ogłaszane nadawcy; aktualizuj przez `updateWindow`.
    public private(set) var window: UInt32

    private var blockBuffer = Data()
    private var blockCRC = CRC32()
    private var lastNakAt: TimeInterval = -1000
    /// NAK wysłany, a nadawca jeszcze nie nadał od `committed`.
    private var nakPending = false
    /// Liczba odrzuconych bloków (zły CRC).
    public private(set) var badBlocks = 0

    public init(chan: UInt16, gen: UInt16 = 1, startOffset: UInt32 = 0, window: UInt32 = 65536) {
        self.chan = chan
        self.gen = gen
        self.committed = startOffset
        self.expected = startOffset
        self.window = window
    }

    /// Reguły odbiorcy wg erraty p.10 (kolejność sprawdzeń ma znaczenie).
    public mutating func accept(_ frame: Frame, now: TimeInterval) -> Result {
        var r = Result()
        guard frame.type == .data, frame.chan == chan, frame.seq == gen else { return r }
        let blockEnd = frame.flags.contains(.blockEnd)
        // Sonda przy oknie 0: odpowiedz bieżącym ACK (także po zakończeniu).
        if frame.payload.isEmpty && frame.flags.isEmpty {
            r.reply = ack
            return r
        }
        if finished {
            // Zduplikowany koniec bloku / LAST po zakończeniu (zgubiony końcowy ACK) — ponów ACK;
            // pozostałe ramki ignoruj.
            if blockEnd { r.reply = ack }
            return r
        }
        if frame.off < expected {
            // Duplikat (np. po cofnięciu nadawcy) — bez NAK. Duplikat końca już zatwierdzonego
            // bloku → ponów ACK (zgubiony ACK).
            if blockEnd && UInt64(frame.off) + UInt64(frame.payload.count) <= UInt64(committed) { r.reply = ack }
            return r
        }
        if frame.off > expected {
            r.reply = nak(now: now) // luka
            return r
        }
        nakPending = false
        blockBuffer.append(frame.payload)
        blockCRC.update(frame.payload)
        expected += UInt32(frame.payload.count)
        if frame.flags.contains(.last) && !blockEnd {
            r.reply = nak(now: now) // LAST wymaga BLOCK_END|CRC
            return r
        }
        guard blockEnd else { return r }
        guard frame.flags.contains(.crc), frame.crc == blockCRC.value else {
            badBlocks += 1
            r.reply = nak(now: now)
            return r
        }
        r.data = blockBuffer
        committed = expected
        blockBuffer = Data()
        blockCRC = CRC32()
        if frame.flags.contains(.last) {
            finished = true
            r.finished = true
        }
        r.reply = ack
        return r
    }

    private var ack: Frame { .ack(chan: chan, gen: gen, off: committed, window: window) }

    /// Porzuć niepełny blok i poproś o nadanie od `committed`. Gdy poprzedni NAK jest jeszcze
    /// „w toku” (nadawca się nie cofnął) — powtórz najwcześniej po 500 ms.
    private mutating func nak(now: TimeInterval) -> Frame? {
        expected = committed
        blockBuffer = Data()
        blockCRC = CRC32()
        if nakPending && now - lastNakAt < StreamReceiver.nakInterval { return nil }
        nakPending = true
        lastNakAt = now
        return .nak(chan: chan, gen: gen, off: committed)
    }

    /// Zmiana okna (np. zwolnił się bufor gniazda). Zwraca ACK do wysłania, gdy okno
    /// wcześniej było zamknięte (0), a teraz jest otwarte.
    public mutating func updateWindow(_ newWindow: UInt32) -> Frame? {
        let wasClosed = window == 0
        window = newWindow
        guard wasClosed, newWindow > 0, !finished else { return nil }
        return .ack(chan: chan, gen: gen, off: committed, window: newWindow)
    }
}
