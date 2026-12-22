import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie czeskie pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Zásady ochrany osobních údajů: GDPR a cookies | KalkMate",
  metaDescription:
    "Jak KalkMate chrání vaše údaje: co shromažďujeme a proč, jak dlouho je uchováváme, statistiky bez cookies, Microsoft Clarity, newsletter, chat s AI a vaše práva podle GDPR.",
  badge: "GDPR · v souladu s nařízením EU 2016/679",
  dateLabel: "Aktualizace · 2026-12-22",
  eyebrow: "[ soukromí ] · 14 sekcí",
  h1: "Zásady ochrany",
  h1Accent: "osobních údajů",
  intro: "Jaké údaje shromažďujeme, proč je zpracováváme, kdo k nim má přístup a jak můžete uplatnit svá práva. V souladu s GDPR.",
  bindingNote: (
    <>
      Tento překlad slouží pouze pro vaše pohodlí. Právně závazné je znění v polském jazyce — v případě
      rozporu má přednost <A href="/polityka-prywatnosci">polská verze</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Obecná ustanovení", title: "Obecná", accent: "ustanovení",
      body: (
        <>
          <P>
            Tyto Zásady ochrany osobních údajů stanoví pravidla zpracování a ochrany osobních údajů
            Uživatelů služby KalkMate.pl (dále jen „Služba“), včetně internetového obchodu, zákaznického
            panelu, chatu s asistentem, blogu a služeb dostupných z kalkulačky KalkMate
            (společně jen „Služby“).
          </P>
          <Gap>
            <P>
              Správce klade zvláštní důraz na respektování soukromí Uživatelů
              a bezpečnost jejich osobních údajů. Osobní údaje jsou zpracovávány v souladu
              s nařízením Evropského parlamentu a Rady (EU) 2016/679 ze dne 27. dubna 2016
              (GDPR) a s předpisy polského práva, včetně polského zákona o elektronických komunikacích ze dne
              12. července 2024 (v rozsahu cookies a elektronického marketingu).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Správce údajů", title: "Správce", accent: "údajů",
      body: (
        <>
          <P>
            Správcem osobních údajů shromažďovaných prostřednictvím Služby je <B>Kacper Popko</B>, podnikající
            pod obchodní firmou <B>KAJPA Kacper Popko</B> (dále jen „Správce“):
          </P>
          <CompanyBox
            rows={[
              { label: "DIČ (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Adresa sídla", value: "ul. Zastawie I 37, 16-070 Choroszcz, Polsko" },
              { label: "Zkrácený název", value: "KAJPA", mono: true },
              { label: "E-mail", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Telefon", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              Správce nejmenoval pověřence pro ochranu osobních údajů. Ve věcech zpracování osobních údajů
              můžete Správce kontaktovat:
            </P>
          </Gap>
          <UL>
            <li>e-mailem: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>telefonicky: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>prostřednictvím kontaktního formuláře dostupného na stránce.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Rozsah shromažďovaných údajů", title: "Rozsah", accent: "údajů",
      body: (
        <>
          <P>
            Zpracováváme níže popsané kategorie údajů. Účely, právní základy a doby uchovávání shrnují
            sekce 4 a 5, příjemce sekce 6.
          </P>

          <SubH>3.1. Údaje, které nám poskytnete (objednávka, účet, kontakt)</SubH>
          <UL>
            <li>jméno a příjmení, e-mailová adresa, telefonní číslo,</li>
            <li>adresa výdejního místa InPost (výdejní box Paczkomat) nebo — při zásilce do zahraničí — doručovací adresa (ulice, PSČ, město, země),</li>
            <li>personalizace kusu: zvolený kód pro odemknutí AI a jméno nebo přezdívka tištěné na štítku zařízení,</li>
            <li>slevový nebo partnerský kód použitý v objednávce,</li>
            <li>
              při založení účtu: e-mailová adresa, heslo (uchováváme pouze jeho hash bcrypt), volitelně jméno;
              při přihlášení přes Google — e-mailová adresa, jméno a profilová fotografie předané společností Google,
            </li>
            <li>obsah uložený v účtu: poznámky a testy synchronizované s kalkulačkou, konverzace v AI Chat v panelu (včetně přiložených obrázků), zvolený model AI a jazyk,</li>
            <li>obsah vaší korespondence s námi (e-mail, kontaktní formulář, reklamace).</li>
          </UL>

          <SubH>3.2. Statistiky návštěvnosti (bez cookies)</SubH>
          <P>Při zobrazení stránky odešle váš prohlížeč na náš server krátkou zprávu. Zaznamenáváme:</P>
          <UL>
            <li>hash vaší IP adresy — 16 znaků hashe SHA-256 s tajným klíčem; samotná IP adresa se neukládá,</li>
            <li>informace o prohlížeči (user agent), adresu navštívené stránky (bez parametrů obsahujících tokeny nebo platební údaje) a doménu,</li>
            <li>
              u první stránky návštěvy: odkazující stránku (referrer), parametry kampaně z adresy
              (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) a informaci, zda adresa obsahovala
              identifikátor kliknutí na reklamu (např. <Mono>gclid</Mono>, <Mono>fbclid</Mono> — samotná hodnota se neukládá);
              z toho určujeme zdroj návštěvy (vyhledávač, reklama, sociální sítě, e-mail, chat s AI, doporučující odkaz, přímá návštěva).
            </li>
          </UL>
          <P>
            Tento mechanismus nic neukládá do vašeho zařízení ani z něj nic nečte. Pokud váš prohlížeč odesílá signál
            „Do Not Track“, návštěvy se nezaznamenávají. Hash IP je pseudonymizovaný údaj — považujeme jej za osobní
            údaj. Tyto údaje uchováváme 180 dnů.
          </P>

          <SubH>3.3. Anonymní analytika nákupů</SubH>
          <P>
            Abychom pochopili, ve kterém kroku zákazníci nákup přerušují, počítáme anonymní události: zobrazení vstupní
            stránky, zobrazení sekce nákupu, hloubku posunutí (25/50/75/100 %), zobrazené sekce, kliknutí na označená
            tlačítka, otevřené otázky FAQ, otevření a odeslání objednávkového formuláře, změnu počtu kusů nebo země,
            výsledek ověření slevového kódu (bez samotného kódu), typ chyby ve formuláři, zavření okna objednávky
            zahájení platby a výsledek návratu z platební brány (zaplaceno / čeká / chyba). U každé události ukládáme pouze: jazyk stránky, typ zařízení (telefon/počítač), zemi
            doručení zvolenou ve formuláři, poskytovatele platby, přibližnou dobu od načtení stránky, kanál návštěvy
            název kampaně a její médium (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            Neukládáme IP adresy, user agent, žádný identifikátor osoby, zařízení ani relace, údaje z formulářů ani
            cookies — události jedné osoby nelze vzájemně propojit. Tyto údaje neumožňují vaši identifikaci, proto se
            shromažďují bez ohledu na vaši volbu v cookie banneru. Automaticky se mažou po 395 dnech (13 měsících).
          </P>

          <SubH>3.4. Zdroj objednávky</SubH>
          <P>
            Při zadání objednávky zaznamenáváme, jak jste nás našli — první a poslední návštěvu (kanál, zdroj, médium,
            kampaň, první navštívená stránka, datum). Pokud jste udělili souhlas s analytickými cookies, váš prohlížeč si
            tyto informace pamatuje (klíč <Mono>km-attr</Mono>, až 90 dnů) a odešle je s objednávkou. Bez tohoto souhlasu se
            ve vašem zařízení nic neukládá a zdroj určujeme porovnáním hashe IP objednávky se statistikami návštěvnosti
            z posledních 30 dnů (bod 3.2). Zdroj uchováváme spolu s údaji objednávky a používáme jej pouze k hodnocení
            prodejních kanálů a k vyúčtování partnerského programu — nikoli k reklamě ani profilování.
          </P>

          <SubH>3.5. Transakční údaje</SubH>
          <UL>
            <li>historie objednávek, stav vyřízení, čísla zásilek a stav sledování,</li>
            <li>
              platební údaje — zpracovávané společnostmi Przelewy24 (BLIK, převod, karta) a Stripe (karty a další metody
              zobrazené v platebním formuláři, např. Klarna — u zahraničních objednávek a balíčků AI tokenů); úplná čísla
              platebních karet nikdy nedostáváme ani neukládáme,
            </li>
            <li>faktury a pokladní doklady,</li>
            <li>informace o zůstatku, nákupech a aktivacích AI tokenů (včetně aktivovaných licenčních kódů z krabičky).</li>
          </UL>
          <P>
            Po úspěšném nákupu se může zobrazit okno „Zákaznické recenze Google“ s dotazem, zda chcete od Googlu obdržet
            dotazník o nákupu. Abychom jej mohli zobrazit, předáváme skriptu Google vaši e-mailovou adresu, číslo
            objednávky, zemi doručení a předpokládané datum doručení. Google dotazník zašle pouze tehdy, pokud v tomto okně
            souhlasíte; od té chvíle zpracovává Google údaje jako samostatný správce podle{" "}
            <A href="https://policies.google.com/privacy">zásad ochrany soukromí Google</A>.
          </P>

          <SubH>3.6. Chat s AI asistentem na stránce</SubH>
          <P>Když zahájíte konverzaci v okně chatu na stránce (obchodní podmínky §8), zpracováváme:</P>
          <UL>
            <li>e-mailovou adresu uvedenou při zahájení konverzace,</li>
            <li>obsah vašich zpráv a odpovědí asistenta, s datem a časem,</li>
            <li>adresu podstránky, ze které byla zpráva odeslána, jazyk stránky a informace o prohlížeči (user agent),</li>
            <li>
              <B>pouze pokud jste udělili souhlas s analytickými cookies</B>: průběh návštěvy stránky (navštívené
              podstránky a zobrazené sekce, s časem) a identifikátor konverzace připojovaný k záznamu relace v Microsoft
              Clarity — díky tomu vidíme, co jste hledali, a můžeme lépe odpovědět. Bez tohoto souhlasu se průběh návštěvy
              neshromažďuje.
            </li>
          </UL>
          <P>
            Potvrzení „Nejsem robot“ provádí výpočet ve vašem prohlížeči — nevyužívá služeb externích firem a neukládá
            cookies. Konverzace (bez vaší e-mailové adresy) je předávána poskytovateli modelu AI — Anthropic (Claude),
            záložně OpenRouter (viz sekce 6) — výhradně za účelem vygenerování odpovědi.
          </P>

          <SubH>3.7. Fotografie úloh a řešení z kalkulačky KalkMate</SubH>
          <P>
            Když řešíte úlohu kalkulačkou KalkMate propojenou s vaším účtem, kalkulačka odešle na náš server fotografii
            úlohy pořízenou vestavěnou kamerou (soubor JPEG) nebo text úlohy zadaný z klávesnice. Zpracováváme:
          </P>
          <UL>
            <li>fotografii úlohy nebo zadaný text úlohy a vygenerované řešení, s datem a časem,</li>
            <li>použitá nastavení kalkulačky (jazyk odpovědi, úroveň podrobnosti),</li>
            <li>propojení s vaším účtem — fotografii a řešení přiřazujeme k účtu, se kterým byla kalkulačka propojena v okamžiku odeslání úlohy,</li>
            <li>identifikátor kalkulačky (Device ID), verzi jejího firmwaru, poslední IP adresu, ze které se připojila k serveru, a technický záznam událostí zařízení (např. restarty, chyby Wi-Fi; uchovávají se pouze nejnovější záznamy).</li>
          </UL>
          <P>
            Fotografie slouží k vyřešení úlohy, může však nahodile obsahovat osobní údaje — např. váš rukopis, jméno na
            pracovním listu nebo údaje jiných osob. <B>Fotografujte prosím pouze zadání úlohy</B> — bez jmen, podpisů,
            dokladů a jiných osobních údajů.
          </P>
          <P>
            Fotografii (nebo text úlohy) předáváme prostřednictvím OpenRouter, Inc. (USA) poskytovateli modelu AI — ve
            výchozím nastavení Google (Gemini), a pokud byl v zákaznickém panelu zvolen jiný model, poskytovateli tohoto
            modelu (viz sekce 6 a 7) — výhradně za účelem vygenerování řešení. K dotazu nepřikládáme vaši e-mailovou adresu,
            jméno ani identifikátor kalkulačky. Děje se tak v rámci služby, o kterou žádáte (čl. 6 odst. 1 písm. b) GDPR).
            Fotografie úloh ani řešení nepoužíváme k trénování modelů AI.
          </P>
          <P>
            Fotografie ukládáme na našem serveru. Spolu s historií úloh si je můžete prohlížet v zákaznickém panelu
            a pověřené osoby na straně Správce je mohou prohlížet v administračním panelu — výhradně za účelem diagnostiky
            chyb, vyřizování vašich požadavků a předcházení zneužití (oprávněný zájem, čl. 6 odst. 1 písm. f) GDPR).
            Fotografie se automaticky mažou po 180 dnech od pořízení, dříve pak se smazáním účtu. Historii úloh a řešení
            uchováváme po dobu existence účtu a mažeme ji spolu s ním. Dřívější smazání můžete požadovat e-mailem na{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            Kalkulačku lze převést na jiný účet nejvýše jednou za 30 dní. Abychom to zajistili a zabránili obcházení limitů, ukládáme u kalkulačky identifikátor účtu, se kterým byla naposledy propojena, a datum poslední změny účtu — i po odpojení kalkulačky (oprávněný zájem, čl. 6 odst. 1 písm. f) GDPR). Identifikátor automaticky mažeme 30 dní po odpojení a datum 30 dní po změně účtu. Pokud svůj účet smažete, identifikátor zmizí okamžitě a do konce této lhůty zůstane jen datum. Proti tomuto zpracování můžete vznést námitku e-mailem na{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Vzdálená pomoc na kalkulačce</SubH>
          <P>
            Pokud na kalkulačce sami zapnete „Vzdálenou pomoc“ (Nastavení → WiFi a účet), odesíláme během relace do
            administračního panelu živý náhled obrazovky kalkulačky a pracovník podpory může vzdáleně mačkat klávesy. Po celou
            dobu relace je v rohu obrazovky viditelné označení; relace automaticky vyprší. Náhled obrazovky se nearchivuje —
            každý nový snímek nahrazuje předchozí.
          </P>

          <SubH>3.9. Newsletter a marketingový souhlas</SubH>
          <P>
            Newsletter (novinky, akce a kupóny) zasíláme pouze osobám, které zaškrtly dobrovolný souhlas — při registraci,
            v objednávkovém formuláři nebo v zákaznickém panelu. Jako doklad o souhlasu uchováváme: e-mailovou adresu, datum,
            místo udělení souhlasu, znění souhlasu a IP adresu (u objednávek bez účtu bez IP adresy). Při odesílání
            používáme také vaše jméno a jazyk a odkazy v newsletteru obsahují označení kampaně
            (<Mono>utm_source=newsletter</Mono>), abychom viděli celkový počet návštěv z daného vydání. Otevírání e-mailů
            nesledujeme.
          </P>
          <P>
            K newsletteru se můžete přihlásit i prostřednictvím formuláře na stránce (např. nabízejícího bezplatné PDF
            „30 maturitních úloh“). Takové přihlášení potvrzujete odkazem zaslaným na uvedenou adresu (do potvrzení
            uchováváme adresu, jazyk, zdroj přihlášení a IP adresu — bez potvrzení přibližně 7 dnů); souhlas se zaznamená
            až po potvrzení. Materiál obdržíte po potvrzení a odhlášení vám stažený soubor nebere.
          </P>
          <P>
            Na základě marketingového souhlasu zasíláme také automatické zprávy: uvítací sérii (až tři zprávy během
            přibližně 7 dnů od přihlášení), sezónní kampaně (např. před maturitou nebo začátkem školního roku), pozvánku do
            programu „Doporuč kamarádovi“ a zprávy s osobními slevovými kódy. Osobní kód je uložen v naší databázi spolu
            s e-mailovou adresou, na kterou je vázán (kód funguje pouze u objednávky zadané s touto adresou), datem konce
            platnosti a zprávou, ze které pochází. Odkazy v těchto zprávách obsahují označení typu zprávy
            (<Mono>utm_source=email&amp;utm_medium=flow</Mono>), abychom viděli celkový počet návštěv a objednávek ze zprávy.
          </P>
          <P>
            Souhlas můžete kdykoli odvolat — prostřednictvím odkazu „odhlásit se“ v každé zprávě nebo v zákaznickém panelu.
            Bez souhlasu zasíláme pouze servisní zprávy (bod 3.15), bez reklamního obsahu.
          </P>

          <SubH>3.10. Upomínky platby</SubH>
          <UL>
            <li>
              <B>Objednávky placené BLIKem nebo převodem (Przelewy24)</B>, které zůstanou nezaplacené, obdrží jednu
              e-mailovou upomínku s odkazem k dokončení platby (několik hodin po objednávce). Nezaplacené objednávky se
              automaticky ruší po 30 dnech.
            </li>
            <li>
              <B>Platby kartou (Stripe)</B> — pokud platbu zahájíte a nedokončíte, zaznamenáme vaši e-mailovou adresu,
              jméno, jazyk, zemi, částku a přehled košíku a zašleme <B>jednu</B> upomínku (o 2–48 hodin později, nejvýše
              jednu za 7 dnů). Pokud nemáte aktivní marketingový souhlas (bod 3.9), upomínka neobsahuje slevy ani reklamu
              (základ: oprávněný zájem). Pokud jej máte, může upomínka obsahovat osobní kód na 5 % — platný 4 dny,
              jednorázový, vázaný na vaši e-mailovou adresu (nejvýše jeden takový kód za 30 dnů) — a pokud kód zůstane
              nevyužit, jednu zprávu krátce před koncem jeho platnosti (základ: souhlas). Zpráva obsahuje odkaz
              „odhlásit se“; odhlášení si pamatujeme (pouze e-mailovou adresu), abychom vám už žádnou upomínku nezaslali.
              Záznamy o nedokončených platbách se mažou po 30 dnech.
            </li>
          </UL>

          <SubH>3.11. Žádosti o hodnocení a zveřejňování hodnocení</SubH>
          <P>
            5–14 dnů po doručení zaplacené objednávky můžeme zaslat jednu žádost o hodnocení (nejvýše jednou za 60 dnů na
            jednu adresu; adresy odhlášené z newsletteru neoslovujeme). Pokud hodnocení přidáte, uložíme hodnocení, text,
            podpis (např. „Jan N.“), jazyk a datum. Hodnocení zveřejníme na stránce (s podpisem, hodnocením a datem) pouze se
            souhlasem, který zaškrtnete ve formuláři hodnocení, a po ověření, že je v souladu s obchodními podmínkami.
            Prostřednictvím formuláře obchodu mohou hodnocení přidat pouze osoby, které produkt koupily a obdržely (odkaz
            z objednávky). Zveřejňujeme také dřívější hodnocení zákazníků shromážděná před spuštěním obchodu (formulář
            hodnocení, Allegro) — se jménem a počátečním písmenem příjmení, obcí, hodnocením a datem, pouze se souhlasem
            jejich autorů (obchodní podmínky §11).
          </P>

          <SubH>3.12. Partnerský program</SubH>
          <P>
            Pokud se účastníte partnerského programu (obchodní podmínky §9), zpracováváme váš partnerský kód, objednávky
            zadané s vaším kódem (bez údajů kupujících — vidíte pouze počet a hodnotu), provize a — pro výplaty — jméno
            majitele účtu, číslo bankovního účtu (IBAN) a údaje potřebné pro daňové vyúčtování. Partnerský kód z doporučujícího
            odkazu (<Mono>?ref=</Mono>) si váš prohlížeč pamatuje až 30 dnů, aby se při objednávce uplatnila sleva (sekce 9).
          </P>

          <SubH>3.13. Korespondence a zákaznická podpora</SubH>
          <P>
            Zprávy zaslané na <Mono>kontakt@kalkmate.pl</Mono> nebo prostřednictvím kontaktního formuláře uchováváme v naší
            e-mailové schránce. Abychom mohli odpovědět rychleji, můžeme připravit <B>návrh</B> odpovědi pomocí modelu AI
            (Anthropic — Claude, záložně OpenRouter), kterému předáme zprávu a údaje o vašich objednávkách potřebné
            k odpovědi. Návrh vždy čte, upravuje a odesílá člověk — AI nikdy sama neodesílá zprávy ani nerozhoduje o vaší
            záležitosti.
          </P>

          <SubH>3.14. Zahraniční přeprava a clo</SubH>
          <P>
            U zásilek do zahraničí předáváme přepravci jméno příjemce, doručovací adresu, telefon a e-mail (viz sekce 6).
            U zásilek mimo Evropskou unii dostávají přepravce a celní orgány cílové země také celní dokumenty (popis a hodnotu
            zboží, údaje příjemce) — je to nezbytné pro plnění smlouvy.
          </P>

          <SubH>3.15. Automatické zprávy a záznam o odeslání</SubH>
          <P>
            Některé zprávy se odesílají automaticky, když nastane určitá událost. <B>Servisní zprávy</B> (bez reklamy, za
            účelem plnění smlouvy nebo na základě našeho oprávněného zájmu na péči o zákazníka): informace, že se zásilka
            připravuje (balí) a že byla odeslána, tipy k nastavení a používání kalkulačky po doručení, upozornění na nízký
            zůstatek AI tokenů na vašem účtu (nejvýše jednou za 30 dnů), zprávy týkající se dárkové karty a odměny v programu
            „Doporuč kamarádovi“ a zprávy pro partnery partnerského programu (přehledy prodeje, připomenutí zůstatku
            dostupného k výplatě — přehledy lze vypnout v panelu). <B>Marketingové zprávy</B> (uvítací série, sezónní
            kampaně, pozvánka „Doporuč kamarádovi“, osobní slevové kódy) se zasílají pouze s aktivním souhlasem (bod 3.9).
          </P>
          <P>
            Každé odeslání se zaznamenává v záznamu: e-mailová adresa, typ zprávy, identifikátor události (např. číslo
            objednávky), jazyk, stav a datum. Záznam zajišťuje, že se tatáž zpráva neodešle dvakrát, umožňuje nám prokázat,
            že marketingová zpráva byla odeslána s platným souhlasem, a slouží k počítání odeslaných zpráv. Otevírání e-mailů
            nesledujeme (žádné sledovací pixely).
          </P>

          <SubH>3.16. Upozornění na dostupnost</SubH>
          <P>
            Pokud se přihlásíte prostřednictvím formuláře „Upozornit mě, až bude k dispozici“, uchováváme vaši e-mailovou
            adresu, produkt, jazyk a datum přihlášení výhradně za účelem zaslání jedné zprávy, až bude produkt opět
            v prodeji (základ: čl. 6 odst. 1 písm. b) GDPR — služba na vaši žádost). Přihlášení není souhlasem
            s newsletterem. Adresu smažeme po odeslání upozornění, nejpozději 180 dnů od přihlášení; dříve na žádost.
          </P>

          <SubH>3.17. Dárkové karty</SubH>
          <P>
            Při nákupu dárkové karty zpracováváme jméno a e-mailovou adresu kupujícího, jméno a e-mailovou adresu
            obdarovaného, osobní vzkaz, hodnotu karty, zvolené datum odeslání, platební údaje a kód karty. Adresa
            obdarovaného se používá pouze k zaslání karty ve zvolený den (a případných servisních zpráv týkajících se této
            karty) — nepřidává se do newsletteru. Při uvedení údajů obdarovaného by jej o tom měl kupující informovat;
            obdarovaný může kdykoli uplatnit svá práva (sekce 8).
          </P>

          <SubH>3.18. Program „Doporuč kamarádovi“</SubH>
          <P>
            Zákazník s účtem a zaplacenou objednávkou obdrží osobní doporučovací kód. Když někdo objedná s tímto kódem,
            zaznamenáme propojení: kód, číslo objednávky, účet nebo e-mailovou adresu doporučené osoby, počet tokenů a stav
            odměny (čeká / připsána / zrušena). Ověřujeme, zda doporučená osoba nakupuje poprvé a zda nejde o doporučení sebe
            sama. V panelu vidí doporučující osoba pouze počet doporučení a odměn — bez údajů doporučených osob. Základ:
            čl. 6 odst. 1 písm. b) GDPR (podmínky programu, obchodní podmínky §13).
          </P>
          <P>
            Pronájem kalkulačky a ověření totožnosti pro pronájem bez kauce jsou nabízeny pouze v Polsku a jsou popsány
            v <A href="/polityka-prywatnosci#sek-3">polské verzi</A> těchto zásad.
          </P>
          <SubH>3.19. Mobilní aplikace KalkMate (Bluetooth)</SubH>
          <P>
            Mobilní aplikace KalkMate (iOS a Android) se připojuje k vaší kalkulačce přes Bluetooth Low Energy.
            Umožňuje odesílat úlohy přes internet telefonu, když kalkulačka nemá Wi-Fi („Internet přes telefon“),
            měnit nastavení kalkulačky, prohlížet historii, poznámky a testy v ní uložené, upravovat poznámky a
            aktualizovat software kalkulačky. Funkce Bluetooth fungují bez účtu a přihlášení; přihlášení k účtu
            KalkMate v aplikaci je dobrovolné (viz níže).
          </P>
          <UL>
            <li>
              <B>Párování.</B> Telefon se připojí pouze ke kalkulačce, se kterou byl spárován kódem zobrazeným na
              displeji kalkulačky (režim párování zapnete v nabídce kalkulačky). Spojení Bluetooth je šifrované.
              Kalkulačka si pamatuje nejvýše 3 spárované telefony; můžete je v kalkulačce odebrat a obnovení továrního
              nastavení odebere všechny.
            </li>
            <li>
              <B>Internet přes telefon — bez přístupu k obsahu.</B> Kalkulačka šifruje spojení s naším serverem (TLS)
              po celé cestě, od kalkulačky až k serveru. Aplikace předává pouze šifrovaná data a pouze na servery
              KalkMate (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>) —
              aplikace ani telefon nemají přístup k obsahu úlohy, fotografii, řešení ani k přihlašovacím údajům
              kalkulačky a neukládají je. Úlohu zpracováváme stejně jako přes Wi-Fi (bod 3.7).
            </li>
            <li>
              <B>Co ukládáme na serveru.</B> U úlohy odeslané přes telefon navíc zaznamenáme, že přišla přes aplikaci,
              a platformu a verzi aplikace (např. <Mono>ios/1.0.0</Mono>) — spolu s identifikátorem kalkulačky.
              Poslední IP adresou kalkulačky je pak adresa sítě, kterou používá telefon. Slouží to ke statistikám,
              diagnostice chyb a ochraně před zneužitím (limity požadavků). Při aktualizaci softwaru stahuje aplikace
              soubor přímo z našeho serveru pomocí lístku platného 24 hodin, vydaného pro vaši kalkulačku — server
              tehdy vidí IP adresu telefonu a identifikátor kalkulačky z lístku.
            </li>
            <li>
              <B>Co zůstává v telefonu.</B> Pouze údaje potřebné k opětovnému připojení: párovací klíče Bluetooth
              (spravuje je systém telefonu), identifikátor a název kalkulačky a — pokud se tak rozhodnete — AI kód v
              chráněném úložišti systému (Klíčenka iOS / Android Keystore), odemykaný biometrií nebo kódem telefonu a
              vyloučený ze záloh. Historii, poznámky a testy aplikace pouze zobrazuje, načítá je z kalkulačky a v
              telefonu je neukládá. Soubor aktualizace se uchovává dočasně a maže se po instalaci, nejpozději po 7
              dnech. Aplikace neobsahuje reklamy ani analytické nástroje.
            </li>
            <li>
              <B>Účet KalkMate v aplikaci (iOS, dobrovolné).</B> V aplikaci se můžete přihlásit ke stejnému účtu jako
              v panelu na kalkmate.pl — e-mailem a heslem nebo přes „Přihlásit se přes Apple“ — a také založit účet,
              obnovit heslo (odkaz posíláme e-mailem) a <B>smazat účet přímo v aplikaci</B> (ve stejném rozsahu jako v
              panelu, sekce 8). Po přihlášení aplikace stahuje z našeho serveru a zobrazuje údaje účtu: profil,
              objednávky a stav zásilky, přiřazené kalkulačky, zůstatek a historii AI tokenů, historii řešení,
              poznámky a testy, kód „Doporuč kamarádovi“, údaje partnerského programu a nastavení e-mailových
              upozornění — stejně jako webový panel, aniž by je trvale ukládala v telefonu. Při „Přihlásit se přes
              Apple“ od Apple obdržíme identifikátor účtu Apple (propojený s účtem KalkMate), e-mailovou adresu a —
              pouze při prvním přihlášení a pokud ho sdílíte — jméno; pokud zvolíte „Skrýt můj e-mail“, obdržíme pouze
              přeposílací adresu Apple (<Mono>…@privaterelay.appleid.com</Mono>), na kterou posíláme zprávy týkající
              se účtu. S existujícím účtem propojíme Apple pouze tehdy, když Apple e-mailovou adresu potvrdí. Po
              přihlášení aplikace uchovává token relace (náhodný, platný až 60 dnů, obnovovaný) v Klíčence iOS, pouze
              v tomto zařízení a bez kopie v iCloudu; na serveru ukládáme pouze jeho hash, název zařízení a čas
              posledního použití. Odhlášení, změna nebo obnovení hesla anebo smazání účtu relaci zneplatní. Při
              smazání účtu také odvoláme přístup „Přihlásit se přes Apple“. Aplikace neprodává AI tokeny ani jiný
              obsah — zobrazuje pouze zůstatek.
            </li>
            <li>
              <B>Push oznámení (iOS a Android, volitelné).</B> Pokud po přihlášení povolíte oznámení, uložíme na
              serveru token oznámení tohoto telefonu — od Apple (APNs) na iPhonu, od Google (Firebase Cloud
              Messaging) v Androidu — propojený s účtem a relací aplikace, a také jazyk aplikace a zvolené kategorie
              (objednávky a zásilky, AI tokeny, aktualizace kalkulačky). Oznámení posíláme přes službu Apple Push
              Notification service (iOS) nebo Firebase Cloud Messaging společnosti Google (Android); obsahují např.
              číslo objednávky, stav zásilky, zůstatek tokenů nebo verzi softwaru — nikdy obsah úloh ani řešení.
              Token smažeme při odhlášení, smazání účtu nebo když jej Apple nebo Google označí za neplatný.
              Kategorie vypnete v aplikaci (Účet → Push oznámení), všechna oznámení v nastavení iOS nebo Androidu.
              Právní základ: čl. 6 odst. 1 písm. b) GDPR.
            </li>
            <li>
              <B>Oprávnění.</B> Bluetooth (v Androidu: „Zařízení v okolí“; v Androidu 11 a starším systém k
              vyhledávání zařízení Bluetooth vyžaduje také oprávnění k poloze — aplikace vaši polohu nečte), přístup k
              internetu, oznámení (volitelně — např. informace, že kalkulačka odesílá úlohu přes telefon) a běh na
              pozadí (aby kalkulačka mohla odeslat úlohu, i když aplikace není otevřená; v Androidu je pak zobrazeno
              trvalé oznámení). Oprávnění můžete kdykoli odvolat v nastavení telefonu — kalkulačka dál funguje přes
              Wi-Fi.
            </li>
          </UL>
          <P>
            Aplikaci stahujete z App Store (Apple) nebo Google Play (Google); provozovatelé obchodů zpracovávají údaje
            související se stažením a aktualizací aplikace jako samostatní správci podle vlastních pravidel. Právní
            základ: čl. 6 odst. 1 písm. b) GDPR (služba, o kterou žádáte), a pokud jde o statistiky a ochranu před
            zneužitím, čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Účel a právní základ", title: "Účel", accent: "zpracování",
      body: (
        <>
          <P>Přehled účelů zpracování a jim odpovídajících právních základů podle GDPR.</P>
          <BasisTable
            head={["Účel zpracování", "Právní základ (GDPR)"]}
            rows={[
              ["Plnění kupní smlouvy, včetně personalizace kusu (AI kód, jméno na štítku)", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Zpracování plateb (Przelewy24, Stripe)", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Správa účtu, přihlášení (včetně přes Google), poznámky a testy", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Poskytování služby AI Chat v panelu", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Řešení úloh kalkulačkou KalkMate (odeslání fotografie nebo textu úlohy modelu AI, historie úloh a fotografií v zákaznickém panelu)", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Mobilní aplikace KalkMate: předávání šifrovaných úloh přes telefon, nastavení, poznámky a aktualizace kalkulačky", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Způsob odeslání úlohy (Wi-Fi / telefon, verze aplikace) — statistiky, diagnostika, limity požadavků", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
              ["Uchovávání a prohlížení fotografií úloh za účelem diagnostiky chyb, vyřizování požadavků a předcházení zneužití", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
              ["Omezení změny účtu kalkulačky (identifikátor posledního účtu, datum změny) — zabránění obcházení limitů", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
              ["Vzdálená pomoc na kalkulačce (na vaši žádost)", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Chat s AI asistentem na stránce (konverzace, e-mail, odpověď e-mailem)", "Čl. 6 odst. 1 písm. b) GDPR (služba na vaši žádost)"],
              ["Kontrola konverzací z chatu za účelem zlepšování podpory a asistenta", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
              ["Přiřazení průběhu návštěvy a záznamu Clarity ke konverzaci", "Čl. 6 odst. 1 písm. a) GDPR (souhlas s analytickými cookies)"],
              ["Odesílání produktů, včetně zahraniční přepravy a celního odbavení", "Čl. 6 odst. 1 písm. b) a c) GDPR"],
              ["Určení, uplatňování a obhajoba nároků", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
              ["Vyřizování reklamací a korespondence, včetně návrhů odpovědí s pomocí AI", "Čl. 6 odst. 1 písm. b), c) a f) GDPR"],
              ["Vystavování faktur a dokladů, vedení účetnictví", "Čl. 6 odst. 1 písm. c) GDPR (právní povinnost)"],
              ["Partnerský program (kód, provize, výplaty)", "Čl. 6 odst. 1 písm. b) a c) GDPR"],
              ["Newsletter a obchodní sdělení e-mailem", "Čl. 6 odst. 1 písm. a) GDPR (souhlas) ve spojení s čl. 398 polského zákona o elektronických komunikacích"],
              ["Uchovávání dokladů o marketingovém souhlasu a seznamu odhlášených adres", "Čl. 6 odst. 1 písm. c) a f) GDPR (odpovědnost)"],
              ["Upomínka nezaplacené objednávky (Przelewy24)", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Jedna upomínka nedokončené platby kartou (Stripe) bez slevy", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem; možnost odhlášení)"],
              ["Upomínka nedokončené platby s osobním slevovým kódem, uvítací série, sezónní kampaně, pozvánka „Doporuč kamarádovi“", "Čl. 6 odst. 1 písm. a) GDPR (souhlas) ve spojení s čl. 398 polského zákona o elektronických komunikacích"],
              ["Osobní slevový kód vázaný na e-mailovou adresu (ověření při objednávce)", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Automatické servisní zprávy (odeslání, tipy po nákupu, nízký zůstatek tokenů, zprávy pro partnery)", "Čl. 6 odst. 1 písm. b) a f) GDPR"],
              ["Záznam automatických zpráv (ochrana před duplicitami, odpovědnost za souhlasy)", "Čl. 6 odst. 1 písm. c) a f) GDPR"],
              ["Upozornění na dostupnost", "Čl. 6 odst. 1 písm. b) GDPR (služba na vaši žádost)"],
              ["Dárková karta (kupující a obdarovaný)", "Čl. 6 odst. 1 písm. b) GDPR; údaje obdarovaného — čl. 6 odst. 1 písm. f) GDPR (doručení karty)"],
              ["Program „Doporuč kamarádovi“ (kód, sleva, odměna v tokenech)", "Čl. 6 odst. 1 písm. b) GDPR"],
              ["Žádost o hodnocení po doručení", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
              ["Zveřejnění hodnocení s podpisem", "Čl. 6 odst. 1 písm. a) GDPR (souhlas)"],
              ["Statistiky návštěvnosti bez cookies (hash IP, stránka, zdroj návštěvy)", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
              ["Určení zdroje objednávky ze statistik návštěvnosti", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
              ["Zapamatování zdroje návštěvy v prohlížeči (km-attr) a Microsoft Clarity", "Čl. 6 odst. 1 písm. a) GDPR (souhlas s analytickými cookies)"],
              ["Anonymní analytika nákupů (trychtýř)", "Anonymní údaje — GDPR se nepoužije"],
              ["Zálohy, zabezpečení, omezování počtu požadavků, předcházení zneužití", "Čl. 6 odst. 1 písm. f) GDPR (oprávněný zájem)"],
            ]}
          />
          <Gap>
            <P>
              Poskytnutí údajů je dobrovolné, ale nezbytné k uzavření a plnění smlouvy (např. bez doručovací adresy nemůžeme
              objednávku odeslat). Poskytnutí údajů pro newsletter a hodnocení je zcela dobrovolné.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Doba uchovávání", title: "Doba", accent: "uchovávání",
      body: (
        <>
          <P>
            Osobní údaje uchováváme po dobu vyžadovanou právními předpisy nebo po dobu nezbytnou k dosažení účelů
            zpracování:
          </P>
          <ULWide>
            <li><B>Transakční údaje, faktury a doklady:</B> 5 let od konce kalendářního roku, v němž vznikla daňová povinnost.</li>
            <li><B>Údaje týkající se smlouvy:</B> po dobu trvání smlouvy a po dobu vyžadovanou právními předpisy (např. 6 let v souvislosti s promlčením nároků).</li>
            <li><B>Zdroj objednávky:</B> spolu s údaji objednávky.</li>
            <li><B>Účet, poznámky, testy:</B> do smazání účtu (můžete to provést sami v panelu). Objednávky se poté uchovávají bez propojení s účtem, v rozsahu vyžadovaném právními předpisy.</li>
            <li><B>Údaje související s AI tokeny</B> (zůstatek, nákupy balíčků, aktivované kódy)<B>:</B> po dobu existence účtu a 3 roky po jeho smazání.</li>
            <li><B>Historie AI Chat:</B> do smazání konverzace nebo účtu uživatelem.</li>
            <li><B>Fotografie úloh z kalkulačky:</B> 180 dnů od pořízení, poté se automaticky mažou; dříve — se smazáním účtu nebo na vaši žádost.</li>
            <li><B>Způsob odeslání úlohy</B> (Wi-Fi / telefon, verze aplikace)<B>:</B> spolu s historií úloh; poslední způsob připojení kalkulačky — spolu s údaji kalkulačky.</li>
            <li><B>Historie úloh a řešení z kalkulačky</B> (zadaný text úlohy, řešení, datum)<B>:</B> po dobu existence účtu; maže se spolu s účtem nebo dříve na vaši žádost.</li>
            <li><B>Propojení kalkulačky s účtem:</B> identifikátor posledního účtu — 30 dní po odpojení kalkulačky (při smazání účtu se odstraní okamžitě); datum poslední změny účtu — 30 dní od změny.</li>
            <li><B>Statistiky návštěvnosti</B> (hash IP, prohlížeč, stránky, zdroj návštěvy)<B>:</B> 180 dnů, poté se automaticky mažou.</li>
            <li><B>Anonymní analytika nákupů:</B> 395 dnů (13 měsíců), poté se automaticky maže.</li>
            <li><B>Microsoft Clarity</B> (pouze se souhlasem)<B>:</B> podle pravidel společnosti Microsoft — záznamy relací zpravidla až 30 dnů, agregované údaje až 13 měsíců.</li>
            <li><B>Newsletter:</B> do odvolání souhlasu. Doklad o souhlasu a jeho odvolání uchováváme po dobu promlčení nároků (až 6 let) nebo do smazání účtu; adresa odhlášená z newsletteru nebo upomínek zůstává na seznamu odhlášených, abychom na ni už nepsali.</li>
            <li><B>Nedokončené platby kartou:</B> 30 dnů.</li>
            <li><B>Záznam automatických zpráv:</B> 24 měsíců od odeslání, poté se automaticky maže.</li>
            <li><B>Osobní slevové kódy vázané na e-mailovou adresu:</B> adresa se od kódu automaticky odstraní 24 měsíců po konci jeho platnosti; kód použitý v objednávce zůstává v údajích objednávky.</li>
            <li><B>Přihlášky „Upozornit mě, až bude k dispozici“:</B> do odeslání upozornění, nejdéle 180 dnů.</li>
            <li><B>Nepotvrzená přihlášení k newsletteru:</B> do vypršení potvrzovacího odkazu (7 dnů), poté se automaticky mažou (nejpozději následující den).</li>
            <li><B>Dárkové karty:</B> jako transakční údaje — 5 let od konce kalendářního roku, v němž byla karta zaplacena.</li>
            <li><B>Program „Doporuč kamarádovi“:</B> po dobu existence účtu doporučující osoby; údaje o odměně (tokenech) — jako údaje související s AI tokeny.</li>
            <li><B>Hodnocení:</B> zveřejněné hodnocení — do jeho odstranění na vaši žádost (nebo námi); ostatní údaje žádosti o hodnocení — spolu s údaji objednávky.</li>
            <li><B>Konverzace z chatu na stránce</B> (e-mail, obsah, průběh návštěvy)<B>:</B> 12 měsíců od poslední zprávy v konverzaci, poté se automaticky mažou; dříve na vaši žádost.</li>
            <li><B>E-mailová korespondence:</B> po dobu potřebnou k vyřízení záležitosti a poté do uplynutí promlčecí lhůty případných nároků.</li>
            <li><B>Partnerský program:</B> po dobu účasti; údaje k výplatám — 5 let od konce daňového roku.</li>
            <li><B>Zálohy databáze:</B> zálohy na serveru — 30 dnů (vždy alespoň 7 nejnovějších); zálohy mimo server (na vlastním soukromém serveru Správce v Polsku) — 90 dnů. Údaje smazané z databáze mizí ze záloh při jejich rotaci.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Zpřístupnění údajů", title: "Zpřístupnění", accent: "údajů",
      body: (
        <>
          <P>Osobní údaje mohou být zpřístupněny těmto kategoriím příjemců:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznaň, Polsko – provozovatel plateb BLIK, převodů a karet.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Irsko) – provozovatel plateb kartami a dalšími metodami u zahraničních objednávek a balíčků AI tokenů. Pokud zvolíte platbu později přes <B>Klarna</B>, zpracovává Klarna vaše údaje jako samostatný správce (mj. za účelem posouzení úvěruschopnosti).</li>
            <li><B>InPost</B> – doručování do výdejních boxů; mapa pro výběr výdejního boxu (InPost Geowidget) se načítá ze serverů InPost teprve tehdy, když ji otevřete v objednávkovém formuláři.</li>
            <li><B>Zprostředkovatelé zásilek a přepravci</B> – Base Courier (dříve BLPaczka) a Furgonetka (objednání přepravy) a přepravci doručující zásilku (InPost, DPD, UPS, GLS a další uvedení v oznámení o odeslání); u zásilek mimo EU — také celní zástupci a orgány cílové země.</li>
            <li><B>Poskytovatel e-mailového hostingu</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Polsko (KRS 0000939910, NIP 9721323212) (odesílání transakčních e-mailů a newsletteru, schránka kontakt@kalkmate.pl).</li>
            <li><B>Poskytovatel serveru (VPS)</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Polsko (KRS 0000220286, NIP 8992520556), datové centrum v Miláně (Itálie, EU) (ukládání databáze, fotografií úloh a souborů Služby).</li>
            <li><B>OpenRouter, Inc.</B> (USA) – zprostředkovatel přístupu k modelům AI; dostává zprávy z AI Chat v panelu a fotografie a texty úloh odeslané z kalkulačky KalkMate (bod 3.7) a záložně — zprávy z chatu na stránce. E-mailovou adresu mu nepředáváme.</li>
            <li><B>Poskytovatelé modelů AI</B> (prostřednictvím OpenRouter) – ve výchozím nastavení Google (Gemini); pokud byl v zákaznickém panelu zvolen jiný model — jeho poskytovatel (aktuálně jsou na výběr mj. modely Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI a Perplexity) nebo subjekt, který daný model zpřístupňuje jménem OpenRouter. Dostávají obsah dotazu, včetně fotografie nebo textu úlohy z kalkulačky, výhradně za účelem vygenerování odpovědi; v nastavení OpenRouter jsme vypnuli používání dotazů k trénování modelů a modely DeepSeek a Qwen poskytují poskytovatelé vybraní společností OpenRouter, nikoli jejich čínští vývojáři.</li>
            <li><B>Anthropic, PBC</B> (USA) – model AI Claude: odpovědi v chatu na stránce (bod 3.6), návrhy odpovědí na korespondenci (bod 3.13) a překlad obsahu newsletteru.</li>
            <li><B>Google</B> – přihlášení účtem Google (pokud jej zvolíte), okno „Zákaznické recenze Google“ po nákupu (bod 3.5) a doručování push oznámení v Androidu — Firebase Cloud Messaging (pokud je zapnete, bod 3.19).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – analytický nástroj (teplotní mapy, záznamy relací) používaný výhradně po udělení souhlasu s analytickými cookies — viz sekce 9.</li>
            <li><B>Poskytovatel účetního softwaru</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Varšava, Polsko (KRS 0000424600, NIP 5222885734) — online účetní systém (vedení účetnictví, údaje na fakturách).</li>
            <li><B>Subjekty oprávněné ze zákona</B> – orgány veřejné moci, včetně daňových a celních orgánů, a soudy (pokud to vyžadují právní předpisy).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              Subjekty, které zpracovávají údaje naším jménem, tak činí na základě smluv o zpracování osobních údajů a jsou
              povinny zachovávat jejich důvěrnost a uplatňovat odpovídající bezpečnostní opatření. Provozovatelé plateb,
              přepravci, Google (v případě dotazníku), Klarna a orgány veřejné moci mohou být samostatnými správci — údaje
              pak zpracovávají podle vlastních pravidel. Osobní údaje neprodáváme.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Předávání mimo EHP", title: "Předávání", accent: "mimo EHP",
      body: (
        <>
          <P>
            Někteří příjemci (mj. OpenRouter, Anthropic, poskytovatelé modelů AI, Google, Microsoft a americké společnosti
            skupiny Stripe) mohou zpracovávat údaje mimo Evropský hospodářský prostor (EHP), zejména v USA. V takových
            případech:
          </P>
          <UL>
            <li>předávání probíhá na základě rozhodnutí Evropské komise o odpovídající ochraně (u subjektů certifikovaných v rámci EU-US Data Privacy Framework) nebo standardních smluvních doložek schválených Evropskou komisí,</li>
            <li>při odeslání objednávky do země mimo EHP předáváme údaje příjemce přepravci a celním orgánům této země, protože je to nezbytné pro plnění smlouvy (čl. 49 odst. 1 písm. b) GDPR).</li>
          </UL>
          <Gap>
            <P>Kopii použitých záruk můžete získat e-mailem na <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Práva uživatelů", title: "Práva", accent: "uživatelů",
      body: (
        <>
          <P>Podle GDPR máte tato práva:</P>

          <SubH>8.1. Přístup k údajům — čl. 15 GDPR</SubH>
          <P>
            Máte právo získat potvrzení, zda zpracováváme vaše osobní údaje, a pokud ano — získat k nim přístup a obdržet
            jejich kopii.
          </P>

          <SubH>8.2. Oprava — čl. 16 GDPR</SubH>
          <P>Máte právo požadovat bezodkladnou opravu nepřesných údajů nebo doplnění neúplných údajů.</P>

          <SubH>8.3. Výmaz („právo být zapomenut“) — čl. 17 GDPR</SubH>
          <P>
            V určitých případech máte právo požadovat výmaz osobních údajů. Účet můžete smazat sami v zákaznickém panelu —
            smažeme pak účet, poznámky, testy, konverzace v AI Chat, historii úloh a fotografie z kalkulačky a souhlasy;
            objednávky uchováváme v rozsahu vyžadovaném právními předpisy.
          </P>

          <SubH>8.4. Omezení zpracování — čl. 18 GDPR</SubH>
          <P>V určitých situacích můžete požadovat omezení zpracování údajů.</P>

          <SubH>8.5. Přenositelnost údajů — čl. 20 GDPR</SubH>
          <P>
            Máte právo získat své údaje ve strukturovaném, běžně používaném a strojově čitelném formátu a předat je jinému
            správci.
          </P>

          <SubH>8.6. Námitka — čl. 21 GDPR</SubH>
          <P>
            Máte právo vznést námitku proti zpracování údajů pro účely marketingu nebo na základě oprávněného zájmu (např.
            statistiky návštěvnosti, určení zdroje objednávky, upomínky platby, žádosti o hodnocení, automatické servisní
            zprávy). Upomínky platby a žádosti o hodnocení můžete odmítnout prostřednictvím odkazu ve zprávě.
          </P>

          <SubH>8.7. Odvolání souhlasu — čl. 7 odst. 3 GDPR</SubH>
          <P>
            Pokud zpracování probíhá na základě souhlasu, můžete jej kdykoli odvolat (newsletter — odkaz „odhlásit se“ nebo
            zákaznický panel; analytické cookies — sekce 9; zveřejnění hodnocení — e-mailem). Odvolání nemá vliv na
            zákonnost zpracování před jeho odvoláním.
          </P>

          <SubH>8.8. Stížnost u dozorového úřadu — čl. 77 GDPR</SubH>
          <P>
            Máte právo podat stížnost u předsedy polského Úřadu pro ochranu osobních údajů (PUODO) nebo u dozorového úřadu
            v zemi vašeho bydliště, pokud se domníváte, že zpracování vašich údajů porušuje GDPR.
          </P>
          <InfoBox title="PUODO · kontakt">
            ul. Stawki 2, 00-193 Warszawa, Polsko<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>Pro uplatnění výše uvedených práv nás prosím kontaktujte e-mailem nebo prostřednictvím kontaktního formuláře.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookies", title: "Cookies", accent: "",
      body: (
        <>
          <SubH>9.1. Co jsou cookies a úložiště prohlížeče</SubH>
          <P>
            Cookies jsou malé textové soubory ukládané do zařízení uživatele při návštěvě webové stránky. Podobně funguje
            úložiště prohlížeče (localStorage, sessionStorage) — níže popisujeme obojí společně.
          </P>

          <SubH>9.2. Kategorie a souhlas</SubH>
          <ULWide>
            <li><B>Nezbytné</B> — potřebné pro funkce, o které žádáte (přihlášení, košík, objednávkový formulář, platba, chat, zapamatování vaší volby v banneru). Nevyžadují souhlas.</li>
            <li><B>Analytické</B> — Microsoft Clarity (teplotní mapy, záznamy relací), zapamatování zdroje návštěvy a průběh návštěvy připojený ke konverzaci v chatu. Používáme je <B>pouze poté, co kliknete na „Přijmout vše“</B> v banneru souhlasu.</li>
          </ULWide>
          <P>
            Nepoužíváme reklamní cookies ani pixely reklamních sítí. Statistiky návštěvnosti (bod 3.2) a anonymní analytika
            nákupů (bod 3.3) fungují bez cookies a bez ukládání čehokoli do vašeho zařízení.
          </P>

          <SubH>9.3. Seznam cookies a klíčů úložiště prohlížeče</SubH>
          <DataTable
            head={["Název", "Typ", "Účel", "Doba", "Kategorie"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "vaše volba v banneru souhlasu (verze, volba, datum)", "do změny", "nezbytné"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "cookie (HttpOnly)", "relace přihlášeného uživatele", "30 dnů", "nezbytné"],
              ["next-auth.csrf-token, next-auth.callback-url (také s předponou __Host- / __Secure-)", "cookie", "ochrana CSRF při přihlášení, návrat po přihlášení", "relace prohlížeče", "nezbytné"],
              ["next-auth.state, next-auth.pkce.code_verifier", "cookie", "zabezpečení přihlášení přes Google", "až 15 min", "nezbytné"],
              ["km_post_auth_redirect", "localStorage", "návrat na správnou stránku po registraci nebo potvrzení e-mailu", "24 h", "nezbytné"],
              ["km_cart", "localStorage", "obsah košíku", "do vyprázdnění košíku", "nezbytné"],
              ["km_checkout_ctx", "sessionStorage", "země a e-mail z formuláře během přesměrování na platbu", "do zavření karty", "nezbytné"],
              ["__stripe_mid, __stripe_sid", "cookie (Stripe)", "ochrana plateb kartou před podvody — nastavuje Stripe po otevření objednávkového formuláře (nebo po souhlasu s analytikou, když se zobrazí zpráva o platbě Klarna)", "1 rok / 30 min", "nezbytné"],
              ["km_ref", "localStorage", "partnerský kód z doporučujícího odkazu, aby se při objednávce uplatnila sleva", "30 dnů", "nezbytné (na vaši žádost — návštěva přes odkaz s kódem)"],
              ["kalkmate-panel-lang", "localStorage", "jazyk zákaznického panelu", "do změny", "nezbytné"],
              ["km-support-chat", "localStorage", "identifikátor vaší konverzace v chatu (pokračování po obnovení stránky)", "do kliknutí na „Ukončit“", "nezbytné"],
              ["km-support-journey", "sessionStorage", "průběh návštěvy připojený ke konverzaci v chatu (bod 3.6)", "do zavření karty", "analytické (souhlas)"],
              ["km-attr", "localStorage", "první a poslední zdroj návštěvy, odesílaný s objednávkou (bod 3.4)", "90 dnů", "analytické (souhlas)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "cookie (Microsoft Clarity)", "rozpoznání vracejících se uživatelů, záznamy relací, teplotní mapy", "relace až 1 rok (podle Microsoftu)", "analytické (souhlas)"],
            ]}
          />
          <P>
            Okno „Zákaznické recenze Google“ po nákupu (bod 3.5) načítá skript Google, který může nastavit vlastní cookies
            Google podle jeho zásad. Administrační panel (pouze pro personál) používá samostatnou cookie relace.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity se načítá výhradně po udělení souhlasu s analytickými cookies v banneru souhlasu („Přijmout
            vše“). Nenahráváme zákaznický panel, stránky přihlášení a registrace, párování kalkulačky ani formulář hodnocení
            a nahrávání se zastaví, když adresa stránky obsahuje tokeny nebo platební údaje. Údaje zpracovává Microsoft
            Corporation v souladu se{" "}
            <A href="https://learn.microsoft.com/en-us/clarity/faq">zásadami ochrany osobních údajů Microsoft Clarity</A>.
          </P>

          <SubH>9.5. Změna rozhodnutí a správa cookies</SubH>
          <P>
            Souhlas můžete kdykoli změnit nebo odvolat prostřednictvím odkazu „Nastavení cookies“ v zápatí každé stránky —
            banner souhlasu se znovu zobrazí; po volbě „Jen nezbytné“ smažeme analytické cookies a údaje uložené ve vašem
            prohlížeči a analytické nástroje přestanou fungovat. Cookies můžete také blokovat v nastavení prohlížeče;
            vypnutí nezbytných cookies však může znemožnit přihlášení, používání košíku nebo zadání objednávky.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Bezpečnost údajů", title: "Bezpečnost", accent: "",
      body: (
        <>
          <P>Uplatňujeme vhodná technická a organizační opatření k ochraně osobních údajů před:</P>
          <UL>
            <li>neoprávněným přístupem,</li>
            <li>ztrátou,</li>
            <li>zničením,</li>
            <li>neoprávněnou změnou,</li>
            <li>neoprávněným zpřístupněním.</li>
          </UL>
          <Gap size={5}>
            <P>Uplatňujeme zejména:</P>
          </Gap>
          <UL>
            <li>šifrování SSL/TLS (HTTPS), také mezi kalkulačkou a serverem,</li>
            <li>šifrované spojení Bluetooth s mobilní aplikací, dostupné pouze pro telefony spárované kódem z displeje kalkulačky; úlohy odesílané přes telefon jsou šifrovány po celé cestě mezi kalkulačkou a serverem (bod 3.19),</li>
            <li>bezpečné ukládání hesel (bcrypt se solí),</li>
            <li>zabezpečení relací uživatelů (cookies HttpOnly, Secure),</li>
            <li>pseudonymizaci IP adres ve statistikách (hash s tajným klíčem),</li>
            <li>omezení přístupu k údajům na pověřené osoby, s dvoufázovým přihlášením do administračního panelu,</li>
            <li>limity počtu požadavků a ochranu před boty,</li>
            <li>pravidelné aktualizace softwaru a systému,</li>
            <li>monitorování bezpečnosti infrastruktury,</li>
            <li>denní zálohy databáze s přístupem omezeným na Správce.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automatizace a profilování", title: "Automatizace", accent: "",
      body: (
        <>
          <P>
            V rámci Služby nepoužíváme automatizované rozhodování, včetně profilování, které by mělo vůči Uživatelům právní
            účinky nebo by se jich obdobným způsobem významně dotýkalo.
          </P>
          <Gap>
            <P>
              AI Chat v panelu, řešení úloh z kalkulačky a asistent v chatu na stránce jsou podpůrné nástroje, které
              odpovídají na dotazy uživatelů, ale nepřijímají automatizovaná rozhodnutí s právními účinky. Průběh návštěvy
              přiřazený ke konverzaci (pouze se souhlasem) slouží výhradně k přizpůsobení odpovědi a zlepšování stránky.
              Zdroj objednávky a statistiky návštěvnosti slouží pouze k hodnocení prodejních kanálů — nevytváříme z nich
              profily zákazníků ani necílíme reklamu. O tom, že komunikujete s AI, vás informujeme v okně chatu.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Údaje dětí", title: "Údaje", accent: "dětí",
      body: (
        <>
          <P>
            Službu KalkMate.pl mohou používat nezletilé osoby (studenti středních škol). Pokud uživatel nedovršil 18 let,
            vyžaduje nákup kalkulačky a používání AI Chat souhlas rodiče nebo zákonného zástupce.
          </P>
          <Gap>
            <P>
              Vědomě neshromažďujeme osobní údaje dětí mladších 13 let bez souhlasu rodičů/zákonných zástupců. Osoba
              mladší 16 let může udělit souhlas s newsletterem, zveřejněním hodnocení nebo analytickými cookies pouze se
              souhlasem rodiče nebo zákonného zástupce.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Změny zásad", title: "Změny", accent: "zásad",
      body: (
        <>
          <P>
            Tyto Zásady ochrany osobních údajů se mohou měnit v souvislosti s vývojem technologií, změnami právních předpisů
            nebo změnami v činnosti Služby.
          </P>
          <Gap>
            <P>O všech podstatných změnách budeme Uživatele informovat prostřednictvím:</P>
          </Gap>
          <UL>
            <li>oznámení na hlavní stránce Služby,</li>
            <li>e-mailové zprávy (pro registrované uživatele).</li>
          </UL>
          <Gap>
            <P>
              Aktuální verze Zásad ochrany osobních údajů je vždy k dispozici na adrese:{" "}
              <A href="/cs/polityka-prywatnosci">kalkmate.pl/cs/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Historie změn</SubH>
          <UL>
            <li><B>2026-12-22</B> — push oznámení v Androidu přes Firebase Cloud Messaging společnosti Google (bod 3.19, sekce 6); omezení změny účtu kalkulačky: identifikátor posledního účtu a datum změny (bod 3.7, sekce 4 a 5).</li>
            <li><B>2026-12-21</B> — mobilní aplikace KalkMate: Bluetooth, „Internet přes telefon“, aktualizace přes telefon, oprávnění, účet KalkMate v aplikaci pro iOS s „Přihlásit se přes Apple“ a mazáním účtu (bod 3.19, sekce 4, 5 a 10).</li>
            <li><B>2026-12-19</B> — automatické zprávy (servisní a marketingové) a záznam o odeslání (bod 3.15), upomínka nedokončené platby s kódem na 5 % pro osoby se souhlasem (bod 3.10), formulář přihlášení k newsletteru a materiál „30 maturitních úloh“ (bod 3.9), upozornění na dostupnost (bod 3.16), dárkové karty (bod 3.17), program „Doporuč kamarádovi“ (bod 3.18); nové doby uchovávání (sekce 5).</li>
            <li><B>2026-12-14</B> — statistiky návštěvnosti bez cookies, anonymní analytika nákupů, zdroj objednávky, newsletter a marketingový souhlas, upomínky platby, žádosti o hodnocení, Zákaznické recenze Google, Anthropic (Claude), přepravci a clo, vzdálená pomoc, seznam cookies a úložiště prohlížeče; opravené údaje poskytovatelů (e-mail, databáze).</li>
            <li><B>2026-12-02</B> — fotografie úloh z kalkulačky.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Kontakt", title: "Kontakt", accent: "",
      body: (
        <>
          <P>Veškeré dotazy týkající se zpracování osobních údajů a uplatňování vašich práv prosím směřujte na:</P>
          <UL>
            <li>E-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Telefon: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li><A href="/cs/pomoc#kontakt">Kontaktní formulář</A>{" "}dostupný na stránce.</li>
          </UL>
          <Gap size={5}>
            <P>Odpovídáme bez zbytečného odkladu, nejpozději do jednoho měsíce od obdržení žádosti (čl. 12 odst. 3 GDPR).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Děkujeme za důvěru a za používání KalkMate.pl. Ochraně vašeho soukromí a bezpečnosti vašich osobních údajů
      věnujeme zvláštní pozornost.
    </>
  ),
  footerNote: "Poslední aktualizace · 2026-12-22 (push oznámení v Androidu)",
  otherDocLabel: "→ Obchodní podmínky",
  homeLabel: "← Hlavní stránka",
};

export default doc;
