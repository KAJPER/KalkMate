# Analityka konwersji (lejek CRO)

Dokument opisuje anonimową analitykę konwersji KalkMate: co dokładnie jest zbierane, czego NIE jest, na jakiej podstawie prawnej, jak długo przechowywane oraz jak czytać dane. Jest też źródłem faktów dla polityki prywatności (rozdział 3 i 4).

Kod: `src/lib/funnel.ts` (tabela, biała lista, retencja), `src/lib/funnelClient.ts` (klient), `src/components/LandingAnalytics.tsx` (scroll / sekcje / CTA / FAQ), `src/app/api/funnel/route.ts` (przyjmowanie), `src/lib/conversion.ts` + `src/app/api/admin/conversion/route.ts` (raport dla admina).

## 1. Co jest zbierane

Każde zdarzenie to jeden wiersz tabeli `FunnelEvent` (SQLite, tworzona surowym SQL w `ensureFunnelTable`, kolumny dodawane przez `ALTER TABLE`):

| Kolumna | Wartości |
|---|---|
| `id` | losowy UUID wiersza (nie jest powiązany z osobą) |
| `event` | nazwa zdarzenia (lista niżej) |
| `lang` | kod języka strony: pl, en, de, cs, sk, lt, be, es, pt, fr, it (z adresu strony), albo puste |
| `country` | kraj dostawy wybrany w formularzu (kod ISO-2 lub `OTHER`), tylko zdarzenia z formularza zamówienia; inaczej puste |
| `device` | `mobile` albo `desktop` (z user-agenta; sam user-agent NIE jest zapisywany) |
| `provider` | `stripe` albo `p24`, tylko `payment_start` i `payment_return` |
| `detail` | krótka etykieta z białej listy (tabela niżej), max 24 znaki, albo puste |
| `channel` | kanał wejścia tej odsłony: `search`, `paid`, `social`, `email`, `ai`, `referral`, `direct`, albo puste |
| `campaign` | wartość `utm_campaign` z adresu (małe litery, cyfry, `._-+` i spacja, max 40 znaków), albo puste |
| `medium` | wartość `utm_medium` (małe litery, cyfry, `._-+`, max 20 znaków), albo puste — odróżnia maile automatyczne (`flow`) od kampanii |
| `createdAt` | czas zdarzenia, ms od 1970 (bigint) |

### Lista zdarzeń

Zdarzenia z przeglądarki (`POST /api/funnel`):

| `event` | Kiedy | `detail` |
|---|---|---|
| `landing_view` | wejście na landing (jeden raz na załadowanie strony) | brak |
| `view_buy` | sekcja zakupu `#kup-teraz` w widoku (>= 20% powierzchni), raz na stronę | przedział czasu od załadowania: `lt10s`, `10-30s`, `30-60s`, `1-3m`, `3-10m`, `gt10m` |
| `sticky_click` | klik w przyklejony pasek "Zamów" (mobile) | brak |
| `form_open` | otwarcie okna zamówienia (z dowolnego przycisku, paska lub linku `?checkout=true`) | przedział czasu jak wyżej |
| `form_submit` | formularz zamówienia przeszedł walidację | przedział czasu jak wyżej |
| `scroll_depth` | przewinięcie strony do 25 / 50 / 75 / 100% wysokości dokumentu, każdy próg raz | `25`, `50`, `75`, `100` |
| `section_view` | sekcja widoczna w >= 35% | `jak-dziala`, `przedmioty`, `hardware`, `galeria`, `opinie`, `wypozyczenie`, `faq` |
| `cta_click` | klik w oznaczony przycisk (`data-cta`) | `hero_buy`, `hero_how`, `hero_rent`, `nav_rent`, `rental_go`, `rental_buy`, `footer_buy`, `buy_order` (przycisk zamówienia w sekcji zakupu), `buy_cart` (dodaj do koszyka) |
| `faq_open` | rozwinięcie pytania FAQ (raz na pytanie na stronę) | numer pytania `1`..`39` |
| `plan_interact` | zmiana ilości / kraju / otwarcie pola kuponu w formularzu | `qty_1`..`qty_9`, `country_pl`, `country_intl`, `coupon_toggle` |
| `coupon_result` | wynik sprawdzenia kodu rabatowego (bez treści kodu) | `ok`, `invalid`, `rejected` (kupon odrzucony przy płatności), `error` (błąd połączenia) |
| `checkout_error` | błąd w formularzu / płatności, w sposób zgrubny | `pickup_point`, `address`, `region`, `personalize_code`, `personalize_name`, `personalize_consent`, `server`, `connection`, `coupon_rejected`, `payment_failed` |
| `checkout_close` | zamknięcie okna zamówienia, na którym kroku | `form`, `map`, `payment`, `processing`, `error`, `success`, `pending` |

