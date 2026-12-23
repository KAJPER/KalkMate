// Słownik strony /pomoc — słowacki.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const sk: Dict = {
  metaTitle: "Pomoc a návod na obsluhu — KalkMate",
  metaDesc:
    "Návod na obsluhu kalkulačky KalkMate: prvé spustenie, nastavenie WiFi, režim AI, riešenie problémov a história firmvéru.",
  navHome: "← Domov",
  navPanel: "Panel",
  heroEyebrow: "[ pomoc ] · v3.0",
  heroTitleLine1: "Pomoc &",
  heroTitleAccent: "dokumentácia",
  heroDesc: (v) =>
    `Všetko, čo potrebuješ na začiatok: návod, videá, FAQ a kontakt na nás. Obsah aktualizovaný pre firmvér v${v}.`,
  sections: [
    { id: "start", label: "01 · Prvé spustenie" },
    { id: "klawiatura", label: "02 · Ovládanie klávesnicou" },
    { id: "ai", label: "03 · Režim AI" },
    { id: "notatki", label: "04 · Poznámky a testy" },
    { id: "bateria", label: "05 · Batéria a nabíjanie" },
    { id: "ota", label: "06 · Aktualizácie (OTA)" },
    { id: "problemy", label: "07 · Riešenie problémov" },
    { id: "faq", label: "08 · FAQ" },
    { id: "changelog", label: "09 · Changelog firmvéru" },
    { id: "kontakt", label: "10 · Kontakt" },
  ],
  s1: {
    eyebrow: "01 · Štart", title: "Prvé spustenie.", accent: "spustenie",
    videoLabel: "Video: prvé spustenie",
    steps: [
      { title: "Nabi ju", body: "Konektor USB-C je pod zadným krytom: vyskrutkuj 2 skrutky hore vzadu a nadvihni kryt zhora. Pripoj priložený kábel k nabíjačke ≥5V/1A. Počas nabíjania svieti na doske červená dióda, úplné nabitie trvá ~2 h. Vnútri sa dotýkaj len konektora." },
      { title: "Zapni ju", body: "Posuň prepínač „F 5/4 CUT“ nad klávesom MC doprava. Asi po 2 s uvidíš úvodnú obrazovku KalkMate a potom **obrazovku kalkulačky** (digitálny displej)." },
      { title: "Otvor menu AI", body: "Na klávesnici kalkulačky zadaj **odomykací kód** (predvolený `1111`) — len číslice, bez operátorov medzi nimi. Displej na chvíľu ukáže „AI\" a otvorí hlavné menu. Až teraz sú dostupné Nastavenia a ďalšie funkcie." },
      { title: "Nastav WiFi", body: "Nastavenia → WiFi a ucet → Siet WiFi → vyber sieť zo zoznamu → zadaj heslo (klávesnica na displeji). Potrebné pre AI, synchronizáciu poznámok a OTA aktualizácie." },
      { title: "Spáruj účet", body: "Založ si účet na kalkmate.pl (potvrď e-mail). Na kalkulačke: Nastavenia → WiFi a ucet → ID zariad. + QR — zaregistruje sa na serveri a zobrazí QR kód na naskenovanie. Spárovanie potvrď v paneli kalkmate.pl. Bez toho kalkulačka beží v offline režime." },
    ],
  },
  s2: {
    eyebrow: "02 · Klávesnica", title: "Ovládanie klávesmi.", accent: "klávesmi",
    intro: "Klávesnica má 27 klávesov v rozložení 5×6. V menu a nastaveniach sa pohybuješ **numerickou klávesnicou**:",
    note: "V **režime kalkulačky** fungujú číslice a operátory normálne (5 = päť, 4 = štyri atď.). Ako navigácia slúži numerická klávesnica len v menu a nastaveniach.",
    videoLabel: "Ovládanie AI klávesnice na displeji",
    legend: { nav: "NAVIGÁCIA", panic: "PANIC", standard: "ŠTANDARD" },
    keyRows: [
      { key: "8", desc: "Hore" },
      { key: "2", desc: "Dole" },
      { key: "4", desc: "Doľava" },
      { key: "6", desc: "Doprava" },
      { key: "5", desc: "OK / Potvrdiť", accent: true },
      { key: "C/CE", desc: "Späť / Zrušiť" },
      { key: "MU", desc: "PANIC — okamžitý návrat do kalkulačky", accent: true },
      { key: "▶", desc: "V režime kalkulačky: backspace" },
    ],
  },
  s3: {
    eyebrow: "03 · Režim AI", title: "Riešenie úloh.", accent: "úloh",
    intro: "KalkMate pošle tvoju úlohu AI (model Gemini cez náš server) a vráti riešenie krok za krokom. Funguje pre **matematiku, fyziku, chémiu a biológiu**.",
    steps: [
      { title: "Zadaj AI kód", body: "V režime kalkulačky zadaj 4 číslice (predvolený `1111`) bez akejkoľvek operácie medzi nimi. Otvorí sa menu AI." },
      { title: "Vyber režim", body: "**[1] Foto kamerou** — namier kameru na úlohu. Živý náhľad na displeji (ukazovateľ ostrosti vpravo), stlač `5 (OK)` a fotka sa pošle AI.\n\n**[2] Zadat text** — QWERTY klávesnica na displeji: 8/4/6/2 = navigácia, 5 = vybrať znak, potvrď tlačidlom OK (max. 2000 znakov).\n\n**[3] Historia** — prezeraj predchádzajúce riešenia (offline). Tlačidlo → (doprava) otvorí otázku na úpravu a nové odoslanie AI." },
      { title: "Podrobnosť riešenia", body: "V Nastavenia → Riesenie uloh → Rezim riesenia zvoľ:", list: ["**Podrobny** — krok za krokom s vysvetlením", "**Len vypocet** — len vzorce + kroky", "**Vysledok** — iba konečná odpoveď"] },
      { title: "Čítanie odpovede", body: "Šípkami 8 / 2 (hore/dole) posúvaš dlhé odpovede. C/CE vracia do menu. Každá odpoveď sa automaticky uloží do histórie." },
    ],
  },
  s4: {
    eyebrow: "04 · Pamäť", title: "Poznámky a testy.", accent: "testy",
    intro: "KalkMate uloží až **50 poznámok (60 KB)** a **50 testov (160 KB)** offline — prečítaš si ich aj bez WiFi. Upravuješ ich na kalkmate.pl/panel.",
    steps: [
      { title: "Pridaj ich na webe", body: "Choď na kalkmate.pl/panel → záložka Poznámky / Testy → pridaj obsah (až 4000 znakov pri poznámke, 30 000 pri teste). Podporuje LaTeX aj markdown." },
      { title: "Synchronizácia do kalkulačky", body: "Na kalkulačke: Poznamky → klikni na šípku dole (v = sync). Vyžaduje WiFi. Stiahne všetko z tvojho účtu." },
      { title: "Čítaj offline", body: "Po synchronizácii sú uložené vo flash pamäti kalkulačky — čítaš ich kdekoľvek. LaTeX sa na OLED displeji automaticky prevádza na ASCII (∞ ako bitmapa, zlomky ako `(a)/(b)` atď.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Batéria", title: "Nabíjanie a batéria.", accent: "Nabíjanie",
    note: "Výdrž závisí od používania (najviac energie spotrebuje **WiFi a kamera**); stav batérie v % uvidíš v Nastavenia → Bateria. Kratší automatický spánok displeja (napr. 1–2 minúty) tiež šetrí batériu — Nastavenia → Displej → Uspanie.",
    body: "**Nabíjanie**: konektor USB-C je pod zadným krytom. Vyskrutkuj 2 skrutky hore vzadu a nadvihni kryt zhora. Stačí ľubovoľná nabíjačka ≥5V/1A (PD nie je potrebné). Červená dióda na doske pri nabíjaní svieti a pri 100 % zhasne. Batéria je chránená proti prebitiu (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Kapacita (LiPo)" },
      { val: "~2", unit: "h", label: "Úplné nabitie" },
      { val: "3.7", unit: "V", label: "Menovité napätie" },
      { val: "USB-C", label: "Nabíjací konektor" },
    ],
  },
  s6: {
    eyebrow: "06 · Aktualizácie", title: "OTA — aktualizácie firmvéru.", accent: "aktualizácie",
    step1Title: "Skontroluj dostupnosť",
    step1: (v) => `Nastavenia → System → Aktualizacia → OK. Kalkulačka sa opýta servera, či existuje novšia verzia ako tvoja aktuálna (zobrazená ako \`v${v}\` a pod.).`,
    step2Title: "Nainštaluj",
    step2: "Ak je nová — ukáže zoznam zmien + tlačidlo `OK = instalovat`. Stiahne (~1 MB), nahrá do OTA oddielu a reštartuje. Trvá ~1 minútu. Počas aktualizácie neodpájaj napájanie.",
    note: "Aktualizácie sú **zadarmo** a dobrovoľné. Starý firmvér bude ďalej fungovať, ale nové funkcie (napr. lepší LaTeX) aktualizáciu vyžadujú.",
    versionLabel: "/ AKTUÁLNA VERZIA NA SERVERI:",
    versionHint: "Svoju verziu zistíš v Nastavenia → System → Aktualizacia (alebo Nastavenia → Informacie → O zariadeni).",
  },
  s7: {
    eyebrow: "07 · Problémy", title: "Riešenie bežných problémov.", accent: "problémov",
    problems: [
      { issue: "Displej sa nezapne / zostáva čierny", fix: "1) Skontroluj prepínač „F 5/4 CUT“ nad klávesom MC (má byť posunutý doprava). 2) Nabíjaj 30+ minút — batéria môže byť úplne vybitá. 3) Ak LED nabíjania po pripojení USB-C nesvieti — je poškodený kábel/port." },
      { issue: "WiFi nenachádza siete / prázdny zoznam", fix: "Nastavenia → WiFi a ucet → Siet WiFi → OK Hladat. Ak je prázdny — kalkulačka pred skenovaním sama resetuje rádio. Skús to znova po 5 sekundách. Siete 5 GHz nie sú podporované (ESP32 = len 2,4 GHz)." },
      { issue: "AI Chat: 'AI error 400' alebo timeout", fix: "1) Skontroluj WiFi (Nastavenia → WiFi a ucet → Stav uctu — má ukazovať 'Stav: PREPOJENE'). 2) Účet musí mať AI tokeny — zostatok skontroluješ a dobiješ v paneli, v záložke AI. 3) Skús kratšiu úlohu — limit je ~2000 znakov." },
      { issue: "Niektoré klávesy nereagujú", fix: "Nastavenia → Diagnostika → Test klavesnice. Ak sa kláves pri stlačení rozsvieti — funguje (problém je inde). Ak nie — ide o fyzickú chybu (studený spoj, kábel FFC). Napíš nám cez formulár." },
      { issue: "Poznámky/testy sa nesynchronizujú", fix: "1) WiFi musí fungovať. 2) Účet musí byť spárovaný (Nastavenia → WiFi a ucet → Stav uctu = 'Stav: PREPOJENE'). 3) Na kalkmate.pl/panel skontroluj, či ich máš v účte. 4) Ak je dát priveľa (>50 testov alebo spolu >160 KB) — kalkulačka nestiahne všetko." },
      { issue: "Menič MT3608 bzučí / displej má pruhy", fix: "Ide o hardvérový problém s keramickými (piezoelektrickými) kondenzátormi. Ozvi sa cez formulár — v rámci záruky dosku vymeníme." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Časté otázky.", accent: "otázky",
    faqs: POMOC_FAQS.sk,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "História firmvéru.", accent: "firmvéru",
    intro: "Všetky vydané verzie. Aktualizácia cez Nastavenia → System → Aktualizacia.",
  },
  s10: {
    eyebrow: "10 · Kontakt", title: "Napíš nám.", accent: "nám",
    intro: "Odpovedám do 24 hodín (zvyčajne rýchlejšie). Môžeš písať aj priamo na kontakt@kalkmate.pl — pokojne aj po anglicky.",
    sentTitle: "/ ODOSLANÉ",
    sentBody: "Vďaka za správu. Ozvem sa čo najskôr na zadaný e-mail.",
    sentAgain: "Poslať ďalšiu →",
    labelName: "Meno", labelEmail: "E-mail", labelSubject: "Predmet", labelSubjectOptional: "nepovinné", labelMessage: "Správa",
    placeholderName: "Ján Novák", placeholderEmail: "tvoj@email.sk", placeholderSubject: "napr. Problém s WiFi", placeholderMessage: "Popíš problém alebo polož otázku...",
    errorLabel: "/ CHYBA", sending: "Odosielam...", send: "Odoslať správu",
    errSend: "Správu sa nepodarilo odoslať", errNetwork: "Chyba siete",
  },
  footerTagline: "Kalkulačka s AI",
  footerTerms: "Obchodné podmienky",
  footerPrivacy: "Zásady ochrany osobných údajov",
  footerCe: "EÚ vyhlásenie o zhode (CE)",
};
