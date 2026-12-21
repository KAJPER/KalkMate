import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie slowackie pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "Obchodné podmienky: objednávky, vrátenie a záruka | KalkMate",
  metaDescription:
    "Obchodné podmienky obchodu KalkMate: objednávky, platby (Przelewy24, karta), doručenie (InPost v Poľsku zadarmo), právo na odstúpenie a výnimka pre personalizované zariadenie, záruka 24 mesiacov a chat s AI asistentom.",
  badge: "V súlade s poľským zákonom o právach spotrebiteľa",
  dateLabel: "Platné od · 2026-12-21",
  eyebrow: "[ obchodné podmienky ] · 15 sekcií",
  h1: "Obchodné",
  h1Accent: "podmienky",
  intro: "Pravidlá zadávania objednávok, platieb, doručenia, vrátenia tovaru a reklamácií v internetovom obchode kalkmate.pl.",
  bindingNote: (
    <>
      Tento preklad slúži iba pre vaše pohodlie. Právne záväzné je znenie v poľskom jazyku — v prípade
      rozporu má prednosť <A href="/regulamin">poľská verzia</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Všeobecné ustanovenia", title: "Všeobecné", accent: "ustanovenia",
      body: (
        <>
          <P>
            Tieto obchodné podmienky upravujú pravidlá predaja produktov v internetovom obchode
            dostupnom na adrese kalkmate.pl, ktorého prevádzkovateľom je <B>Kacper Popko</B>{" "}
            podnikajúci pod obchodným menom <B>KAJPA Kacper Popko</B> (ďalej len „Predávajúci“).
          </P>
          <CompanyBox
            rows={[
              { label: "DIČ (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Adresa sídla", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Objednávky", title: "Objednávky", accent: "",
      body: (
        <OL>
          <li>Objednávky sa prijímajú prostredníctvom webovej stránky kalkmate.pl nepretržite, 7 dní v týždni.</li>
          <li>Zadanie objednávky je rovnocenné s prijatím týchto obchodných podmienok.</li>
          <li>Po zadaní objednávky dostane Kupujúci potvrdenie na uvedenú e-mailovú adresu.</li>
          <li>Predávajúci si vyhradzuje právo v odôvodnených prípadoch odmietnuť vybavenie objednávky.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Ceny a platby", title: "Ceny", accent: "a platby",
      body: (
        <OL>
          <li>Všetky ceny uvedené na stránke sú ceny brutto (vrátane DPH).</li>
          <li>Platby spracúva služba Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Dostupné platobné metódy: platobná karta, BLIK, bankový prevod a ďalšie metódy dostupné v službe Przelewy24.</li>
          <li>
            Platby za zahraničné objednávky (v EUR) a za balíky AI tokenov môže spracúvať Stripe (Stripe Payments
            Europe Ltd., Írsko) — platobnou kartou alebo inou metódou zobrazenou v platobnom formulári (napr. Klarna). Pri
            platbe neskôr cez Klarna sa uplatňujú aj podmienky spoločnosti Klarna.
          </li>
          <li>
            Objednávka platená BLIKom alebo prevodom, ktorá nie je zaplatená do 30 dní od jej zadania, sa automaticky
            ruší. Predtým môže Predávajúci zaslať jednu upomienku platby (pozri §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Vybavenie a doručenie", title: "Vybavenie", accent: "a doručenie",
      body: (
        <OL>
          <li>Produkt KalkMate sa vyrába na zákazku ako vlastná výroba Predávajúceho.</li>
          <li>Lehota na vybavenie objednávky je do 4 týždňov od pripísania platby. Štandardná doba vybavenia je 1–2 týždne.</li>
          <li>Doručenie na území Poľska sa uskutočňuje prostredníctvom spoločnosti InPost (výdajný box Paczkomat). Cena doručenia v Poľsku: 0 PLN.</li>
          <li>Doručenie do zahraničia (krajiny EÚ): 20 EUR. Doručenie mimo EÚ: 35 EUR. Zahraničné zásielky doručuje na uvedenú adresu prepravca zvolený Predávajúcim (napr. DPD, UPS, GLS).</li>
          <li>
            Zásielky do krajín mimo Európskej únie podliehajú colnému konaniu v krajine príjemcu. Predávajúci odovzdáva
            prepravcovi a colným orgánom údaje a dokumenty potrebné na colné vybavenie. Cena produktu a náklady na
            doručenie nezahŕňajú dovozné poplatky krajiny príjemcu. Clo, dovozné dane (napr. DPH z dovozu) a poplatky
            prepravcu alebo za colné vybavenie hradí Kupujúci — ich výška a limity oslobodenia závisia od práva krajiny
            príjemcu a vyberá ich prepravca alebo colný úrad pri doručení. Pred kúpou môže Kupujúci požiadať Predávajúceho
            o odhad poplatkov pre svoju krajinu.
          </li>
          <li>Kupujúci dostane číslo na sledovanie zásielky po jej odoslaní.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Právo na odstúpenie", title: "Právo", accent: "na odstúpenie",
      body: (
        <>
          <P>
            Spotrebiteľ má právo odstúpiť od zmluvy uzavretej na diaľku v lehote 14 kalendárnych
            dní bez uvedenia dôvodu, s výhradou výnimky opísanej nižšie.
          </P>
          <Callout title="Výnimka — zariadenie personalizované na zákazku">
            <CalloutP>
              Každý kus zariadenia KalkMate je pred odoslaním individuálne personalizovaný na
              želanie Spotrebiteľa: (a) nahráva sa doň kód na odomknutie funkcií AI, ktorý si
              Spotrebiteľ zvolil v objednávkovom formulári, a (b) na štítok daného kusu sa tlačí
              meno/prezývka uvedené Spotrebiteľom. Podľa{" "}
              <B>čl. 38 bodu 3 poľského zákona o právach spotrebiteľa z 30. mája 2014</B>{" "}
              sa právo na odstúpenie od zmluvy nevzťahuje na vec vyrobenú podľa špecifikácie
              spotrebiteľa alebo slúžiacu na uspokojenie jeho individualizovaných potrieb. Táto
              informácia a požiadavka na udelenie samostatného súhlasu sa Spotrebiteľovi predkladajú
              pred uzavretím zmluvy, v objednávkovom formulári.
            </CalloutP>
            <CalloutP className="mt-3">
              Táto výnimka <B>sa nevzťahuje</B> na nákupy balíkov
              (dobití) AI tokenov, pri ktorých sa právo na odstúpenie riadi všeobecnými pravidlami.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              Nasledujúce odseky sa týkajú prípadov, v ktorých právo na odstúpenie patrí
              (t. j. nákupov iných než personalizované zariadenie KalkMate):
            </P>
          </div>
          <OL>
            <li>Lehota na odstúpenie od zmluvy uplynie po 14 dňoch odo dňa, keď Spotrebiteľ prevzal vec do svojej držby.</li>
            <li>Na uplatnenie práva na odstúpenie musí Spotrebiteľ informovať Predávajúceho o svojom rozhodnutí e-mailom na adresu: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              Tovar je potrebné vrátiť na adresu: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              Platba sa vráti do 14 dní odo dňa prijatia vráteného tovaru.
              Ak Spotrebiteľ výslovne požiadal o začatie poskytovania služby (napr. riešení pomocou AI)
              pred uplynutím lehoty na odstúpenie, Predávajúci má právo odpočítať z vracanej sumy
              odplatu za služby skutočne poskytnuté do okamihu odstúpenia (čl. 35 poľského zákona
              o právach spotrebiteľa), a v prípade vracanej veci, ktorá nesie stopy používania
              presahujúce mieru potrebnú na zistenie povahy a funkčnosti tovaru — aj sumu zodpovedajúcu
              zníženiu jej hodnoty (čl. 34 ods. 4 poľského zákona o právach spotrebiteľa).
            </li>
            <li>Právo na reklamáciu z titulu zodpovednosti za vady a zo záruky (§6) patrí nezávisle od vyššie uvedených ustanovení a nie je nimi obmedzené.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Reklamácie a záruka", title: "Reklamácie", accent: "a záruka",
      body: (
        <OL>
          <li>Na produkty sa vzťahuje záruka Predávajúceho v trvaní 24 mesiacov od dátumu kúpy.</li>
          <li>Reklamácie je potrebné uplatňovať e-mailom na adrese: <B>kontakt@kalkmate.pl</B> s uvedením čísla objednávky a opisu poruchy.</li>
          <li>Predávajúci vybavuje reklamácie v lehote do 14 kalendárnych dní.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Ochrana osobných údajov", title: "Ochrana", accent: "údajov",
      body: (
        <OL>
          <li>Prevádzkovateľom osobných údajov je Predávajúci.</li>
          <li>
            Osobné údaje sa spracúvajú na účely vybavenia objednávok a poskytovania služieb (účet, chat, funkcie AI,
            partnerský program) a v rozsahu opísanom v dokumente Ochrana osobných údajov aj na štatistické a účtovné účely
            a so súhlasom na marketing. Príjemcami sú okrem iného prevádzkovatelia platieb, kuriérske spoločnosti,
            poskytovatelia hostingu a e-mailu a poskytovatelia modelov AI — úplný zoznam je uvedený v dokumente{" "}
            <A href="/sk/polityka-prywatnosci#sek-3">Ochrana osobných údajov</A>.
          </li>
          <li>Kupujúci má právo na prístup k svojim údajom, ich opravu alebo vymazanie, obmedzenie spracúvania, prenosnosť údajov, právo namietať a odvolať súhlas, ako aj podať sťažnosť predsedovi poľského Úradu na ochranu osobných údajov (UODO).</li>
          <li>
            Stránka využíva súbory cookies a úložisko prehliadača. Analytický nástroj Microsoft Clarity (teplotné mapy,
            záznamy relácií) a zapamätanie zdroja návštevy sa načítavajú výlučne po udelení súhlasu v cookie banneri.
            Štatistiky návštevnosti a anonymná analytika nákupov fungujú bez cookies. Podrobnosti nájdete v dokumente{" "}
            <A href="/sk/polityka-prywatnosci#sek-9">Ochrana osobných údajov</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Chat s AI asistentom", title: "Chat", accent: "s AI asistentom",
      body: (
        <OL>
          <li>
            Na stránke kalkmate.pl Predávajúci sprístupňuje bezplatnú službu poskytovanú elektronickými prostriedkami:
            chat s asistentom, ktorého odpovede generuje <B>umelá inteligencia (AI)</B>.
            Asistent nie je človek. Odpovedá na otázky o produktoch, objednávkach a fungovaní kalkulačky.
          </li>
          <li>
            Na začatie konverzácie je potrebné: webový prehliadač so zapnutým JavaScriptom, uvedenie e-mailovej
            adresy, potvrdenie, že používateľ nie je automat (overenie prebieha v prehliadači), a súhlas s týmto
            paragrafom. Zmluva o poskytovaní služby sa uzatvára okamihom začatia konverzácie a zaniká
            okamihom jej ukončenia (tlačidlo „Ukončiť“ alebo zatvorenie stránky). Používateľ môže chat
            kedykoľvek prestať používať.
          </li>
          <li>
            Odpovede asistenta majú výlučne informatívny charakter, môžu obsahovať chyby a nepredstavujú ponuku
            v zmysle poľského Občianskeho zákonníka ani prejav vôle Predávajúceho. V prípade rozporu sú záväzné
            tieto obchodné podmienky, opis produktu na stránke a informácie uvedené v potvrdení objednávky.
            Asistent nemá prístup k objednávkam ani účtom — záležitosti konkrétnych objednávok, vrátenia tovaru
            a reklamácií je potrebné smerovať na adresu kontakt@kalkmate.pl.
          </li>
          <li>
            Predávajúci môže na otázku z chatu odpovedať e-mailom na uvedenú adresu, najmä ak asistent
            odpoveď nepozná.
          </li>
          <li>
            V chate je zakázané posielať protiprávny či urážlivý obsah alebo obsah porušujúci práva tretích osôb,
            ako aj osobitné kategórie osobných údajov, heslá, údaje platobných kariet a AI kód kalkulačky. Predávajúci
            môže zablokovať konverzáciu porušujúcu tieto pravidlá a uplatňovať limity počtu správ.
          </li>
          <li>
            Asistent môže sám ponúknuť pomoc zobrazením krátkej správy vedľa tlačidla chatu (napr. po určitom
            čase strávenom na stránke alebo pri cenníku). Takáto správa sa zobrazí najviac dvakrát počas návštevy
            a po jej zatvorení sa už znova nezobrazí.
          </li>
          <li>
            Obsah konverzácií, e-mailová adresa a technické informácie (stránka, z ktorej bola správa odoslaná, prehliadač)
            sa ukladajú a sú prístupné Predávajúcemu a ním povereným osobám na účely vybavovania otázok
            a zlepšovania zákazníckej podpory. Ak používateľ udelil súhlas s analytickými cookies, ku konverzácii
            sa priraďuje aj priebeh návštevy stránky (navštívené podstránky a zobrazené sekcie) a
            identifikátor záznamu relácie v Microsoft Clarity. Podrobnosti, právne základy a dobu uchovávania
            (12 mesiacov od poslednej správy) opisuje dokument{" "}
            <A href="/sk/polityka-prywatnosci#sek-3">Ochrana osobných údajov</A>.
          </li>
          <li>
            Osoby mladšie ako 16 rokov môžu chat používať so súhlasom rodiča alebo zákonného zástupcu.
          </li>
          <li>
            Reklamácie týkajúce sa fungovania chatu možno podávať na adresu kontakt@kalkmate.pl. Predávajúci
            ich vybavuje v lehote 14 dní.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Partnerský program", title: "Partnerský", accent: "program",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Účastníkom partnerského programu („Partner“) môže byť registrovaný používateľ služby kalkmate.pl
            s potvrdenou e-mailovou adresou. Partner si v zákazníckom paneli vytvorí jeden vlastný partnerský kód
            (4 až 16 znakov: písmená A–Z a číslice).
          </li>
          <li>
            Kupujúci, ktorý pri objednávke zadá partnerský kód, dostane <B>zľavu 7%</B>{" "}
            z ceny produktov. Partnerský kód nemožno kombinovať s inými zľavovými kupónmi (objednávkový formulár
            prijíma jeden kód). Partner nemôže použiť vlastný kód.
          </li>
          <li>
            Za každú zaplatenú objednávku s kódom dostane Partner províziu vypočítanú z hodnoty produktov po zľave,
            bez nákladov na doručenie. Výška provízie závisí od úrovne Partnera, ktorá sa určuje podľa počtu kusov
            predaných s jeho kódom pred danou objednávkou:
            <TierTable
              head={["Úroveň", "Predané kusy", "Provízia"]}
              rows={[
                ["Štart", "0–2", "5%"],
                ["Bronz", "3–9", "7%"],
                ["Striebro", "10–24", "9%"],
                ["Zlato", "25–49", "11%"],
                ["Diamant", "od 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Provízie sa zúčtovávajú v poľských zlotých (PLN); hodnota objednávok v EUR sa prepočítava pevným kurzom 4,25 PLN za 1 EUR.
            </span>
          </li>
          <li>
            Provízia je k dispozícii po 30 dňoch od zaplatenia objednávky. Provízia sa ruší v prípade
            zrušenia objednávky, vrátenia platby alebo sporu týkajúceho sa platby — aj vtedy, ak už bola
            vymenená alebo vyplatená; zostatok Partnera sa potom môže stať záporným a vyrovnáva sa z ďalších provízií.
          </li>
          <li>
            Dostupné prostriedky môže Partner: (a) vymeniť za AI tokeny — od 10 PLN, v kurze 1 PLN = 65 000 tokenov,
            okamžite; (b) nechať vyplatiť prevodom na bankový účet — od 100 PLN, iba ak je Partner
            plnoletý. Výplata sa zvyčajne uskutoční do 7 pracovných dní. Pred výplatou môže Predávajúci
            požiadať o údaje potrebné na daňové zúčtovanie.
          </li>
          <li>
            Zakázané je: rozosielanie spamu, vydávanie sa za KalkMate alebo Predávajúceho, reklama vo vyhľadávačoch
            na kľúčové slová obsahujúce značku KalkMate, odporúčanie samému sebe a zadávanie fiktívnych objednávok. V prípade
            porušenia môže Predávajúci partnerský kód deaktivovať a zrušiť neoprávnene pripísané provízie.
          </li>
          <li>
            Predávajúci môže zmeniť podmienky partnerského programu s predstihom 14 dní, o čom informuje na stránke.
            Zmeny sa nevzťahujú na provízie pripísané pred nadobudnutím ich účinnosti.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "E-maily a newsletter", title: "E-mailové", accent: "správy",
      body: (
        <OL>
          <li>
            V súvislosti s objednávkou, účtom alebo partnerským programom zasiela Predávajúci transakčné a servisné
            správy, najmä: potvrdenia objednávky a platby, informácie o odoslaní a doručení, faktúry, správy týkajúce sa
            účtu a dôležité informácie o produkte, ktorý Kupujúci vlastní. Tieto správy sú súčasťou služby a neobsahujú
            reklamu.
          </li>
          <li>
            Ak objednávka platená BLIKom alebo prevodom zostane nezaplatená, Predávajúci môže zaslať jednu upomienku
            s odkazom na dokončenie platby. Ak sa platba kartou (Stripe) začne, ale nedokončí, Predávajúci môže zaslať
            jednu upomienku (najviac raz za 7 dní na tú istú adresu). Osoby, ktoré neudelili súhlas so zasielaním obchodných
            informácií (bod 6), dostanú upomienku bez zliav a reklamy. Osoby, ktoré takýto súhlas udelili, môžu dostať
            upomienku obsahujúcu osobný zľavový kód podľa §13 ods. 2 a — ak kód nebude využitý — jednu ďalšiu správu krátko
            pred uplynutím jeho platnosti. Zasielanie takýchto upomienok možno odmietnuť prostredníctvom odkazu v správe.
          </li>
          <li>
            Po doručení objednávky môže Predávajúci zaslať jednu žiadosť o hodnotenie (§11). Zasielanie žiadostí
            o hodnotenie možno odmietnuť prostredníctvom odkazu v správe.
          </li>
          <li>
            Predávajúci ďalej zasiela automatické servisné správy súvisiace s objednávkou, účtom alebo službou, bez reklamy,
            najmä: informáciu, že sa zásielka pripravuje (balí) a že bola odoslaná, tipy na nastavenie a používanie
            zariadenia po doručení, upozornenie na nízky zostatok AI tokenov na účte, správy týkajúce sa darčekovej karty
            (§13 ods. 4) a odmeny v programe „Odporuč kamarátovi“ a správy pre účastníkov partnerského programu (§9 — napr.
            prehľady predaja a pripomenutia zostatku dostupného na výplatu; prehľady môže partner vypnúť v paneli).
          </li>
          <li>
            Osoba, ktorá sa prihlási prostredníctvom formulára „Upozorniť ma, keď bude k dispozícii“, dostane jednu správu,
            keď bude produkt opäť k dispozícii. E-mailová adresa uvedená v tomto formulári sa používa výlučne na tento účel
            a vymaže sa po odoslaní upozornenia, najneskôr však 180 dní od prihlásenia. Prihlásenie nie je súhlasom
            s newsletterom.
          </li>
          <li>
            Newsletter (novinky KalkMate, akcie a kupóny) je bezplatná služba poskytovaná elektronickými prostriedkami,
            zasielaná výlučne osobám, ktoré udelili samostatný, dobrovoľný súhlas — pri registrácii, v objednávkovom
            formulári, v zákazníckom paneli alebo v prihlasovacom formulári na stránke (potvrdený odkazom zaslaným na
            uvedenú adresu). Neudelenie súhlasu nemá vplyv na možnosť zadať objednávku. V rámci newslettera môže
            Predávajúci zasielať aj automatické obchodné správy, najmä uvítaciu sériu (až tri správy počas približne 7 dní
            od prihlásenia), sezónne kampane (napr. pred maturitou alebo začiatkom školského roka), pozvánku do programu
            „Odporuč kamarátovi“ (§13 ods. 3) a správy s osobnými zľavovými kódmi (§13 ods. 2).
          </li>
          <li>
            Osoba, ktorá sa prihlási na odber newslettera prostredníctvom formulára ponúkajúceho materiál „30 maturitných
            úloh“ (PDF), získa k nemu prístup po potvrdení prihlásenia. Materiál je bezplatný a súhlas s newsletterom je
            dobrovoľný — materiál možno stiahnuť a kedykoľvek sa odhlásiť bez straty prístupu k stiahnutému súboru.
            Materiál je chránený autorským právom a je určený výlučne na osobné štúdium.
          </li>
          <li>
            Súhlas s newsletterom možno kedykoľvek odvolať, bez uvedenia dôvodu a bezplatne — prostredníctvom odkazu
            „odhlásiť sa“ v každej správe, v zákazníckom paneli alebo e-mailom na kontakt@kalkmate.pl. Zmluva o poskytovaní
            služby newslettera zaniká okamihom odvolania súhlasu.
          </li>
          <li>
            Na prijímanie e-mailových správ je potrebná aktívna e-mailová adresa a e-mailový klient alebo prehliadač.
            Reklamácie týkajúce sa newslettera možno zasielať na kontakt@kalkmate.pl; Predávajúci ich vybavuje do 14 dní.
            Spracúvanie údajov opisuje dokument <A href="/sk/polityka-prywatnosci#sek-3">Ochrana osobných údajov</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Hodnotenia zákazníkov", title: "Hodnotenia", accent: "zákazníkov",
      body: (
        <OL>
          <li>
            Na stránke sa zobrazujú hodnotenia z dvoch zdrojov: (a) hodnotenia zozbierané v obchode kalkmate.pl — formulár
            hodnotenia je dostupný výlučne prostredníctvom osobného odkazu zaslaného Kupujúcemu e-mailom po doručení
            zaplatenej objednávky (odkaz platí 60 dní, jedno hodnotenie na objednávku), čo Predávajúcemu umožňuje overiť, že
            autor produkt kúpil a prevzal; (b) skoršie hodnotenia zákazníkov zozbierané Predávajúcim pred spustením obchodu
            (formulár hodnotenia a trhovisko Allegro), zverejnené výlučne so súhlasom ich autorov.
          </li>
          <li>
            Označenie „overený nákup“ dostávajú iba hodnotenia zo zdroja (a) a tie hodnotenia zo zdroja (b), pri ktorých
            Predávajúci nákup potvrdil. Hodnotenia bez označenia neboli overené ako nákup. V iných ako poľských verziách
            stránky môže byť text hodnotenia strojovým prekladom — je potom takto označený a originál je k dispozícii.
          </li>
          <li>
            Hodnotenie zo zdroja (a) obsahuje hodnotenie 1–5 hviezdičkami, nepovinný text (do 1000 znakov) a podpis (do 40
            znakov, napr. meno a začiatočné písmeno priezviska). Zverejňuje sa výlučne so súhlasom autora udeleným vo
            formulári, spolu s podpisom, hodnotením a dátumom.
          </li>
          <li>
            Predávajúci nemení obsah hodnotení a za ich pridanie neposkytuje zľavy, tokeny ani iné výhody. Predávajúci môže
            odmietnuť zverejniť alebo odstrániť hodnotenie, ktoré: sa netýka produktu alebo nákupu, obsahuje protiprávny,
            urážlivý alebo vulgárny obsah, osobné údaje iných osôb, reklamu alebo odkazy alebo porušuje práva tretích osôb.
          </li>
          <li>
            Celkové hodnotenie produktu (priemer a počet hodnotení) sa vypočítava z hodnotení zo zdroja (a), keď ich je
            aspoň päť; dovtedy — z hodnotení zo zdroja (b).
          </li>
          <li>Autor môže kedykoľvek požiadať o odstránenie svojho hodnotenia e-mailom na kontakt@kalkmate.pl.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Informačný obsah a pravidlá používania", title: "Informačný", accent: "obsah",
      body: (
        <OL>
          <li>
            Obsah zverejnený na stránke, najmä články blogu (kalkmate.pl/blog), stránka pomoci a FAQ, má výlučne
            informatívny a vzdelávací charakter. Predávajúci sa usiluje o jeho aktuálnosť a správnosť, nezaručuje však jeho
            úplnosť ani vhodnosť na konkrétny účel; vo veciach skúšok majú prednosť oznámenia poľskej Centrálnej skúšobnej
            komisie (CKE) a príslušných skúšobných inštitúcií.
          </li>
          <li>
            Riešenia generované funkciami AI (kalkulačka, AI Chat, chat na stránke) vytvárajú automaticky modely umelej
            inteligencie a môžu obsahovať chyby. Slúžia ako podpora učenia — používateľ by ich mal overiť. Predávajúci
            nezaručuje žiadne konkrétne výsledky v učení, testoch ani skúškach vrátane maturity.
          </li>
          <li>
            <B>KalkMate nie je povolený na použitie na maturite, skúškach, testoch ani písomkách.</B> Vnášanie a používanie
            elektronických zariadení (vrátane kalkulačiek s bezdrôtovým pripojením a kamerou) počas skúšky zakazujú pravidlá
            a oznámenia CKE (aj pravidlá iných skúšobných inštitúcií) a môže viesť k zrušeniu skúšky. Zariadenie je určené
            na domáce štúdium. Za použitie zariadenia v rozpore s pravidlami skúšky alebo školským poriadkom zodpovedá
            používateľ.
          </li>
          <li>
            Obsah stránky (texty, fotografie, grafika, články blogu) je chránený autorským právom. Možno ho používať
            v medziach dovoleného použitia vrátane citovania úryvkov s uvedením zdroja; iné použitie si vyžaduje súhlas
            Predávajúceho.
          </li>
          <li>
            <B>Mobilná aplikácia KalkMate</B> (iOS a Android) je bezplatným doplnkom kalkulačky. Pripája sa ku
            kalkulačke cez Bluetooth po spárovaní kódom z displeja kalkulačky a umožňuje: odosielať úlohy cez internet
            telefónu, keď kalkulačka nemá Wi-Fi („Internet cez telefón“), meniť nastavenia kalkulačky, prezerať
            históriu, poznámky a testy, upravovať poznámky a aktualizovať softvér kalkulačky. Na používanie je
            potrebný telefón s Bluetooth Low Energy, aplikácia stiahnutá z App Store alebo Google Play (platia aj
            podmienky týchto obchodov) a kalkulačka so softvérom podporujúcim Bluetooth. Kalkulačka plne funguje aj
            bez aplikácie (cez Wi-Fi); Predávajúci môže funkcie aplikácie rozvíjať a meniť.
          </li>
          <li>
            Pri „Internete cez telefón“ aplikácia odovzdáva iba šifrované údaje medzi kalkulačkou a serverom KalkMate,
            bez prístupu k ich obsahu (zásady spracúvania údajov — Ochrana osobných údajov, bod 3.19). Funkcie AI
            fungujú za rovnakých podmienok ako cez Wi-Fi (vrátane odpočítavania AI tokenov z účtu). Údaje sa prenášajú
            cez internetové pripojenie telefónu — prípadné poplatky operátora za dátové prenosy znáša používateľ podľa
            svojej tarify (úloha s fotografiou má zvyčajne niekoľko stoviek KB, aktualizácia softvéru niekoľko MB).
          </li>
          <li>
            Aktualizáciu softvéru cez telefón je vždy potrebné potvrdiť na kalkulačke; kalkulačka inštaluje iba
            softvér podpísaný Predávajúcim a pred inštaláciou kontroluje stav batérie. Ak používateľ v nastaveniach
            kalkulačky zvolí aktualizačný kanál „beta“, dostáva testovacie verzie, ktoré môžu obsahovať chyby; k
            stabilnému kanálu sa môže kedykoľvek vrátiť.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Zľavové kódy, odporúčania a darčekové karty", title: "Zľavové kódy", accent: "a darčekové karty",
      body: (
        <OL>
          <li>
            <B>Zľavové kódy — všeobecné pravidlá.</B> Zľavový kód sa zadáva v objednávkovom formulári pred platbou.
            Pri jednej objednávke možno použiť jeden kód (zľavový kód, partnerský kód, odporúčací kód alebo darčekovú kartu).
            Zľava sa vzťahuje na cenu produktov, nie na náklady na doručenie. Kódy nemožno vymeniť za hotovosť ani iné
            plnenie; podmienky konkrétneho kódu (zľava, platnosť, počet použití, prípadné viazanie na e-mailovú adresu) sú
            uvedené v správe alebo oznámení, ktorým bol kód poskytnutý. Zľava sa uplatní, ak je kód platný v okamihu začatia
            platby.
          </li>
          <li>
            <B>Osobné kódy v správach.</B> Osobné zľavové kódy (napr. v upomienke nedokončenej platby — §10 ods. 2, alebo
            v uvítacej sérii newslettera — §10 ods. 6) sa zasielajú výlučne osobám, ktoré udelili súhlas so zasielaním
            obchodných informácií elektronickými prostriedkami. Kód v upomienke nedokončenej platby znižuje cenu o 5 %,
            platí 4 dni od odoslania (presný dátum a čas skončenia platnosti sú uvedené v správe), možno ho použiť raz a je{" "}
            <B>viazaný na e-mailovú adresu</B>, na ktorú bol zaslaný — funguje iba pri objednávke zadanej s touto adresou.
            Predávajúci zasiela na tú istú e-mailovú adresu najviac jeden takýto kód počas 30 dní. Doručenie kódu nie je
            zaručené a na jeho vydanie nevzniká nárok.
          </li>
          <li>
            <B>Program „Odporuč kamarátovi“.</B> Zákazník s účtom a zaplatenou objednávkou dostane osobný odporúčací kód
            (zobrazený v zákazníckom paneli; pozvánka e-mailom sa zasiela iba so súhlasom s obchodnými informáciami).
            Odporučená osoba, ktorá zadá kód alebo použije odporúčací odkaz, získa zľavu 5 % na svoj prvý nákup v obchode.
            Odporúčajúca osoba dostane odmenu 500 000 AI tokenov pripísaných na zostatok účtu, keď je objednávka odporučenej
            osoby zaplatená, uplynie 14 dní od platby a objednávka nebola v tomto čase zrušená ani vrátená (vrátane
            odstúpenia od zmluvy alebo reklamácie). Odmena nepatrí za odporúčanie samého seba (objednávka z účtu alebo
            e-mailovej adresy odporúčajúcej osoby) ani v prípade, že odporučená osoba už predtým nakúpila. Tokeny nemožno
            vymeniť za hotovosť. Program „Odporuč kamarátovi“ je oddelený od partnerského programu podľa §9.
          </li>
          <li>
            <B>Darčekové karty.</B> Darčekovú kartu možno kúpiť na kalkmate.pl/karta-podarunkowa vo zvolenej hodnote (od
            50 PLN do 2 000 PLN), platenú v poľských zlotých. Kupujúci uvedie meno a e-mailovú adresu obdarovaného,
            nepovinný odkaz a dátum odoslania (najneskôr 365 dní od kúpy). Po pripísaní platby dostane kupujúci potvrdenie
            s kódom karty a obdarovaný dostane vo zvolený deň (okolo 9:00 poľského času) správu s kódom. Karta platí
            12 mesiacov odo dňa jej odoslania obdarovanému (dátum je uvedený v správe), možno ju použiť raz a slúži na
            úhradu objednávky v obchode kalkmate.pl platenej v PLN. Ak hodnota karty prevyšuje cenu objednávky, prebytok
            prepadá (zostáva uhradiť minimálnu sumu prevádzkovateľa platieb vo výške 2 PLN). Kartu nemožno vymeniť za
            hotovosť a nevyužitá hodnota sa po uplynutí platnosti nevracia. Kupujúci, ktorý je spotrebiteľom, môže od
            zmluvy o kúpe karty odstúpiť do 14 dní od kúpy, ak karta nebola použitá — Predávajúci potom vráti zaplatenú
            sumu a kartu zneplatní. Za správnosť e-mailovej adresy obdarovaného zodpovedá kupujúci.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Záverečné ustanovenia", title: "Záverečné", accent: "ustanovenia",
      body: (
        <OL>
          <li>Vo veciach neupravených týmito obchodnými podmienkami sa uplatnia ustanovenia poľského Občianskeho zákonníka, poľského zákona o právach spotrebiteľa a poľského zákona o poskytovaní služieb elektronickými prostriedkami.</li>
          <li>
            Predávajúci môže tieto obchodné podmienky zmeniť z dôležitých dôvodov (napr. zmena právnych predpisov, zmena
            spôsobu platby alebo doručenia, zavedenie nových služieb). Zmeny nadobúdajú účinnosť dňom zverejnenia na
            stránke; používateľov s účtom alebo využívajúcich služby trvalej povahy (napr. newsletter) informuje Predávajúci
            e-mailom. Na zmluvy uzavreté pred nadobudnutím účinnosti zmien sa uplatnia obchodné podmienky v znení ku dňu
            uzavretia zmluvy.
          </li>
          <li>
            Spory s podnikateľmi rozhoduje súd príslušný podľa sídla Predávajúceho. Spory so spotrebiteľmi rozhoduje súd
            príslušný podľa všeobecných predpisov; spotrebiteľ tým nie je zbavený ochrany, ktorú mu poskytujú kogentné
            ustanovenia práva krajiny jeho obvyklého pobytu. Spotrebiteľ môže využiť aj mimosúdne spôsoby vybavovania
            reklamácií a uplatňovania nárokov, napr. pomoc spotrebiteľských ombudsmanov alebo spotrebiteľských organizácií.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "História zmien", title: "História", accent: "zmien",
      body: (
        <>
          <P>Znenie obchodných podmienok z 21. decembra 2026. Predchádzajúce zmeny:</P>
          <OL>
            <li><B>2026-12-21</B> — §12 mobilná aplikácia KalkMate (Bluetooth, „Internet cez telefón“, aktualizácie cez telefón, kanál beta).</li>
            <li><B>2026-12-19</B> — §10 automatické správy (servisné a marketingové), upomienka nedokončenej platby so zľavovým kódom pre osoby so súhlasom, „Upozorniť ma, keď bude k dispozícii“, materiál „30 maturitných úloh“; nový §13 (zľavové kódy, program „Odporuč kamarátovi“, darčekové karty); doterajšie §13–14 sú teraz §14–15.</li>
            <li><B>2026-12-14</B> — §3 platby Stripe/Klarna a rušenie nezaplatených objednávok; §4 zahraničná preprava a colné konanie; §7 aktualizácia pravidiel ochrany údajov; nové §10 (e-mailové správy a newsletter), §11 (hodnotenia zákazníkov), §12 (informačný obsah, blog, zákaz používania na skúškach); §13 pravidlá zmien obchodných podmienok a príslušnosť súdu pre spotrebiteľov.</li>
            <li><B>2026-10-28</B> — §9 partnerský program.</li>
            <li><B>2026-01-01</B> — prvé znenie obchodných podmienok.</li>
          </OL>
          <P>Skoršie znenia obchodných podmienok poskytne Predávajúci na požiadanie (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Ďakujeme za dôveru a za kúpu KalkMate. S otázkami k objednávke, vráteniu tovaru
      alebo reklamácii sme vám k dispozícii na adrese kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "Platné od · 2026-12-21 · znenie 2026-12-21 (§12 mobilná aplikácia KalkMate; história zmien v §15)",
  otherDocLabel: "→ Ochrana osobných údajov",
  homeLabel: "← Hlavná stránka",
};

export default doc;
