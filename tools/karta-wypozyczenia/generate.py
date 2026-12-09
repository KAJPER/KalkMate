"""Karta A4 do paczki z wypozyczonym kalkulatorem: jak zwrocic + cennik oplat.

Ceny czytane z website/src/lib/content/rentalCharges.ts (ten sam cennik co
w regulaminie i w panelu /admin/rentals) — po zmianie cen wygeneruj ponownie:

    python tools/karta-wypozyczenia/generate.py [wyjscie.pdf]

Wymaga: playwright (chromium), qrcode.
"""
import base64
import html
import io
import pathlib
import re
import sys

import qrcode
import qrcode.image.svg
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
TS = ROOT / "website/src/lib/content/rentalCharges.ts"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).with_name("karta-wypozyczenia.pdf")

src = TS.read_text(encoding="utf-8")
items = [
    {"id": m[0], "label": m[1], "grosze": int(m[2]), "unit": m[3] or None}
    for m in re.findall(r'\{\s*id:\s*"([^"]+)",\s*label:\s*"([^"]+)",\s*grosze:\s*(\d+)(?:,\s*unit:\s*"([^"]+)")?\s*\}', src)
]
cap = int(re.search(r"RENTAL_CHARGES_CAP_GROSZE\s*=\s*(\d+)", src)[1])
since = re.search(r'RENTAL_CHARGES_SINCE\s*=\s*"(\d{4})-(\d{2})-(\d{2})"', src)
def _locker(key: str) -> str:
    return re.search(r'RENTAL_RETURN_LOCKER\s*=\s*\{[^}]*?' + key + r':\s*"([^"]+)"', src, re.S)[1]


locker = {k: _locker(k) for k in ("code", "address", "where", "recipient", "phone", "email")}
if len(items) < 5:
    sys.exit(f"Nie odczytano cennika z {TS}")

MONTHS = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"]
since_txt = f"{int(since[3])} {MONTHS[int(since[2]) - 1]} {since[1]}"


