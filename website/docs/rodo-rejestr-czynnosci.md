# Rejestr czynności przetwarzania (RCP, art. 30 ust. 1 RODO)

Stan na **2026-12-14**. Dokument wewnętrzny administratora — zbudowany z kodu strony (`website/src`) i z `docs/analityka-konwersji.md`. Publiczna wersja: polityka prywatności (`src/content/legal/polityka/pl.tsx`). Zmiana w kodzie, która zmienia zakres danych, cel, odbiorcę lub retencję = aktualizacja tego rejestru i polityki. Dokument nie jest opinią prawną — przed publikacją powinien go przejrzeć prawnik.

## Administrator

Kacper Popko, działalność gospodarcza „KAJPA Kacper Popko”, ul. Zastawie I 37, 16-070 Choroszcz, NIP 9662222951, REGON 545011444, kontakt@kalkmate.pl, +48 600 580 888. IOD: nie wyznaczono.

## Odbiorcy i podmioty przetwarzające (legenda do tabeli)

| Skrót | Podmiot | Rola | Kraj / transfer |
|---|---|---|---|
| VPS | OVH Sp. z o.o. (Wrocław, KRS 0000220286) — VPS: baza SQLite, zdjęcia zadań, pliki | procesor | UE — centrum danych Mediolan (Włochy) |
| BKP | prywatny serwer domowy Administratora (cel `rclone` z `BACKUP_RCLONE_REMOTE`) — kopie bazy, rotacja 90 dni | administrator (nie podmiot zewnętrzny) | PL |
| MAIL | SEOHOST Sp. z o.o., ul. Obornicka 330, Poznań (KRS 0000939910) — SMTP noreply@, IMAP kontakt@ | procesor | PL |
| P24 | PayPro SA (Przelewy24), Poznań | odrębny administrator / procesor | PL |
| STR | Stripe Payments Europe Ltd. (+ Stripe, Inc.) | odrębny administrator | IE; USA — DPF/SCC |
| KLA | Klarna (przez Stripe, tylko gdy wybrana) | odrębny administrator | SE |
| INP | InPost (paczkomaty, Geowidget, śledzenie ShipX) | odrębny administrator / procesor | PL |
| BC | Base Courier (dawniej BLPaczka) — nadawanie, etykiety, dokumenty celne | procesor | PL |
| FUR | Furgonetka — nadawanie przesyłek | procesor | PL |
| KUR | DPD, UPS, GLS i inni przewoźnicy; agencje i organy celne kraju odbiorcy | odrębni administratorzy | spoza EOG: art. 49 ust. 1 lit. b RODO |
| OR | OpenRouter, Inc. | procesor | USA — SCC [DO UZUPEŁNIENIA: potwierdzić DPA] |
| LLM | dostawcy modeli przez OpenRouter (domyślnie Google Gemini; do wyboru Anthropic, OpenAI, xAI, DeepSeek, Alibaba, Meta, Mistral, Perplexity) | podprocesorzy OR | USA / UE; trening na zapytaniach wyłączony w OpenRouter; DeepSeek/Qwen obsługiwane przez dostawców OpenRouter (nie przez twórców w Chinach) |
| ANT | Anthropic, PBC (Claude) — czat na stronie, szkice maili, tłumaczenia newslettera, asystent admina | procesor | USA — DPA Anthropic, SCC |
| GGL | Google — logowanie OAuth; Google Customer Reviews (opt-in po zakupie) | odrębny administrator | USA — DPF |
| MSC | Microsoft Clarity | współadministrator/procesor wg warunków Clarity | USA — DPF |
| DID | Didit — weryfikacja tożsamości (dokument + selfie); dane usuwane niezwłocznie po weryfikacji | procesor | UE |
| ACC | CashDirector S.A., Al. Jerozolimskie 96, Warszawa (KRS 0000424600) — system księgowy | procesor | PL |
| URZ | US, KAS, organy celne, sądy | odrębni administratorzy | PL / kraj odbiorcy |

