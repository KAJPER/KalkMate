// Słownik strony /pomoc — litewski.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const lt: Dict = {
  metaTitle: "Pagalba ir naudojimo instrukcija — KalkMate",
  metaDesc:
    "KalkMate skaičiuotuvo naudojimo instrukcija: pirmasis paleidimas, WiFi nustatymas, DI režimas, problemų sprendimas ir programinės įrangos istorija.",
  navHome: "← Pradžia",
  navPanel: "Panel",
  heroEyebrow: "[ pagalba ] · v3.0",
  heroTitleLine1: "Pagalba &",
  heroTitleAccent: "dokumentacija",
  heroDesc: (v) =>
    `Viskas, ko reikia pradžiai: instrukcija, vaizdo įrašai, DUK ir kontaktai. Turinys atnaujintas programinei įrangai v${v}.`,
  sections: [
    { id: "start", label: "01 · Pirmasis paleidimas" },
    { id: "klawiatura", label: "02 · Valdymas klaviatūra" },
    { id: "ai", label: "03 · DI režimas" },
    { id: "notatki", label: "04 · Užrašai ir testai" },
    { id: "bateria", label: "05 · Baterija ir įkrovimas" },
    { id: "ota", label: "06 · Atnaujinimai (OTA)" },
    { id: "problemy", label: "07 · Problemų sprendimas" },
    { id: "faq", label: "08 · DUK" },
    { id: "changelog", label: "09 · Programinės įrangos pakeitimai" },
    { id: "kontakt", label: "10 · Kontaktai" },
  ],
  s1: {
    eyebrow: "01 · Pradžia", title: "Pirmasis paleidimas.", accent: "paleidimas",
    videoLabel: "Vaizdo įrašas: pirmasis paleidimas",
    steps: [
      { title: "Įkraukite", body: "USB-C jungtis yra po galiniu dangteliu: atsukite 2 varžtelius galinės pusės viršuje ir pakelkite dangtelį nuo viršaus. Pridėtą laidą prijunkite prie ≥5V/1A įkroviklio. Kraunant plokštėje šviečia raudonas diodas, visiškas įkrovimas trunka ~2 val. Viduje lieskite tik jungtį." },
      { title: "Įjunkite", body: "Pastumkite jungiklį „F 5/4 CUT“ virš klavišo MC į dešinę. Po ~2 s pamatysite KalkMate pradžios ekraną, o tada **skaičiuotuvo ekraną** (skaitmeninį ekraną)." },
      { title: "Atidarykite DI meniu", body: "Skaičiuotuvo klaviatūra įveskite **atrakinimo kodą** (numatytasis `1111`) — tik skaitmenis, be veiksmų ženklų tarp jų. Ekrane trumpam pasirodys „AI\" ir atsidarys pagrindinis meniu. Tik dabar pasiekiami Nustatymai ir kitos funkcijos." },
      { title: "Nustatykite WiFi", body: "Nustatymai → WiFi ir paskyra → WiFi tinklas → pasirinkite tinklą iš sąrašo → įveskite slaptažodį (ekraninė klaviatūra). Reikalinga DI, užrašų sinchronizacijai ir OTA atnaujinimams." },
      { title: "Susiekite paskyrą", body: "Susikurkite paskyrą kalkmate.pl (patvirtinkite el. paštą). Skaičiuotuve: Nustatymai → WiFi ir paskyra → Irenginio ID + QR — jis užsiregistruos serveryje ir parodys QR kodą nuskaitymui. Susiejimą patvirtinkite kalkmate.pl panelėje. Be to skaičiuotuvas veikia neprisijungus." },
    ],
  },
  s2: {
    eyebrow: "02 · Klaviatūra", title: "Valdymas klavišais.", accent: "klavišais",
    intro: "Klaviatūra turi 27 klavišus, išdėstytus 5×6. Meniu ir nustatymuose judate **skaičių klaviatūra**:",
    note: "**Skaičiuotuvo režime** skaitmenų ir veiksmų klavišai veikia įprastai (5 = penki, 4 = keturi ir t. t.). Skaičių klaviatūra kaip navigacija veikia tik meniu ir nustatymuose.",
    videoLabel: "DI ekraninės klaviatūros valdymas",
    legend: { nav: "NAVIGACIJA", panic: "PANIC", standard: "STANDARTINIAI" },
    keyRows: [
      { key: "8", desc: "Aukštyn" },
      { key: "2", desc: "Žemyn" },
      { key: "4", desc: "Kairėn" },
      { key: "6", desc: "Dešinėn" },
      { key: "5", desc: "OK / Patvirtinti", accent: true },
      { key: "C/CE", desc: "Atgal / Atšaukti" },
      { key: "MU", desc: "PANIC — akimirksniu grįžta į skaičiuotuvo režimą", accent: true },
      { key: "▶", desc: "Skaičiuotuvo režime: trynimas (backspace)" },
    ],
  },
  s3: {
    eyebrow: "03 · DI režimas", title: "Uždavinių sprendimas.", accent: "sprendimas",
    intro: "KalkMate nusiunčia jūsų uždavinį DI (Gemini modeliui per mūsų serverį) ir grąžina sprendimą žingsnis po žingsnio. Veikia **matematikai, fizikai, chemijai ir biologijai**.",
    steps: [
      { title: "Įveskite DI kodą", body: "Skaičiuotuvo režime įveskite 4 skaitmenis (numatytasis `1111`) be jokio veiksmo tarp jų. Atsidarys DI meniu." },
      { title: "Pasirinkite režimą", body: "**[1] Kameros foto** — nukreipkite kamerą į uždavinį. Tiesioginė peržiūra ekrane (ryškumo indikatorius dešinėje), paspauskite `5 (OK)`, kad nufotografuotumėte ir nusiųstumėte DI.\n\n**[2] Ivesti teksta** — ekraninė QWERTY klaviatūra: 8/4/6/2 = navigacija, 5 = pasirinkti simbolį, patvirtinkite mygtuku OK (daugiausia 2000 simbolių).\n\n**[3] Istorija** — peržiūrėkite ankstesnius sprendimus (neprisijungus). Mygtukas → (dešinėn) atidaro klausimą redaguoti ir iš naujo nusiųsti DI." },
      { title: "Sprendimo išsamumas", body: "Nustatymai → Sprendimas → Sprend. rezimas pasirinkite:", list: ["**Detalus** — žingsnis po žingsnio su paaiškinimais", "**Tik skaic.** — tik formulės ir žingsniai", "**Rezultatas** — tik galutinis atsakymas"] },
      { title: "Atsakymo skaitymas", body: "Klavišais 8 / 2 (aukštyn/žemyn) slenkate ilgus atsakymus. C/CE grąžina į meniu. Kiekvienas atsakymas automatiškai išsaugomas istorijoje." },
    ],
  },
  s4: {
    eyebrow: "04 · Atmintis", title: "Užrašai ir testai.", accent: "testai",
    intro: "KalkMate saugo iki **50 užrašų (60 KB)** ir **50 testų (160 KB)** neprisijungus — galite juos skaityti net be WiFi. Redaguojate kalkmate.pl/panel.",
    steps: [
      { title: "Pridėkite svetainėje", body: "Eikite į kalkmate.pl/panel → skirtukas Užrašai / Testai → pridėkite turinį (iki 4000 simbolių užrašui, 30 000 testui). Palaikomi LaTeX ir markdown." },
      { title: "Sinchronizacija su skaičiuotuvu", body: "Skaičiuotuve: Pastabos → spustelėkite rodyklę žemyn (v = sync). Reikia WiFi. Atsisiunčia viską iš jūsų paskyros." },
      { title: "Skaitykite neprisijungę", body: "Po sinchronizacijos jie saugomi skaičiuotuvo flash atmintyje — skaitykite bet kur. LaTeX OLED ekrane automatiškai paverčiamas ASCII (∞ kaip bitmap, trupmenos kaip `(a)/(b)` ir t. t.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Baterija", title: "Įkrovimas ir baterija.", accent: "Įkrovimas",
    note: "Veikimo laikas priklauso nuo naudojimo (daugiausia energijos naudoja **WiFi ir kamera**); baterijos lygį procentais matysite Nustatymai → Baterija. Trumpesnis automatinis ekrano užmigdymas (pvz., 1–2 minutės) taip pat taupo bateriją — Nustatymai → Ekranas → Uzmigdymas.",
    body: "**Įkrovimas**: USB-C jungtis yra po galiniu dangteliu. Atsukite 2 varžtelius galinės pusės viršuje ir pakelkite dangtelį nuo viršaus. Tinka bet koks ≥5V/1A įkroviklis (PD nereikia). Raudonas plokštės diodas šviečia įkraunant ir užgęsta pasiekus 100 %. Baterija apsaugota nuo perkrovimo (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Talpa (LiPo)" },
      { val: "~2", unit: "val.", label: "Visiškas įkrovimas" },
      { val: "3.7", unit: "V", label: "Vardinė įtampa" },
      { val: "USB-C", label: "Įkrovimo jungtis" },
    ],
  },
  s6: {
    eyebrow: "06 · Atnaujinimai", title: "OTA — programinės įrangos atnaujinimai.", accent: "atnaujinimai",
    step1Title: "Patikrinkite, ar yra naujinių",
    step1: (v) => `Nustatymai → Sistema → Atnaujinimas → OK. Skaičiuotuvas paklausia serverio, ar yra naujesnė versija nei jūsų dabartinė (rodoma kaip \`v${v}\` ir pan.).`,
    step2Title: "Įdiekite",
    step2: "Jei yra nauja — parodo pakeitimų sąrašą + mygtuką `OK = idiegti`. Atsisiunčia (~1 MB), įrašo į OTA skaidinį ir paleidžia iš naujo. ~1 minutė. Atnaujinimo metu neatjunkite maitinimo.",
    note: "Atnaujinimai yra **nemokami** ir savanoriški. Senoji programinė įranga ir toliau veiks, tačiau naujoms funkcijoms (pvz., geresniam LaTeX) reikia atnaujinimo.",
    versionLabel: "/ DABARTINĖ SERVERIO VERSIJA:",
    versionHint: "Savo versiją rasite Nustatymai → Sistema → Atnaujinimas (arba Nustatymai → Informacija → Apie irengini).",
  },
  s7: {
    eyebrow: "07 · Problemos", title: "Dažnų problemų sprendimas.", accent: "problemų",
    problems: [
      { issue: "Ekranas neįsijungia / lieka juodas", fix: "1) Patikrinkite jungiklį „F 5/4 CUT“ virš klavišo MC (turi būti pastumtas į dešinę). 2) Kraukite 30+ minučių — baterija gali būti visiškai išsikrovusi. 3) Jei prijungus USB-C įkrovimo diodas nešviečia — pažeistas laidas/lizdas." },
      { issue: "WiFi neranda tinklų / tuščias sąrašas", fix: "Nustatymai → WiFi ir paskyra → WiFi tinklas → OK Ieskoti. Jei tuščia — skaičiuotuvas prieš skenavimą pats atstato radijo modulį. Bandykite dar kartą po 5 sekundžių. 5 GHz tinklai nepalaikomi (ESP32 = tik 2,4 GHz)." },
      { issue: "AI Chat: 'AI error 400' arba skirtasis laikas baigėsi", fix: "1) Patikrinkite WiFi (Nustatymai → WiFi ir paskyra → Paskyros busena — turi rodyti 'Busena: SUSIETAS'). 2) Paskyroje turi būti DI žetonų — likutį patikrinsite ir papildysite panelėje, skirtuke AI. 3) Pabandykite trumpesnį uždavinį — riba ~2000 simbolių." },
      { issue: "Kai kurie klavišai nereaguoja", fix: "Nustatymai → Diagnostika → Klaviat. testas. Jei paspaustas klavišas užsidega — jis veikia (problema kitur). Jei ne — fizinis gedimas (šaltas litavimas, FFC laidas). Parašykite mums per formą." },
      { issue: "Užrašai/testai nesisinchronizuoja", fix: "1) WiFi turi veikti. 2) Paskyra turi būti susieta (Nustatymai → WiFi ir paskyra → Paskyros busena = 'Busena: SUSIETAS'). 3) Patikrinkite kalkmate.pl/panel, ar jie yra paskyroje. 4) Jei duomenų per daug (>50 testų arba iš viso >160 KB) — skaičiuotuvas visko neatsisiųs." },
      { issue: "MT3608 keitiklis zvimbia / ekrane juostos", fix: "Tai aparatinė problema su keraminiais (pjezoelektriniais) kondensatoriais. Susisiekite per formą — pakeisime plokštę pagal garantiją." },
    ],
  },
  s8: {
    eyebrow: "08 · DUK", title: "Dažnai užduodami klausimai.", accent: "klausimai",
    faqs: POMOC_FAQS.lt,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Programinės įrangos istorija.", accent: "istorija",
    intro: "Visos išleistos versijos. Atnaujinimas per Nustatymai → Sistema → Atnaujinimas.",
  },
  s10: {
    eyebrow: "10 · Kontaktai", title: "Parašykite mums.", accent: "mums",
    intro: "Atsakau per 24 val. (dažniausiai greičiau). Taip pat galite rašyti tiesiai kontakt@kalkmate.pl — galima ir angliškai.",
    sentTitle: "/ IŠSIŲSTA",
    sentBody: "Ačiū už žinutę. Atsakysiu kuo greičiau nurodytu el. paštu.",
    sentAgain: "Siųsti dar vieną →",
    labelName: "Vardas", labelEmail: "El. paštas", labelSubject: "Tema", labelSubjectOptional: "neprivaloma", labelMessage: "Žinutė",
    placeholderName: "Jonas Jonaitis", placeholderEmail: "jusu@pastas.lt", placeholderSubject: "pvz. WiFi problema", placeholderMessage: "Aprašykite problemą arba užduokite klausimą...",
    errorLabel: "/ KLAIDA", sending: "Siunčiama...", send: "Siųsti žinutę",
    errSend: "Nepavyko išsiųsti žinutės", errNetwork: "Tinklo klaida",
  },
  footerTagline: "Skaičiuotuvas su DI",
  footerTerms: "Taisyklės",
  footerPrivacy: "Privatumo politika",
  footerCe: "ES atitikties deklaracija (CE)",
};