def pln(g: int) -> str:
    return (f"{g / 100:.2f}".replace(".", ",") if g % 100 else str(g // 100)) + " zł"


def qr_svg(url: str) -> str:
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=0)
    buf = io.BytesIO()
    img.save(buf)
    return "data:image/svg+xml;base64," + base64.b64encode(buf.getvalue()).decode()


late = next((i for i in items if i["id"] == "late"), None)
price_rows = "".join(
    f'<tr><td>{html.escape(i["label"])}</td><td class="p">{pln(i["grosze"])}'
    f'{" / " + html.escape(i["unit"]) if i["unit"] else ""}</td></tr>'
    for i in items
)

kit = ["Kalkulator KalkMate (z zamkniętą tylną klapką)", "Oryginalne pudełko", "Kabel USB-C", "Instrukcja obsługi", "Wszystkie śrubki obudowy (nic nie odkręcaj)"]
kit_html = "".join(f'<li><span class="box"></span>{html.escape(k)}</li>' for k in kit)

QR_REG = qr_svg("https://kalkmate.pl/regulamin#wypozyczenie")

page = f"""<!doctype html><html lang="pl"><head><meta charset="utf-8">
<style>
@page {{ size: A4; margin: 0; }}
* {{ box-sizing: border-box; }}
html, body {{ margin: 0; padding: 0; background: #fff; color: #111; }}
body {{ font-family: "Segoe UI", Arial, Helvetica, sans-serif; font-size: 9.4pt; line-height: 1.32; }}
.page {{ width: 210mm; height: 297mm; padding: 10mm 12mm 8mm; display: flex; flex-direction: column; }}
.bar {{ display: flex; align-items: center; justify-content: space-between; background: #0B0B0B; color: #fff; border-radius: 3mm; padding: 4mm 6mm; }}
.bar .word {{ font-size: 25pt; font-weight: 800; letter-spacing: -0.4pt; line-height: 1; }}
.bar .word i {{ font-style: normal; color: #D8FF3D; }}
.bar .tag {{ text-align: right; font-size: 8.5pt; font-weight: 700; letter-spacing: 1.4pt; text-transform: uppercase; line-height: 1.45; }}
h1 {{ font-size: 17pt; margin: 4.5mm 0 1mm; letter-spacing: -0.3pt; }}
.lead {{ margin: 0 0 3.5mm; color: #333; }}
h2 {{ display: flex; align-items: center; gap: 2.5mm; font-size: 10pt; text-transform: uppercase; letter-spacing: 1.2pt; margin: 0 0 2.2mm; padding-bottom: 1.2mm; border-bottom: 0.5mm solid #111; }}
h2 .n {{ display: inline-flex; align-items: center; justify-content: center; width: 6mm; height: 6mm; border-radius: 50%; background: #111; color: #D8FF3D; font-size: 9pt; letter-spacing: 0; }}
.cols {{ display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }}
section {{ margin-bottom: 3.6mm; }}
ul.kit {{ list-style: none; margin: 0; padding: 0; }}
ul.kit li {{ display: flex; align-items: center; gap: 2.4mm; padding: 0.6mm 0; font-weight: 600; }}
.box {{ display: inline-block; width: 4.2mm; height: 4.2mm; border: 0.45mm solid #111; border-radius: 0.8mm; flex: 0 0 auto; }}
ol.steps {{ margin: 0; padding-left: 5mm; }}
ol.steps li {{ margin-bottom: 0.9mm; }}
.addr {{ border: 0.6mm solid #111; border-radius: 2.5mm; padding: 3mm 4mm; margin: 2mm 0 0; background: #F6FFD6; }}
.addr .l {{ font-size: 7.5pt; font-weight: 800; letter-spacing: 1.2pt; text-transform: uppercase; color: #444; }}
.addr .a {{ font-size: 12.5pt; font-weight: 800; line-height: 1.3; margin-top: 0.6mm; }}
.small {{ font-size: 8.6pt; color: #444; }}
table {{ width: 100%; border-collapse: collapse; }}
td {{ padding: 0.75mm 0; border-bottom: 0.25mm solid #bbb; vertical-align: top; }}
td.p {{ text-align: right; white-space: nowrap; font-weight: 800; padding-left: 3mm; }}
tr:last-child td {{ border-bottom: none; }}
.note {{ background: #F3F3F3; border-radius: 2mm; padding: 2.2mm 3mm; font-size: 8.3pt; margin-top: 2mm; }}
.note p {{ margin: 0 0 1mm; }} .note p:last-child {{ margin: 0; }}
.dont {{ list-style: none; margin: 0; padding: 0; }}
.dont li {{ padding: 0.7mm 0 0.7mm 5mm; position: relative; }}
.dont li::before {{ content: "✕"; position: absolute; left: 0; font-weight: 800; }}
.foot {{ margin-top: auto; display: flex; align-items: center; gap: 5mm; border-top: 0.5mm solid #111; padding-top: 2.8mm; }}
.foot img {{ width: 19mm; height: 19mm; }}
.foot .t {{ flex: 1; font-size: 8.8pt; }}
.foot .t b {{ font-size: 10pt; }}
.foot .c {{ text-align: right; font-size: 9pt; font-weight: 700; line-height: 1.5; }}
</style></head><body><div class="page">

<div class="bar">
  <div class="word">Kalk<i>Mate</i></div>
  <div class="tag">Wypożyczenie kalkulatora<br>zwrot i opłaty</div>
</div>

<h1>Jak oddać wypożyczony kalkulator</h1>
<p class="lead">Najem liczy się od dnia odbioru paczki — dokładną datę końca dostałeś e-mailem. Po tej dacie AI wyłącza się samo,
a kalkulator nadaj <b>najpóźniej w ostatnim dniu najmu</b>. Chcesz dłużej? Odpisz na maila przed końcem najmu — przedłużymy.</p>

<div class="cols">
  <div>
    <section>
      <h2><span class="n">1</span>Sprawdź komplet</h2>
      <ul class="kit">{kit_html}</ul>
      <p class="small" style="margin:1.5mm 0 0">Zachowaj pudełko przez cały najem — kalkulator wraca w nim.</p>
    </section>
    <section>
      <h2><span class="n">2</span>Zapakuj i nadaj</h2>
      <ol class="steps">
        <li>Wyłącz kalkulator, przetrzyj go z kurzu, odłącz kabel i zamknij tylną klapkę.</li>
        <li>Włóż kalkulator, kabel i instrukcję do <b>oryginalnego pudełka</b>.</li>
        <li>Pudełko zapakuj w karton lub kopertę bąbelkową — tak, żeby nic się nie przesuwało.</li>
        <li>Nadaj przesyłkę <b>InPost do Paczkomatu {locker["code"]}</b> — w dowolnym Paczkomacie, PaczkoPunkcie albo przez aplikację InPost. Koszt odesłania pokrywa Najemca.</li>
        <li>Numer przesyłki odpisz na maila od nas — szybciej rozliczymy zwrot.</li>
      </ol>
      <div class="addr">
        <div class="l">Zwrot tylko do Paczkomatu InPost</div>
        <div class="a">{locker["code"]}<br>{html.escape(locker["address"]).replace(", ", "<br>", 1)}</div>
        <div class="small" style="margin-top:0.8mm">{html.escape(locker["where"])} · odbiorca: {html.escape(locker["recipient"])},
        tel. {locker["phone"]}, {locker["email"]}<br><b>Innych sposobów i adresów zwrotu nie przyjmujemy.</b></div>
      </div>
    </section>
    <section>
      <h2><span class="n">3</span>Kaucja i rozliczenie</h2>
      <p style="margin:0 0 1.5mm">Kaucję zwracamy w ciągu <b>7 dni</b> od otrzymania sprawnego i kompletnego kalkulatora —
      na rachunek, z którego była płatność. Jeśli czegoś brakuje albo kalkulator jest uszkodzony z Twojej winy,
      opłatę według cennika potrącamy z kaucji. Gdy kaucji nie było (weryfikacja tożsamości), dostaniesz e-mail
      z rozpiską, zdjęciami i linkiem do zapłaty (BLIK / przelew) — termin <b>14 dni</b>.</p>
    </section>
  </div>

  <div>
    <section>
      <h2><span class="n">4</span>Cennik opłat</h2>
      <table>{price_rows}</table>
      <div class="note">
        <p><b>Zwykłe ślady użytkowania</b> (drobne rysy, lekkie zabrudzenia) — bez opłat.</p>
        <p>Uszkodzenia spoza cennika — udokumentowany koszt naprawy. Jeśli wykażesz, że rzeczywisty koszt jest niższy, płacisz mniej.</p>
        <p>Suma opłat za braki i uszkodzenia nie przekroczy ceny nowego kalkulatora (<b>{pln(cap)}</b>).</p>
        <p>Brak zwrotu w ciągu 30 dni
        lub utrata kalkulatora — kaucja przepada, a pozostałą część wartości nowego egzemplarza dopłaca Najemca.</p>
      </div>
    </section>
    <section>
      <h2><span class="n">5</span>Czego nie robić</h2>
      <ul class="dont">
        <li>Nie odkręcaj śrubek i nie rozkręcaj obudowy. Tylną klapkę otwieraj tylko do ładowania — to normalne użytkowanie.</li>
        <li>Nie wgrywaj na kalkulator własnego oprogramowania.</li>
        <li>Nie podnajmuj i nie pożyczaj kalkulatora za opłatą.</li>
      </ul>
      <p class="small" style="margin:2mm 0 0"><b>Coś przestało działać nie z Twojej winy?</b> Napisz na kontakt@kalkmate.pl —
      naprawimy lub wymienimy egzemplarz na nasz koszt i przedłużymy najem o czas przestoju.</p>
    </section>
  </div>
</div>

<div class="foot">
  <img src="{QR_REG}" alt="">
  <div class="t"><b>Pełne zasady: regulamin, § Wypożyczenie kalkulatora</b><br>
  kalkmate.pl/regulamin#wypozyczenie · cennik obowiązuje dla najmów zawartych od {since_txt}.</div>
  <div class="c">kalkmate.pl<br>kontakt@kalkmate.pl<br>+48 600 580 888</div>
</div>

</div></body></html>"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 794, "height": 1123})
    pg.set_content(page, wait_until="load")
    overflow = pg.evaluate("() => { const e = document.querySelector('.page'); return e.scrollHeight - e.clientHeight; }")
    pg.pdf(path=str(OUT), prefer_css_page_size=True, print_background=True)
    pg.screenshot(path=str(OUT.with_suffix(".png")), full_page=True)
    b.close()
print(f"OK {OUT} (pozycji cennika: {len(items)}, przepelnienie: {overflow}px)")
