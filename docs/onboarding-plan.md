# Pierwsza konfiguracja z aplikacją: plan

Cel: klient wyjmuje kalkulator z pudełka, otwiera aplikację i jest prowadzony krok po kroku aż do pierwszego rozwiązanego zadania. Bez instrukcji i bez szukania po menu.

To jest plan do akceptacji. Nic z niego nie jest jeszcze zrobione, chyba że w tabeli jest napisane „jest”.

## Zasady

1. **Jeden ekran = jedna czynność.** Film pokazuje ruch, pod nim jedno zdanie i jeden przycisk.
2. **Aplikacja sama przechodzi dalej**, gdy wykryje, że krok jest zrobiony.
3. **Kod AI wpisuje się w aplikacji raz.** Służy do odblokowania, przypisania do konta i zmiany kodu.
4. **Kalkulator po włączeniu wygląda jak zwykły kalkulator.** O telefonie wspomina dopiero po wpisaniu kodu AI.
5. **Można przerwać i wrócić.** Aplikacja sprawdza, co już jest zrobione, i zaczyna od pierwszego brakującego kroku.

## Jak jest dzisiaj

- Parowanie jest schowane głęboko: kod AI → Ustawienia → WiFi i konto → Telefon → Połącz z telefonem. Aplikacja podaje złą ścieżkę („Ustawienia → Telefon”).
- Po sparowaniu aplikacja pokazuje „Gotowe” i zostawia klienta samego. Konto, WiFi i przypisanie są w różnych miejscach.
- Kod licencji z pudełka (+2 mln tokenów) da się wpisać tylko na stronie.
- **Kalkulatory w sprzedaży mają firmware 2.x bez Bluetooth.** Cały ten plan działa od 3.0.0.

## Przebieg

| # | Telefon | Kalkulator | Co robi klient | Pominąć? |
|---|---|---|---|---|
| 1 | Powitanie, kręcący się kalkulator, „Zaczynamy” | wyłączony | stuka przycisk | – |
| 2 | „Włącz kalkulator” | `0` | przesuwa w prawo suwak F 5/4 CUT nad MC | – |
| 3 | „Wpisz kod AI na kalkulatorze” | błysk `AI`, potem **nowy ekran** „Połączyć z telefonem?” | wpisuje kod, naciska OK | – |
| 4 | Szuka i łączy się sam, potem „Przepisz 6 cyfr” | duży kod, np. `042 917` | przepisuje cyfry do okienka iPhone'a | – |
| 5 | „Wpisz kod AI”, propozycja Face ID | `Sparowano` | wpisuje ten sam kod AI w aplikacji | – |
| 6 | „Zaloguj się”: Apple, Google albo e-mail | menu | loguje się | tak, ale bez konta AI nie działa |
| 7 | „Ustaw własny kod” (**tylko gdy kod to 1111**) | prośba o nowy kod | wpisuje nowy kod w telefonie i na kalkulatorze | nie, bez tego nie ma przypisania |
| 8 | „Kalkulator jest Twój”, saldo tokenów | menu | nic, dzieje się samo | – |
| 9 | „Internet dla kalkulatora”: lista sieci WiFi | menu | wybiera sieć, wpisuje hasło | tak: „Używaj internetu z telefonu” |
| 10 | „Jest nowsza wersja” (**tylko gdy jest**) | pasek postępu | potwierdza na kalkulatorze | tak: „Później” |
| 11 | „Zrób pierwsze zdjęcie”, postęp na żywo | aparat, potem rozwiązanie | robi zdjęcie zadania | tak |
| 12 | „Gotowe!” i to samo rozwiązanie na dużym ekranie | rozwiązanie | – | – |

Klient z własnym kodem z zamówienia, zalogowany i z aktualną wersją nie zobaczy kroków 6, 7 i 10.

### Dlaczego taka kolejność

- **Najpierw kalkulator, potem konto.** Klient od razu widzi, że sprzęt działa.
- **Własny kod przed przypisaniem.** Serwer odrzuca fabryczny kod 1111.
- **WiFi po przypisaniu.** Przypisanie może pójść przez internet telefonu, więc hasło do WiFi nikogo nie zatrzyma.
- **Aktualizacja prawie na końcu.** Trwa najdłużej i restartuje kalkulator.
- **Koniec to rozwiązane zadanie**, a nie napis „Sparowano”.

### Szczegóły i błędy