Zdarzenia tylko po stronie serwera:

| `event` | Kiedy | Pola |
|---|---|---|
| `payment_start` | serwer utworzył płatność (`/api/create-payment-intent` lub `/api/p24/create-transaction`) | `provider`, `country`, `lang` (ze ścieżki w nagłówku Referer), `device`, `channel`, `campaign` |
| `payment_return` | klient wrócił z bramki i strona poznała wynik (raz na odsłonę; `usePaymentReturn.ts` → `/api/funnel`, osobna gałąź wymagająca `provider`) | `provider`, `detail` = `paid` / `pending` / `failed`, `lang`, `device` |

Krok "opłacone" (`paid`) NIE jest zdarzeniem w `FunnelEvent` — liczymy go z tabeli zamówień (`Order`, status `paid`, bez anulowanych), a źródło z istniejącej tabeli `OrderAttribution` (opis w `lib/attribution.ts`; ostatni kontakt, a gdy brak — pierwszy).

### Jak ustalane jest źródło (`channel`, `campaign`)

Przeglądarka przy pierwszym załadowaniu strony odczytuje: wartości `utm_source`, `utm_medium`, `utm_campaign` (do 60 znaków), samą obecność identyfikatorów reklam (`gclid`, `gbraid`, `wbraid`, `msclkid`, `ttclid`, `fbclid` — WARTOŚCI NIE są wysyłane) oraz sam host `document.referrer` (bez ścieżki i parametrów). Wysyła to jako `q` i `rf`; serwer klasyfikuje (`classify` z `lib/attribution.ts`) i zapisuje wyłącznie wynik: `channel` + `campaign`. Surowe `q`, `rf`, adres strony ani referrer nie są zapisywane. Wynik jest trzymany tylko w pamięci karty (zmienna w module), nie w `localStorage`/`sessionStorage`/cookies. Dla `payment_start` ten sam `q`/`rf` jest dopisywany do żądania płatności (`funnelSource`); gdy go brak, serwer próbuje UTM z adresu w nagłówku Referer, a bez UTM zostawia pole puste.

## 2. Czego NIE zbieramy

- Żadnych cookies, `localStorage`, `sessionStorage`, IndexedDB, fingerprintingu (canvas, czcionki itd.).
- Żadnego identyfikatora osoby, urządzenia ani sesji — zdarzeń tej samej osoby nie da się połączyć (dlatego konwersje to stosunki liczników, nie ścieżki użytkowników).
- Adresu IP (IP służy wyłącznie do limitu żądań w pamięci procesu i nie trafia do bazy), user-agenta, pełnego adresu strony, pełnego referrera, wartości identyfikatorów reklam.
- Danych z formularza (imię, e-mail, adres, telefon, kod AI, treść kodu rabatowego, numer zamówienia). Błędy są zapisywane tylko jako etykieta z listy.
- Treści z czatu, danych z urządzenia KalkMate.
- Sygnał Do Not Track: lejek anonimowy go nie sprawdza (nie ma identyfikatora, który można by śledzić). `PageTracker` (`/api/track`) go respektuje, ale to osobny mechanizm (patrz niżej).
- Boty: żądania z user-agentem pasującym do `BOT_UA` są odrzucane bez zapisu.

## 3. Podstawa prawna

