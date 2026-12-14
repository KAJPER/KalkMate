# Blog KalkMate — jak pisać wpisy, które pozycjonują się w Google

Blog piszesz w natywnej aplikacji admina (zakładka **Blog**). Wpisy są w Markdown,
trafiają do tabeli `BlogPost` (tworzonej automatycznie) i są publiczne pod `/blog`
oraz `/blog/<slug>`. Lista wpisów jest też w `sitemap.xml` i w kanale RSS `/blog/rss.xml`.

## 1. Jak działa publikacja

- **Szkic** (`draft`) — niewidoczny publicznie (404 pod adresem wpisu).
- **Opublikowany** — widoczny, gdy status = published **i** data publikacji ≤ teraz.
  Data w przyszłości = zaplanowana publikacja (bez crona).
- Pierwsza publikacja ustawia datę; ponowna publikacja jej nie zmienia.
  „Zaktualizowano” na stronie pokazuje się, gdy edytujesz wpis w innym dniu niż publikacja.
- Do publikacji wymagane: opis meta i min. 200 znaków treści.
- Zmiana sluga opublikowanego wpisu **zrywa stary link** (nie ma przekierowania) —
  slug ustaw raz, przy pierwszej publikacji.

## 2. Badanie słów kluczowych (bez drogich narzędzi)

1. **Google Search Console → Skuteczność → Zapytania**: frazy, na które strona już się
   wyświetla (pozycje 8–30 to najłatwiejsze wygrane — dopisz o nich osobny wpis lub rozbuduj istniejący).
2. **Podpowiedzi Google** i „Podobne wyszukiwania”/„Ludzie pytają także” — wpisz frazę
   (np. „matura z fizyki”) i zbieraj końcówki. To prawdziwe pytania uczniów i rodziców.
3. **Google Trends** — sezonowość (szczyt: wrzesień–listopad „plan nauki”, kwiecień–maj
   „arkusze CKE”, czerwiec–lipiec „wyniki matury”). Publikuj 4–8 tygodni PRZED szczytem.
4. **Fora i grupy** (Reddit r/Polska, grupy maturalne na FB, komentarze pod filmami) —
   słownictwo uczniów bywa inne niż w poradnikach.
5. Zapisz dla wpisu: **jedna fraza główna** + 3–6 fraz pobocznych. Jedna fraza główna =
   jeden wpis (unikaj kanibalizacji: dwa wpisy na tę samą frazę osłabiają się nawzajem).

## 3. Intencja wyszukiwania

Zanim napiszesz, wyszukaj frazę i zobacz, co Google pokazuje w TOP 5.

| Intencja | Przykład frazy | Co pisać |
|---|---|---|
| Informacyjna | „jak zdać maturę z matematyki” | poradnik, plan, lista kroków |
| Rozwiązanie zadań | „zadania maturalne fizyka rozwiązania” | rozbiór zadania krok po kroku |
| Porównanie/decyzja | „korepetycje matura cena” | uczciwe porównanie opcji, ceny, kryteria |
| Zakupowa | „kalkulator na maturę” | co wolno na egzaminie, jak wybrać (+ delikatne CTA) |

Pisz pod intencję z TOP 5: jeśli wszędzie są listy — zrób listę; jeśli tabele cen — dodaj tabelę.

## 4. Tytuł, opis, slug

- **Tytuł (H1 / `title`): 50–60 znaków.** Fraza główna na początku, potem korzyść.
  Przykład: „Jak zdać maturę z matematyki — plan na 8 tygodni”. Aplikacja pokazuje licznik.
- **Opis meta: 120–160 znaków.** Zawiera frazę główną, obiecuje konkret i zachęca do kliknięcia.
  To nie jest czynnik rankingowy wprost, ale decyduje o CTR.
- **Slug**: krótki, bez polskich znaków i słów-wypełniaczy, np. `jak-zdac-mature-z-matematyki`.
  Rok w slugu tylko, jeśli wpis ma być co roku nowy (lepiej aktualizować ten sam adres).
- **Okładka**: 1200×630, z opisem alternatywnym (`alt`) opisującym obraz (nie tylko frazę).

## 5. Struktura wpisu

- Tytuł wpisu to jedyny `H1` — w treści zaczynaj od `##` (H2); `#` zostanie zamieniony na H2.
- **Pierwszy akapit (2–3 zdania)**: odpowiedz na pytanie od razu i użyj frazy głównej.
  Google często cytuje ten fragment jako „featured snippet”.
- **H2** = główne pytania/etapy (część z nich z frazami pobocznymi), **H3** = podpunkty.
  Spis treści generuje się sam z H2/H3 (dla dłuższych wpisów).
