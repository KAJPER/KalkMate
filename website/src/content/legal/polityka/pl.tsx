import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — wersja polska (WIAZACA). Tlumaczenia w sasiednich
// plikach (en.tsx, de.tsx, ...) maja te same sekcje i kotwice (sek-3, sek-9
// sa linkowane z regulaminu, bannera cookies i czatu).
//
// Zrodla faktow (stan na 2026-12-14): docs/analityka-konwersji.md,
// docs/rodo-rejestr-czynnosci.md (rejestr czynnosci przetwarzania) i kod
// (lib/attribution.ts, lib/funnel.ts, lib/newsletter.ts, lib/abandonedCheckouts.ts,
// lib/paymentReminders.ts, lib/reviews.ts, lib/supportChat.ts, lib/claude.ts,
// lib/captures.ts, lib/dbBackup.ts, components/CookieBanner.tsx, BuyNow.tsx).
// Zmiana w kodzie, ktora zmienia zakres danych = zmiana tutaj i w rejestrze.
const doc: LegalDoc = {
  metaTitle: "Polityka prywatności: RODO i cookies | KalkMate",
  metaDescription:
    "Jak KalkMate chroni Twoje dane: co zbieramy i po co, jak długo przechowujemy, statystyki bez cookies, Microsoft Clarity, newsletter, czat z AI oraz Twoje prawa wynikające z RODO.",
  badge: "RODO · zgodne z UE 2016/679",
  dateLabel: "Aktualizacja · 2026-12-22",
  eyebrow: "[ prywatność ] · 14 sekcji",
  h1: "Polityka",
  h1Accent: "prywatności",
  intro: "Jakie dane zbieramy, dlaczego je przetwarzamy, kto ma do nich dostęp i jak możecie skorzystać ze swoich praw. Zgodnie z RODO.",
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Postanowienia ogólne", title: "Postanowienia", accent: "ogólne",
      body: (
        <>
          <P>
            Niniejsza Polityka Prywatności określa zasady przetwarzania i ochrony danych osobowych
            Użytkowników korzystających z serwisu KalkMate.pl (dalej: „Serwis”), w tym sklepu internetowego,
            panelu klienta, czatu z asystentem, bloga oraz usług dostępnych z kalkulatora KalkMate
            (dalej łącznie: „Usługi”).
          </P>
          <Gap>
            <P>
              Administrator przykłada szczególną wagę do poszanowania prywatności Użytkowników
              oraz bezpieczeństwa ich danych osobowych. Dane osobowe przetwarzane są zgodnie z
              Rozporządzeniem Parlamentu Europejskiego i Rady (UE) 2016/679 z dnia 27 kwietnia 2016 r.
              (RODO) oraz przepisami prawa krajowego, w tym ustawy z dnia 12 lipca 2024 r. — Prawo komunikacji
              elektronicznej (w zakresie cookies i marketingu elektronicznego).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Administrator danych", title: "Administrator", accent: "danych",
      body: (
        <>
          <P>
            Administratorem danych osobowych zbieranych za pośrednictwem Serwisu jest <B>Kacper Popko</B>{" "}
            prowadzący działalność gospodarczą pod firmą <B>KAJPA Kacper Popko</B> (dalej: „Administrator”):
          </P>
          <CompanyBox
            rows={[
              { label: "NIP", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Adres siedziby", value: "ul. Zastawie I 37, 16-070 Choroszcz" },
              { label: "Nazwa skrócona", value: "KAJPA", mono: true },
              { label: "E-mail", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Telefon", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              Administrator nie wyznaczył inspektora ochrony danych. Kontakt z Administratorem w sprawach
              przetwarzania danych osobowych możliwy jest poprzez:
            </P>
          </Gap>
          <UL>
            <li>e-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>telefonicznie: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>formularz kontaktowy dostępny na stronie.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Zakres zbieranych danych", title: "Zakres", accent: "danych",
      body: (
        <>
          <P>
            W ramach działalności Serwisu przetwarzamy niżej opisane kategorie danych. Cele, podstawy prawne
            i okresy przechowywania zebrano w sekcjach 4 i 5, a odbiorców danych — w sekcji 6.
          </P>

          <SubH>3.1. Dane podawane przez Ciebie (zamówienie, konto, kontakt)</SubH>
          <UL>
            <li>imię i nazwisko, adres e-mail, numer telefonu,</li>
            <li>adres punktu odbioru InPost (Paczkomat), a przy wysyłce za granicę — adres dostawy (ulica, kod pocztowy, miejscowość, kraj),</li>
            <li>dane personalizacji egzemplarza: wybrany przez Ciebie kod odblokowania funkcji AI oraz imię lub nick drukowany na etykiecie urządzenia,</li>
            <li>kod rabatowy lub kod partnerski użyty w zamówieniu,</li>
            <li>
              przy zakładaniu konta: adres e-mail, hasło (przechowujemy wyłącznie jego skrót bcrypt), opcjonalnie imię;
              przy logowaniu przez Google — adres e-mail, imię i nazwisko oraz zdjęcie profilowe przekazane przez Google,
            </li>
            <li>treści zapisywane w koncie: notatki i sprawdziany synchronizowane z kalkulatorem, rozmowy z AI Chat w panelu (wraz z dołączonymi obrazami), wybrany model AI i język,</li>
            <li>treść korespondencji z nami (e-mail, formularz kontaktowy, reklamacja).</li>
          </UL>

          <SubH>3.2. Statystyka odwiedzin (bez cookies)</SubH>
          <P>
            Przy wyświetleniu podstrony Twoja przeglądarka wysyła do naszego serwera krótki komunikat. Zapisujemy:
          </P>
          <UL>
            <li>skrót (hash) adresu IP — 16 znaków skrótu SHA-256 z tajnym kluczem; samego adresu IP nie zapisujemy,</li>
            <li>informację o przeglądarce (user-agent), adres odwiedzonej podstrony (bez parametrów z tokenami i danymi płatności) i domenę,</li>
            <li>
              przy pierwszej podstronie wizyty: adres strony, z której przyszedłeś (referrer), parametry kampanii
              z adresu (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) oraz to, czy adres zawierał
              identyfikator kliknięcia reklamy (np. <Mono>gclid</Mono>, <Mono>fbclid</Mono> — samej wartości nie zapisujemy);
              na tej podstawie ustalamy źródło wejścia (wyszukiwarka, reklama, media społecznościowe, e-mail, czat AI,
              link polecający, wejście bezpośrednie).
            </li>
          </UL>
          <P>
            Ten mechanizm nie zapisuje ani nie odczytuje niczego z Twojego urządzenia. Jeżeli Twoja przeglądarka
            wysyła sygnał „Do Not Track”, odwiedziny nie są rejestrowane. Skrót IP jest daną spseudonimizowaną — traktujemy
            go jak dane osobowe. Dane przechowujemy 180 dni.
          </P>

          <SubH>3.3. Anonimowa analityka zakupów</SubH>
          <P>
            Żeby wiedzieć, na którym etapie zakupu klienci rezygnują, zliczamy anonimowe zdarzenia: wejście na stronę
            główną, wyświetlenie sekcji zakupu, przewinięcie strony (25/50/75/100%), obejrzane sekcje, kliknięcia
            oznaczonych przycisków, rozwinięcia pytań FAQ, otwarcie i wysłanie formularza zamówienia, zmianę ilości lub
            kraju, wynik sprawdzenia kodu rabatowego (bez treści kodu), rodzaj błędu w formularzu, zamknięcie okna
            zamówienia, rozpoczęcie płatności oraz wynik powrotu z bramki płatniczej (opłacone / oczekuje / błąd). Do każdego zdarzenia zapisujemy tylko: język strony, typ urządzenia
            (telefon/komputer), kraj dostawy wybrany w formularzu, operatora płatności, przybliżony czas od załadowania
            strony, kanał wejścia, nazwę kampanii i jej medium (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            Nie zapisujemy adresu IP, user-agenta, żadnego identyfikatora osoby, urządzenia ani sesji, danych
            z formularza ani cookies — zdarzeń jednej osoby nie da się ze sobą połączyć. Dane te nie pozwalają
            Cię zidentyfikować, dlatego są zbierane niezależnie od wyboru w banerze cookies. Usuwamy je
            automatycznie po 395 dniach (13 miesięcy).
          </P>

          <SubH>3.4. Źródło zamówienia</SubH>
          <P>
            Przy złożeniu zamówienia zapisujemy, skąd do nas trafiłeś — pierwsze i ostatnie wejście
            (kanał, źródło, medium, kampania, pierwsza odwiedzona podstrona, data). Jeżeli zgodziłeś się na cookies
            analityczne, Twoja przeglądarka pamięta te informacje (klucz <Mono>km-attr</Mono>, do 90 dni) i przekazuje je
            z zamówieniem. Bez tej zgody nic nie zapisujemy na urządzeniu, a źródło ustalamy, porównując skrót IP
            z zamówienia ze statystyką odwiedzin z ostatnich 30 dni (pkt 3.2). Informację o źródle przechowujemy razem
            z danymi zamówienia i wykorzystujemy wyłącznie do oceny skuteczności kanałów sprzedaży i rozliczeń programu
            partnerskiego — nie do reklam ani profilowania.
          </P>

          <SubH>3.5. Dane transakcyjne</SubH>
          <UL>
            <li>historia zamówień, statusy realizacji, numery i statusy przesyłek,</li>
            <li>
              dane płatności — przetwarzane przez Przelewy24 (BLIK, przelew, karta) oraz Stripe (karty i inne metody
              dostępne w formularzu płatności, np. Klarna — w zamówieniach zagranicznych oraz przy zakupie pakietów tokenów AI);
              nie otrzymujemy ani nie przechowujemy pełnych numerów kart płatniczych,
            </li>
            <li>faktury i paragony fiskalne,</li>
            <li>informacje o saldzie, zakupach i aktywacjach tokenów AI (w tym aktywowanych kodach licencji z pudełka).</li>
          </UL>
          <P>
            Po udanym zakupie może wyświetlić się okno Google „Opinie konsumenckie Google” z pytaniem, czy chcesz
            otrzymać od Google ankietę o zakupie. Aby je wyświetlić, przekazujemy do skryptu Google adres e-mail, numer
            zamówienia, kraj dostawy i szacowaną datę dostawy. Ankietę Google wysyła tylko, jeśli wyrazisz na to zgodę
            w tym oknie; od tej chwili Google przetwarza dane jako odrębny administrator, zgodnie
            z <A href="https://policies.google.com/privacy">polityką prywatności Google</A>.
          </P>

          <SubH>3.6. Czat z asystentem AI na stronie</SubH>
          <P>Gdy rozpoczynasz rozmowę w okienku czatu na stronie (regulamin §8), przetwarzamy:</P>
          <UL>
            <li>adres e-mail podany przy rozpoczęciu rozmowy,</li>
            <li>treść Twoich wiadomości i odpowiedzi asystenta, z datą i godziną,</li>
            <li>adres podstrony, z której wysłano wiadomość, język strony i informację o przeglądarce (user-agent),</li>
            <li>
              <B>tylko jeśli zgodziłeś się na cookies analityczne</B>: przebieg
              wizyty na stronie (odwiedzone podstrony i obejrzane sekcje, z godziną) oraz identyfikator rozmowy
              dopisywany do nagrania sesji w Microsoft Clarity — dzięki temu możemy zobaczyć, czego szukałeś,
              i lepiej odpowiedzieć. Bez tej zgody przebieg wizyty nie jest zbierany.
            </li>
          </UL>
          <P>
            Potwierdzenie „Nie jestem robotem” wykonuje obliczenie w Twojej przeglądarce — nie korzysta z usług
            zewnętrznych firm i nie zapisuje cookies. Treść rozmowy (bez adresu e-mail) jest przekazywana do dostawcy
            modelu AI — Anthropic (Claude), a zapasowo OpenRouter (zob. sekcja 6) — wyłącznie w celu wygenerowania odpowiedzi.
          </P>

          <SubH>3.7. Wypożyczenie kalkulatora</SubH>
          <P>Przy wypożyczeniu (regulamin §10) przetwarzamy dane najemcy (osoby pełnoletniej):</P>
          <UL>
            <li>imię i nazwisko, adres zamieszkania, e-mail i numer telefonu,</li>
            <li>wybrany Paczkomat, okres najmu, numer wypożyczonego kalkulatora (Device ID),</li>
            <li>dane płatności i rozliczenia kaucji oraz opłat za braki, uszkodzenia lub opóźnienie (przez Przelewy24), wraz ze zdjęciami zwróconego kalkulatora dokumentującymi obciążenie.</li>
          </UL>
          <P>
            Celem jest wykonanie umowy najmu, wysyłka, przypomnienia o końcu najmu, rozliczenie kaucji oraz — w razie
            braku zwrotu — dochodzenie roszczeń.
          </P>

          <SubH>3.8. Weryfikacja tożsamości (wypożyczenie bez kaucji)</SubH>
          <P>
            Jeżeli wybierzesz wypożyczenie bez kaucji, Twoją tożsamość weryfikuje <B>Didit</B> na podstawie zdjęcia
            dokumentu tożsamości i selfie (porównanie twarzy, sprawdzenie, że to żywa osoba). Dane biometryczne są
            danymi szczególnej kategorii — przetwarzamy je wyłącznie na podstawie Twojej wyraźnej zgody (art. 9 ust. 2
            lit. a RODO), którą możesz wycofać w każdej chwili; bez niej możesz wypożyczyć z kaucją.
          </P>
          <P>
            Od Didit otrzymujemy wyłącznie wynik weryfikacji oraz imię i nazwisko z dokumentu (żeby porównać je
            z danymi najemcy) i informację, czy masz ukończone 18 lat. Zdjęć dokumentu ani twarzy nie przechowujemy
            u siebie, a Didit usuwa je niezwłocznie po zakończeniu weryfikacji.
          </P>

          <SubH>3.9. Zdjęcia zadań i rozwiązania z kalkulatora KalkMate</SubH>
          <P>
            Gdy rozwiązujesz zadanie kalkulatorem KalkMate powiązanym z Twoim kontem, kalkulator przesyła na
            nasz serwer zdjęcie zadania zrobione wbudowaną kamerą (plik JPEG) albo treść zadania wpisaną z
            klawiatury. W związku z tym przetwarzamy:
          </P>
          <UL>
            <li>zdjęcie zadania lub wpisaną treść zadania oraz wygenerowane rozwiązanie, z datą i godziną,</li>
            <li>ustawienia kalkulatora użyte przy rozwiązywaniu (język odpowiedzi, poziom szczegółowości),</li>
            <li>powiązanie z Twoim kontem — zdjęcie i rozwiązanie przypisujemy do konta, z którym kalkulator był powiązany w chwili wysłania zadania,</li>
            <li>identyfikator kalkulatora (Device ID), wersję jego oprogramowania, ostatni adres IP, z którego kalkulator łączył się z serwerem, oraz techniczny dziennik zdarzeń urządzenia (np. restarty, błędy Wi-Fi; przechowujemy tylko ostatnie wpisy).</li>
          </UL>
          <P>
            Zdjęcie służy do rozwiązania zadania, ale może przypadkowo obejmować dane osobowe — np. Twoje pismo
            odręczne, imię i nazwisko na karcie pracy lub dane innych osób. <B>Prosimy, fotografuj wyłącznie
            treść zadania</B> — bez imion, nazwisk, podpisów, dokumentów i innych danych osobowych.
          </P>
          <P>
            Zdjęcie (lub treść zadania) przekazujemy za pośrednictwem OpenRouter, Inc. (USA) do dostawcy modelu
            AI — domyślnie Google (Gemini), a jeśli w panelu użytkownika wybrano inny model, do dostawcy tego
            modelu (zob. sekcje 6 i 7) — wyłącznie w celu wygenerowania rozwiązania. Do zapytania nie dołączamy
            Twojego adresu e-mail, imienia i nazwiska ani identyfikatora kalkulatora. Odbywa się to w ramach
            świadczenia usługi, o którą prosisz (art. 6 ust. 1 lit. b RODO). Nie wykorzystujemy zdjęć zadań ani
            rozwiązań do trenowania modeli AI.
          </P>
          <P>
            Zdjęcia przechowujemy na naszym serwerze. Możesz je przeglądać razem z historią zadań w panelu
            użytkownika, a upoważnione osoby po stronie Administratora mogą je przeglądać w panelu
            administracyjnym — wyłącznie w celu diagnozowania błędów, obsługi Twoich zgłoszeń i zapobiegania
            nadużyciom (prawnie uzasadniony interes, art. 6 ust. 1 lit. f RODO). Zdjęcia są usuwane
            automatycznie po 180 dniach od ich wykonania, a wcześniej — wraz z usunięciem konta. Historię zadań
            i rozwiązań przechowujemy przez czas prowadzenia konta i usuwamy razem z nim. Usunięcia zdjęć lub
            historii przed tymi terminami możesz zażądać, pisząc na <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            Jeden kalkulator można przenieść na inne konto najwyżej raz na 30 dni. Aby tego pilnować i zapobiegać obchodzeniu limitów, zapisujemy przy kalkulatorze identyfikator konta, z którym był ostatnio powiązany, oraz datę ostatniej zmiany konta — także po odpięciu kalkulatora (prawnie uzasadniony interes, art. 6 ust. 1 lit. f RODO). Identyfikator usuwamy automatycznie 30 dni po odpięciu, a datę — 30 dni po zmianie konta. Gdy usuniesz konto, identyfikator znika od razu i do końca tego terminu zostaje sama data. Możesz wnieść sprzeciw wobec tego przetwarzania, pisząc na{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.10. Zdalna pomoc na kalkulatorze</SubH>
          <P>
            Jeżeli sam włączysz w kalkulatorze tryb „Zdalna pomoc” (Ustawienia → WiFi i konto), na czas sesji
            przesyłamy do panelu administracyjnego podgląd ekranu kalkulatora, a pracownik pomocy może zdalnie naciskać
            klawisze. Przez cały czas trwania sesji w rogu ekranu widoczny jest znacznik; sesja wygasa automatycznie.
            Podgląd ekranu nie jest archiwizowany — każdy kolejny obraz zastępuje poprzedni.
          </P>

          <SubH>3.11. Newsletter i zgoda marketingowa</SubH>
          <P>
            Newsletter (informacje o nowościach, promocjach i kuponach) wysyłamy wyłącznie osobom, które zaznaczyły
            dobrowolną zgodę — przy rejestracji, w formularzu zamówienia lub w panelu klienta. Jako dowód zgody
            zapisujemy: adres e-mail, datę, miejsce wyrażenia zgody, treść zgody i adres IP (przy zamówieniu
            gościa bez konta — bez adresu IP). Przy wysyłce przetwarzamy też imię i język, a linki w newsletterze
            zawierają oznaczenie kampanii (<Mono>utm_source=newsletter</Mono>), dzięki któremu widzimy łączną liczbę wejść
            z danego wydania. Nie śledzimy otwarć wiadomości.
          </P>
          <P>
            Do newslettera można też zapisać się formularzem na stronie (np. z ofertą bezpłatnego materiału PDF
            „30 zadań maturalnych”). Taki zapis potwierdzasz linkiem wysłanym na podany adres (do potwierdzenia
            przechowujemy adres, język, źródło zapisu i adres IP — do potwierdzenia, a bez potwierdzenia około 7 dni); zgodę zapisujemy dopiero po
            potwierdzeniu. Materiał otrzymujesz po potwierdzeniu, a wypisanie się nie odbiera dostępu do pobranego pliku.
          </P>
          <P>
            W ramach zgody marketingowej wysyłamy także wiadomości automatyczne: serię powitalną (do trzech wiadomości
            w ciągu około 7 dni od zapisu), kampanie sezonowe (np. przed maturą, przed początkiem roku szkolnego),
            zaproszenie do programu „Poleć znajomemu” oraz wiadomości z osobistymi kodami rabatowymi. Osobisty kod
            jest zapisywany w naszej bazie razem z adresem e-mail, do którego jest przypisany (kod działa tylko przy
            zamówieniu na ten adres), datą ważności i informacją, z jakiej wiadomości pochodzi. Linki w tych
            wiadomościach zawierają oznaczenie rodzaju wiadomości (<Mono>utm_source=email&amp;utm_medium=flow</Mono>),
            dzięki któremu widzimy łączną liczbę wejść i zamówień z danej wiadomości.
          </P>
          <P>
            Zgodę możesz wycofać w każdej chwili — linkiem „wypisz się” w każdej wiadomości lub w panelu klienta.
            Bez zgody wysyłamy wyłącznie wiadomości serwisowe (pkt 3.17), bez treści reklamowych.
          </P>

          <SubH>3.12. Przypomnienia o niedokończonej płatności</SubH>
          <UL>
            <li>
              <B>Zamówienie z płatnością BLIK lub przelewem (Przelewy24)</B>, które nie zostało opłacone, przypominamy
              jednym e-mailem z linkiem do dokończenia płatności (kilka godzin po złożeniu zamówienia). Nieopłacone
              zamówienie anulujemy automatycznie po 30 dniach.
            </li>
            <li>
              <B>Płatność kartą (Stripe)</B> — gdy rozpoczniesz płatność i jej nie dokończysz, zapisujemy adres e-mail,
              imię, język, kraj, kwotę i skład koszyka i wysyłamy <B>jedno</B> przypomnienie (2–48 godzin później, najwyżej
              jedno na 7 dni). Jeżeli nie masz aktywnej zgody marketingowej (pkt 3.11), przypomnienie nie zawiera rabatów
              ani treści reklamowych (podstawa: prawnie uzasadniony interes). Jeżeli masz aktywną zgodę, przypomnienie
              może zawierać osobisty kod −5% — ważny 4 dni, jednorazowy, przypisany do Twojego adresu e-mail (najwyżej
              jeden taki kod na 30 dni) — a gdy kod pozostanie niewykorzystany, jedną wiadomość o zbliżającym się końcu
              jego ważności (podstawa: zgoda). W wiadomości jest link „wypisz się”; wypisanie
              zapamiętujemy (sam adres e-mail), żeby więcej nie przypominać. Wpisy o porzuconych płatnościach usuwamy po 30 dniach.
            </li>
          </UL>

          <SubH>3.13. Prośby o opinię i publikacja opinii</SubH>
          <P>
            5–14 dni po dostarczeniu opłaconego zamówienia możemy wysłać jedną prośbę o opinię (nie częściej niż raz na
            60 dni na ten sam adres; adresów wypisanych z newslettera nie prosimy). Jeżeli wystawisz opinię, zapisujemy
            ocenę, treść, podpis (np. „Jan K.”), język i datę. Opinię publikujemy na stronie (wraz z podpisem, oceną
            i datą) tylko za Twoją zgodą zaznaczoną w formularzu opinii i po sprawdzeniu przez nas, że nie narusza
            regulaminu. Przez formularz w sklepie opinie mogą wystawiać wyłącznie osoby, które kupiły i otrzymały produkt
            (link z zamówienia). Publikujemy też wcześniejsze opinie klientów zebrane przed uruchomieniem sklepu (formularz
            opinii, Allegro) — z imieniem i inicjałem nazwiska, miejscowością, oceną i datą, wyłącznie za zgodą ich autorów
            (regulamin §12).
          </P>

          <SubH>3.14. Program partnerski</SubH>
          <P>
            Jeżeli uczestniczysz w programie partnerskim (regulamin §9), przetwarzamy Twój kod partnerski, zamówienia
            złożone z kodem (bez danych kupujących — widzisz tylko liczbę i wartość), naliczone prowizje oraz — przy
            wypłacie — imię i nazwisko właściciela rachunku, numer rachunku (IBAN) i dane potrzebne do rozliczeń
            podatkowych. Kod partnerski z linku polecającego (<Mono>?ref=</Mono>) przeglądarka pamięta do 30 dni, żeby
            rabat zadziałał przy zamówieniu (sekcja 9).
          </P>

          <SubH>3.15. Korespondencja i obsługa klienta</SubH>
          <P>
            Wiadomości wysłane na <Mono>kontakt@kalkmate.pl</Mono> lub przez formularz kontaktowy przechowujemy w skrzynce
            pocztowej. Aby szybciej odpowiadać, możemy przygotować <B>szkic</B> odpowiedzi przy pomocy modelu AI
            (Anthropic — Claude, a zapasowo OpenRouter), przekazując mu treść wiadomości oraz dane Twoich zamówień
            potrzebne do odpowiedzi. Szkic zawsze czyta, poprawia i wysyła człowiek — AI nie wysyła wiadomości samodzielnie
            i nie podejmuje decyzji w Twojej sprawie.
          </P>

          <SubH>3.16. Wysyłki zagraniczne i odprawa celna</SubH>
          <P>
            Przy wysyłce za granicę przekazujemy przewoźnikowi (zob. sekcja 6) imię i nazwisko, adres dostawy, telefon
            i e-mail odbiorcy. Przy wysyłce poza Unię Europejską przewoźnik i organy celne kraju odbiorcy otrzymują
            dodatkowo dokumenty celne (opis i wartość towaru, dane odbiorcy) — jest to niezbędne do wykonania umowy.
          </P>

          <SubH>3.17. Wiadomości automatyczne i dziennik wysyłek</SubH>
          <P>
            Część wiadomości wysyłamy automatycznie, gdy zajdzie określone zdarzenie. <B>Wiadomości serwisowe</B> (bez
            treści reklamowych, w ramach wykonania umowy lub naszego prawnie uzasadnionego interesu w obsłudze klienta):
            informacja o przygotowaniu (pakowaniu) i nadaniu przesyłki, wskazówki dotyczące uruchomienia i korzystania
            z kalkulatora po dostawie, powiadomienie o niskim stanie tokenów AI na koncie (najwyżej raz na 30 dni),
            wiadomości o karcie podarunkowej i nagrodzie z programu „Poleć znajomemu” oraz wiadomości dla partnerów
            programu partnerskiego (podsumowania sprzedaży, przypomnienie o saldzie do wypłaty — podsumowania można
            wyłączyć w panelu). <B>Wiadomości marketingowe</B> (seria powitalna, kampanie sezonowe, zaproszenie do
            programu „Poleć znajomemu”, osobiste kody rabatowe) wysyłamy wyłącznie przy aktywnej zgodzie (pkt 3.11).
          </P>
          <P>
            Każdą wysyłkę zapisujemy w dzienniku: adres e-mail, rodzaj wiadomości, identyfikator zdarzenia (np. numer
            zamówienia), język, status i datę. Dziennik służy temu, żeby ta sama wiadomość nie poszła dwa razy, do
            wykazania, że wiadomość marketingową wysłaliśmy przy ważnej zgodzie, oraz do statystyk liczby wysyłek.
            Nie śledzimy otwarć wiadomości (bez pikseli śledzących).
          </P>

          <SubH>3.18. Powiadomienie o dostępności</SubH>
          <P>
            Jeżeli zapiszesz się formularzem „Powiadom mnie o dostępności”, zapisujemy adres e-mail, produkt, język
            i datę zapisu, wyłącznie po to, żeby wysłać jedną wiadomość, gdy produkt wróci do sprzedaży (podstawa: art. 6
            ust. 1 lit. b) RODO — usługa na Twoje żądanie). Zapis nie jest zgodą na newsletter. Adres usuwamy po wysłaniu
            powiadomienia, a najpóźniej po 180 dniach od zapisu; wcześniej — na Twoje żądanie.
          </P>

          <SubH>3.19. Karty podarunkowe</SubH>
          <P>
            Przy zakupie karty podarunkowej przetwarzamy imię i adres e-mail kupującego, imię i adres e-mail obdarowanego,
            dedykację, wartość karty, wybraną datę wysyłki, dane płatności i kod karty. Adres obdarowanego wykorzystujemy
            wyłącznie do wysłania mu karty w wybranym dniu (i ewentualnych wiadomości serwisowych o tej karcie) — nie
            dopisujemy go do newslettera. Podając dane obdarowanego, kupujący powinien go o tym poinformować; obdarowany
            może w każdej chwili skorzystać ze swoich praw (sekcja 8).
          </P>

          <SubH>3.20. Program „Poleć znajomemu”</SubH>
          <P>
            Klient z kontem i opłaconym zamówieniem otrzymuje osobisty kod polecający. Gdy ktoś złoży zamówienie z tym
            kodem, zapisujemy powiązanie: kod, numer zamówienia, konto lub adres e-mail osoby poleconej, liczbę tokenów
            i status nagrody (oczekuje / przyznana / cofnięta). Sprawdzamy, czy osoba polecona kupuje po raz pierwszy
            i czy nie jest to polecenie samego siebie. Polecający widzi w panelu tylko liczbę poleceń i nagród — bez
            danych osób poleconych. Podstawa: art. 6 ust. 1 lit. b) RODO (warunki programu, regulamin §14).
          </P>
          <SubH>3.21. Aplikacja mobilna KalkMate (Bluetooth)</SubH>
          <P>
            Aplikacja mobilna KalkMate (iOS i Android) łączy się z Twoim kalkulatorem przez Bluetooth Low Energy.
            Pozwala wysyłać zadania przez internet telefonu, gdy kalkulator nie ma Wi-Fi („Internet przez telefon”),
            zmieniać ustawienia kalkulatora, przeglądać zapisane w nim historię, notatki i sprawdziany, edytować notatki
            oraz aktualizować oprogramowanie kalkulatora. Funkcje Bluetooth działają bez konta i logowania; logowanie do konta
            KalkMate w aplikacji jest dobrowolne (patrz niżej).
          </P>
          <UL>
            <li>
              <B>Parowanie.</B> Telefon łączy się tylko z kalkulatorem, z którym sparowano go kodem wyświetlonym na
              ekranie kalkulatora (tryb parowania włączasz w menu kalkulatora). Połączenie Bluetooth jest szyfrowane.
              Kalkulator pamięta najwyżej 3 sparowane telefony; możesz je usunąć w kalkulatorze, a reset fabryczny
              usuwa wszystkie.
            </li>
            <li>
              <B>Internet przez telefon — bez wglądu w treść.</B> Kalkulator szyfruje połączenie z naszym serwerem
              (TLS) na całej drodze, od kalkulatora do serwera. Aplikacja przekazuje wyłącznie zaszyfrowane dane i tylko
              do serwerów KalkMate (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>) —
              ani aplikacja, ani telefon nie mają dostępu do treści zadania, zdjęcia, rozwiązania ani danych
              uwierzytelniających kalkulatora i ich nie zapisują. Zadanie przetwarzamy tak samo jak przy Wi-Fi (pkt 3.9).
            </li>
            <li>
              <B>Co zapisujemy na serwerze.</B> Przy zadaniu wysłanym przez telefon zapisujemy dodatkowo, że przyszło
              przez aplikację, oraz rodzaj i wersję aplikacji (np. <Mono>ios/1.0.0</Mono>) — razem z identyfikatorem
              kalkulatora. Ostatnim adresem IP kalkulatora jest wtedy adres sieci, z której korzysta telefon. Służy to
              statystykom, diagnozowaniu błędów i ochronie przed nadużyciami (limity zapytań). Przy aktualizacji
              oprogramowania aplikacja pobiera plik bezpośrednio z naszego serwera, używając biletu ważnego 24 godziny,
              wydanego dla Twojego kalkulatora — serwer widzi wtedy adres IP telefonu i identyfikator kalkulatora z biletu.
            </li>
            <li>
              <B>Co zostaje w telefonie.</B> Tylko dane potrzebne do ponownego połączenia: klucze parowania Bluetooth
              (zarządza nimi system telefonu), identyfikator i nazwa kalkulatora, a jeśli tak wybierzesz — kod AI
              w chronionym magazynie systemu (pęk kluczy iOS / Android Keystore), odblokowywany biometrią lub kodem
              telefonu i wyłączony z kopii zapasowych. Historię, notatki i sprawdziany aplikacja tylko wyświetla,
              odczytując je z kalkulatora, i nie zapisuje ich w telefonie. Plik aktualizacji jest przechowywany
              tymczasowo i usuwany po instalacji, najpóźniej po 7 dniach. Aplikacja nie zawiera reklam ani narzędzi
              analitycznych.
            </li>
            <li>
              <B>Konto KalkMate w aplikacji (iOS, dobrowolne).</B> Możesz zalogować się w aplikacji do tego samego
              konta co w panelu na kalkmate.pl — e-mailem i hasłem albo przez „Zaloguj się przez Apple” — a także
              założyć konto, zresetować hasło (link wysyłamy e-mailem) i <B>usunąć konto bezpośrednio w aplikacji</B> (ten
              sam zakres co w panelu, sekcja 8). Po zalogowaniu aplikacja pobiera z naszego serwera i wyświetla dane konta:
              profil, zamówienia i status wysyłki, przypisane kalkulatory, saldo i historię tokenów AI, historię
              rozwiązań, notatki i sprawdziany, kod „Poleć znajomemu”, dane programu partnerskiego oraz ustawienia
              powiadomień e-mail — tak jak panel www, bez zapisywania ich na stałe w telefonie. Przy „Zaloguj się przez
              Apple” otrzymujemy od Apple identyfikator konta Apple (powiązany z kontem KalkMate), adres e-mail
              i — tylko przy pierwszym logowaniu i jeśli go udostępnisz — imię; jeśli wybierzesz „Ukryj mój e-mail”,
              dostajemy wyłącznie adres przekaźnikowy Apple (<Mono>…@privaterelay.appleid.com</Mono>), na który
              wysyłamy wiadomości o koncie. Z istniejącym kontem łączymy Apple tylko wtedy, gdy Apple potwierdza adres
              e-mail. Po zalogowaniu aplikacja przechowuje token sesji (losowy, ważny do 60 dni, odnawiany) w pęku kluczy
              iOS, tylko na tym urządzeniu i bez kopii w iCloud; na serwerze zapisujemy jedynie jego skrót, nazwę
              urządzenia i czas ostatniego użycia. Wylogowanie, zmiana lub reset hasła albo usunięcie konta unieważnia
              sesję. Przy usunięciu konta odwołujemy też dostęp „Zaloguj się przez Apple”. Aplikacja nie sprzedaje
              tokenów AI ani innych treści — pokazuje tylko saldo.
            </li>
            <li>
              <B>Powiadomienia push (iOS i Android, opcjonalne).</B> Jeśli po zalogowaniu zgodzisz się na
              powiadomienia, zapisujemy na serwerze token powiadomień tego telefonu — Apple (APNs) na iPhonie,
              Google (Firebase Cloud Messaging) na Androidzie — powiązany z kontem i sesją aplikacji, oraz język
              aplikacji i wybrane kategorie (zamówienia i przesyłki, tokeny AI, aktualizacje kalkulatora).
              Powiadomienia wysyłamy przez usługę Apple Push Notification service (iOS) albo Firebase Cloud
              Messaging firmy Google (Android); zawierają np. numer zamówienia, status przesyłki, saldo tokenów albo
              wersję oprogramowania — nigdy treści zadań ani rozwiązań. Token usuwamy przy wylogowaniu, usunięciu
              konta albo gdy Apple lub Google zgłosi, że jest nieaktualny. Kategorie wyłączysz w aplikacji (Konto →
              Powiadomienia push), a wszystkie powiadomienia — w ustawieniach iOS lub Androida. Podstawa prawna:
              art. 6 ust. 1 lit. b RODO.
            </li>
            <li>
              <B>Uprawnienia.</B> Bluetooth (na Androidzie: „Urządzenia w pobliżu”; na Androidzie 11 i starszym system
              wymaga do wyszukiwania urządzeń Bluetooth także uprawnienia lokalizacji — aplikacja nie odczytuje Twojej
              lokalizacji), dostęp do internetu, powiadomienia (opcjonalnie — np. informacja, że kalkulator wysyła
              zadanie przez telefon) i działanie w tle (żeby kalkulator mógł wysłać zadanie, gdy aplikacja nie jest
              otwarta; na Androidzie widać wtedy stałe powiadomienie). Uprawnienia możesz w każdej chwili cofnąć
              w ustawieniach telefonu — kalkulator nadal działa przez Wi-Fi.
            </li>
          </UL>
          <P>
            Aplikację pobierasz ze sklepu App Store (Apple) lub Google Play (Google); operatorzy sklepów przetwarzają
            dane związane z pobraniem i aktualizacją aplikacji jako odrębni administratorzy, według własnych zasad.
            Podstawa prawna: art. 6 ust. 1 lit. b RODO (usługa, o którą prosisz), a w zakresie statystyk i ochrony
            przed nadużyciami — art. 6 ust. 1 lit. f RODO (prawnie uzasadniony interes).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Cel i podstawa prawna", title: "Cel", accent: "przetwarzania",
      body: (
        <>
          <P>Przegląd celów przetwarzania i odpowiadających im podstaw prawnych z RODO.</P>
          <BasisTable
            head={["Cel przetwarzania", "Podstawa prawna RODO"]}
            rows={[
              ["Realizacja umowy sprzedaży, w tym personalizacja egzemplarza (kod AI, imię na etykiecie)", "Art. 6 ust. 1 lit. b) RODO"],
              ["Obsługa płatności (Przelewy24, Stripe)", "Art. 6 ust. 1 lit. b) RODO"],
              ["Prowadzenie konta, logowanie (także przez Google), notatki i sprawdziany", "Art. 6 ust. 1 lit. b) RODO"],
              ["Świadczenie usługi AI Chat w panelu", "Art. 6 ust. 1 lit. b) RODO"],
              ["Rozwiązywanie zadań kalkulatorem KalkMate (przesłanie zdjęcia lub treści zadania do modelu AI, historia zadań i zdjęć w panelu użytkownika)", "Art. 6 ust. 1 lit. b) RODO"],
              ["Aplikacja mobilna KalkMate: przekazywanie zaszyfrowanych zadań przez telefon, ustawienia, notatki i aktualizacje kalkulatora", "Art. 6 ust. 1 lit. b) RODO"],
              ["Informacja o sposobie przesłania zadania (Wi-Fi / telefon, wersja aplikacji) — statystyki, diagnostyka, limity zapytań", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
              ["Przechowywanie i przeglądanie zdjęć zadań w celu diagnozowania błędów, obsługi zgłoszeń i zapobiegania nadużyciom", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
              ["Ograniczenie zmiany konta kalkulatora (identyfikator ostatniego konta, data zmiany) — zapobieganie obchodzeniu limitów", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
              ["Zdalna pomoc na kalkulatorze (na Twoje żądanie)", "Art. 6 ust. 1 lit. b) RODO"],
              ["Czat z asystentem AI na stronie (rozmowa, e-mail, odpowiedź mailem)", "Art. 6 ust. 1 lit. b) RODO (usługa na Twoje żądanie)"],
              ["Przegląd rozmów z czatu w celu ulepszania obsługi i asystenta", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
              ["Przypisanie przebiegu wizyty i nagrania Clarity do rozmowy", "Art. 6 ust. 1 lit. a) RODO (zgoda na cookies analityczne)"],
              ["Wysyłka produktów, w tym wysyłka zagraniczna i odprawa celna", "Art. 6 ust. 1 lit. b) i c) RODO"],
              ["Wypożyczenie kalkulatora (umowa najmu, kaucja, przypomnienia)", "Art. 6 ust. 1 lit. b) RODO"],
              ["Weryfikacja tożsamości przez Didit (wypożyczenie bez kaucji)", "Art. 9 ust. 2 lit. a) i art. 6 ust. 1 lit. a) RODO (wyraźna zgoda)"],
              ["Dochodzenie roszczeń i obrona przed roszczeniami (m.in. z najmu)", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
              ["Obsługa reklamacji i korespondencji, w tym szkice odpowiedzi przygotowywane z pomocą AI", "Art. 6 ust. 1 lit. b), c) i f) RODO"],
              ["Wystawianie faktur i paragonów, przechowywanie dokumentacji księgowej", "Art. 6 ust. 1 lit. c) RODO (obowiązek prawny)"],
              ["Program partnerski (kod, prowizje, wypłaty)", "Art. 6 ust. 1 lit. b) i c) RODO"],
              ["Newsletter i informacje handlowe e-mailem", "Art. 6 ust. 1 lit. a) RODO (zgoda) w zw. z art. 398 Prawa komunikacji elektronicznej"],
              ["Przechowywanie dowodu zgody marketingowej i listy wypisanych adresów", "Art. 6 ust. 1 lit. c) i f) RODO (rozliczalność)"],
              ["Przypomnienie o nieopłaconym zamówieniu (Przelewy24)", "Art. 6 ust. 1 lit. b) RODO"],
              ["Jedno przypomnienie o niedokończonej płatności kartą (Stripe) bez rabatu", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes; możliwość wypisania)"],
              ["Przypomnienie o niedokończonej płatności z osobistym kodem rabatowym, seria powitalna, kampanie sezonowe, zaproszenie „Poleć znajomemu”", "Art. 6 ust. 1 lit. a) RODO (zgoda) w zw. z art. 398 Prawa komunikacji elektronicznej"],
              ["Osobisty kod rabatowy przypisany do adresu e-mail (sprawdzenie przy zamówieniu)", "Art. 6 ust. 1 lit. b) RODO"],
              ["Automatyczne wiadomości serwisowe (nadanie przesyłki, wskazówki po zakupie, niski stan tokenów, wiadomości dla partnerów)", "Art. 6 ust. 1 lit. b) i f) RODO"],
              ["Dziennik wysyłek wiadomości automatycznych (ochrona przed duplikatami, rozliczalność zgód)", "Art. 6 ust. 1 lit. c) i f) RODO"],
              ["Powiadomienie o dostępności produktu", "Art. 6 ust. 1 lit. b) RODO (usługa na żądanie)"],
              ["Karta podarunkowa (kupujący i obdarowany)", "Art. 6 ust. 1 lit. b) RODO; dane obdarowanego — art. 6 ust. 1 lit. f) RODO (doręczenie karty)"],
              ["Program „Poleć znajomemu” (kod, rabat, nagroda w tokenach)", "Art. 6 ust. 1 lit. b) RODO"],
              ["Prośba o opinię po dostawie", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
              ["Publikacja opinii z podpisem", "Art. 6 ust. 1 lit. a) RODO (zgoda)"],
              ["Statystyka odwiedzin bez cookies (skrót IP, podstrona, źródło wejścia)", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
              ["Ustalenie źródła zamówienia na podstawie statystyki odwiedzin", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
              ["Zapamiętanie źródła wejścia w przeglądarce (km-attr) i Microsoft Clarity", "Art. 6 ust. 1 lit. a) RODO (zgoda na cookies analityczne)"],
              ["Anonimowa analityka zakupów (lejek)", "Dane anonimowe — RODO nie ma zastosowania"],
              ["Kopie zapasowe, bezpieczeństwo, limity zapytań, zapobieganie nadużyciom", "Art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes)"],
            ]}
          />
          <Gap>
            <P>
              Podanie danych jest dobrowolne, ale niezbędne do zawarcia i wykonania umowy (np. bez adresu dostawy nie
              wyślemy zamówienia). Podanie danych na potrzeby newslettera, opinii i weryfikacji tożsamości jest w pełni
              dobrowolne.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Okres przechowywania", title: "Okres", accent: "przechowywania",
      body: (
        <>
          <P>
            Dane osobowe przechowujemy przez okresy wymagane przepisami prawa lub przez czas
            niezbędny do realizacji celów przetwarzania:
          </P>
          <ULWide>
            <li><B>Dane transakcyjne, faktury i paragony:</B> 5 lat od końca roku kalendarzowego, w którym powstał obowiązek podatkowy.</li>
            <li><B>Dane dotyczące umowy:</B> przez okres obowiązywania umowy oraz przez czas wymagany przepisami prawa (np. 6 lat w związku z przedawnieniem roszczeń).</li>
            <li><B>Źródło zamówienia:</B> razem z danymi zamówienia.</li>
            <li><B>Konto, notatki, sprawdziany:</B> do usunięcia konta (możesz to zrobić samodzielnie w panelu). Zamówienia pozostają wtedy zachowane bez powiązania z kontem — w zakresie wymaganym przepisami.</li>
            <li><B>Dane związane z tokenami AI</B> (saldo, zakupy pakietów, aktywowane kody)<B>:</B> przez czas prowadzenia konta oraz 3 lata po jego usunięciu.</li>
            <li><B>Historia AI Chat:</B> do usunięcia rozmowy lub konta przez użytkownika.</li>
            <li><B>Zdjęcia zadań z kalkulatora:</B> 180 dni od wykonania zdjęcia, potem usuwane automatycznie; wcześniej — po usunięciu konta lub na Twoje żądanie.</li>
            <li><B>Sposób przesłania zadania</B> (Wi-Fi / telefon, wersja aplikacji)<B>:</B> razem z historią zadań; ostatni sposób połączenia kalkulatora — razem z danymi kalkulatora.</li>
            <li><B>Historia zadań i rozwiązań z kalkulatora</B> (wpisana treść zadania, rozwiązanie, data)<B>:</B> przez czas prowadzenia konta; usuwana razem z kontem lub wcześniej — na Twoje żądanie.</li>
            <li><B>Powiązanie kalkulatora z kontem:</B> identyfikator ostatniego konta — 30 dni po odpięciu kalkulatora (po usunięciu konta usuwany od razu); data ostatniej zmiany konta — 30 dni od zmiany.</li>
            <li><B>Statystyka odwiedzin</B> (skrót IP, przeglądarka, podstrony, źródło wejścia)<B>:</B> 180 dni, potem usuwana automatycznie.</li>
            <li><B>Anonimowa analityka zakupów:</B> 395 dni (13 miesięcy), potem usuwana automatycznie.</li>
            <li><B>Microsoft Clarity</B> (tylko za zgodą)<B>:</B> zgodnie z zasadami Microsoft — nagrania sesji co do zasady do 30 dni, dane zbiorcze do 13 miesięcy.</li>
            <li><B>Newsletter:</B> do wycofania zgody. Dowód udzielenia i wycofania zgody przechowujemy przez okres przedawnienia roszczeń (do 6 lat) lub do usunięcia konta; adres wypisany z newslettera lub przypomnień pozostaje na liście wypisanych, żeby nie wysyłać do niego ponownie.</li>
            <li><B>Niedokończone płatności kartą:</B> 30 dni.</li>
            <li><B>Dziennik wysyłek wiadomości automatycznych:</B> 24 miesiące od wysyłki, potem usuwany automatycznie.</li>
            <li><B>Osobiste kody rabatowe przypisane do adresu e-mail:</B> adres usuwamy z kodu automatycznie 24 miesiące po upływie jego ważności; kod użyty w zamówieniu pozostaje w danych zamówienia.</li>
            <li><B>Zapisy „Powiadom mnie o dostępności”:</B> do wysłania powiadomienia, najdłużej 180 dni.</li>
            <li><B>Niepotwierdzone zapisy do newslettera:</B> do wygaśnięcia linku potwierdzającego (7 dni), potem usuwane automatycznie (najpóźniej w ciągu kolejnej doby).</li>
            <li><B>Karty podarunkowe:</B> jak dane transakcyjne — 5 lat od końca roku kalendarzowego, w którym kartę opłacono.</li>
            <li><B>Program „Poleć znajomemu”:</B> przez czas prowadzenia konta polecającego; dane nagród (tokenów) — jak dane związane z tokenami AI.</li>
            <li><B>Opinie:</B> opublikowana opinia — do czasu jej usunięcia na Twoje żądanie (lub przez nas); pozostałe dane prośby o opinię — razem z danymi zamówienia.</li>
            <li><B>Wynik weryfikacji tożsamości</B> (imię i nazwisko z dokumentu, wynik)<B>:</B> razem z danymi wypożyczenia; zdjęć dokumentu i twarzy nie przechowujemy, a Didit usuwa je niezwłocznie po weryfikacji.</li>
            <li><B>Wypożyczenia</B> (dane najemcy, rozliczenie kaucji)<B>:</B> przez czas najmu, a następnie do upływu terminu przedawnienia roszczeń (co do zasady 6 lat, a w zakresie dokumentów księgowych — 5 lat od końca roku podatkowego).</li>
            <li><B>Rozmowy z czatu na stronie</B> (e-mail, treść, przebieg wizyty)<B>:</B> 12 miesięcy od ostatniej wiadomości w rozmowie, potem usuwane automatycznie; wcześniej — na Twoje żądanie.</li>
            <li><B>Korespondencja e-mail:</B> przez czas potrzebny do załatwienia sprawy, a następnie do upływu terminu przedawnienia ewentualnych roszczeń.</li>
            <li><B>Program partnerski:</B> przez czas uczestnictwa, a dane wypłat — 5 lat od końca roku podatkowego.</li>
            <li><B>Kopie zapasowe bazy danych:</B> kopie na serwerze — 30 dni (zawsze co najmniej 7 ostatnich); kopie poza serwerem (na prywatnym serwerze Administratora w Polsce) — 90 dni. Dane usunięte z bazy znikają z kopii wraz z ich rotacją.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Udostępnianie danych", title: "Udostępnianie", accent: "",
      body: (
        <>
          <P>Dane osobowe mogą być udostępniane następującym kategoriom odbiorców:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznań – operator płatności BLIK, przelewów i kart, także przy wypożyczeniu i rozliczeniu kaucji.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Irlandia) – operator płatności kartami i innymi metodami w zamówieniach zagranicznych oraz przy zakupie pakietów tokenów AI. Jeśli wybierzesz płatność odroczoną <B>Klarna</B>, Klarna przetwarza Twoje dane jako odrębny administrator (w tym w celu oceny zdolności płatniczej).</li>
            <li><B>InPost</B> – dostawa do Paczkomatów; mapa wyboru Paczkomatu (InPost Geowidget) ładowana jest z serwerów InPost dopiero po jej otwarciu w formularzu zamówienia.</li>
            <li><B>Pośrednicy wysyłkowi i przewoźnicy</B> – Base Courier (dawniej BLPaczka) i Furgonetka (nadawanie przesyłek) oraz przewoźnicy realizujący dostawę (InPost, DPD, UPS, GLS i inni wskazani w informacji o wysyłce); przy wysyłce poza UE — także agencje i organy celne kraju odbiorcy.</li>
            <li><B>Dostawca hostingu poczty e-mail</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań (KRS 0000939910, NIP 9721323212) (wysyłka wiadomości transakcyjnych, newslettera i obsługa skrzynki kontakt@kalkmate.pl).</li>
            <li><B>Dostawca serwera (VPS)</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław (KRS 0000220286, NIP 8992520556), centrum danych w Mediolanie (Włochy, UE) (przechowywanie bazy danych, zdjęć zadań i plików Serwisu).</li>
                        <li><B>OpenRouter, Inc.</B> (USA) – pośrednik w dostępie do modeli AI; otrzymuje treść wiadomości z AI Chat w panelu oraz zdjęcia i treść zadań przesłane z kalkulatora KalkMate (pkt 3.9), a zapasowo — wiadomości z czatu na stronie. Nie przekazujemy mu adresu e-mail.</li>
            <li><B>Dostawcy modeli AI</B> (za pośrednictwem OpenRouter) – domyślnie Google (Gemini); jeśli w panelu użytkownika wybrano inny model — jego dostawca (obecnie do wyboru są m.in. modele Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI i Perplexity) lub podmiot udostępniający ten model na zlecenie OpenRouter. Otrzymują treść zapytania, w tym zdjęcie lub treść zadania z kalkulatora, wyłącznie w celu wygenerowania odpowiedzi; w ustawieniach OpenRouter wyłączyliśmy wykorzystywanie zapytań do trenowania modeli, a modele DeepSeek i Qwen są obsługiwane przez dostawców wybranych przez OpenRouter, nie przez ich chińskich twórców.</li>
            <li><B>Anthropic, PBC</B> (USA) – model AI Claude: odpowiedzi w czacie na stronie (pkt 3.6), szkice odpowiedzi na korespondencję (pkt 3.15) oraz tłumaczenie treści newslettera.</li>
            <li><B>Google</B> – logowanie przez konto Google (jeśli je wybierzesz), okno „Opinie konsumenckie Google” po zakupie (pkt 3.5) oraz dostarczanie powiadomień push na Androida — Firebase Cloud Messaging (jeśli je włączysz, pkt 3.21).</li>
            <li><B>Didit</B> – dostawca weryfikacji tożsamości (dokument + selfie) przy wypożyczeniu bez kaucji, tylko za Twoją wyraźną zgodą (pkt 3.8).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – narzędzie analityczne (mapy ciepła, nagrania sesji) wykorzystywane wyłącznie po wyrażeniu zgody na cookies analityczne — zob. sekcja 9.</li>
            <li><B>Dostawca systemu księgowego</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Warszawa (KRS 0000424600, NIP 5222885734) — system księgowy online (prowadzenie księgowości, dane z faktur).</li>
            <li><B>Podmioty uprawnione na mocy prawa</B> – organy państwowe, w tym skarbowe i celne, sądy (jeśli wymagają tego przepisy).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              Podmioty przetwarzające dane na nasze zlecenie działają na podstawie umów powierzenia przetwarzania
              danych osobowych i są zobowiązane do zachowania ich poufności oraz stosowania odpowiednich środków
              bezpieczeństwa. Operatorzy płatności, przewoźnicy, Google (w zakresie ankiety), Klarna oraz organy
              publiczne mogą być odrębnymi administratorami danych — przetwarzają je wtedy według własnych zasad.
              Nie sprzedajemy danych osobowych.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Transfer poza EOG", title: "Transfer", accent: "poza EOG",
      body: (
        <>
          <P>
            Niektórzy odbiorcy (m.in. OpenRouter, Anthropic, dostawcy modeli AI, Google, Microsoft, Stripe w zakresie
            spółek z grupy w USA) mogą przetwarzać dane poza Europejskim Obszarem Gospodarczym (EOG), w szczególności
            w USA. W takich przypadkach:
          </P>
          <UL>
            <li>transfer odbywa się na podstawie decyzji Komisji Europejskiej stwierdzającej odpowiedni stopień ochrony (w przypadku podmiotów certyfikowanych w ramach EU-US Data Privacy Framework) albo standardowych klauzul umownych zatwierdzonych przez Komisję Europejską,</li>
            <li>przy wysyłce zamówienia do kraju spoza EOG dane odbiorcy przekazujemy przewoźnikowi i organom celnym tego kraju, ponieważ jest to niezbędne do wykonania umowy (art. 49 ust. 1 lit. b RODO).</li>
          </UL>
          <Gap>
            <P>Kopię zastosowanych zabezpieczeń możesz otrzymać, pisząc na <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Prawa użytkowników", title: "Prawa", accent: "użytkowników",
      body: (
        <>
          <P>Zgodnie z RODO przysługują Państwu następujące prawa:</P>

          <SubH>8.1. Dostęp do danych — art. 15 RODO</SubH>
          <P>
            Mają Państwo prawo uzyskać potwierdzenie, czy przetwarzamy Państwa dane osobowe,
            a jeśli tak — uzyskać do nich dostęp oraz otrzymać ich kopię.
          </P>

          <SubH>8.2. Sprostowanie — art. 16 RODO</SubH>
          <P>
            Mają Państwo prawo żądać niezwłocznego sprostowania nieprawidłowych danych
            lub uzupełnienia niekompletnych danych.
          </P>

          <SubH>8.3. Usunięcie („prawo do bycia zapomnianym”) — art. 17 RODO</SubH>
          <P>
            W określonych przypadkach mają Państwo prawo żądać usunięcia danych osobowych. Konto możesz usunąć
            samodzielnie w panelu klienta — usuwamy wtedy konto, notatki, sprawdziany, rozmowy AI Chat, historię
            i zdjęcia zadań z kalkulatora oraz zgody; zamówienia zachowujemy w zakresie wymaganym przepisami.
          </P>

          <SubH>8.4. Ograniczenie przetwarzania — art. 18 RODO</SubH>
          <P>W określonych sytuacjach możecie Państwo żądać ograniczenia przetwarzania danych.</P>

          <SubH>8.5. Przenoszenie danych — art. 20 RODO</SubH>
          <P>
            Macie Państwo prawo otrzymać swoje dane w ustrukturyzowanym, powszechnie używanym
            formacie nadającym się do odczytu maszynowego i przesłać je innemu administratorowi.
          </P>

          <SubH>8.6. Sprzeciw — art. 21 RODO</SubH>
          <P>
            Macie Państwo prawo wnieść sprzeciw wobec przetwarzania danych w celach marketingowych
            lub na podstawie prawnie uzasadnionego interesu (np. statystyka odwiedzin, ustalenie źródła zamówienia,
            przypomnienie o płatności, prośba o opinię, wiadomości serwisowe wysyłane automatycznie). Z przypomnień
            o płatności i próśb o opinię wypiszesz się linkiem w wiadomości.
          </P>

          <SubH>8.7. Cofnięcie zgody — art. 7 ust. 3 RODO</SubH>
          <P>
            Jeśli przetwarzanie odbywa się na podstawie zgody, macie Państwo prawo ją cofnąć
            w dowolnym momencie (newsletter — link „wypisz się” lub panel klienta; cookies analityczne — sekcja 9;
            publikacja opinii i weryfikacja tożsamości — e-mailem). Cofnięcie zgody nie wpływa na zgodność
            z prawem przetwarzania przed jej cofnięciem.
          </P>

          <SubH>8.8. Skarga do organu nadzorczego — art. 77 RODO</SubH>
          <P>
            Macie Państwo prawo wnieść skargę do Prezesa Urzędu Ochrony Danych Osobowych (PUODO),
            jeśli uważacie, że przetwarzanie Waszych danych narusza przepisy RODO.
          </P>
          <InfoBox title="PUODO · kontakt">
            ul. Stawki 2, 00-193 Warszawa<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>W celu skorzystania z powyższych praw prosimy o kontakt poprzez email lub formularz kontaktowy.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookies", title: "Cookies", accent: "",
      body: (
        <>
          <SubH>9.1. Czym są cookies i pamięć przeglądarki</SubH>
          <P>
            Cookies to małe pliki tekstowe zapisywane na urządzeniu użytkownika podczas
            odwiedzania strony internetowej. Podobnie działa pamięć przeglądarki (localStorage, sessionStorage) —
            poniżej opisujemy oba mechanizmy łącznie.
          </P>

          <SubH>9.2. Kategorie i zgoda</SubH>
          <ULWide>
            <li><B>Niezbędne</B> — konieczne do działania funkcji, o które prosisz (logowanie, koszyk, formularz zamówienia, płatność, czat, zapamiętanie Twojego wyboru w banerze). Nie wymagają zgody.</li>
            <li><B>Analityczne</B> — Microsoft Clarity (mapy ciepła, nagrania sesji), zapamiętanie źródła wejścia oraz przebieg wizyty przy rozmowie w czacie. Używamy ich <B>wyłącznie po kliknięciu „Akceptuję wszystkie”</B> w bannerze zgody.</li>
          </ULWide>
          <P>
            Nie używamy cookies reklamowych ani pikseli sieci reklamowych. Statystyka odwiedzin (pkt 3.2)
            i anonimowa analityka zakupów (pkt 3.3) działają bez cookies i bez zapisu na urządzeniu.
          </P>

          <SubH>9.3. Lista cookies i kluczy pamięci przeglądarki</SubH>
          <DataTable
            head={["Nazwa", "Rodzaj", "Cel", "Czas", "Kategoria"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "Twój wybór w bannerze zgody (wersja, wybór, data)", "do zmiany wyboru", "niezbędne"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "cookie (HttpOnly)", "sesja zalogowanego użytkownika", "30 dni", "niezbędne"],
              ["next-auth.csrf-token, next-auth.callback-url (także z prefiksem __Host- / __Secure-)", "cookie", "ochrona logowania przed atakami CSRF, powrót po zalogowaniu", "sesja przeglądarki", "niezbędne"],
              ["next-auth.state, next-auth.pkce.code_verifier", "cookie", "zabezpieczenie logowania przez Google", "do 15 min", "niezbędne"],
              ["km_post_auth_redirect", "localStorage", "powrót na właściwą stronę po rejestracji lub potwierdzeniu e-maila", "24 h", "niezbędne"],
              ["km_cart", "localStorage", "zawartość koszyka", "do opróżnienia koszyka", "niezbędne"],
              ["km_checkout_ctx", "sessionStorage", "kraj i e-mail z formularza na czas przekierowania do płatności", "do zamknięcia karty", "niezbędne"],
              ["__stripe_mid, __stripe_sid", "cookie (Stripe)", "zapobieganie oszustwom przy płatności kartą — ustawiane przez Stripe po otwarciu formularza zamówienia (lub po zgodzie analitycznej, gdy wyświetla się informacja o płatności Klarna)", "1 rok / 30 min", "niezbędne"],
              ["km_ref", "localStorage", "kod partnerski z linku polecającego, żeby rabat zadziałał przy zamówieniu", "30 dni", "niezbędne (na Twoje żądanie — wejście z linku z kodem)"],
              ["kalkmate-panel-lang", "localStorage", "język panelu klienta", "do zmiany", "niezbędne"],
              ["km-support-chat", "localStorage", "identyfikator Twojej rozmowy w czacie (kontynuacja po przeładowaniu)", "do kliknięcia „Zakończ”", "niezbędne"],
              ["km-support-journey", "sessionStorage", "przebieg wizyty dołączany do rozmowy w czacie (pkt 3.6)", "do zamknięcia karty", "analityczne (zgoda)"],
              ["km-attr", "localStorage", "pierwsze i ostatnie źródło wejścia, przekazywane z zamówieniem (pkt 3.4)", "90 dni", "analityczne (zgoda)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "cookie (Microsoft Clarity)", "rozpoznanie powracającego użytkownika, nagrania sesji, mapy ciepła", "od sesji do 1 roku (wg Microsoft)", "analityczne (zgoda)"],
            ]}
          />
          <P>
            Okno „Opinie konsumenckie Google” po zakupie (pkt 3.5) ładuje skrypt Google, który może zapisać
            własne cookies Google zgodnie z polityką Google. Panel administracyjny (tylko dla personelu) używa
            osobnego cookie sesji.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity ładowany jest wyłącznie po wyrażeniu zgody na cookies analityczne
            w bannerze zgody („Akceptuję wszystkie”). Nie nagrywamy panelu klienta, stron logowania i rejestracji,
            parowania kalkulatora ani formularza opinii, a nagrywanie zatrzymuje się, gdy adres strony zawiera tokeny
            lub dane płatności. Dane przetwarzane są przez Microsoft Corporation zgodnie z{" "}
            <A href="https://learn.microsoft.com/en-us/clarity/faq">polityką prywatności Microsoft Clarity</A>.
          </P>

          <SubH>9.5. Zmiana decyzji i zarządzanie cookies</SubH>
          <P>
            Zgodę możesz zmienić lub wycofać w dowolnym momencie przez link „Ustawienia cookies” w stopce każdej strony —
            baner zgody wyświetli się ponownie; po wybraniu „Tylko niezbędne” usuwamy ciasteczka i dane analityczne
            zapisane w przeglądarce, a narzędzia analityczne przestają działać.
            Możecie Państwo także blokować cookies w ustawieniach przeglądarki; wyłączenie cookies niezbędnych
            może jednak uniemożliwić logowanie, korzystanie z koszyka lub złożenie zamówienia.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Bezpieczeństwo danych", title: "Bezpieczeństwo", accent: "",
      body: (
        <>
          <P>
            Stosujemy odpowiednie środki techniczne i organizacyjne w celu ochrony danych
            osobowych przed:
          </P>
          <UL>
            <li>nieautoryzowanym dostępem,</li>
            <li>utratą,</li>
            <li>zniszczeniem,</li>
            <li>nieuprawnioną modyfikacją,</li>
            <li>nieuprawnioną dystrybucją.</li>
          </UL>
          <Gap size={5}>
            <P>W szczególności stosujemy:</P>
          </Gap>
          <UL>
            <li>szyfrowanie połączeń SSL/TLS (HTTPS), także między kalkulatorem a serwerem,</li>
            <li>szyfrowane połączenie Bluetooth z aplikacją mobilną, dostępne tylko dla telefonów sparowanych kodem z ekranu kalkulatora; zadania wysyłane przez telefon są szyfrowane na całej drodze między kalkulatorem a serwerem (pkt 3.21),</li>
            <li>bezpieczne przechowywanie haseł (algorytm bcrypt z solą),</li>
            <li>zabezpieczenie sesji użytkownika (ciasteczka HttpOnly, Secure),</li>
            <li>pseudonimizację adresów IP w statystykach (skrót z tajnym kluczem),</li>
            <li>ograniczenie dostępu do danych wyłącznie dla upoważnionych osób, z dwuetapowym logowaniem do panelu administracyjnego,</li>
            <li>limity liczby zapytań i ochronę przed automatami,</li>
            <li>regularne aktualizacje oprogramowania i systemu,</li>
            <li>monitorowanie bezpieczeństwa infrastruktury,</li>
            <li>codzienne kopie zapasowe bazy danych z dostępem ograniczonym do Administratora.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automatyzacja i profilowanie", title: "Automatyzacja", accent: "",
      body: (
        <>
          <P>
            W ramach Serwisu nie stosujemy zautomatyzowanego podejmowania decyzji, w tym
            profilowania, które wywołałoby skutki prawne wobec Użytkowników lub w podobny
            sposób istotnie wpływało na ich sytuację.
          </P>
          <Gap>
            <P>
              AI Chat w panelu, rozwiązywanie zadań z kalkulatora oraz asystent w czacie na stronie są narzędziami
              wspomagającymi, które odpowiadają na zapytania użytkowników, ale nie podejmują
              zautomatyzowanych decyzji mających wpływ prawny. Przebieg wizyty przypisany do
              rozmowy (tylko za zgodą) służy wyłącznie dopasowaniu odpowiedzi i ulepszaniu strony.
              Ustalenie źródła zamówienia i statystyki odwiedzin służą wyłącznie ocenie kanałów sprzedaży — nie
              tworzymy na ich podstawie profili klientów ani nie kierujemy do nich reklam.
              O tym, że rozmawiasz z AI, informujemy w okienku czatu.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Dane dzieci", title: "Dane", accent: "dzieci",
      body: (
        <>
          <P>
            Serwis KalkMate.pl może być używany przez osoby niepełnoletnie (uczniowie szkół
            średnich). Jeśli użytkownik nie ukończył 18 lat, zakup kalkulatora i korzystanie
            z AI Chat wymaga zgody rodzica lub opiekuna prawnego.
          </P>
          <Gap>
            <P>
              Nie zbieramy świadomie danych osobowych dzieci poniżej 13. roku życia bez
              zgody rodziców/opiekunów. Zgodę na newsletter, publikację opinii lub cookies analityczne
              osoba poniżej 16 lat może wyrazić wyłącznie za zgodą rodzica lub opiekuna prawnego.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Zmiany polityki", title: "Zmiany", accent: "polityki",
      body: (
        <>
          <P>
            Polityka Prywatności może ulegać zmianom w związku z rozwojem technologii,
            zmianami przepisów prawa lub zmianami w działalności Serwisu.
          </P>
          <Gap>
            <P>O wszelkich istotnych zmianach poinformujemy Użytkowników poprzez:</P>
          </Gap>
          <UL>
            <li>komunikat na stronie głównej Serwisu,</li>
            <li>wiadomość email (dla zarejestrowanych użytkowników).</li>
          </UL>
          <Gap>
            <P>
              Aktualna wersja Polityki Prywatności jest zawsze dostępna pod adresem:{" "}
              <A href="/polityka-prywatnosci">kalkmate.pl/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Historia zmian</SubH>
          <UL>
            <li><B>2026-12-22</B> — powiadomienia push na Androidzie przez Firebase Cloud Messaging firmy Google (pkt 3.21, sekcja 6); ograniczenie zmiany konta kalkulatora: identyfikator ostatniego konta i data zmiany (pkt 3.9, sekcje 4 i 5).</li>
            <li><B>2026-12-21</B> — aplikacja mobilna KalkMate: Bluetooth, „Internet przez telefon”, aktualizacje przez telefon, uprawnienia, konto KalkMate w aplikacji iOS z „Zaloguj się przez Apple” i usuwaniem konta (pkt 3.21, sekcje 4, 5 i 10).</li>
            <li><B>2026-12-19</B> — wiadomości automatyczne (serwisowe i marketingowe) i dziennik wysyłek (pkt 3.17), przypomnienie o niedokończonej płatności z kodem −5% dla osób ze zgodą (pkt 3.12), zapis do newslettera formularzem i materiał „30 zadań maturalnych” (pkt 3.11), powiadomienie o dostępności (pkt 3.18), karty podarunkowe (pkt 3.19), program „Poleć znajomemu” (pkt 3.20); nowe okresy przechowywania (sekcja 5).</li>
            <li><B>2026-12-14</B> — statystyka odwiedzin bez cookies, anonimowa analityka zakupów, źródło zamówienia, newsletter i zgoda marketingowa, przypomnienia o płatności, prośby o opinię, Opinie konsumenckie Google, Anthropic (Claude), przewoźnicy i odprawa celna, zdalna pomoc, lista cookies i pamięci przeglądarki; poprawione dane dostawców (poczta e-mail, baza danych).</li>
            <li><B>2026-12-02</B> — zdjęcia zadań z kalkulatora.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Kontakt", title: "Kontakt", accent: "",
      body: (
        <>
          <P>
            Wszelkie pytania dotyczące przetwarzania danych osobowych oraz korzystania
            z przysługujących Państwu praw prosimy kierować na:
          </P>
          <UL>
            <li>Email: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Telefon: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li><A href="/pomoc#kontakt">Formularz kontaktowy</A>{" "}dostępny na stronie.</li>
          </UL>
          <Gap size={5}>
            <P>Odpowiadamy bez zbędnej zwłoki, nie później niż w ciągu miesiąca od otrzymania żądania (art. 12 ust. 3 RODO).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Dziękujemy za zaufanie i korzystanie z KalkMate.pl. Przykładamy szczególną wagę
      do ochrony Państwa prywatności i bezpieczeństwa danych osobowych.
    </>
  ),
  footerNote: "Ostatnia aktualizacja · 2026-12-22 (powiadomienia push na Androidzie)",
  otherDocLabel: "→ Regulamin",
  homeLabel: "← Strona główna",
};

export default doc;