- **Lejek zakupowy i mikro-zdarzenia (ta tabela): działa bez zgody.** Dane są zagregowane i anonimowe, nic nie jest zapisywane ani odczytywane z urządzenia użytkownika (art. 173 Prawa telekomunikacyjnego / art. 5(3) dyrektywy ePrivacy nie mają zastosowania — brak dostępu do urządzenia końcowego poza samym wysłaniem żądania HTTP), a rekord nie pozwala zidentyfikować osoby (RODO nie ma zastosowania do danych anonimowych; na wszelki wypadek podstawą byłby uzasadniony interes, art. 6 ust. 1 lit. f — statystyka i ulepszanie sklepu). Dlatego dane są zbierane niezależnie od wyboru w banerze cookies.
- **Zgoda (baner cookies, wybór "all", `components/consent.ts`, klucz `kalkmate-cookie-consent`, wersja `2`) jest wymagana dla:** Microsoft Clarity (`ClarityAnalytics.tsx`, nagrania sesji i mapy ciepła — nie jest częścią tego dokumentu), zapamiętywania źródła wejścia w przeglądarce (`km-attr` w `localStorage`, `lib/clientAttribution.ts`) oraz przebiegu wizyty w czacie. Żadna z funkcji opisanych w tym dokumencie nie czyta ani nie zapisuje tych danych.
- **Osobny mechanizm (nie jest częścią lejka):** `/api/track` + tabela `Visit` zapisuje skrócony hash IP, user-agent, adres strony i referrer (retencja 180 dni, `VISIT_RETENTION_DAYS`) oraz powiązanie z zamówieniem w `OrderAttribution`. To jest opisane w polityce prywatności osobno i NIE jest wykorzystywane przez raport konwersji poza odczytem źródła opłaconych zamówień.

Zmiana "co wymaga zgody" = zmiana w kodzie banera; ten dokument należy wtedy zaktualizować.

## 4. Retencja

- Tabela `FunnelEvent`: zdarzenia starsze niż **395 dni (13 miesięcy)** są kasowane automatycznie — `purgeOldFunnelEvents()` (`FUNNEL_RETENTION_DAYS = 395`), wywoływane raz na dobę z `runMaintenance()` w `lib/dbInit.ts` (pierwszy przebieg ok. minuty po starcie procesu). Powód: porównanie rok do roku (sezon maturalny) bez trzymania danych bez końca.
- Raport admina czyta maksymalnie 90 dni wstecz (+ okres porównawczy).
- Kopie zapasowe bazy (`lib/dbBackup.ts`) mogą zawierać wiersze do czasu rotacji kopii.

## 5. Zabezpieczenia endpointu `POST /api/funnel`

Publiczny, bez uwierzytelnienia (sendBeacon). Odpowiedź zawsze 204 (poza 429).

- Limit na IP (w pamięci): 120 żądań/min; limit globalny: 3000/min (obrona przed zalaniem tabeli z wielu adresów) — po przekroczeniu 429.
- Filtr botów po user-agencie (`BOT_UA`); brak user-agenta = odrzucenie.
- Rozmiar body do 2000 znaków; niepoprawny JSON = odrzucenie bez zapisu.
- Biała lista nazw zdarzeń (`CLIENT_FUNNEL_EVENTS`); `payment_start` NIE jest przyjmowane z przeglądarki.
- Biała lista wartości `detail` osobno dla każdego zdarzenia (`DETAIL_RULES`). Zdarzenie, które wymaga `detail` (scroll, sekcje, CTA, FAQ, plan, kupon, błędy, zamknięcie), a dostało wartość spoza listy, jest odrzucane w całości; zdarzenia z opcjonalnym `detail` (`view_buy`, `form_open`, `form_submit`) zapisują wtedy pusty `detail`.
- `channel` tylko z listy 7 kanałów; `campaign` oczyszczona i ucięta do 40 znaków (to jedyne pole z wolnym tekstem z adresu — w API raportuje się tylko top 20).
- Po stronie klienta każde zdarzenie scroll / sekcja / FAQ / landing wysyłane jest raz na stronę.

Znane ograniczenie: licznik można sztucznie zawyżyć z wielu IP przez bota podszywającego się pod przeglądarkę (w granicach limitu globalnego). Dane służą do decyzji optymalizacyjnych, nie rozliczeń.

## 6. API admina: `GET /api/admin/conversion`

Guard: `requireAdminAuth` (identyczny jak w innych trasach `/api/admin/*`), 401 bez sesji admina. Cache wyniku 60 s.

Parametr: `days` = `7` | `30` | `90` (inna wartość -> 30). Okres bieżący = ostatnie `days` dni kalendarzowych (Europe/Warsaw, od 00:00 pierwszego dnia do teraz); okres porównawczy = bezpośrednio poprzednie `days` dni.

Kształt odpowiedzi (pola `pct*` i `rate*` to procenty z jednym miejscem po przecinku, `null` gdy dzielnik = 0):

