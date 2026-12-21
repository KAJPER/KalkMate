import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie czeskie pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "Obchodní podmínky: objednávky, vrácení a záruka | KalkMate",
  metaDescription:
    "Obchodní podmínky obchodu KalkMate: objednávky, platby (Przelewy24, karta), doručení (InPost v Polsku zdarma), právo na odstoupení a výjimka pro personalizované zařízení, záruka 24 měsíců a chat s AI asistentem.",
  badge: "V souladu s polským zákonem o právech spotřebitelů",
  dateLabel: "Platné od · 2026-12-21",
  eyebrow: "[ obchodní podmínky ] · 15 sekcí",
  h1: "Obchodní",
  h1Accent: "podmínky",
  intro: "Pravidla pro zadávání objednávek, platby, doručení, vrácení zboží a reklamace v internetovém obchodě kalkmate.pl.",
  bindingNote: (
    <>
      Tento překlad slouží pouze pro vaše pohodlí. Právně závazné je znění v polském jazyce — v případě
      rozporu má přednost <A href="/regulamin">polská verze</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Obecná ustanovení", title: "Obecná", accent: "ustanovení",
      body: (
        <>
          <P>
            Tyto obchodní podmínky upravují pravidla prodeje produktů v internetovém obchodě
            dostupném na adrese kalkmate.pl, jehož provozovatelem je <B>Kacper Popko</B>{" "}
            podnikající pod obchodní firmou <B>KAJPA Kacper Popko</B> (dále jen „Prodávající“).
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
          <li>Objednávky jsou přijímány prostřednictvím webové stránky kalkmate.pl nepřetržitě, 7 dní v týdnu.</li>
          <li>Zadání objednávky je rovnocenné s přijetím těchto obchodních podmínek.</li>
          <li>Po zadání objednávky obdrží Kupující potvrzení na uvedenou e-mailovou adresu.</li>
          <li>Prodávající si vyhrazuje právo v odůvodněných případech odmítnout vyřízení objednávky.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Ceny a platby", title: "Ceny", accent: "a platby",
      body: (
        <OL>
          <li>Všechny ceny uvedené na stránce jsou ceny brutto (včetně DPH).</li>
          <li>Platby zpracovává služba Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Dostupné platební metody: platební karta, BLIK, bankovní převod a další metody dostupné ve službě Przelewy24.</li>
          <li>
            Platby za zahraniční objednávky (v EUR) a za balíčky AI tokenů může zpracovávat Stripe (Stripe Payments
            Europe Ltd., Irsko) — platební kartou nebo jinou metodou zobrazenou v platebním formuláři (např. Klarna). U platby
            později přes Klarna se použijí rovněž podmínky společnosti Klarna.
          </li>
          <li>
            Objednávka placená BLIKem nebo převodem, která není zaplacena do 30 dnů od jejího zadání, se automaticky
            ruší. Předtím může Prodávající zaslat jednu upomínku platby (viz §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Vyřízení a doručení", title: "Vyřízení", accent: "a doručení",
      body: (
        <OL>
          <li>Produkt KalkMate je vyráběn na zakázku jako vlastní výroba Prodávajícího.</li>
          <li>Lhůta pro vyřízení objednávky činí až 4 týdny od připsání platby. Standardní doba vyřízení je 1–2 týdny.</li>
          <li>Doručení na území Polska probíhá prostřednictvím společnosti InPost (výdejní box Paczkomat). Cena doručení v Polsku: 0 PLN.</li>
          <li>Doručení do zahraničí (země EU): 20 EUR. Doručení mimo EU: 35 EUR. Zahraniční zásilky doručuje na uvedenou adresu přepravce zvolený Prodávajícím (např. DPD, UPS, GLS).</li>
          <li>
            Zásilky do zemí mimo Evropskou unii podléhají celnímu odbavení v zemi příjemce. Prodávající předává
            přepravci a celním orgánům údaje a dokumenty potřebné k odbavení. Cena produktu a náklady na doručení
            nezahrnují dovozní poplatky země příjemce. Clo, dovozní daně (např. DPH z dovozu) a poplatky přepravce
            nebo za celní odbavení hradí Kupující — jejich výše a limity osvobození závisí na právu země příjemce
            a vybírá je přepravce nebo celní úřad při doručení. Před nákupem může Kupující požádat Prodávajícího
            o odhad poplatků pro svou zemi.
          </li>
          <li>Kupující obdrží číslo pro sledování zásilky po jejím odeslání.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Právo na odstoupení", title: "Právo", accent: "na odstoupení",
      body: (
        <>
          <P>
            Spotřebitel má právo odstoupit od smlouvy uzavřené na dálku ve lhůtě 14 kalendářních
            dnů bez udání důvodu, s výhradou výjimky popsané níže.
          </P>
          <Callout title="Výjimka — zařízení personalizované na zakázku">
            <CalloutP>
              Každý kus zařízení KalkMate je před odesláním individuálně personalizován na
              přání Spotřebitele: (a) nahrává se do něj kód pro odemknutí funkcí AI, který si
              Spotřebitel zvolil v objednávkovém formuláři, a (b) na štítek daného kusu se tiskne
              jméno/přezdívka uvedené Spotřebitelem. Podle{" "}
              <B>čl. 38 bodu 3 polského zákona o právech spotřebitelů ze dne 30. května 2014</B>{" "}
              se právo na odstoupení od smlouvy nevztahuje na věc vyrobenou podle specifikace
              spotřebitele nebo sloužící k uspokojení jeho individualizovaných potřeb. Tato
              informace a požadavek na udělení samostatného souhlasu jsou Spotřebiteli předloženy
              před uzavřením smlouvy, v objednávkovém formuláři.
            </CalloutP>
            <CalloutP className="mt-3">
              Tato výjimka <B>se nevztahuje</B> na nákupy balíčků
              (dobití) AI tokenů, u nichž se právo na odstoupení řídí obecnými pravidly.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              Následující odstavce se týkají případů, kdy právo na odstoupení náleží
              (tj. nákupů jiných než personalizované zařízení KalkMate):
            </P>
          </div>
          <OL>
            <li>Lhůta pro odstoupení od smlouvy uplyne po 14 dnech ode dne, kdy Spotřebitel převzal věc do svého držení.</li>
            <li>Pro uplatnění práva na odstoupení musí Spotřebitel informovat Prodávajícího o svém rozhodnutí e-mailem na adresu: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              Zboží je třeba vrátit na adresu: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              Platba je vrácena do 14 dnů ode dne obdržení vraceného zboží.
              Pokud Spotřebitel výslovně požádal o zahájení poskytování služby (např. řešení pomocí AI)
              před uplynutím lhůty pro odstoupení, má Prodávající právo odečíst z vracené částky
              úhradu za služby skutečně poskytnuté do okamžiku odstoupení (čl. 35 polského zákona
              o právech spotřebitelů), a v případě vracené věci nesoucí stopy použití přesahující
              míru nezbytnou ke zjištění povahy a funkčnosti zboží — také částku odpovídající
              snížení její hodnoty (čl. 34 odst. 4 polského zákona o právech spotřebitelů).
            </li>
            <li>Právo na reklamaci z titulu odpovědnosti za vady a ze záruky (§6) náleží nezávisle na výše uvedených ustanoveních a není jimi omezeno.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Reklamace a záruka", title: "Reklamace", accent: "a záruka",
      body: (
        <OL>
          <li>Na produkty se vztahuje záruka Prodávajícího po dobu 24 měsíců od data nákupu.</li>
          <li>Reklamace je třeba uplatňovat e-mailem na adrese: <B>kontakt@kalkmate.pl</B> s uvedením čísla objednávky a popisu závady.</li>
          <li>Prodávající vyřizuje reklamace ve lhůtě do 14 kalendářních dnů.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Ochrana osobních údajů", title: "Ochrana", accent: "údajů",
      body: (
        <OL>
          <li>Správcem osobních údajů je Prodávající.</li>
          <li>
            Osobní údaje jsou zpracovávány za účelem vyřízení objednávek a poskytování služeb (účet, chat, funkce AI,
            partnerský program) a v rozsahu popsaném v Zásadách ochrany osobních údajů také pro statistické a účetní účely
            a se souhlasem pro marketing. Příjemci jsou mj. provozovatelé plateb, přepravní společnosti, poskytovatelé
            hostingu a e-mailu a poskytovatelé modelů AI — úplný seznam je uveden v{" "}
            <A href="/cs/polityka-prywatnosci#sek-3">Zásadách ochrany osobních údajů</A>.
          </li>
          <li>Kupující má právo na přístup ke svým údajům, jejich opravu nebo výmaz, omezení zpracování, přenositelnost údajů, vznést námitku a odvolat souhlas a také podat stížnost u předsedy polského Úřadu pro ochranu osobních údajů (UODO).</li>
          <li>
            Stránka využívá soubory cookies a úložiště prohlížeče. Analytický nástroj Microsoft Clarity (teplotní mapy,
            záznamy relací) a zapamatování zdroje návštěvy se načítají výhradně po udělení souhlasu v cookie banneru.
            Statistiky návštěvnosti a anonymní analytika nákupů fungují bez cookies. Podrobnosti najdete v{" "}
            <A href="/cs/polityka-prywatnosci#sek-9">Zásadách ochrany osobních údajů</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Chat s AI asistentem", title: "Chat", accent: "s AI asistentem",
      body: (
        <OL>
          <li>
            Na stránce kalkmate.pl Prodávající zpřístupňuje bezplatnou službu poskytovanou elektronickou cestou:
            chat s asistentem, jehož odpovědi generuje <B>umělá inteligence (AI)</B>.
            Asistent není člověk. Odpovídá na otázky o produktech, objednávkách a fungování kalkulačky.
          </li>
          <li>
            K zahájení konverzace je potřeba: webový prohlížeč se zapnutým JavaScriptem, uvedení e-mailové
            adresy, potvrzení, že uživatel není automat (ověření probíhá v prohlížeči), a souhlas s tímto
            paragrafem. Smlouva o poskytování služby je uzavřena okamžikem zahájení konverzace a zaniká
            okamžikem jejího ukončení (tlačítko „Ukončit“ nebo zavření stránky). Uživatel může chat
            kdykoli přestat používat.
          </li>
          <li>
            Odpovědi asistenta mají výhradně informativní povahu, mohou obsahovat chyby a nepředstavují nabídku
            ve smyslu polského občanského zákoníku ani projev vůle Prodávajícího. V případě rozporu jsou závazné
            tyto obchodní podmínky, popis produktu na stránce a informace uvedené v potvrzení objednávky.
            Asistent nemá přístup k objednávkám ani účtům — záležitosti konkrétních objednávek, vrácení zboží
            a reklamací je třeba směřovat na adresu kontakt@kalkmate.pl.
          </li>
          <li>
            Prodávající může na dotaz z chatu odpovědět e-mailem na uvedenou adresu, zejména pokud
            asistent odpověď nezná.
          </li>
          <li>
            V chatu je zakázáno zasílat protiprávní či urážlivý obsah nebo obsah porušující práva třetích osob,
            jakož i zvláštní kategorie osobních údajů, hesla, údaje platebních karet a AI kód kalkulačky. Prodávající
            může zablokovat konverzaci porušující tato pravidla a uplatňovat limity počtu zpráv.
          </li>
          <li>
            Asistent může sám nabídnout pomoc zobrazením krátké zprávy vedle tlačítka chatu (např. po určité
            době strávené na stránce nebo u ceníku). Taková zpráva se zobrazí nejvýše dvakrát během návštěvy
            a po jejím zavření se znovu nezobrazí.
          </li>
          <li>
            Obsah konverzací, e-mailová adresa a technické informace (stránka, ze které byla zpráva odeslána, prohlížeč)
            se ukládají a jsou přístupné Prodávajícímu a jím pověřeným osobám za účelem vyřizování dotazů
            a zlepšování zákaznické podpory. Pokud uživatel udělil souhlas s analytickými cookies, ke konverzaci
            se přiřazuje také průběh návštěvy stránky (navštívené podstránky a zobrazené sekce) a
            identifikátor záznamu relace v Microsoft Clarity. Podrobnosti, právní základy a dobu uchovávání
            (12 měsíců od poslední zprávy) popisují{" "}
            <A href="/cs/polityka-prywatnosci#sek-3">Zásady ochrany osobních údajů</A>.
          </li>
          <li>
            Osoby mladší 16 let mohou chat používat se souhlasem rodiče nebo zákonného zástupce.
          </li>
          <li>
            Reklamace týkající se fungování chatu lze podávat na adresu kontakt@kalkmate.pl. Prodávající
            je vyřizuje ve lhůtě 14 dnů.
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
            Účastníkem partnerského programu („Partner“) může být registrovaný uživatel služby kalkmate.pl
            s potvrzenou e-mailovou adresou. Partner si v zákaznickém panelu vytvoří jeden vlastní partnerský kód
            (4 až 16 znaků: písmena A–Z a číslice).
          </li>
          <li>
            Kupující, který při objednávce zadá partnerský kód, obdrží <B>slevu 7%</B>{" "}
            z ceny produktů. Partnerský kód nelze kombinovat s jinými slevovými kupóny (objednávkový formulář
            přijímá jeden kód). Partner nemůže použít vlastní kód.
          </li>
          <li>
            Za každou zaplacenou objednávku s kódem obdrží Partner provizi vypočtenou z hodnoty produktů po slevě,
            bez nákladů na doručení. Výše provize závisí na úrovni Partnera, která se stanoví podle počtu kusů
            prodaných s jeho kódem před danou objednávkou:
            <TierTable
              head={["Úroveň", "Prodané kusy", "Provize"]}
              rows={[
                ["Start", "0–2", "5%"],
                ["Bronz", "3–9", "7%"],
                ["Stříbro", "10–24", "9%"],
                ["Zlato", "25–49", "11%"],
                ["Diamant", "od 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Provize se vyúčtovávají v polských zlotých (PLN); hodnota objednávek v EUR se přepočítává pevným kurzem 4,25 PLN za 1 EUR.
            </span>
          </li>
          <li>
            Provize je k dispozici po 30 dnech od zaplacení objednávky. Provize se ruší v případě
            zrušení objednávky, vrácení platby nebo sporu týkajícího se platby — i tehdy, pokud již byla
            vyměněna nebo vyplacena; zůstatek Partnera se pak může stát záporným a vyrovnává se z dalších provizí.
          </li>
          <li>
            Dostupné prostředky může Partner: (a) vyměnit za AI tokeny — od 10 PLN, v kurzu 1 PLN = 65 000 tokenů,
            okamžitě; (b) nechat vyplatit převodem na bankovní účet — od 100 PLN, pouze pokud je Partner
            zletilý. Výplata se obvykle provádí do 7 pracovních dnů. Před výplatou může Prodávající
            požádat o údaje nezbytné pro daňové vyúčtování.
          </li>
          <li>
            Zakázáno je: rozesílání spamu, vydávání se za KalkMate nebo Prodávajícího, reklama ve vyhledávačích
            na klíčová slova obsahující značku KalkMate, doporučování sám sobě a zadávání fiktivních objednávek. V případě
            porušení může Prodávající partnerský kód deaktivovat a zrušit neoprávněně připsané provize.
          </li>
          <li>
            Prodávající může změnit podmínky partnerského programu s předstihem 14 dnů, o čemž informuje na stránce.
            Změny se nevztahují na provize připsané před nabytím jejich účinnosti.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "E-maily a newsletter", title: "E-mailové", accent: "zprávy",
      body: (
        <OL>
          <li>
            V souvislosti s objednávkou, účtem nebo partnerským programem zasílá Prodávající transakční a servisní
            zprávy, zejména: potvrzení objednávky a platby, informace o odeslání a doručení, faktury, zprávy týkající se
            účtu a důležité informace o produktu, který Kupující vlastní. Tyto zprávy jsou součástí služby a neobsahují
            reklamu.
          </li>
          <li>
            Pokud objednávka placená BLIKem nebo převodem zůstane nezaplacena, může Prodávající zaslat jednu upomínku
            s odkazem k dokončení platby. Pokud je platba kartou (Stripe) zahájena, ale nedokončena, může Prodávající zaslat
            jednu upomínku (nejvýše jednou za 7 dnů na tutéž adresu). Osoby, které neudělily souhlas se zasíláním obchodních
            sdělení (bod 6), obdrží upomínku bez slev a reklamy. Osoby, které takový souhlas udělily, mohou obdržet upomínku
            obsahující osobní slevový kód podle §13 odst. 2 a — pokud kód nebude využit — jednu další zprávu krátce před
            uplynutím jeho platnosti. Zasílání takových upomínek lze odmítnout prostřednictvím odkazu ve zprávě.
          </li>
          <li>
            Po doručení objednávky může Prodávající zaslat jednu žádost o hodnocení (§11). Zasílání žádostí o hodnocení lze
            odmítnout prostřednictvím odkazu ve zprávě.
          </li>
          <li>
            Prodávající dále zasílá automatické servisní zprávy související s objednávkou, účtem nebo službou, bez reklamy,
            zejména: informaci, že se zásilka připravuje (balí) a že byla odeslána, tipy k nastavení a používání zařízení po
            doručení, upozornění na nízký zůstatek AI tokenů na účtu, zprávy týkající se dárkové karty (§13 odst. 4)
            a odměny v programu „Doporuč kamarádovi“ a zprávy pro účastníky partnerského programu (§9 — např. přehledy
            prodeje a připomenutí zůstatku dostupného k výplatě; přehledy může partner vypnout v panelu).
          </li>
          <li>
            Osoba, která se přihlásí prostřednictvím formuláře „Upozornit mě, až bude k dispozici“, obdrží jednu zprávu,
            jakmile bude produkt opět k dispozici. E-mailová adresa uvedená v tomto formuláři se používá výhradně k tomuto
            účelu a je smazána po odeslání upozornění, nejpozději však 180 dnů od přihlášení. Přihlášení není souhlasem
            s newsletterem.
          </li>
          <li>
            Newsletter (novinky KalkMate, akce a kupóny) je bezplatná služba poskytovaná elektronickou cestou, zasílaná
            výhradně osobám, které udělily samostatný, dobrovolný souhlas — při registraci, v objednávkovém formuláři,
            v zákaznickém panelu nebo v přihlašovacím formuláři na stránce (potvrzený odkazem zaslaným na uvedenou adresu).
            Neudělení souhlasu nemá vliv na možnost zadat objednávku. V rámci newsletteru může Prodávající zasílat také
            automatická obchodní sdělení, zejména uvítací sérii (až tři zprávy během přibližně 7 dnů od přihlášení),
            sezónní kampaně (např. před maturitou nebo začátkem školního roku), pozvánku do programu „Doporuč kamarádovi“
            (§13 odst. 3) a zprávy s osobními slevovými kódy (§13 odst. 2).
          </li>
          <li>
            Osoba, která se přihlásí k newsletteru prostřednictvím formuláře nabízejícího materiál „30 maturitních úloh“
            (PDF), získá k němu přístup po potvrzení přihlášení. Materiál je bezplatný a souhlas s newsletterem je
            dobrovolný — materiál lze stáhnout a kdykoli se odhlásit, aniž by se ztratil přístup ke staženému souboru.
            Materiál je chráněn autorským právem a je určen výhradně k osobnímu studiu.
          </li>
          <li>
            Souhlas s newsletterem lze kdykoli odvolat, bez udání důvodu a bezplatně — prostřednictvím odkazu
            „odhlásit se“ v každé zprávě, v zákaznickém panelu nebo e-mailem na kontakt@kalkmate.pl. Smlouva o poskytování
            služby newsletteru zaniká okamžikem odvolání souhlasu.
          </li>
          <li>
            K přijímání e-mailových zpráv je nutná aktivní e-mailová adresa a e-mailový klient nebo prohlížeč. Reklamace
            týkající se newsletteru lze zasílat na kontakt@kalkmate.pl; Prodávající je vyřizuje do 14 dnů. Zpracování údajů
            popisují <A href="/cs/polityka-prywatnosci#sek-3">Zásady ochrany osobních údajů</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Hodnocení zákazníků", title: "Hodnocení", accent: "zákazníků",
      body: (
        <OL>
          <li>
            Na stránce se zobrazují hodnocení ze dvou zdrojů: (a) hodnocení shromážděná v obchodě kalkmate.pl — formulář
            hodnocení je dostupný výhradně prostřednictvím osobního odkazu zaslaného Kupujícímu e-mailem po doručení
            zaplacené objednávky (odkaz platí 60 dnů, jedno hodnocení na objednávku), což Prodávajícímu umožňuje ověřit, že
            autor produkt koupil a obdržel; (b) dřívější hodnocení zákazníků shromážděná Prodávajícím před spuštěním obchodu
            (formulář hodnocení a tržiště Allegro), zveřejněná výhradně se souhlasem jejich autorů.
          </li>
          <li>
            Označení „ověřený nákup“ dostávají pouze hodnocení ze zdroje (a) a ta hodnocení ze zdroje (b), u nichž
            Prodávající nákup potvrdil. Hodnocení bez označení nebyla ověřena jako nákup. V jiných než polských verzích
            stránky může být text hodnocení strojovým překladem — je pak takto označen a originál je k dispozici.
          </li>
          <li>
            Hodnocení ze zdroje (a) obsahuje hodnocení 1–5 hvězdičkami, nepovinný text (až 1000 znaků) a podpis (až 40 znaků,
            např. jméno a počáteční písmeno příjmení). Zveřejňuje se výhradně se souhlasem autora uděleným ve formuláři,
            spolu s podpisem, hodnocením a datem.
          </li>
          <li>
            Prodávající nemění obsah hodnocení a za jejich přidání neposkytuje slevy, tokeny ani jiné výhody. Prodávající
            může odmítnout zveřejnit nebo odstranit hodnocení, které: se netýká produktu nebo nákupu, obsahuje protiprávní,
            urážlivý nebo vulgární obsah, osobní údaje jiných osob, reklamu nebo odkazy nebo porušuje práva třetích osob.
          </li>
          <li>
            Celkové hodnocení produktu (průměr a počet hodnocení) se vypočítává z hodnocení ze zdroje (a), jakmile jich je
            alespoň pět; do té doby — z hodnocení ze zdroje (b).
          </li>
          <li>Autor může kdykoli požádat o odstranění svého hodnocení e-mailem na kontakt@kalkmate.pl.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Informační obsah a pravidla používání", title: "Informační", accent: "obsah",
      body: (
        <OL>
          <li>
            Obsah zveřejněný na stránce, zejména články blogu (kalkmate.pl/blog), stránka nápovědy a FAQ, má výhradně
            informativní a vzdělávací povahu. Prodávající se snaží o jeho aktuálnost a správnost, nezaručuje však jeho
            úplnost ani vhodnost pro konkrétní účel; ve věcech zkoušek mají přednost sdělení polské Ústřední zkušební komise
            (CKE) a příslušných zkušebních institucí.
          </li>
          <li>
            Řešení generovaná funkcemi AI (kalkulačka, AI Chat, chat na stránce) vytvářejí automaticky modely umělé
            inteligence a mohou obsahovat chyby. Slouží jako podpora učení — uživatel by je měl ověřit. Prodávající
            nezaručuje žádné konkrétní výsledky v učení, testech ani zkouškách, včetně maturity.
          </li>
          <li>
            <B>KalkMate není povolen k použití u maturity, zkoušek, testů ani písemek.</B> Vnášení a používání
            elektronických zařízení (včetně kalkulaček s bezdrátovým připojením a kamerou) během zkoušky zakazují pravidla
            a sdělení CKE (i pravidla jiných zkušebních institucí) a může vést ke zrušení zkoušky. Zařízení je určeno
            k domácímu studiu. Za použití zařízení v rozporu s pravidly zkoušky nebo školním řádem odpovídá uživatel.
          </li>
          <li>
            Obsah stránky (texty, fotografie, grafika, články blogu) je chráněn autorským právem. Lze jej používat v mezích
            povoleného užití, včetně citace úryvků s uvedením zdroje; jiné použití vyžaduje souhlas Prodávajícího.
          </li>
          <li>
            <B>Mobilní aplikace KalkMate</B> (iOS a Android) je bezplatným doplňkem kalkulačky. Připojuje se ke
            kalkulačce přes Bluetooth po spárování kódem z displeje kalkulačky a umožňuje: odesílat úlohy přes
            internet telefonu, když kalkulačka nemá Wi-Fi („Internet přes telefon“), měnit nastavení kalkulačky,
            prohlížet historii, poznámky a testy, upravovat poznámky a aktualizovat software kalkulačky. K používání
            je potřeba telefon s Bluetooth Low Energy, aplikace stažená z App Store nebo Google Play (platí i podmínky
            těchto obchodů) a kalkulačka se softwarem podporujícím Bluetooth. Kalkulačka plně funguje i bez aplikace
            (přes Wi-Fi); Prodávající může funkce aplikace rozvíjet a měnit.
          </li>
          <li>
            Při „Internetu přes telefon“ aplikace předává pouze šifrovaná data mezi kalkulačkou a serverem KalkMate,
            bez přístupu k jejich obsahu (zásady zpracování údajů — Zásady ochrany osobních údajů, bod 3.19). Funkce
            AI fungují za stejných podmínek jako přes Wi-Fi (včetně odečítání AI tokenů z účtu). Data se přenášejí
            přes internetové připojení telefonu — případné poplatky operátora za datové přenosy nese uživatel podle
            svého tarifu (úloha s fotografií má obvykle několik set KB, aktualizace softwaru několik MB).
          </li>
          <li>
            Aktualizaci softwaru přes telefon je vždy nutné potvrdit na kalkulačce; kalkulačka instaluje pouze
            software podepsaný Prodávajícím a před instalací kontroluje stav baterie. Pokud uživatel v nastavení
            kalkulačky zvolí aktualizační kanál „beta“, dostává testovací verze, které mohou obsahovat chyby; ke
            stabilnímu kanálu se může kdykoli vrátit.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Slevové kódy, doporučení a dárkové karty", title: "Slevové kódy", accent: "a dárkové karty",
      body: (
        <OL>
          <li>
            <B>Slevové kódy — obecná pravidla.</B> Slevový kód se zadává v objednávkovém formuláři před platbou. U jedné
            objednávky lze použít jeden kód (slevový kód, partnerský kód, doporučovací kód nebo dárkovou kartu). Sleva se
            vztahuje na cenu produktů, nikoli na náklady na doručení. Kódy nelze vyměnit za hotovost ani jiné plnění;
            podmínky konkrétního kódu (sleva, platnost, počet použití, případné vázání na e-mailovou adresu) jsou uvedeny
            ve zprávě nebo oznámení, kterým byl kód poskytnut. Sleva se uplatní, pokud je kód platný v okamžiku zahájení
            platby.
          </li>
          <li>
            <B>Osobní kódy ve zprávách.</B> Osobní slevové kódy (např. v upomínce nedokončené platby — §10 odst. 2, nebo
            v uvítací sérii newsletteru — §10 odst. 6) se zasílají výhradně osobám, které udělily souhlas se zasíláním
            obchodních sdělení elektronickou cestou. Kód v upomínce nedokončené platby snižuje cenu o 5 %, platí 4 dny od
            odeslání (přesné datum a čas konce platnosti jsou uvedeny ve zprávě), lze jej použít jednou a je{" "}
            <B>vázán na e-mailovou adresu</B>, na kterou byl zaslán — funguje pouze u objednávky zadané s touto adresou.
            Prodávající zasílá na tutéž e-mailovou adresu nejvýše jeden takový kód během 30 dnů. Obdržení kódu není
            zaručeno a na jeho vystavení nevzniká nárok.
          </li>
          <li>
            <B>Program „Doporuč kamarádovi“.</B> Zákazník s účtem a zaplacenou objednávkou obdrží osobní doporučovací kód
            (zobrazený v zákaznickém panelu; pozvánka e-mailem se zasílá pouze se souhlasem s obchodními sděleními).
            Doporučená osoba, která zadá kód nebo použije doporučovací odkaz, získá slevu 5 % na svůj první nákup
            v obchodě. Doporučující osoba obdrží odměnu 500 000 AI tokenů připsaných na zůstatek účtu, jakmile je
            objednávka doporučené osoby zaplacena, uplyne 14 dnů od platby a objednávka nebyla v této době zrušena ani
            vrácena (včetně odstoupení od smlouvy nebo reklamace). Odměna nenáleží za doporučení sebe sama (objednávka
            z účtu nebo e-mailové adresy doporučující osoby) ani v případě, že doporučená osoba již dříve nakoupila. Tokeny
            nelze vyměnit za hotovost. Program „Doporuč kamarádovi“ je oddělen od partnerského programu podle §9.
          </li>
          <li>
            <B>Dárkové karty.</B> Dárkovou kartu lze zakoupit na kalkmate.pl/karta-podarunkowa ve zvolené hodnotě (od 50 PLN
            do 2 000 PLN), placenou v polských zlotých. Kupující uvede jméno a e-mailovou adresu obdarovaného, nepovinný
            vzkaz a datum odeslání (nejpozději 365 dnů od nákupu). Po připsání platby obdrží kupující potvrzení s kódem
            karty a obdarovaný obdrží ve zvolený den (kolem 9:00 polského času) zprávu s kódem. Karta platí 12 měsíců ode
            dne jejího odeslání obdarovanému (datum je uvedeno ve zprávě), lze ji použít jednou a slouží k úhradě
            objednávky v obchodě kalkmate.pl placené v PLN. Pokud hodnota karty převyšuje cenu objednávky, přebytek
            propadá (zbývá uhradit minimální částku provozovatele plateb ve výši 2 PLN). Kartu nelze vyměnit za hotovost
            a nevyužitá hodnota se po uplynutí platnosti nevrací. Kupující, který je spotřebitelem, může od smlouvy
            o koupi karty odstoupit do 14 dnů od nákupu, pokud karta nebyla použita — Prodávající pak vrátí zaplacenou
            částku a kartu zneplatní. Za správnost e-mailové adresy obdarovaného odpovídá kupující.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Závěrečná ustanovení", title: "Závěrečná", accent: "ustanovení",
      body: (
        <OL>
          <li>Ve věcech neupravených těmito obchodními podmínkami se použijí ustanovení polského občanského zákoníku, polského zákona o právech spotřebitelů a polského zákona o poskytování služeb elektronickou cestou.</li>
          <li>
            Prodávající může tyto obchodní podmínky změnit z důležitých důvodů (např. změna právních předpisů, změna
            způsobu platby nebo doručení, zavedení nových služeb). Změny nabývají účinnosti dnem zveřejnění na stránce;
            uživatele s účtem nebo využívající služby trvalé povahy (např. newsletter) informuje Prodávající e-mailem.
            Na smlouvy uzavřené před nabytím účinnosti změn se použijí obchodní podmínky ve znění ke dni uzavření smlouvy.
          </li>
          <li>
            Spory s podnikateli rozhoduje soud příslušný podle sídla Prodávajícího. Spory se spotřebiteli rozhoduje soud
            příslušný podle obecných předpisů; spotřebitel tím není zbaven ochrany, kterou mu poskytují kogentní
            ustanovení práva země jeho obvyklého bydliště. Spotřebitel může využít také mimosoudní způsoby vyřizování
            reklamací a uplatňování nároků, např. pomoc spotřebitelských ombudsmanů nebo spotřebitelských organizací.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "Historie změn", title: "Historie", accent: "změn",
      body: (
        <>
          <P>Znění obchodních podmínek ze dne 21. prosince 2026. Předchozí změny:</P>
          <OL>
            <li><B>2026-12-21</B> — §12 mobilní aplikace KalkMate (Bluetooth, „Internet přes telefon“, aktualizace přes telefon, kanál beta).</li>
            <li><B>2026-12-19</B> — §10 automatické zprávy (servisní a marketingové), upomínka nedokončené platby se slevovým kódem pro osoby se souhlasem, „Upozornit mě, až bude k dispozici“, materiál „30 maturitních úloh“; nový §13 (slevové kódy, program „Doporuč kamarádovi“, dárkové karty); dosavadní §13–14 jsou nyní §14–15.</li>
            <li><B>2026-12-14</B> — §3 platby Stripe/Klarna a rušení nezaplacených objednávek; §4 zahraniční přeprava a celní odbavení; §7 aktualizace pravidel ochrany údajů; nové §10 (e-mailové zprávy a newsletter), §11 (hodnocení zákazníků), §12 (informační obsah, blog, zákaz používání u zkoušek); §13 pravidla změn obchodních podmínek a příslušnost soudu pro spotřebitele.</li>
            <li><B>2026-10-28</B> — §9 partnerský program.</li>
            <li><B>2026-01-01</B> — první znění obchodních podmínek.</li>
          </OL>
          <P>Dřívější znění obchodních podmínek poskytne Prodávající na vyžádání (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Děkujeme za důvěru a za nákup KalkMate. S dotazy k objednávce, vrácení zboží
      nebo reklamaci jsme vám k dispozici na adrese kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "Platné od · 2026-12-21 · znění 2026-12-21 (§12 mobilní aplikace KalkMate; historie změn v §15)",
  otherDocLabel: "→ Zásady ochrany osobních údajů",
  homeLabel: "← Hlavní stránka",
};

export default doc;