**2. Włączanie.** Pod filmem link „Nic się nie świeci?” prowadzi do filmu o ładowaniu (2 śrubki z tyłu, port USB-C w środku).

**3. Kod AI.** Podpowiedź: „1111 albo kod wybrany w zamówieniu”.
- Nowy ekran na kalkulatorze: `Polaczyc z telefonem?` / `OK = tak, C/CE = pozniej`. Pojawia się po wejściu w tryb AI, dopóki nie ma sparowanego telefonu. Po wybraniu „później” już nie wraca, a reset fabryczny go przywraca.
- Kto go pominął, dostaje w aplikacji pełną ścieżkę przez menu.

**4. Parowanie.** Okno na kalkulatorze trwa 2 minuty, na przepisanie cyfr jest 30 sekund.
- Bluetooth wyłączony albo brak zgody: jasny komunikat i przycisk do ustawień.
- Zły kod albo za późno: „Spróbuj jeszcze raz”, kalkulator pokaże nowe cyfry.
- Dwa kalkulatory w pobliżu: lista z nazwami, bez automatycznego wyboru.
- Nic nie znaleziono po 20 s: pytanie „Czy na kalkulatorze jest ekran łączenia?”. Odpowiedź „nie mam takiego ekranu” prowadzi do instrukcji dla starszych kalkulatorów (niżej).

**5. Odblokowanie.** Zły kod: aplikacja pokazuje, ile prób zostało. Po 5 błędach kalkulator blokuje się na minutę.

**6. Konto.** Rejestracja e-mailem wymaga kliknięcia linku w poczcie, dlatego Apple i Google są na górze. Kalkulator nie może w tym czasie zasnąć (dziś usypia po 4 min). Jeśli jednak zaśnie: „Naciśnij dowolny klawisz, wracamy do konfiguracji”.

**7. Własny kod.** Ten ekran jest już zrobiony w iOS jako część „Przypisz”.

**8. Przypisanie i tokeny.** W tle: kalkulator zgłasza kod serwerowi, serwer przypisuje go do konta, aplikacja pokazuje saldo.
- Kalkulator jest na innym koncie: wyjaśnienie i kontakt. Konto można zmienić raz na 30 dni.

**9. Internet.** Sieci wyszukuje kalkulator, więc widać tylko te, które obsłuży (2,4 GHz). Hasło jest od razu sprawdzane.
- Złe hasło: zostajemy na ekranie z wpisanym hasłem.
- Brak sieci na liście: podpowiedź o 2,4 GHz oraz „Używaj internetu z telefonu”.

**11. Pierwsze zadanie.** Film: Rozwiąż zadanie → Zdjęcie kamery → OK. Zadanie do sfotografowania warto wydrukować na ulotce, żeby każdy miał je pod ręką. Pokazywanie go na ekranie telefonu trzeba najpierw sprawdzić, bo zdjęcia ekranów bywają nieczytelne.
- Nieostre zdjęcie: „Trzymaj ok. 15 cm od kartki i zrób jeszcze raz” (odległość do sprawdzenia).
- Brak internetu: zadanie czeka w kolejce, aplikacja pomaga go włączyć.

### Klienci ze starszym kalkulatorem (firmware 2.x)

Nie połączą się, dopóki nie zaktualizują kalkulatora przez WiFi. Aplikacja pokazuje osobną, krótką ścieżkę: WiFi na kalkulatorze → Ustawienia → System → Aktualizacja → powrót do kroku 3. Działa to dopiero, gdy wersja 3.x zostanie wydana w OTA.

## Co trzeba dorobić

| | Jest | Do zrobienia |
|---|---|---|
| **Kalkulator** | parowanie z kodem, odblokowanie, lista i dodawanie WiFi ze sprawdzeniem hasła, zmiana kodu AI, zgłaszanie kodu serwerowi, aktualizacja przez telefon, zdarzenia o postępie zadania | ekran „Połączyć z telefonem?” (12 języków), blokada uśpienia podczas konfiguracji (z limitem czasu), naprawa wysyłania przez telefon (błąd -3) |
| **iPhone** | wyszukiwanie i parowanie, odblokowanie, logowanie Apple/Google/e-mail, własny kod + przypisanie, WiFi, aktualizacja, tokeny, historia | jeden przewodnik łączący te ekrany, wznawianie, odtwarzacz filmów, ekran „pierwsze zadanie”, ścieżka dla starszych kalkulatorów, „Dokończ konfigurację” na ekranie głównym, naprawa Face ID |
| **Android** | parowanie, WiFi, konto, aktualizacja | to samo co iPhone, a dodatkowo własny kod + przypisanie w jednym ciągu |
| **Serwer** | przypisywanie, tokeny za kod z pudełka (2 mln) i na start (200 tys.) | tokeny z pudełka dodawane przy przypisaniu (decyzja 1), krótki adres do sklepów z aplikacją |
| **Pudełko** | ulotka z 8 krokami | kod QR „Zacznij tutaj”, wydrukowane zadanie testowe |

