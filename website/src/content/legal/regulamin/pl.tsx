import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";
import {
  RENTAL_CHARGE_ITEMS,
  RENTAL_CHARGES_CAP_GROSZE,
  RENTAL_CHARGES_SINCE,
  RENTAL_LATE_FROM_DAY,
  RENTAL_RETURN_LOCKER,
  RENTAL_RETURN_LOCKER_TEXT,
  formatChargePln,
  rentalChargeItem,
} from "@/lib/content/rentalCharges";

// "2026-12-09" -> "9 grudnia 2026" (bez Date/Intl — bez przesuniec strefy czasowej).
const PL_MONTHS_GEN = [
  "stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca",
  "lipca", "sierpnia", "września", "października", "listopada", "grudnia",
];
function plDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${PL_MONTHS_GEN[m - 1]} ${y}`;
}

function chargeAmount(grosze: number, unit?: string): string {
  return unit ? `${formatChargePln(grosze)} / ${unit}` : formatChargePln(grosze);
}

const LATE_CHARGE = rentalChargeItem("late");

// Cennik oplat najmu (§10 pkt 6) — z lib/content/rentalCharges.ts, bez recznie wpisanych kwot.
function RentalChargeTable() {
  return (
    <div className="mt-3 mb-3 max-w-xl overflow-x-auto border border-[rgba(242,237,227,0.10)] bg-[#0E0E0E]">
      <table className="w-full text-[14px]">
        <thead>
          <tr className="text-left km-mono-eyebrow text-[#F2EDE3]/45 border-b border-[rgba(242,237,227,0.10)]">
            <th className="px-4 py-2 font-normal">Pozycja</th>
            <th className="px-4 py-2 font-normal text-right">Opłata</th>
          </tr>
        </thead>
        <tbody className="text-[#F2EDE3]/80">
          {RENTAL_CHARGE_ITEMS.map((item) => (
            <tr key={item.id} className="border-b border-[rgba(242,237,227,0.06)] last:border-0">
              <td className="px-4 py-2">{item.label}</td>
              <td className="px-4 py-2 font-mono text-right whitespace-nowrap text-[#D8FF3D]">{chargeAmount(item.grosze, item.unit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Regulamin sklepu — wersja polska (WIAZACA). Tlumaczenia w sasiednich plikach
// (en.tsx, de.tsx, ...) maja te same sekcje i kotwice; zmiana tresci tutaj =
// zmiana we wszystkich tlumaczeniach.
const doc: LegalDoc = {
  metaTitle: "Regulamin sklepu: zamówienia, zwroty i gwarancja | KalkMate",
  metaDescription:
    "Regulamin sklepu KalkMate: zamówienia, płatności (Przelewy24, karta), dostawa (InPost w Polsce gratis), prawo odstąpienia i wyjątek dla personalizowanego urządzenia, 24 miesiące gwarancji i czat z asystentem AI.",
  badge: "Zgodny z ustawą o prawach konsumenta",
  dateLabel: "Obowiązuje od · 2026-12-21",
  eyebrow: "[ regulamin ] · 16 sekcji",
  h1: "Regulamin",
  h1Accent: "sklepu",
  intro: "Zasady składania zamówień, płatności, dostawy, zwrotów i reklamacji w sklepie internetowym kalkmate.pl.",
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Postanowienia ogólne", title: "Postanowienia", accent: "ogólne",
      body: (
        <>
          <P>
            Niniejszy regulamin określa zasady sprzedaży produktów w sklepie internetowym
            dostępnym pod adresem kalkmate.pl, prowadzonym przez <B>Kacpra Popko</B>{" "}
            prowadzącego działalność gospodarczą pod firmą <B>KAJPA Kacper Popko</B>,
            zwanego dalej „Sprzedawcą”.
          </P>
          <CompanyBox
            rows={[
              { label: "NIP", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Adres siedziby", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Zamówienia", title: "Zamówienia", accent: "",
      body: (
        <OL>
          <li>Zamówienia przyjmowane są przez stronę internetową kalkmate.pl przez całą dobę, 7 dni w tygodniu.</li>
          <li>Złożenie zamówienia jest równoznaczne z akceptacją niniejszego regulaminu.</li>
          <li>Po złożeniu zamówienia Kupujący otrzymuje potwierdzenie na podany adres e-mail.</li>
          <li>Sprzedawca zastrzega sobie prawo do odmowy realizacji zamówienia w uzasadnionych przypadkach.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Ceny i płatności", title: "Ceny", accent: "i płatności",
      body: (
        <OL>
          <li>Wszystkie ceny podane na stronie są cenami brutto (zawierają podatek VAT).</li>
          <li>Płatności obsługiwane są przez serwis Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Dostępne metody płatności: karta płatnicza, BLIK, przelew bankowy oraz inne metody dostępne w serwisie Przelewy24.</li>
          <li>
            Płatności za zamówienia zagraniczne (w EUR) oraz za pakiety tokenów AI mogą być obsługiwane przez Stripe
            (Stripe Payments Europe Ltd., Irlandia) — kartą płatniczą lub inną metodą wyświetloną w formularzu płatności
            (np. Klarna). Przy płatności odroczonej Klarna obowiązują także warunki Klarna.
          </li>
          <li>
            Zamówienie opłacane BLIK-iem lub przelewem, które nie zostanie opłacone w ciągu 30 dni od złożenia, jest
            anulowane automatycznie. Wcześniej Sprzedawca może wysłać jedno przypomnienie o płatności (zob. §11).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Realizacja i dostawa", title: "Realizacja", accent: "i dostawa",
      body: (
        <OL>
          <li>Produkt KalkMate jest wytwarzany na zamówienie jako produkcja własna.</li>
          <li>Termin realizacji wynosi do 4 tygodni od momentu zaksięgowania płatności. Standardowy czas realizacji to 1–2 tygodnie.</li>
          <li>Dostawa na terenie Polski realizowana jest za pośrednictwem InPost (paczkomat). Koszt dostawy w Polsce: 0 zł.</li>
          <li>Dostawa zagraniczna (kraje UE): 20 EUR. Dostawa poza UE: 35 EUR. Przesyłki zagraniczne doręcza pod wskazany adres przewoźnik wybrany przez Sprzedawcę (np. DPD, UPS, GLS).</li>
          <li>
            Przesyłki do krajów spoza Unii Europejskiej podlegają odprawie celnej w kraju odbiorcy. Sprzedawca przekazuje
            przewoźnikowi i organom celnym dane i dokumenty niezbędne do odprawy. Cena produktu i koszt dostawy nie obejmują
            należności przywozowych kraju odbiorcy. Cła, podatki importowe (np. VAT importowy) oraz opłaty przewoźnika lub
            urzędu celnego za odprawę ponosi Kupujący — ich wysokość i progi zwolnień zależą od przepisów kraju odbiorcy
            i są pobierane przez przewoźnika lub urząd celny przy doręczeniu. Przed zakupem Kupujący może zapytać Sprzedawcę
            o szacunkowe opłaty dla swojego kraju.
          </li>
          <li>Kupujący otrzymuje numer śledzenia przesyłki po jej nadaniu.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Prawo do odstąpienia", title: "Prawo", accent: "odstąpienia",
      body: (
        <>
          <P>
            Konsument ma prawo odstąpić od umowy zawartej na odległość w terminie 14 dni
            kalendarzowych bez podania przyczyny, z zastrzeżeniem wyjątku opisanego poniżej.
          </P>
          <Callout title="Wyjątek — urządzenie personalizowane na zamówienie">
            <CalloutP>
              Każdy egzemplarz urządzenia KalkMate jest indywidualnie personalizowany na
              życzenie Konsumenta przed wysyłką: (a) wgrywany jest wybrany przez Konsumenta
              w formularzu zamówienia kod odblokowania funkcji AI oraz (b) na etykiecie danego
              egzemplarza drukowane jest podane przez Konsumenta imię/nick. Zgodnie z{" "}
              <B>art. 38 pkt 3 ustawy z dnia 30 maja 2014 r. o prawach konsumenta</B>,
              prawo odstąpienia od umowy nie przysługuje w odniesieniu do rzeczy wyprodukowanej
              według specyfikacji konsumenta lub służącej zaspokojeniu jego zindywidualizowanych
              potrzeb. Informacja ta oraz wymóg wyrażenia odrębnej zgody są przedstawiane
              Konsumentowi przed zawarciem umowy, w formularzu zamówienia.
            </CalloutP>
            <CalloutP className="mt-3">
              Wyjątek ten <B>nie dotyczy</B> zakupów pakietów
              (doładowań) tokenów AI, dla których prawo odstąpienia obowiązuje na zasadach ogólnych.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              Poniższe ustępy dotyczą przypadków, w których prawo odstąpienia przysługuje
              (tj. zakupów innych niż spersonalizowane urządzenie KalkMate):
            </P>
          </div>
          <OL>
            <li>Termin do odstąpienia od umowy wygasa po upływie 14 dni od dnia, w którym Konsument wszedł w posiadanie rzeczy.</li>
            <li>Aby skorzystać z prawa odstąpienia, Konsument musi poinformować Sprzedawcę o swojej decyzji drogą mailową na adres: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              Zwrotu towaru należy dokonać na adres: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              Zwrot płatności następuje w terminie do 14 dni od dnia otrzymania zwracanego towaru.
              Jeżeli Konsument wyraźnie zażądał rozpoczęcia świadczenia usługi (np. rozwiązań AI)
              przed upływem terminu do odstąpienia, Sprzedawca ma prawo potrącić z kwoty zwrotu
              wynagrodzenie za usługi faktycznie spełnione do chwili odstąpienia (art. 35 ustawy
              o prawach konsumenta), a w przypadku zwracanej rzeczy noszącej ślady użytkowania
              wykraczające poza konieczne do stwierdzenia charakteru i funkcjonowania towaru —
              także kwotę odpowiadającą zmniejszeniu jej wartości (art. 34 ust. 4 ustawy o prawach konsumenta).
            </li>
            <li>Prawo do reklamacji z tytułu rękojmi i gwarancji (§6) przysługuje niezależnie od powyższych postanowień i nie jest przez nie ograniczane.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Reklamacje i gwarancja", title: "Reklamacje", accent: "i gwarancja",
      body: (
        <OL>
          <li>Produkty objęte są gwarancją Sprzedawcy na okres 24 miesięcy od daty zakupu.</li>
          <li>Reklamacje należy zgłaszać drogą mailową na adres: <B>kontakt@kalkmate.pl</B>, podając numer zamówienia i opis usterki.</li>
          <li>Sprzedawca rozpatruje reklamacje w terminie do 14 dni kalendarzowych.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Ochrona danych osobowych", title: "Ochrona", accent: "danych",
      body: (
        <OL>
          <li>Administratorem danych osobowych jest Sprzedawca.</li>
          <li>
            Dane osobowe przetwarzane są w celu realizacji zamówień i świadczenia usług (konto, czat, funkcje AI,
            wypożyczenie, program partnerski), a w zakresie opisanym w Polityce Prywatności — także w celach
            statystycznych, rozliczeniowych i, za zgodą, marketingowych. Odbiorcami danych są m.in. operatorzy
            płatności, firmy kurierskie, dostawcy hostingu i poczty e-mail oraz dostawcy modeli AI — pełna lista
            znajduje się w <A href="/polityka-prywatnosci#sek-3">Polityce Prywatności</A>.
          </li>
          <li>Kupującemu przysługuje prawo dostępu do swoich danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przenoszenia, sprzeciwu oraz cofnięcia zgody, a także skargi do Prezesa UODO.</li>
          <li>
            Strona wykorzystuje pliki cookies i pamięć przeglądarki. Narzędzie analityczne Microsoft Clarity
            (mapy ciepła, nagrania sesji) oraz zapamiętanie źródła wejścia ładowane są wyłącznie po wyrażeniu
            zgody w bannerze cookies. Statystyka odwiedzin i anonimowa analityka zakupów działają bez cookies.
            Szczegóły znajdują się w{" "}
            <A href="/polityka-prywatnosci#sek-9">Polityce Prywatności</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Czat z asystentem AI", title: "Czat", accent: "z asystentem AI",
      body: (
        <OL>
          <li>
            Na stronie kalkmate.pl Sprzedawca udostępnia bezpłatną usługę świadczoną drogą elektroniczną:
            czat z asystentem, którego odpowiedzi generuje <B>sztuczna inteligencja (AI)</B>.
            Asystent nie jest człowiekiem. Odpowiada na pytania o produkty, zamówienia i działanie kalkulatora.
          </li>
          <li>
            Do rozpoczęcia rozmowy potrzebne są: przeglądarka internetowa z włączonym JavaScriptem, podanie adresu
            e-mail, potwierdzenie, że użytkownik nie jest automatem (weryfikacja wykonywana w przeglądarce), oraz
            akceptacja niniejszego paragrafu. Umowa o świadczenie usługi zostaje zawarta z chwilą rozpoczęcia rozmowy
            i rozwiązuje się z chwilą jej zakończenia (przycisk „Zakończ” lub zamknięcie strony). Użytkownik może
            w każdej chwili przestać korzystać z czatu.
          </li>
          <li>
            Odpowiedzi asystenta mają charakter wyłącznie informacyjny, mogą zawierać błędy i nie stanowią oferty
            w rozumieniu Kodeksu cywilnego ani oświadczenia woli Sprzedawcy. W razie rozbieżności wiążące są
            niniejszy regulamin, opis produktu na stronie oraz informacje przekazane w potwierdzeniu zamówienia.
            Asystent nie ma dostępu do zamówień ani kont — sprawy konkretnych zamówień, zwrotów i reklamacji należy
            kierować na adres kontakt@kalkmate.pl.
          </li>
          <li>
            Sprzedawca może odpowiedzieć na pytanie z czatu wiadomością e-mail na podany adres, w szczególności gdy
            asystent nie zna odpowiedzi.
          </li>
          <li>
            Zabronione jest przesyłanie w czacie treści bezprawnych, obraźliwych lub naruszających prawa osób trzecich,
            a także danych szczególnie chronionych, haseł, danych kart płatniczych i kodu AI kalkulatora. Sprzedawca
            może zablokować rozmowę naruszającą te zasady oraz stosować limity liczby wiadomości.
          </li>
          <li>
            Asystent może sam zaproponować pomoc, wyświetlając krótką wiadomość obok przycisku czatu (np. po pewnym
            czasie na stronie lub przy cenniku). Taka wiadomość pojawia się najwyżej dwa razy w trakcie wizyty i nie
            pojawia się ponownie po jej zamknięciu.
          </li>
          <li>
            Treść rozmów, adres e-mail i informacje techniczne (strona, z której wysłano wiadomość, przeglądarka)
            są zapisywane i dostępne dla Sprzedawcy oraz upoważnionych przez niego osób w celu obsługi pytań
            i ulepszania obsługi klienta. Jeżeli użytkownik wyraził zgodę na cookies analityczne, do rozmowy
            przypisywany jest także przebieg wizyty na stronie (odwiedzone podstrony i obejrzane sekcje) oraz
            identyfikator nagrania sesji w Microsoft Clarity. Szczegóły, podstawy prawne i okres przechowywania
            (12 miesięcy od ostatniej wiadomości) opisuje{" "}
            <A href="/polityka-prywatnosci#sek-3">Polityka Prywatności</A>.
          </li>
          <li>
            Osoby, które nie ukończyły 16 lat, mogą korzystać z czatu za zgodą rodzica lub opiekuna prawnego.
          </li>
          <li>
            Reklamacje dotyczące działania czatu można składać na adres kontakt@kalkmate.pl. Sprzedawca rozpatruje
            je w terminie 14 dni.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Program partnerski", title: "Program", accent: "partnerski",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Uczestnikiem programu partnerskiego („Partnerem”) może być zarejestrowany użytkownik serwisu kalkmate.pl
            z potwierdzonym adresem e-mail. Partner tworzy w panelu klienta jeden własny kod partnerski
            (od 4 do 16 znaków: litery A–Z i cyfry).
          </li>
          <li>
            Kupujący, który poda kod partnerski przy zamówieniu, otrzymuje <B>7% rabatu</B>{" "}
            od ceny produktów. Kodu partnerskiego nie łączy się z innymi kuponami rabatowymi (formularz zamówienia
            przyjmuje jeden kod). Partner nie może użyć własnego kodu.
          </li>
          <li>
            Za każde opłacone zamówienie z kodem Partner otrzymuje prowizję liczoną od wartości produktów po rabacie,
            bez kosztów dostawy. Wysokość prowizji zależy od poziomu Partnera, ustalanego na podstawie liczby sztuk
            sprzedanych z jego kodem przed danym zamówieniem:
            <TierTable
              head={["Poziom", "Sprzedane sztuki", "Prowizja"]}
              rows={[
                ["Start", "0–2", "5%"],
                ["Brąz", "3–9", "7%"],
                ["Srebro", "10–24", "9%"],
                ["Złoto", "25–49", "11%"],
                ["Diament", "od 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Prowizje rozliczane są w złotych; wartość zamówień w EUR przeliczana jest po stałym kursie 4,25 zł za 1 EUR.
            </span>
          </li>
          <li>
            Prowizja staje się dostępna po 30 dniach od opłacenia zamówienia. Prowizja jest cofana w przypadku
            anulowania zamówienia, zwrotu płatności lub sporu dotyczącego płatności — również wtedy, gdy została już
            wymieniona lub wypłacona; saldo Partnera może wówczas stać się ujemne i jest wyrównywane z kolejnych prowizji.
          </li>
          <li>
            Dostępne środki Partner może: (a) wymienić na tokeny AI — od 10 zł, po kursie 1 zł = 65 000 tokenów,
            natychmiast; (b) wypłacić przelewem na rachunek bankowy — od 100 zł, wyłącznie jeśli Partner jest osobą
            pełnoletnią. Wypłata realizowana jest zwykle w ciągu 7 dni roboczych. Przed wypłatą Sprzedawca może
            poprosić o dane niezbędne do rozliczeń podatkowych.
          </li>
          <li>
            Zabronione jest: rozsyłanie spamu, podszywanie się pod KalkMate lub Sprzedawcę, reklamy w wyszukiwarkach
            na hasła zawierające markę KalkMate, polecanie samemu sobie oraz składanie fikcyjnych zamówień. W razie
            naruszeń Sprzedawca może wyłączyć kod partnerski i anulować nienależne prowizje.
          </li>
          <li>
            Sprzedawca może zmienić warunki programu partnerskiego z wyprzedzeniem 14 dni, informując o tym na stronie.
            Zmiany nie dotyczą prowizji naliczonych przed ich wejściem w życie.
          </li>
        </OL>
      ),
    },
    {
      // Kotwica "wypozyczenie" (nie "sek-N") — linki z /wypozyczenie i maili najmu.
      // Najem tylko w Polsce, wiec sekcja jest tylko w wersji polskiej.
      id: "wypozyczenie", eyebrow: "10", short: "Wypożyczenie kalkulatora", title: "Wypożyczenie", accent: "kalkulatora",
      body: (
        <OL>
          <li>
            Sprzedawca (dalej w tym paragrafie: „Wynajmujący”) oddaje w najem kalkulator KalkMate wraz z dostępem
            do funkcji AI na czas najmu. Kalkulator pozostaje własnością Wynajmującego. Najem jest dostępny wyłącznie
            z dostawą do Paczkomatu InPost na terenie Polski i zamawiany przez stronę <A href="/wypozyczenie">kalkmate.pl/wypozyczenie</A>.
          </li>
          <li>
            Najemcą może być wyłącznie osoba pełnoletnia, posiadająca pełną zdolność do czynności prawnych. Najemca może
            udostępnić kalkulator domownikowi (np. dziecku-uczniowi), odpowiadając za niego jak za siebie. Zakazany jest
            podnajem i udostępnianie kalkulatora osobom trzecim w zamian za wynagrodzenie.
          </li>
          <li>
            Okres najmu i opłata wynikają z cennika na stronie zamówienia (7, 30 lub 60 dni). Okres najmu liczony jest
            od dnia odebrania przesyłki z kalkulatorem przez Najemcę i jest wydłużony o 1 dzień na odesłanie
            kalkulatora, nie może być jednak krótszy niż okres liczony od dnia nadania przesyłki przez Wynajmującego,
            wydłużony o 3 dni. Datę końca najmu Najemca otrzymuje e-mailem po odebraniu przesyłki.
          </li>
          <li>
            Opłata za najem oraz zwrotna kaucja w wysokości <B>300 zł</B> płatne są z góry przez Przelewy24, wyłącznie
            BLIK-iem lub przelewem. Kaucja nie stanowi wynagrodzenia Wynajmującego. Kaucja nie jest pobierana, jeżeli
            Najemca przed płatnością pozytywnie przejdzie weryfikację tożsamości (zdjęcie dokumentu i selfie, przez
            dostawcę Didit, za wyraźną zgodą Najemcy), a imię i nazwisko z dokumentu są zgodne z danymi Najemcy i ma on
            ukończone 18 lat. Przy braku kaucji należności, o których mowa w pkt 6, Najemca płaci na zasadach
            określonych w tym punkcie.
          </li>
          <li>
            Po upływie okresu najmu funkcje AI kalkulatora są automatycznie wyłączane; kalkulator działa dalej jako zwykły
            kalkulator. Najemca zobowiązany jest nadać kalkulator najpóźniej w ostatnim dniu najmu <B>wyłącznie przesyłką
            InPost do {RENTAL_RETURN_LOCKER_TEXT}</B>, odbiorca: {RENTAL_RETURN_LOCKER.recipient}, tel.{" "}
            {RENTAL_RETURN_LOCKER.phone}, e-mail {RENTAL_RETURN_LOCKER.email}. Wynajmujący nie odbiera zwrotów
            nadanych w inny sposób ani na inny adres. Kalkulator należy
            zwrócić <B>kompletny</B>: w oryginalnym pudełku, z kablem USB-C, instrukcją obsługi i wszystkimi śrubkami
            obudowy, czysty i zabezpieczony na czas transportu. Koszt odesłania pokrywa Najemca.
          </li>
          <li>
            Wynajmujący może obciążyć Najemcę:
            (a) opłatą <B>{chargeAmount(LATE_CHARGE?.grosze ?? 1000)} za każdy dzień opóźnienia</B> w odesłaniu
            kalkulatora, licząc od {RENTAL_LATE_FROM_DAY}. dnia po końcu najmu;
            (b) opłatami ryczałtowymi za braki w zwróconym komplecie oraz uszkodzenia powstałe z winy Najemcy,
            według poniższego cennika;
            (c) za uszkodzenia nieujęte w cenniku — udokumentowanym kosztem naprawy.
            <RentalChargeTable />
            Zwykłe ślady użytkowania (drobne rysy, lekkie zabrudzenia) nie obciążają Najemcy. Najemca może wykazać,
            że rzeczywisty koszt uzupełnienia braku lub naprawy albo rzeczywista szkoda jest niższa od opłaty
            z cennika — wówczas płaci kwotę niższą. Łączna kwota opłat za braki i uszkodzenia nie przekroczy ceny
            nowego egzemplarza (<B>{formatChargePln(RENTAL_CHARGES_CAP_GROSZE)}</B>). O obciążeniu Wynajmujący
            informuje e-mailem, podając jego podstawę i wysokość oraz załączając zdjęcia. Należności potrąca się
            z kaucji; pozostała część kaucji zwracana jest w terminie 7 dni od otrzymania kalkulatora przez
            Wynajmującego, na rachunek, z którego dokonano płatności. Jeżeli kaucji nie pobrano albo nie wystarcza
            ona na pokrycie należności, Najemca płaci je (lub ich pozostałą część) przez link do płatności
            Przelewy24 przesłany w e-mailu o obciążeniu, w terminie 14 dni od jego otrzymania.
          </li>
          <li>
            Jeżeli kalkulator nie zostanie odesłany w ciągu 30 dni od końca najmu albo zostanie utracony, kaucja przepada
            na poczet jego wartości, a Wynajmujący może dochodzić od Najemcy pozostałej części wartości kalkulatora
            (według ceny sprzedaży nowego egzemplarza na kalkmate.pl), pomniejszonej o przepadłą kaucję.
          </li>
          <li>
            Najemca może otwierać tylną klapkę kalkulatora w celu jego ładowania. Najemca nie może odkręcać śrubek ani rozkręcać obudowy, przerabiać kalkulatora ani wgrywać na niego oprogramowania. W razie naruszenia
            tych zasad lub zwłoki w zwrocie Wynajmujący może zdalnie wyłączyć funkcje AI, a na ekranie kalkulatora może
            wyświetlić się informacja o konieczności zwrotu.
          </li>
          <li>
            Usterkę niezawinioną przez Najemcę Wynajmujący usuwa na swój koszt (naprawa lub wymiana egzemplarza), a okres
            najmu przedłuża o czas, w którym kalkulator nie działał. Usterki należy zgłaszać na kontakt@kalkmate.pl.
          </li>
          <li>
            Najem można przedłużyć przed jego końcem — po zgłoszeniu e-mailem i dopłacie według cennika.
          </li>
          <li>
            Najemca będący konsumentem może odstąpić od umowy najmu w terminie 14 dni od otrzymania kalkulatora bez podania
            przyczyny (§5). Jeżeli przed upływem tego terminu korzystał z kalkulatora, Wynajmujący może potrącić opłatę
            proporcjonalną do liczby dni faktycznego korzystania. Kaucja zwracana jest w całości po zwrocie sprawnego
            i kompletnego kalkulatora (pkt 5).
          </li>
          <li>
            Po zwrocie kalkulator jest przywracany do ustawień fabrycznych: notatki, sprawdziany, historia rozwiązań i powiązanie
            z kontem Najemcy są usuwane z urządzenia. Dane osobowe Najemcy (imię i nazwisko, adres, telefon, e-mail) przetwarzane
            są w celu wykonania umowy najmu i rozliczenia kaucji — zob. <A href="/polityka-prywatnosci">Polityka Prywatności</A>.
          </li>
          <li>
            Obowiązek zwrotu kalkulatora w komplecie i do wskazanego Paczkomatu (pkt 5) oraz cennik opłat (pkt 6) stosuje się do umów najmu
            zawartych od dnia <B>{plDate(RENTAL_CHARGES_SINCE)} r.</B> Najmy zawarte wcześniej rozlicza się według
            regulaminu obowiązującego w dniu zawarcia umowy.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Wiadomości e-mail i newsletter", title: "Wiadomości", accent: "e-mail",
      body: (
        <OL>
          <li>
            W związku z zamówieniem, kontem, wypożyczeniem lub programem partnerskim Sprzedawca wysyła wiadomości
            transakcyjne i serwisowe, w szczególności: potwierdzenie zamówienia i płatności, informacje o wysyłce
            i doręczeniu, faktury, przypomnienia o końcu najmu, wiadomości dotyczące konta oraz ważne informacje
            o produkcie, który Kupujący posiada. Wiadomości te są częścią usługi i nie zawierają reklam.
          </li>
          <li>
            Jeżeli zamówienie opłacane BLIK-iem lub przelewem nie zostanie opłacone, Sprzedawca może wysłać jedno
            przypomnienie z linkiem do dokończenia płatności. Jeżeli płatność kartą (Stripe) zostanie rozpoczęta
            i niedokończona, Sprzedawca może wysłać jedno przypomnienie (nie częściej niż raz na 7 dni na ten sam adres).
            Osobom, które nie wyraziły zgody na otrzymywanie informacji handlowych (pkt 6), przypomnienie jest wysyłane
            bez rabatów i treści reklamowych. Osobom, które taką zgodę wyraziły, przypomnienie może zawierać osobisty kod
            rabatowy na zasadach z §14 pkt 2, a jeżeli kod nie zostanie wykorzystany — jedną dodatkową wiadomość
            o zbliżającym się końcu jego ważności. Z przypomnień można się wypisać linkiem w wiadomości.
          </li>
          <li>
            Po doręczeniu zamówienia Sprzedawca może wysłać jedną prośbę o wystawienie opinii (§12). Z próśb
            o opinię można się wypisać linkiem w wiadomości.
          </li>
          <li>
            Sprzedawca wysyła także automatyczne wiadomości serwisowe związane z zamówieniem, kontem lub usługą, bez treści
            reklamowych, w szczególności: informację o przygotowaniu (pakowaniu) i nadaniu przesyłki, wskazówki dotyczące
            uruchomienia i korzystania z urządzenia po jego doręczeniu, powiadomienie o niskim stanie tokenów AI na koncie,
            wiadomości o karcie podarunkowej (§14 pkt 4) i o nagrodzie w programie „Poleć znajomemu” oraz wiadomości dla
            uczestników programu partnerskiego (§9 — np. podsumowania sprzedaży i przypomnienia o saldzie do wypłaty;
            z podsumowań partner może zrezygnować w panelu).
          </li>
          <li>
            Osoba, która zapisze się formularzem „Powiadom mnie o dostępności”, otrzyma jedną wiadomość, gdy produkt
            ponownie będzie dostępny. Adres e-mail podany w tym formularzu jest wykorzystywany wyłącznie w tym celu
            i usuwany po wysłaniu powiadomienia, a najpóźniej po 180 dniach od zapisu. Zapis nie jest zgodą na newsletter.
          </li>
          <li>
            Newsletter (informacje o nowościach, promocjach i kuponach KalkMate) jest bezpłatną usługą świadczoną drogą
            elektroniczną, wysyłaną wyłącznie osobom, które wyraziły na to odrębną, dobrowolną zgodę — przy rejestracji,
            w formularzu zamówienia, w panelu klienta lub w formularzu zapisu na stronie (zapis potwierdzany linkiem
            wysłanym na podany adres). Brak zgody nie wpływa na możliwość złożenia zamówienia. W ramach newslettera
            Sprzedawca może wysyłać także wiadomości automatyczne o charakterze handlowym, w szczególności serię powitalną
            (do trzech wiadomości w ciągu około 7 dni od zapisu), kampanie sezonowe (np. przed maturą lub początkiem roku
            szkolnego), zaproszenie do programu „Poleć znajomemu” (§14 pkt 3) oraz wiadomości z osobistymi kodami
            rabatowymi (§14 pkt 2).
          </li>
          <li>
            Osoba, która zapisze się do newslettera formularzem z ofertą materiału „30 zadań maturalnych” (plik PDF),
            otrzymuje dostęp do tego materiału po potwierdzeniu zapisu. Materiał jest bezpłatny, a wyrażenie zgody na
            newsletter jest dobrowolne — można pobrać go i w każdej chwili wypisać się z newslettera bez utraty dostępu
            do pobranego pliku. Materiał jest chroniony prawem autorskim i przeznaczony wyłącznie do własnej nauki.
          </li>
          <li>
            Zgodę na newsletter można wycofać w każdej chwili, bez podania przyczyny i bez kosztów — linkiem „wypisz się”
            w każdej wiadomości, w panelu klienta lub pisząc na kontakt@kalkmate.pl. Umowa o świadczenie usługi newslettera
            rozwiązuje się z chwilą wycofania zgody.
          </li>
          <li>
            Do korzystania z wiadomości e-mail potrzebny jest aktywny adres e-mail i program pocztowy lub przeglądarka.
            Reklamacje dotyczące newslettera można składać na kontakt@kalkmate.pl; Sprzedawca rozpatruje je w terminie 14 dni.
            Zasady przetwarzania danych opisuje <A href="/polityka-prywatnosci#sek-3">Polityka Prywatności</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Opinie klientów", title: "Opinie", accent: "klientów",
      body: (
        <OL>
          <li>
            Na stronie publikowane są opinie z dwóch źródeł: (a) opinie zebrane w sklepie kalkmate.pl — formularz opinii
            jest dostępny wyłącznie przez indywidualny link wysłany e-mailem do Kupującego po doręczeniu opłaconego
            zamówienia (link ważny 60 dni, jedna opinia na zamówienie), dzięki czemu Sprzedawca weryfikuje, że autor kupił
            i otrzymał produkt; (b) wcześniejsze opinie klientów zebrane przez Sprzedawcę przed uruchomieniem sklepu
            (formularz opinii i serwis Allegro), publikowane wyłącznie za zgodą ich autorów.
          </li>
          <li>
            Oznaczenie „zweryfikowany zakup” otrzymują wyłącznie opinie ze źródła (a) oraz te opinie ze źródła (b), dla
            których Sprzedawca potwierdził zakup. Opinie bez tego oznaczenia nie zostały zweryfikowane pod kątem zakupu.
            Na zagranicznych wersjach strony treść opinii może być tłumaczeniem maszynowym — jest wtedy oznaczona,
            a oryginał jest dostępny.
          </li>
          <li>
            Opinia ze źródła (a) zawiera ocenę w skali 1–5 gwiazdek, opcjonalną treść (do 1000 znaków) i podpis (do 40 znaków,
            np. imię i inicjał nazwiska). Opinia jest publikowana wyłącznie za zgodą jej autora wyrażoną w formularzu, wraz
            z podpisem, oceną i datą.
          </li>
          <li>
            Sprzedawca nie zmienia treści opinii i nie przyznaje za ich wystawienie rabatów, tokenów ani innych korzyści.
            Sprzedawca może odmówić publikacji lub usunąć opinię, która: nie dotyczy produktu lub zakupu, zawiera treści
            bezprawne, obraźliwe lub wulgarne, dane osobowe innych osób, reklamę lub linki, albo narusza prawa osób trzecich.
          </li>
          <li>
            Zbiorcza ocena produktu (średnia i liczba opinii) jest liczona z opinii ze źródła (a), gdy jest ich co najmniej
            pięć; do tego czasu — z opinii ze źródła (b).
          </li>
          <li>
            Autor może w każdej chwili zażądać usunięcia swojej opinii, pisząc na kontakt@kalkmate.pl.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Treści informacyjne i zasady korzystania", title: "Treści", accent: "informacyjne",
      body: (
        <OL>
          <li>
            Treści publikowane w serwisie, w szczególności wpisy na blogu (kalkmate.pl/blog), strona pomocy i FAQ, mają
            charakter wyłącznie informacyjny i edukacyjny. Sprzedawca dokłada starań, aby były aktualne i poprawne, ale
            nie gwarantuje ich kompletności ani przydatności do określonego celu; w sprawach dotyczących egzaminów
            rozstrzygające są komunikaty Centralnej Komisji Egzaminacyjnej (CKE) i okręgowych komisji egzaminacyjnych.
          </li>
          <li>
            Rozwiązania generowane przez funkcje AI (kalkulator, AI Chat, czat na stronie) są tworzone automatycznie przez
            modele sztucznej inteligencji i mogą zawierać błędy. Służą wsparciu nauki — użytkownik powinien je
            weryfikować. Sprzedawca nie gwarantuje określonych wyników w nauce, na sprawdzianach ani na egzaminach,
            w tym na maturze.
          </li>
          <li>
            <B>KalkMate nie jest dopuszczony do używania na maturze, egzaminach, sprawdzianach ani kartkówkach.</B>{" "}
            Wnoszenie i używanie urządzeń elektronicznych (w tym kalkulatorów z łącznością bezprzewodową i kamerą) podczas
            egzaminu jest zabronione przez przepisy i komunikaty CKE i może skutkować unieważnieniem egzaminu. Urządzenie
            jest przeznaczone do nauki w domu. Odpowiedzialność za użycie urządzenia niezgodnie z zasadami egzaminu lub
            regulaminem szkoły ponosi użytkownik.
          </li>
          <li>
            Treści serwisu (teksty, zdjęcia, grafiki, wpisy na blogu) są chronione prawem autorskim. Można z nich korzystać
            w zakresie dozwolonego użytku, w tym przytaczać fragmenty z podaniem źródła; inne wykorzystanie wymaga zgody
            Sprzedawcy.
          </li>
          <li>
            <B>Aplikacja mobilna KalkMate</B> (iOS i Android) jest bezpłatnym dodatkiem do kalkulatora. Łączy się
            z kalkulatorem przez Bluetooth po sparowaniu kodem z ekranu kalkulatora i pozwala: wysyłać zadania przez
            internet telefonu, gdy kalkulator nie ma Wi-Fi („Internet przez telefon”), zmieniać ustawienia kalkulatora,
            przeglądać historię, notatki i sprawdziany, edytować notatki oraz aktualizować oprogramowanie kalkulatora.
            Do korzystania potrzebny jest telefon z Bluetooth Low Energy, aplikacja pobrana z App Store lub Google Play
            (obowiązują też warunki tych sklepów) oraz kalkulator z oprogramowaniem obsługującym Bluetooth. Kalkulator
            działa w pełni bez aplikacji (przez Wi-Fi); Sprzedawca może rozwijać i zmieniać funkcje aplikacji.
          </li>
          <li>
            Przy „Internecie przez telefon” aplikacja przekazuje wyłącznie zaszyfrowane dane między kalkulatorem
            a serwerem KalkMate, bez wglądu w ich treść (zasady przetwarzania danych — polityka prywatności, pkt 3.21).
            Funkcje AI działają na tych samych zasadach co przez Wi-Fi (w tym rozliczenie tokenów AI z konta). Dane
            są przesyłane przez połączenie internetowe telefonu — ewentualne opłaty operatora za transmisję danych ponosi
            użytkownik zgodnie ze swoją taryfą (zadanie ze zdjęciem to zwykle kilkaset KB, aktualizacja oprogramowania —
            kilka MB).
          </li>
          <li>
            Aktualizację oprogramowania przez telefon trzeba zawsze potwierdzić na kalkulatorze; kalkulator instaluje
            wyłącznie oprogramowanie podpisane przez Sprzedawcę, a przed instalacją sprawdza poziom baterii. Jeżeli
            w ustawieniach kalkulatora wybierzesz kanał aktualizacji „beta”, otrzymasz wersje testowe, które mogą
            zawierać błędy; w każdej chwili możesz wrócić do kanału stabilnego.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "14", short: "Kody rabatowe, polecenia i karty podarunkowe", title: "Kody rabatowe", accent: "i karty podarunkowe",
      body: (
        <OL>
          <li>
            <B>Kody rabatowe — zasady ogólne.</B> Kod rabatowy wpisuje się w formularzu zamówienia przed płatnością.
            Do jednego zamówienia można użyć jednego kodu (kodu rabatowego, kodu partnera, kodu polecającego albo karty
            podarunkowej). Rabat dotyczy ceny produktów, nie kosztów dostawy. Kodu nie można wymienić na gotówkę ani
            inne świadczenie; warunki konkretnego kodu (wysokość rabatu, termin ważności, liczba użyć, ewentualne
            przypisanie do adresu e-mail) są podane w wiadomości lub komunikacie, w którym kod udostępniono. Rabat zostaje
            naliczony, jeżeli kod jest ważny w chwili rozpoczęcia płatności.
          </li>
          <li>
            <B>Osobiste kody w wiadomościach.</B> Osobiste kody rabatowe (np. w przypomnieniu o niedokończonej płatności
            — §11 pkt 2, w serii powitalnej newslettera — §11 pkt 6) Sprzedawca wysyła wyłącznie osobom, które wyraziły
            zgodę na otrzymywanie informacji handlowych drogą elektroniczną. Kod w przypomnieniu o niedokończonej płatności
            obniża cenę o 5%, jest ważny 4 dni od wysłania (dokładna data i godzina końca ważności są podane
            w wiadomości), jednorazowy i <B>przypisany do adresu e-mail</B>, na który został wysłany — działa wyłącznie
            przy zamówieniu składanym na ten adres. Na jeden adres e-mail Sprzedawca wysyła nie więcej niż jeden taki
            kod w ciągu 30 dni. Otrzymanie kodu nie jest gwarantowane i nie przysługuje roszczenie o jego wydanie.
          </li>
          <li>
            <B>Program „Poleć znajomemu”.</B> Klient, który ma konto w serwisie i opłacone zamówienie, otrzymuje osobisty kod
            polecający (widoczny w panelu klienta; zaproszenie e-mailem — tylko przy zgodzie na informacje handlowe).
            Osoba polecona, która wpisze kod lub wejdzie z linku polecającego, otrzymuje rabat 5% na swój pierwszy zakup
            w sklepie. Polecający otrzymuje nagrodę w postaci 500 000 tokenów AI dopisanych do salda konta, jeżeli
            zamówienie osoby poleconej zostało opłacone i minęło 14 dni od jego opłacenia, a zamówienie w tym czasie nie
            zostało anulowane ani zwrócone (w tym w drodze odstąpienia od umowy lub reklamacji). Nagroda nie przysługuje
            za polecenie samego siebie (zamówienie z konta lub na adres e-mail polecającego) ani gdy osoba polecona kupowała już
            wcześniej. Tokeny nie podlegają wymianie na gotówkę. Program „Poleć znajomemu” jest odrębny od programu
            partnerskiego (§9).
          </li>
          <li>
            <B>Karty podarunkowe.</B> Kartę podarunkową można kupić na stronie kalkmate.pl/karta-podarunkowa na wybraną
            kwotę (od 50 zł do 2000 zł), płatną w złotych. Kupujący wskazuje imię i adres e-mail obdarowanego, opcjonalną
            dedykację oraz dzień wysyłki (najpóźniej 365 dni od zakupu). Po zaksięgowaniu płatności kupujący otrzymuje
            potwierdzenie z kodem karty, a obdarowany — wiadomość z kodem w wybranym dniu (około godz. 9:00 czasu
            polskiego). Karta jest ważna 12 miesięcy od dnia wysyłki do obdarowanego (data podana w wiadomości),
            jednorazowa i służy do zapłaty za zamówienie w sklepie kalkmate.pl w złotych. Jeżeli wartość karty przekracza
            cenę zamówienia, nadwyżka przepada (do zapłaty pozostaje symboliczna kwota minimalna operatora płatności, 2 zł).
            Karty nie można wymienić na gotówkę, a niewykorzystana wartość nie podlega zwrotowi po upływie ważności.
            Kupujący będący konsumentem może odstąpić od umowy zakupu karty w terminie 14 dni od zakupu, jeżeli karta
            nie została wykorzystana — Sprzedawca zwraca wtedy zapłaconą kwotę i unieważnia kartę. Kupujący odpowiada za
            poprawność adresu e-mail obdarowanego.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "15", short: "Postanowienia końcowe", title: "Postanowienia", accent: "końcowe",
      body: (
        <OL>
          <li>W sprawach nieuregulowanych niniejszym regulaminem stosuje się przepisy Kodeksu Cywilnego, ustawy o prawach konsumenta oraz ustawy o świadczeniu usług drogą elektroniczną.</li>
          <li>
            Sprzedawca może zmienić regulamin z ważnych przyczyn (np. zmiana przepisów, zmiana sposobu płatności lub
            dostawy, wprowadzenie nowych usług). Zmiany wchodzą w życie z dniem publikacji na stronie, a użytkowników
            z kontem lub korzystających z usług ciągłych (np. newsletter) Sprzedawca informuje o nich e-mailem. Do umów
            zawartych przed wejściem zmian w życie stosuje się regulamin w brzmieniu z dnia zawarcia umowy.
          </li>
          <li>
            Spory z przedsiębiorcami rozstrzyga sąd właściwy dla siedziby Sprzedawcy. Spory z konsumentami rozstrzyga sąd
            właściwy według przepisów ogólnych. Konsument może skorzystać z pozasądowych sposobów rozpatrywania reklamacji
            i dochodzenia roszczeń, np. z pomocy miejskiego lub powiatowego rzecznika konsumentów lub wojewódzkiego
            inspektoratu Inspekcji Handlowej.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "16", short: "Historia zmian", title: "Historia", accent: "zmian",
      body: (
        <>
          <P>Wersja regulaminu z dnia 21 grudnia 2026 r. Poprzednie zmiany:</P>
          <OL>
            <li><B>2026-12-21</B> — §13 aplikacja mobilna KalkMate (Bluetooth, „Internet przez telefon”, aktualizacje przez telefon, kanał beta).</li>
            <li><B>2026-12-19</B> — §11 wiadomości automatyczne (serwisowe i marketingowe), przypomnienie o niedokończonej płatności z kodem rabatowym dla osób ze zgodą, „Powiadom mnie o dostępności”, materiał „30 zadań maturalnych”; nowy §14 (kody rabatowe, program „Poleć znajomemu”, karty podarunkowe); dotychczasowe §14–15 to teraz §15–16.</li>
            <li><B>2026-12-14</B> — §3 płatności Stripe/Klarna i anulowanie nieopłaconych zamówień; §4 wysyłka zagraniczna i odprawa celna; §7 aktualizacja zasad ochrony danych; nowe §11 (wiadomości e-mail i newsletter), §12 (opinie klientów), §13 (treści informacyjne, blog, zakaz używania na egzaminach); §14 zasady zmian regulaminu i właściwość sądu dla konsumentów.</li>
            <li><B>2026-12-09</B> — §10 wypożyczenie: zwrot w komplecie, cennik opłat za braki i uszkodzenia.</li>
            <li><B>2026-10-28</B> — §9 program partnerski.</li>
            <li><B>2026-01-01</B> — pierwsza wersja regulaminu.</li>
          </OL>
          <P>
            Wcześniejsze wersje regulaminu Sprzedawca udostępnia na żądanie (kontakt@kalkmate.pl).
          </P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Dziękujemy za zaufanie i zakup KalkMate. W razie pytań dotyczących zamówienia,
      zwrotu lub reklamacji — jesteśmy pod ręką pod adresem kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "Obowiązuje od · 2026-12-21 · wersja 2026-12-21 (§13 aplikacja mobilna KalkMate; historia zmian w §16)",
  otherDocLabel: "→ Polityka prywatności",
  homeLabel: "← Strona główna",
};

export default doc;

