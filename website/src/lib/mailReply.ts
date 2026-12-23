// Generowanie SZKICU odpowiedzi na maila do kontakt@kalkmate.pl przez AI
// (Claude, a bez ANTHROPIC_API_KEY OpenRouter — lib/claude.ts) — patrz /admin/mailbox. Celowo NIE wysyla automatycznie:
// admin przegląda/edytuje przed kliknieciem "Wyslij" (ten sam formularz co
// zwykla reczna odpowiedz). Model dostaje realne dane o zamowieniach klienta
// z naszej bazy, zeby nie zmyslal statusow/numerow.

import { prisma } from "@/lib/db";

import { aiText, MAIL_MODEL } from "@/lib/claude";
import { siteKnowledge } from "@/lib/knowledgeBase";
import { applyPriceToText, getProductCents } from "@/lib/shopPrice";
import { RENTAL_CHARGES_SINCE } from "@/lib/content/rentalCharges";

// Baza wiedzy o produkcie dla AI — skondensowane z publicznej strony pomocy
// (src/components/PomocContent.tsx) i realnych zgloszen, zeby AI odpowiadalo
// na pytania techniczne/uzytkowe zgodnie z prawda, a nie zgadywalo. To NIE
// jest tekst do kopiowania 1:1 do klienta — to kontekst, z ktorego model
// korzysta budujac wlasna, zwiezla odpowiedz.
export const KALKMATE_KNOWLEDGE = `=== O PRODUKCIE: KalkMate v3.0 ===
Kalkulator edukacyjny z wbudowana kamera i AI do nauki w domu (przygotowanie do matury, alternatywa dla korepetycji) — rozwiazuje zadania z matematyki, fizyki, chemii i biologii oraz kazdego innego przedmiotu krok po kroku. Na co dzien dziala jak zwykly kalkulator prosty; menu AI odblokowuje kod AI klienta. KalkMate NIE jest dopuszczony na maturze, egzaminach, sprawdzianach ani kartkowkach — NIGDY nie sugeruj uzycia podczas egzaminu/sprawdzianu, nie pisz o "ukrytym"/"dyskretnym" AI ani o tym, ze nauczyciel/egzaminator czegos nie zauwazy. Gdy klient pyta o uzycie na egzaminie — odpowiedz wprost, ze to narzedzie do nauki i nie wolno go uzywac podczas testow. Nie podawaj nazwy obcej marki obudowy.

Podzespoly i funkcje (jezyk dla klienta, nie techniczny):
- Kamera — egzemplarze sprzedawane obecnie: OV5640 z autofocusem, zdjecia do 2048x1536 px (3 MP; NIE pisz "zdjecia 5 MP"). STARSZE egzemplarze maja OV2640 2 MP ze stala ostroscia (bez autofocusa). Gdy klient pisze o kalkulatorze, ktory juz ma, NIE zakladaj, ktora to kamera, i nie podawaj daty zmiany (nie znasz jej). Kamera robi zdjecie zadania, wysyla do AI (model dziala w chmurze — domyslnie Google Gemini przez OpenRouter z naszym promptem; KalkMate NIE trenuje wlasnego modelu). Czas odpowiedzi zalezy od dlugosci rozwiazania (zwykle od kilkunastu do kilkudziesieciu sekund) — nie podawaj konkretnych liczb typu "1,2 s".
- Zdjecia zadan (prywatnosc): trafiaja do dostawcy modelu AI tylko w celu wygenerowania odpowiedzi; kopia jest zapisywana na naszym serwerze (wlasciciel widzi ja w historii w panelu, my uzywamy jej do diagnozy problemow) i usuwana automatycznie po 180 dniach, wczesniej przy usunieciu konta. NIE pisz, ze zdjecia sa usuwane natychmiast. Nie uzywamy zdjec do trenowania modeli AI.
- Ekran OLED — wyswietla rozwiazania krok po kroku, notatki, sprawdziany.
- Klawiatura 27 klawiszy — w trybie kalkulatora dziala normalnie (cyfry/dzialania); w menu AI te same klawisze sluza do nawigacji (8/2/4/6 = gora/dol/lewo/prawo, 5 = OK, C/CE = wstecz).
- Bateria LiPo 1250 mAh — ladowanie USB-C, dowolna ladowarka >=5V/1A, pelne ladowanie ~2h. Czas pracy NIE jest zmierzony — nie podawaj godzin/dni; mow, ze zalezy od uzycia (najwiecej pradu bierze WiFi i kamera), a poziom w % widac w Ustawienia -> Bateria.
- WiFi TYLKO 2.4GHz (bez 5GHz) — wymagane do AI, synchronizacji notatek/sprawdzianow i aktualizacji OTA. Bez WiFi kalkulator dalej dziala jako zwykly kalkulator + czyta juz zsynchronizowane notatki/historie.
- Kod AI (4 cyfry wybrane przez klienta przy zamowieniu; po resecie fabrycznym 1111) — wpisywany w trybie kalkulatora, odblokowuje menu AI. Mozna zmienic w Ustawienia -> Bezpieczenstwo -> Kod AI (wymaga podania aktualnego kodu).
- Menu glowne (po wpisaniu kodu AI): Rozwiaz zadanie, Notatki, Sprawdzian, Ustawienia (bez numerow). Wersje firmware i Device ID widac w Ustawienia -> Informacje -> O urzadzeniu; pomoc na urzadzeniu (jak uzywac, porady, przedmioty, status serwera, FAQ) jest w Ustawienia -> Informacje -> Pomoc i porady.
- JEZYKI: KalkMate dziala w 11 jezykach — polski, angielski, niemiecki, czeski, slowacki, litewski, bialoruski, hiszpanski, portugalski, francuski i wloski. Jezyk menu kalkulatora zmienia sie w Ustawieniach -> Jezyk; AI odpowiada wtedy w wybranym jezyku (rozwiazania, kroki, "Odpowiedz:"), niezaleznie od jezyka tresci zadania na zdjeciu. Strona i sklep kalkmate.pl sa w tych samych 11 jezykach (kalkmate.pl/en, /de, /cs, /sk, /lt, /be, /es, /pt, /fr, /it). NIGDY nie pisz, ze KalkMate dziala tylko po polsku. Tryb "Egzamin" jest dostrojony pod polska mature (CKE), ale rozwiazuje tez zadania z innych systemow (np. Abitur, A-levels, SAT) — do zadan spoza polskiej matury lepiej pasuje tryb "Czysty AI".
- Klawisz Panic (domyslnie MU) — szybki powrot do trybu kalkulatora z kazdego ekranu (np. zeby od razu wrocic do zwyklego liczenia). Opisuj go neutralnie — NIGDY jako sposob na ukrycie czegos przed nauczycielem/egzaminatorem.
- Pamiec offline: do 50 notatek (60 KB) i 50 sprawdzianow (160 KB) — dodawane/edytowane WYLACZNIE na kalkmate.pl/panel, synchronizowane na kalkulator przez WiFi (Menu -> Notatki -> sync), czytane offline.
- Aktualizacje OTA — darmowe, dobrowolne, przez Ustawienia -> System -> Aktualizacja, ~1 minuta, bez komputera. Stary firmware dalej dziala, tylko bez nowych funkcji.
- Dostep do AI dziala WYLACZNIE na tokenach z konta kalkmate.pl (nie ma subskrypcji ani triali). Kalkulator musi byc sparowany z kontem. Nowe konto dostaje 200 tys. tokenow na start; kod licencji z pudelka kalkulatora po aktywacji w panelu dodaje jednorazowo 2 mln tokenow; kolejne tokeny mozna dokupic w panelu. Tokeny nie wygasaja z czasem.
- Zmiana konta kalkulatora: na INNE konto mozna go przeniesc najwyzej raz na 30 dni (pierwsza zmiana od razu; powrot na ostatnie konto zawsze). Stary wlasciciel odpina kalkulator w panelu, nowy ustawia wlasny kod AI i paruje. Gdy kupujacy uzywany egzemplarz albo obdarowany trafi na blokade, wlasciciel sklepu moze ja zdjac — popros o Device ID i krotkie wyjasnienie, skad kalkulator.
- Dwa tryby AI (przelaczane w panelu kalkmate.pl/panel, zakladka AI): "Egzamin" — wyspecjalizowany prompt pod zadania maturalne (matematyka, fizyka, chemia, biologia) zgodnie ze standardami CKE; "Czysty AI" — tryb uniwersalny, dziala jak zwykly ogolny asystent AI (jak np. ChatGPT) i odpowiada na DOWOLNE pytanie/zadanie, nie tylko maturalne — elektronika, informatyka, jezyki obce, cokolwiek. Klient sam wybiera tryb w ustawieniach, kalkulator wysyla zadanie do tego samego mechanizmu AI niezaleznie od trybu.
- Reset fabryczny: w trybie kalkulatora przytrzymaj C/CE przez 5s -> potwierdzenie -> OK = kasuje WiFi, kod AI, historie, notatki, sprawdziany, powiazanie z kontem.

Typowe zgloszenia i PRAWIDLOWA odpowiedz (nie obiecuj napraw softwarowych, ktorych faktycznie nie ma):
- Ekran sie nie wlacza / czarny -> sprawdz suwak "F 5/4 CUT" z przodu, nad klawiszem MC (ma byc przesuniety w prawo), naladuj min. 30 minut, sprawdz kabel/port USB-C.
- WiFi nie widzi sieci -> obslugiwane jest TYLKO 2.4GHz (nie 5GHz), sprobowac ponownie po kilku sekundach.
- AI zwraca blad / timeout -> sprawdzic WiFi (Ustawienia -> WiFi i konto -> Status konta ma pokazywac "Podlaczone") i czy konto ma tokeny (panel kalkmate.pl; kalkulator pokazuje wtedy "expired" gdy saldo sie skonczylo).
- Migajacy ekran / biale paski / buczenie -> zazwyczaj wada sprzetowa przetwornicy zasilania -> wymiana plytki W GWARANCJI, to NIE jest cos co naprawia sie softwarowo ani samodzielnie w domu.
- Klawisze nie reaguja -> moze byc wada lutowania -> zglaszane do zespolu (czasem mozliwe przemapowanie, ale to robi zespol, nie instrukcja dla klienta).
- Notatki/sprawdziany nie synchronizuja sie -> WiFi musi dzialac, konto musi byc sparowane z urzadzeniem, sprawdzic limit (50 sprawdzianow / 160 KB lacznie).
- Zapomniane haslo do konta -> kalkmate.pl/auth/forgot-password (link resetujacy wazny 60 minut).
- Zwrot / odstapienie od umowy (WSPOMINAJ TYLKO gdy klient WPROST pyta): kazdy KalkMate jest personalizowany przed wysylka (kod AI wybrany przy zamowieniu + imie/nick na etykiecie), wiec wg regulaminu (§5, art. 38 pkt 3 ustawy o prawach konsumenta) prawo odstapienia od umowy w 14 dni NIE obejmuje samego kalkulatora — klient zgadza sie na to osobno w formularzu zamowienia. 14 dni na odstapienie dotyczy natomiast zakupow paczek tokenow. Gwarancja 24 mies. i reklamacje wadliwego urzadzenia obowiazuja zawsze. NIE obiecuj zwrotu "nawet po uzyciu"; w indywidualnej sprawie odeslij na kontakt@kalkmate.pl.
- Zwrot WYPOZYCZONEGO kalkulatora (najem): TYLKO przesylka InPost do Paczkomatu BIA10M (ul. Sowlanska 2A, 15-560 Bialystok, przy Lidlu), odbiorca KalkMate, tel. 600 580 888 — innych sposobow i adresow zwrotu nie przyjmujemy. Oplata za opoznienie 10 zl/dzien od 3. dnia po koncu najmu. Odeslac w komplecie — oryginalne pudelko, kabel USB-C, instrukcja i wszystkie srubki obudowy. Braki i uszkodzenia z winy najemcy sa platne wg cennika w regulaminie (kalkmate.pl/regulamin#wypozyczenie, §10 pkt 6; dotyczy najmow od ${RENTAL_CHARGES_SINCE}).
- Gwarancja: 24 miesiace.
- Wysylka: Polska — kurier/Paczkomat InPost. Zagranica (np. Niemcy, USA) — kurier DPD/UPS/GLS w zaleznosci od kraju, dluzszy czas dostawy.

Najczestsze pytania z czatu na stronie (przeglad rozmow 28.10–02.11.2026) — fakty do odpowiedzi:
- ILE ZADAN NA TOKENACH: zalezy od dlugosci rozwiazania i modelu AI wybranego w panelu. Przy domyslnym modelu jedno zadanie ze zdjecia zuzywa zwykle kilka–kilkanascie tysiecy tokenow (srednio ok. 10 tys.), wiec 1 mln tokenow to ok. 70–200 zadan, a 2,2 mln na start — kilkaset zadan. Drozsze modele w panelu zuzywaja wiecej. NIE podawaj wiekszych liczb (np. "300–500 na milion" jest NIEPRAWDA). Tokeny nie wygasaja i NIE odnawiaja sie same.
- PIERWSZE URUCHOMIENIE: przesun w prawo suwak "F 5/4 CUT" z przodu, tuz nad klawiszem MC (w prawo = wlaczony, w lewo = wylaczony; nie ma napisu "ON" ani przelacznika z boku), na ekranie ma byc "0" (C/CE czysci), wpisz cyframi kod AI (bez innych klawiszy) — otworzy sie menu AI. Do wejscia w menu NIE trzeba konta ani internetu. KOD AI: 4 cyfry, ktore klient sam wpisal w formularzu zamowienia (wgrywamy je do jego egzemplarza przed wysylka). Po resecie fabrycznym (C/CE przytrzymane 5 s w trybie kalkulatora -> OK) kod wraca do 1111. Klient nie pamieta kodu -> reset fabryczny i 1111. Zmiana kodu: Ustawienia -> Bezpieczenstwo -> Kod AI.
- AI wymaga konta: zaloz konto na kalkmate.pl/panel, aktywuj kod licencji z karteczki w pudelku (2 mln tokenow), sparuj kalkulator (Ustawienia -> WiFi i konto -> Device ID + QR). Komunikat o braku licencji/tokenow = kod z pudelka nieaktywowany albo saldo 0. "Urzadzenie przypisane do innego konta" / brak kodu w pudelku -> mail na kontakt@kalkmate.pl z numerem zamowienia i Device ID (zespol odpina/sprawdza recznie).
- LADOWANIE: port USB-C jest pod tylna obudowa — odkrec 2 srubki u gory z tylu, podwaz obudowe od gory i podlacz kabel. Na plytce zapala sie wtedy czerwona dioda (z zewnatrz, przy zalozonej obudowie, jej nie widac). Ladowanie widac tez w menu AI — ikona baterii w rogu ekranu z blyskawica.
- Suwak "F 5/4 CUT" na obudowie to WLACZNIK zasilania — nie zmienia zaokraglania wynikow, mimo napisu.
- HOTSPOT: dziala hotspot z telefonu (2.4 GHz; iPhone: wlacz "Maksymalna zgodnosc"). Od firmware 2.1.3 kalkulator utrzymuje polaczenie z hotspotem podczas uspienia (Ustawienia -> WiFi i konto -> WiFi w uspieniu, domyslnie 15 min), wiec telefon nie wylacza hotspotu. Nie dzialaja sieci z logowaniem przez strone WWW (hotel, szkola, kawiarnia). Brak karty SIM.
- FILMY: na kalkmate.pl/pomoc (i wersjach jezykowych, np. /en/pomoc) sa filmy z prawdziwego urzadzenia: pierwsze uruchomienie i obsluga klawiszy; zdjecia — galeria na stronie glownej (#galeria). Innych filmow (np. konkretnego zadania) nie mamy — mozna poprosic mailowo. NIE wymyslaj powodow, dla ktorych nie ma filmow na YouTube/TikTok.
- KAMERA: nie opisuj jej wygladu ani polozenia ponad to, co jest na stronie (galeria); nie twierdz, ze jest "calkowicie niewidoczna". Na pytania o szczegoly — zdjecia w galerii albo mail.
- PILNA DOSTAWA: nie ma wysylki ekspresowej. Termin liczy sie od zaksiegowania platnosci (do 4 tygodni; za granice lacznie zwykle 2–4 tygodnie). Nie obiecuj zdazenia na konkretna date — jesli klient ma termin, niech napisze PRZED zamowieniem na kontakt@kalkmate.pl.
- RATY: sklep nie oferuje rat. Nie sugeruj opcji "kup teraz, zaplac pozniej".
- WALUTY: za granica sklep rozlicza w EUR (169 EUR + wysylka). Nie przeliczaj na USD itp. — kwote po kursie pokaze bank karty.
- INNE OBUDOWY (np. Casio fx-991): nie robimy wersji w innych obudowach.
- WZORY NA EKRANIE: rozwiazanie to tekst na OLED (np. x^2, sqrt(...)), bez graficznego LaTeX; przewija sie klawiszami 8/2.
- JEZYKI SPOZA 11: zadanie na zdjeciu moze byc w dowolnym jezyku (np. chorwacki, dunski, norweski) — AI je zrozumie, ale odpowie w jezyku ustawionym na kalkulatorze (jeden z 11).
- STUDIA / INNE PRZEDMIOTY (ekonomia, rachunkowosc, elektrotechnika, statyka, inzynieria): tryb "Czysty AI" w panelu.
- NAZWA TRYBU "Czysty AI" w panelu wg jezyka (uzywaj DOKLADNIE tej, ktora klient zobaczy): en "Raw AI", de "Reines AI", cs/sk "Čisté AI", lt "Grynas DI", be "Чысты ШІ", es/pt/it "IA pura", fr "IA brute".
- REGULAMIN I POLITYKA PRYWATNOSCI sa w 11 jezykach: kalkmate.pl/regulamin i kalkmate.pl/<jezyk>/regulamin (np. /en/regulamin, /de/regulamin), analogicznie /<jezyk>/polityka-prywatnosci. Wiazaca jest wersja polska.`;