## Rejestr

| # | Czynność | Cel | Podstawa (art. 6/9 RODO) | Osoby | Kategorie danych | Odbiorcy | Retencja | Kod |
|---|---|---|---|---|---|---|---|---|
| 1 | Sprzedaż i realizacja zamówień | umowa sprzedaży, wysyłka, personalizacja egzemplarza | 6.1.b | kupujący (także goście bez konta) | imię i nazwisko, e-mail, telefon, paczkomat lub adres, kraj, kod AI, imię na etykiecie, kupon, ilość, kwota, statusy, nr przesyłki | VPS, BKP, MAIL, INP, BC, FUR, KUR | 5 lat od końca roku podatkowego (dok. księgowe) / 6 lat (roszczenia). **Kod nie kasuje zamówień** | `Order`, `checkoutBuyer.ts`, `orderPersonalization.ts`, `orderFulfillment.ts` |
| 2 | Płatności | obsługa płatności, zwroty, spory | 6.1.b, 6.1.c | kupujący | id transakcji, metoda, kwota, status (bez pełnych nr kart) | P24, STR, KLA | jak #1 | `przelewy24.ts`, `stripe.ts`, `webhooks/*` |
| 3 | Faktury, paragony fiskalne | obowiązek podatkowy | 6.1.c | kupujący | dane z zamówienia, kwoty | VPS, ACC, URZ; lokalny agent drukarki fiskalnej | 5 lat od końca roku podatkowego | `fiscal.ts`, `Order.invoiceFilename` |
| 4 | Wysyłka zagraniczna i odprawa celna | wykonanie umowy, przepisy celne | 6.1.b, 6.1.c; transfer: 49.1.b | odbiorcy spoza PL/UE | j.w. + opis i wartość towaru | BC, KUR, URZ | jak #1 | `customsCard.ts`, `customsInvoice.ts`, `customsAuthorization.ts` |
| 5 | Konto użytkownika | prowadzenie konta, logowanie (hasło lub Google) | 6.1.b | zarejestrowani | e-mail, hash bcrypt, imię, zdjęcie Google, tokeny weryfikacji/resetu | VPS, BKP, MAIL, GGL | do usunięcia konta (samoobsługa `DELETE /api/user/account`); tokeny linków — 7 dni po wygaśnięciu | `auth.ts`, `api/user/account` |
| 6 | Notatki, sprawdziany, AI Chat w panelu | usługi konta | 6.1.b | zarejestrowani | treści notatek/testów, rozmowy, załączone obrazy (base64), wybrany model | VPS, BKP, OR, LLM | do usunięcia rozmowy/konta | `Note`, `Test`, `Conversation`, `ChatMessage`, `Attachment` |
| 7 | Rozwiązywanie zadań kalkulatorem | usługa AI z urządzenia | 6.1.b | właściciele/użytkownicy urządzeń (często małoletni) | zdjęcie JPEG lub tekst zadania, rozwiązanie, ustawienia, Device ID, wersja FW, ostatnie IP, log zdarzeń | VPS, BKP, OR, LLM | zdjęcia 180 dni (`CAPTURE_RETENTION_DAYS`) lub do usunięcia konta; historia `DeviceSolve` — do usunięcia konta; log — ostatnie N wpisów; identyfikator ostatniego konta kalkulatora i data zmiany konta (ochrona przed nadużyciami, 6.1.f) — identyfikator do 30 dni po odpięciu (przy usunięciu konta od razu), data 30 dni od zmiany | `captures.ts`, `api/device/solve`, `deviceLog.ts`, `deviceSwitch.ts` |
| 8 | Przegląd zdjęć zadań przez admina | diagnoza błędów, reklamacje, nadużycia | 6.1.f | j.w. | j.w. | — | j.w. | panel admina |
| 9 | Zdalna pomoc na kalkulatorze | pomoc techniczna na żądanie | 6.1.b | użytkownik, który włączył tryb | zrzut ekranu OLED (nadpisywany), naciśnięte klawisze | VPS | czas sesji (`expiresAt`); ostatnia klatka zostaje w wierszu sesji | `remoteSessions.ts` |
| 10 | Tokeny AI, licencje | saldo, zakupy pakietów, aktywacja kodów | 6.1.b, 6.1.c | zarejestrowani | saldo, zakupy, kody | VPS, STR, P24 | czas konta + 3 lata | `tokenPurchases.ts`, `tokenGrants.ts`, `License` |
| 11 | Czat z asystentem na stronie | odpowiedź na pytania (usługa na żądanie) | 6.1.b | odwiedzający | e-mail, treść, podstrona, język, user-agent | VPS, BKP, ANT (zapasowo OR) | 365 dni od ostatniej wiadomości (`SUPPORT_LIMITS.retentionDays`) | `supportChat.ts` |
| 12 | Przebieg wizyty + id Clarity przy czacie | lepsza odpowiedź, ulepszanie strony | 6.1.a (zgoda cookies „all”) | j.w. | odwiedzone podstrony/sekcje z czasem, id sesji Clarity | VPS, MSC | jak #11 | `SupportWidget.tsx` (`km-support-journey`) |
| 13 | Przegląd rozmów czatu | ulepszanie obsługi | 6.1.f | j.w. | j.w. | — | jak #11 | `/admin/support` |
| 14 | Korespondencja e-mail i reklamacje | obsługa zapytań, reklamacji, rękojmia | 6.1.b, 6.1.c, 6.1.f | klienci, osoby piszące | treść maili, załączniki, dane zamówień | MAIL, ANT (szkice — człowiek zatwierdza), OR (zapasowo) | do załatwienia + okres przedawnienia. **Brak automatycznej retencji w skrzynce** | `contactMailbox.ts`, `mailReply.ts`, `pocztamaster.ts`, `adminAssistant.ts` |
| 15 | Statystyka odwiedzin (`/api/track`, `Visit`) | statystyka, źródła ruchu, bezpieczeństwo | 6.1.f | odwiedzający (bez DNT) | hash IP (SHA-256 + sól, 16 zn.), user-agent, podstrona, referrer (tylko wejście), domena, kanał/źródło/medium/kampania | VPS, BKP | 180 dni (`VISIT_RETENTION_DAYS`) | `attribution.ts`, `PageTracker.tsx` |
| 16 | Źródło zamówienia (`OrderAttribution`) | ocena kanałów sprzedaży, rozliczenie partnerów | 6.1.f (dopasowanie po hashu IP); 6.1.a (`km-attr` w przeglądarce) | kupujący | first/last: kanał, źródło, medium, kampania, landing, data, metoda | VPS, BKP; Stripe metadata (`attributionToMetadata`) | razem z zamówieniem (**brak kasowania**) | `attribution.ts`, `clientAttribution.ts` |
| 17 | Anonimowa analityka lejka (`FunnelEvent`) | optymalizacja konwersji | dane anonimowe (pomocniczo 6.1.f) | — | zdarzenie, język, kraj, mobile/desktop, provider, etykieta, kanał, kampania, czas | VPS, BKP | 395 dni (`FUNNEL_RETENTION_DAYS`) | `funnel.ts`, `docs/analityka-konwersji.md` |
| 18 | Microsoft Clarity | mapy ciepła, nagrania sesji | 6.1.a (zgoda cookies „all”) + art. 399 PKE | odwiedzający ze zgodą | zachowanie na stronie, cookies Clarity | MSC | wg Microsoft (nagrania ~30 dni, agregaty do 13 mies.); `ClaritySnapshot` w bazie to wyłącznie agregaty | `ClarityAnalytics.tsx`, `clarity.ts` |
| 19 | Newsletter i zgoda marketingowa | marketing e-mail | 6.1.a + art. 398 PKE | osoby ze zgodą | e-mail, imię, język, kraj, data/źródło/treść zgody, IP | MAIL, ANT (tłumaczenie treści, bez danych odbiorców) | do wycofania; dowód zgody — 6 lat lub do usunięcia konta (**kod: bezterminowo**); lista wypisanych — bezterminowo | `newsletter.ts`, `api/newsletter/unsubscribe` |
| 20 | Przypomnienie o nieopłaconym zamówieniu P24 | dokończenie umowy | 6.1.b | kupujący P24 | e-mail, zamówienie | MAIL, P24 | jak #1; auto-anulowanie po 30 dniach | `paymentReminders.ts` |
| 21 | Przypomnienie o porzuconej płatności Stripe | odzyskanie przerwanej płatności (1 mail) | 6.1.f (+ wypisanie) | rozpoczynający płatność kartą | e-mail, imię, język, kraj, kwota, koszyk, PI id | MAIL, STR | 30 dni (`RETENTION_DAYS`); opt-out bezterminowo | `abandonedCheckouts.ts` |
| 22 | Prośba o opinię | zbieranie opinii zweryfikowanych | 6.1.f | kupujący po dostawie | e-mail, imię, język, nr zamówienia, token | MAIL | razem z zamówieniem (**brak kasowania**) | `reviews.ts` |
| 23 | Publikacja opinii | prezentacja opinii | 6.1.a | autorzy opinii | podpis, ocena, treść, data, język; opinie importowane: imię, miasto | publicznie (strona, JSON-LD) | do żądania usunięcia | `reviews.ts`, `content/reviews-source.json` |
| 24 | Google Customer Reviews | ankieta Google po zakupie (opt-in w oknie Google) | 6.1.f przekazanie do widżetu; dalej Google jako administrator (zgoda w oknie) | kupujący | e-mail, nr zamówienia, kraj, szac. data dostawy, GTIN | GGL | — (u Google) | `BuyNow.tsx` (`surveyoptin`) |
| 25 | Program partnerski | kod, prowizje, wypłaty | 6.1.b, 6.1.c | partnerzy | kod, prowizje, IBAN, właściciel rachunku, pełnoletność, dane podatkowe | VPS, BKP, bank, URZ | czas uczestnictwa; wypłaty — 5 lat od końca roku | `affiliates.ts` |
| 26 | Wypożyczenie | umowa najmu, kaucja, opłaty, zwrot | 6.1.b; roszczenia 6.1.f | najemcy (pełnoletni) | imię, nazwisko, adres, e-mail, telefon, paczkomat, Device ID, okres, płatności, zdjęcia zwrotu | VPS, BKP, P24, INP, MAIL | do przedawnienia (6 lat), dok. księgowe 5 lat | `rentals.ts`, `deviceRental.ts`, `rentalPayment.ts`, `rentalChargesServer.ts` |
| 27 | Weryfikacja tożsamości (najem bez kaucji) | zastąpienie kaucji | 9.2.a + 6.1.a | najemcy, którzy wybrali | u Didit: zdjęcie dokumentu, selfie (biometria); u nas: wynik, imię i nazwisko z dokumentu, 18+ | DID | wynik — z danymi najmu; zdjęcia — Didit usuwa po weryfikacji | `didit.ts` |
| 28 | Kopie zapasowe | ciągłość działania | 6.1.f | wszyscy w bazie | cała baza SQLite (gzip, chmod 600, **nieszyfrowana**) | VPS, BKP | lokalnie 30 dni (min. 7 kopii); poza serwerem — `rclone copy` **bez rotacji** | `dbBackup.ts` |
| 29 | Bezpieczeństwo, limity zapytań | ochrona przed nadużyciami | 6.1.f | wszyscy | IP w pamięci procesu (limity), logi serwera | VPS | pamięć procesu; logi nginx — 14 dni (logrotate) | `rate-limit.ts` |
| 30 | Aplikacja mobilna KalkMate (Bluetooth, „Internet przez telefon”, aktualizacje przez telefon) | przekazanie zaszyfrowanych zadań kalkulatora przez telefon; ustawienia, notatki, aktualizacje; statystyki transportu i limity | 6.1.b; statystyki/limity 6.1.f | właściciele/użytkownicy urządzeń z aplikacją | jak #7 (treść tunelu niewidoczna dla telefonu — TLS kalkulator↔serwer); dodatkowo: transport (`wifi`/`ble`), platforma/wersja aplikacji, czas ostatniego relay, IP telefonu jako ostatnie IP urządzenia; bilet pobrania firmware (Device ID, wersja, 24 h; IP telefonu w logach) | VPS, BKP (sklepy App Store/Google Play — odrębni administratorzy pobrania aplikacji) | `DeviceSolve.transport/relayApp` — jak historia #7; `Device.lastTransport/lastBleRelayAt/lastRelayApp` — z rekordem urządzenia | `deviceTransport.ts`, `firmwareTicket.ts`, `api/device/firmware/ticket`, `api/app/firmware/*`, `api/device/notes` (zapis) |