- Krótkie akapity, listy, tabele, wzory (`$x^2$`, `$$...$$` — KaTeX).
- **Sekcja FAQ na końcu** (`## Najczęstsze pytania` + pytania jako `###`) — odpowiedzi 2–4 zdania.
  Pytania bierz z „Ludzie pytają także”.
- Długość: poradnik 1200–2500 słów, rozbiór zadania 600–1200. Pisz tyle, ile potrzeba —
  nie „lej wody”. Checklista w aplikacji ostrzega poniżej 800 słów.
- Co najmniej jeden obraz z sensownym `alt` na wpis (schemat, wykres, zdjęcie zadania).

## 6. Linkowanie wewnętrzne

- Każdy wpis: **min. 1 link do produktu** (strona główna `/` lub sekcja zakupu `/#kup-teraz`)
  w naturalnym miejscu — tam, gdzie czytelnik ma problem, który KalkMate rozwiązuje.
  Anchor opisowy („kalkulator AI do nauki do matury”), nie „kliknij tutaj”.
- **2–3 linki do innych wpisów** (`/blog/inny-slug`). Nowy wpis dodaj też do 1–2 starszych.
- Wpisy „filarowe” (np. „Matura z matematyki — kompletny przewodnik”) linkują do wpisów
  szczegółowych i odwrotnie.
- Linki zewnętrzne tylko do wiarygodnych źródeł: **cke.gov.pl**, arkusze i informatory CKE,
  podstawa programowa, oke.*. Dla E-E-A-T źródła są plusem.
- Pod wpisem strona sama pokazuje „Czytaj dalej” (powiązane po tagach) — dlatego tagi
  trzymaj spójne: `matematyka`, `fizyka`, `chemia`, `biologia`, `matura`, `plan nauki`, `AI w nauce`.

## 7. E-E-A-T (doświadczenie, ekspertyza, autorytet, zaufanie)

- Podpisuj wpisy **prawdziwym autorem** (imię i nazwisko, najlepiej z krótką notką o autorze)
  — domyślne „Zespół KalkMate” jest słabszym sygnałem.
- Pokazuj **daty**: publikacja i aktualizacja. Przy wpisach o maturze co roku sprawdź
  zmiany w wymaganiach CKE i zaktualizuj datę/treść (edycja z aplikacji ustawia `updatedAt`).
- Cytuj źródła (CKE, podstawa programowa, badania o uczeniu się), linkuj je.
- Dawaj **własne doświadczenie**: zdjęcia z testów urządzenia, realne zadania i ich rozwiązania,
  błędy AI, które znalazłeś. Tego nie skopiuje konkurencja.
- Nie kopiuj treści z innych stron ani nie publikuj nieredagowanych tekstów z AI —
  Google obniża jakość takich stron. AI może pomagać w szkicu, ale sprawdź każdy fakt i wzór.

## 8. Czego NIE pisać (prawo, uczciwość, zaufanie)

- **Żadnych gwarancji wyniku** („zdasz na 100%”, „gwarantowane 5 punktów więcej”).
  Można pisać o nauce i oszczędności czasu, nie o obiecanym wyniku egzaminu.
- **AI może się mylić** — nie przedstawiaj rozwiązań AI jako bezbłędnych; zachęcaj do
  sprawdzania z podręcznikiem/nauczycielem. Najlepiej pokaż to w przykładzie.
- **Ściąganie jest niedozwolone.** Na prawdziwej maturze nie wolno używać urządzeń
  elektronicznych poza dozwolonym zestawem (kalkulator prosty/naukowy wg komunikatu CKE).
  KalkMate to produkt do **nauki**, sprawdzania własnych rozwiązań i powtórek — nigdy nie
  sugeruj użycia na egzaminie. Nie pisz tytułów w stylu „jak oszukać na maturze”.
- Nie twierdź, że KalkMate jest „oficjalnie dopuszczony” lub „zatwierdzony przez CKE”.
- Ceny konkurencji (korepetycje) podawaj jako przedziały z datą i źródłem; nie porównuj
  w sposób, który wprowadza w błąd (uczciwa reklama porównawcza). Ceny własnego produktu
  sprawdź na stronie głównej, zanim je wpiszesz.
- Nie zbieraj danych osobnych uczniów w komentarzach/przykładach; zdjęcia zadań bez danych osobowych.

## 9. Jak często publikować

- Realny cel: **1 wpis tygodniowo** albo 2 w miesiącu, ale dobrych. Regularność > ilość.
- Raz na kwartał **odśwież** 3 najlepsze wpisy (nowe dane, FAQ, daty) zamiast pisać nowe.
- Kalendarz: wrzesień–listopad (plany nauki, korepetycje), grudzień–luty (arkusze próbne),
  marzec–maj (ostatnia prosta, zadania CKE), czerwiec–lipiec (wyniki, rekrutacja na studia).

