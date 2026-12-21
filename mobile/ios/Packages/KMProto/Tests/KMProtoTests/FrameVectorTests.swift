import XCTest
@testable import KMProto

/// Wektory z Załącznika A `docs/ble-protocol.md` (etap T0).
final class FrameVectorTests: XCTestCase {
    func hex(_ s: String) -> Data { Data(hex: s)! }

    func testA0_CRC32() {
        XCTAssertEqual(CRC32.checksum(Data("123456789".utf8)), 0xCBF4_3926)
        XCTAssertEqual(CRC32.checksum(Data()), 0)
        var c = CRC32()
        c.update(Data("1234".utf8)); c.update(Data("56789".utf8))
        XCTAssertEqual(c.value, 0xCBF4_3926, "CRC liczony strumieniowo")
    }

    func testA1_PingRequest() throws {
        let wire = hex("01 07 00 00 01 00 00 00 00 00 0e 00 7b 22 63 6d 64 22 3a 22 70 69 6e 67 22 7d f0 0d 01 db")
        let payload = Data(#"{"cmd":"ping"}"#.utf8)
        XCTAssertEqual(CRC32.checksum(payload), 0xDB01_0DF0)
        let frames = CtrlFragmenter.frames(type: .req, seq: 1, message: payload, maxPayload: 166)
        XCTAssertEqual(frames.count, 1)
        XCTAssertEqual(frames[0].encoded(), wire)
        let f = try Frame.decode(wire)
        XCTAssertEqual(f.type, .req)
        XCTAssertEqual(f.flags, [.first, .last, .crc])
        XCTAssertEqual(f.seq, 1)
        XCTAssertEqual(f.payload, payload)
        XCTAssertEqual(f.crc, 0xDB01_0DF0)
    }

    func testA2_Response() throws {
        let wire = hex("02 07 00 00 01 00 00 00 00 00 0b 00 7b 22 6f 6b 22 3a 74 72 75 65 7d 90 5f d4 a7")
        let frames = CtrlFragmenter.frames(type: .resp, seq: 1, message: Data(#"{"ok":true}"#.utf8), maxPayload: 166)
        XCTAssertEqual(frames.map { $0.encoded() }, [wire])
        var r = CtrlReassembler()
        let out = r.accept(try Frame.decode(wire), now: 0)
        XCTAssertEqual(out, .message(type: .resp, seq: 1, payload: Data(#"{"ok":true}"#.utf8)))
    }

    func testA3_Fragmented() throws {
        let w1 = hex("01 01 00 00 02 00 00 00 00 00 14 00 7b 22 63 6d 64 22 3a 22 77 69 66 69 2e 73 63 61 6e 22 2c 22")
        // UWAGA (rozbieżność w specyfikacji): bajty A.3 w dokumencie kończą się `d3 cc f6 16`
        // = CRC32 samego ostatniego fragmentu (0x16F6CCD3), a tekst normatywny 6.4 i nagłówek A.3
        // mówią „CRC z całej wiadomości” = 0x03C827D2 → `d2 27 c8 03`. Implementujemy tekst 6.4;
        // zgłoszone koordynatorowi do poprawy wektora.
        let w2 = hex("01 06 00 00 02 00 14 00 00 00 08 00 6d 61 78 22 3a 32 30 7d d2 27 c8 03")
        let w2doc = hex("01 06 00 00 02 00 14 00 00 00 08 00 6d 61 78 22 3a 32 30 7d d3 cc f6 16")
        XCTAssertEqual(try Frame.decode(w2doc).crc, CRC32.checksum(Data(#"max":20}"#.utf8)))
        let msg = Data(#"{"cmd":"wifi.scan","max":20}"#.utf8)
        XCTAssertEqual(CRC32.checksum(msg), 0x03C8_27D2)
        let frames = CtrlFragmenter.frames(type: .req, seq: 2, message: msg, maxPayload: 20)
        XCTAssertEqual(frames.map { $0.encoded() }, [w1, w2])

        var r = CtrlReassembler()
        XCTAssertNil(r.accept(try Frame.decode(w1), now: 0))
        XCTAssertEqual(r.accept(try Frame.decode(w2), now: 0.1), .message(type: .req, seq: 2, payload: msg))
    }

    func testA4_DataEndOfStream() throws {
        let wire = hex("10 0e 03 00 01 00 00 00 00 00 08 00 00 01 02 03 04 05 06 07 9f 68 aa 88")
        var s = StreamSender(chan: 3, gen: 1, window: 16384)
        s.append(Data(0..<8))
        s.finish()
        let frames = s.nextFrames(maxPayload: 166, now: 0)
        XCTAssertEqual(frames.map { $0.encoded() }, [wire])
        XCTAssertEqual(CRC32.checksum(Data(0..<8)), 0x88AA_689F)

        var rx = StreamReceiver(chan: 3, gen: 1, window: 16384)
        let res = rx.accept(try Frame.decode(wire), now: 0)
        XCTAssertEqual(res.data, Data(0..<8))
        XCTAssertTrue(res.finished)
        // A.5: odbiorca odpowiada ACK(off = 8, okno 16384).
        XCTAssertEqual(res.reply?.encoded(), hex("11 00 03 00 01 00 08 00 00 00 04 00 00 40 00 00"))
    }

    func testA5_Ack() throws {
        let wire = hex("11 00 03 00 01 00 08 00 00 00 04 00 00 40 00 00")
        XCTAssertEqual(Frame.ack(chan: 3, gen: 1, off: 8, window: 16384).encoded(), wire)
        let f = try Frame.decode(wire)
        XCTAssertEqual(f.type, .ack)
        XCTAssertEqual(f.off, 8)
        XCTAssertEqual(f.ackWindow, 16384)
    }

    func testA6_HelloJSON() throws {
        let req = #"{"cmd":"hello","p":1,"pm":1,"app":"ios/1.0.0","phone":"iPhone Kasi","os":"iOS 18.2","mtu":185,"time":1766300000,"net":{"online":true,"kind":"cell"},"caps":["tun","ota"]}"#
        let decoded = try JSONDecoder().decode(HelloRequest.self, from: Data(req.utf8))
        XCTAssertEqual(decoded.phone, "iPhone Kasi")
        XCTAssertEqual(decoded.net, NetState(online: true, kind: "cell"))
        let resp = #"{"ok":true,"p":1,"pm":1,"fw":"3.0.0","dev":"68FE71E43B94","name":"KalkMate-3B94","hw":"s3","caps":["tun","ota","notes.w","hist","tests","wifi","queue","diag"],"maxMsg":32768,"block":4096,"rxWindow":16384,"locked":true,"state":"menu","bondId":"a1b2c3d4"}"#
        let h = try JSONValue.decode(Data(resp.utf8)).decode(HelloResponse.self)
        XCTAssertEqual(h.dev, "68FE71E43B94")
        XCTAssertEqual(h.rxWindow, 16384)
        XCTAssertTrue(h.locked)
        XCTAssertEqual(h.bondId, "a1b2c3d4")
    }

    func testDecodeErrors() {
        XCTAssertThrowsError(try Frame.decode(Data([1, 2, 3]))) { XCTAssertEqual($0 as? FrameError, .tooShort) }
        XCTAssertThrowsError(try Frame.decode(hex("55 00 00 00 01 00 00 00 00 00 00 00"))) {
            XCTAssertEqual($0 as? FrameError, .unknownType(0x55))
        }
        XCTAssertThrowsError(try Frame.decode(hex("01 07 00 00 01 00 00 00 00 00 0e 00 7b"))) {
            XCTAssertEqual($0 as? FrameError, .lengthMismatch)
        }
        // Bity zarezerwowane ignorowane.
        let f = try? Frame.decode(hex("11 f0 03 00 01 00 08 00 00 00 04 00 00 40 00 00"))
        XCTAssertEqual(f?.flags, [])
    }

    func testMaxPayload() {
        XCTAssertEqual(Frame.maxPayload(forWriteLength: 514), 498) // MTU 517
        XCTAssertEqual(Frame.maxPayload(forWriteLength: 182), 166) // MTU 185
    }

    func testJSONNoUnicodeEscaping() throws {
        let v: JSONValue = ["t": "Zażółć gęślą jaźń"]
        let s = String(data: v.encoded(), encoding: .utf8)!
        XCTAssertTrue(s.contains("Zażółć"), s)
        XCTAssertEqual(try JSONValue.decode(Data(#"{"t":"\u017c"}"#.utf8))["t"], "ż")
        XCTAssertEqual(try JSONValue.decode(Data(#"{"a":true,"b":1,"c":null}"#.utf8)),
                       ["a": true, "b": 1, "c": nil])
    }
}
