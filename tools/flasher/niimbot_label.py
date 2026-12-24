"""Etykieta z ID kalkulatora (kod kreskowy Code 128) na drukarce Niimbot B1 / B1 Pro.

ID kalkulatora = MAC Wi-Fi (STA) bez separatorow, 12 znakow hex, wielkie litery
(to samo co Device ID w firmware i w panelu admina). Etykieta 50x30 mm,
naklejana w srodku kalkulatora; skaner (klawiatura HID) zwraca dokladnie ID.

Drukarka nie ma sterownika Windows - mowimy jej protokolem (jak niimprint /
NiimBlue) po Bluetooth SPP (port COM). Bez zaleznosci poza pyserial + Pillow.

Test z linii polecen:
    python niimbot_label.py COM29 14C19F442A48 [wersja_fw]
    python niimbot_label.py --png out.png 14C19F442A48   (podglad bez drukowania)
    python niimbot_label.py --test COM29 1.5             (etykieta testowa, wysuw mm)
    python niimbot_label.py --diag [COM29]               (ktory port dziala, jak szybko)
"""
import re
import struct
import sys
import threading
import time

from PIL import Image, ImageDraw, ImageFont

# ----------------------------------------------------------------------
# Code 128 (zestaw B) - szerokosci kresek/przerw dla wartosci 0..106
# ----------------------------------------------------------------------
_C128 = (
    "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 "
    "221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 "
    "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 "
    "212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 "
    "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 "
    "231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 "
    "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 "
    "112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 "
    "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 "
    "214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 "
    "114131 311141 411131 211412 211214 211232 2331112"
).split()
assert len(_C128) == 107 and all(sum(map(int, p)) == 11 for p in _C128[:106])
_START_B, _STOP = 104, 106


def code128b_modules(text):
    """Lista modulow (True = kreska) dla tekstu ASCII 32..126, z suma kontrolna."""
    vals = [ord(c) - 32 for c in text]
    if any(v < 0 or v > 94 for v in vals):
        raise ValueError(f"Znak spoza Code128B w {text!r}")
    check = (_START_B + sum((i + 1) * v for i, v in enumerate(vals))) % 103
    mods = []
    for code in [_START_B, *vals, check, _STOP]:
        for i, w in enumerate(_C128[code]):
            mods.extend([i % 2 == 0] * int(w))
    return mods


# ----------------------------------------------------------------------
# Uklad etykiety
# ----------------------------------------------------------------------
# 50x30 mm @ 300 dpi; 50 mm w poprzek glowicy B1 Pro (48 mm = 576 px),
# 30 mm wzdluz tasmy (354 px). Sprawdzone wydrukiem z ramka.
LABEL_W, LABEL_H = 576, 354
PX_PER_MM = LABEL_H / 30
FEED_MAX_MM = 5
_ID_RE = re.compile(r"^[0-9A-F]{12}$")


def normalize_id(mac):
    dev = re.sub(r"[^0-9A-Fa-f]", "", mac or "").upper()
    if not _ID_RE.match(dev):
        raise ValueError(f"Niepoprawne ID kalkulatora: {mac!r} (oczekiwane 12 znakow hex)")
    return dev


def feed_mm(value):
    """Ustawienie label_feed_mm -> liczba 0..FEED_MAX_MM (bledne = 0)."""
    try:
        return max(0.0, min(float(FEED_MAX_MM), float(value or 0)))
    except (TypeError, ValueError):
        return 0.0


def extend_label(img, mm):
    """Dokleja pusty pas pod etykieta: drukarka zatrzymuje papier o tyle dalej.
    Niimbot nie ma komendy wysuwu, a osobny pusty wydruk doklada wlasny ruch papieru
    (B1 Pro: za daleko nawet przy 0,1 mm), stad pas w tym samym zadaniu."""
    rows = round(feed_mm(mm) * PX_PER_MM)
    if not rows:
        return img
    out = Image.new("1", (img.width, img.height + rows), 1)
    out.paste(img, (0, 0))
    return out


def _font(names, size):
    for n in names:
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            continue
    return ImageFont.load_default()


def render_test_label(mm, w=LABEL_W, h=LABEL_H):
    """Ramka z podzialka w mm: widac, gdzie staje papier i czy nastepna etykieta jest rowno."""
    img = Image.new("1", (w, h), 1)
    d = ImageDraw.Draw(img)
    d.rectangle([12, 12, w - 13, h - 13], outline=0, width=3)
    small = _font(["arialbd.ttf", "DejaVuSans-Bold.ttf"], 20)
    for i in range(2, 29):
        y = round(i * PX_PER_MM)
        d.line([12, y, 62 if i % 5 == 0 else 37, y], fill=0, width=2)
        if i % 5 == 0:
            d.text((70, y), str(i), font=small, fill=0, anchor="lm")
    d.text((330, 135), "TEST", font=_font(["arialbd.ttf", "DejaVuSans-Bold.ttf"], 90), fill=0, anchor="mm")
    d.text((330, 225), f"wysuw {feed_mm(mm):.1f} mm".replace(".", ","),
           font=_font(["arial.ttf", "DejaVuSans.ttf"], 44), fill=0, anchor="mm")
    return img