```jsonc
{
  "days": 7,
  "period":   { "fromMs": 0, "toMs": 0, "from": "2026-12-08", "to": "2026-12-14" },
  "previous": { "fromMs": 0, "toMs": 0, "from": "2026-12-01", "to": "2026-12-07" },
  "steps": [            // landing_view, view_buy, form_open, form_submit, payment_start, paid
    { "key": "landing_view", "label": "...", "count": 6, "prev": 0,
      "deltaPct": null,           // zmiana count vs prev, %
      "rateFromPrev": null,       // count / count poprzedniego kroku, %
      "prevRateFromPrev": null }  // to samo w okresie porównawczym
  ],
  "overall": { "landingToPaid": 0, "prevLandingToPaid": 0, "landingToPayment": 0,
               "prevLandingToPayment": 0, "paymentToPaid": 0, "prevPaymentToPaid": 0 },
  // podziały; "key": mobile|desktop|unknown / kod języka / kanał (search, paid, social, email, ai, referral, direct, unknown) / utm_campaign
  "byDevice":   [ { "key": "mobile", "landing_view": 0, "view_buy": 0, "form_open": 0, "form_submit": 0,
                    "payment_start": 0, "paid": 0,
                    "rates": { "viewToOpen": 0, "openToSubmit": 0, "submitToPayment": 0,
                               "landingToPayment": 0, "landingToPaid": null } } ],
  "byLang":     [ /* jak byDevice */ ],
  "bySource":   [ /* jak byDevice; tu "paid" i landingToPaid są liczone (z OrderAttribution) */ ],
  "byCampaign": [ /* top 20 kampanii; jak bySource */ ],
  "scrollDepth": [ { "key": "25", "count": 0, "pctOfLanding": 0 } /* 25, 50, 75, 100 */ ],
  "sections":    [ { "key": "jak-dziala", "count": 0, "pctOfLanding": 0 } /* w kolejności na stronie */ ],
  "ctaClicks":   [ { "key": "hero_buy", "count": 0, "pctOfLanding": 0 } /* malejąco; "sticky" z sticky_click */ ],
  "faqOpens":    [ { "key": "3", "count": 0, "pctOfLanding": 0 } ],
  "planInteractions": [ { "key": "qty_2", "count": 0, "pctOfFormOpen": 0 } ],
  "coupon":      [ { "key": "invalid", "count": 0, "pctOfCouponAttempts": 0 } ],
  "checkoutErrors": [ { "key": "pickup_point", "count": 0, "pctOfErrors": 0, "perFormOpen": 0 } ],
  "checkoutClose":  [ { "key": "payment", "count": 0, "pctOfCloses": 0 } ],   // "success" = zamknięcie po zakupie
  "timeToAction": { "view_buy": [ { "key": "10-30s", "count": 0 } ], "form_open": [], "form_submit": [] },
  "timeToPay":   [ { "key": "lt5m", "count": 0, "pctOfPaid": 0 } /* lt5m, 5-30m, 30m-2h, 2-24h, gt24h */ ],
  "daily": [ { "day": "2026-12-14", "landing_view": 0, "view_buy": 0, "form_open": 0,
               "form_submit": 0, "payment_start": 0, "paid": 0 } ]
}
```

Uwagi do interpretacji:

- `paid` w `byDevice` i `byLang` zawsze 0 (zamówienie nie ma urządzenia ani języka), dlatego `rates.landingToPaid` jest tam `null`; w tych podziałach porównuj `landingToPayment`.
- `timeToAction` = czas od ZAŁADOWANIA STRONY (przeglądarki), a nie od pierwszej wizyty osoby. Jedna wizyta = jedna strona; to nie jest "dni do zakupu".
- `timeToPay` = od utworzenia zamówienia (start płatności) do opłacenia, nie od pierwszej wizyty. Czas od pierwszej wizyty do zakupu nie jest mierzalny bez identyfikatora (celowo).
- Stosunki kroków to licznik / licznik poprzedniego kroku w tym samym okresie, bez śledzenia osób; mogą przekraczać 100% (np. zamówienia z `/koszyk` lub ręczne nie mają `form_open`; powrót ze Stripe/P24 odtwarza okno zamówienia i dodaje `form_open`). `view_buy` nie musi poprzedzać `form_open` (pasek sticky i `?checkout=true` otwierają okno bez przewinięcia do sekcji).
- Zdarzenia sprzed wdrożenia mają puste `detail`/`channel`/`campaign`; `landing_view` zaczyna się dopiero od wdrożenia, więc `landingTo*` w pierwszym okresie jest zaniżone/zawyżone.
- `bySource.unknown` = zdarzenia bez źródła (wejście wewnętrzne, np. z innej strony kalkmate.pl, albo zdarzenia sprzed wdrożenia) oraz opłacone bez atrybucji.
- Stary endpoint `/api/admin/funnel` (panel "Lejek") jest bez zmian i zna tylko kroki `view_buy`, `sticky_click`, `form_open`, `form_submit`, `payment_start`, `paid`.

