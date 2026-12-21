"""T0: wektory Załącznika A, ramki, fragmentacja/reasemblacja CTRL (rozdz. 6.1–6.4)."""
import pytest

from kmproto import frame as fr
from kmproto import vectors as V
from kmproto.commands import negotiate, utf16_len, utf8_trunc
from kmproto.ctrl import Reassembler, ReasmError, decode_json, encode_json, err_frame, fragment


def test_a0_crc():
    assert fr.crc32(V.A0_CRC_INPUT) == V.A0_CRC == 0xCBF43926


def test_a1_ping_encode_decode():
    f = fr.Frame.decode(V.A1_PING_REQ)
    assert (f.type, f.flags, f.chan, f.seq, f.off) == (fr.REQ, 0x07, 0, 1, 0)
    assert f.payload == V.A1_PAYLOAD and f.crc == V.A1_CRC == fr.crc32(V.A1_PAYLOAD)
    assert fragment(fr.REQ, 1, V.A1_PAYLOAD, 498)[0].encode() == V.A1_PING_REQ


def test_a2_resp():
    assert fragment(fr.RESP, 1, V.A2_PAYLOAD, 498)[0].encode() == V.A2_RESP


def test_a3_fragments():
    assert fr.crc32(V.A3_MSG) == V.A3_CRC
    fs = fragment(fr.REQ, 2, V.A3_MSG, 20)
    assert [f.flags for f in fs] == [0x01, 0x06]
    assert fs[0].encode() == V.A3_FRAG1
    assert fs[1].encode() == V.A3_FRAG2
    r = Reassembler()
    assert r.feed(fr.Frame.decode(V.A3_FRAG1)) is None
    assert r.feed(fr.Frame.decode(V.A3_FRAG2)).data == V.A3_MSG


def test_a3_spec_printed_bytes_have_fragment_crc():
    """Dokumentuje błąd w spec. v1.0: bajty A.3 mają CRC tylko 2. fragmentu, a nie całości."""
    f = fr.Frame.decode(V.A3_FRAG2_AS_PRINTED_IN_SPEC)
    assert f.crc == fr.crc32(V.A3_MSG[20:]) != V.A3_CRC
    r = Reassembler()
    r.feed(fr.Frame.decode(V.A3_FRAG1))
    with pytest.raises(ReasmError) as e:
        r.feed(f)
    assert e.value.err == "E_CRC"


def test_a4_data_a5_ack():
    f = fr.Frame.decode(V.A4_DATA)
    assert (f.type, f.flags, f.chan, f.seq) == (fr.DATA, 0x0E, 3, 1)
    assert f.flags & fr.LAST and f.flags & fr.BLOCK_END and f.crc == V.A4_CRC
    assert fr.Frame(fr.DATA, 0x0E, 3, 1, 0, V.A4_PAYLOAD, fr.crc32(V.A4_PAYLOAD)).encode() == V.A4_DATA
    a = fr.Frame.decode(V.A5_ACK)
    assert a.type == fr.ACK and a.off == 8 and fr.ack_window(a) == 16384
    assert fr.ack_frame(3, 1, 8, 16384).encode() == V.A5_ACK


def test_a6_hello_json_roundtrip():
    b = encode_json(V.A6_HELLO_REQ)
    assert decode_json(b) == V.A6_HELLO_REQ
    assert "iPhone Kasi".encode() in b


def test_max_payload():
    assert fr.max_payload(517) == 498 and fr.max_payload(185) == 166 and fr.max_payload(104) == 85


def test_frame_length_mismatch_rejected():
    with pytest.raises(fr.FrameError):
        fr.Frame.decode(V.A1_PING_REQ[:-1])
    with pytest.raises(fr.FrameError):
        fr.Frame.decode(b"\x01\x07")


def test_type_vs_characteristic():
    assert fr.valid_on_char(fr.REQ, fr.CTRL_RX) and not fr.valid_on_char(fr.DATA, fr.CTRL_RX)
    assert fr.valid_on_char(fr.ACK, fr.DATA_TX) and not fr.valid_on_char(fr.EVT, fr.DATA_RX)
    assert not fr.valid_on_char(0x55, fr.CTRL_RX)


def test_utf8_raw_not_escaped():
    assert encode_json({"t": "żółć"}) == '{"t":"żółć"}'.encode()
    assert decode_json(b'{"t":"\\u017c"}')["t"] == "ż"   # odbiorca akceptuje oba zapisy


@pytest.mark.parametrize("n", [1, 85, 166, 498, 3000, 32768])
def test_fragment_reassemble_sizes(n):
    msg = encode_json({"x": "a" * n})
    for mp in (85, 166, 498):
        r = Reassembler(max_msg=10 ** 6)
        out = None
        fs = fragment(fr.REQ, 7, msg, mp)
        assert fs[0].flags & fr.FIRST and fs[-1].flags & fr.LAST and fs[-1].flags & fr.CRC
        assert all(len(f.payload) <= mp for f in fs)
        for f in fs:
            out = r.feed(fr.Frame.decode(f.encode()))
        assert out.data == msg


def test_reasm_errors():
    r = Reassembler(max_msg=100)
    msg = b'{"cmd":"x","p":"' + b"a" * 200 + b'"}'
    fs = fragment(fr.REQ, 3, msg, 50)
    r.feed(fs[0])
    with pytest.raises(ReasmError) as e:
        r.feed(fs[1]); r.feed(fs[2])
    assert e.value.err == "E_TOO_BIG"
    # brak FIRST
    with pytest.raises(ReasmError) as e:
        Reassembler().feed(fs[1])
    assert e.value.err == "E_PROTO"
    # luka w offsetach
    r = Reassembler()
    fs = fragment(fr.REQ, 4, b"x" * 120, 50)
    r.feed(fs[0])
    with pytest.raises(ReasmError) as e:
        r.feed(fs[2])
    assert e.value.err == "E_PROTO"
    # przeplot innej wiadomości
    r = Reassembler()
    r.feed(fs[0])
    with pytest.raises(ReasmError):
        r.feed(fragment(fr.REQ, 5, b"x" * 120, 50)[1])
    # FIRST zeruje bufor
    r = Reassembler()
    r.feed(fs[0])
    single = fragment(fr.REQ, 9, b'{"cmd":"ping"}', 50)[0]
    assert r.feed(single).data == b'{"cmd":"ping"}'


def test_err_frame():
    f = err_frame(5, "E_CRC")
    assert f.flags == 0x07 and f.seq == 5 and decode_json(f.payload) == {"err": "E_CRC"}


def test_json_depth_limit():
    decode_json(b'{"a":{"b":{"c":{"d":1}}}}')
    with pytest.raises(ValueError):
        decode_json(b'{"a":{"b":{"c":{"d":{"e":1}}}}}')


def test_helpers():
    assert negotiate(1, 1, 1, 1) == 1 and negotiate(2, 1, 1, 1) == 1 and negotiate(2, 2, 1, 1) is None
    assert utf16_len("a😀") == 3
    assert utf8_trunc("żż", 3) == "ż"
