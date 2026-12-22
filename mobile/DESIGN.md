# KalkMate — system wizualny aplikacji mobilnych

Wspólny wygląd aplikacji klienta (iOS: `mobile/ios/KalkMate/UI/Theme.swift`, `Components.swift`,
`Illustrations.swift`; Android ma odwzorować to samo). Marka jak na kalkmate.pl
(`website/src/app/globals.css`): ink, paper, signal (limonka), nagłówki szeryfowe, mono „eyebrow”.
Obsługujemy tryb jasny i ciemny (systemowy).

## Kolory

| Token | Jasny | Ciemny | Użycie |
|---|---|---|---|
| background | `#F3EFE7` (papier) | `#0B0B0B` (ink) | tło ekranów, launch screen |
| card | `#FFFFFF` | `#161616` | karty, wiersze list |
| cardHigh | `#ECE6DA` | `#232323` | pola, przyciski drugorzędne, tła ikon, tory pasków postępu |
| stroke | `#0B0B0B` 8% | `#F2EDE3` 9% | krawędzie kart (1 px), separatory |
| text | `#0B0B0B` | `#F2EDE3` | tekst główny (nigdy czysta biel) |
| muted | `#5E5A52` | `#F2EDE3` 64% | tekst drugorzędny (≥ 4,5:1) |
| accent (tekst/ikony) | `#4A6600` (oliwka) | `#D8FF3D` | linki, ikony, wyróżnione wartości, przełączniki |
| signal (wypełnienie) | `#D8FF3D` | `#D8FF3D` | przyciski główne, kropki osi czasu, pierścienie postępu, awatar |
| ink (na signal) | `#0B0B0B` | `#0B0B0B` | tekst/ikony na limonce (kontrast > 15:1) |
| device | `#121212` | `#141414` | karty-bohaterowie „urządzenia” (ciemne w obu trybach) |
| ok | `#1D7A36` | `#5AD973` | sukces, „Połączony”, doładowania |
| warn | `#9A5600` | `#FFB840` | ostrzeżenia, banery błędów |
| danger | `#C4321A` | `#FF6A52` | usuwanie, rozłączenie |

**Zasada kontrastu:** limonka `#D8FF3D` jest wyłącznie wypełnieniem z ciemnym tekstem `ink`.
Nigdy biały tekst na limonce i nigdy limonkowy tekst na jasnym tle — w trybie jasnym tekst akcentu
to oliwka `#4A6600`.

Odznaki (pill): tekst w kolorze tonu, tło ten sam kolor 14%, kapsuła, `caption` semibold.

## Typografia (skaluje się z Dynamic Type / sp)

| Rola | iOS | Android (propozycja) |
|---|---|---|
| Display (tytuł ekranu, duży tytuł nawigacji) | largeTitle, serif (New York), semibold | serif (np. Fraunces / `FontFamily.Serif`), 32–34 sp, SemiBold |
| Title / Title2 / Title3 | serif semibold | serif 28 / 22 / 20 sp |
| Headline | SF Pro semibold 17 | 17 sp Medium/SemiBold |
| Body / Subheadline / Footnote | 17 / 15 / 13 | 16 / 14 / 12 sp |
| Eyebrow | caption2 monospaced semibold, WERSALIKI, tracking 1.4 | 11 sp mono, letterSpacing 0.14 em |
| Liczby-bohaterowie (saldo, %) | largeTitle rounded bold, cyfry tabelaryczne | 34–44 sp, tnum |

Kwoty i duże liczby: twarda spacja (`699,00 zł`, `1 684 200`) — bez łamania w środku.

## Odstępy i promienie

Odstępy: 4 / 8 / 12 / 16 / 24 / 32. Margines ekranu 16 (ekrany powitania i logowania 20).
Odstęp między kartami 14.
Promienie: karta 12 — tak jak sekcje grupowanych list systemu, żeby karty i listy na jednym ekranie
miały ten sam kształt; obudowa kalkulatora na ilustracjach 18; kontrolka/przycisk/pole 12; mały element 8;
ikona w kafelku 30% boku. Pierwsza sekcja listy 14 pt pod dużym tytułem.

## Komponenty

- **Karta:** `card` + krawędź `stroke` 1 px, promień 12, padding 16; w trybie jasnym cień
  czarny 6%, blur 14, y 6; w ciemnym bez cienia.
- **Karta-bohater** (urządzenie, saldo tokenów): zawsze ciemna (`#0F0F0F`), radialna poświata
  signal 25–32% od prawego górnego rogu, krawędź biała 9%; treść w kolorach trybu ciemnego.
- **Przycisk główny:** wypełnienie signal, tekst ink `headline`, min. wysokość 52, promień 14;
  wyłączony: tło `cardHigh` + tekst `muted` (czytelny w obu trybach, bez „ciemnego na oliwce”); nacisk: skala 0,97 i lekkie przyciemnienie.