## 7. Jak czytać dane i co testować

Fakty z kodu strony, które warto mieć w głowie: kolejność sekcji landingu to Hero -> film -> Jak działa -> Przedmioty -> Parametry -> Galeria -> Opinie -> Wypożyczenie (tylko PL) -> FAQ -> sekcja zakupu (`#kup-teraz`) na samym końcu; pasek "Zamów" jest tylko na mobile (komentarz w `StickyBuyBar.tsx`: ok. 72% ruchu to telefony, przewijają średnio ok. 38% strony); zakup jest bez konta; formularz wymaga (PL) punktu InPost z mapy, adresu, 4-cyfrowego kodu AI, imienia na etykietę i zgody na personalizację.

### Kolejność analizy

1. **`steps` + `overall`**: który krok ma najniższe `rateFromPrev` i jak to się zmieniło względem `prevRateFromPrev`. Największy odpływ to pierwszy kandydat do testu. Nie reaguj na okresy z < ok. 30 zdarzeniami w kroku (szum).
2. **`byDevice`**: jeśli mobile ma wyraźnie niższe `viewToOpen` / `landingToPayment` niż desktop, problem jest w mobilnym UX (CTA, pasek, formularz), a nie w ofercie.
3. **`bySource` / `byCampaign`**: porównuj `landingToPayment` kanałów. Kanał z dużym `landing_view` i niskim `view_buy` ma ruch niedopasowany do oferty (albo nietrafiony przekaz reklamy), a nie problem strony.
4. **`scrollDepth` + `sections`**: gdzie kończy się zainteresowanie. `view_buy` jest na końcu strony — jeśli `scrollDepth.100` to np. 10%, 90% ludzi nigdy nie widzi sekcji zakupu poza paskiem sticky i przyciskiem w Hero.
5. **`ctaClicks`**: który przycisk działa. Zestaw `hero_buy` vs `hero_how` vs `hero_rent` pokazuje, czy "Wypożycz" kanibalizuje zakup.
6. **`checkoutErrors`, `checkoutClose`, `coupon`, `planInteractions`**: tarcie w formularzu.
7. **`byLang`**: rynki zagraniczne mają osobne landingi; niski `viewToOpen` w jednym języku często oznacza słabe tłumaczenie lub cenę/dostawę.

### Konkretne pomysły na testy (wynikają z kodu)