Warunek startu: aplikacja musi być w App Store i Google Play, a nowe kalkulatory muszą wychodzić z firmware 3.x.

## Filmy 3D

### Wspólne ustawienia

- **Kadr:** kwadrat 1080 × 1080, 30 kl./s, bez dźwięku. Kalkulator w środku, 10% marginesu z każdej strony.
- **Tło:** przezroczyste w pliku źródłowym. W aplikacji podłożę kolor `#0F0F0F`.
- **Co mi dać:** ProRes 4444 z przezroczystością (`.mov`) albo sekwencję PNG. Na format aplikacji (HEVC/H.264) przerobię sam.
- **Waga po przeróbce:** do 1,5 MB na film, wszystkie razem do 10 MB.
- **Pętla:** ostatnia klatka taka sama jak pierwsza. Pierwsza klatka musi być zrozumiała jako zdjęcie, bo zobaczą ją osoby z włączonym „Ogranicz ruch”.
- **Światło i kamera:** takie same we wszystkich filmach, neutralne, lekko z góry.
- **Napisy na ekranie kalkulatora:** wersja polska i angielska. Najlepiej zrób ekran jako osobny materiał, wtedy wystarczy podmienić obraz (proporcje 4:1, 256 × 64).
- **Zgodność z prawdziwym kalkulatorem:** niebieski klawisz `C/CE`. W starym filmie `A_sleek_professional_sho.mp4` jest czerwony `AC`, więc nie wzoruj się na nim.
- **Logo:** na obudowie jest „esperanza”. W filmach daj KalkMate albo gładką obudowę, żeby nie pokazywać w aplikacji cudzej marki.

### Lista ujęć

| | Film | Co widać i jaki ruch | Pętla | Potrzebny |
|---|---|---|---|---|
| F1 | Obrót | pełny powolny obrót, na ekranie `KalkMate`, z tyłu widać kamerę | 8 s | **tak** (krok 1) |
| F2 | Włączanie | zbliżenie na suwak F 5/4 CUT nad MC, przesuwa się w prawo, ekran zapala się z `0` | 4 s | **tak** (krok 2) |
| F3 | Kod AI | wciskają się kolejno 4 klawisze, błysk `AI`, potem pytanie o telefon i wciśnięty OK | 6 s | **tak** (krok 3) |
| F4 | Kod parowania | kalkulator obok telefonu, 6 cyfr „przelatuje” z ekranu do okienka w telefonie | 6 s | **tak** (krok 4) |
| F5 | Zdjęcie zadania | kalkulator zjeżdża nad kartkę, ramka łapie zadanie, OK, na ekranie pojawia się rozwiązanie | 8 s | **tak** (krok 11) |
**Stan 2026-12-23:** wszystkie filmy i rendery są gotowe. Aplikacja iOS ma F2–F5 i I1–I6 (PL i EN) oraz R1, R3 i R4; przy pierwszym dodawaniu kalkulatora I1 jest krokiem 1 (przed włączeniem), a po sparowaniu lecą I4 → I5 → I3; później wszystkie są w Ustawienia → Filmy instruktażowe i pod przyciskiem na ekranie powitalnym. F1, F7, F8 i F9 odpadają, bo w aplikacji za dużo się ruszało. Zamiast nich nieruchome rendery.

### Nieruchome rendery

PNG 1600 × 1600 z przezroczystym tłem, światło jak w filmach, całe przedmioty w kadrze (bez miękkich, uciętych brzegów), 8% marginesu.

