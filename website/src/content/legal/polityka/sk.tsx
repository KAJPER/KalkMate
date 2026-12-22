import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie slowackie pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Ochrana osobných údajov: GDPR a cookies | KalkMate",
  metaDescription:
    "Ako KalkMate chráni vaše údaje: čo zbierame a prečo, ako dlho ich uchovávame, štatistiky bez cookies, Microsoft Clarity, newsletter, chat s AI a vaše práva podľa GDPR.",
  badge: "GDPR · v súlade s nariadením EÚ 2016/679",
  dateLabel: "Aktualizácia · 2026-12-22",
  eyebrow: "[ súkromie ] · 14 sekcií",
  h1: "Ochrana",
  h1Accent: "osobných údajov",
  intro: "Aké údaje zbierame, prečo ich spracúvame, kto k nim má prístup a ako môžete uplatniť svoje práva. V súlade s GDPR.",
  bindingNote: (
    <>
      Tento preklad slúži iba pre vaše pohodlie. Právne záväzné je znenie v poľskom jazyku — v prípade
      rozporu má prednosť <A href="/polityka-prywatnosci">poľská verzia</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Všeobecné ustanovenia", title: "Všeobecné", accent: "ustanovenia",
      body: (
        <>
          <P>
            Tieto zásady ochrany osobných údajov stanovujú pravidlá spracúvania a ochrany osobných údajov
            Používateľov služby KalkMate.pl (ďalej len „Služba“), vrátane internetového obchodu, zákazníckeho
            panela, chatu s asistentom, blogu a služieb dostupných z kalkulačky KalkMate
            (spolu len „Služby“).
          </P>
          <Gap>
            <P>
              Prevádzkovateľ kladie osobitný dôraz na rešpektovanie súkromia Používateľov
              a bezpečnosť ich osobných údajov. Osobné údaje sa spracúvajú v súlade
              s nariadením Európskeho parlamentu a Rady (EÚ) 2016/679 z 27. apríla 2016
              (GDPR) a s predpismi poľského práva vrátane poľského zákona o elektronických komunikáciách
              z 12. júla 2024 (v rozsahu cookies a elektronického marketingu).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Prevádzkovateľ údajov", title: "Prevádzkovateľ", accent: "údajov",
      body: (
        <>
          <P>
            Prevádzkovateľom osobných údajov získavaných prostredníctvom Služby je <B>Kacper Popko</B>, podnikajúci
            pod obchodným menom <B>KAJPA Kacper Popko</B> (ďalej len „Prevádzkovateľ“):
          </P>
          <CompanyBox
            rows={[
              { label: "DIČ (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Adresa sídla", value: "ul. Zastawie I 37, 16-070 Choroszcz, Poľsko" },
              { label: "Skrátený názov", value: "KAJPA", mono: true },
              { label: "E-mail", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Telefón", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              Prevádzkovateľ nevymenoval zodpovednú osobu. Vo veciach spracúvania osobných údajov môžete
              Prevádzkovateľa kontaktovať:
            </P>
          </Gap>
          <UL>
            <li>e-mailom: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>telefonicky: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>prostredníctvom kontaktného formulára dostupného na stránke.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Rozsah získavaných údajov", title: "Rozsah", accent: "údajov",
      body: (
        <>
          <P>
            Spracúvame nižšie opísané kategórie údajov. Účely, právne základy a doby uchovávania zhŕňajú sekcie 4 a 5,
            príjemcov sekcia 6.
          </P>

          <SubH>3.1. Údaje, ktoré nám poskytnete (objednávka, účet, kontakt)</SubH>
          <UL>
            <li>meno a priezvisko, e-mailová adresa, telefónne číslo,</li>
            <li>adresa výdajného miesta InPost (výdajný box Paczkomat) alebo — pri zásielke do zahraničia — doručovacia adresa (ulica, PSČ, mesto, krajina),</li>
            <li>personalizácia kusu: zvolený kód na odomknutie AI a meno alebo prezývka tlačené na štítku zariadenia,</li>
            <li>zľavový alebo partnerský kód použitý v objednávke,</li>
            <li>
              pri založení účtu: e-mailová adresa, heslo (uchovávame iba jeho hash bcrypt), voliteľne meno;
              pri prihlásení cez Google — e-mailová adresa, meno a profilová fotografia poskytnuté spoločnosťou Google,
            </li>
            <li>obsah uložený v účte: poznámky a testy synchronizované s kalkulačkou, konverzácie v AI Chat v paneli (vrátane priložených obrázkov), zvolený model AI a jazyk,</li>
            <li>obsah vašej korešpondencie s nami (e-mail, kontaktný formulár, reklamácia).</li>
          </UL>

          <SubH>3.2. Štatistiky návštevnosti (bez cookies)</SubH>
          <P>Pri zobrazení stránky odošle váš prehliadač na náš server krátku správu. Zaznamenávame:</P>
          <UL>
            <li>hash vašej IP adresy — 16 znakov hashu SHA-256 s tajným kľúčom; samotná IP adresa sa neukladá,</li>
            <li>informácie o prehliadači (user agent), adresu navštívenej stránky (bez parametrov obsahujúcich tokeny alebo platobné údaje) a doménu,</li>
            <li>
              pri prvej stránke návštevy: odkazujúcu stránku (referrer), parametre kampane z adresy
              (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) a informáciu, či adresa obsahovala
              identifikátor kliknutia na reklamu (napr. <Mono>gclid</Mono>, <Mono>fbclid</Mono> — samotná hodnota sa neukladá);
              z toho určujeme zdroj návštevy (vyhľadávač, reklama, sociálne siete, e-mail, chat s AI, odporúčací odkaz, priama návšteva).
            </li>
          </UL>
          <P>
            Tento mechanizmus nič neukladá do vášho zariadenia ani z neho nič nečíta. Ak váš prehliadač odosiela signál
            „Do Not Track“, návštevy sa nezaznamenávajú. Hash IP je pseudonymizovaný údaj — považujeme ho za osobný údaj.
            Tieto údaje uchovávame 180 dní.
          </P>

          <SubH>3.3. Anonymná analytika nákupov</SubH>
          <P>
            Aby sme pochopili, v ktorom kroku zákazníci nákup prerušujú, počítame anonymné udalosti: zobrazenie vstupnej
            stránky, zobrazenie sekcie nákupu, hĺbku posunutia (25/50/75/100 %), zobrazené sekcie, kliknutia na označené
            tlačidlá, otvorené otázky FAQ, otvorenie a odoslanie objednávkového formulára, zmenu počtu kusov alebo krajiny,
            výsledok overenia zľavového kódu (bez samotného kódu), typ chyby vo formulári, zatvorenie okna objednávky
            začatie platby a výsledok návratu z platobnej brány (zaplatené / čaká / chyba). Pri každej udalosti ukladáme iba: jazyk stránky, typ zariadenia (telefón/počítač), krajinu
            doručenia zvolenú vo formulári, poskytovateľa platby, približný čas od načítania stránky, kanál návštevy
            názov kampane a jej médium (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            Neukladáme IP adresy, user agent, žiadny identifikátor osoby, zariadenia ani relácie, údaje z formulárov ani
            cookies — udalosti jednej osoby nemožno navzájom prepojiť. Tieto údaje neumožňujú vašu identifikáciu, preto sa
            zbierajú bez ohľadu na vašu voľbu v cookie banneri. Automaticky sa vymazávajú po 395 dňoch (13 mesiacoch).
          </P>

          <SubH>3.4. Zdroj objednávky</SubH>
          <P>
            Pri zadaní objednávky zaznamenávame, ako ste nás našli — prvú a poslednú návštevu (kanál, zdroj, médium,
            kampaň, prvá navštívená stránka, dátum). Ak ste udelili súhlas s analytickými cookies, váš prehliadač si tieto
            informácie pamätá (kľúč <Mono>km-attr</Mono>, až 90 dní) a odošle ich s objednávkou. Bez tohto súhlasu sa vo
            vašom zariadení nič neukladá a zdroj určujeme porovnaním hashu IP objednávky so štatistikami návštevnosti
            z posledných 30 dní (bod 3.2). Zdroj uchovávame spolu s údajmi objednávky a používame ho iba na hodnotenie
            predajných kanálov a na zúčtovanie partnerského programu — nie na reklamu ani profilovanie.
          </P>

          <SubH>3.5. Transakčné údaje</SubH>
          <UL>
            <li>história objednávok, stav vybavenia, čísla zásielok a stav sledovania,</li>
            <li>
              platobné údaje — spracúvané spoločnosťami Przelewy24 (BLIK, prevod, karta) a Stripe (karty a ďalšie metódy
              zobrazené v platobnom formulári, napr. Klarna — pri zahraničných objednávkach a balíkoch AI tokenov); úplné
              čísla platobných kariet nikdy nedostávame ani neukladáme,
            </li>
            <li>faktúry a pokladničné doklady,</li>
            <li>informácie o zostatku, nákupoch a aktiváciách AI tokenov (vrátane aktivovaných licenčných kódov zo škatuľky).</li>
          </UL>
          <P>
            Po úspešnom nákupe sa môže zobraziť okno „Zákaznícke recenzie Google“ s otázkou, či chcete od Googlu dostať
            dotazník o nákupe. Aby sme ho mohli zobraziť, odovzdávame skriptu Google vašu e-mailovú adresu, číslo
            objednávky, krajinu doručenia a predpokladaný dátum doručenia. Google dotazník pošle iba vtedy, ak v tomto okne
            súhlasíte; odvtedy spracúva Google údaje ako samostatný prevádzkovateľ podľa{" "}
            <A href="https://policies.google.com/privacy">pravidiel ochrany súkromia Google</A>.
          </P>

          <SubH>3.6. Chat s AI asistentom na stránke</SubH>
          <P>Keď začnete konverzáciu v okne chatu na stránke (obchodné podmienky §8), spracúvame:</P>
          <UL>
            <li>e-mailovú adresu uvedenú pri začatí konverzácie,</li>
            <li>obsah vašich správ a odpovedí asistenta, s dátumom a časom,</li>
            <li>adresu podstránky, z ktorej bola správa odoslaná, jazyk stránky a informácie o prehliadači (user agent),</li>
            <li>
              <B>iba ak ste udelili súhlas s analytickými cookies</B>: priebeh návštevy stránky (navštívené podstránky
              a zobrazené sekcie, s časom) a identifikátor konverzácie pripájaný k záznamu relácie v Microsoft Clarity —
              vďaka tomu vidíme, čo ste hľadali, a môžeme lepšie odpovedať. Bez tohto súhlasu sa priebeh návštevy nezbiera.
            </li>
          </UL>
          <P>
            Potvrdenie „Nie som robot“ vykonáva výpočet vo vašom prehliadači — nevyužíva služby externých firiem a neukladá
            cookies. Konverzácia (bez vašej e-mailovej adresy) sa odovzdáva poskytovateľovi modelu AI — Anthropic (Claude),
            záložne OpenRouter (pozri sekciu 6) — výlučne na účel vygenerovania odpovede.
          </P>

          <SubH>3.7. Fotografie úloh a riešenia z kalkulačky KalkMate</SubH>
          <P>
            Keď riešite úlohu kalkulačkou KalkMate prepojenou s vaším účtom, kalkulačka odošle na náš server fotografiu
            úlohy zhotovenú vstavanou kamerou (súbor JPEG) alebo text úlohy zadaný z klávesnice. Spracúvame:
          </P>
          <UL>
            <li>fotografiu úlohy alebo zadaný text úlohy a vygenerované riešenie, s dátumom a časom,</li>
            <li>použité nastavenia kalkulačky (jazyk odpovede, úroveň podrobnosti),</li>
            <li>prepojenie s vaším účtom — fotografiu a riešenie priraďujeme k účtu, s ktorým bola kalkulačka prepojená v okamihu odoslania úlohy,</li>
            <li>identifikátor kalkulačky (Device ID), verziu jej firmvéru, poslednú IP adresu, z ktorej sa pripojila k serveru, a technický záznam udalostí zariadenia (napr. reštarty, chyby Wi-Fi; uchovávajú sa iba najnovšie záznamy).</li>
          </UL>
          <P>
            Fotografia slúži na vyriešenie úlohy, môže však náhodne obsahovať osobné údaje — napr. váš rukopis, meno na
            pracovnom liste alebo údaje iných osôb. <B>Fotografujte, prosím, iba zadanie úlohy</B> — bez mien, podpisov,
            dokladov a iných osobných údajov.
          </P>
          <P>
            Fotografiu (alebo text úlohy) odovzdávame prostredníctvom OpenRouter, Inc. (USA) poskytovateľovi modelu AI — v
            predvolenom nastavení Google (Gemini), a ak bol v zákazníckom paneli zvolený iný model, poskytovateľovi tohto
            modelu (pozri sekcie 6 a 7) — výlučne na účel vygenerovania riešenia. K požiadavke neprikladáme vašu e-mailovú
            adresu, meno ani identifikátor kalkulačky. Deje sa tak v rámci služby, o ktorú žiadate (čl. 6 ods. 1 písm. b)
            GDPR). Fotografie úloh ani riešenia nepoužívame na trénovanie modelov AI.
          </P>
          <P>
            Fotografie ukladáme na našom serveri. Spolu s históriou úloh si ich môžete prezerať v zákazníckom paneli
            a poverené osoby na strane Prevádzkovateľa si ich môžu prezerať v administračnom paneli — výlučne na účely
            diagnostiky chýb, vybavovania vašich požiadaviek a predchádzania zneužitiu (oprávnený záujem, čl. 6 ods. 1
            písm. f) GDPR). Fotografie sa automaticky vymazávajú po 180 dňoch od zhotovenia, skôr pri vymazaní účtu.
            Históriu úloh a riešení uchovávame počas existencie účtu a vymazávame ju spolu s ním. Skoršie vymazanie môžete
            požadovať e-mailom na <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            Kalkulačku možno presunúť na iný účet najviac raz za 30 dní. Aby sme to zabezpečili a zabránili obchádzaniu limitov, ukladáme pri kalkulačke identifikátor účtu, s ktorým bola naposledy prepojená, a dátum poslednej zmeny účtu — aj po odpojení kalkulačky (oprávnený záujem, čl. 6 ods. 1 písm. f) GDPR). Identifikátor automaticky vymazávame 30 dní po odpojení a dátum 30 dní po zmene účtu. Ak svoj účet vymažete, identifikátor zmizne okamžite a do konca tejto lehoty zostane len dátum. Proti tomuto spracúvaniu môžete namietať e-mailom na{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Vzdialená pomoc na kalkulačke</SubH>
          <P>
            Ak na kalkulačke sami zapnete „Vzdialenú pomoc“ (Nastavenia → WiFi a účet), počas relácie odosielame do
            administračného panela živý náhľad obrazovky kalkulačky a pracovník podpory môže na diaľku stláčať klávesy. Počas
            celej relácie je v rohu obrazovky viditeľné označenie; relácia automaticky vyprší. Náhľad obrazovky sa
            nearchivuje — každý nový snímok nahrádza predchádzajúci.
          </P>

          <SubH>3.9. Newsletter a marketingový súhlas</SubH>
          <P>
            Newsletter (novinky, akcie a kupóny) zasielame iba osobám, ktoré zaškrtli dobrovoľný súhlas — pri registrácii,
            v objednávkovom formulári alebo v zákazníckom paneli. Ako doklad o súhlase uchovávame: e-mailovú adresu, dátum,
            miesto udelenia súhlasu, znenie súhlasu a IP adresu (pri objednávkach bez účtu bez IP adresy). Pri odosielaní
            používame aj vaše meno a jazyk a odkazy v newsletteri obsahujú označenie kampane
            (<Mono>utm_source=newsletter</Mono>), aby sme videli celkový počet návštev z daného vydania. Otváranie e-mailov
            nesledujeme.
          </P>
          <P>
            Na odber newslettera sa môžete prihlásiť aj prostredníctvom formulára na stránke (napr. ponúkajúceho bezplatné
            PDF „30 maturitných úloh“). Takéto prihlásenie potvrdzujete odkazom zaslaným na uvedenú adresu (do potvrdenia
            uchovávame adresu, jazyk, zdroj prihlásenia a IP adresu — bez potvrdenia približne 7 dní); súhlas sa zaznamená
            až po potvrdení. Materiál dostanete po potvrdení a odhlásenie vám stiahnutý súbor neberie.
          </P>
          <P>
            Na základe marketingového súhlasu zasielame aj automatické správy: uvítaciu sériu (až tri správy počas približne
            7 dní od prihlásenia), sezónne kampane (napr. pred maturitou alebo začiatkom školského roka), pozvánku do
            programu „Odporuč kamarátovi“ a správy s osobnými zľavovými kódmi. Osobný kód je uložený v našej databáze spolu
            s e-mailovou adresou, na ktorú je viazaný (kód funguje iba pri objednávke zadanej s touto adresou), dátumom
            skončenia platnosti a správou, z ktorej pochádza. Odkazy v týchto správach obsahujú označenie typu správy
            (<Mono>utm_source=email&amp;utm_medium=flow</Mono>), aby sme videli celkový počet návštev a objednávok zo správy.
          </P>
          <P>
            Súhlas môžete kedykoľvek odvolať — prostredníctvom odkazu „odhlásiť sa“ v každej správe alebo v zákazníckom
            paneli. Bez súhlasu zasielame iba servisné správy (bod 3.15), bez reklamného obsahu.
          </P>

          <SubH>3.10. Upomienky platby</SubH>
          <UL>
            <li>
              <B>Objednávky platené BLIKom alebo prevodom (Przelewy24)</B>, ktoré zostanú nezaplatené, dostanú jednu
              e-mailovú upomienku s odkazom na dokončenie platby (niekoľko hodín po objednávke). Nezaplatené objednávky sa
              automaticky rušia po 30 dňoch.
            </li>
            <li>
              <B>Platby kartou (Stripe)</B> — ak platbu začnete a nedokončíte, zaznamenáme vašu e-mailovú adresu, meno,
              jazyk, krajinu, sumu a prehľad košíka a pošleme <B>jednu</B> upomienku (o 2–48 hodín neskôr, najviac jednu
              za 7 dní). Ak nemáte aktívny marketingový súhlas (bod 3.9), upomienka neobsahuje zľavy ani reklamu (základ:
              oprávnený záujem). Ak ho máte, upomienka môže obsahovať osobný kód na 5 % — platný 4 dni, jednorazový,
              viazaný na vašu e-mailovú adresu (najviac jeden taký kód za 30 dní) — a ak kód zostane nevyužitý, jednu
              správu krátko pred skončením jeho platnosti (základ: súhlas). Správa obsahuje odkaz „odhlásiť sa“; odhlásenie
              si pamätáme (iba e-mailovú adresu), aby sme vám už žiadnu upomienku neposlali. Záznamy o nedokončených
              platbách sa vymazávajú po 30 dňoch.
            </li>
          </UL>

          <SubH>3.11. Žiadosti o hodnotenie a zverejňovanie hodnotení</SubH>
          <P>
            5–14 dní po doručení zaplatenej objednávky môžeme poslať jednu žiadosť o hodnotenie (najviac raz za 60 dní na
            jednu adresu; adresy odhlásené z newslettera neoslovujeme). Ak hodnotenie pridáte, uložíme hodnotenie, text,
            podpis (napr. „Ján N.“), jazyk a dátum. Hodnotenie zverejníme na stránke (s podpisom, hodnotením a dátumom) iba
            so súhlasom, ktorý zaškrtnete vo formulári hodnotenia, a po overení, že je v súlade s obchodnými podmienkami.
            Prostredníctvom formulára obchodu môžu hodnotenie pridať iba osoby, ktoré produkt kúpili a prevzali (odkaz
            z objednávky). Zverejňujeme aj skoršie hodnotenia zákazníkov zozbierané pred spustením obchodu (formulár
            hodnotenia, Allegro) — s menom a začiatočným písmenom priezviska, obcou, hodnotením a dátumom, iba so súhlasom
            ich autorov (obchodné podmienky §11).
          </P>

          <SubH>3.12. Partnerský program</SubH>
          <P>
            Ak sa zúčastňujete partnerského programu (obchodné podmienky §9), spracúvame váš partnerský kód, objednávky
            zadané s vaším kódom (bez údajov kupujúcich — vidíte iba počet a hodnotu), provízie a — pri výplatách — meno
            majiteľa účtu, číslo bankového účtu (IBAN) a údaje potrebné na daňové zúčtovanie. Partnerský kód z odporúčacieho
            odkazu (<Mono>?ref=</Mono>) si váš prehliadač pamätá až 30 dní, aby sa pri objednávke uplatnila zľava (sekcia 9).
          </P>

          <SubH>3.13. Korešpondencia a zákaznícka podpora</SubH>
          <P>
            Správy zaslané na <Mono>kontakt@kalkmate.pl</Mono> alebo prostredníctvom kontaktného formulára uchovávame v našej
            e-mailovej schránke. Aby sme mohli odpovedať rýchlejšie, môžeme pripraviť <B>návrh</B> odpovede pomocou modelu
            AI (Anthropic — Claude, záložne OpenRouter), ktorému odovzdáme správu a údaje o vašich objednávkach potrebné na
            odpoveď. Návrh vždy číta, upravuje a odosiela človek — AI nikdy sama neodosiela správy ani nerozhoduje o vašej
            veci.
          </P>

          <SubH>3.14. Zahraničná preprava a clo</SubH>
          <P>
            Pri zásielkach do zahraničia odovzdávame prepravcovi meno príjemcu, doručovaciu adresu, telefón a e-mail (pozri
            sekciu 6). Pri zásielkach mimo Európskej únie dostávajú prepravca a colné orgány cieľovej krajiny aj colné
            dokumenty (opis a hodnotu tovaru, údaje príjemcu) — je to nevyhnutné na plnenie zmluvy.
          </P>

          <SubH>3.15. Automatické správy a záznam o odoslaní</SubH>
          <P>
            Niektoré správy sa odosielajú automaticky, keď nastane určitá udalosť. <B>Servisné správy</B> (bez reklamy, na
            účel plnenia zmluvy alebo na základe nášho oprávneného záujmu na starostlivosti o zákazníka): informácia, že sa
            zásielka pripravuje (balí) a že bola odoslaná, tipy na nastavenie a používanie kalkulačky po doručení,
            upozornenie na nízky zostatok AI tokenov na vašom účte (najviac raz za 30 dní), správy týkajúce sa darčekovej
            karty a odmeny v programe „Odporuč kamarátovi“ a správy pre partnerov partnerského programu (prehľady predaja,
            pripomenutia zostatku dostupného na výplatu — prehľady možno vypnúť v paneli). <B>Marketingové správy</B>{" "}
            (uvítacia séria, sezónne kampane, pozvánka „Odporuč kamarátovi“, osobné zľavové kódy) sa zasielajú iba
            s aktívnym súhlasom (bod 3.9).
          </P>
          <P>
            Každé odoslanie sa zaznamenáva v zázname: e-mailová adresa, typ správy, identifikátor udalosti (napr. číslo
            objednávky), jazyk, stav a dátum. Záznam zabezpečuje, že sa tá istá správa neodošle dvakrát, umožňuje nám
            preukázať, že marketingová správa bola odoslaná s platným súhlasom, a slúži na počítanie odoslaných správ.
            Otváranie e-mailov nesledujeme (žiadne sledovacie pixely).
          </P>

          <SubH>3.16. Upozornenie na dostupnosť</SubH>
          <P>
            Ak sa prihlásite prostredníctvom formulára „Upozorniť ma, keď bude k dispozícii“, uchovávame vašu e-mailovú
            adresu, produkt, jazyk a dátum prihlásenia výlučne na účel zaslania jednej správy, keď bude produkt opäť
            v predaji (základ: čl. 6 ods. 1 písm. b) GDPR — služba na vašu žiadosť). Prihlásenie nie je súhlasom
            s newsletterom. Adresu vymažeme po odoslaní upozornenia, najneskôr 180 dní od prihlásenia; skôr na požiadanie.
          </P>

          <SubH>3.17. Darčekové karty</SubH>
          <P>
            Pri kúpe darčekovej karty spracúvame meno a e-mailovú adresu kupujúceho, meno a e-mailovú adresu obdarovaného,
            osobný odkaz, hodnotu karty, zvolený dátum odoslania, platobné údaje a kód karty. Adresa obdarovaného sa používa
            iba na zaslanie karty vo zvolený deň (a prípadných servisných správ týkajúcich sa tejto karty) — nepridáva sa
            do newslettera. Pri uvedení údajov obdarovaného by ho o tom mal kupujúci informovať; obdarovaný môže kedykoľvek
            uplatniť svoje práva (sekcia 8).
          </P>

          <SubH>3.18. Program „Odporuč kamarátovi“</SubH>
          <P>
            Zákazník s účtom a zaplatenou objednávkou dostane osobný odporúčací kód. Keď niekto objedná s týmto kódom,
            zaznamenáme prepojenie: kód, číslo objednávky, účet alebo e-mailovú adresu odporučenej osoby, počet tokenov
            a stav odmeny (čaká / pripísaná / zrušená). Overujeme, či odporučená osoba nakupuje prvýkrát a či nejde
            o odporúčanie samého seba. V paneli vidí odporúčajúca osoba iba počet odporúčaní a odmien — bez údajov
            odporučených osôb. Základ: čl. 6 ods. 1 písm. b) GDPR (podmienky programu, obchodné podmienky §13).
          </P>
          <P>
            Prenájom kalkulačky a overenie totožnosti pri prenájme bez zálohy sa ponúkajú iba v Poľsku a sú opísané
            v <A href="/polityka-prywatnosci#sek-3">poľskej verzii</A> týchto zásad.
          </P>
          <SubH>3.19. Mobilná aplikácia KalkMate (Bluetooth)</SubH>
          <P>
            Mobilná aplikácia KalkMate (iOS a Android) sa pripája k vašej kalkulačke cez Bluetooth Low Energy.
            Umožňuje odosielať úlohy cez internet telefónu, keď kalkulačka nemá Wi-Fi („Internet cez telefón“), meniť
            nastavenia kalkulačky, prezerať históriu, poznámky a testy v nej uložené, upravovať poznámky a
            aktualizovať softvér kalkulačky. Funkcie Bluetooth fungujú bez účtu a prihlásenia; prihlásenie do účtu
            KalkMate v aplikácii je dobrovoľné (pozri nižšie).
          </P>
          <UL>
            <li>
              <B>Párovanie.</B> Telefón sa pripojí iba ku kalkulačke, s ktorou bol spárovaný kódom zobrazeným na
              displeji kalkulačky (režim párovania zapnete v ponuke kalkulačky). Spojenie Bluetooth je šifrované.
              Kalkulačka si pamätá najviac 3 spárované telefóny; môžete ich v kalkulačke odstrániť a obnovenie
              výrobných nastavení odstráni všetky.
            </li>
            <li>
              <B>Internet cez telefón — bez prístupu k obsahu.</B> Kalkulačka šifruje spojenie s naším serverom (TLS)
              na celej trase, od kalkulačky až po server. Aplikácia odovzdáva iba šifrované údaje a iba na servery
              KalkMate (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>) —
              aplikácia ani telefón nemajú prístup k obsahu úlohy, fotografii, riešeniu ani k prihlasovacím údajom
              kalkulačky a neukladajú ich. Úlohu spracúvame rovnako ako cez Wi-Fi (bod 3.7).
            </li>
            <li>
              <B>Čo ukladáme na serveri.</B> Pri úlohe odoslanej cez telefón navyše zaznamenáme, že prišla cez
              aplikáciu, a platformu a verziu aplikácie (napr. <Mono>ios/1.0.0</Mono>) — spolu s identifikátorom
              kalkulačky. Poslednou IP adresou kalkulačky je vtedy adresa siete, ktorú používa telefón. Slúži to na
              štatistiky, diagnostiku chýb a ochranu pred zneužitím (limity požiadaviek). Pri aktualizácii softvéru
              aplikácia sťahuje súbor priamo z nášho servera pomocou lístka platného 24 hodín, vydaného pre vašu
              kalkulačku — server vtedy vidí IP adresu telefónu a identifikátor kalkulačky z lístka.
            </li>
            <li>
              <B>Čo zostáva v telefóne.</B> Iba údaje potrebné na opätovné pripojenie: párovacie kľúče Bluetooth
              (spravuje ich systém telefónu), identifikátor a názov kalkulačky a — ak sa tak rozhodnete — AI kód v
              chránenom úložisku systému (Kľúčenka iOS / Android Keystore), odomykaný biometriou alebo kódom telefónu
              a vylúčený zo záloh. Históriu, poznámky a testy aplikácia iba zobrazuje, načítava ich z kalkulačky a v
              telefóne ich neukladá. Súbor aktualizácie sa uchováva dočasne a vymaže sa po inštalácii, najneskôr po 7
              dňoch. Aplikácia neobsahuje reklamy ani analytické nástroje.
            </li>
            <li>
              <B>Účet KalkMate v aplikácii (iOS, dobrovoľné).</B> V aplikácii sa môžete prihlásiť do rovnakého účtu
              ako v paneli na kalkmate.pl — e-mailom a heslom alebo cez „Prihlásiť sa cez Apple“ — a tiež si založiť
              účet, obnoviť heslo (odkaz posielame e-mailom) a <B>vymazať účet priamo v aplikácii</B> (v rovnakom
              rozsahu ako v paneli, sekcia 8). Po prihlásení aplikácia sťahuje z nášho servera a zobrazuje údaje účtu:
              profil, objednávky a stav zásielky, priradené kalkulačky, zostatok a históriu AI tokenov, históriu
              riešení, poznámky a testy, kód „Odporuč kamarátovi“, údaje partnerského programu a nastavenia
              e-mailových upozornení — rovnako ako webový panel, bez toho, aby ich trvalo ukladala v telefóne. Pri
              „Prihlásiť sa cez Apple“ dostaneme od Apple identifikátor účtu Apple (prepojený s účtom KalkMate),
              e-mailovú adresu a — iba pri prvom prihlásení a ak ho zdieľate — meno; ak zvolíte „Skryť môj e-mail“,
              dostaneme iba preposielaciu adresu Apple (<Mono>…@privaterelay.appleid.com</Mono>), na ktorú posielame
              správy týkajúce sa účtu. S existujúcim účtom prepojíme Apple iba vtedy, keď Apple e-mailovú adresu
              potvrdí. Po prihlásení aplikácia uchováva token relácie (náhodný, platný najviac 60 dní, obnovovaný) v
              Kľúčenke iOS, iba v tomto zariadení a bez kópie v iCloude; na serveri ukladáme iba jeho hash, názov
              zariadenia a čas posledného použitia. Odhlásenie, zmena alebo obnovenie hesla alebo vymazanie účtu
              reláciu zneplatní. Pri vymazaní účtu tiež odvoláme prístup „Prihlásiť sa cez Apple“. Aplikácia nepredáva
              AI tokeny ani iný obsah — zobrazuje iba zostatok.
            </li>
            <li>
              <B>Push upozornenia (iOS a Android, voliteľné).</B> Ak po prihlásení povolíte upozornenia, uložíme na
              serveri token upozornení tohto telefónu — od Apple (APNs) na iPhone, od Google (Firebase Cloud
              Messaging) v Androide — prepojený s účtom a reláciou aplikácie, a tiež jazyk aplikácie a zvolené
              kategórie (objednávky a zásielky, AI tokeny, aktualizácie kalkulačky). Upozornenia posielame cez
              službu Apple Push Notification service (iOS) alebo Firebase Cloud Messaging spoločnosti Google
              (Android); obsahujú napr. číslo objednávky, stav zásielky, zostatok tokenov alebo verziu softvéru —
              nikdy obsah úloh ani riešení. Token vymažeme pri odhlásení, vymazaní účtu alebo keď ho Apple alebo
              Google označí za neplatný. Kategórie vypnete v aplikácii (Účet → Push upozornenia), všetky upozornenia
              v nastaveniach iOS alebo Androidu. Právny základ: čl. 6 ods. 1 písm. b) GDPR.
            </li>
            <li>
              <B>Oprávnenia.</B> Bluetooth (v Androide: „Zariadenia v okolí“; v Androide 11 a staršom systém na
              vyhľadávanie zariadení Bluetooth vyžaduje aj povolenie na polohu — aplikácia vašu polohu nečíta),
              prístup na internet, upozornenia (voliteľne — napr. informácia, že kalkulačka odosiela úlohu cez
              telefón) a beh na pozadí (aby kalkulačka mohla odoslať úlohu, aj keď aplikácia nie je otvorená; v
              Androide sa vtedy zobrazuje trvalé upozornenie). Oprávnenia môžete kedykoľvek odvolať v nastaveniach
              telefónu — kalkulačka ďalej funguje cez Wi-Fi.
            </li>
          </UL>
          <P>
            Aplikáciu si sťahujete z App Store (Apple) alebo Google Play (Google); prevádzkovatelia obchodov
            spracúvajú údaje súvisiace so stiahnutím a aktualizáciou aplikácie ako samostatní prevádzkovatelia podľa
            vlastných pravidiel. Právny základ: čl. 6 ods. 1 písm. b) GDPR (služba, o ktorú žiadate), a pokiaľ ide o
            štatistiky a ochranu pred zneužitím, čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Účel a právny základ", title: "Účel", accent: "spracúvania",
      body: (
        <>
          <P>Prehľad účelov spracúvania a im zodpovedajúcich právnych základov podľa GDPR.</P>
          <BasisTable
            head={["Účel spracúvania", "Právny základ (GDPR)"]}
            rows={[
              ["Plnenie kúpnej zmluvy vrátane personalizácie kusu (AI kód, meno na štítku)", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Spracúvanie platieb (Przelewy24, Stripe)", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Správa účtu, prihlásenie (aj cez Google), poznámky a testy", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Poskytovanie služby AI Chat v paneli", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Riešenie úloh kalkulačkou KalkMate (odoslanie fotografie alebo textu úlohy modelu AI, história úloh a fotografií v zákazníckom paneli)", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Mobilná aplikácia KalkMate: odovzdávanie šifrovaných úloh cez telefón, nastavenia, poznámky a aktualizácie kalkulačky", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Spôsob odoslania úlohy (Wi-Fi / telefón, verzia aplikácie) — štatistiky, diagnostika, limity požiadaviek", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
              ["Uchovávanie a prezeranie fotografií úloh na účely diagnostiky chýb, vybavovania požiadaviek a predchádzania zneužitiu", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
              ["Obmedzenie zmeny účtu kalkulačky (identifikátor posledného účtu, dátum zmeny) — predchádzanie obchádzaniu limitov", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
              ["Vzdialená pomoc na kalkulačke (na vašu žiadosť)", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Chat s AI asistentom na stránke (konverzácia, e-mail, odpoveď e-mailom)", "Čl. 6 ods. 1 písm. b) GDPR (služba na vašu žiadosť)"],
              ["Kontrola konverzácií z chatu na účel zlepšovania podpory a asistenta", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
              ["Priradenie priebehu návštevy a záznamu Clarity ku konverzácii", "Čl. 6 ods. 1 písm. a) GDPR (súhlas s analytickými cookies)"],
              ["Odosielanie produktov vrátane zahraničnej prepravy a colného konania", "Čl. 6 ods. 1 písm. b) a c) GDPR"],
              ["Preukazovanie, uplatňovanie a obhajoba právnych nárokov", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
              ["Vybavovanie reklamácií a korešpondencie vrátane návrhov odpovedí s pomocou AI", "Čl. 6 ods. 1 písm. b), c) a f) GDPR"],
              ["Vystavovanie faktúr a dokladov, vedenie účtovníctva", "Čl. 6 ods. 1 písm. c) GDPR (zákonná povinnosť)"],
              ["Partnerský program (kód, provízie, výplaty)", "Čl. 6 ods. 1 písm. b) a c) GDPR"],
              ["Newsletter a obchodné informácie e-mailom", "Čl. 6 ods. 1 písm. a) GDPR (súhlas) v spojení s čl. 398 poľského zákona o elektronických komunikáciách"],
              ["Uchovávanie dokladov o marketingovom súhlase a zoznamu odhlásených adries", "Čl. 6 ods. 1 písm. c) a f) GDPR (zodpovednosť)"],
              ["Upomienka nezaplatenej objednávky (Przelewy24)", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Jedna upomienka nedokončenej platby kartou (Stripe) bez zľavy", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem; možnosť odhlásenia)"],
              ["Upomienka nedokončenej platby s osobným zľavovým kódom, uvítacia séria, sezónne kampane, pozvánka „Odporuč kamarátovi“", "Čl. 6 ods. 1 písm. a) GDPR (súhlas) v spojení s čl. 398 poľského zákona o elektronických komunikáciách"],
              ["Osobný zľavový kód viazaný na e-mailovú adresu (overenie pri objednávke)", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Automatické servisné správy (odoslanie, tipy po nákupe, nízky zostatok tokenov, správy pre partnerov)", "Čl. 6 ods. 1 písm. b) a f) GDPR"],
              ["Záznam automatických správ (ochrana pred duplicitami, zodpovednosť za súhlasy)", "Čl. 6 ods. 1 písm. c) a f) GDPR"],
              ["Upozornenie na dostupnosť", "Čl. 6 ods. 1 písm. b) GDPR (služba na vašu žiadosť)"],
              ["Darčeková karta (kupujúci a obdarovaný)", "Čl. 6 ods. 1 písm. b) GDPR; údaje obdarovaného — čl. 6 ods. 1 písm. f) GDPR (doručenie karty)"],
              ["Program „Odporuč kamarátovi“ (kód, zľava, odmena v tokenoch)", "Čl. 6 ods. 1 písm. b) GDPR"],
              ["Žiadosť o hodnotenie po doručení", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
              ["Zverejnenie hodnotenia s podpisom", "Čl. 6 ods. 1 písm. a) GDPR (súhlas)"],
              ["Štatistiky návštevnosti bez cookies (hash IP, stránka, zdroj návštevy)", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
              ["Určenie zdroja objednávky zo štatistík návštevnosti", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
              ["Zapamätanie zdroja návštevy v prehliadači (km-attr) a Microsoft Clarity", "Čl. 6 ods. 1 písm. a) GDPR (súhlas s analytickými cookies)"],
              ["Anonymná analytika nákupov (lievik)", "Anonymné údaje — GDPR sa neuplatňuje"],
              ["Zálohy, zabezpečenie, obmedzovanie počtu požiadaviek, predchádzanie zneužitiu", "Čl. 6 ods. 1 písm. f) GDPR (oprávnený záujem)"],
            ]}
          />
          <Gap>
            <P>
              Poskytnutie údajov je dobrovoľné, ale nevyhnutné na uzavretie a plnenie zmluvy (napr. bez doručovacej adresy
              nemôžeme objednávku odoslať). Poskytnutie údajov pre newsletter a hodnotenia je úplne dobrovoľné.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Doba uchovávania", title: "Doba", accent: "uchovávania",
      body: (
        <>
          <P>
            Osobné údaje uchovávame počas doby vyžadovanej právnymi predpismi alebo počas doby nevyhnutnej na dosiahnutie
            účelov spracúvania:
          </P>
          <ULWide>
            <li><B>Transakčné údaje, faktúry a doklady:</B> 5 rokov od konca kalendárneho roka, v ktorom vznikla daňová povinnosť.</li>
            <li><B>Údaje týkajúce sa zmluvy:</B> počas trvania zmluvy a počas doby vyžadovanej právnymi predpismi (napr. 6 rokov v súvislosti s premlčaním nárokov).</li>
            <li><B>Zdroj objednávky:</B> spolu s údajmi objednávky.</li>
            <li><B>Účet, poznámky, testy:</B> do vymazania účtu (môžete to urobiť sami v paneli). Objednávky sa potom uchovávajú bez prepojenia s účtom, v rozsahu vyžadovanom právnymi predpismi.</li>
            <li><B>Údaje súvisiace s AI tokenmi</B> (zostatok, nákupy balíkov, aktivované kódy)<B>:</B> počas existencie účtu a 3 roky po jeho vymazaní.</li>
            <li><B>História AI Chat:</B> do vymazania konverzácie alebo účtu používateľom.</li>
            <li><B>Fotografie úloh z kalkulačky:</B> 180 dní od zhotovenia, potom sa automaticky vymazávajú; skôr — pri vymazaní účtu alebo na vašu žiadosť.</li>
            <li><B>Spôsob odoslania úlohy</B> (Wi-Fi / telefón, verzia aplikácie)<B>:</B> spolu s históriou úloh; posledný spôsob pripojenia kalkulačky — spolu s údajmi kalkulačky.</li>
            <li><B>História úloh a riešení z kalkulačky</B> (zadaný text úlohy, riešenie, dátum)<B>:</B> počas existencie účtu; vymazáva sa spolu s účtom alebo skôr na vašu žiadosť.</li>
            <li><B>Prepojenie kalkulačky s účtom:</B> identifikátor posledného účtu — 30 dní po odpojení kalkulačky (pri vymazaní účtu sa odstráni okamžite); dátum poslednej zmeny účtu — 30 dní od zmeny.</li>
            <li><B>Štatistiky návštevnosti</B> (hash IP, prehliadač, stránky, zdroj návštevy)<B>:</B> 180 dní, potom sa automaticky vymazávajú.</li>
            <li><B>Anonymná analytika nákupov:</B> 395 dní (13 mesiacov), potom sa automaticky vymazáva.</li>
            <li><B>Microsoft Clarity</B> (iba so súhlasom)<B>:</B> podľa pravidiel spoločnosti Microsoft — záznamy relácií spravidla do 30 dní, agregované údaje do 13 mesiacov.</li>
            <li><B>Newsletter:</B> do odvolania súhlasu. Doklad o súhlase a jeho odvolaní uchovávame počas premlčacej doby nárokov (do 6 rokov) alebo do vymazania účtu; adresa odhlásená z newslettera alebo upomienok zostáva na zozname odhlásených, aby sme na ňu už nepísali.</li>
            <li><B>Nedokončené platby kartou:</B> 30 dní.</li>
            <li><B>Záznam automatických správ:</B> 24 mesiacov od odoslania, potom sa automaticky vymazáva.</li>
            <li><B>Osobné zľavové kódy viazané na e-mailovú adresu:</B> adresa sa od kódu automaticky odstráni 24 mesiacov po skončení jeho platnosti; kód použitý v objednávke zostáva v údajoch objednávky.</li>
            <li><B>Prihlášky „Upozorniť ma, keď bude k dispozícii“:</B> do odoslania upozornenia, najviac 180 dní.</li>
            <li><B>Nepotvrdené prihlásenia na odber newslettera:</B> do vypršania potvrdzovacieho odkazu (7 dní), potom sa automaticky vymazávajú (najneskôr nasledujúci deň).</li>
            <li><B>Darčekové karty:</B> ako transakčné údaje — 5 rokov od konca kalendárneho roka, v ktorom bola karta zaplatená.</li>
            <li><B>Program „Odporuč kamarátovi“:</B> počas existencie účtu odporúčajúcej osoby; údaje o odmene (tokenoch) — ako údaje súvisiace s AI tokenmi.</li>
            <li><B>Hodnotenia:</B> zverejnené hodnotenie — do jeho odstránenia na vašu žiadosť (alebo nami); ostatné údaje žiadosti o hodnotenie — spolu s údajmi objednávky.</li>
            <li><B>Konverzácie z chatu na stránke</B> (e-mail, obsah, priebeh návštevy)<B>:</B> 12 mesiacov od poslednej správy v konverzácii, potom sa automaticky vymazávajú; skôr na vašu žiadosť.</li>
            <li><B>E-mailová korešpondencia:</B> počas doby potrebnej na vybavenie veci a potom do uplynutia premlčacej doby prípadných nárokov.</li>
            <li><B>Partnerský program:</B> počas účasti; údaje k výplatám — 5 rokov od konca daňového roka.</li>
            <li><B>Zálohy databázy:</B> zálohy na serveri — 30 dní (vždy aspoň 7 najnovších); zálohy mimo servera (na vlastnom súkromnom serveri Prevádzkovateľa v Poľsku) — 90 dní. Údaje vymazané z databázy miznú zo záloh pri ich rotácii.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Sprístupnenie údajov", title: "Sprístupnenie", accent: "údajov",
      body: (
        <>
          <P>Osobné údaje môžu byť sprístupnené týmto kategóriám príjemcov:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznaň, Poľsko – prevádzkovateľ platieb BLIK, prevodov a kariet.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Írsko) – prevádzkovateľ platieb kartami a ďalšími metódami pri zahraničných objednávkach a balíkoch AI tokenov. Ak zvolíte platbu neskôr cez <B>Klarna</B>, Klarna spracúva vaše údaje ako samostatný prevádzkovateľ (okrem iného na posúdenie úverovej bonity).</li>
            <li><B>InPost</B> – doručovanie do výdajných boxov; mapa na výber výdajného boxu (InPost Geowidget) sa načítava zo serverov InPost až vtedy, keď ju otvoríte v objednávkovom formulári.</li>
            <li><B>Sprostredkovatelia zásielok a prepravcovia</B> – Base Courier (predtým BLPaczka) a Furgonetka (objednanie prepravy) a prepravcovia doručujúci zásielku (InPost, DPD, UPS, GLS a ďalší uvedení v oznámení o odoslaní); pri zásielkach mimo EÚ — aj colní zástupcovia a orgány cieľovej krajiny.</li>
            <li><B>Poskytovateľ e-mailového hostingu</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Poľsko (KRS 0000939910, NIP 9721323212) (odosielanie transakčných e-mailov a newslettera, schránka kontakt@kalkmate.pl).</li>
            <li><B>Poskytovateľ servera (VPS)</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Poľsko (KRS 0000220286, NIP 8992520556), dátové centrum v Miláne (Taliansko, EÚ) (ukladanie databázy, fotografií úloh a súborov Služby).</li>
            <li><B>OpenRouter, Inc.</B> (USA) – sprostredkovateľ prístupu k modelom AI; dostáva správy z AI Chat v paneli a fotografie a texty úloh odoslané z kalkulačky KalkMate (bod 3.7) a záložne — správy z chatu na stránke. E-mailovú adresu mu neodovzdávame.</li>
            <li><B>Poskytovatelia modelov AI</B> (prostredníctvom OpenRouter) – v predvolenom nastavení Google (Gemini); ak bol v zákazníckom paneli zvolený iný model — jeho poskytovateľ (aktuálne sú na výber okrem iného modely Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI a Perplexity) alebo subjekt, ktorý daný model sprístupňuje v mene OpenRouter. Dostávajú obsah požiadavky vrátane fotografie alebo textu úlohy z kalkulačky výlučne na účel vygenerovania odpovede; v nastaveniach OpenRouter sme vypli používanie požiadaviek na trénovanie modelov a modely DeepSeek a Qwen poskytujú poskytovatelia vybraní spoločnosťou OpenRouter, nie ich čínski vývojári.</li>
            <li><B>Anthropic, PBC</B> (USA) – model AI Claude: odpovede v chate na stránke (bod 3.6), návrhy odpovedí na korešpondenciu (bod 3.13) a preklad obsahu newslettera.</li>
            <li><B>Google</B> – prihlásenie účtom Google (ak ho zvolíte), okno „Zákaznícke recenzie Google“ po nákupe (bod 3.5) a doručovanie push upozornení v Androide — Firebase Cloud Messaging (ak ich zapnete, bod 3.19).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – analytický nástroj (teplotné mapy, záznamy relácií) používaný výlučne po udelení súhlasu s analytickými cookies — pozri sekciu 9.</li>
            <li><B>Poskytovateľ účtovného softvéru</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Varšava, Poľsko (KRS 0000424600, NIP 5222885734) — online účtovný systém (vedenie účtovníctva, údaje na faktúrach).</li>
            <li><B>Subjekty oprávnené zo zákona</B> – orgány verejnej moci vrátane daňových a colných orgánov a súdy (ak to vyžadujú právne predpisy).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              Subjekty, ktoré spracúvajú údaje v našom mene, tak robia na základe zmlúv o spracúvaní osobných údajov a sú
              povinné zachovávať ich dôvernosť a uplatňovať primerané bezpečnostné opatrenia. Prevádzkovatelia platieb,
              prepravcovia, Google (v prípade dotazníka), Klarna a orgány verejnej moci môžu byť samostatnými
              prevádzkovateľmi — údaje potom spracúvajú podľa vlastných pravidiel. Osobné údaje nepredávame.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Prenos mimo EHP", title: "Prenos", accent: "mimo EHP",
      body: (
        <>
          <P>
            Niektorí príjemcovia (okrem iného OpenRouter, Anthropic, poskytovatelia modelov AI, Google, Microsoft a americké
            spoločnosti skupiny Stripe) môžu spracúvať údaje mimo Európskeho hospodárskeho priestoru (EHP), najmä v USA.
            V takých prípadoch:
          </P>
          <UL>
            <li>prenos prebieha na základe rozhodnutia Európskej komisie o primeranosti (pri subjektoch certifikovaných v rámci EU-US Data Privacy Framework) alebo štandardných zmluvných doložiek schválených Európskou komisiou,</li>
            <li>pri odoslaní objednávky do krajiny mimo EHP odovzdávame údaje príjemcu prepravcovi a colným orgánom tejto krajiny, pretože je to nevyhnutné na plnenie zmluvy (čl. 49 ods. 1 písm. b) GDPR).</li>
          </UL>
          <Gap>
            <P>Kópiu uplatnených záruk môžete získať e-mailom na <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Práva používateľov", title: "Práva", accent: "používateľov",
      body: (
        <>
          <P>Podľa GDPR máte tieto práva:</P>

          <SubH>8.1. Prístup k údajom — čl. 15 GDPR</SubH>
          <P>
            Máte právo získať potvrdenie, či spracúvame vaše osobné údaje, a ak áno — získať k nim prístup a dostať ich
            kópiu.
          </P>

          <SubH>8.2. Oprava — čl. 16 GDPR</SubH>
          <P>Máte právo požadovať bezodkladnú opravu nesprávnych údajov alebo doplnenie neúplných údajov.</P>

          <SubH>8.3. Vymazanie („právo na zabudnutie“) — čl. 17 GDPR</SubH>
          <P>
            V určitých prípadoch máte právo požadovať vymazanie osobných údajov. Účet môžete vymazať sami v zákazníckom
            paneli — vymažeme potom účet, poznámky, testy, konverzácie v AI Chat, históriu úloh a fotografie z kalkulačky
            a súhlasy; objednávky uchovávame v rozsahu vyžadovanom právnymi predpismi.
          </P>

          <SubH>8.4. Obmedzenie spracúvania — čl. 18 GDPR</SubH>
          <P>V určitých situáciách môžete požadovať obmedzenie spracúvania údajov.</P>

          <SubH>8.5. Prenosnosť údajov — čl. 20 GDPR</SubH>
          <P>
            Máte právo získať svoje údaje v štruktúrovanom, bežne používanom a strojovo čitateľnom formáte a preniesť ich
            inému prevádzkovateľovi.
          </P>

          <SubH>8.6. Námietka — čl. 21 GDPR</SubH>
          <P>
            Máte právo namietať proti spracúvaniu údajov na marketingové účely alebo na základe oprávneného záujmu (napr.
            štatistiky návštevnosti, určenie zdroja objednávky, upomienky platby, žiadosti o hodnotenie, automatické
            servisné správy). Upomienky platby a žiadosti o hodnotenie môžete odmietnuť prostredníctvom odkazu v správe.
          </P>

          <SubH>8.7. Odvolanie súhlasu — čl. 7 ods. 3 GDPR</SubH>
          <P>
            Ak spracúvanie prebieha na základe súhlasu, môžete ho kedykoľvek odvolať (newsletter — odkaz „odhlásiť sa“
            alebo zákaznícky panel; analytické cookies — sekcia 9; zverejnenie hodnotenia — e-mailom). Odvolanie nemá vplyv
            na zákonnosť spracúvania pred jeho odvolaním.
          </P>

          <SubH>8.8. Sťažnosť dozornému orgánu — čl. 77 GDPR</SubH>
          <P>
            Máte právo podať sťažnosť predsedovi poľského Úradu na ochranu osobných údajov (PUODO) alebo dozornému orgánu
            v krajine vášho bydliska, ak sa domnievate, že spracúvanie vašich údajov porušuje GDPR.
          </P>
          <InfoBox title="PUODO · kontakt">
            ul. Stawki 2, 00-193 Warszawa, Poľsko<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>Na uplatnenie vyššie uvedených práv nás, prosím, kontaktujte e-mailom alebo prostredníctvom kontaktného formulára.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookies", title: "Cookies", accent: "",
      body: (
        <>
          <SubH>9.1. Čo sú cookies a úložisko prehliadača</SubH>
          <P>
            Cookies sú malé textové súbory ukladané do zariadenia používateľa pri návšteve webovej stránky. Podobne funguje
            úložisko prehliadača (localStorage, sessionStorage) — nižšie opisujeme oboje spoločne.
          </P>

          <SubH>9.2. Kategórie a súhlas</SubH>
          <ULWide>
            <li><B>Nevyhnutné</B> — potrebné pre funkcie, o ktoré žiadate (prihlásenie, košík, objednávkový formulár, platba, chat, zapamätanie vašej voľby v banneri). Nevyžadujú súhlas.</li>
            <li><B>Analytické</B> — Microsoft Clarity (teplotné mapy, záznamy relácií), zapamätanie zdroja návštevy a priebeh návštevy pripojený ku konverzácii v chate. Používame ich <B>iba potom, ako kliknete na „Prijať všetko“</B> v banneri súhlasu.</li>
          </ULWide>
          <P>
            Nepoužívame reklamné cookies ani pixely reklamných sietí. Štatistiky návštevnosti (bod 3.2) a anonymná
            analytika nákupov (bod 3.3) fungujú bez cookies a bez ukladania čohokoľvek do vášho zariadenia.
          </P>

          <SubH>9.3. Zoznam cookies a kľúčov úložiska prehliadača</SubH>
          <DataTable
            head={["Názov", "Typ", "Účel", "Doba", "Kategória"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "vaša voľba v banneri súhlasu (verzia, voľba, dátum)", "do zmeny", "nevyhnutné"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "cookie (HttpOnly)", "relácia prihláseného používateľa", "30 dní", "nevyhnutné"],
              ["next-auth.csrf-token, next-auth.callback-url (aj s predponou __Host- / __Secure-)", "cookie", "ochrana CSRF pri prihlásení, návrat po prihlásení", "relácia prehliadača", "nevyhnutné"],
              ["next-auth.state, next-auth.pkce.code_verifier", "cookie", "zabezpečenie prihlásenia cez Google", "do 15 min", "nevyhnutné"],
              ["km_post_auth_redirect", "localStorage", "návrat na správnu stránku po registrácii alebo potvrdení e-mailu", "24 h", "nevyhnutné"],
              ["km_cart", "localStorage", "obsah košíka", "do vyprázdnenia košíka", "nevyhnutné"],
              ["km_checkout_ctx", "sessionStorage", "krajina a e-mail z formulára počas presmerovania na platbu", "do zatvorenia karty", "nevyhnutné"],
              ["__stripe_mid, __stripe_sid", "cookie (Stripe)", "ochrana platieb kartou pred podvodmi — nastavuje Stripe po otvorení objednávkového formulára (alebo po súhlase s analytikou, keď sa zobrazí správa o platbe Klarna)", "1 rok / 30 min", "nevyhnutné"],
              ["km_ref", "localStorage", "partnerský kód z odporúčacieho odkazu, aby sa pri objednávke uplatnila zľava", "30 dní", "nevyhnutné (na vašu žiadosť — návšteva cez odkaz s kódom)"],
              ["kalkmate-panel-lang", "localStorage", "jazyk zákazníckeho panela", "do zmeny", "nevyhnutné"],
              ["km-support-chat", "localStorage", "identifikátor vašej konverzácie v chate (pokračovanie po obnovení stránky)", "do kliknutia na „Ukončiť“", "nevyhnutné"],
              ["km-support-journey", "sessionStorage", "priebeh návštevy pripojený ku konverzácii v chate (bod 3.6)", "do zatvorenia karty", "analytické (súhlas)"],
              ["km-attr", "localStorage", "prvý a posledný zdroj návštevy, odosielaný s objednávkou (bod 3.4)", "90 dní", "analytické (súhlas)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "cookie (Microsoft Clarity)", "rozpoznanie vracajúcich sa používateľov, záznamy relácií, teplotné mapy", "relácia až 1 rok (podľa Microsoftu)", "analytické (súhlas)"],
            ]}
          />
          <P>
            Okno „Zákaznícke recenzie Google“ po nákupe (bod 3.5) načítava skript Google, ktorý môže nastaviť vlastné
            cookies Google podľa jeho pravidiel. Administračný panel (iba pre personál) používa samostatnú cookie relácie.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity sa načítava výlučne po udelení súhlasu s analytickými cookies v banneri súhlasu („Prijať
            všetko“). Nenahrávame zákaznícky panel, stránky prihlásenia a registrácie, párovanie kalkulačky ani formulár
            hodnotenia a nahrávanie sa zastaví, keď adresa stránky obsahuje tokeny alebo platobné údaje. Údaje spracúva
            Microsoft Corporation v súlade so{" "}
            <A href="https://learn.microsoft.com/en-us/clarity/faq">zásadami ochrany osobných údajov Microsoft Clarity</A>.
          </P>

          <SubH>9.5. Zmena rozhodnutia a správa cookies</SubH>
          <P>
            Súhlas môžete kedykoľvek zmeniť alebo odvolať prostredníctvom odkazu „Nastavenia cookies“ v pätičke každej
            stránky — banner súhlasu sa znova zobrazí; po voľbe „Iba nevyhnutné“ vymažeme analytické cookies a údaje uložené
            vo vašom prehliadači a analytické nástroje prestanú fungovať. Cookies môžete blokovať aj v nastaveniach
            prehliadača; vypnutie nevyhnutných cookies však môže znemožniť prihlásenie, používanie košíka alebo zadanie
            objednávky.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Bezpečnosť údajov", title: "Bezpečnosť", accent: "",
      body: (
        <>
          <P>Uplatňujeme primerané technické a organizačné opatrenia na ochranu osobných údajov pred:</P>
          <UL>
            <li>neoprávneným prístupom,</li>
            <li>stratou,</li>
            <li>zničením,</li>
            <li>neoprávnenou zmenou,</li>
            <li>neoprávneným sprístupnením.</li>
          </UL>
          <Gap size={5}>
            <P>Uplatňujeme najmä:</P>
          </Gap>
          <UL>
            <li>šifrovanie SSL/TLS (HTTPS), aj medzi kalkulačkou a serverom,</li>
            <li>šifrované spojenie Bluetooth s mobilnou aplikáciou, dostupné iba pre telefóny spárované kódom z displeja kalkulačky; úlohy odosielané cez telefón sú šifrované na celej trase medzi kalkulačkou a serverom (bod 3.19),</li>
            <li>bezpečné ukladanie hesiel (bcrypt so soľou),</li>
            <li>zabezpečenie relácií používateľov (cookies HttpOnly, Secure),</li>
            <li>pseudonymizáciu IP adries v štatistikách (hash s tajným kľúčom),</li>
            <li>obmedzenie prístupu k údajom na poverené osoby, s dvojfázovým prihlásením do administračného panela,</li>
            <li>limity počtu požiadaviek a ochranu pred botmi,</li>
            <li>pravidelné aktualizácie softvéru a systému,</li>
            <li>monitorovanie bezpečnosti infraštruktúry,</li>
            <li>denné zálohy databázy s prístupom obmedzeným na Prevádzkovateľa.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automatizácia a profilovanie", title: "Automatizácia", accent: "",
      body: (
        <>
          <P>
            V rámci Služby nepoužívame automatizované rozhodovanie vrátane profilovania, ktoré by malo voči Používateľom
            právne účinky alebo by ich podobným spôsobom významne ovplyvňovalo.
          </P>
          <Gap>
            <P>
              AI Chat v paneli, riešenie úloh z kalkulačky a asistent v chate na stránke sú podporné nástroje, ktoré
              odpovedajú na otázky používateľov, ale neprijímajú automatizované rozhodnutia s právnymi účinkami. Priebeh
              návštevy priradený ku konverzácii (iba so súhlasom) slúži výlučne na prispôsobenie odpovede a zlepšovanie
              stránky. Zdroj objednávky a štatistiky návštevnosti slúžia iba na hodnotenie predajných kanálov — nevytvárame
              z nich profily zákazníkov ani necielime reklamu. O tom, že komunikujete s AI, vás informujeme v okne chatu.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Údaje detí", title: "Údaje", accent: "detí",
      body: (
        <>
          <P>
            Službu KalkMate.pl môžu používať maloleté osoby (študenti stredných škôl). Ak používateľ nedovŕšil 18 rokov,
            nákup kalkulačky a používanie AI Chat si vyžaduje súhlas rodiča alebo zákonného zástupcu.
          </P>
          <Gap>
            <P>
              Vedome nezbierame osobné údaje detí mladších ako 13 rokov bez súhlasu rodičov/zákonných zástupcov. Osoba
              mladšia ako 16 rokov môže udeliť súhlas s newsletterom, zverejnením hodnotenia alebo analytickými cookies iba
              so súhlasom rodiča alebo zákonného zástupcu.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Zmeny zásad", title: "Zmeny", accent: "zásad",
      body: (
        <>
          <P>
            Tieto zásady ochrany osobných údajov sa môžu meniť v súvislosti s vývojom technológií, zmenami právnych
            predpisov alebo zmenami v činnosti Služby.
          </P>
          <Gap>
            <P>O všetkých podstatných zmenách budeme Používateľov informovať prostredníctvom:</P>
          </Gap>
          <UL>
            <li>oznámenia na hlavnej stránke Služby,</li>
            <li>e-mailovej správy (pre registrovaných používateľov).</li>
          </UL>
          <Gap>
            <P>
              Aktuálna verzia zásad ochrany osobných údajov je vždy k dispozícii na adrese:{" "}
              <A href="/sk/polityka-prywatnosci">kalkmate.pl/sk/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>História zmien</SubH>
          <UL>
            <li><B>2026-12-22</B> — push upozornenia v Androide cez Firebase Cloud Messaging spoločnosti Google (bod 3.19, sekcia 6); obmedzenie zmeny účtu kalkulačky: identifikátor posledného účtu a dátum zmeny (bod 3.7, sekcie 4 a 5).</li>
            <li><B>2026-12-21</B> — mobilná aplikácia KalkMate: Bluetooth, „Internet cez telefón“, aktualizácie cez telefón, oprávnenia, účet KalkMate v aplikácii pre iOS s „Prihlásiť sa cez Apple“ a vymazaním účtu (bod 3.19, sekcie 4, 5 a 10).</li>
            <li><B>2026-12-19</B> — automatické správy (servisné a marketingové) a záznam o odoslaní (bod 3.15), upomienka nedokončenej platby s kódom na 5 % pre osoby so súhlasom (bod 3.10), formulár prihlásenia na odber newslettera a materiál „30 maturitných úloh“ (bod 3.9), upozornenie na dostupnosť (bod 3.16), darčekové karty (bod 3.17), program „Odporuč kamarátovi“ (bod 3.18); nové doby uchovávania (sekcia 5).</li>
            <li><B>2026-12-14</B> — štatistiky návštevnosti bez cookies, anonymná analytika nákupov, zdroj objednávky, newsletter a marketingový súhlas, upomienky platby, žiadosti o hodnotenie, Zákaznícke recenzie Google, Anthropic (Claude), prepravcovia a clo, vzdialená pomoc, zoznam cookies a úložiska prehliadača; opravené údaje poskytovateľov (e-mail, databáza).</li>
            <li><B>2026-12-02</B> — fotografie úloh z kalkulačky.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Kontakt", title: "Kontakt", accent: "",
      body: (
        <>
          <P>Všetky otázky týkajúce sa spracúvania osobných údajov a uplatňovania vašich práv, prosím, smerujte na:</P>
          <UL>
            <li>E-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Telefón: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li><A href="/sk/pomoc#kontakt">Kontaktný formulár</A>{" "}dostupný na stránke.</li>
          </UL>
          <Gap size={5}>
            <P>Odpovedáme bez zbytočného odkladu, najneskôr do jedného mesiaca od doručenia žiadosti (čl. 12 ods. 3 GDPR).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Ďakujeme za dôveru a za používanie KalkMate.pl. Ochrane vášho súkromia a bezpečnosti vašich osobných údajov
      venujeme osobitnú pozornosť.
    </>
  ),
  footerNote: "Posledná aktualizácia · 2026-12-22 (push upozornenia v Androide)",
  otherDocLabel: "→ Obchodné podmienky",
  homeLabel: "← Hlavná stránka",
};

export default doc;