- **Hero i jasność oferty.** Hero ma cenę, przycisk kupna, trzy punkty zaufania i dwa przyciski poboczne ("Jak to działa", "Wypożycz"). Test: usunąć lub zmniejszyć drugorzędne przyciski (mierz `ctaClicks` i `view_buy`/`form_open` po zmianie); test nagłówka (co robi urządzenie, dla kogo) w jednej linijce nad ceną. Wskaźnik: `landingToPayment`, `scrollDepth.25` (odbicie od Hero).
- **Odległość od zakupu.** Sekcja zakupu jest po FAQ, czyli na końcu. Jeśli `scrollDepth.75`/`sections.faq` są niskie, a `hero_buy` ma wysoki odsetek kliknięć, dodaj powtórzony przycisk "Zamów" po sekcji "Jak działa" i po opiniach (`cta_click` z nowym `data-cta`, ewentualnie nowa etykieta w `CTA_IDS`). Na desktopie nie ma paska sticky — przetestuj pasek/przycisk przyklejony także na desktopie i porównaj `byDevice.desktop`.
- **Dowód społeczny.** Opinie (`#opinie`) są dopiero po Galerii. Sprawdź `sections.opinie` — jeśli dociera tam niewielu, przenieś ocenę (gwiazdki + liczba opinii, dane są już w JSON-LD) pod cenę w Hero i jeden cytat obok sekcji zakupu. Wskaźnik: `landingToPayment`, `view_buy`.
- **Zakotwiczenie ceny.** Hero pokazuje cenę przekreśloną przy promocji (`onPromo`). Testuj: pokazanie ceny na ratę/dzień ("mniej niż 1 godzina korepetycji") obok 699 zł oraz porównanie z kosztem korepetycji; sprawdzaj wpływ na `form_open` względem `view_buy`. Zmian ceny/promocji nie mieszać z innymi testami w tym samym okresie.
- **Pasek sticky (mobile).** Pojawia się dopiero po przewinięciu Hero i znika przy sekcji zakupu. Porównaj `ctaClicks.sticky` z `hero_buy`; jeśli sticky ma wysoki CTR, rozważ pokazanie go wcześniej (np. po ok. 30% przewinięcia).
- **Tarcie w checkout.** Rozkład `checkoutErrors`: `pickup_point` (wybór paczkomatu z mapy jest wymagany przed płatnością w PL), `personalize_code` / `personalize_name` / `personalize_consent` (kod AI, imię, zgoda — pola specyficzne dla produktu). Jeśli którekolwiek ma duże `perFormOpen`, uprość: domyślne zaznaczenie sensownych wartości, jaśniejszy opis po co kod, kod i imię jako opcjonalne z możliwością uzupełnienia po zakupie (wymaga zmiany procesu produkcji — zbadać). `checkoutClose.form` vs `.payment` pokazuje, czy odpadają przy formularzu czy przy wyborze płatności; wysoki `.map` = problem z wyborem punktu.
- **Płatność.** `checkoutErrors.payment_failed`, `server`, `connection` — wysokie wartości to problem techniczny/zaufania (sprawdź logi Stripe/P24). Porównaj `submitToPayment` i `paymentToPaid` per kanał.
- **Kupony.** `coupon.invalid` wysokie względem `ok` = ludzie szukają kodów (wiedzą o istnieniu pola). Pole jest świadomie zwinięte ("Masz kod rabatowy?" — `plan_interact.coupon_toggle`); jeśli `coupon_toggle` jest częste, a wejść w kupon mało skutecznych, rozważ widoczny kod startowy (np. newsletter) zamiast odsyłania do szukania.
- **FAQ.** `faqOpens` ujawnia obiekcje (np. czy działa na maturze, dozwolone w CKE, czas dostawy). Najczęściej otwierane pytania wyciągnij do Hero lub przy przycisku zakupu jako jedną linię zaufania.
- **Wypożyczenie.** Sekcja RentalPromo stoi przed FAQ i sekcją zakupu; porównaj `rental_go` z `rental_buy` i `buy_order`. Jeśli wypożyczenie zabiera więcej kliknięć, niż daje (to osobny cel biznesowy), przesuń sekcję za sekcję zakupu albo ogranicz jej widoczność w Hero.
- **Języki.** Dla języków z `viewToOpen` znacznie poniżej PL sprawdź walutę/dostawę w sekcji zakupu i tłumaczenie Hero.

### Zasady eksperymentów

- Jedna zmiana na raz, min. 7 dni (lepiej 14, by objąć dni tygodnia), porównanie z poprzednim okresem w `steps[].prevRateFromPrev`. Uważaj na sezonowość maturalną (kwiecień-maj, grudzień-styczeń przed studniówkami) i kampanie reklamowe — porównuj `bySource`, nie sumy.
- Nie ma grup A/B po stronie klienta (brak identyfikatora = brak stałego przypisania). Test = zmiana "przed/po" albo różne landingi per kanał/kampania.
- Zmiana nazewnictwa lub dodanie `data-cta`: dopisz wartość do `CTA_IDS` w `lib/funnel.ts` (inaczej zdarzenie jest odrzucane) oraz do tabeli w punkcie 1.

## Płatności i odzyskiwanie (`payments`)

Pole `payments` w `GET /api/admin/conversion` (samo: `/api/admin/conversion/payments?days=`), `lib/paymentRecovery.ts`. Kohorta zamówień P24 i prób Stripe (`AbandonedCheckout`, retencja 30 dni) utworzonych w okresie: starty płatności, opłacone (w tym bez przypomnienia), porzucone, przypomnienia, odzyskane po przypomnieniu (+ kwota), domknięte automatycznie przez cron (zgubiony webhook P24), kody −5% z przypomnień, mediana czasu zamówienie → wpłata (P24), rozkład `payment_return`. Dane per zamówienie tylko z własnych tabel, w odpowiedzi wyłącznie agregaty. Pole `paymentsBySource` w raporcie konwersji: `payment_start` i opłacone wg kampanii (`kind` = `flow` dla `utm_medium=flow`, `campaign`, albo `channel` bez kampanii) z przychodem PLN/EUR.