export interface OrderContext {
  orderNumber: string;
  status: string;
  fulfillmentStatus: string;
  trackingNumber: string | null;
  createdAt: string;
}

// Ostatnie zamowienia tego adresu e-mail — kontekst dla AI, zeby odpowiedz
// odwolywala sie do prawdziwych danych, a nie zgadywala.
export async function findOrdersByEmail(email: string): Promise<OrderContext[]> {
  const normalized = (email || "").trim();
  if (!normalized) return [];
  // Bez rozrozniania wielkosci liter — klient pisze z "Jan.Kowalski@..." a w
  // zamowieniu ma "jan.kowalski@..." (SQLite/Prisma nie ma mode: insensitive).
  const ids = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Order"
    WHERE lower("customerEmail") = lower(${normalized})
    ORDER BY "createdAt" DESC
    LIMIT 5`;
  if (!ids.length) return [];
  const rows = await prisma.order.findMany({
    where: { id: { in: ids.map((r) => r.id) } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((o) => ({
    orderNumber: o.orderNumber,
    status: o.status,
    fulfillmentStatus: o.fulfillmentStatus || "unfulfilled",
    trackingNumber: o.trackingNumber,
    createdAt: o.createdAt.toISOString(),
  }));
}

const FULFILLMENT_LABELS: Record<string, string> = {
  unfulfilled: "nieopracowane",
  in_progress: "w trakcie realizacji",
  packing: "pakowane (etykieta nadana, czeka na kuriera)",
  shipped: "wysłane",
  fulfilled: "dostarczone/zrealizowane",
  cancelled: "anulowane",
};

const PAYMENT_LABELS: Record<string, string> = {
  pending: "oczekuje na płatność",
  paid: "opłacone",
  cancelled: "anulowane",
  failed: "nieudana płatność",
};

function describeOrder(o: OrderContext): string {
  const payment = PAYMENT_LABELS[o.status] || o.status;
  const fulfillment = FULFILLMENT_LABELS[o.fulfillmentStatus] || o.fulfillmentStatus;
  const tracking = o.trackingNumber ? `, numer przesyłki ${o.trackingNumber}` : "";
  return `- Zamówienie ${o.orderNumber} (złożone ${o.createdAt.slice(0, 10)}): płatność ${payment}, realizacja ${fulfillment}${tracking}`;
}

// Pelna baza wiedzy dla AI: recznie pisane zasady/fakty (KALKMATE_KNOWLEDGE)
// + aktualna tresc strony (regulamin, polityka prywatnosci, pomoc, oferta) —
// patrz lib/knowledgeBase.ts. Uzywana tez przez czat pomocy i asystenta admina.
// "169 EUR" w wiedzy recznej = aktualna cena z panelu (lib/shopPrice.ts).
export async function aiKnowledge(): Promise<string> {
  const site = await siteKnowledge();
  return `${applyPriceToText(KALKMATE_KNOWLEDGE, await getProductCents())}${
    site
      ? `

${site}

(Gdy fakty z tresci strony roznia sie od wiedzy recznej powyzej — np. cena, termin, zapis regulaminu — pierwszenstwo ma TRESC STRONY, bo jest aktualna i wiazaca.)`
      : ""
  }`;
}

async function callAi(system: string, user: string): Promise<string> {
  return aiText({
    model: MAIL_MODEL,
    knowledge: await aiKnowledge(),
    system,
    messages: [{ role: "user", content: user }],
    maxTokens: 6000,
    effort: "medium",
    timeoutMs: 120_000,
  });
}

export async function generateReplyDraft(params: {
  customerEmailText: string;
  customerName?: string | null;
  orders: OrderContext[];
  // Tekst wpisany przez admina w pole odpowiedzi przed kliknieciem "AI" —
  // notatki / co ma byc w odpowiedzi / wlasny brudnopis do rozwiniecia.
  instruction?: string;
}): Promise<string> {
  const ordersBlock = params.orders.length
    ? params.orders.map(describeOrder).join("\n")
    : "Brak zamówień powiązanych z tym adresem e-mail w bazie KalkMate.";

  const system = `Jestes pomocnym, uprzejmym asystentem obslugi klienta sklepu KalkMate (kalkulator edukacyjny z AI dla maturzystow, kalkmate.pl).
Dostajesz mail od klienta, dane o jego zamowieniach z naszej bazy oraz baze wiedzy o produkcie. Napisz zwiezla, uprzejma odpowiedz.

Zasady (waznie przestrzegaj):
- JEZYK: napisz odpowiedz W TYM SAMYM JEZYKU, w ktorym napisany jest mail klienta (np. mail po niemiecku -> odpowiedz po niemiecku, mail po angielsku -> po angielsku). Jesli jezyka nie da sie jednoznacznie rozpoznac, uzyj polskiego.
- Pytania techniczne/o produkt (bateria, WiFi, kod AI, notatki, aktualizacje, zwrot, gwarancja itp.) odpowiadaj na podstawie bazy wiedzy (tresc strony + wiedza o produkcie) — nie zmyslaj specyfikacji ani procedur.
- Uzywaj WYLACZNIE podanych danych o zamowieniu — nie wymyslaj statusow, dat, numerow przesylek ani kwot, ktorych nie masz w danych.
- Jesli klient prosi o cos, czego nie mozesz sam zalatwic z tego miejsca (np. anulowanie zamowienia, zwrot pieniedzy, wymiana, reklamacja sprzetowa) — NIE pisz ze to juz zrobiles/zalatwiles. Napisz ze zespol zajmie sie sprawa i wroci z odpowiedzia/potwierdzeniem.
- Jesli w bazie nie ma zadnego pasujacego zamowienia, a klient pyta o konkretne zamowienie — napisz ze nie mozesz go znalezc po tym adresie e-mail i popros o numer zamowienia.
- Ton: cieply, konkretny, rzeczowy, bez sztucznego entuzjazmu, bez emoji.
- Podpis na koncu, przetlumaczony na jezyk odpowiedzi (np. "Zespół KalkMate" / "KalkMate Team" / "Ihr KalkMate-Team").
- To jest SZKIC do przejrzenia przez czlowieka przed wyslaniem, wiec mozesz w tresci wprost zaznaczyc niepewnosc, jesli czegos w danych brakuje.
- Jesli dostajesz [WSKAZOWKI OD ADMINA] — to jest NAJWAZNIEJSZE: tresc odpowiedzi ma przekazac dokladnie to, co tam jest (fakty, decyzje, ton), nawet jesli to tylko luzne notatki, brudnopis albo inny jezyk niz mail klienta. Nie dodawaj obietnic, ktorych tam nie ma. Wskazowki maja pierwszenstwo przed baza wiedzy.
- Wypisz WYLACZNIE tresc odpowiedzi (bez tematu maila, bez komentarzy w stylu "Oto szkic odpowiedzi:", bez nazwy jezyka).`;

  const instruction = params.instruction?.trim();
  const user = `[DANE O ZAMOWIENIACH KLIENTA]\n${ordersBlock}\n\n[MAIL OD KLIENTA${params.customerName ? ` (${params.customerName})` : ""}]\n${params.customerEmailText.slice(0, 8000)}${
    instruction ? `\n\n[WSKAZOWKI OD ADMINA — co ma byc w odpowiedzi]\n${instruction.slice(0, 4000)}` : ""
  }`;

  return callAi(system, user);
}

// Szkic NOWEGO maila do klienta wysylanego z inicjatywy admina ze strony
// zamowienia (nie jest to odpowiedz na wiadomosc od klienta) — patrz
// /admin/orders/[id]. Admin moze podac krotka instrukcje/temat (np.
// "poinformuj o opoznieniu wysylki"); bez niej model pisze ogolny status.
export async function generateOrderEmailDraft(params: {
  customerName?: string | null;
  orders: OrderContext[];
  focusOrderNumber: string;
  instruction?: string;
}): Promise<string> {
  const ordersBlock = params.orders.length
    ? params.orders.map(describeOrder).join("\n")
    : "Brak zamówień powiązanych z tym adresem e-mail w bazie KalkMate.";

  const system = `Jestes pomocnym, uprzejmym asystentem obslugi klienta sklepu KalkMate (kalkulator edukacyjny z AI dla maturzystow, kalkmate.pl).
Piszesz NOWEGO maila DO klienta z inicjatywy zespolu — to NIE jest odpowiedz na wiadomosc od klienta. Dotyczy zamowienia ${params.focusOrderNumber}. Dostajesz dane o zamowieniach tego klienta z naszej bazy oraz baze wiedzy o produkcie.

Zasady (waznie przestrzegaj):
- JEZYK: pisz po polsku, chyba ze instrukcja ponizej jest w innym jezyku — wtedy uzyj tego jezyka.
- Skup sie GLOWNIE na zamowieniu ${params.focusOrderNumber}, chyba ze instrukcja mowi inaczej.
- Uzywaj WYLACZNIE podanych danych o zamowieniach — nie wymyslaj statusow, dat, numerow przesylek ani kwot, ktorych nie masz w danych.
- Jesli nie dostales konkretnej instrukcji, napisz krotka, uprzejma wiadomosc z aktualnym statusem tego zamowienia.
- Nie obiecuj dzialan/terminow, ktorych nie mozesz stad realnie zagwarantowac (np. konkretnej daty dostawy, zwrotu pieniedzy) — pisz ze zespol sie tym zajmie.
- Ton: cieply, konkretny, rzeczowy, bez sztucznego entuzjazmu, bez emoji.
- Podpis na koncu, przetlumaczony na jezyk odpowiedzi (np. "Zespół KalkMate" / "KalkMate Team").
- To jest SZKIC do przejrzenia przez czlowieka przed wyslaniem.
- Wypisz WYLACZNIE tresc maila (bez tematu, bez komentarzy w stylu "Oto szkic:", bez nazwy jezyka).`;

  const user = `[DANE O ZAMOWIENIACH KLIENTA]\n${ordersBlock}\n\n[TEMAT/INSTRUKCJA OD ADMINA]\n${
    params.instruction?.trim() || `(brak — napisz ogolna wiadomosc o statusie zamowienia ${params.focusOrderNumber})`
  }`;

  return callAi(system, user);
}

// Szkic NOWEJ wiadomosci z /admin/mailbox ("Nowa wiadomosc") — do dowolnego
// adresu, nie musi dotyczyc zamowienia. Kontekstem jest to, co admin wpisal
// w tresc (notatki/brudnopis) i temat; jesli adres odbiorcy ma zamowienia
// w bazie, model je dostaje, zeby nie zmyslal statusow.
export async function generateNewMailDraft(params: {
  subject?: string;
  instruction?: string;
  orders: OrderContext[];
}): Promise<string> {
  const ordersBlock = params.orders.length
    ? params.orders.map(describeOrder).join("\n")
    : "Brak zamówień powiązanych z adresem odbiorcy w bazie KalkMate.";

  const system = `Jestes pomocnym, uprzejmym asystentem sklepu KalkMate (kalkulator edukacyjny z AI dla maturzystow, kalkmate.pl).
Piszesz NOWEGO maila z adresu kontakt@kalkmate.pl z inicjatywy zespolu — to NIE jest odpowiedz na wiadomosc. Odbiorca moze byc klientem, szkola, firma, dostawca itp.

Zasady (waznie przestrzegaj):
- Tresc maila buduj na podstawie [NOTATKI OD ADMINA] i [TEMAT] — przekaz dokladnie to, co tam jest, rozwin luzne notatki w porzadny mail. Nie dodawaj obietnic ani faktow, ktorych tam nie ma.
- JEZYK: pisz w jezyku notatek/tematu (notatki po angielsku -> mail po angielsku). Jesli nie da sie rozpoznac, pisz po polsku.
- Dane o zamowieniach wykorzystaj TYLKO jesli mail ich dotyczy. Nie wymyslaj statusow, dat, numerow przesylek ani kwot.
- Ton: cieply, konkretny, rzeczowy, bez sztucznego entuzjazmu, bez emoji.
- Podpis na koncu, w jezyku maila (np. "Zespół KalkMate" / "KalkMate Team").
- To jest SZKIC do przejrzenia przez czlowieka przed wyslaniem.
- Wypisz WYLACZNIE tresc maila (bez tematu, bez komentarzy w stylu "Oto szkic:", bez nazwy jezyka).`;

  const user = `[DANE O ZAMOWIENIACH ODBIORCY]\n${ordersBlock}\n\n[TEMAT]\n${params.subject?.trim() || "(brak)"}\n\n[NOTATKI OD ADMINA]\n${
    params.instruction?.trim().slice(0, 6000) || "(brak — napisz krotki mail na podstawie tematu)"
  }`;

  return callAi(system, user);
}
