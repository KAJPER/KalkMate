import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie litewskie pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "Parduotuvės taisyklės: užsakymai, grąžinimai ir garantija | KalkMate",
  metaDescription:
    "KalkMate parduotuvės taisyklės: užsakymai, mokėjimai (Przelewy24, kortelė), pristatymas (InPost Lenkijoje nemokamai), teisė atsisakyti sutarties ir išimtis personalizuotam įrenginiui, 24 mėnesių garantija ir pokalbis su DI asistentu.",
  badge: "Atitinka Lenkijos vartotojų teisių įstatymą",
  dateLabel: "Galioja nuo · 2026-12-21",
  eyebrow: "[ taisyklės ] · 15 skyrių",
  h1: "Parduotuvės",
  h1Accent: "taisyklės",
  intro: "Užsakymų pateikimo, mokėjimo, pristatymo, grąžinimo ir pretenzijų teikimo internetinėje parduotuvėje kalkmate.pl tvarka.",
  bindingNote: (
    <>
      Tai informacinis vertimas, pateikiamas jūsų patogumui. Teisiškai privaloma yra lenkiška šių taisyklių
      versija — esant neatitikimų, viršenybę turi <A href="/regulamin">lenkiška versija</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Bendrosios nuostatos", title: "Bendrosios", accent: "nuostatos",
      body: (
        <>
          <P>
            Šios taisyklės nustato produktų pardavimo internetinėje parduotuvėje, pasiekiamoje adresu
            kalkmate.pl, tvarką. Parduotuvę valdo <B>Kacper Popko</B>, vykdantis ūkinę veiklą
            įmonės pavadinimu <B>KAJPA Kacper Popko</B>,
            toliau — „Pardavėjas“.
          </P>
          <CompanyBox
            rows={[
              { label: "Mokesčių kodas (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Buveinės adresas", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Užsakymai", title: "Užsakymai", accent: "",
      body: (
        <OL>
          <li>Užsakymai priimami per interneto svetainę kalkmate.pl visą parą, 7 dienas per savaitę.</li>
          <li>Pateikdamas užsakymą Pirkėjas sutinka su šiomis taisyklėmis.</li>
          <li>Pateikęs užsakymą Pirkėjas gauna patvirtinimą nurodytu el. pašto adresu.</li>
          <li>Pardavėjas pasilieka teisę pagrįstais atvejais atsisakyti vykdyti užsakymą.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Kainos ir mokėjimai", title: "Kainos", accent: "ir mokėjimai",
      body: (
        <OL>
          <li>Visos svetainėje nurodytos kainos yra galutinės (su PVM).</li>
          <li>Mokėjimus aptarnauja Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Galimi mokėjimo būdai: mokėjimo kortelė, BLIK, banko pavedimas ir kiti Przelewy24 siūlomi būdai.</li>
          <li>
            Mokėjimus už užsakymus į užsienį (EUR) ir už DI žetonų paketus gali aptarnauti Stripe (Stripe Payments
            Europe Ltd., Airija) — mokėjimo kortele arba kitu mokėjimo formoje rodomu būdu (pvz., Klarna). Renkantis
            Klarna atidėtąjį mokėjimą, papildomai taikomos Klarna taisyklės.
          </li>
          <li>
            Užsakymas, kurį pasirinkta apmokėti BLIK arba banko pavedimu ir kuris neapmokamas per 30 dienų nuo jo
            pateikimo, atšaukiamas automatiškai. Iki tol Pardavėjas gali išsiųsti vieną priminimą apie mokėjimą (žr. §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Vykdymas ir pristatymas", title: "Vykdymas", accent: "ir pristatymas",
      body: (
        <OL>
          <li>KalkMate produktas gaminamas pagal užsakymą — tai nuosava Pardavėjo gamyba.</li>
          <li>Užsakymas įvykdomas per 4 savaites nuo mokėjimo įskaitymo. Įprastas vykdymo laikas — 1–2 savaitės.</li>
          <li>Pristatymas Lenkijoje vykdomas per InPost (į InPost paštomatą — Paczkomat). Pristatymo kaina Lenkijoje: 0 PLN.</li>
          <li>Pristatymas į užsienį (ES šalys): 20 EUR. Pristatymas už ES ribų: 35 EUR. Siuntos į užsienį pristatomos nurodytu adresu Pardavėjo pasirinkto vežėjo (pvz., DPD, UPS, GLS).</li>
          <li>
            Siuntoms į šalis už Europos Sąjungos ribų taikomas muitinis įforminimas gavėjo šalyje. Pardavėjas vežėjui ir
            muitinės institucijoms pateikia įforminimui reikalingus duomenis ir dokumentus. Į produkto kainą ir pristatymo
            išlaidas neįskaičiuoti gavėjo šalies importo mokesčiai. Muitus, importo mokesčius (pvz., importo PVM) ir vežėjo
            ar muitinio įforminimo mokesčius moka Pirkėjas — jų dydis ir neapmokestinamosios ribos priklauso nuo gavėjo šalies
            teisės, o juos surenka vežėjas arba muitinė pristatymo metu. Prieš pirkdamas Pirkėjas gali paprašyti Pardavėjo
            nurodyti apytikslius mokesčius jo šaliai.
          </li>
          <li>Išsiuntus siuntą Pirkėjas gauna jos sekimo numerį.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Teisė atsisakyti sutarties", title: "Teisė", accent: "atsisakyti sutarties",
      body: (
        <>
          <P>
            Vartotojas turi teisę per 14 kalendorinių dienų atsisakyti nuotoliniu būdu sudarytos sutarties
            nenurodydamas priežasties, išskyrus toliau aprašytą išimtį.
          </P>
          <Callout title="Išimtis — pagal užsakymą personalizuotas įrenginys">
            <CalloutP>
              Kiekvienas KalkMate įrenginio egzempliorius prieš išsiuntimą individualiai personalizuojamas
              Vartotojo pageidavimu: (a) į jį įrašomas Vartotojo užsakymo formoje pasirinktas DI funkcijų
              atrakinimo kodas ir (b) ant to egzemplioriaus etiketės išspausdinamas Vartotojo nurodytas
              vardas / slapyvardis. Pagal{" "}
              <B>2014 m. gegužės 30 d. Lenkijos vartotojų teisių įstatymo 38 straipsnio 3 punktą</B>,
              teisė atsisakyti sutarties netaikoma daiktui, pagamintam pagal vartotojo specifikaciją arba
              skirtam jo individualiems poreikiams tenkinti. Ši informacija ir reikalavimas išreikšti
              atskirą sutikimą Vartotojui pateikiami prieš sudarant sutartį, užsakymo formoje.
            </CalloutP>
            <CalloutP className="mt-3">
              Ši išimtis <B>netaikoma</B> DI žetonų paketų
              (papildymų) pirkimams — jiems teisė atsisakyti sutarties taikoma bendra tvarka.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              Toliau pateiktos dalys taikomos tais atvejais, kai teisė atsisakyti sutarties galioja
              (t. y. kitiems pirkiniams nei personalizuotas KalkMate įrenginys):
            </P>
          </div>
          <OL>
            <li>Sutarties atsisakymo terminas baigiasi praėjus 14 dienų nuo dienos, kurią Vartotojas įgijo daikto valdymą.</li>
            <li>Norėdamas pasinaudoti teise atsisakyti sutarties, Vartotojas turi pranešti Pardavėjui apie savo sprendimą el. paštu adresu: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              Prekę reikia grąžinti adresu: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              Mokėjimas grąžinamas per 14 dienų nuo grąžinamos prekės gavimo dienos.
              Jeigu Vartotojas aiškiai paprašė pradėti teikti paslaugą (pvz., DI sprendimus)
              nepasibaigus sutarties atsisakymo terminui, Pardavėjas turi teisę iš grąžinamos sumos
              išskaičiuoti atlyginimą už paslaugas, faktiškai suteiktas iki sutarties atsisakymo (Lenkijos
              vartotojų teisių įstatymo 35 straipsnis), o jei grąžinamas daiktas turi naudojimo žymių,
              viršijančių tai, kas būtina prekės pobūdžiui ir veikimui nustatyti, —
              taip pat sumą, atitinkančią jo vertės sumažėjimą (Lenkijos vartotojų teisių įstatymo 34 straipsnio 4 dalis).
            </li>
            <li>Teisė teikti pretenzijas pagal Pardavėjo atsakomybę už prekės trūkumus (rękojmia) ir garantiją (§6) galioja nepriklausomai nuo pirmiau nurodytų nuostatų ir jomis neribojama.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Pretenzijos ir garantija", title: "Pretenzijos", accent: "ir garantija",
      body: (
        <OL>
          <li>Produktams suteikiama 24 mėnesių Pardavėjo garantija nuo pirkimo dienos.</li>
          <li>Pretenzijas reikia teikti el. paštu adresu: <B>kontakt@kalkmate.pl</B>, nurodant užsakymo numerį ir gedimo aprašymą.</li>
          <li>Pardavėjas pretenzijas išnagrinėja per 14 kalendorinių dienų.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Asmens duomenų apsauga", title: "Duomenų", accent: "apsauga",
      body: (
        <OL>
          <li>Asmens duomenų valdytojas yra Pardavėjas.</li>
          <li>
            Asmens duomenys tvarkomi užsakymams vykdyti ir paslaugoms teikti (paskyra, pokalbis, DI funkcijos, partnerių
            programa), o Privatumo politikoje nurodyta apimtimi — taip pat statistikos ir apskaitos tikslais, o gavus sutikimą —
            rinkodaros tikslais. Duomenų gavėjai, be kita ko, yra mokėjimų operatoriai, kurjerių įmonės, prieglobos ir el. pašto
            paslaugų teikėjai bei DI modelių teikėjai — visas sąrašas pateiktas{" "}
            <A href="/lt/polityka-prywatnosci#sek-3">Privatumo politikoje</A>.
          </li>
          <li>Pirkėjas turi teisę susipažinti su savo duomenimis, reikalauti juos ištaisyti ar ištrinti, apriboti jų tvarkymą, teisę į duomenų perkeliamumą, teisę nesutikti ir atšaukti sutikimą, taip pat teisę pateikti skundą Lenkijos Asmens duomenų apsaugos tarnybos pirmininkui (UODO).</li>
          <li>
            Svetainė naudoja slapukus ir naršyklės atmintį. Analitikos įrankis Microsoft Clarity (šilumos žemėlapiai, sesijų
            įrašai) ir srauto šaltinio įsiminimas įkeliami tik davus sutikimą slapukų juostoje. Lankomumo statistika ir anoniminė
            pirkimų analitika veikia be slapukų. Daugiau informacijos pateikiama{" "}
            <A href="/lt/polityka-prywatnosci#sek-9">Privatumo politikoje</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Pokalbis su DI asistentu", title: "Pokalbis", accent: "su DI asistentu",
      body: (
        <OL>
          <li>
            Svetainėje kalkmate.pl Pardavėjas teikia nemokamą elektroninę paslaugą:
            pokalbį su asistentu, kurio atsakymus generuoja <B>dirbtinis intelektas (DI)</B>.
            Asistentas nėra žmogus. Jis atsako į klausimus apie produktus, užsakymus ir skaičiuotuvo veikimą.
          </li>
          <li>
            Pokalbiui pradėti reikia: interneto naršyklės su įjungtu JavaScript, nurodyti el. pašto
            adresą, patvirtinti, kad naudotojas nėra automatas (patikra atliekama naršyklėje), ir
            sutikti su šiuo paragrafu. Paslaugos teikimo sutartis sudaroma pradėjus pokalbį
            ir nutrūksta jį baigus (mygtukas „Baigti“ arba puslapio uždarymas). Naudotojas gali
            bet kada nustoti naudotis pokalbiu.
          </li>
          <li>
            Asistento atsakymai yra tik informacinio pobūdžio, gali būti klaidingi ir nėra pasiūlymas
            pagal Lenkijos civilinį kodeksą ar Pardavėjo valios pareiškimas. Esant neatitikimų, privalomos yra
            šios taisyklės, produkto aprašymas svetainėje ir užsakymo patvirtinime pateikta informacija.
            Asistentas neturi prieigos prie užsakymų ar paskyrų — klausimus dėl konkrečių užsakymų, grąžinimų ir pretenzijų reikia
            siųsti adresu kontakt@kalkmate.pl.
          </li>
          <li>
            Pardavėjas gali atsakyti į pokalbyje užduotą klausimą el. laišku nurodytu adresu, ypač kai
            asistentas nežino atsakymo.
          </li>
          <li>
            Pokalbyje draudžiama siųsti neteisėtą, įžeidžiantį ar trečiųjų asmenų teises pažeidžiantį turinį,
            taip pat ypatingus asmens duomenis, slaptažodžius, mokėjimo kortelių duomenis ir skaičiuotuvo DI kodą. Pardavėjas
            gali užblokuoti šias taisykles pažeidžiantį pokalbį ir taikyti žinučių skaičiaus apribojimus.
          </li>
          <li>
            Asistentas gali pats pasiūlyti pagalbą, parodydamas trumpą žinutę šalia pokalbio mygtuko (pvz., praėjus tam tikram
            laikui svetainėje arba prie kainoraščio). Tokia žinutė vieno apsilankymo metu parodoma ne daugiau kaip du kartus ir
            jos uždarius nebepasirodo.
          </li>
          <li>
            Pokalbių turinys, el. pašto adresas ir techninė informacija (puslapis, iš kurio išsiųsta žinutė, naršyklė)
            išsaugomi ir prieinami Pardavėjui bei jo įgaliotiems asmenims, kad būtų galima atsakyti į klausimus
            ir gerinti klientų aptarnavimą. Jeigu naudotojas sutiko su analitiniais slapukais, prie pokalbio
            taip pat priskiriama apsilankymo svetainėje eiga (aplankyti puslapiai ir peržiūrėtos skiltys) ir
            sesijos įrašo Microsoft Clarity identifikatorius. Išsamią informaciją, teisinius pagrindus ir saugojimo laikotarpį
            (12 mėnesių nuo paskutinės žinutės) aprašo{" "}
            <A href="/lt/polityka-prywatnosci#sek-3">Privatumo politika</A>.
          </li>
          <li>
            Asmenys, kuriems dar nėra 16 metų, gali naudotis pokalbiu tėvų ar teisėto globėjo sutikimu.
          </li>
          <li>
            Pretenzijas dėl pokalbio veikimo galima teikti adresu kontakt@kalkmate.pl. Pardavėjas jas išnagrinėja
            per 14 dienų.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Partnerių programa", title: "Partnerių", accent: "programa",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Partnerių programos dalyviu („Partneriu“) gali būti registruotas svetainės kalkmate.pl naudotojas
            su patvirtintu el. pašto adresu. Partneris kliento skydelyje susikuria vieną nuosavą partnerio kodą
            (nuo 4 iki 16 simbolių: raidės A–Z ir skaitmenys).
          </li>
          <li>
            Pirkėjas, užsakymo metu nurodęs partnerio kodą, gauna <B>7% nuolaidą</B>{" "}
            produktų kainai. Partnerio kodas nejungiamas su kitais nuolaidų kuponais (užsakymo forma
            priima vieną kodą). Partneris negali naudoti savo paties kodo.
          </li>
          <li>
            Už kiekvieną apmokėtą užsakymą su kodu Partneris gauna komisinį atlyginimą, skaičiuojamą nuo produktų vertės po nuolaidos,
            be pristatymo išlaidų. Komisinio atlyginimo dydis priklauso nuo Partnerio lygio, nustatomo pagal vienetų,
            parduotų su jo kodu iki atitinkamo užsakymo, skaičių:
            <TierTable
              head={["Lygis", "Parduoti vienetai", "Komisinis"]}
              rows={[
                ["Startas", "0–2", "5%"],
                ["Bronza", "3–9", "7%"],
                ["Sidabras", "10–24", "9%"],
                ["Auksas", "25–49", "11%"],
                ["Deimantas", "nuo 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Komisiniai atlyginimai apskaičiuojami Lenkijos zlotais (PLN); užsakymų vertė EUR perskaičiuojama pastoviu 4,25 PLN už 1 EUR kursu.
            </span>
          </li>
          <li>
            Komisinis atlyginimas tampa prieinamas praėjus 30 dienų nuo užsakymo apmokėjimo. Komisinis atlyginimas atšaukiamas, jei
            užsakymas atšaukiamas, mokėjimas grąžinamas arba kyla ginčas dėl mokėjimo — taip pat ir tuo atveju, kai jis jau buvo
            iškeistas ar išmokėtas; tokiu atveju Partnerio balansas gali tapti neigiamas ir yra išlyginamas iš vėlesnių komisinių atlyginimų.
          </li>
          <li>
            Prieinamas lėšas Partneris gali: (a) iškeisti į DI žetonus — nuo 10 PLN, kursu 1 PLN = 65 000 žetonų,
            iš karto; (b) išsimokėti banko pavedimu į sąskaitą — nuo 100 PLN, tik jei Partneris yra
            pilnametis. Išmoka paprastai įvykdoma per 7 darbo dienas. Prieš išmokėdamas Pardavėjas gali
            paprašyti duomenų, būtinų mokestiniams atsiskaitymams.
          </li>
          <li>
            Draudžiama: siųsti brukalą (spam), apsimesti KalkMate ar Pardavėju, reklamuotis paieškos sistemose
            pagal raktažodžius, kuriuose yra prekės ženklas KalkMate, rekomenduoti pačiam sau ir teikti fiktyvius užsakymus. Pažeidimų
            atveju Pardavėjas gali išjungti partnerio kodą ir anuliuoti nepagrįstai priskaičiuotus komisinius atlyginimus.
          </li>
          <li>
            Pardavėjas gali pakeisti partnerių programos sąlygas, apie tai paskelbęs svetainėje prieš 14 dienų.
            Pakeitimai netaikomi komisiniams atlyginimams, priskaičiuotiems iki jų įsigaliojimo.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "El. laiškai ir naujienlaiškis", title: "El. pašto", accent: "pranešimai",
      body: (
        <OL>
          <li>
            Ryšium su užsakymu, paskyra ar partnerių programa Pardavėjas siunčia sandorių ir paslaugų pranešimus, visų pirma:
            užsakymo ir mokėjimo patvirtinimus, informaciją apie išsiuntimą ir pristatymą, sąskaitas faktūras, su paskyra
            susijusius pranešimus ir svarbią informaciją apie Pirkėjo turimą produktą. Šie pranešimai yra paslaugos dalis ir
            juose nėra reklamos.
          </li>
          <li>
            Jei užsakymas, kurį pasirinkta apmokėti BLIK arba banko pavedimu, lieka neapmokėtas, Pardavėjas gali išsiųsti vieną
            priminimą su nuoroda mokėjimui užbaigti. Jei mokėjimas kortele (Stripe) pradėtas, bet neužbaigtas, Pardavėjas gali
            išsiųsti vieną priminimą (ne dažniau kaip kartą per 7 dienas tuo pačiu adresu). Asmenys, nedavę sutikimo gauti
            komercinę informaciją (6 punktas), gauna priminimą be nuolaidų ir reklamos. Asmenys, davę tokį sutikimą, gali gauti
            priminimą su asmeniniu nuolaidos kodu pagal §13 2 punktą ir — jei kodas nepanaudojamas — vieną papildomą pranešimą
            netrukus iki jo galiojimo pabaigos. Tokių priminimų galima atsisakyti paspaudus nuorodą pranešime.
          </li>
          <li>
            Pristačius užsakymą Pardavėjas gali išsiųsti vieną prašymą palikti atsiliepimą (§11). Prašymų palikti atsiliepimą
            galima atsisakyti paspaudus nuorodą pranešime.
          </li>
          <li>
            Pardavėjas taip pat siunčia automatinius paslaugų pranešimus, susijusius su užsakymu, paskyra ar paslauga, be
            reklamos, visų pirma: informaciją, kad siunta ruošiama (pakuojama) ir išsiųsta, patarimus, kaip po pristatymo
            paruošti ir naudoti įrenginį, pranešimą apie mažą DI žetonų likutį paskyroje, pranešimus apie dovanų kortelę
            (§13 4 punktas) ir apie atlygį pagal programą „Rekomenduok draugui“, taip pat pranešimus partnerių programos
            dalyviams (§9 — pvz., pardavimų suvestines ir priminimus apie išmokėti prieinamą balansą; suvestines partneriai
            gali išjungti skydelyje).
          </li>
          <li>
            Asmuo, užsiregistravęs per formą „Pranešti, kai bus prieinama“, gaus vieną pranešimą, kai produktas vėl bus
            prieinamas. Toje formoje nurodytas el. pašto adresas naudojamas tik šiam tikslui ir ištrinamas išsiuntus pranešimą,
            bet ne vėliau kaip po 180 dienų nuo registracijos. Registracija nėra sutikimas gauti naujienlaiškį.
          </li>
          <li>
            Naujienlaiškis (KalkMate naujienos, akcijos ir kuponai) yra nemokama elektroninė paslauga, siunčiama tik asmenims,
            davusiems atskirą, savanorišką sutikimą — registruojantis, užsakymo formoje, kliento skydelyje arba svetainės
            užsiregistravimo formoje (patvirtinus nuoroda, išsiųsta nurodytu adresu). Sutikimo nedavimas neturi įtakos galimybei
            pateikti užsakymą. Pagal naujienlaiškį Pardavėjas taip pat gali siųsti automatinius komercinius pranešimus, visų
            pirma pasveikinimo seriją (iki trijų pranešimų per maždaug 7 dienas nuo užsiregistravimo), sezonines kampanijas
            (pvz., prieš brandos egzaminus ar mokslo metų pradžią), kvietimą į programą „Rekomenduok draugui“ (§13 3 punktas) ir
            pranešimus su asmeniniais nuolaidos kodais (§13 2 punktas).
          </li>
          <li>
            Asmuo, užsiregistravęs naujienlaiškiui per formą, siūlančią medžiagą „30 brandos egzamino uždavinių“ (PDF), gauna
            prieigą prie jos patvirtinęs registraciją. Medžiaga nemokama, o sutikimas gauti naujienlaiškį savanoriškas — galite
            ją atsisiųsti ir bet kada atsisakyti prenumeratos neprarasdami prieigos prie atsisiųsto failo. Medžiaga saugoma
            autorių teisių ir skirta tik asmeniniam mokymuisi.
          </li>
          <li>
            Sutikimą gauti naujienlaiškį galima bet kada atšaukti, nenurodant priežasties ir nemokamai — per kiekviename
            pranešime esančią nuorodą „atsisakyti prenumeratos“, kliento skydelyje arba parašius adresu kontakt@kalkmate.pl.
            Naujienlaiškio paslaugos teikimo sutartis nutrūksta atšaukus sutikimą.
          </li>
          <li>
            El. laiškams gauti reikia veikiančio el. pašto adreso ir el. pašto programos ar naršyklės. Pretenzijas dėl
            naujienlaiškio galima siųsti adresu kontakt@kalkmate.pl; Pardavėjas jas išnagrinėja per 14 dienų. Duomenų tvarkymas
            aprašytas <A href="/lt/polityka-prywatnosci#sek-3">Privatumo politikoje</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Klientų atsiliepimai", title: "Klientų", accent: "atsiliepimai",
      body: (
        <OL>
          <li>
            Svetainėje skelbiami atsiliepimai iš dviejų šaltinių: (a) atsiliepimai, surinkti parduotuvėje kalkmate.pl —
            atsiliepimo forma pasiekiama tik per asmeninę nuorodą, išsiųstą Pirkėjui el. paštu pristačius apmokėtą užsakymą
            (nuoroda galioja 60 dienų, vienas atsiliepimas vienam užsakymui), todėl Pardavėjas gali patikrinti, ar autorius
            pirko ir gavo produktą; (b) ankstesni klientų atsiliepimai, kuriuos Pardavėjas surinko prieš atidarant parduotuvę
            (atsiliepimų forma ir prekyvietė Allegro), skelbiami tik jų autorių sutikimu.
          </li>
          <li>
            Ženklas „patvirtintas pirkimas“ suteikiamas tik (a) šaltinio atsiliepimams ir tiems (b) šaltinio atsiliepimams,
            kurių pirkimą Pardavėjas patvirtino. Atsiliepimai be ženklo nebuvo patikrinti pirkimo atžvilgiu. Ne lenkiškose
            svetainės versijose atsiliepimo tekstas gali būti mašininis vertimas — tada jis pažymimas, o originalas yra prieinamas.
          </li>
          <li>
            (a) šaltinio atsiliepimą sudaro įvertinimas nuo 1 iki 5 žvaigždučių, neprivalomas tekstas (iki 1000 simbolių) ir
            parašas (iki 40 simbolių, pvz., vardas ir pavardės pirmoji raidė). Jis skelbiamas tik formoje duotu autoriaus
            sutikimu, kartu su parašu, įvertinimu ir data.
          </li>
          <li>
            Pardavėjas nekeičia atsiliepimų turinio ir nesuteikia nuolaidų, žetonų ar kitokios naudos už jų palikimą. Pardavėjas
            gali atsisakyti paskelbti arba pašalinti atsiliepimą, kuris: nesusijęs su produktu ar pirkimu, turi neteisėto,
            įžeidžiančio ar vulgaraus turinio, kitų asmenų asmens duomenų, reklamos ar nuorodų arba pažeidžia trečiųjų asmenų teises.
          </li>
          <li>
            Bendras produkto įvertinimas (vidurkis ir atsiliepimų skaičius) apskaičiuojamas iš (a) šaltinio atsiliepimų, kai jų
            yra bent penki; iki tol — iš (b) šaltinio atsiliepimų.
          </li>
          <li>Autorius bet kada gali paprašyti pašalinti savo atsiliepimą parašęs adresu kontakt@kalkmate.pl.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Informacinis turinys ir naudojimas", title: "Informacinis", accent: "turinys",
      body: (
        <OL>
          <li>
            Svetainėje skelbiamas turinys, visų pirma tinklaraščio straipsniai (kalkmate.pl/blog), pagalbos puslapis ir DUK,
            yra tik informacinio ir mokomojo pobūdžio. Pardavėjas stengiasi, kad jis būtų aktualus ir teisingas, tačiau
            negarantuoja jo išsamumo ar tinkamumo konkrečiam tikslui; egzaminų klausimais viršenybę turi Lenkijos centrinės
            egzaminų komisijos (CKE) ir atitinkamų egzaminus organizuojančių institucijų pranešimai.
          </li>
          <li>
            DI funkcijų (skaičiuotuvo, AI Chat, svetainės pokalbio) sugeneruoti sprendimai kuriami automatiškai dirbtinio
            intelekto modelių ir gali būti klaidingi. Jie skirti mokymuisi palengvinti — naudotojas turėtų juos patikrinti.
            Pardavėjas negarantuoja jokių konkrečių mokymosi, kontrolinių darbų ar egzaminų, įskaitant brandos egzaminus, rezultatų.
          </li>
          <li>
            <B>KalkMate neleidžiama naudoti per brandos egzaminus, egzaminus, kontrolinius darbus ar apklausas.</B> Elektroninių
            įrenginių (įskaitant skaičiuotuvus su belaidžiu ryšiu ir kamera) atsinešimas ir naudojimas egzamino metu draudžiamas
            CKE taisyklėmis ir pranešimais (taip pat kitų egzaminus organizuojančių institucijų taisyklėmis) ir gali lemti
            egzamino rezultatų anuliavimą. Įrenginys skirtas mokytis namuose. Už įrenginio naudojimą pažeidžiant egzamino
            taisykles ar mokyklos nuostatus atsako naudotojas.
          </li>
          <li>
            Svetainės turinys (tekstai, nuotraukos, grafika, tinklaraščio straipsniai) saugomas autorių teisių. Jį galima
            naudoti leidžiamo naudojimo ribose, įskaitant ištraukų citavimą nurodant šaltinį; kitokiam naudojimui reikia
            Pardavėjo sutikimo.
          </li>
          <li>
            <B>KalkMate mobilioji programėlė</B> (iOS ir Android) yra nemokamas skaičiuotuvo priedas. Ji jungiasi prie
            skaičiuotuvo per Bluetooth, susiejus skaičiuotuvo ekrane rodomu kodu, ir leidžia: siųsti užduotis per
            telefono internetą, kai skaičiuotuvas neturi Wi-Fi („Internetas per telefoną“), keisti skaičiuotuvo
            nustatymus, peržiūrėti istoriją, užrašus ir kontrolinius darbus, redaguoti užrašus ir atnaujinti
            skaičiuotuvo programinę įrangą. Naudotis reikia telefono su Bluetooth Low Energy, programėlės, atsisiųstos
            iš App Store arba Google Play (taip pat taikomos šių parduotuvių sąlygos), ir skaičiuotuvo su Bluetooth
            palaikančia programine įranga. Skaičiuotuvas visiškai veikia ir be programėlės (per Wi-Fi); Pardavėjas
            gali plėtoti ir keisti programėlės funkcijas.
          </li>
          <li>
            Naudojant „Internetą per telefoną“ programėlė tik perduoda šifruotus duomenis tarp skaičiuotuvo ir
            KalkMate serverio, neturėdama prieigos prie jų turinio (duomenų tvarkymo taisyklės — Privatumo politika,
            3.19 punktas). DI funkcijos veikia tokiomis pačiomis sąlygomis kaip per Wi-Fi (įskaitant DI žetonų
            nurašymą iš paskyros). Duomenys perduodami telefono interneto ryšiu — galimus operatoriaus mokesčius už
            duomenų perdavimą moka naudotojas pagal savo planą (užduotis su nuotrauka paprastai užima kelis šimtus KB,
            programinės įrangos atnaujinimas — kelis MB).
          </li>
          <li>
            Programinės įrangos atnaujinimą per telefoną visada reikia patvirtinti skaičiuotuve; skaičiuotuvas įdiegia
            tik Pardavėjo pasirašytą programinę įrangą ir prieš įdiegdamas patikrina baterijos įkrovą. Jei naudotojas
            skaičiuotuvo nustatymuose pasirenka „beta“ atnaujinimų kanalą, jis gauna bandomąsias versijas, kuriose
            gali būti klaidų; į stabilųjį kanalą jis gali bet kada grįžti.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Nuolaidų kodai, rekomendacijos ir dovanų kortelės", title: "Nuolaidų kodai", accent: "ir dovanų kortelės",
      body: (
        <OL>
          <li>
            <B>Nuolaidų kodai — bendrosios taisyklės.</B> Nuolaidos kodas įvedamas užsakymo formoje prieš mokėjimą. Vienam
            užsakymui galima panaudoti vieną kodą (nuolaidos kodą, partnerio kodą, rekomendacijos kodą arba dovanų kortelę).
            Nuolaida taikoma produktų kainai, o ne siuntimo išlaidoms. Kodų negalima iškeisti į pinigus ar kitokią naudą;
            konkretaus kodo sąlygos (nuolaida, galiojimas, panaudojimų skaičius, galimas susiejimas su el. pašto adresu)
            nurodomos pranešime ar skelbime, kuriuo kodas buvo pateiktas. Nuolaida taikoma, jei kodas galioja mokėjimo pradžios momentu.
          </li>
          <li>
            <B>Asmeniniai kodai pranešimuose.</B> Asmeniniai nuolaidų kodai (pvz., priminime apie neužbaigtą mokėjimą — §10 2
            punktas, arba naujienlaiškio pasveikinimo serijoje — §10 6 punktas) siunčiami tik asmenims, davusiems sutikimą gauti
            komercinę informaciją elektroninėmis priemonėmis. Kodas priminime apie neužbaigtą mokėjimą sumažina kainą 5%, galioja
            4 dienas nuo išsiuntimo (tiksli galiojimo pabaigos data ir valanda nurodomos pranešime), gali būti panaudotas vieną
            kartą ir yra <B>susietas su el. pašto adresu</B>, kuriuo buvo išsiųstas, — jis veikia tik užsakymui, pateiktam
            nurodžius tą adresą. Pardavėjas tuo pačiu el. pašto adresu siunčia ne daugiau kaip vieną tokį kodą per 30 dienų.
            Kodo gavimas negarantuojamas ir nesuteikia teisės reikalauti jį išduoti.
          </li>
          <li>
            <B>Programa „Rekomenduok draugui“.</B> Klientas, turintis paskyrą ir apmokėtą užsakymą, gauna asmeninį rekomendacijos
            kodą (rodomas kliento skydelyje; kvietimas el. paštu siunčiamas tik davus sutikimą gauti komercinę informaciją).
            Rekomenduotas asmuo, įvedęs kodą arba pasinaudojęs rekomendacijos nuoroda, gauna 5% nuolaidą pirmajam pirkiniui
            parduotuvėje. Rekomendavęs asmuo gauna 500 000 DI žetonų atlygį, įskaitomą į jo paskyros balansą, kai rekomenduoto
            asmens užsakymas apmokamas, nuo mokėjimo praeina 14 dienų ir per tą laiką užsakymas nebuvo atšauktas ar grąžintas
            (įskaitant sutarties atsisakymą ar pretenziją). Atlygis nesuteikiamas už rekomendavimą sau pačiam (užsakymas iš
            rekomendavusiojo paskyros ar el. pašto adreso) arba jei rekomenduotas asmuo jau anksčiau pirko. Žetonų negalima
            iškeisti į pinigus. Programa „Rekomenduok draugui“ yra atskira nuo §9 nurodytos partnerių programos.
          </li>
          <li>
            <B>Dovanų kortelės.</B> Dovanų kortelę galima įsigyti adresu kalkmate.pl/karta-podarunkowa pasirinkta suma (nuo
            50 PLN iki 2 000 PLN), mokant Lenkijos zlotais. Pirkėjas nurodo gavėjo vardą ir el. pašto adresą, neprivalomą
            žinutę ir išsiuntimo datą (ne vėliau kaip per 365 dienas nuo pirkimo). Gavus mokėjimą pirkėjas gauna patvirtinimą su
            kortelės kodu, o gavėjas pasirinktą dieną (apie 9:00 Lenkijos laiku) gauna pranešimą su kodu. Kortelė galioja
            12 mėnesių nuo jos išsiuntimo gavėjui dienos (data nurodoma pranešime), gali būti panaudota vieną kartą ir skirta
            atsiskaityti už užsakymą parduotuvėje kalkmate.pl, mokamą PLN. Jei kortelės vertė viršija užsakymo kainą, perteklius
            negrąžinamas (lieka sumokėti mokėjimų operatoriaus minimalią 2 PLN sumą). Kortelės negalima iškeisti į pinigus, o
            nepanaudota vertė pasibaigus galiojimui negrąžinama. Pirkėjas, kuris yra vartotojas, gali atsisakyti dovanų kortelės
            pirkimo sutarties per 14 dienų nuo pirkimo, jei kortelė nebuvo panaudota, — tada Pardavėjas grąžina sumokėtą sumą ir
            anuliuoja kortelę. Už gavėjo el. pašto adreso teisingumą atsako pirkėjas.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Baigiamosios nuostatos", title: "Baigiamosios", accent: "nuostatos",
      body: (
        <OL>
          <li>Klausimams, kurių nereglamentuoja šios taisyklės, taikomos Lenkijos civilinio kodekso, Lenkijos vartotojų teisių įstatymo ir Lenkijos elektroninių paslaugų teikimo įstatymo nuostatos.</li>
          <li>
            Pardavėjas gali keisti taisykles dėl svarbių priežasčių (pvz., teisės aktų pakeitimų, mokėjimo ar pristatymo būdų
            pasikeitimo, naujų paslaugų). Pakeitimai įsigalioja jų paskelbimo svetainėje dieną; naudotojai, turintys paskyrą arba
            besinaudojantys tęstinėmis paslaugomis (pvz., naujienlaiškiu), informuojami el. paštu. Sutartims, sudarytoms iki
            pakeitimo įsigaliojimo, taikoma sutarties sudarymo dieną galiojusi taisyklių redakcija.
          </li>
          <li>
            Ginčus su verslininkais nagrinėja teismas, kurio jurisdikcijai priklauso Pardavėjo buveinė. Ginčus su vartotojais
            nagrinėja pagal bendrąsias taisykles kompetentingas teismas; tai neatima iš vartotojo apsaugos, kurią suteikia
            imperatyviosios jo įprastinės gyvenamosios vietos šalies teisės nuostatos. Vartotojas taip pat gali pasinaudoti
            neteisminiais skundų nagrinėjimo ir reikalavimų tenkinimo būdais, pvz., kreiptis į vartotojų teisių gynėjus ar
            vartotojų organizacijas.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "Pakeitimų istorija", title: "Pakeitimų", accent: "istorija",
      body: (
        <>
          <P>2026 m. gruodžio 21 d. taisyklių redakcija. Ankstesni pakeitimai:</P>
          <OL>
            <li><B>2026-12-21</B> — §12 KalkMate mobilioji programėlė (Bluetooth, „Internetas per telefoną“, atnaujinimai per telefoną, beta kanalas).</li>
            <li><B>2026-12-19</B> — §10 automatiniai pranešimai (paslaugų ir rinkodaros), priminimas apie neužbaigtą mokėjimą su nuolaidos kodu sutikimą davusiems asmenims, „Pranešti, kai bus prieinama“, medžiaga „30 brandos egzamino uždavinių“; naujas §13 (nuolaidų kodai, programa „Rekomenduok draugui“, dovanų kortelės); buvę §13–14 dabar yra §14–15.</li>
            <li><B>2026-12-14</B> — §3 Stripe / Klarna mokėjimai ir neapmokėtų užsakymų atšaukimas; §4 siuntos į užsienį ir muitai; §7 atnaujintos duomenų apsaugos taisyklės; nauji §10 (el. laiškai ir naujienlaiškis), §11 (klientų atsiliepimai), §12 (informacinis turinys, tinklaraštis, draudimas naudoti per egzaminus); §13 pakeitimų taisyklės ir teismo jurisdikcija vartotojams.</li>
            <li><B>2026-10-28</B> — §9 partnerių programa.</li>
            <li><B>2026-01-01</B> — pirmoji taisyklių redakcija.</li>
          </OL>
          <P>Ankstesnes redakcijas Pardavėjas pateikia paprašius (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Dėkojame už pasitikėjimą ir KalkMate pirkimą. Jei turite klausimų dėl užsakymo,
      grąžinimo ar pretenzijos — esame pasiekiami adresu kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "Galioja nuo · 2026-12-21 · redakcija 2026-12-21 (§12 KalkMate mobilioji programėlė; pakeitimų istorija §15)",
  otherDocLabel: "→ Privatumo politika",
  homeLabel: "← Pagrindinis puslapis",
};

export default doc;