## 10. Pomiar efektów

1. **Google Search Console**: dodaj właściwość `kalkmate.pl`, wyślij `https://kalkmate.pl/sitemap.xml`
   (zawiera wpisy bloga). Po publikacji użyj „Sprawdzenie adresu URL → Poproś o zindeksowanie”.
2. Co tydzień: **Skuteczność → Strony** z filtrem `/blog/` — wyświetlenia, kliknięcia, CTR, pozycja.
   - dużo wyświetleń, niski CTR → popraw tytuł i opis meta,
   - pozycja 8–20 → dopisz sekcje/FAQ, dodaj linki wewnętrzne,
   - brak wyświetleń po 4–6 tygodniach → sprawdź indeksowanie i czy wpis nie dubluje innego.
3. **Indeksowanie → Strony**: czy wpisy nie lądują w „Odkryto, ale nie zindeksowano”.
4. **Konwersja**: ruch z `/blog/*` na stronę główną/koszyk (Clarity i statystyki w panelu admina).
   Wpis, który ma ruch, ale nie prowadzi do produktu, potrzebuje lepszego CTA lub linku.
5. Mierz po 8–12 tygodniach, nie po 3 dniach — SEO działa z opóźnieniem.

## 11. Checklista przed publikacją

- [ ] Fraza główna w tytule, w pierwszym akapicie i w co najmniej jednym H2
- [ ] Tytuł 50–60 zn., opis 120–160 zn.
- [ ] ≥ 800 słów (poradnik) i sekcja FAQ
- [ ] Min. 1 link do produktu + 2–3 do innych wpisów + 1–2 do źródeł (CKE)
- [ ] Okładka z `alt`, obrazy w treści z opisem
- [ ] Autor, data, brak obietnic wyniku, brak zachęty do ściągania
- [ ] Wzory sprawdzone (podgląd), fakty zweryfikowane

## 12. 15 pomysłów na wpisy

| # | Tytuł roboczy | Fraza główna | Intencja |
|---|---|---|---|
| 1 | Jak zdać maturę z matematyki — plan na 8 tygodni | jak zdać maturę z matematyki | informacyjna |
| 2 | Kalkulator na maturę — jaki wolno, a jaki nie? | kalkulator na maturę | informacyjna / zakupowa |
| 3 | Zadania maturalne z fizyki z rozwiązaniami — 5 typów i jak je rozbierać | zadania maturalne fizyka rozwiązania | rozwiązania zadań |
| 4 | Korepetycje na maturę — ile kosztują i kiedy się opłacają | korepetycje matura cena | porównanie / decyzja |
| 5 | Wzory maturalne z matematyki — ściąga do nauki (tablice CKE) | wzory maturalne matematyka | informacyjna |
| 6 | Matura z chemii — najczęstsze błędy w zadaniach obliczeniowych | matura chemia zadania obliczeniowe | rozwiązania zadań |
| 7 | Jak uczyć się do matury z biologii, żeby zapamiętać więcej | jak uczyć się do matury z biologii | informacyjna |
| 8 | Arkusze maturalne CKE — gdzie pobrać i jak ich używać do nauki | arkusze maturalne CKE | informacyjna |
| 9 | Jak uczyć się z AI do matury — mądrze i bez oszukiwania | nauka z AI matura | informacyjna |
| 10 | Matura z matematyki: poziom podstawowy vs rozszerzony — co wybrać | matura matematyka podstawa czy rozszerzenie | decyzja |
| 11 | Ile punktów trzeba mieć na maturze z matematyki? Progi i wymagania na studia | ile punktów na maturze z matematyki | informacyjna |
| 12 | Planimetria na maturze — 7 schematów, które wracają co roku | planimetria matura zadania | rozwiązania zadań |
| 13 | Jak zrobić plan nauki do matury na 100 dni | plan nauki do matury | informacyjna |
| 14 | Prawdopodobieństwo na maturze krok po kroku (z przykładami CKE) | prawdopodobieństwo matura zadania | rozwiązania zadań |
| 15 | Kalkulator naukowy vs kalkulator AI do nauki — co wybrać dla ucznia | kalkulator naukowy czy ai do nauki | porównanie / zakupowa |

Wskazówki do konkretnych wpisów: #2 — zacznij od aktualnego komunikatu CKE o dozwolonych
przyborach i jasno napisz, że KalkMate nie jest przeznaczony na egzamin; #4 i #15 — uczciwe
porównanie z datą i źródłami cen; #9 — pokaż też błędy AI i jak je wychwycić.