- **Przycisk drugorzędny:** `cardHigh`, tekst accent, te same wymiary.
- **Ikona w kafelku:** SF Symbol / ikona Material w kwadracie 30 pt (skaluje się), tło
  accent 14% (albo `cardHigh` w wierszach list), promień 30%; wersja „filled”: signal + ink.
- **Wiersz listy:** ikona w kafelku + tytuł; nagłówki sekcji systemowe.
- **Eyebrow:** mały nagłówek mono wersalikami nad tytułem/liczbą (np. „SALDO TOKENÓW AI”, „ZADANIE”).
- **Kropka stanu:** 8 pt w kolorze tonu; pulsuje (pierścień 2,6×) gdy coś trwa.
- **Postęp:** kapsuła 8 pt (tor `cardHigh`, wypełnienie signal) lub pierścień (grubość 12–14,
  zaokrąglone końce, procent w środku), pasek etapów (kapsuły 5 pt, ukończone = signal).
- **Baner błędu:** warn 12% + krawędź warn 25%, ikona trójkąta, opcjonalnie „Ponów”.
- **Pusty stan:** ikona 30 pt w kole accent 12% (68 pt), tytuł serif title3, opis muted, przycisk główny.
- **Ekran OLED** (ilustracje): czarny prostokąt 4:1, promień 10, tekst mono w signal z poświatą.
- **Segmenty:** zaznaczony segment signal z tekstem ink pogrubionym.
- **Paski nawigacji i zakładek:** nieprzezroczyste (tło ekranu / `#FBF9F4` jasny, `#111111` ciemny) z linią `stroke`
  — limonkowe elementy przewijane pod spodem nie barwią paska.
- **Stopki list:** kolor `muted` (systemowa szarość w trybie jasnym ma < 4,5:1 na papierze).
- **Wzory:** zadanie wpisane na kalkulatorze (bez `$`) tylko typograficznie: `x^2` → `x²`, ` - ` → ` − `
  w wyrażeniach z `=`/`^`; indeksy dolne we wzorach mniejszą cyfrą z przesunięciem linii bazowej, nie znakami ₀₁₂.

## Ruch i haptyka

Animacje krótkie (`snappy`/`smooth`, 0,2–0,6 s), wyłączone przy „Ogranicz ruch”/„Usuń animacje”.
Haptyka: sukces — sparowano, odblokowano, aktualizacja zakończona, skopiowano kod;
błąd — nieudane parowanie, zły kod AI; lekki impuls — połączono, kod parowania na ekranie.

## Struktura ekranów

- **Powitanie:** „Dodaj kalkulator” i logowanie przypięte w dolnym pasku (widoczne od razu, także na iPhonie SE
  i przy dużym tekście); karta-bohater z kalkulatorem (OLED z zadaniem, klawisze z opisami 7 8 9 ÷ C / 4 5 6 × AI / 1 2 3 − =), eyebrow „Kalkulator AI do matury”,
  tytuł serif „Twój KalkMate *w telefonie*” (druga część kursywą w accent), karta 4 funkcji
  (ikona w kafelku + tytuł + opis), przycisk główny „Dodaj kalkulator”, drugorzędny demo, link do konta.
- **Parowanie:** pasek 3 kroków (Przygotuj / Wybierz / Wpisz kod) → ilustracja OLED + karta kroków
  z numerami w kółkach signal → radar i lista znalezionych (znak, siła sygnału, „Połącz”) → duży kod
  na OLED + strzałka + makieta okienka systemowego → znacznik sukcesu (kółko signal ze znakiem ✓).
- **Kalkulator (główny):** tytuł ekranu „Kalkulator”, nazwa urządzenia tylko na karcie; karta-bohater (znak, nazwa serif, kropka stanu, pierścień baterii, OLED
  z bieżącym ekranem kalkulatora, wersja/Wi-Fi/Device ID), 4 kafelki szybkich akcji
  (Internet, Wi-Fi, Kod AI, Aktualizuj), karty: Internet przez telefon, kolejka, konto, aktualizacja.
- **Aktualizacja:** karta wersji, etapy (Pobranie / Instalacja / Podpis / Gotowe), pierścień postępu z %.
- **Konto:** awatar z inicjałami (signal), karta-bohater salda tokenów, sekcje z ikonami w kafelkach.
- **Zamówienie:** eyebrow + numer mono + kwota serif, oś czasu (kółka signal z ✓, linia accent, bieżący
  krok z poświatą), karta przesyłki z „Śledź przesyłkę”, karta dostawy.
- **Logowanie:** znak marki, tytuł serif, pola `card` z krawędzią (min. 52), przycisk główny,
  „albo”, Sign in with Apple (biały w ciemnym, czarny w jasnym) / Google na Androidzie.

Ikona aplikacji: logo z `website/public/kalkmate_icon.svg` w signal na ink z delikatną poświatą
(`mobile/ios/tools/make_icon.py`).