## Cookies i pamięć przeglądarki (stan kodu)

| Klucz | Typ | Kategoria | Czas | Gdzie |
|---|---|---|---|---|
| `kalkmate-cookie-consent` | localStorage | niezbędne | bez wygasania | `CookieBanner.tsx`, `consent.ts` (wersja `2`) |
| `next-auth.*` (session-token 30 dni, csrf, callback-url, state/pkce) | cookie | niezbędne | sesja / 30 dni | NextAuth (`auth.ts`) |
| `km_post_auth_redirect` | localStorage | niezbędne | 24 h | `app/auth/callback.ts` |
| `km_cart` | localStorage | niezbędne | do opróżnienia | `CartContext.tsx` |
| `km_checkout_ctx` | sessionStorage | niezbędne | karta | `BuyNow.tsx` (kraj + e-mail) |
| `km_ref` | localStorage | niezbędne (wejście z linku z kodem) | 30 dni | `BuyNow.tsx` — **bez zgody** |
| `kalkmate-panel-lang` | localStorage | niezbędne | — | `usePanelLang.ts` |
| `km-support-chat` | localStorage | niezbędne | do „Zakończ” | `SupportWidget.tsx` |
| `km-support-journey` | sessionStorage | analityczne (zgoda) | karta | `SupportWidget.tsx` |
| `km-attr` | localStorage | analityczne (zgoda) | 90 dni | `clientAttribution.ts` |
| Clarity `_clck`, `_clsk`, `CLID`, `ANONCHK`, `MR`, `SM`, `MUID` | cookie | analityczne (zgoda) | do 1 roku | `ClarityAnalytics.tsx` |
| Stripe `__stripe_mid`, `__stripe_sid` | cookie | niezbędne (antyfraud) | 1 rok / 30 min | Stripe.js — po otwarciu formularza lub po zgodzie (Klarna messaging) |
| Google (Customer Reviews) | cookie Google | — | wg Google | `apis.google.com/js/platform.js` po zakupie — **bez zgody** |
| cookie sesji admina | cookie | niezbędne (personel) | — | `api/admin/auth` |

## Ogólny opis środków bezpieczeństwa (art. 32)

TLS (także urządzenie–serwer), bcrypt, sesje HttpOnly/Secure, 2FA w panelu admina, pseudonimizacja IP (hash z solą `ANALYTICS_SALT`), limity zapytań, Clarity wyłączony na `/admin`, `/panel`, `/auth`, `/claim`, `/opinia` i przy tokenach w URL, codzienne kopie (chmod 600), dostęp tylko dla upoważnionych.

## Do uzupełnienia przez właściciela

- Potwierdzić zaakceptowane umowy powierzenia (DPA) w panelach: OVH, seohost, CashDirector, OpenRouter, Didit.
