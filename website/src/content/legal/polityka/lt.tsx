import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie litewskie pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Privatumo politika: BDAR ir slapukai | KalkMate",
  metaDescription:
    "Kaip KalkMate saugo jūsų duomenis: ką renkame ir kodėl, kiek laiko saugome, statistika be slapukų, Microsoft Clarity, naujienlaiškis, pokalbis su DI ir jūsų teisės pagal BDAR.",
  badge: "BDAR · atitinka ES 2016/679",
  dateLabel: "Atnaujinta · 2026-12-22",
  eyebrow: "[ privatumas ] · 14 skyrių",
  h1: "Privatumo",
  h1Accent: "politika",
  intro: "Kokius duomenis renkame, kodėl juos tvarkome, kas turi prie jų prieigą ir kaip galite pasinaudoti savo teisėmis. Pagal BDAR.",
  bindingNote: (
    <>
      Tai informacinis vertimas, pateikiamas jūsų patogumui. Teisiškai privaloma yra lenkiška šios privatumo
      politikos versija — esant neatitikimų, viršenybę turi <A href="/polityka-prywatnosci">lenkiška versija</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Bendrosios nuostatos", title: "Bendrosios", accent: "nuostatos",
      body: (
        <>
          <P>
            Ši Privatumo politika nustato svetainės KalkMate.pl (toliau — „Svetainė“), įskaitant internetinę parduotuvę,
            kliento skydelį, pokalbių asistentą, tinklaraštį ir paslaugas, pasiekiamas iš KalkMate skaičiuotuvo (kartu —
            „Paslaugos“), Naudotojų asmens duomenų tvarkymo ir apsaugos taisykles.
          </P>
          <Gap>
            <P>
              Duomenų valdytojas ypač daug dėmesio skiria Naudotojų privatumo gerbimui ir jų asmens duomenų saugumui. Asmens
              duomenys tvarkomi laikantis 2016 m. balandžio 27 d. Europos Parlamento ir Tarybos reglamento (ES) 2016/679
              (Bendrasis duomenų apsaugos reglamentas, BDAR) ir Lenkijos teisės aktų, įskaitant 2024 m. liepos 12 d. Lenkijos
              elektroninių ryšių įstatymą (kiek tai susiję su slapukais ir elektronine rinkodara).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Duomenų valdytojas", title: "Duomenų", accent: "valdytojas",
      body: (
        <>
          <P>
            Per Svetainę renkamų asmens duomenų valdytojas yra <B>Kacper Popko</B>, vykdantis ūkinę veiklą įmonės
            pavadinimu <B>KAJPA Kacper Popko</B> (toliau — „Duomenų valdytojas“):
          </P>
          <CompanyBox
            rows={[
              { label: "Mokesčių kodas (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Buveinės adresas", value: "ul. Zastawie I 37, 16-070 Choroszcz, Lenkija" },
              { label: "Trumpasis pavadinimas", value: "KAJPA", mono: true },
              { label: "El. paštas", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Telefonas", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              Duomenų valdytojas nėra paskyręs duomenų apsaugos pareigūno. Asmens duomenų tvarkymo klausimais su Duomenų
              valdytoju galima susisiekti:
            </P>
          </Gap>
          <UL>
            <li>el. paštu: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>telefonu: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>per svetainėje esančią kontaktinę formą.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Renkami duomenys", title: "Renkami", accent: "duomenys",
      body: (
        <>
          <P>
            Tvarkome toliau aprašytų kategorijų duomenis. Tikslai, teisiniai pagrindai ir saugojimo laikotarpiai apibendrinti
            4 ir 5 skyriuose, o gavėjai — 6 skyriuje.
          </P>

          <SubH>3.1. Jūsų pateikiami duomenys (užsakymas, paskyra, kontaktas)</SubH>
          <UL>
            <li>vardas ir pavardė, el. pašto adresas, telefono numeris,</li>
            <li>InPost atsiėmimo punkto (paštomato Paczkomat) adresas arba — siunčiant į užsienį — pristatymo adresas (gatvė, pašto kodas, miestas, šalis),</li>
            <li>egzemplioriaus personalizavimas: jūsų pasirinktas DI atrakinimo kodas ir ant įrenginio etiketės spausdinamas vardas ar slapyvardis,</li>
            <li>užsakyme panaudotas nuolaidos kodas arba partnerio kodas,</li>
            <li>
              susikuriant paskyrą: el. pašto adresas, slaptažodis (saugome tik jo bcrypt maišos reikšmę), neprivalomai — vardas;
              prisijungiant per Google — Google perduodamas el. pašto adresas, vardas ir pavardė bei profilio nuotrauka,
            </li>
            <li>paskyroje išsaugotas turinys: su skaičiuotuvu sinchronizuojami užrašai ir kontroliniai darbai, AI Chat pokalbiai skydelyje (įskaitant pridėtus vaizdus), pasirinktas DI modelis ir kalba,</li>
            <li>jūsų susirašinėjimo su mumis turinys (el. paštas, kontaktinė forma, pretenzija).</li>
          </UL>

          <SubH>3.2. Lankomumo statistika (be slapukų)</SubH>
          <P>Kai puslapis rodomas, jūsų naršyklė siunčia trumpą pranešimą mūsų serveriui. Įrašome:</P>
          <UL>
            <li>IP adreso maišos reikšmę — 16 SHA-256 maišos su slaptu raktu simbolių; paties IP adreso nesaugome,</li>
            <li>informaciją apie naršyklę (user agent), aplankyto puslapio adresą (be parametrų su prieigos raktais ar mokėjimo duomenimis) ir domeną,</li>
            <li>
              pirmajam apsilankymo puslapiui: nukreipusį puslapį (referrer), kampanijos parametrus iš adreso
              (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) ir tai, ar adrese buvo reklamos
              paspaudimo identifikatorius (pvz., <Mono>gclid</Mono>, <Mono>fbclid</Mono> — pačios reikšmės nesaugome); pagal tai
              nustatome srauto šaltinį (paieškos sistema, reklama, socialiniai tinklai, el. paštas, DI pokalbių robotas,
              rekomendacijos nuoroda, tiesioginis apsilankymas).
            </li>
          </UL>
          <P>
            Šis mechanizmas nieko neįrašo į jūsų įrenginį ir nieko iš jo neskaito. Jei jūsų naršyklė siunčia signalą „Do Not
            Track“, apsilankymai neregistruojami. IP maišos reikšmė yra pseudonimizuoti duomenys — laikome juos asmens duomenimis.
            Šiuos duomenis saugome 180 dienų.
          </P>

          <SubH>3.3. Anoniminė pirkimų analitika</SubH>
          <P>
            Norėdami suprasti, kuriame etape klientai nutraukia pirkimą, skaičiuojame anoniminius įvykius: nukreipimo puslapio
            peržiūrą, pirkimo skilties peržiūrą, slinkimo gylį (25/50/75/100%), peržiūrėtas skiltis, pažymėtų mygtukų
            paspaudimus, atidarytus DUK klausimus, užsakymo formos atidarymą ir pateikimą, kiekio ar šalies pakeitimą, nuolaidos
            kodo patikros rezultatą (be paties kodo), formos klaidos tipą, užsakymo lango uždarymą, mokėjimo pradžią ir grįžimo iš mokėjimo sistemos rezultatą (apmokėta / laukiama / klaida). Su
            kiekvienu įvykiu saugome tik: puslapio kalbą, įrenginio tipą (telefonas / kompiuteris), formoje pasirinktą pristatymo
            šalį, mokėjimų operatorių, apytikslį laiką nuo puslapio įkėlimo, srauto kanalą, kampanijos pavadinimą
            ir jos priemonę (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            Nesaugome IP adresų, user agent, jokio asmens, įrenginio ar sesijos identifikatoriaus, formos duomenų ar slapukų —
            vieno asmens įvykių negalima susieti tarpusavyje. Pagal šiuos duomenis jūsų identifikuoti neįmanoma, todėl jie
            renkami nepriklausomai nuo jūsų pasirinkimo slapukų juostoje. Jie automatiškai ištrinami po 395 dienų (13 mėnesių).
          </P>

          <SubH>3.4. Užsakymo šaltinis</SubH>
          <P>
            Pateikus užsakymą užfiksuojame, kaip mus radote — pirmąjį ir paskutinį apsilankymą (kanalas, šaltinis, terpė,
            kampanija, pirmas aplankytas puslapis, data). Jei sutikote su analitiniais slapukais, šią informaciją įsimena jūsų
            naršyklė (raktas <Mono>km-attr</Mono>, iki 90 dienų) ir perduoda ją kartu su užsakymu. Be šio sutikimo jūsų įrenginyje
            nieko neįrašoma, o šaltinį nustatome palygindami užsakymo IP maišos reikšmę su paskutinių 30 dienų lankomumo
            statistika (3.2 punktas). Šaltinį saugome kartu su užsakymo duomenimis ir naudojame tik pardavimo kanalams vertinti
            bei partnerių programos atsiskaitymams — ne reklamai ar profiliavimui.
          </P>

          <SubH>3.5. Sandorių duomenys</SubH>
          <UL>
            <li>užsakymų istorija, vykdymo būsena, siuntų numeriai ir sekimo būsena,</li>
            <li>
              mokėjimo duomenys — juos tvarko Przelewy24 (BLIK, pavedimas, kortelė) ir Stripe (kortelės ir kiti mokėjimo formoje
              rodomi būdai, pvz., Klarna — užsakymams į užsienį ir DI žetonų paketams); niekada negauname ir nesaugome pilnų
              mokėjimo kortelių numerių,
            </li>
            <li>sąskaitos faktūros ir kasos kvitai,</li>
            <li>informacija apie DI žetonų balansą, pirkimus ir aktyvavimus (įskaitant aktyvuotus licencijos kodus iš dėžutės).</li>
          </UL>
          <P>
            Po sėkmingo pirkimo gali pasirodyti „Google Customer Reviews“ langas su klausimu, ar norite gauti Google apklausą apie
            pirkimą. Kad jis būtų parodytas, Google scenarijui perduodame jūsų el. pašto adresą, užsakymo numerį, pristatymo šalį
            ir numatomą pristatymo datą. Google siunčia apklausą tik tada, jei tame lange sutinkate; nuo tada Google duomenis
            tvarko kaip savarankiškas duomenų valdytojas pagal{" "}
            <A href="https://policies.google.com/privacy">Google privatumo politiką</A>.
          </P>

          <SubH>3.6. Pokalbis su DI asistentu svetainėje</SubH>
          <P>Kai pradedate pokalbį svetainės pokalbių lange (taisyklių §8), tvarkome:</P>
          <UL>
            <li>pokalbio pradžioje nurodytą el. pašto adresą,</li>
            <li>jūsų žinučių ir asistento atsakymų turinį su data ir laiku,</li>
            <li>puslapio, iš kurio išsiųsta žinutė, adresą, puslapio kalbą ir informaciją apie naršyklę (user agent),</li>
            <li>
              <B>tik jei sutikote su analitiniais slapukais</B>: apsilankymo svetainėje eigą (aplankytus puslapius ir
              peržiūrėtas skiltis, su laiku) ir pokalbio identifikatorių, pridedamą prie Microsoft Clarity sesijos įrašo — taip
              galime matyti, ko ieškojote, ir geriau atsakyti. Be šio sutikimo apsilankymo eiga nerenkama.
            </li>
          </UL>
          <P>
            Patikra „Aš ne robotas“ atlieka skaičiavimą jūsų naršyklėje — ji nesinaudoja trečiųjų šalių paslaugomis ir neįrašo
            slapukų. Pokalbis (be jūsų el. pašto adreso) perduodamas DI modelio teikėjui — Anthropic (Claude), o atsarginiu
            atveju OpenRouter (žr. 6 skyrių) — tik atsakymui sugeneruoti.
          </P>

          <SubH>3.7. Užduočių nuotraukos ir sprendimai iš KalkMate skaičiuotuvo</SubH>
          <P>
            Kai sprendžiate užduotį KalkMate skaičiuotuvu, susietu su jūsų paskyra, skaičiuotuvas į mūsų serverį siunčia
            įmontuota kamera padarytą užduoties nuotrauką (JPEG failą) arba klaviatūra įvestą užduoties tekstą. Tvarkome:
          </P>
          <UL>
            <li>užduoties nuotrauką arba įvestą užduoties tekstą ir sugeneruotą sprendimą, su data ir laiku,</li>
            <li>naudotus skaičiuotuvo nustatymus (atsakymo kalbą, detalumo lygį),</li>
            <li>susiejimą su jūsų paskyra — nuotrauką ir sprendimą priskiriame paskyrai, su kuria skaičiuotuvas buvo susietas užduoties išsiuntimo metu,</li>
            <li>skaičiuotuvo identifikatorių (Device ID), jo programinės įrangos versiją, paskutinį IP adresą, iš kurio jis jungėsi prie serverio, ir techninį įrenginio įvykių žurnalą (pvz., paleidimai iš naujo, Wi-Fi klaidos; saugomi tik naujausi įrašai).</li>
          </UL>
          <P>
            Nuotrauka naudojama užduočiai išspręsti, tačiau joje atsitiktinai gali būti asmens duomenų — pvz., jūsų rašysena,
            vardas darbo lape ar kitų asmenų duomenys. <B>Prašome fotografuoti tik pačią užduotį</B> — be vardų, parašų,
            dokumentų ar kitų asmens duomenų.
          </P>
          <P>
            Nuotrauką (arba užduoties tekstą) per OpenRouter, Inc. (JAV) siunčiame DI modelio teikėjui — numatytuoju atveju
            Google (Gemini), o jei kliento skydelyje pasirinktas kitas modelis, to modelio teikėjui (žr. 6 ir 7 skyrius) — tik
            sprendimui sugeneruoti. Prie užklausos nepridedame jūsų el. pašto adreso, vardo ar skaičiuotuvo identifikatoriaus.
            Tai yra jūsų prašomos paslaugos dalis (BDAR 6 straipsnio 1 dalies b punktas). Užduočių nuotraukų ir sprendimų
            nenaudojame DI modeliams mokyti.
          </P>
          <P>
            Nuotraukos saugomos mūsų serveryje. Kartu su užduočių istorija galite jas peržiūrėti kliento skydelyje, o Duomenų
            valdytojo įgalioti asmenys gali jas peržiūrėti administravimo skydelyje — tik klaidoms diagnozuoti, jūsų užklausoms
            nagrinėti ir piktnaudžiavimui užkirsti (teisėtas interesas, BDAR 6 straipsnio 1 dalies f punktas). Nuotraukos
            automatiškai ištrinamos praėjus 180 dienų nuo jų padarymo arba anksčiau, kai ištrinama jūsų paskyra. Užduočių ir
            sprendimų istorija saugoma tol, kol egzistuoja jūsų paskyra, ir ištrinama kartu su ja. Ištrinti anksčiau galite
            paprašyti parašę adresu <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            Skaičiuotuvą į kitą paskyrą galima perkelti ne dažniau kaip kartą per 30 dienų. Kad to laikytumėmės ir užkirstume kelią apribojimų apėjimui, prie skaičiuotuvo saugome paskutinės su juo susietos paskyros identifikatorių ir paskutinio paskyros pakeitimo datą — taip pat ir atsiejus skaičiuotuvą (teisėtas interesas, BDAR 6 straipsnio 1 dalies f punktas). Identifikatorius automatiškai ištrinamas praėjus 30 dienų po atsiejimo, o data — praėjus 30 dienų po paskyros pakeitimo. Jei ištrinate savo paskyrą, identifikatorius pašalinamas iš karto ir iki šio termino pabaigos lieka tik data. Nesutikimą su šiuo tvarkymu galite pareikšti parašę adresu{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Nuotolinė pagalba skaičiuotuve</SubH>
          <P>
            Jei patys įjungiate „Nuotolinę pagalbą“ skaičiuotuve (Nustatymai → WiFi ir paskyra), sesijos metu į administravimo
            skydelį siunčiame tiesioginį skaičiuotuvo ekrano vaizdą, o pagalbos darbuotojas gali nuotoliniu būdu spausti
            klavišus. Visos sesijos metu ekrano kampe matomas žymeklis; sesija baigiasi automatiškai. Ekrano vaizdas
            nearchyvuojamas — kiekvienas naujas vaizdas pakeičia ankstesnį.
          </P>

          <SubH>3.9. Naujienlaiškis ir sutikimas dėl rinkodaros</SubH>
          <P>
            Naujienlaiškį (naujienos, akcijos ir kuponai) siunčiame tik asmenims, pažymėjusiems savanorišką sutikimą —
            registruojantis, užsakymo formoje arba kliento skydelyje. Kaip sutikimo įrodymą saugome: el. pašto adresą, datą,
            sutikimo davimo vietą, sutikimo tekstą ir IP adresą (svečių užsakymuose be paskyros — be IP adreso). Siųsdami taip
            pat naudojame jūsų vardą ir kalbą, o naujienlaiškio nuorodose yra kampanijos žymė
            (<Mono>utm_source=newsletter</Mono>), kad matytume bendrą apsilankymų iš leidimo skaičių. Laiškų atidarymo nesekame.
          </P>
          <P>
            Naujienlaiškiui taip pat galite užsiregistruoti per svetainės formą (pvz., siūlančią nemokamą PDF „30 brandos
            egzamino uždavinių“). Tokią registraciją patvirtinate nuoroda, išsiųsta nurodytu adresu (iki patvirtinimo saugome
            adresą, kalbą, registracijos šaltinį ir IP adresą — be patvirtinimo apie 7 dienas); sutikimas užregistruojamas tik
            po patvirtinimo. Medžiagą gaunate patvirtinę registraciją, o atsisakius prenumeratos atsisiųstas failas neatimamas.
          </P>
          <P>
            Pagal sutikimą dėl rinkodaros taip pat siunčiame automatinius pranešimus: pasveikinimo seriją (iki trijų pranešimų
            per maždaug 7 dienas nuo užsiregistravimo), sezonines kampanijas (pvz., prieš brandos egzaminus ar mokslo metų
            pradžią), kvietimą į programą „Rekomenduok draugui“ ir pranešimus su asmeniniais nuolaidų kodais. Asmeninis kodas
            saugomas mūsų duomenų bazėje kartu su el. pašto adresu, su kuriuo jis susietas (kodas veikia tik užsakymui, pateiktam
            nurodžius tą adresą), jo galiojimo pabaigos data ir pranešimu, iš kurio jis gautas. Šių pranešimų nuorodose yra
            pranešimo tipo žymė (<Mono>utm_source=email&amp;utm_medium=flow</Mono>), kad matytume bendrą apsilankymų ir užsakymų
            iš pranešimo skaičių.
          </P>
          <P>
            Sutikimą galite bet kada atšaukti — per nuorodą „atsisakyti prenumeratos“ kiekviename pranešime arba kliento
            skydelyje. Be sutikimo siunčiame tik paslaugų pranešimus (3.15 punktas), be reklaminio turinio.
          </P>

          <SubH>3.10. Priminimai apie mokėjimą</SubH>
          <UL>
            <li>
              <B>Užsakymai, apmokami BLIK arba pavedimu (Przelewy24)</B>, kurie lieka neapmokėti, gauna vieną priminimą el. paštu
              su nuoroda mokėjimui užbaigti (praėjus kelioms valandoms po užsakymo). Neapmokėti užsakymai automatiškai atšaukiami
              po 30 dienų.
            </li>
            <li>
              <B>Mokėjimai kortele (Stripe)</B> — jei pradedate mokėjimą ir jo neužbaigiate, užfiksuojame jūsų el. pašto adresą,
              vardą, kalbą, šalį, sumą ir krepšelio santrauką ir siunčiame <B>vieną</B> priminimą (po 2–48 valandų, ne daugiau
              kaip vieną per 7 dienas). Jei neturite galiojančio sutikimo dėl rinkodaros (3.9 punktas), priminime nėra nuolaidų ar
              reklamos (pagrindas: teisėtas interesas). Jei turite, priminime gali būti asmeninis 5% kodas — galiojantis 4 dienas,
              vienkartinis, susietas su jūsų el. pašto adresu (ne daugiau kaip vienas toks kodas per 30 dienų) — ir, jei kodas
              lieka nepanaudotas, vienas pranešimas netrukus iki jo galiojimo pabaigos (pagrindas: sutikimas). Pranešime yra
              nuoroda „atsisakyti prenumeratos“; atsisakymą įsimename (tik el. pašto adresą), kad daugiau niekada jums
              nepriminti. Neužbaigtų mokėjimų įrašai ištrinami po 30 dienų.
            </li>
          </UL>

          <SubH>3.11. Prašymai palikti atsiliepimą ir atsiliepimų skelbimas</SubH>
          <P>
            Praėjus 5–14 dienų nuo apmokėto užsakymo pristatymo galime išsiųsti vieną prašymą palikti atsiliepimą (ne dažniau
            kaip kartą per 60 dienų tam pačiam adresui; nesikreipiame į adresus, atsisakiusius naujienlaiškio). Jei paliekate
            atsiliepimą, saugome įvertinimą, tekstą, parašą (pvz., „Jonas P.“), kalbą ir datą. Atsiliepimą svetainėje (su
            parašu, įvertinimu ir data) skelbiame tik atsiliepimo formoje pažymėjus sutikimą ir patikrinę, ar jis atitinka
            taisykles. Per parduotuvės formą atsiliepimą gali palikti tik produktą pirkę ir gavę asmenys (nuoroda iš užsakymo).
            Taip pat skelbiame ankstesnius klientų atsiliepimus, surinktus prieš atidarant parduotuvę (atsiliepimų forma,
            Allegro), — su vardu ir pavardės pirmąja raide, vietove, įvertinimu ir data, tik jų autorių sutikimu (taisyklių §11).
          </P>

          <SubH>3.12. Partnerių programa</SubH>
          <P>
            Jei dalyvaujate partnerių programoje (taisyklių §9), tvarkome jūsų partnerio kodą, su jūsų kodu pateiktus užsakymus
            (be pirkėjų duomenų — matote tik skaičių ir vertę), komisinius atlyginimus ir — išmokoms — sąskaitos savininko vardą
            ir pavardę, banko sąskaitos numerį (IBAN) bei mokestiniams atsiskaitymams reikalingus duomenis. Partnerio kodą iš
            rekomendacijos nuorodos (<Mono>?ref=</Mono>) jūsų naršyklė įsimena iki 30 dienų, kad užsakant būtų pritaikyta nuolaida
            (9 skyrius).
          </P>

          <SubH>3.13. Susirašinėjimas ir klientų aptarnavimas</SubH>
          <P>
            Laiškai, išsiųsti adresu <Mono>kontakt@kalkmate.pl</Mono> arba per kontaktinę formą, saugomi mūsų pašto dėžutėje. Kad
            atsakytume greičiau, galime parengti atsakymo <B>juodraštį</B> su DI modeliu (Anthropic — Claude, atsarginiu atveju
            OpenRouter), perduodami jam laišką ir atsakymui reikalingus jūsų užsakymų duomenis. Juodraštį visada perskaito,
            redaguoja ir išsiunčia žmogus — DI niekada pats nesiunčia pranešimų ir nepriima sprendimų jūsų klausimu.
          </P>

          <SubH>3.14. Siuntos į užsienį ir muitai</SubH>
          <P>
            Siuntoms į užsienį vežėjui perduodame gavėjo vardą ir pavardę, pristatymo adresą, telefoną ir el. paštą (žr. 6
            skyrių). Siuntoms už Europos Sąjungos ribų vežėjas ir paskirties šalies muitinės institucijos taip pat gauna muitinės
            dokumentus (prekių aprašymą ir vertę, gavėjo duomenis) — tai būtina sutarčiai įvykdyti.
          </P>

          <SubH>3.15. Automatiniai pranešimai ir siuntimo žurnalas</SubH>
          <P>
            Kai kurie pranešimai siunčiami automatiškai įvykus tam tikram įvykiui. <B>Paslaugų pranešimai</B> (be reklamos,
            sutarčiai vykdyti arba remiantis mūsų teisėtu interesu rūpintis klientu): informacija, kad siunta ruošiama
            (pakuojama) ir išsiųsta, patarimai, kaip po pristatymo paruošti ir naudoti skaičiuotuvą, pranešimas apie mažą DI
            žetonų likutį paskyroje (ne dažniau kaip kartą per 30 dienų), pranešimai apie dovanų kortelę ir atlygį pagal programą
            „Rekomenduok draugui“, taip pat pranešimai partnerių programos dalyviams (pardavimų suvestinės, priminimai apie
            išmokėti prieinamą balansą — suvestines galima išjungti skydelyje). <B>Rinkodaros pranešimai</B> (pasveikinimo serija,
            sezoninės kampanijos, kvietimas į programą „Rekomenduok draugui“, asmeniniai nuolaidų kodai) siunčiami tik turint
            galiojantį sutikimą (3.9 punktas).
          </P>
          <P>
            Kiekvienas išsiuntimas registruojamas žurnale: el. pašto adresas, pranešimo tipas, įvykio identifikatorius (pvz.,
            užsakymo numeris), kalba, būsena ir data. Žurnalas užtikrina, kad tas pats pranešimas nebūtų išsiųstas du kartus,
            leidžia įrodyti, kad rinkodaros pranešimas išsiųstas turint galiojantį sutikimą, ir naudojamas išsiuntimams
            skaičiuoti. Laiškų atidarymo nesekame (jokių sekimo pikselių).
          </P>

          <SubH>3.16. Pranešimas apie prieinamumą</SubH>
          <P>
            Jei užsiregistruojate per formą „Pranešti, kai bus prieinama“, saugome jūsų el. pašto adresą, produktą, kalbą ir
            registracijos datą tik tam, kad išsiųstume vieną pranešimą, kai produktas vėl bus parduodamas (pagrindas: BDAR 6
            straipsnio 1 dalies b punktas — paslauga jūsų prašymu). Registracija nėra sutikimas gauti naujienlaiškį. Adresą
            ištriname išsiuntę pranešimą, bet ne vėliau kaip po 180 dienų nuo registracijos; anksčiau — jūsų prašymu.
          </P>

          <SubH>3.17. Dovanų kortelės</SubH>
          <P>
            Perkant dovanų kortelę tvarkome pirkėjo vardą ir el. pašto adresą, gavėjo vardą ir el. pašto adresą, asmeninę žinutę,
            kortelės vertę, pasirinktą išsiuntimo datą, mokėjimo duomenis ir kortelės kodą. Gavėjo adresas naudojamas tik
            kortelei jam išsiųsti pasirinktą dieną (ir galimiems paslaugų pranešimams apie tą kortelę) — jis neįtraukiamas į
            naujienlaiškį. Pateikdamas gavėjo duomenis pirkėjas turėtų apie tai jį informuoti; gavėjas bet kada gali pasinaudoti
            savo teisėmis (8 skyrius).
          </P>

          <SubH>3.18. Programa „Rekomenduok draugui“</SubH>
          <P>
            Klientas, turintis paskyrą ir apmokėtą užsakymą, gauna asmeninį rekomendacijos kodą. Kai kas nors užsako su tuo kodu,
            užfiksuojame ryšį: kodą, užsakymo numerį, rekomenduoto asmens paskyrą arba el. pašto adresą, žetonų skaičių ir
            atlygio būseną (laukiama / suteikta / atšaukta). Tikriname, ar rekomenduotas asmuo perka pirmą kartą ir ar tai nėra
            rekomendavimas sau pačiam. Skydelyje rekomendavęs asmuo mato tik rekomendacijų ir atlygių skaičių — be rekomenduotų
            asmenų duomenų. Pagrindas: BDAR 6 straipsnio 1 dalies b punktas (programos sąlygos, taisyklių §13).
          </P>
          <P>
            Skaičiuotuvų nuoma ir tapatybės patikra nuomai be užstato siūlomos tik Lenkijoje ir aprašytos šios politikos{" "}
            <A href="/polityka-prywatnosci#sek-3">lenkiškoje versijoje</A>.
          </P>
          <SubH>3.19. KalkMate mobilioji programėlė (Bluetooth)</SubH>
          <P>
            KalkMate mobilioji programėlė (iOS ir Android) jungiasi prie jūsų skaičiuotuvo per Bluetooth Low Energy.
            Ji leidžia siųsti užduotis per telefono internetą, kai skaičiuotuvas neturi Wi-Fi („Internetas per
            telefoną“), keisti skaičiuotuvo nustatymus, peržiūrėti jame išsaugotą istoriją, užrašus ir kontrolinius
            darbus, redaguoti užrašus ir atnaujinti skaičiuotuvo programinę įrangą. Bluetooth funkcijos veikia be
            paskyros ir prisijungimo; prisijungimas prie KalkMate paskyros programėlėje yra savanoriškas (žr. toliau).
          </P>
          <UL>
            <li>
              <B>Susiejimas.</B> Telefonas jungiasi tik prie skaičiuotuvo, su kuriuo buvo susietas skaičiuotuvo ekrane
              rodomu kodu (susiejimo režimą įjungiate skaičiuotuvo meniu). Bluetooth ryšys yra šifruojamas.
              Skaičiuotuvas įsimena ne daugiau kaip 3 susietus telefonus; juos galite pašalinti skaičiuotuve, o
              atkūrus gamyklinius nustatymus pašalinami visi.
            </li>
            <li>
              <B>Internetas per telefoną — be prieigos prie turinio.</B> Skaičiuotuvas šifruoja ryšį su mūsų serveriu
              (TLS) visame kelyje — nuo skaičiuotuvo iki serverio. Programėlė perduoda tik šifruotus duomenis ir tik į
              KalkMate serverius (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>)
              — nei programėlė, nei telefonas neturi prieigos prie užduoties turinio, nuotraukos, sprendimo ar
              skaičiuotuvo prisijungimo duomenų ir jų nesaugo. Užduotį tvarkome taip pat, kaip per Wi-Fi (3.7
              punktas).
            </li>
            <li>
              <B>Ką įrašome serveryje.</B> Užduočiai, išsiųstai per telefoną, papildomai įrašome, kad ji atėjo per
              programėlę, taip pat programėlės platformą ir versiją (pvz., <Mono>ios/1.0.0</Mono>) — kartu su
              skaičiuotuvo identifikatoriumi. Paskutinis skaičiuotuvo IP adresas tada yra tinklo, kuriuo naudojasi
              telefonas, adresas. Tai naudojama statistikai, klaidų diagnostikai ir apsaugai nuo piktnaudžiavimo
              (užklausų limitai). Atnaujindama programinę įrangą programėlė atsisiunčia failą tiesiai iš mūsų serverio
              naudodama 24 valandas galiojantį bilietą, išduotą jūsų skaičiuotuvui, — serveris tada mato telefono IP
              adresą ir skaičiuotuvo identifikatorių iš bilieto.
            </li>
            <li>
              <B>Kas lieka telefone.</B> Tik duomenys, reikalingi pakartotiniam prisijungimui: Bluetooth susiejimo
              raktai (juos valdo telefono sistema), skaičiuotuvo identifikatorius ir pavadinimas, o jei taip
              pasirinksite, — DI kodas apsaugotoje sistemos saugykloje (iOS „Keychain“ / Android Keystore),
              atrakinamas biometrija arba telefono kodu ir neįtraukiamas į atsargines kopijas. Istoriją, užrašus ir
              kontrolinius darbus programėlė tik rodo, nuskaitydama juos iš skaičiuotuvo, ir telefone jų nesaugo.
              Atnaujinimo failas saugomas laikinai ir ištrinamas po įdiegimo, ne vėliau kaip po 7 dienų. Programėlėje
              nėra reklamų ir analitikos įrankių.
            </li>
            <li>
              <B>KalkMate paskyra programėlėje (iOS, savanoriška).</B> Programėlėje galite prisijungti prie tos pačios
              paskyros kaip ir skydelyje svetainėje kalkmate.pl — el. paštu ir slaptažodžiu arba per „Prisijungti su
              Apple“ — taip pat susikurti paskyrą, atkurti slaptažodį (nuorodą siunčiame el. paštu) ir <B>ištrinti
              paskyrą tiesiai programėlėje</B> (ta pačia apimtimi kaip skydelyje, 8 skyrius). Prisijungus programėlė
              atsisiunčia iš mūsų serverio ir rodo paskyros duomenis: profilį, užsakymus ir siuntos būseną, priskirtus
              skaičiuotuvus, DI žetonų likutį ir istoriją, sprendimų istoriją, užrašus ir kontrolinius darbus,
              „Rekomenduok draugui“ kodą, partnerių programos duomenis ir el. pašto pranešimų nustatymus — taip pat
              kaip interneto skydelis, nuolat jų telefone nesaugodama. Naudojant „Prisijungti su Apple“ iš Apple
              gauname Apple paskyros identifikatorių (susietą su KalkMate paskyra), el. pašto adresą ir — tik pirmą
              kartą prisijungiant ir jei juo pasidalijate — vardą; jei pasirinksite „Slėpti mano el. paštą“, gausime
              tik Apple persiuntimo adresą (<Mono>…@privaterelay.appleid.com</Mono>), kuriuo siunčiame su paskyra
              susijusius pranešimus. Su esama paskyra Apple susiejame tik tada, kai Apple patvirtina el. pašto adresą.
              Prisijungus programėlė saugo sesijos prieigos raktą (atsitiktinį, galiojantį iki 60 dienų, atnaujinamą)
              iOS „Keychain“, tik šiame įrenginyje ir be kopijos „iCloud“; serveryje saugome tik jo maišos reikšmę,
              įrenginio pavadinimą ir paskutinio naudojimo laiką. Atsijungus, pakeitus ar atkūrus slaptažodį arba
              ištrynus paskyrą sesija panaikinama. Ištrindami paskyrą taip pat atšaukiame „Prisijungti su Apple“
              prieigą. Programėlė neparduoda DI žetonų ar kito turinio — ji tik rodo likutį.
            </li>
            <li>
              <B>Push pranešimai (iOS ir Android, neprivaloma).</B> Jei prisijungę leisite pranešimus, serveryje
              išsaugome šio telefono pranešimų žetoną — iPhone telefone Apple (APNs), Android telefone Google
              (Firebase Cloud Messaging) — susietą su paskyra ir programėlės sesija, taip pat programėlės kalbą ir
              pasirinktas kategorijas (užsakymai ir siuntos, DI žetonai, skaičiuotuvo atnaujinimai). Pranešimus
              siunčiame per Apple Push Notification service (iOS) arba Google paslaugą Firebase Cloud Messaging
              (Android); juose būna, pvz., užsakymo numeris, siuntos būsena, žetonų likutis ar programinės įrangos
              versija — niekada užduočių ar sprendimų turinys. Žetoną ištriname atsijungus, ištrynus paskyrą arba
              kai Apple arba Google praneša, kad jis nebegalioja. Kategorijas išjungsite programėlėje (Paskyra →
              Push pranešimai), o visus pranešimus — iOS arba Android nustatymuose. Teisinis pagrindas: BDAR 6
              straipsnio 1 dalies b punktas.
            </li>
            <li>
              <B>Leidimai.</B> Bluetooth (Android: „Netoliese esantys įrenginiai“; Android 11 ir senesnėse versijose
              sistema Bluetooth įrenginių paieškai reikalauja ir vietovės leidimo — programėlė jūsų vietovės
              neskaito), prieiga prie interneto, pranešimai (neprivaloma — pvz., kad skaičiuotuvas siunčia užduotį per
              telefoną) ir veikimas fone (kad skaičiuotuvas galėtų išsiųsti užduotį, kai programėlė neatidaryta;
              Android tada rodomas nuolatinis pranešimas). Leidimus bet kada galite atšaukti telefono nustatymuose —
              skaičiuotuvas toliau veikia per Wi-Fi.
            </li>
          </UL>
          <P>
            Programėlę atsisiunčiate iš App Store (Apple) arba Google Play (Google); parduotuvių operatoriai su
            programėlės atsisiuntimu ir atnaujinimu susijusius duomenis tvarko kaip atskiri duomenų valdytojai pagal
            savo taisykles. Teisinis pagrindas: BDAR 6 str. 1 d. b p. (paslauga, kurios prašote), o statistikos ir
            apsaugos nuo piktnaudžiavimo atžvilgiu — BDAR 6 str. 1 d. f p. (teisėtas interesas).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Tikslas ir teisinis pagrindas", title: "Tvarkymo", accent: "tikslas",
      body: (
        <>
          <P>Tvarkymo tikslų ir juos atitinkančių BDAR teisinių pagrindų apžvalga.</P>
          <BasisTable
            head={["Tvarkymo tikslas", "Teisinis pagrindas pagal BDAR"]}
            rows={[
              ["Pirkimo–pardavimo sutarties vykdymas, įskaitant egzemplioriaus personalizavimą (DI kodas, vardas ant etiketės)", "BDAR 6 str. 1 d. b p."],
              ["Mokėjimų aptarnavimas (Przelewy24, Stripe)", "BDAR 6 str. 1 d. b p."],
              ["Paskyros tvarkymas, prisijungimas (įskaitant per Google), užrašai ir kontroliniai darbai", "BDAR 6 str. 1 d. b p."],
              ["AI Chat paslaugos teikimas skydelyje", "BDAR 6 str. 1 d. b p."],
              ["Užduočių sprendimas KalkMate skaičiuotuvu (užduoties nuotraukos ar teksto perdavimas DI modeliui, užduočių ir nuotraukų istorija kliento skydelyje)", "BDAR 6 str. 1 d. b p."],
              ["KalkMate mobilioji programėlė: šifruotų užduočių perdavimas per telefoną, skaičiuotuvo nustatymai, užrašai ir atnaujinimai", "BDAR 6 str. 1 d. b p."],
              ["Užduoties siuntimo būdas (Wi-Fi / telefonas, programėlės versija) — statistika, diagnostika, užklausų limitai", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
              ["Užduočių nuotraukų saugojimas ir peržiūra klaidoms diagnozuoti, užklausoms nagrinėti ir piktnaudžiavimui užkirsti", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
              ["Skaičiuotuvo paskyros keitimo ribojimas (paskutinės paskyros identifikatorius, pakeitimo data) — apribojimų apėjimo prevencija", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
              ["Nuotolinė pagalba skaičiuotuve (jūsų prašymu)", "BDAR 6 str. 1 d. b p."],
              ["Pokalbis su DI asistentu svetainėje (pokalbis, el. paštas, atsakymas el. laišku)", "BDAR 6 str. 1 d. b p. (paslauga jūsų prašymu)"],
              ["Pokalbių peržiūra siekiant gerinti aptarnavimą ir asistentą", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
              ["Apsilankymo eigos ir Clarity įrašo susiejimas su pokalbiu", "BDAR 6 str. 1 d. a p. (sutikimas su analitiniais slapukais)"],
              ["Produktų siuntimas, įskaitant siuntas į užsienį ir muitinį įforminimą", "BDAR 6 str. 1 d. b ir c p."],
              ["Reikalavimų nustatymas, vykdymas ir gynimas", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
              ["Pretenzijų ir susirašinėjimo nagrinėjimas, įskaitant DI parengtus atsakymų juodraščius", "BDAR 6 str. 1 d. b, c ir f p."],
              ["Sąskaitų faktūrų ir kvitų išrašymas, apskaitos tvarkymas", "BDAR 6 str. 1 d. c p. (teisinė prievolė)"],
              ["Partnerių programa (kodas, komisiniai, išmokos)", "BDAR 6 str. 1 d. b ir c p."],
              ["Naujienlaiškis ir komercinė informacija el. paštu", "BDAR 6 str. 1 d. a p. (sutikimas) kartu su Lenkijos elektroninių ryšių įstatymo 398 str."],
              ["Sutikimų dėl rinkodaros įrodymų ir prenumeratos atsisakiusių adresų sąrašo saugojimas", "BDAR 6 str. 1 d. c ir f p. (atskaitomybė)"],
              ["Priminimas apie neapmokėtą užsakymą (Przelewy24)", "BDAR 6 str. 1 d. b p."],
              ["Vienas priminimas apie neužbaigtą mokėjimą kortele (Stripe) be nuolaidos", "BDAR 6 str. 1 d. f p. (teisėtas interesas; galima atsisakyti)"],
              ["Priminimas apie neužbaigtą mokėjimą su asmeniniu nuolaidos kodu, pasveikinimo serija, sezoninės kampanijos, kvietimas į „Rekomenduok draugui“", "BDAR 6 str. 1 d. a p. (sutikimas) kartu su Lenkijos elektroninių ryšių įstatymo 398 str."],
              ["Su el. pašto adresu susietas asmeninis nuolaidos kodas (patikra apmokant)", "BDAR 6 str. 1 d. b p."],
              ["Automatiniai paslaugų pranešimai (siuntimas, patarimai po pirkimo, mažas žetonų likutis, pranešimai partneriams)", "BDAR 6 str. 1 d. b ir f p."],
              ["Automatinių pranešimų žurnalas (apsauga nuo dublikatų, atskaitomybė už sutikimus)", "BDAR 6 str. 1 d. c ir f p."],
              ["Pranešimas apie prieinamumą", "BDAR 6 str. 1 d. b p. (paslauga jūsų prašymu)"],
              ["Dovanų kortelė (pirkėjas ir gavėjas)", "BDAR 6 str. 1 d. b p.; gavėjo duomenys — BDAR 6 str. 1 d. f p. (kortelės pristatymas)"],
              ["Programa „Rekomenduok draugui“ (kodas, nuolaida, atlygis žetonais)", "BDAR 6 str. 1 d. b p."],
              ["Prašymas palikti atsiliepimą po pristatymo", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
              ["Atsiliepimo su parašu skelbimas", "BDAR 6 str. 1 d. a p. (sutikimas)"],
              ["Lankomumo statistika be slapukų (IP maiša, puslapis, srauto šaltinis)", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
              ["Užsakymo šaltinio nustatymas pagal lankomumo statistiką", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
              ["Srauto šaltinio įsiminimas naršyklėje (km-attr) ir Microsoft Clarity", "BDAR 6 str. 1 d. a p. (sutikimas su analitiniais slapukais)"],
              ["Anoniminė pirkimų analitika (piltuvėlis)", "Anoniminiai duomenys — BDAR netaikomas"],
              ["Atsarginės kopijos, saugumas, užklausų ribojimas, piktnaudžiavimo prevencija", "BDAR 6 str. 1 d. f p. (teisėtas interesas)"],
            ]}
          />
          <Gap>
            <P>
              Duomenų pateikimas yra savanoriškas, bet būtinas sutarčiai sudaryti ir vykdyti (pvz., be pristatymo adreso
              negalime išsiųsti užsakymo). Duomenų pateikimas naujienlaiškiui ir atsiliepimams yra visiškai savanoriškas.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Saugojimo laikotarpis", title: "Saugojimo", accent: "laikotarpis",
      body: (
        <>
          <P>
            Asmens duomenis saugome teisės aktų reikalaujamą laikotarpį arba tiek laiko, kiek būtina tvarkymo tikslams
            pasiekti:
          </P>
          <ULWide>
            <li><B>Sandorių duomenys, sąskaitos faktūros ir kvitai:</B> 5 metus nuo kalendorinių metų, kuriais atsirado mokestinė prievolė, pabaigos.</li>
            <li><B>Su sutartimi susiję duomenys:</B> sutarties galiojimo laikotarpiu ir teisės aktų reikalaujamą laiką (pvz., 6 metus dėl reikalavimų senaties).</li>
            <li><B>Užsakymo šaltinis:</B> kartu su užsakymo duomenimis.</li>
            <li><B>Paskyra, užrašai, kontroliniai darbai:</B> iki paskyros ištrynimo (galite tai padaryti patys skydelyje). Užsakymai po to saugomi be ryšio su paskyra, teisės aktų reikalaujama apimtimi.</li>
            <li><B>Su DI žetonais susiję duomenys</B> (balansas, paketų pirkimai, aktyvuoti kodai)<B>:</B> tol, kol egzistuoja paskyra, ir 3 metus po jos ištrynimo.</li>
            <li><B>AI Chat istorija:</B> kol naudotojas ištrina pokalbį ar paskyrą.</li>
            <li><B>Užduočių nuotraukos iš skaičiuotuvo:</B> 180 dienų nuo nuotraukos padarymo, vėliau ištrinamos automatiškai; anksčiau — ištrynus paskyrą arba jūsų prašymu.</li>
            <li><B>Užduoties siuntimo būdas</B> (Wi-Fi / telefonas, programėlės versija)<B>:</B> kartu su užduočių istorija; paskutinis skaičiuotuvo prisijungimo būdas — kartu su skaičiuotuvo duomenimis.</li>
            <li><B>Skaičiuotuvo užduočių ir sprendimų istorija</B> (įvestas užduoties tekstas, sprendimas, data)<B>:</B> tol, kol egzistuoja paskyra; ištrinama kartu su paskyra arba anksčiau jūsų prašymu.</li>
            <li><B>Skaičiuotuvo susiejimas su paskyra:</B> paskutinės paskyros identifikatorius — 30 dienų po skaičiuotuvo atsiejimo (ištrynus paskyrą pašalinamas iš karto); paskutinio paskyros pakeitimo data — 30 dienų nuo pakeitimo.</li>
            <li><B>Lankomumo statistika</B> (IP maiša, naršyklė, puslapiai, srauto šaltinis)<B>:</B> 180 dienų, vėliau ištrinama automatiškai.</li>
            <li><B>Anoniminė pirkimų analitika:</B> 395 dienas (13 mėnesių), vėliau ištrinama automatiškai.</li>
            <li><B>Microsoft Clarity</B> (tik gavus sutikimą)<B>:</B> pagal Microsoft taisykles — sesijų įrašai paprastai iki 30 dienų, apibendrinti duomenys iki 13 mėnesių.</li>
            <li><B>Naujienlaiškis:</B> iki sutikimo atšaukimo. Sutikimo ir jo atšaukimo įrodymai saugomi reikalavimų senaties laikotarpį (iki 6 metų) arba iki paskyros ištrynimo; naujienlaiškio ar priminimų atsisakęs adresas lieka atsisakymų sąraše, kad daugiau niekada jam nerašytume.</li>
            <li><B>Neužbaigti mokėjimai kortele:</B> 30 dienų.</li>
            <li><B>Automatinių pranešimų žurnalas:</B> 24 mėnesius nuo išsiuntimo, vėliau ištrinamas automatiškai.</li>
            <li><B>Su el. pašto adresu susieti asmeniniai nuolaidų kodai:</B> adresas automatiškai pašalinamas iš kodo praėjus 24 mėnesiams nuo jo galiojimo pabaigos; užsakyme panaudotas kodas lieka užsakymo duomenyse.</li>
            <li><B>Registracijos „Pranešti, kai bus prieinama“:</B> iki pranešimo išsiuntimo, ne ilgiau kaip 180 dienų.</li>
            <li><B>Nepatvirtintos registracijos naujienlaiškiui:</B> iki patvirtinimo nuorodos galiojimo pabaigos (7 dienos), vėliau ištrinamos automatiškai (ne vėliau kaip per kitą dieną).</li>
            <li><B>Dovanų kortelės:</B> kaip sandorių duomenys — 5 metus nuo kalendorinių metų, kuriais kortelė buvo apmokėta, pabaigos.</li>
            <li><B>Programa „Rekomenduok draugui“:</B> tol, kol egzistuoja rekomendavusio asmens paskyra; atlygio (žetonų) duomenys — kaip su DI žetonais susiję duomenys.</li>
            <li><B>Atsiliepimai:</B> paskelbtas atsiliepimas — kol jis pašalinamas jūsų prašymu (arba mūsų); kiti prašymo palikti atsiliepimą duomenys — kartu su užsakymo duomenimis.</li>
            <li><B>Svetainės pokalbiai</B> (el. paštas, turinys, apsilankymo eiga)<B>:</B> 12 mėnesių nuo paskutinės pokalbio žinutės, vėliau ištrinami automatiškai; anksčiau — jūsų prašymu.</li>
            <li><B>Susirašinėjimas el. paštu:</B> tiek, kiek reikia klausimui išspręsti, o vėliau — iki galimų reikalavimų senaties termino pabaigos.</li>
            <li><B>Partnerių programa:</B> dalyvavimo laikotarpiu; išmokų duomenys — 5 metus nuo mokestinių metų pabaigos.</li>
            <li><B>Duomenų bazės atsarginės kopijos:</B> kopijos serveryje — 30 dienų (visada bent 7 naujausios); kopijos už serverio ribų (nuosavame privačiame Duomenų valdytojo serveryje Lenkijoje) — 90 dienų. Iš duomenų bazės ištrinti duomenys iš atsarginių kopijų išnyksta joms keičiantis.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Duomenų teikimas", title: "Duomenų", accent: "teikimas",
      body: (
        <>
          <P>Asmens duomenys gali būti teikiami šių kategorijų gavėjams:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznanė, Lenkija – BLIK, pavedimų ir kortelių mokėjimų operatorius.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Airija) – kortelių ir kitų būdų mokėjimų operatorius užsakymams į užsienį ir DI žetonų paketams. Jei pasirenkate <B>Klarna</B> atidėtąjį mokėjimą, Klarna jūsų duomenis tvarko kaip savarankiškas duomenų valdytojas (įskaitant kreditingumo vertinimą).</li>
            <li><B>InPost</B> – pristatymas į paštomatus; paštomato pasirinkimo žemėlapis (InPost Geowidget) įkeliamas iš InPost serverių tik tada, kai jį atidarote užsakymo formoje.</li>
            <li><B>Siuntimo tarpininkai ir vežėjai</B> – Base Courier (anksčiau BLPaczka) ir Furgonetka (siuntų užsakymas) bei siuntą pristatantys vežėjai (InPost, DPD, UPS, GLS ir kiti, nurodyti pranešime apie išsiuntimą); siuntoms už ES ribų — taip pat paskirties šalies muitinės tarpininkai ir institucijos.</li>
            <li><B>El. pašto prieglobos paslaugų teikėjas</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Lenkija (KRS 0000939910, NIP 9721323212) (sandorių laiškų ir naujienlaiškio siuntimas, pašto dėžutė kontakt@kalkmate.pl).</li>
            <li><B>Serverio (VPS) paslaugų teikėjas</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Lenkija (KRS 0000220286, NIP 8992520556), duomenų centras Milane (Italija, ES) (duomenų bazės, užduočių nuotraukų ir Svetainės failų saugojimas).</li>
            <li><B>OpenRouter, Inc.</B> (JAV) – tarpininkas, suteikiantis prieigą prie DI modelių; gauna AI Chat žinutes iš skydelio ir iš KalkMate skaičiuotuvo siunčiamas užduočių nuotraukas ir tekstus (3.7 punktas), o atsarginiu atveju — svetainės pokalbio žinutes. Jam neperduodame jūsų el. pašto adreso.</li>
            <li><B>DI modelių teikėjai</B> (per OpenRouter) – numatytuoju atveju Google (Gemini); jei kliento skydelyje pasirinktas kitas modelis, – jo teikėjas (šiuo metu galima rinktis, be kita ko, Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI ir Perplexity modelius) arba subjektas, OpenRouter pavedimu teikiantis tą modelį. Jie gauna užklausos turinį, įskaitant užduoties nuotrauką ar tekstą iš skaičiuotuvo, tik atsakymui sugeneruoti; OpenRouter nustatymuose išjungėme užklausų naudojimą modeliams mokyti, o DeepSeek ir Qwen modelius teikia OpenRouter pasirinkti teikėjai, o ne jų kinų kūrėjai.</li>
            <li><B>Anthropic, PBC</B> (JAV) – DI modelis Claude: atsakymai svetainės pokalbyje (3.6 punktas), atsakymų į susirašinėjimą juodraščiai (3.13 punktas) ir naujienlaiškio turinio vertimas.</li>
            <li><B>Google</B> – prisijungimas su Google paskyra (jei jį pasirenkate), „Google Customer Reviews“ langas po pirkimo (3.5 punktas) ir push pranešimų pristatymas Android telefonuose — Firebase Cloud Messaging (jei juos įjungiate, 3.19 punktas).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – analitikos įrankis (šilumos žemėlapiai, sesijų įrašai), naudojamas tik davus sutikimą su analitiniais slapukais — žr. 9 skyrių.</li>
            <li><B>Apskaitos programinės įrangos teikėjas</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Warszawa, Lenkija (KRS 0000424600, NIP 5222885734) — internetinė apskaitos sistema (buhalterinė apskaita, sąskaitų faktūrų duomenys).</li>
            <li><B>Pagal įstatymą įgalioti subjektai</B> – valstybės institucijos, įskaitant mokesčių ir muitinės institucijas, ir teismai (jei to reikalauja teisės aktai).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              Mūsų pavedimu duomenis tvarkantys subjektai tai daro pagal duomenų tvarkymo sutartis ir privalo užtikrinti duomenų
              konfidencialumą bei taikyti tinkamas saugumo priemones. Mokėjimų operatoriai, vežėjai, Google (apklausos atveju),
              Klarna ir valstybės institucijos gali būti savarankiški duomenų valdytojai — tada jie duomenis tvarko pagal savo
              taisykles. Asmens duomenų neparduodame.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Perdavimas už EEE ribų", title: "Perdavimas", accent: "už EEE ribų",
      body: (
        <>
          <P>
            Kai kurie gavėjai (įskaitant OpenRouter, Anthropic, DI modelių teikėjus, Google, Microsoft ir Stripe grupės JAV
            bendroves) gali tvarkyti duomenis už Europos ekonominės erdvės (EEE) ribų, visų pirma JAV. Tokiais atvejais:
          </P>
          <UL>
            <li>perdavimas grindžiamas Europos Komisijos sprendimu dėl tinkamumo (subjektams, sertifikuotiems pagal ES ir JAV duomenų privatumo sistemą) arba Europos Komisijos patvirtintomis standartinėmis sutarčių sąlygomis,</li>
            <li>kai užsakymas siunčiamas į šalį už EEE ribų, gavėjo duomenis perduodame vežėjui ir tos šalies muitinės institucijoms, nes tai būtina sutarčiai įvykdyti (BDAR 49 straipsnio 1 dalies b punktas).</li>
          </UL>
          <Gap>
            <P>Taikomų apsaugos priemonių kopiją galite gauti parašę adresu <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Naudotojų teisės", title: "Naudotojų", accent: "teisės",
      body: (
        <>
          <P>Pagal BDAR jūs turite šias teises:</P>

          <SubH>8.1. Teisė susipažinti su duomenimis — BDAR 15 straipsnis</SubH>
          <P>
            Turite teisę gauti patvirtinimą, ar tvarkome jūsų asmens duomenis, o jei taip — susipažinti su jais ir gauti jų
            kopiją.
          </P>

          <SubH>8.2. Teisė reikalauti ištaisyti duomenis — BDAR 16 straipsnis</SubH>
          <P>Turite teisę reikalauti nedelsiant ištaisyti netikslius duomenis arba papildyti neišsamius duomenis.</P>

          <SubH>8.3. Teisė reikalauti ištrinti duomenis („teisė būti pamirštam“) — BDAR 17 straipsnis</SubH>
          <P>
            Tam tikrais atvejais turite teisę reikalauti ištrinti savo asmens duomenis. Paskyrą galite ištrinti patys kliento
            skydelyje — tada ištriname paskyrą, užrašus, kontrolinius darbus, AI Chat pokalbius, skaičiuotuvo užduočių istoriją ir
            nuotraukas bei sutikimus; užsakymai saugomi teisės aktų reikalaujama apimtimi.
          </P>

          <SubH>8.4. Teisė apriboti tvarkymą — BDAR 18 straipsnis</SubH>
          <P>Tam tikrais atvejais galite reikalauti apriboti duomenų tvarkymą.</P>

          <SubH>8.5. Teisė į duomenų perkeliamumą — BDAR 20 straipsnis</SubH>
          <P>
            Turite teisę gauti savo duomenis susistemintu, įprastai naudojamu ir kompiuterio skaitomu formatu ir persiųsti
            juos kitam duomenų valdytojui.
          </P>

          <SubH>8.6. Teisė nesutikti — BDAR 21 straipsnis</SubH>
          <P>
            Turite teisę nesutikti, kad duomenys būtų tvarkomi rinkodaros tikslais arba remiantis teisėtu interesu (pvz.,
            lankomumo statistika, užsakymo šaltinio nustatymas, priminimai apie mokėjimą, prašymai palikti atsiliepimą,
            automatiniai paslaugų pranešimai). Priminimų apie mokėjimą ir prašymų palikti atsiliepimą galite atsisakyti per
            nuorodą pranešime.
          </P>

          <SubH>8.7. Teisė atšaukti sutikimą — BDAR 7 straipsnio 3 dalis</SubH>
          <P>
            Jei tvarkymas grindžiamas sutikimu, galite jį bet kada atšaukti (naujienlaiškis — nuoroda „atsisakyti prenumeratos“
            arba kliento skydelis; analitiniai slapukai — 9 skyrius; atsiliepimo skelbimas — el. paštu). Sutikimo atšaukimas
            neturi įtakos iki atšaukimo vykdyto tvarkymo teisėtumui.
          </P>

          <SubH>8.8. Teisė pateikti skundą priežiūros institucijai — BDAR 77 straipsnis</SubH>
          <P>
            Turite teisę pateikti skundą Lenkijos Asmens duomenų apsaugos tarnybos pirmininkui (PUODO) arba jūsų gyvenamosios
            šalies priežiūros institucijai, jei manote, kad jūsų duomenų tvarkymas pažeidžia BDAR.
          </P>
          <InfoBox title="PUODO · kontaktai">
            ul. Stawki 2, 00-193 Warszawa, Lenkija<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>Norėdami pasinaudoti pirmiau nurodytomis teisėmis, susisiekite su mumis el. paštu arba per kontaktinę formą.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Slapukai", title: "Slapukai", accent: "",
      body: (
        <>
          <SubH>9.1. Kas yra slapukai ir naršyklės atmintis</SubH>
          <P>
            Slapukai (cookies) — tai nedideli tekstiniai failai, įrašomi į naudotojo įrenginį lankantis interneto svetainėje.
            Panašiai veikia naršyklės atmintis (localStorage, sessionStorage) — toliau abu aprašome kartu.
          </P>

          <SubH>9.2. Kategorijos ir sutikimas</SubH>
          <ULWide>
            <li><B>Būtinieji</B> — reikalingi jūsų prašomoms funkcijoms (prisijungimas, krepšelis, užsakymo forma, mokėjimas, pokalbis, jūsų pasirinkimo juostoje įsiminimas). Jiems sutikimo nereikia.</li>
            <li><B>Analitiniai</B> — Microsoft Clarity (šilumos žemėlapiai, sesijų įrašai), srauto šaltinio įsiminimas ir prie pokalbio pridedama apsilankymo eiga. Juos naudojame <B>tik paspaudus „Priimti visus“</B> sutikimo juostoje.</li>
          </ULWide>
          <P>
            Nenaudojame reklaminių slapukų ar reklamos tinklų pikselių. Lankomumo statistika (3.2 punktas) ir anoniminė pirkimų
            analitika (3.3 punktas) veikia be slapukų ir nieko neįrašydamos į jūsų įrenginį.
          </P>

          <SubH>9.3. Slapukų ir naršyklės atminties raktų sąrašas</SubH>
          <DataTable
            head={["Pavadinimas", "Tipas", "Paskirtis", "Trukmė", "Kategorija"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "jūsų pasirinkimas sutikimo juostoje (versija, pasirinkimas, data)", "iki pakeitimo", "būtinasis"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "slapukas (HttpOnly)", "prisijungusio naudotojo sesija", "30 dienų", "būtinasis"],
              ["next-auth.csrf-token, next-auth.callback-url (taip pat su priešdėliu __Host- / __Secure-)", "slapukas", "prisijungimo apsauga nuo CSRF, grįžimas po prisijungimo", "naršyklės sesija", "būtinasis"],
              ["next-auth.state, next-auth.pkce.code_verifier", "slapukas", "prisijungimo per Google apsauga", "iki 15 min.", "būtinasis"],
              ["km_post_auth_redirect", "localStorage", "grįžimas į tinkamą puslapį po registracijos ar el. pašto patvirtinimo", "24 val.", "būtinasis"],
              ["km_cart", "localStorage", "krepšelio turinys", "iki krepšelio ištuštinimo", "būtinasis"],
              ["km_checkout_ctx", "sessionStorage", "šalis ir el. paštas iš formos nukreipiant į mokėjimą", "iki skirtuko uždarymo", "būtinasis"],
              ["__stripe_mid, __stripe_sid", "slapukas (Stripe)", "sukčiavimo prevencija mokant kortele — įrašo Stripe, kai atidarote užsakymo formą (arba davus analitinį sutikimą, kai rodomas Klarna mokėjimo pranešimas)", "1 metai / 30 min.", "būtinasis"],
              ["km_ref", "localStorage", "partnerio kodas iš rekomendacijos nuorodos, kad užsakant būtų pritaikyta nuolaida", "30 dienų", "būtinasis (jūsų prašymu — apsilankymas per nuorodą su kodu)"],
              ["kalkmate-panel-lang", "localStorage", "kliento skydelio kalba", "iki pakeitimo", "būtinasis"],
              ["km-support-chat", "localStorage", "jūsų pokalbio identifikatorius (tęsimas perkrovus puslapį)", "iki paspaudžiant „Baigti“", "būtinasis"],
              ["km-support-journey", "sessionStorage", "prie pokalbio pridedama apsilankymo eiga (3.6 punktas)", "iki skirtuko uždarymo", "analitinis (sutikimas)"],
              ["km-attr", "localStorage", "pirmasis ir paskutinis srauto šaltinis, perduodamas su užsakymu (3.4 punktas)", "90 dienų", "analitinis (sutikimas)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "slapukas (Microsoft Clarity)", "grįžtančių naudotojų atpažinimas, sesijų įrašai, šilumos žemėlapiai", "nuo sesijos iki 1 metų (pagal Microsoft)", "analitinis (sutikimas)"],
            ]}
          />
          <P>
            „Google Customer Reviews“ langas po pirkimo (3.5 punktas) įkelia Google scenarijų, kuris gali įrašyti savus Google
            slapukus pagal Google politiką. Administravimo skydelis (tik darbuotojams) naudoja atskirą sesijos slapuką.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity įkeliamas tik davus sutikimą su analitiniais slapukais sutikimo juostoje („Priimti visus“).
            Neįrašome kliento skydelio, prisijungimo ir registracijos puslapių, skaičiuotuvo susiejimo ir atsiliepimo formos, o
            įrašymas sustabdomas, kai puslapio adrese yra prieigos raktų ar mokėjimo duomenų. Duomenis tvarko Microsoft
            Corporation pagal <A href="https://learn.microsoft.com/en-us/clarity/faq">Microsoft Clarity privatumo politiką</A>.
          </P>

          <SubH>9.5. Sprendimo pakeitimas ir slapukų valdymas</SubH>
          <P>
            Sutikimą galite bet kada pakeisti ar atšaukti per nuorodą „Slapukų nustatymai“ kiekvieno puslapio poraštėje — vėl
            pasirodys sutikimo juosta; pasirinkus „Tik būtinuosius“ ištriname analitinius slapukus ir naršyklėje įrašytus
            duomenis, o analitikos įrankiai nustoja veikti. Slapukus taip pat galite blokuoti naršyklės nustatymuose; tačiau
            išjungus būtinuosius slapukus gali nepavykti prisijungti, naudotis krepšeliu ar pateikti užsakymo.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Duomenų saugumas", title: "Saugumas", accent: "",
      body: (
        <>
          <P>Taikome tinkamas technines ir organizacines priemones, kad apsaugotume asmens duomenis nuo:</P>
          <UL>
            <li>neteisėtos prieigos,</li>
            <li>praradimo,</li>
            <li>sunaikinimo,</li>
            <li>neteisėto pakeitimo,</li>
            <li>neteisėto atskleidimo.</li>
          </UL>
          <Gap size={5}>
            <P>Visų pirma taikome:</P>
          </Gap>
          <UL>
            <li>SSL/TLS (HTTPS) šifravimą, taip pat tarp skaičiuotuvo ir serverio,</li>
            <li>šifruotą Bluetooth ryšį su mobiliąja programėle, prieinamą tik telefonams, susietiems skaičiuotuvo ekrane rodomu kodu; per telefoną siunčiamos užduotys šifruojamos visame kelyje tarp skaičiuotuvo ir serverio (3.19 punktas),</li>
            <li>saugų slaptažodžių saugojimą (bcrypt su druska),</li>
            <li>saugias naudotojų sesijas (HttpOnly, Secure slapukai),</li>
            <li>IP adresų pseudonimizavimą statistikoje (maiša su slaptu raktu),</li>
            <li>prieigos prie duomenų ribojimą tik įgaliotiems asmenims, su dviejų veiksnių prisijungimu prie administravimo skydelio,</li>
            <li>užklausų limitus ir apsaugą nuo robotų,</li>
            <li>reguliarius programinės įrangos ir sistemos atnaujinimus,</li>
            <li>infrastruktūros saugumo stebėseną,</li>
            <li>kasdienes duomenų bazės atsargines kopijas, prie kurių prieigą turi tik Duomenų valdytojas.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automatizavimas ir profiliavimas", title: "Automatizavimas", accent: "",
      body: (
        <>
          <P>
            Svetainėje netaikomas automatizuotas sprendimų priėmimas, įskaitant profiliavimą, kuris sukeltų teisinių pasekmių
            Naudotojams ar panašiu būdu reikšmingai juos paveiktų.
          </P>
          <Gap>
            <P>
              AI Chat skydelyje, užduočių sprendimas iš skaičiuotuvo ir svetainės pokalbio asistentas yra pagalbiniai įrankiai,
              kurie atsako į naudotojų klausimus, tačiau nepriima automatizuotų teisinį poveikį turinčių sprendimų. Su pokalbiu
              susieta apsilankymo eiga (tik gavus sutikimą) naudojama tik atsakymui pritaikyti ir svetainei tobulinti. Užsakymo
              šaltinis ir lankomumo statistika naudojami tik pardavimo kanalams vertinti — pagal juos nekuriame klientų profilių
              ir netaikome reklamos. Pokalbių lange informuojame, kad bendraujate su DI.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Vaikų duomenys", title: "Vaikų", accent: "duomenys",
      body: (
        <>
          <P>
            Svetaine KalkMate.pl gali naudotis nepilnamečiai (vidurinių mokyklų mokiniai). Jei naudotojui dar nėra 18 metų,
            skaičiuotuvui pirkti ir AI Chat naudotis reikia tėvų ar teisėto globėjo sutikimo.
          </P>
          <Gap>
            <P>
              Sąmoningai nerenkame jaunesnių nei 13 metų vaikų asmens duomenų be tėvų / globėjų sutikimo. Asmuo, kuriam dar
              nėra 16 metų, gali duoti sutikimą dėl naujienlaiškio, atsiliepimo skelbimo ar analitinių slapukų tik tėvų ar
              teisėto globėjo sutikimu.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Politikos pakeitimai", title: "Politikos", accent: "pakeitimai",
      body: (
        <>
          <P>
            Ši Privatumo politika gali būti keičiama dėl technologijų plėtros, teisės aktų pakeitimų ar Svetainės veiklos
            pokyčių.
          </P>
          <Gap>
            <P>Apie visus esminius pakeitimus Naudotojus informuosime:</P>
          </Gap>
          <UL>
            <li>pranešimu Svetainės pagrindiniame puslapyje,</li>
            <li>el. laišku (registruotiems naudotojams).</li>
          </UL>
          <Gap>
            <P>
              Galiojanti Privatumo politikos versija visada pasiekiama adresu:{" "}
              <A href="/lt/polityka-prywatnosci">kalkmate.pl/lt/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Pakeitimų istorija</SubH>
          <UL>
            <li><B>2026-12-22</B> — push pranešimai Android telefonuose per Google paslaugą Firebase Cloud Messaging (3.19 punktas, 6 skyrius); skaičiuotuvo paskyros keitimo ribojimas: paskutinės paskyros identifikatorius ir pakeitimo data (3.7 punktas, 4 ir 5 skyriai).</li>
            <li><B>2026-12-21</B> — KalkMate mobilioji programėlė: Bluetooth, „Internetas per telefoną“, atnaujinimai per telefoną, leidimai, KalkMate paskyra iOS programėlėje su „Prisijungti su Apple“ ir paskyros ištrynimu (3.19 punktas, 4, 5 ir 10 skyriai).</li>
            <li><B>2026-12-19</B> — automatiniai pranešimai (paslaugų ir rinkodaros) ir siuntimo žurnalas (3.15 punktas), priminimas apie neužbaigtą mokėjimą su 5% kodu sutikimą davusiems asmenims (3.10 punktas), registracijos naujienlaiškiui forma ir medžiaga „30 brandos egzamino uždavinių“ (3.9 punktas), pranešimas apie prieinamumą (3.16 punktas), dovanų kortelės (3.17 punktas), programa „Rekomenduok draugui“ (3.18 punktas); nauji saugojimo laikotarpiai (5 skyrius).</li>
            <li><B>2026-12-14</B> — lankomumo statistika be slapukų, anoniminė pirkimų analitika, užsakymo šaltinis, naujienlaiškis ir sutikimas dėl rinkodaros, priminimai apie mokėjimą, prašymai palikti atsiliepimą, Google Customer Reviews, Anthropic (Claude), vežėjai ir muitai, nuotolinė pagalba, slapukų ir naršyklės atminties sąrašas; patikslinti paslaugų teikėjų duomenys (el. paštas, duomenų bazė).</li>
            <li><B>2026-12-02</B> — užduočių nuotraukos iš skaičiuotuvo.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Kontaktai", title: "Kontaktai", accent: "",
      body: (
        <>
          <P>Visus klausimus dėl asmens duomenų tvarkymo ir naudojimosi savo teisėmis prašome siųsti:</P>
          <UL>
            <li>El. paštu: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Telefonu: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>Per <A href="/lt/pomoc#kontakt">kontaktinę formą</A>{" "}svetainėje.</li>
          </UL>
          <Gap size={5}>
            <P>Atsakome nepagrįstai nedelsdami, bet ne vėliau kaip per vieną mėnesį nuo prašymo gavimo (BDAR 12 straipsnio 3 dalis).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Dėkojame už pasitikėjimą ir naudojimąsi KalkMate.pl. Ypač daug dėmesio skiriame jūsų privatumo ir asmens duomenų
      saugumo apsaugai.
    </>
  ),
  footerNote: "Paskutinis atnaujinimas · 2026-12-22 (push pranešimai Android telefonuose)",
  otherDocLabel: "→ Taisyklės",
  homeLabel: "← Pagrindinis puslapis",
};

export default doc;
