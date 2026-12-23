// Słownik strony /pomoc — czeski.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

// Kalkulator nie ma czeskiego UI (PL/EN/DE) — nazwy menu podajemy po
// angielsku (tak jak je widzi czeski uzytkownik z jezykiem EN na urzadzeniu).
export const cs: Dict = {
  metaTitle: "Nápověda a návod k obsluze — KalkMate",
  metaDesc:
    "Návod k obsluze kalkulačky KalkMate: první spuštění, nastavení WiFi, režim AI, řešení problémů a historie firmwaru.",
  navHome: "← Domů",
  navPanel: "Panel",
  heroEyebrow: "[ nápověda ] · v3.0",
  heroTitleLine1: "Nápověda &",
  heroTitleAccent: "dokumentace",
  heroDesc: (v) =>
    `Vše, co potřebuješ na začátek: návod, videa, FAQ a kontakt na nás. Obsah aktualizován pro firmware v${v}.`,
  sections: [
    { id: "start", label: "01 · První spuštění" },
    { id: "klawiatura", label: "02 · Ovládání klávesnicí" },
    { id: "ai", label: "03 · Režim AI" },
    { id: "notatki", label: "04 · Poznámky a testy" },
    { id: "bateria", label: "05 · Baterie a nabíjení" },
    { id: "ota", label: "06 · Aktualizace (OTA)" },
    { id: "problemy", label: "07 · Řešení problémů" },
    { id: "faq", label: "08 · FAQ" },
    { id: "changelog", label: "09 · Changelog firmwaru" },
    { id: "kontakt", label: "10 · Kontakt" },
  ],
  s1: {
    eyebrow: "01 · Start", title: "První spuštění.", accent: "spuštění",
    videoLabel: "Video: první spuštění",
    steps: [
      { title: "Nabij ji", body: "Konektor USB-C je pod zadním krytem: vyšroubuj 2 šroubky nahoře vzadu a nadzvedni kryt shora. Připoj přiložený kabel k nabíječce ≥5V/1A. Během nabíjení svítí na desce červená dioda, plné nabití trvá ~2 h. Uvnitř se dotýkej jen konektoru." },
      { title: "Zapni ji", body: "Posuň přepínač „F 5/4 CUT“ nad klávesou MC doprava. Asi po 2 s uvidíš úvodní obrazovku KalkMate a potom **obrazovku kalkulačky** (digitální displej)." },
      { title: "Otevři menu AI", body: "Na klávesnici kalkulačky zadej **odemykací kód** (výchozí `1111`) — jen číslice, bez operátorů mezi nimi. Displej na chvíli ukáže „AI\" a otevře hlavní menu. Teprve teď jsou dostupná Nastaveni a další funkce." },
      { title: "Nastav WiFi", body: "Nastaveni → WiFi a ucet → Sit WiFi → vyber síť ze seznamu → zadej heslo (klávesnice na displeji). Nutné pro AI, synchronizaci poznámek a OTA aktualizace." },
      { title: "Spáruj účet", body: "Založ si účet na kalkmate.pl (potvrď e-mail). Na kalkulačce: Nastaveni → WiFi a ucet → ID zarizeni + QR — zaregistruje se na serveru a zobrazí QR kód ke skenování. Spárování potvrď v panelu kalkmate.pl. Bez toho kalkulačka běží v offline režimu." },
    ],
  },
  s2: {
    eyebrow: "02 · Klávesnice", title: "Ovládání klávesami.", accent: "klávesami",
    intro: "Klávesnice má 27 kláves v rozložení 5×6. V menu a nastavení se pohybuješ **numerickou klávesnicí**:",
    note: "V **režimu kalkulačky** fungují číslice a operátory normálně (5 = pětka, 4 = čtyřka atd.). Jako navigace slouží numerická klávesnice jen v menu a nastavení.",
    videoLabel: "Ovládání AI klávesnice na displeji",
    legend: { nav: "NAVIGACE", panic: "PANIC", standard: "STANDARD" },
    keyRows: [
      { key: "8", desc: "Nahoru" },
      { key: "2", desc: "Dolů" },
      { key: "4", desc: "Doleva" },
      { key: "6", desc: "Doprava" },
      { key: "5", desc: "OK / Potvrdit", accent: true },
      { key: "C/CE", desc: "Zpět / Zrušit" },
      { key: "MU", desc: "PANIC — okamžitý návrat do kalkulačky", accent: true },
      { key: "▶", desc: "V režimu kalkulačky: backspace" },
    ],
  },
  s3: {
    eyebrow: "03 · Režim AI", title: "Řešení úloh.", accent: "úloh",
    intro: "KalkMate pošle tvou úlohu AI (model Gemini přes náš server) a vrátí řešení krok za krokem. Funguje pro **matematiku, fyziku, chemii a biologii**.",
    steps: [
      { title: "Zadej AI kód", body: "V režimu kalkulačky zadej 4 číslice (výchozí `1111`) bez jakékoli operace mezi nimi. Otevře se menu AI." },
      { title: "Vyber režim", body: "**[1] Foto kamerou** — namiř kameru na úlohu. Živý náhled na displeji (ukazatel ostrosti vpravo), stiskni `5 (OK)` a fotka se pošle AI.\n\n**[2] Zadat text** — QWERTY klávesnice na displeji: 8/4/6/2 = navigace, 5 = vybrat znak, potvrď tlačítkem OK (max. 2000 znaků).\n\n**[3] Historie** — procházej předchozí řešení (offline). Tlačítko → (doprava) otevře otázku k úpravě a novému odeslání AI." },
      { title: "Podrobnost řešení", body: "V Nastaveni → Reseni uloh → Rezim reseni zvol:", list: ["**Podrobny** — krok za krokem s vysvětlením", "**Jen vypocet** — jen vzorce + kroky", "**Vysledek** — pouze konečná odpověď"] },
      { title: "Čtení odpovědi", body: "Šipkami 8 / 2 (nahoru/dolů) posouváš dlouhé odpovědi. C/CE vrací do menu. Každá odpověď se automaticky uloží do historie." },
    ],
  },
  s4: {
    eyebrow: "04 · Paměť", title: "Poznámky a testy.", accent: "testy",
    intro: "KalkMate uloží až **50 poznámek (60 KB)** a **50 testů (160 KB)** offline — přečteš si je i bez WiFi. Upravuješ je na kalkmate.pl/panel.",
    steps: [
      { title: "Přidej je na webu", body: "Jdi na kalkmate.pl/panel → záložka Poznámky / Testy → přidej obsah (až 4000 znaků u poznámky, 30 000 u testu). Podporuje LaTeX i markdown." },
      { title: "Synchronizace do kalkulačky", body: "Na kalkulačce: Poznamky → klikni na šipku dolů (v = sync). Vyžaduje WiFi. Stáhne vše z tvého účtu." },
      { title: "Čti offline", body: "Po synchronizaci jsou uložené ve flash paměti kalkulačky — čteš je kdekoli. LaTeX se na OLED displeji automaticky převádí na ASCII (∞ jako bitmapa, zlomky jako `(a)/(b)` atd.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Baterie", title: "Nabíjení a baterie.", accent: "Nabíjení",
    note: "Výdrž závisí na používání (nejvíc energie spotřebuje **WiFi a kamera**); stav baterie v % uvidíš v Nastaveni → Baterie. Kratší automatický spánek displeje (např. 1–2 minuty) baterii také šetří — Nastaveni → Displej → Uspani.",
    body: "**Nabíjení**: konektor USB-C je pod zadním krytem. Vyšroubuj 2 šroubky nahoře vzadu a nadzvedni kryt shora. Stačí libovolná nabíječka ≥5V/1A (PD není potřeba). Červená dioda na desce při nabíjení svítí a při 100 % zhasne. Baterie je chráněna proti přebití (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Kapacita (LiPo)" },
      { val: "~2", unit: "h", label: "Plné nabití" },
      { val: "3.7", unit: "V", label: "Jmenovité napětí" },
      { val: "USB-C", label: "Nabíjecí konektor" },
    ],
  },
  s6: {
    eyebrow: "06 · Aktualizace", title: "OTA — aktualizace firmwaru.", accent: "aktualizace",
    step1Title: "Zkontroluj dostupnost",
    step1: (v) => `Nastaveni → System → Aktualizace → OK. Kalkulačka se zeptá serveru, jestli existuje novější verze než tvoje aktuální (zobrazená jako \`v${v}\` apod.).`,
    step2Title: "Nainstaluj",
    step2: "Pokud je nová — ukáže seznam změn + tlačítko `OK = instalovat`. Stáhne (~1 MB), nahraje do OTA oddílu a restartuje. Trvá ~1 minutu. Během aktualizace neodpojuj napájení.",
    note: "Aktualizace jsou **zdarma** a dobrovolné. Starý firmware bude dál fungovat, ale nové funkce (např. lepší LaTeX) aktualizaci vyžadují.",
    versionLabel: "/ AKTUÁLNÍ VERZE NA SERVERU:",
    versionHint: "Svou verzi zjistíš v Nastaveni → System → Aktualizace (nebo Nastaveni → Informace → O zarizeni).",
  },
  s7: {
    eyebrow: "07 · Problémy", title: "Řešení běžných problémů.", accent: "problémů",
    problems: [
      { issue: "Displej se nezapne / zůstává černý", fix: "1) Zkontroluj přepínač „F 5/4 CUT“ nad klávesou MC (má být posunutý doprava). 2) Nabíjej 30+ minut — baterie může být úplně vybitá. 3) Pokud LED nabíjení po připojení USB-C nesvítí — je poškozený kabel/port." },
      { issue: "WiFi nenachází sítě / prázdný seznam", fix: "Nastaveni → WiFi a ucet → Sit WiFi → OK Hledat. Pokud je prázdný — kalkulačka před skenováním sama resetuje rádio. Zkus to znovu po 5 sekundách. Sítě 5 GHz nejsou podporovány (ESP32 = jen 2,4 GHz)." },
      { issue: "AI Chat: 'AI error 400' nebo timeout", fix: "1) Zkontroluj WiFi (Nastaveni → WiFi a ucet → Stav uctu — má ukazovat 'Stav: PROPOJENO'). 2) Účet musí mít AI tokeny — zůstatek zkontroluješ a dobiješ v panelu, v záložce AI. 3) Zkus kratší úlohu — limit je ~2000 znaků." },
      { issue: "Některé klávesy nereagují", fix: "Nastaveni → Diagnostika → Test klavesnice. Pokud se klávesa při stisku rozsvítí — funguje (problém je jinde). Pokud ne — jde o fyzickou závadu (studený spoj, kabel FFC). Napiš nám přes formulář." },
      { issue: "Poznámky/testy se nesynchronizují", fix: "1) WiFi musí fungovat. 2) Účet musí být spárovaný (Nastaveni → WiFi a ucet → Stav uctu = 'Stav: PROPOJENO'). 3) Na kalkmate.pl/panel zkontroluj, že je máš v účtu. 4) Pokud je dat moc (>50 testů nebo celkem >160 KB) — kalkulačka nestáhne vše." },
      { issue: "Měnič MT3608 bzučí / displej má pruhy", fix: "Jde o hardwarový problém s keramickými (piezoelektrickými) kondenzátory. Ozvi se přes formulář — v rámci záruky desku vyměníme." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Časté dotazy.", accent: "dotazy",
    faqs: POMOC_FAQS.cs,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Historie firmwaru.", accent: "firmwaru",
    intro: "Všechny vydané verze. Aktualizace přes Nastaveni → System → Aktualizace.",
  },
  s10: {
    eyebrow: "10 · Kontakt", title: "Napiš nám.", accent: "nám",
    intro: "Odpovídám do 24 hodin (obvykle rychleji). Můžeš psát i přímo na kontakt@kalkmate.pl — klidně anglicky.",
    sentTitle: "/ ODESLÁNO",
    sentBody: "Díky za zprávu. Ozvu se co nejdřív na zadaný e-mail.",
    sentAgain: "Poslat další →",
    labelName: "Jméno", labelEmail: "E-mail", labelSubject: "Předmět", labelSubjectOptional: "nepovinné", labelMessage: "Zpráva",
    placeholderName: "Jan Novák", placeholderEmail: "tvuj@email.cz", placeholderSubject: "např. Problém s WiFi", placeholderMessage: "Popiš problém nebo polož otázku...",
    errorLabel: "/ CHYBA", sending: "Odesílám...", send: "Odeslat zprávu",
    errSend: "Zprávu se nepodařilo odeslat", errNetwork: "Chyba sítě",
  },
  footerTagline: "Kalkulačka s AI",
  footerTerms: "Obchodní podmínky",
  footerPrivacy: "Zásady ochrany osobních údajů",
  footerCe: "EU prohlášení o shodě (CE)",
};