| | Render | Co widać | Gdzie w aplikacji | Potrzebny |
|---|---|---|---|---|
| R1 | Okładka | kalkulator obrócony ok. 25° w lewo i lekko odchylony do tyłu, na ekranie `F5_6_rozwiazanie.png` | ekran powitalny i karta na stronie głównej | **tak** |
| R2 | Ładowanie | tył, 2 śrubki obok, klapka odłożona na bok, wpięty kabel USB-C, wnętrze ciemne i rozmyte | „Nic się nie świeci?”, niska bateria | **tak** |
| R3 | Kamera | kalkulator od tyłu pod kątem nad kartką z `2x² + 3x − 5 = 0`, kamera wyraźnie widoczna | „Zrób pierwsze zdjęcie” | **tak** |
| R4 | Internet przez telefon | kalkulator i telefon obok siebie, między nimi cienka limonkowa linia `#D8FF3D` | „Internet przez telefon” | opcjonalny |

W aplikacji: `Resources/Renders/render_okladka.webp`, `render_kamera.webp`, `render_internet.webp`.

### Filmy instruktażowe (strona pomocy, YouTube, maile, w aplikacji dopiero po dotknięciu)

Ustawienia jak w filmach F2–F5: 1080 × 1080, 30 kl./s, przezroczyste tło, bez dźwięku i napisów (jeden film na wszystkie języki).

| | Film | Przebieg | Długość |
|---|---|---|---|
| I1 | Ładowanie | odwrócenie na tył → 2 śrubki u góry → podważenie obudowy od góry i odłożenie → wpięcie USB-C → czerwona dioda na płytce | 12 s |
| I2 | Składanie | dioda gaśnie → kabel wychodzi → obudowa wchodzi dołem, potem góra → 2 śrubki → odwrócenie na przód | 7 s |
| I3 | Dobre zdjęcie | krzywo i za blisko → poprawa: równo nad kartką, całe zadanie w ramce → 5 → bez ruchu do błysku | 8 s |
| I4 | Klawisze w menu | 8 i 2 przesuwają zaznaczenie, 5 wchodzi, 4 cofa | 8 s |
| I5 | Wi-Fi | Ustawienia → WiFi i konto → Sieć WiFi → wybór sieci → hasło → połączono | 10 s |
| I6 | Zapomniany kod | na ekranie „0” przytrzymanie C/CE 5 s → pytanie → 5 → restart (kasuje wszystkie dane) | 8 s |

Ostatnia klatka I1 z zapaloną diodą zastępuje render R2. R3 zostaje osobno, bo w I3 nie widać kamery. Dokładna lista z klatkami: `ekrany-do-filmow/LISTA_RENDEROW.md` (poza repo).

**Wersje angielskie filmów:** F3, F4 i F5 z ekranami z folderu `EN`. F2 nie ma napisów, więc zostaje wspólny.

W F3 nie pokazuj konkretnych cyfr kodu, bo klienci mają różne. W F4 użyj cyfr `042 917`, a aplikacja dopisze „Twój kod będzie inny”.

### Do czasu gotowych filmów

- **F1:** `website/public/nowy.mp4`, przycięty do kwadratu. Trzeba odciąć znaczek w prawym dolnym rogu.
- **F3 i F5:** krótkie wycinki z `pokaz-klawiszy.mp4` i filmu instruktażowego ze strony.
- **Pozostałe:** nieruchome zdjęcie kalkulatora z zaznaczonym miejscem. Bez rysowanego kalkulatora, który jest teraz w aplikacji.

Podmiana na filmy 3D to później tylko wymiana plików.

## Decyzje dla Ciebie

**1. Skąd klient dostaje tokeny z pudełka?**
Rekomendacja: **automatycznie przy przypisaniu kalkulatora**. Przy pakowaniu łączymy kod licencji z numerem kalkulatora, a klient nic nie wpisuje. Wpisywanie kodu w aplikacji jest dodatkowym krokiem i może zostać zakwestionowane przez Apple (zasady o odblokowywaniu kodami poza App Store). Minus: pakując, trzeba pilnować, żeby kod trafił do właściwego pudełka.

**2. Czy nowy kalkulator ma sam proponować połączenie z telefonem?**
Rekomendacja: **tak, ale dopiero po wpisaniu kodu AI**, z możliwością pominięcia. Bez tego klient musi przejść przez cztery poziomy menu. Przed kodem nic się nie zmienia, nadal widać zwykły kalkulator.

**3. Kiedy to wypuścić?**
Rekomendacja: **najpierw nowe kalkulatory z firmware 3.x, dopiero potem aktualizacja OTA dla obecnych klientów.** Wersja 3.0.0 jest świeżo po naprawie restartów przy łączeniu i ma jeszcze błąd przy wysyłaniu przez telefon. Błąd na nowych sztukach dotknie kilku osób, a w OTA wszystkich naraz.