def render_id_label(device_id, fw_version=None, w=LABEL_W, h=LABEL_H):
    """Obraz 1-bit etykiety: naglowek, kod kreskowy ID, ID czytelne, FW + data."""
    dev = normalize_id(device_id)
    img = Image.new("1", (w, h), 1)
    d = ImageDraw.Draw(img)
    small = _font(["arial.ttf", "DejaVuSans.ttf"], 26)
    big = _font(["consolab.ttf", "courbd.ttf", "DejaVuSansMono-Bold.ttf"], 54)

    d.text((w // 2, 24), "KalkMate ID", font=small, fill=0, anchor="mm")

    mods = code128b_modules(dev)
    # Najszerszy modul, ktory miesci kod + strefy ciszy 10 modulow z kazdej strony
    mw = max(1, min(4, w // (len(mods) + 20)))
    bw = len(mods) * mw
    x0, y0, y1 = (w - bw) // 2, 46, 236
    for i, bar in enumerate(mods):
        if bar:
            d.rectangle([x0 + i * mw, y0, x0 + (i + 1) * mw - 1, y1], fill=0)

    d.text((w // 2, 274), dev, font=big, fill=0, anchor="mm")
    foot = time.strftime("%Y-%m-%d")
    if fw_version:
        foot = f"FW {fw_version}   {foot}"
    d.text((w // 2, 328), foot, font=small, fill=0, anchor="mm")
    return img


# ----------------------------------------------------------------------
# Etykieta na tyl kalkulatora (CE / RoHS / producent / WEEE / SN)
# ----------------------------------------------------------------------
BACK_LINES = {
    "model": "KalkMate v3",
    "maker": "KAJPA Kacper Popko",
    "address": "Zastawie I 37, 16-070 Choroszcz",
    "spec1": "Made in Poland · Li-Po 3.7V 1250mAh,",
    "spec2": "USB-C 5V",
}


def _supersampled(w, h, inside, ss=4):
    """Bitmapa 1-bit z funkcji inside(x, y) w ukladzie [0..1]x[0..1] (antyaliasing ss x ss)."""
    img = Image.new("1", (w, h), 1)
    px = img.load()
    n = ss * ss
    for y in range(h):
        for x in range(w):
            hit = 0
            for sy in range(ss):
                for sx in range(ss):
                    if inside((x + (sx + 0.5) / ss) / w, (y + (sy + 0.5) / ss) / h):
                        hit += 1
            if hit * 2 >= n:
                px[x, y] = 0
    return img


def _ce_mark(width):
    """Znak CE wg oficjalnej geometrii (viewBox 280x200: pierscienie R=100/r=70)."""
    def inside(u, v):
        x, y = u * 280, v * 200
        for cx, right in ((100, 110), (270, 280)):
            d2 = (x - cx) ** 2 + (y - 100) ** 2
            if x <= right and 70 ** 2 <= d2 <= 100 ** 2:
                return True
        return 201.62 <= x <= 260 and 85 <= y <= 115
    return _supersampled(width, round(width * 200 / 280), inside)


def _weee_mark(width):
    """Przekreslony kosz na kolkach z belka (EN 50419), viewBox 40x44."""
    s = width / 40
    h = round(44 * s)
    img = Image.new("L", (width * 4, h * 4), 255)
    d = ImageDraw.Draw(img)
    k = 4 * s

    def P(x, y):
        return (x * k, y * k)
    d.line([P(8.2, 6.4), P(31.8, 6.4)], fill=0, width=round(2.4 * k))
    d.rectangle([P(17.4, 3.6), P(22.6, 6.0)], fill=0)
    d.line([P(10.2, 7.6), P(12.2, 29.6), P(27.8, 29.6), P(29.8, 7.6)], fill=0, width=round(2 * k), joint="curve")
    for cx in (14.6, 25.4):
        d.ellipse([P(cx - 2, 29.6), P(cx + 2, 33.6)], fill=0)
    d.line([P(4.8, 1.6), P(35.2, 34.4)], fill=0, width=round(2.2 * k))
    d.line([P(35.2, 1.6), P(4.8, 34.4)], fill=0, width=round(2.2 * k))
    d.rectangle([P(5.6, 38), P(34.4, 42)], fill=0)
    return img.resize((width, h), Image.LANCZOS).point(lambda p: 0 if p < 128 else 255, "1")


def _fit(d, text, names, size, max_w):
    f = _font(names, size)
    while size > 10 and d.textlength(text, font=f) > max_w:
        size -= 1
        f = _font(names, size)
    return f


def render_back_label(sn, w=LABEL_W, h=LABEL_H, lines=None):
    """Etykieta 50x30 mm na tyl kalkulatora; sn = numer seryjny (dowolny tekst)."""
    L = {**BACK_LINES, **(lines or {})}
    img = Image.new("1", (w, h), 1)
    d = ImageDraw.Draw(img)
    REG, BOLD = ["arial.ttf", "DejaVuSans.ttf"], ["arialbd.ttf", "DejaVuSans-Bold.ttf"]

    # lewa kolumna: CE + RoHS (srodek w pionie ~ y=170)
    ce = _ce_mark(104)
    cx0, cy0 = 12, 108
    img.paste(ce, (cx0, cy0))
    d.text((cx0 + 52, cy0 + ce.height + 30), "RoHS", font=_font(BOLD, 28), fill=0, anchor="mm")

    # prawa kolumna: WEEE
    weee = _weee_mark(84)
    img.paste(weee, (w - 12 - weee.width, 170 - weee.height // 2))

    # srodek: tekst (blok ~ y 28..318)
    x, maxw = 132, w - 12 - weee.width - 14 - 132
    y = 74
    d.text((x, y), L["model"], font=_fit(d, L["model"], BOLD, 42, maxw), fill=0, anchor="ls")
    y += 38
    d.text((x, y), "Manufacturer:", font=_font(REG, 23), fill=0, anchor="ls")
    y += 40
    d.text((x, y), L["maker"], font=_fit(d, L["maker"], BOLD, 34, maxw), fill=0, anchor="ls")
    fr = min((_fit(d, L[k], REG, 25, maxw) for k in ("address", "spec1", "spec2")), key=lambda f: f.size)
    y += 4
    for k in ("address", "spec1", "spec2"):
        y += 32
        d.text((x, y), L[k], font=fr, fill=0, anchor="ls")
    # SN w ramce
    y += 14
    fs = _font(BOLD, 28)
    txt = f"SN: {sn}"
    tw = d.textlength(txt, font=fs)
    d.rectangle([x, y, x + max(160, tw + 24), y + 42], outline=0, width=3)
    d.text((x + 12, y + 21), txt, font=fs, fill=0, anchor="lm")
    return img


# ----------------------------------------------------------------------
# Protokol Niimbot (B1 / B1 Pro) po porcie szeregowym (Bluetooth SPP)
#
# Zrodla: niimbluelib (github.com/MultiMote/niimbluelib - packets/*.ts,
# print_tasks/*.ts, zrzut prawdziwego B1 Pro fw 2.12 w test/dumps.ts) oraz
# niimprint (github.com/AndBondStyle/niimprint - niimprint/printer.py).
#
# Ramka: 55 55 CMD LEN DANE... XOR(CMD,LEN,DANE) AA AA
# Odpowiedz ma WLASNY kod (np. 0x21 -> 0x31, 0x01 -> 0x02, 0x40+klucz) -
# dopasowujemy po kodzie, a nie "pierwszy pakiet, jaki przyszedl".
# Wiersze obrazu (0x83/0x84/0x85) sa jednokierunkowe - bez odpowiedzi,
# wysylane z odstepem (niimbluelib: 10 ms miedzy pakietami).
#
# Sekwencja druku zalezy od wersji protokolu drukarki (niimbluelib
# findPrintTask): B1 Pro (model 4097, protokol 5) -> zadanie "D110M_V4":
#   SetLabelType, SetDensity, PrintStart(9 B: strony, kolor, szybkosc, flaga),
#   PrintStatus (bez czekania), SetPageSize(13 B: wiersze, kolumny, kopie...),
#   wiersze, PageEnd, odpytywanie PrintStatus az strona == kopie, PrintEnd,
#   Heartbeat (bez czekania - B21 Pro/B1 Pro gubia 1. pakiet po PrintEnd).
# B1 (model 4096, starszy protokol) -> zadanie "B1":
#   SetDensity, SetLabelType, PrintStart(7 B), PageStart, SetPageSize(6 B),
#   wiersze, PageEnd, odpytywanie PrintStatus, PrintEnd.
# ----------------------------------------------------------------------
_print_lock = threading.RLock()

# komendy (klient -> drukarka)
CMD_PRINT_START = 0x01
CMD_PAGE_START = 0x03
CMD_SET_PAGE_SIZE = 0x13
CMD_RFID_INFO = 0x1A
CMD_SET_DENSITY = 0x21
CMD_SET_LABEL_TYPE = 0x23
CMD_GET_INFO = 0x40
CMD_ROW_INDEXED = 0x83
CMD_ROW_EMPTY = 0x84
CMD_ROW_BITMAP = 0x85
CMD_PRINT_STATUS = 0xA3
CMD_STATUS_DATA = 0xA5
CMD_CONNECT = 0xC1
CMD_HEARTBEAT = 0xDC
CMD_PAGE_END = 0xE3
CMD_PRINT_END = 0xF3


# odpowiedzi (drukarka -> klient)
RX_NOT_SUPPORTED = 0x00
RX_PRINT_ERROR = 0xDB
RX_HEARTBEATS = frozenset((0xDD, 0xDE, 0xDF, 0xD9))
_RESPONSE = {
    CMD_PRINT_START: 0x02, CMD_PAGE_START: 0x04, CMD_SET_PAGE_SIZE: 0x14,
    CMD_RFID_INFO: 0x1B, CMD_SET_DENSITY: 0x31, CMD_SET_LABEL_TYPE: 0x33,
    CMD_PRINT_STATUS: 0xB3, CMD_STATUS_DATA: 0xB5, CMD_CONNECT: 0xC2,
    CMD_PAGE_END: 0xE4, CMD_PRINT_END: 0xF4,
}

# GET_INFO (0x40) - klucze; odpowiedz ma kod 0x40 + klucz
INFO_LABEL_TYPE, INFO_MODEL, INFO_SOFTWARE, INFO_BATTERY, INFO_SERIAL, INFO_HARDWARE = 3, 8, 9, 10, 11, 12

MODELS = {4096: "B1", 4097: "B1 Pro", 4098: "B1 SE", 256: "B3S", 512: "D11", 768: "B21", 2304: "D110"}

# Kody bledow drukarki (niimbluelib PrinterErrorCode) - po polsku dla obslugi
PRINT_ERRORS = {
    0x01: "otwarta klapka", 0x02: "brak etykiet", 0x03: "slaba bateria",
    0x04: "blad baterii", 0x05: "anulowane na drukarce", 0x06: "blad danych",
    0x07: "przegrzanie", 0x08: "blad podawania papieru", 0x09: "drukarka zajeta",
    0x0A: "brak glowicy", 0x0B: "za niska temperatura", 0x0C: "luzna glowica",
    0x10: "zle etykiety", 0x11: "nie ustawiono typu etykiet", 0x13: "nie ustawiono gestosci",
    0x16: "blad komunikacji", 0x17: "rozlaczono", 0x18: "zle parametry strony",
    0x1C: "sprawdz etykiety", 0x32: "niedozwolona strona", 0x34: "przekroczony czas odbioru danych",
}

# Domyslne czasy (s). Pakiet z odpowiedzia: niimbluelib czeka 1 s.
PACKET_TIMEOUT = 1.0
ROW_INTERVAL = 0.010          # odstep miedzy pakietami wierszy (niimbluelib packetIntervalMs)
STATUS_POLL = 0.3             # odpytywanie PrintStatus (niimbluelib statusPollIntervalMs)
PRINTHEAD_PX = 576            # B1 Pro: 576 punktow (heartbeat "printer info" z B1 Pro fw 2.12)
OPEN_BACKOFF = (0.5, 1.0, 2.0)  # przerwy miedzy probami otwarcia portu
OPEN_BUDGET = 12.0              # max laczny czas prob otwarcia (martwy port BT na Windows
                                # potrafi blokowac CreateFile kilka sekund na probe)


class NiimbotError(RuntimeError):
    pass


class NiimbotConnectError(NiimbotError):
    """Nie udalo sie polaczyc albo drukarka milczy - NIC nie zostalo wydrukowane
    (bezpiecznie mozna sprobowac innego portu)."""


class NiimbotTimeout(NiimbotError):
    pass


class NiimbotPrintError(NiimbotError):
    def __init__(self, msg, code=None):
        super().__init__(msg)
        self.code = code


def _checksum(cmd, data):
    chk = cmd ^ len(data)
    for b in data:
        chk ^= b
    return chk


def _pkt(cmd, data=b""):
    data = bytes(data)
    return b"\x55\x55" + bytes([cmd, len(data)]) + data + bytes([_checksum(cmd, data)]) + b"\xaa\xaa"


class PacketReader:
    """Skladanie pakietow z luznego strumienia bajtow z resynchronizacja:
    smieci przed 55 55, ucieta ramka albo zla suma kontrolna -> przesuwamy
    sie o bajt i szukamy nastepnego naglowka."""

    def __init__(self):
        self.buf = bytearray()
        self.garbage = 0

    def feed(self, data):
        self.buf += data

    def take(self):
        """Nastepny poprawny pakiet (cmd, data) albo None (za malo bajtow)."""
        buf = self.buf
        while True:
            i = buf.find(b"\x55\x55")
            if i < 0:
                keep = 1 if buf.endswith(b"\x55") else 0
                self.garbage += len(buf) - keep
                del buf[:len(buf) - keep]
                return None
            if i:
                self.garbage += i
                del buf[:i]
            if len(buf) < 4:
                return None
            cmd, ln = buf[2], buf[3]
            end = 4 + ln + 3
            if len(buf) < end:
                # Niepelna ramka - albo jeszcze plynie, albo LEN to smiec. Jesli dalej
                # w buforze jest juz kompletna, poprawna ramka, ta jest zepsuta -> resync.
                if self._valid_later():
                    self.garbage += 1
                    del buf[:1]
                    continue
                return None
            data = bytes(buf[4:4 + ln])
            if buf[end - 2:end] != b"\xaa\xaa" or buf[end - 3] != _checksum(cmd, data):
                self.garbage += 1
                del buf[:1]
                continue
            del buf[:end]
            return cmd, data

    def _valid_later(self):
        buf = self.buf
        j = buf.find(b"\x55\x55", 1)
        while 0 < j <= len(buf) - 7:
            end = j + 4 + buf[j + 3] + 3
            if end <= len(buf) and buf[end - 2:end] == b"\xaa\xaa" \
                    and buf[end - 3] == _checksum(buf[j + 2], buf[j + 4:end - 3]):
                return True
            j = buf.find(b"\x55\x55", j + 1)
        return False


# ----------------------------------------------------------------------
# Kodowanie obrazu na pakiety wierszy (jak niimbluelib ImageEncoder +
# PacketGenerator.writeImageDataSingleColor): powtarzajace sie wiersze
# laczone w jeden pakiet (repeat), puste -> 0x84, <= 6 czarnych punktow ->
# 0x83 (indeksy), reszta -> 0x85 (bitmapa + liczba czarnych punktow).
# ----------------------------------------------------------------------
_POPCOUNT = bytes(bin(i).count("1") for i in range(256))


def _black_counts(row, printhead_px=PRINTHEAD_PX):
    """3 bajty "liczba czarnych punktow" (niimbluelib countPixelsForBitmapPacket, tryb auto)."""
    total = sum(_POPCOUNT[b] for b in row)
    chunk = printhead_px // 8 // 3
    if chunk and len(row) <= chunk * 3:
        parts = [sum(_POPCOUNT[b] for b in row[k * chunk:(k + 1) * chunk]) for k in range(3)]
        return total, bytes(min(255, p) for p in parts)
    return total, bytes([0, total & 0xFF, (total >> 8) & 0xFF])


def image_rows(img):
    """Obraz -> (wiersze, kolumny, lista bajtow wierszy; bit 1 = czarny punkt, MSB = lewy)."""
    img = img.convert("1")
    w, h = img.size
    if w % 8:
        raise ValueError("Szerokosc obrazu musi byc wielokrotnoscia 8")
    raw = img.tobytes()          # tryb "1": bit 1 = bialy
    bpr = w // 8
    inv = bytes(range(255, -1, -1))
    return h, w, [raw[y * bpr:(y + 1) * bpr].translate(inv) for y in range(h)]


def encode_image(img, printhead_px=PRINTHEAD_PX):
    """Obraz -> (wiersze, kolumny, [pakiety wierszy gotowe do wyslania])."""
    rows, cols, data = image_rows(img)
    out = []
    y = 0
    while y < rows:
        row = data[y]
        rep = 1
        while y + rep < rows and rep < 255 and data[y + rep] == row:
            rep += 1
        pos = struct.pack(">H", y)
        if not any(row):
            out.append(_pkt(CMD_ROW_EMPTY, pos + bytes([rep])))
        else:
            total, counts = _black_counts(row, printhead_px)
            if total <= 6:
                idx = b"".join(struct.pack(">H", i * 8 + bit) for i, b in enumerate(row)
                               for bit in range(8) if b & (0x80 >> bit))
                out.append(_pkt(CMD_ROW_INDEXED, pos + counts + bytes([rep]) + idx))
            else:
                out.append(_pkt(CMD_ROW_BITMAP, pos + counts + bytes([rep]) + row))
        y += rep
    return rows, cols, out


# ----------------------------------------------------------------------
# Otwieranie portu
# ----------------------------------------------------------------------
def _serial_factory():
    import serial  # pyserial - jest w paczce flashera
    return serial.Serial


def _open_error_kind(e):
    """'missing' (nie ma portu), 'busy' (zajety przez inny program), 'link' (BT nie zestawil
    polaczenia - drukarka wylaczona/poza zasiegiem/zajeta telefonem), 'other'."""
    msg = str(e).lower()
    if isinstance(e, FileNotFoundError) or "filenotfound" in msg or "cannot find the file" in msg \
            or "nie moze odnalezc" in msg or "nie można odnaleźć" in msg or "no such file" in msg:
        return "missing"
    if isinstance(e, PermissionError) or "permissionerror" in msg or "access is denied" in msg \
            or "odmowa dostepu" in msg or "odmowa dostępu" in msg or "busy" in msg:
        return "busy"
    if "none, 121)" in msg or "semafor" in msg or "semaphore" in msg or "none, 52)" in msg \
            or "none, 1167)" in msg or "none, 31)" in msg or "timed out" in msg:
        return "link"
    return "other"


def _open_error_text(port, e):
    kind = _open_error_kind(e)
    if kind == "missing":
        return f"Nie ma portu {port} (drukarka odparowana? sparuj ja ponownie w Ustawieniach Bluetooth)"
    if kind == "busy":
        return (f"Port {port} jest zajety przez inny program (druga kopia programatora, "
                "aplikacja Niimbot?) - zamknij go i sprobuj ponownie")
    if "none, 52)" in str(e).lower():
        return (f"Drukarka na {port} odrzucila polaczenie - polaczona z telefonem "
                "(aplikacja Niimbot) albo usypia; wylacz/wlacz ja i sprobuj ponownie")
    if kind == "link":
        return f"Drukarka na {port} nie odpowiada - wlaczona i w zasiegu Bluetooth?"
    return f"Nie moge otworzyc {port}: {e}"


class NiimbotPrinter:
    """Polaczenie z drukarka. Otwiera port z ponawianiem (port COM Bluetooth na
    Windows potrafi nie wstac za pierwszym razem i zestawia lacze 1-3 s), robi
    handshake (model, wersja protokolu) i drukuje. Zawsze zamykaj (with / close)."""

    def __init__(self, port, baud=115200, *, open_tries=3, open_backoff=None,
                 port_busy_wait=0.0, handshake=True, serial_factory=None, log=None,
                 row_interval=ROW_INTERVAL, packet_timeout=PACKET_TIMEOUT, task=None):
        self.port = port
        self.baud = baud
        self.log = log or (lambda msg: None)
        self.row_interval = row_interval
        self.packet_timeout = packet_timeout
        self.reader = PacketReader()
        self.s = None
        self.model_id = None
        self.protocol = None
        self.connect_result = None
        self.task = task
        self.open_time = 0.0
        self.last_used = time.monotonic()
        self._factory = serial_factory or _serial_factory()
        t0 = time.perf_counter()
        self.s = self._open(open_tries, OPEN_BACKOFF if open_backoff is None else open_backoff,
                            port_busy_wait)
        self.open_time = time.perf_counter() - t0
        if handshake:
            try:
                self.handshake()
            except BaseException:
                self.close()
                raise

    # -- port ------------------------------------------------------------------
    def _open(self, tries, backoff, busy_wait):
        start = time.monotonic()
        deadline_busy = start + busy_wait
        attempt = 0
        while True:
            try:
                s = self._factory(self.port, self.baud, timeout=0.05, write_timeout=5)
            except Exception as e:  # noqa: BLE001 - SerialException / OSError
                kind = _open_error_kind(e)
                attempt += 1
                if kind == "missing":
                    raise NiimbotConnectError(_open_error_text(self.port, e)) from e
                now = time.monotonic()
                more = (attempt < tries and now - start < OPEN_BUDGET) or \
                    (kind == "busy" and now < deadline_busy)
                if not more:
                    raise NiimbotConnectError(_open_error_text(self.port, e)) from e
                delay = backoff[min(attempt - 1, len(backoff) - 1)] if backoff else 0.5
                self.log(f"[niimbot] {self.port}: proba {attempt} nieudana ({e}) - ponawiam za {delay:.1f} s")
                time.sleep(delay)
                continue
            try:
                s.reset_input_buffer()
                s.reset_output_buffer()
            except Exception:  # noqa: BLE001
                pass
            return s

    def close(self):
        s, self.s = self.s, None
        if s is None:
            return
        try:
            s.close()
        except Exception:  # noqa: BLE001
            pass

    @property
    def is_open(self):
        return self.s is not None and getattr(self.s, "is_open", True)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()

    def __del__(self):  # ostatnia deska ratunku - uchwyt COM nie moze "wisiec"
        try:
            self.close()
        except Exception:  # noqa: BLE001
            pass

    # -- surowa komunikacja -----------------------------------------------------
    def _write(self, raw):
        if self.s is None:
            raise NiimbotError("Polaczenie z drukarka zamkniete")
        try:
            self.s.write(raw)
        except Exception as e:  # noqa: BLE001 - SerialTimeoutException / OSError
            raise NiimbotError(f"Zapis do drukarki na {self.port} nie powiodl sie ({e}) - "
                               "polaczenie Bluetooth zerwane?") from e
        self.last_used = time.monotonic()

    def _fill(self, wait):
        """Dociagnij bajty z portu (czeka max ~min(wait, 50 ms) na pierwszy bajt)."""
        try:
            n = self.s.in_waiting
            chunk = self.s.read(n if n else 1) if (n or wait > 0) else b""
        except Exception as e:  # noqa: BLE001
            raise NiimbotError(f"Odczyt z drukarki na {self.port} nie powiodl sie ({e}) - "
                               "polaczenie Bluetooth zerwane?") from e
        if chunk:
            self.reader.feed(chunk)
        return bool(chunk)

    def _drain(self):
        """Wyrzuc spoznione/niezamowione pakiety (np. odpowiedz na poprzednia probe)."""
        while self._fill(0):
            pass
        while True:
            p = self.reader.take()
            if p is None:
                break
            self.log(f"[niimbot] pominieto pakiet {p[0]:#04x} {p[1].hex()}")
        # niepelna ramka zostaje - moze to poczatek odpowiedzi, ktora zaraz doplynie

    def send(self, cmd, data=b"\x01"):
        """Pakiet bez czekania na odpowiedz."""
        self._write(_pkt(cmd, data))

    def _wait(self, expect, timeout):
        end = time.monotonic() + timeout
        while True:
            p = self.reader.take()
            if p is not None:
                code, data = p
                if code in expect:
                    return code, data
                if code == RX_PRINT_ERROR:
                    c = data[0] if data else None
                    raise NiimbotPrintError(f"Drukarka zglasza blad: {PRINT_ERRORS.get(c, 'kod %s' % c)}", c)
                if code == RX_NOT_SUPPORTED:
                    raise NiimbotError("Drukarka nie obsluguje komendy (inny model?)")
                self.log(f"[niimbot] pominieto pakiet {code:#04x} {data.hex()}")
                continue
            left = end - time.monotonic()
            if left <= 0:
                return None
            self._fill(left)

    def request(self, cmd, data=b"\x01", *, timeout=None, tries=2, expect=None, prefix=b""):
        """Komenda + odpowiedz o WLASCIWYM kodzie. Ponawia `tries` razy (zgubiony pakiet
        po stronie Bluetooth); rzuca NiimbotTimeout, gdy brak odpowiedzi."""
        data = bytes(data)
        if expect is None:
            if cmd == CMD_GET_INFO:
                expect = {CMD_GET_INFO + data[0]}
            elif cmd == CMD_HEARTBEAT:
                expect = RX_HEARTBEATS
            else:
                expect = {_RESPONSE[cmd]}
        timeout = self.packet_timeout if timeout is None else timeout
        for _ in range(max(1, tries)):
            self._drain()
            self._write(prefix + _pkt(cmd, data))
            r = self._wait(expect, timeout)
            if r is not None:
                return r
        raise NiimbotTimeout(f"Brak odpowiedzi drukarki na {self.port} (komenda {cmd:#04x})")

    def _ok(self, name, cmd, data, *, timeout=None, tries=2):
        _, d = self.request(cmd, data, timeout=timeout, tries=tries)
        if d[:1] != b"\x01":
            raise NiimbotPrintError(f"Drukarka odrzucila {name} (odp. {d.hex()})")

    def _ok_when_ready(self, name, cmd, data, wait=3.0):
        """Jak _ok, ale odmowe ponawia przez `wait` s: B1 Pro odrzuca pierwsza komende
        zadania, dopoki dociaga papier po poprzednim."""
        end = time.monotonic() + wait
        while True:
            try:
                return self._ok(name, cmd, data)
            except NiimbotPrintError:
                if time.monotonic() > end:
                    raise
                time.sleep(0.3)

    # -- informacje ---------------------------------------------------------------
    def handshake(self):
        """Connect + model + wersja protokolu. Pierwszy pakiet po zestawieniu lacza
        bywa gubiony - stad kilka krotkich prob. Brak odpowiedzi = NiimbotConnectError."""
        try:
            try:
                # 0xC1 poprzedzony bajtem 0x03 (jak oficjalna aplikacja / niimbluelib)
                _, d = self.request(CMD_CONNECT, b"\x01", timeout=0.6, tries=3, prefix=b"\x03")
                self.connect_result = d[0] if d else None
            except NiimbotTimeout:
                self.connect_result = None   # starsze firmware - wystarczy GET_INFO
            except NiimbotError:
                self.connect_result = None
            self.model_id = self.get_model(tries=2 if self.connect_result is not None else 3)
        except NiimbotTimeout as e:
            raise NiimbotConnectError(
                f"Drukarka na {self.port} nie odpowiada (port otwarty, ale brak odpowiedzi - "
                "to drugi, 'przychodzacy' port Bluetooth? wybierz inny albo uruchom --niimbot-diag)") from e
        except NiimbotError as e:   # np. zapis/odczyt padl - lacze BT nie wstalo
            raise NiimbotConnectError(str(e)) from e
        self.protocol = None
        if self.connect_result == 3:
            try:
                _, d = self.request(CMD_STATUS_DATA, b"\x01", timeout=0.6, tries=1)
                if len(d) >= 13:
                    n = d[11] * 100 + d[12]
                    self.protocol = 3 if 204 <= n < 300 else 4 if 300 <= n < 302 else 5 if n >= 302 else 0
            except NiimbotError:
                pass
        if self.task is None:
            self.task = self._pick_task()
        return self.model_id

    def _pick_task(self):
        # niimbluelib print_tasks/index.ts: B1 -> "B1"; B1 Pro / protokol >= 4 -> "D110M_V4"
        if self.model_id == 4096:
            return "b1"
        if self.model_id == 4097 or (self.protocol or 0) >= 4:
            return "v4"
        return "b1"

    def get_info(self, key, *, timeout=None, tries=2):
        _, d = self.request(CMD_GET_INFO, bytes([key]), timeout=timeout, tries=tries)
        return d

    def get_model(self, tries=2):
        d = self.get_info(INFO_MODEL, timeout=0.6, tries=tries)
        if len(d) == 1:
            return d[0] << 8
        return int.from_bytes(d[:2], "big") if d else None

    @property
    def model_name(self):
        return MODELS.get(self.model_id, f"model {self.model_id}")

    def heartbeat(self, *, timeout=0.6, tries=2):
        """Stan drukarki: {'battery', 'lid_closed', 'paper'} (pola None, gdy nieznane)."""
        kind = 4 if (self.protocol or 0) >= 3 else 1
        code, d = self.request(CMD_HEARTBEAT, bytes([kind]), timeout=timeout, tries=tries)
        hb = {"battery": None, "lid_closed": None, "paper": None}
        if code == 0xD9 and len(d) >= 6:           # Advanced2 (B1 Pro)
            hb.update(battery=d[2], lid_closed=d[4] == 0, paper=d[5] == 0)
        elif code == 0xDD:                          # Advanced1 (dlugosc zalezy od modelu)
            n = len(d)
            if n == 10:
                hb.update(lid_closed=d[8] == 0, battery=d[9])
            elif n in (13, 19):
                o = 9 if n == 13 else 15
                hb.update(lid_closed=d[o] == 0, battery=d[o + 1], paper=d[o + 2] == 0)
            elif n == 20:
                hb.update(paper=d[18] == 0)
        return hb

    def info(self):
        """Szczegoly do diagnostyki (bledy pojedynczych pol nie przerywaja)."""
        out = {"port": self.port, "model_id": self.model_id, "model": self.model_name,
               "protocol": self.protocol, "task": self.task}

        def safe(fn):
            try:
                return fn()
            except NiimbotError:
                return None
        d = safe(lambda: self.get_info(INFO_SOFTWARE, timeout=0.6))
        out["firmware"] = f"{d[0] + d[1] / 100:.2f}" if d and len(d) == 2 else None
        d = safe(lambda: self.get_info(INFO_HARDWARE, timeout=0.6))
        out["hardware"] = f"{d[0] + d[1] / 100:.2f}" if d and len(d) == 2 else None
        d = safe(lambda: self.get_info(INFO_BATTERY, timeout=0.6))
        out["battery"] = (d[0] * 25 if d[0] <= 4 else d[0]) if d and len(d) == 1 else None
        d = safe(lambda: self.get_info(INFO_SERIAL, timeout=0.6))
        if d:
            out["serial"] = d.decode("ascii", "replace") if len(d) >= 8 else d[:4].hex().upper()
        hb = safe(self.heartbeat)
        if hb:
            out.update({k: v for k, v in hb.items() if v is not None or k not in out})
        return out

    def ping(self, timeout=0.6):
        """Czas odpowiedzi (s) na GET_INFO model albo None."""
        t0 = time.perf_counter()
        try:
            self.get_info(INFO_MODEL, timeout=timeout, tries=1)
        except NiimbotError:
            return None
        return time.perf_counter() - t0

    # -- druk ----------------------------------------------------------------------
    def _refused_reason(self):
        """Po odmowie PrintStart: czy to klapka/etykiety (wtedy nie ma co czekac)?"""
        try:
            hb = self.heartbeat(timeout=0.5, tries=1)
        except NiimbotError:
            return None
        if hb.get("lid_closed") is False:
            return "otwarta klapka"
        if hb.get("paper") is False:
            return "brak etykiet"
        return None

    def _start(self, start_data, busy_wait):
        """PrintStart. Odpowiedz 00 = drukarka zajeta (konczy poprzednia etykiete,
        urwane wczesniej zadanie) -> PrintEnd i ponow, max busy_wait s."""
        end = time.monotonic() + busy_wait
        while True:
            _, d = self.request(CMD_PRINT_START, start_data, timeout=2.0)
            if d[:1] == b"\x01":
                return
            why = self._refused_reason()
            if why:
                raise NiimbotPrintError(f"Drukarka nie drukuje: {why}")
            if time.monotonic() > end:
                raise NiimbotPrintError(f"Drukarka odrzucila start druku (odp. {d.hex()}) - "
                                        "zajeta, brak etykiet albo otwarta klapka?")
            self.log("[niimbot] drukarka zajeta - zamykam poprzednie zadanie i ponawiam")
            try:
                self.request(CMD_PRINT_END, b"\x01", timeout=1.0, tries=1)
            except NiimbotError:
                pass
            time.sleep(0.3)

    def print_image(self, img, copies=1, density=3, label_type=1, *, timeout=None,
                    busy_wait=8.0, encoded=None):
        """Drukuje obraz w `copies` kopiach JEDNYM zadaniem (licznik kopii drukarki -
        obraz idzie przez Bluetooth tylko raz). Wraca po wydruku wszystkich kopii."""
        copies = max(1, min(int(copies), 999))
        rows, cols, packets = encoded or encode_image(img)
        if self.task is None:
            self.task = self._pick_task()
        v4 = self.task == "v4"
        timeout = timeout if timeout is not None else 10.0 + 6.0 * copies
        if v4:
            self._ok_when_ready("typ etykiety", CMD_SET_LABEL_TYPE, [label_type])
            self._ok("gestosc", CMD_SET_DENSITY, [density])
            # printStart9b: strony, 4x0, kolor (0 = jednokolorowy), szybkosc, flaga
            self._start(struct.pack(">H", copies) + b"\x00\x00\x00\x00" + bytes([0, 1, 0]), busy_wait)
        else:
            self._ok_when_ready("gestosc", CMD_SET_DENSITY, [density])
            self._ok("typ etykiety", CMD_SET_LABEL_TYPE, [label_type])
            # printStart7b: strony, 4x0, kolor
            self._start(struct.pack(">H", copies) + b"\x00\x00\x00\x00\x00", busy_wait)
        try:
            if v4:
                # B21 Pro/B1 Pro po Bluetooth nie odpowiadaja na 1. pakiet po PrintStart -
                # oryginalna aplikacja wysyla tu PrintStatus i nie czeka (niimbluelib).
                self.send(CMD_PRINT_STATUS)
                # setPageSize13b: wiersze, kolumny, kopie, wys. ciecia, typ ciecia, 0, sendAll, partHeight
                size = struct.pack(">HHHH", rows, cols, copies, 0) + b"\x00\x00\x00" + struct.pack(">H", 0)
                self._ok("rozmiar strony", CMD_SET_PAGE_SIZE, size, timeout=2.0, tries=2)
            else:
                self._ok("start strony", CMD_PAGE_START, b"\x01")
                self._ok("rozmiar strony", CMD_SET_PAGE_SIZE, struct.pack(">HHH", rows, cols, copies))
            # Wiersze: bez odpowiedzi, z odstepem - SPP nie ma potwierdzen, a bufor
            # drukarki jest maly (zalane pakiety = ucieta/pusta etykieta, zawieszone zadanie).
            nxt = time.perf_counter()
            for raw in packets:
                wait = nxt - time.perf_counter()
                if wait > 0:
                    time.sleep(wait)
                self._write(raw)
                nxt = time.perf_counter() + self.row_interval
            try:
                self.s.flush()
            except Exception:  # noqa: BLE001
                pass
            # PageEnd wysylamy RAZ (powtorka moglaby zamknac kolejna strone); zgubiona
            # odpowiedz nie jest bledem - o wyniku i tak decyduje PrintStatus.
            try:
                self._ok("koniec strony", CMD_PAGE_END, b"\x01", timeout=3.0, tries=1)
            except NiimbotTimeout:
                self.log("[niimbot] brak odpowiedzi na PageEnd - sprawdzam status druku")
            self._wait_printed(copies, timeout)
        finally:
            self._end()
        self.last_used = time.monotonic()

    def _wait_printed(self, copies, timeout):
        end = time.monotonic() + timeout
        last = None
        while True:
            try:
                _, d = self.request(CMD_PRINT_STATUS, b"\x01", timeout=1.0, tries=2)
            except NiimbotTimeout:
                d = None
            if d is not None and len(d) >= 4:
                page = struct.unpack(">H", d[:2])[0]
                if len(d) == 10 and d[6]:     # niimbluelib: bajt bledu tylko w 10-bajtowej odpowiedzi
                    c = d[6]
                    raise NiimbotPrintError(f"Blad druku: {PRINT_ERRORS.get(c, 'kod %d' % c)}", c)
                if page != last:
                    self.log(f"[niimbot] wydrukowano {page}/{copies}")
                    last = page
                if page >= copies:
                    return
            if time.monotonic() > end:
                why = self._refused_reason()
                raise NiimbotTimeout("Przekroczony czas druku" + (f": {why}" if why else
                                     " (brak etykiet? otwarta klapka?)"))
            time.sleep(STATUS_POLL)

    def _end(self):
        """PrintEnd (zamyka zadanie - inaczej nastepny druk dostaje 'zajeta').
        Bledy tylko do logu: etykieta mogla juz wyjsc."""
        if self.s is None:
            return
        try:
            for _ in range(3):
                _, d = self.request(CMD_PRINT_END, b"\x01", timeout=1.0, tries=2)
                if d[:1] == b"\x01":
                    break
                time.sleep(0.2)
            if self.task == "v4":
                # B21 Pro/B1 Pro gubia pierwszy pakiet po PrintEnd - "zjada" go heartbeat
                self.send(CMD_HEARTBEAT, b"\x01")
        except NiimbotError as e:
            self.log(f"[niimbot] PrintEnd: {e}")


# ----------------------------------------------------------------------
# Polaczenie wielokrotnego uzytku (dlugo zyjacy proces: worker / okno Tk)
# ----------------------------------------------------------------------
class _Pool:
    """Jedno otwarte polaczenie trzymane `keep_alive` s po wydruku: kolejna etykieta
    nie placi 1-3 s za zestawienie lacza Bluetooth. Przed uzyciem szybki ping;
    martwe polaczenie -> zamknij i otworz od nowa."""

    def __init__(self):
        self.p = None
        self.timer = None

    def acquire(self, port, **kw):
        with _print_lock:
            self._cancel_timer()
            p = self.p
            if p is not None and p.port == port and p.is_open:
                if p.ping(timeout=0.5) is not None:
                    return p, True
                p.log(f"[niimbot] {port}: stare polaczenie nie odpowiada - lacze ponownie")
            self.close()
            self.p = NiimbotPrinter(port, **kw)
            return self.p, False

    def release(self, p, keep_alive, broken=False):
        with _print_lock:
            if p is not self.p:
                p.close()
                return
            if broken or not keep_alive or keep_alive <= 0:
                self.close()
                return
            self._cancel_timer()
            t = threading.Timer(keep_alive, lambda: self._expire(t))
            t.daemon = True
            self.timer = t
            t.start()

    def _expire(self, t):
        with _print_lock:
            if self.timer is t:      # nie zamykaj, jesli w miedzyczasie ktos uzyl polaczenia
                self.timer = None
                self.close()

    def _cancel_timer(self):
        if self.timer is not None:
            self.timer.cancel()
            self.timer = None

    def peek(self, port):
        p = self.p
        return p if p is not None and p.port == port and p.is_open else None

    def close(self):
        with _print_lock:
            self._cancel_timer()
            p, self.p = self.p, None
            if p is not None:
                p.close()


_pool = _Pool()


def close_connections():
    """Zamyka trzymane polaczenie (np. przy wyjsciu programu)."""
    _pool.close()


def _dedupe(seq):
    out = []
    for x in seq:
        if x and x not in out:
            out.append(x)
    return out


def print_image_auto(port, img, copies=1, *, candidates=None, keep_alive=0, port_busy_wait=0.0,
                     log=None, serial_factory=None, feed_after=0, **print_kw):
    """Drukuje obraz (copies kopii jednym zadaniem). Gdy `port` nie dziala na etapie
    POLACZENIA (nic jeszcze nie wyslano do druku), probuje kolejnych `candidates`
    (porty Bluetooth). Zwraca port, na ktorym wydrukowano."""
    img = extend_label(img, feed_after)
    encoded = encode_image(img)           # przed otwarciem portu - lacze BT nie czeka na CPU
    ports = _dedupe([port] + list(candidates or []))
    if not ports:
        raise NiimbotConnectError("Brak portu drukarki Niimbot (sparuj ja przez Bluetooth)")
    errors = []
    kw = {"log": log, "port_busy_wait": port_busy_wait}
    if serial_factory is not None:
        kw["serial_factory"] = serial_factory
    with _print_lock:
        for pt in ports:
            try:
                p, reused = _pool.acquire(pt, **kw)
            except NiimbotConnectError as e:
                errors.append(str(e))
                if log:
                    log(f"[niimbot] {pt}: {e}")
                continue
            if log:
                log(f"[niimbot] {pt}: {'polaczenie ponownie uzyte' if reused else f'polaczono w {p.open_time:.1f} s'}"
                    f" ({p.model_name}, zadanie {p.task})")
            broken = True
            try:
                p.print_image(img, copies, encoded=encoded, **print_kw)
                broken = False
            except NiimbotPrintError:
                broken = False        # drukarka odpowiada (np. otwarta klapka) - lacze zdrowe
                raise
            finally:
                _pool.release(p, keep_alive, broken=broken)
            return pt
    if len(errors) == 1:
        raise NiimbotConnectError(errors[0])
    raise NiimbotConnectError("Zaden port Bluetooth nie odpowiada jak drukarka Niimbot: " + " | ".join(errors))


def print_image_on(port, img, copies=1, **kw):
    """Drukuje ten sam obraz copies razy (jedno zadanie, licznik kopii drukarki)."""
    return print_image_auto(port, img, copies, **kw)


def print_id_label(port, device_id, fw_version=None, **kw):
    """Drukuje etykiete ID; rzuca NiimbotError/ValueError z czytelnym opisem.
    Zwraca port, na ktorym wydrukowano."""
    img = render_id_label(device_id, fw_version)
    return print_image_auto(port, img, 1, **kw)


# ----------------------------------------------------------------------
# Porty i diagnostyka
# ----------------------------------------------------------------------
def bluetooth_port_info():
    """Porty COM po Bluetooth: [{'port', 'description', 'hwid', 'incoming'}], najpierw
    wychodzace (adres drukarki w HWID), na koncu 'przychodzace' Windows (adres 000000000000),
    ktore drukarka nigdy nie odpowiada."""
    from serial.tools import list_ports
    out = []
    for p in list_ports.comports():
        hwid = (p.hwid or "").upper()
        desc = p.description or ""
        if "BTHENUM" in hwid or "bluetooth" in desc.lower():
            incoming = "&000000000000_" in hwid
            out.append({"port": p.device, "description": desc, "hwid": p.hwid or "", "incoming": incoming})
    out.sort(key=lambda d: (d["incoming"], int(re.sub(r"\D", "", d["port"]) or 0), d["port"]))
    return out


def bluetooth_ports():
    """Porty COM po Bluetooth (kandydaci na Niimbot), np. ['COM29', 'COM30']."""
    return [d["port"] for d in bluetooth_port_info()]


def probe_port(port, **kw):
    """Sprawdza jeden port: otwarcie (1 proba), handshake, info, czas odpowiedzi.
    Zwraca dict: ok, port, open_s, rtt_ms (min/avg/max), model..., error."""
    with _print_lock:            # nie w trakcie druku
        return _probe(port, **kw)


def _probe(port, *, pings=3, serial_factory=None, details=True):
    res = {"port": port, "ok": False}
    held = _pool.peek(port)
    p = held
    try:
        t0 = time.perf_counter()
        if p is None:
            kw = {"open_tries": 1}
            if serial_factory is not None:
                kw["serial_factory"] = serial_factory
            p = NiimbotPrinter(port, **kw)
        res["open_s"] = round(time.perf_counter() - t0, 2)
        res["reused"] = held is not None
        if details:
            res.update(p.info())
        else:
            res.update(model_id=p.model_id, model=p.model_name, protocol=p.protocol, task=p.task)
        rtts = [r for r in (p.ping() for _ in range(pings)) if r is not None]
        if rtts:
            res["rtt_ms"] = (round(min(rtts) * 1000), round(sum(rtts) / len(rtts) * 1000),
                             round(max(rtts) * 1000))
        res["ok"] = True
    except NiimbotError as e:
        res["error"] = str(e)
    finally:
        if p is not None and p is not held:
            p.close()
    return res


def probe_ports(ports, **kw):
    """probe_port dla wielu portow ROWNOLEGLE (otwarcie martwego portu BT na Windows
    potrafi trwac kilka sekund - nie czekamy na kazdy po kolei)."""
    ports = _dedupe(ports)
    out = {}

    def run(pt):
        try:
            out[pt] = _probe(pt, **kw)
        except Exception as e:  # noqa: BLE001
            out[pt] = {"port": pt, "ok": False, "error": f"{type(e).__name__}: {e}"}
    # Blokade druku trzyma ten watek przez cala sonde; watki sondujace kazdy
    # SWOJ port nie biora jej (inaczej szlyby po kolei).
    with _print_lock:
        threads = [threading.Thread(target=run, args=(pt,), daemon=True) for pt in ports]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
    return [out[pt] for pt in ports]


def find_printer_port(candidates, preferred=None, **kw):
    """Pierwszy dzialajacy port (preferowany, jesli dziala) albo None + wyniki sond."""
    ports = _dedupe([preferred] + list(candidates or []))
    results = probe_ports(ports, details=False, pings=1, **kw)
    for r in results:
        if r["ok"]:
            return r["port"], results
    return None, results


def describe_probe(r):
    """Jedna linia opisu wyniku probe_port (dla logu / diagnostyki)."""
    if not r.get("ok"):
        return f"{r['port']}: NIE DZIALA - {r.get('error', '?')}"
    parts = [f"{r['port']}: OK", r.get("model") or "?"]
    if r.get("firmware"):
        parts.append(f"fw {r['firmware']}" + (f" / hw {r['hardware']}" if r.get("hardware") else ""))
    if r.get("protocol"):
        parts.append(f"protokol {r['protocol']}")
    if r.get("task"):
        parts.append(f"sekwencja {r['task']}")
    if r.get("battery") is not None:
        parts.append(f"bateria {r['battery']}%")
    if r.get("lid_closed") is not None:
        parts.append("klapka zamknieta" if r["lid_closed"] else "KLAPKA OTWARTA")
    if r.get("paper") is not None:
        parts.append("etykiety: sa" if r["paper"] else "BRAK ETYKIET")
    if r.get("serial"):
        parts.append(f"SN {r['serial']}")
    if r.get("reused"):
        parts.append("polaczenie juz otwarte")
    else:
        parts.append(f"otwarcie {r.get('open_s', 0):.1f} s")
    if r.get("rtt_ms"):
        mn, avg, mx = r["rtt_ms"]
        parts.append(f"odpowiedz {avg} ms (min {mn}, max {mx})")
    return ", ".join(parts)


def diag(port=None, out=print, probe=True):
    """--niimbot-diag: lista portow + sonda kazdego portu Bluetooth (albo podanego).
    Zwraca liste dzialajacych portow."""
    from serial.tools import list_ports
    out("Porty szeregowe:")
    allp = sorted(list_ports.comports(), key=lambda p: p.device)
    if not allp:
        out("  (brak)")
    bt = {d["port"]: d for d in bluetooth_port_info()}
    for p in allp:
        tag = ""
        if p.device in bt:
            tag = "  [Bluetooth, PRZYCHODZACY - nie drukarka]" if bt[p.device]["incoming"] else "  [Bluetooth]"
        out(f"  {p.device:8} {p.description or ''}{tag}")
        if p.device in bt:
            out(f"           {p.hwid}")
    ports = [port] if port else list(bt)
    if not probe:
        return []
    if not ports:
        out("Brak portow Bluetooth - sparuj drukarke w Ustawieniach Windows > Bluetooth "
            "(pojawia sie 2 porty COM 'Standardowy port szeregowy przez lacze Bluetooth').")
        return []
    out(f"Sprawdzam {', '.join(ports)} (rownolegle; martwy port BT moze otwierac sie kilka sekund)...")
    t0 = time.perf_counter()
    results = probe_ports(ports)
    for r in results:
        out("  " + describe_probe(r))
    ok = [r["port"] for r in results if r["ok"]]
    out(f"Czas sondowania: {time.perf_counter() - t0:.1f} s")
    if ok:
        out(f"Dzialajacy port drukarki: {ok[0]}" + (f" (dzialaja tez: {', '.join(ok[1:])})" if ok[1:] else ""))
    else:
        out("Zaden port nie odpowiada. Sprawdz: drukarka wlaczona, nie polaczona z telefonem "
            "(aplikacja Niimbot), sparowana z tym komputerem.")
    return ok


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "--png":
        render_id_label(sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None).save(sys.argv[2])
        print("zapisano", sys.argv[2])
    elif len(sys.argv) >= 2 and sys.argv[1] == "--diag":
        sys.exit(0 if diag(sys.argv[2] if len(sys.argv) > 2 else None) else 1)
    elif len(sys.argv) >= 4 and sys.argv[1] == "--test":
        _mm = feed_mm(sys.argv[3])
        print("wydrukowano na", print_image_auto(sys.argv[2], render_test_label(_mm), feed_after=_mm, log=print))
    elif len(sys.argv) >= 3:
        used = print_id_label(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None,
                              log=print)
        print("wydrukowano na", used)
    else:
        print(__doc__)
