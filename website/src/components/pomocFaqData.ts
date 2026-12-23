// Dane FAQ strony /pomoc (wszystkie języki) — CELOWO zwykły moduł (bez "use client"),
// żeby ten sam tekst mógł trafić i do widocznego FAQ (PomocContent.tsx, komponent
// kliencki), i do JSON-LD FAQPage renderowanego w serwerowych layoutach
// src/app/pomoc/layout.tsx + src/app/<lang>/pomoc/layout.tsx.
// Google wymaga, by Q/A w FAQPage były identyczne z treścią widoczną na stronie.
//
// Markup w odpowiedziach: [etykieta](/ścieżka#kotwica) = link wewnętrzny
// (ścieżka bez prefiksu języka — PomocContent dokleja go przez localePath),
// adresy kalkmate.pl/... i kontakt@kalkmate.pl są linkowane automatycznie.
// pomocFaqPlainText() zamienia to na czysty tekst dla JSON-LD.

import type { Locale } from "@/lib/i18n";

export type PomocFaq = { q: string; a: string };

export const POMOC_FAQS: Record<Locale, PomocFaq[]> = {
  pl: [
    { q: "Jak włączyć / wyłączyć kalkulator?", a: "Przesuń suwak „F 5/4 CUT” z przodu, nad klawiszem MC: w prawo — włączasz, w lewo — wyłączasz. Wyłączenie nie kasuje notatek ani historii — wszystko jest zapisane w pamięci wewnętrznej." },
    { q: "Jak długo trzyma bateria?", a: "Czas pracy zależy od użycia (najwięcej energii zużywa WiFi i kamera); poziom baterii w % widać w Ustawienia → Bateria. Pełne ładowanie trwa ok. 2 godziny przez USB-C." },
    { q: "Dlaczego AI Chat wymaga WiFi?", a: "Same odpowiedzi liczy serwer (model Gemini). Bez WiFi działa tylko kalkulator, notatki, sprawdziany. Konfiguracja: Ustawienia → WiFi i konto → Sieć WiFi." },
    { q: "Co to jest klawisz Panic?", a: "To klawisz szybkiego powrotu do trybu kalkulatora (domyślnie MU). Z dowolnego ekranu jednym klawiszem wracasz do zwykłego liczenia — np. gdy chcesz szybko przełączyć się na obliczenia albo zamknąć ekran AI. Możesz go zmienić w Ustawienia → Bezpieczeństwo → Klawisz panic." },
    { q: "Jak dodaję notatki / sprawdziany?", a: "Wyłącznie przez panel klienta na kalkmate.pl/panel. Kalkulator synchronizuje je przez WiFi (Notatki → Sync). Na urządzeniu tylko czytasz, nie edytujesz." },
    { q: 'Co robi "Kod AI"?', a: "Czterocyfrowy kod (domyślnie 1111), który wpisujesz w trybie kalkulatora, żeby otworzyć menu AI. Bez niego urządzenie działa jak zwykły kalkulator." },
    { q: "Jak sparuję kalkulator z kontem?", a: "1) Załóż konto na kalkmate.pl 2) Aktywuj kod z pudełka w zakładce AI — doda 2 mln tokenów (jeśli kupowałeś online, kod jest przypisany automatycznie). 3) Na kalkulatorze: Ustawienia → WiFi i konto → Device ID + QR — zarejestruje się na serwerze. 4) W panelu Kalkulator wpisz Device ID + Kod AI." },
    { q: "Ekran miga / pokazuje białe paski — co robić?", a: "Najczęściej buczy/niestabilna jest przetwornica 12V (MT3608). Skontaktuj się przez formularz — odeślemy ci nową płytkę. Reklamacja w gwarancji 24mc." },
    { q: "Klawisz nie działa — można to naprawić softem?", a: "Jeśli to problem z mapowaniem (po lutowaniu) — tak, mamy narzędzie keymap_scan które przemapuje klawisze. Pisz przez formularz, wyślemy plik." },
    { q: "Jak zaktualizować firmware?", a: "Ustawienia → System → Aktualizacja → OK. Kalkulator sprawdza serwer, pyta o zgodę, pobiera + flashuje + restartuje. Cały proces ~1 minuta z WiFi." },
    { q: "Zapomniałem hasła do konta", a: "Wejdź kalkmate.pl/auth/forgot-password — wyślemy link resetujący na podany email (ważny 60 minut)." },
    { q: "Mogę zwrócić kalkulator?", a: "Każdy KalkMate jest personalizowany pod zamówienie (Twój kod AI + imię/nick na etykiecie), dlatego zgodnie z art. 38 pkt 3 ustawy o prawach konsumenta 14-dniowe prawo odstąpienia nie obejmuje samego urządzenia — informujemy o tym w formularzu zamówienia. 14 dni na odstąpienie przysługuje natomiast przy pakietach tokenów AI. Kalkulator ma 24 miesiące gwarancji od zakupu, a do tego masz ustawowe prawa z rękojmi — w razie problemu napisz na kontakt@kalkmate.pl z numerem zamówienia (reklamacje rozpatrujemy w ciągu 14 dni). Szczegóły: [regulamin, §5–6](/regulamin#sek-5)." },
  ],
  en: [
    { q: "How do I turn the calculator on / off?", a: "Slide the “F 5/4 CUT” switch on the front, above the MC key: right to turn it on, left to turn it off. Turning it off doesn't erase notes or history — everything is saved in internal memory." },
    { q: "How long does the battery last?", a: "Runtime depends on usage (WiFi and the camera use the most power); the battery level in % is shown in Settings → Battery. A full charge takes about 2 hours via USB-C." },
    { q: "Why does AI Chat need WiFi?", a: "The answers themselves are computed by the server (Gemini model). Without WiFi only the calculator, notes and tests work. Setup: Settings → WiFi & account → WiFi network." },
    { q: "What is the Panic key?", a: "It's a quick-return key (MU by default) that takes you straight back to calculator mode from any screen — handy when you want to switch to plain calculations or close the AI screen with one press. You can change it in Settings → Security → Panic key." },
    { q: "How do I add notes / tests?", a: "Only through the customer panel at kalkmate.pl/panel. The calculator syncs them over WiFi (Notes → Sync). On the device you can only read them, not edit." },
    { q: 'What does the "AI code" do?', a: "A four-digit code (default 1111) you type in calculator mode to open the AI menu. Without it, the device works as a regular calculator." },
    { q: "How do I pair the calculator with my account?", a: "1) Create an account at kalkmate.pl. 2) Activate the code from the box under the AI tab — it adds 2M tokens (auto-assigned if you bought online). 3) On the calculator: Settings → WiFi & account → Device ID + QR — it registers with the server. 4) In the panel, under Calculator, enter the Device ID + AI code." },
    { q: "The screen flickers / shows white stripes — what do I do?", a: "Usually it's the 12V boost converter (MT3608) buzzing/unstable. Contact us through the form — we'll send you a new board. Covered under the 24-month warranty." },
    { q: "A key doesn't work — can this be fixed with software?", a: "If it's a mapping issue (after resoldering) — yes, we have a keymap_scan tool that remaps the keys. Reach out through the form and we'll send you the file." },
    { q: "How do I update the firmware?", a: "Settings → System → Software update → OK. The calculator checks the server, asks for confirmation, downloads + flashes + restarts. The whole process takes ~1 minute with WiFi." },
    { q: "I forgot my account password", a: "Go to kalkmate.pl/auth/forgot-password — we'll send a reset link to your email (valid for 60 minutes)." },
    { q: "Can I return the calculator?", a: "Every KalkMate is personalised for your order (your AI code + name/nickname on the label), so under Art. 38(3) of the Polish Consumer Rights Act the 14-day right of withdrawal does not cover the device itself — this is stated in the order form. The 14-day withdrawal right does apply to AI token packs. The calculator comes with a 24-month warranty from purchase, on top of your statutory rights — if something's wrong, email kontakt@kalkmate.pl with your order number (complaints are handled within 14 days). Details: [Terms of Service, §5–6](/regulamin#sek-5)." },
  ],
  de: [
    { q: "Wie schalte ich den Rechner ein / aus?", a: "Schiebe den Schalter „F 5/4 CUT“ auf der Vorderseite, über der Taste MC: nach rechts = ein, nach links = aus. Ausschalten löscht keine Notizen oder den Verlauf — alles bleibt im internen Speicher erhalten." },
    { q: "Wie lange hält der Akku?", a: "Die Laufzeit hängt von der Nutzung ab (am meisten Strom verbrauchen WLAN und Kamera); den Akkustand in % siehst du unter Einstellungen → Akku. Eine volle Ladung dauert ca. 2 Stunden über USB-C." },
    { q: "Warum braucht der KI-Chat WLAN?", a: "Die Antworten selbst berechnet der Server (Gemini-Modell). Ohne WLAN funktionieren nur Taschenrechner, Notizen und Tests. Einrichtung: Einstellungen → WLAN & Konto → WLAN-Netz." },
    { q: "Was ist die Panic-Taste?", a: "Eine Taste für die schnelle Rückkehr in den Taschenrechner-Modus (standardmäßig MU). Von jedem Bildschirm aus bist du mit einem Tastendruck zurück beim normalen Rechnen — praktisch, wenn du schnell zu einer Berechnung wechseln oder den KI-Bildschirm schließen willst. Änderbar unter Einstellungen → Sicherheit → Panik-Taste." },
    { q: "Wie füge ich Notizen / Tests hinzu?", a: "Nur über das Kundenpanel auf kalkmate.pl/panel. Der Rechner synchronisiert sie über WLAN (Notizen → Sync). Auf dem Gerät kannst du sie nur lesen, nicht bearbeiten." },
    { q: 'Was macht der „KI-Code"?', a: "Ein vierstelliger Code (Standard 1111), den du im Taschenrechner-Modus eingibst, um das KI-Menü zu öffnen. Ohne ihn funktioniert das Gerät wie ein normaler Taschenrechner." },
    { q: "Wie verknüpfe ich den Rechner mit meinem Konto?", a: "1) Erstelle ein Konto auf kalkmate.pl. 2) Aktiviere den Code aus der Verpackung im Tab AI — er fügt 2 Mio. Tokens hinzu (bei Online-Kauf automatisch zugewiesen). 3) Auf dem Rechner: Einstellungen → WLAN & Konto → Geräte-ID + QR — registriert sich beim Server. 4) Gib im Panel unter Rechner die Geräte-ID + den KI-Code ein." },
    { q: "Der Bildschirm flackert / zeigt weiße Streifen — was tun?", a: "Meist summt/instabil der 12V-Boost-Wandler (MT3608). Melde dich über das Formular — wir senden dir eine neue Platine. Abgedeckt durch die 24-Monats-Garantie." },
    { q: "Eine Taste funktioniert nicht — lässt sich das per Software beheben?", a: "Falls es ein Mapping-Problem ist (nach dem Nachlöten) — ja, wir haben ein keymap_scan-Tool, das die Tasten neu zuordnet. Melde dich über das Formular, wir senden dir die Datei." },
    { q: "Wie aktualisiere ich die Firmware?", a: "Einstellungen → System → Software-Update → OK. Der Rechner prüft den Server, fragt um Bestätigung, lädt herunter + flasht + startet neu. Der ganze Vorgang dauert ~1 Minute mit WLAN." },
    { q: "Ich habe mein Konto-Passwort vergessen", a: "Gehe zu kalkmate.pl/auth/forgot-password — wir senden einen Reset-Link an deine E-Mail (60 Minuten gültig)." },
    { q: "Kann ich den Rechner zurückgeben?", a: "Jeder KalkMate wird für deine Bestellung personalisiert (dein KI-Code + Name/Nick auf dem Etikett). Deshalb gilt das 14-tägige Widerrufsrecht gemäß Art. 38 Nr. 3 des polnischen Verbraucherrechtegesetzes nicht für das Gerät selbst — darauf weisen wir im Bestellformular hin. Für KI-Token-Pakete gilt das 14-tägige Widerrufsrecht dagegen schon. Der Rechner hat 24 Monate Garantie ab Kauf, zusätzlich zu deinen gesetzlichen Gewährleistungsrechten — bei Problemen schreib an kontakt@kalkmate.pl mit deiner Bestellnummer (Reklamationen bearbeiten wir innerhalb von 14 Tagen). Details: [AGB, §5–6](/regulamin#sek-5)." },
  ],
  cs: [
    { q: "Jak kalkulačku zapnout / vypnout?", a: "Posuň přepínač „F 5/4 CUT“ na přední straně, nad klávesou MC: doprava — zapnuto, doleva — vypnuto. Vypnutí nesmaže poznámky ani historii — vše je uložené ve vnitřní paměti." },
    { q: "Jak dlouho vydrží baterie?", a: "Výdrž závisí na používání (nejvíc energie spotřebuje WiFi a kamera); stav baterie v % uvidíš v Nastaveni → Baterie. Plné nabití trvá asi 2 hodiny přes USB-C." },
    { q: "Proč AI Chat potřebuje WiFi?", a: "Samotné odpovědi počítá server (model Gemini). Bez WiFi funguje jen kalkulačka, poznámky a testy. Nastavení: Nastaveni → WiFi a ucet → Sit WiFi." },
    { q: "Co je klávesa Panic?", a: "Je to klávesa pro rychlý návrat do režimu kalkulačky (výchozí MU). Z libovolné obrazovky se jedním stiskem vrátíš k běžnému počítání — třeba když chceš rychle přepnout na výpočty nebo zavřít obrazovku AI. Změníš ji v Nastaveni → Zabezpeceni → Panik klavesa." },
    { q: "Jak přidám poznámky / testy?", a: "Pouze přes zákaznický panel na kalkmate.pl/panel. Kalkulačka je synchronizuje přes WiFi (Poznamky → v = sync). Na zařízení je jen čteš, neupravuješ." },
    { q: "K čemu je „AI kód\"?", a: "Čtyřmístný kód (výchozí 1111), který zadáš v režimu kalkulačky a otevřeš tím menu AI. Bez něj zařízení funguje jako běžná kalkulačka." },
    { q: "Jak spáruji kalkulačku s účtem?", a: "1) Založ si účet na kalkmate.pl. 2) V záložce AI aktivuj kód z krabičky — přidá 2 mil. tokenů (při nákupu online je přiřazen automaticky). 3) Na kalkulačce: Nastaveni → WiFi a ucet → ID zarizeni + QR — zaregistruje se na serveru. 4) V panelu v sekci Kalkulačka zadej Device ID + AI kód." },
    { q: "Displej bliká / ukazuje bílé pruhy — co dělat?", a: "Nejčastěji bzučí/je nestabilní 12V měnič (MT3608). Ozvi se přes formulář — pošleme ti novou desku. Kryje to záruka 24 měsíců." },
    { q: "Klávesa nefunguje — dá se to opravit softwarem?", a: "Pokud jde o problém s mapováním (po přepájení) — ano, máme nástroj keymap_scan, který klávesy přemapuje. Napiš přes formulář a pošleme ti soubor." },
    { q: "Jak aktualizovat firmware?", a: "Nastaveni → System → Aktualizace → OK. Kalkulačka zkontroluje server, zeptá se na souhlas, stáhne + nahraje + restartuje. Celý proces trvá s WiFi ~1 minutu." },
    { q: "Zapomněl(a) jsem heslo k účtu", a: "Jdi na kalkmate.pl/auth/forgot-password — pošleme ti odkaz pro obnovení hesla na zadaný e-mail (platí 60 minut)." },
    { q: "Můžu kalkulačku vrátit?", a: "Každý KalkMate je personalizovaný pro tvou objednávku (tvůj AI kód + jméno/přezdívka na štítku), proto se na samotné zařízení podle čl. 38 bodu 3 polského zákona o právech spotřebitelů nevztahuje 14denní právo na odstoupení od smlouvy — upozorňujeme na to ve formuláři objednávky. U balíčků AI tokenů 14denní lhůta pro odstoupení platí. Kalkulačka má 24měsíční záruku od nákupu a k tomu máš zákonná práva z vadného plnění — při problému napiš na kontakt@kalkmate.pl s číslem objednávky (reklamace vyřizujeme do 14 dnů). Podrobnosti: [obchodní podmínky, §5–6](/regulamin#sek-5)." },
  ],
  sk: [
    { q: "Ako kalkulačku zapnúť / vypnúť?", a: "Posuň prepínač „F 5/4 CUT“ na prednej strane, nad klávesom MC: doprava — zapnuté, doľava — vypnuté. Vypnutie nezmaže poznámky ani históriu — všetko je uložené vo vnútornej pamäti." },
    { q: "Ako dlho vydrží batéria?", a: "Výdrž závisí od používania (najviac energie spotrebuje WiFi a kamera); stav batérie v % uvidíš v Nastavenia → Bateria. Úplné nabitie trvá asi 2 hodiny cez USB-C." },
    { q: "Prečo AI Chat potrebuje WiFi?", a: "Samotné odpovede počíta server (model Gemini). Bez WiFi funguje len kalkulačka, poznámky a testy. Nastavenie: Nastavenia → WiFi a ucet → Siet WiFi." },
    { q: "Čo je kláves Panic?", a: "Je to kláves na rýchly návrat do režimu kalkulačky (predvolene MU). Z ľubovoľnej obrazovky sa jedným stlačením vrátiš k bežnému počítaniu — napríklad keď chceš rýchlo prepnúť na výpočty alebo zavrieť obrazovku AI. Zmeníš ho v Nastavenia → Zabezpecenie → Panic klaves." },
    { q: "Ako pridám poznámky / testy?", a: "Iba cez zákaznícky panel na kalkmate.pl/panel. Kalkulačka ich synchronizuje cez WiFi (Poznamky → v = sync). Na zariadení ich len čítaš, neupravuješ." },
    { q: "Na čo je „AI kód\"?", a: "Štvormiestny kód (predvolený 1111), ktorý zadáš v režime kalkulačky a otvoríš tým menu AI. Bez neho zariadenie funguje ako bežná kalkulačka." },
    { q: "Ako spárujem kalkulačku s účtom?", a: "1) Založ si účet na kalkmate.pl. 2) V záložke AI aktivuj kód z krabičky — pridá 2 mil. tokenov (pri nákupe online je priradený automaticky). 3) Na kalkulačke: Nastavenia → WiFi a ucet → ID zariad. + QR — zaregistruje sa na serveri. 4) V paneli v sekcii Kalkulačka zadaj Device ID + AI kód." },
    { q: "Displej bliká / ukazuje biele pruhy — čo robiť?", a: "Najčastejšie bzučí/je nestabilný 12V menič (MT3608). Ozvi sa cez formulár — pošleme ti novú dosku. Kryje to záruka 24 mesiacov." },
    { q: "Kláves nefunguje — dá sa to opraviť softvérom?", a: "Ak ide o problém s mapovaním (po prespájkovaní) — áno, máme nástroj keymap_scan, ktorý klávesy premapuje. Napíš cez formulár a pošleme ti súbor." },
    { q: "Ako aktualizovať firmvér?", a: "Nastavenia → System → Aktualizacia → OK. Kalkulačka skontroluje server, opýta sa na súhlas, stiahne + nahrá + reštartuje. Celý proces trvá s WiFi ~1 minútu." },
    { q: "Zabudol(a) som heslo k účtu", a: "Choď na kalkmate.pl/auth/forgot-password — pošleme ti odkaz na obnovenie hesla na zadaný e-mail (platí 60 minút)." },
    { q: "Môžem kalkulačku vrátiť?", a: "Každý KalkMate je personalizovaný pre tvoju objednávku (tvoj AI kód + meno/prezývka na štítku), preto sa na samotné zariadenie podľa čl. 38 bodu 3 poľského zákona o právach spotrebiteľa nevzťahuje 14-dňové právo na odstúpenie od zmluvy — upozorňujeme na to vo formulári objednávky. Pri balíčkoch AI tokenov 14-dňová lehota na odstúpenie platí. Kalkulačka má 24-mesačnú záruku od kúpy a k tomu máš zákonné práva zo zodpovednosti za vady — pri probléme napíš na kontakt@kalkmate.pl s číslom objednávky (reklamácie vybavujeme do 14 dní). Podrobnosti: [obchodné podmienky, §5–6](/regulamin#sek-5)." },
  ],
  lt: [
    { q: "Kaip įjungti / išjungti skaičiuotuvą?", a: "Pastumkite jungiklį „F 5/4 CUT“ priekyje, virš klavišo MC: į dešinę — įjungti, į kairę — išjungti. Išjungus užrašai ir istorija neištrinami — viskas saugoma vidinėje atmintyje." },
    { q: "Kiek laiko veikia baterija?", a: "Veikimo laikas priklauso nuo naudojimo (daugiausia energijos naudoja WiFi ir kamera); baterijos lygį procentais matysite Nustatymai → Baterija. Visiškas įkrovimas per USB-C trunka apie 2 valandas." },
    { q: "Kodėl AI Chat reikia WiFi?", a: "Pačius atsakymus apskaičiuoja serveris (Gemini modelis). Be WiFi veikia tik skaičiuotuvas, užrašai ir testai. Nustatymas: Nustatymai → WiFi ir paskyra → WiFi tinklas." },
    { q: "Kas yra Panic klavišas?", a: "Tai greito grįžimo į skaičiuotuvo režimą klavišas (numatytasis MU). Iš bet kurio ekrano vienu paspaudimu grįšite prie įprastų skaičiavimų — pvz., kai norite greitai pereiti prie skaičiavimų ar uždaryti DI ekraną. Jį pakeisite Nustatymai → Sauga → Panikos klav." },
    { q: "Kaip pridėti užrašų / testų?", a: "Tik per kliento panelę kalkmate.pl/panel. Skaičiuotuvas juos sinchronizuoja per WiFi (Pastabos → v = sync). Įrenginyje juos tik skaitote, neredaguojate." },
    { q: "Ką daro „DI kodas\"?", a: "Keturženklis kodas (numatytasis 1111), kurį įvedate skaičiuotuvo režime, kad atidarytumėte DI meniu. Be jo įrenginys veikia kaip įprastas skaičiuotuvas." },
    { q: "Kaip susieti skaičiuotuvą su paskyra?", a: "1) Susikurkite paskyrą kalkmate.pl. 2) Skirtuke AI aktyvuokite kodą iš dėžutės — jis prideda 2 mln. žetonų (perkant internetu priskiriamas automatiškai). 3) Skaičiuotuve: Nustatymai → WiFi ir paskyra → Irenginio ID + QR — užsiregistruoja serveryje. 4) Panelės skiltyje Skaičiuotuvas įveskite Device ID + DI kodą." },
    { q: "Ekranas mirga / rodo baltas juostas — ką daryti?", a: "Dažniausiai zvimbia/nestabilus 12V keitiklis (MT3608). Susisiekite per formą — atsiųsime naują plokštę. Taikoma 24 mėnesių garantija." },
    { q: "Neveikia klavišas — ar galima tai pataisyti programiškai?", a: "Jei tai priskyrimo problema (po perlitavimo) — taip, turime įrankį keymap_scan, kuris iš naujo priskiria klavišus. Parašykite per formą, atsiųsime failą." },
    { q: "Kaip atnaujinti programinę įrangą?", a: "Nustatymai → Sistema → Atnaujinimas → OK. Skaičiuotuvas patikrina serverį, paprašo sutikimo, atsisiunčia + įrašo + paleidžia iš naujo. Visas procesas su WiFi trunka ~1 minutę." },
    { q: "Pamiršau paskyros slaptažodį", a: "Eikite į kalkmate.pl/auth/forgot-password — atsiųsime slaptažodžio atkūrimo nuorodą nurodytu el. paštu (galioja 60 minučių)." },
    { q: "Ar galiu grąžinti skaičiuotuvą?", a: "Kiekvienas KalkMate personalizuojamas pagal jūsų užsakymą (jūsų DI kodas + vardas / slapyvardis etiketėje), todėl pagal Lenkijos vartotojų teisių įstatymo 38 straipsnio 3 punktą 14 dienų teisė atsisakyti sutarties pačiam įrenginiui netaikoma — apie tai informuojame užsakymo formoje. DI žetonų paketams 14 dienų atsisakymo teisė galioja. Skaičiuotuvui suteikiama 24 mėnesių garantija nuo pirkimo, be to, turite įstatymines teises dėl prekės trūkumų — iškilus problemai rašykite kontakt@kalkmate.pl nurodydami užsakymo numerį (pretenzijas išnagrinėjame per 14 dienų). Daugiau: [taisyklės, §5–6](/regulamin#sek-5)." },
  ],
  be: [
    { q: "Як уключыць / выключыць калькулятар?", a: "Перасуньце паўзунок «F 5/4 CUT» спераду, над клавішай MC: управа — уключыць, улева — выключыць. Выключэнне не сцірае нататкі і гісторыю — усё захоўваецца ва ўнутранай памяці." },
    { q: "Колькі трымае батарэя?", a: "Час працы залежыць ад выкарыстання (найбольш энергіі спажываюць WiFi і камера); узровень батарэі ў % відаць у Nalady → Bateryja. Поўная зарадка праз USB-C займае каля 2 гадзін." },
    { q: "Навошта AI Chat патрэбны WiFi?", a: "Самі адказы вылічвае сервер (мадэль Gemini). Без WiFi працуюць толькі калькулятар, нататкі і тэсты. Налада: Nalady → WiFi i akaunt → Sietka WiFi." },
    { q: "Што такое клавіша Panic?", a: "Гэта клавіша хуткага вяртання ў рэжым калькулятара (па змаўчанні MU). З любога экрана адным націскам вы вяртаецеся да звычайных вылічэнняў — напрыклад, калі хочаце хутка перайсці да разлікаў або закрыць экран AI. Змяніць яе можна ў Nalady → Biaspieka → Klavisa panik." },
    { q: "Як дадаць нататкі / тэсты?", a: "Толькі праз панэль кліента на kalkmate.pl/panel. Калькулятар сінхранізуе іх праз WiFi (Natatki → v = sync). На прыладзе іх можна толькі чытаць, не рэдагаваць." },
    { q: "Для чаго „код AI\"?", a: "Чатырохзначны код (па змаўчанні 1111), які вы ўводзіце ў рэжыме калькулятара, каб адкрыць меню AI. Без яго прылада працуе як звычайны калькулятар." },
    { q: "Як звязаць калькулятар з уліковым запісам?", a: "1) Стварыце ўліковы запіс на kalkmate.pl. 2) Ва ўкладцы AI актывуйце код са скрынкі — ён дадае 2 млн токенаў (пры пакупцы анлайн прызначаецца аўтаматычна). 3) На калькулятары: Nalady → WiFi i akaunt → ID prylady + QR — ён зарэгіструецца на серверы. 4) У панэлі ў раздзеле Калькулятар увядзіце Device ID + код AI." },
    { q: "Экран мігае / паказвае белыя палосы — што рабіць?", a: "Часцей за ўсё гудзе/нестабільна працуе пераўтваральнік 12V (MT3608). Звяжыцеся праз форму — мы дашлём новую плату. Пакрываецца гарантыяй 24 месяцы." },
    { q: "Клавіша не працуе — ці можна выправіць праграмна?", a: "Калі гэта праблема прывязкі клавіш (пасля перапайкі) — так, у нас ёсць інструмент keymap_scan, які пераназначае клавішы. Напішыце праз форму, і мы дашлём файл." },
    { q: "Як абнавіць прашыўку?", a: "Nalady → Sistema → Abnaulennie → OK. Калькулятар правярае сервер, пытаецца згоды, спампоўвае + запісвае + перазапускаецца. Увесь працэс з WiFi займае ~1 хвіліну." },
    { q: "Я забыў(-ла) пароль ад уліковага запісу", a: "Перайдзіце на kalkmate.pl/auth/forgot-password — мы дашлём спасылку для скідання пароля на ўказаны email (дзейнічае 60 хвілін)." },
    { q: "Ці можна вярнуць калькулятар?", a: "Кожны KalkMate персаналізуецца пад вашу замову (ваш код AI + імя/нік на этыкетцы), таму паводле п. 3 арт. 38 Закона Польшчы аб правах спажыўцоў 14-дзённае права адмовы ад дагавора на саму прыладу не распаўсюджваецца — пра гэта мы паведамляем у форме замовы. Для пакетаў токенаў AI 14-дзённае права адмовы дзейнічае. Калькулятар мае гарантыю 24 месяцы з дня пакупкі, акрамя таго, у вас ёсць правы, прадугледжаныя законам, — калі нешта не так, напішыце на kontakt@kalkmate.pl з нумарам замовы (рэкламацыі разглядаем на працягу 14 дзён). Падрабязнасці: [правілы, §5–6](/regulamin#sek-5)." },
  ],
  es: [
    { q: "¿Cómo enciendo / apago la calculadora?", a: "Desliza el interruptor «F 5/4 CUT» de la parte frontal, encima de la tecla MC: a la derecha para encender, a la izquierda para apagar. Apagarla no borra las notas ni el historial — todo se guarda en la memoria interna." },
    { q: "¿Cuánto dura la batería?", a: "La autonomía depende del uso (lo que más consume es el WiFi y la cámara); el nivel de batería en % aparece en Ajustes → Bateria. La carga completa tarda unas 2 horas por USB-C." },
    { q: "¿Por qué AI Chat necesita WiFi?", a: "Las respuestas las calcula el servidor (modelo Gemini). Sin WiFi solo funcionan la calculadora, las notas y los exámenes. Configuración: Ajustes → WiFi y cuenta → Red WiFi." },
    { q: "¿Qué es la tecla Panic?", a: "Es una tecla de regreso rápido al modo calculadora (MU por defecto). Desde cualquier pantalla vuelves con una sola pulsación a los cálculos normales — por ejemplo, cuando quieres pasar rápido a hacer cuentas o cerrar la pantalla de IA. Puedes cambiarla en Ajustes → Seguridad → Tecla panico." },
    { q: "¿Cómo añado notas / exámenes?", a: "Solo a través del panel de cliente en kalkmate.pl/panel. La calculadora los sincroniza por WiFi (Notas → v = sync). En el dispositivo solo se leen, no se editan." },
    { q: "¿Para qué sirve el „código de IA\"?", a: "Un código de cuatro dígitos (por defecto 1111) que escribes en modo calculadora para abrir el menú de IA. Sin él, el dispositivo funciona como una calculadora normal." },
    { q: "¿Cómo vinculo la calculadora con mi cuenta?", a: "1) Crea una cuenta en kalkmate.pl. 2) Activa el código de la caja en la pestaña AI — añade 2 millones de tokens (si compraste online, se asigna automáticamente). 3) En la calculadora: Ajustes → WiFi y cuenta → ID equipo + QR — se registra en el servidor. 4) En el panel, en la sección Calculadora, introduce el Device ID + el código de IA." },
    { q: "La pantalla parpadea / muestra franjas blancas — ¿qué hago?", a: "Normalmente es el convertidor de 12V (MT3608) que zumba o es inestable. Contáctanos mediante el formulario — te enviaremos una placa nueva. Cubierto por la garantía de 24 meses." },
    { q: "Una tecla no funciona — ¿se puede arreglar por software?", a: "Si es un problema de asignación (tras resoldar) — sí, tenemos la herramienta keymap_scan, que reasigna las teclas. Escríbenos mediante el formulario y te enviaremos el archivo." },
    { q: "¿Cómo actualizo el firmware?", a: "Ajustes → Sistema → Actualizacion → OK. La calculadora consulta el servidor, pide confirmación, descarga + graba + reinicia. Todo el proceso dura ~1 minuto con WiFi." },
    { q: "He olvidado la contraseña de mi cuenta", a: "Entra en kalkmate.pl/auth/forgot-password — te enviaremos un enlace para restablecerla a tu email (válido 60 minutos)." },
    { q: "¿Puedo devolver la calculadora?", a: "Cada KalkMate se personaliza para tu pedido (tu código de IA + nombre/apodo en la etiqueta), por lo que, según el art. 38, punto 3, de la Ley polaca de derechos del consumidor, el derecho de desistimiento de 14 días no se aplica al dispositivo en sí — lo indicamos en el formulario de pedido. En cambio, el desistimiento de 14 días sí se aplica a los paquetes de tokens de IA. La calculadora tiene 24 meses de garantía desde la compra, además de tus derechos legales de garantía — si algo falla, escribe a kontakt@kalkmate.pl con tu número de pedido (tramitamos las reclamaciones en un plazo de 14 días). Más detalles: [Condiciones generales, §5–6](/regulamin#sek-5)." },
  ],
  pt: [
    { q: "Como ligo / desligo a calculadora?", a: "Deslize o interruptor «F 5/4 CUT» na parte da frente, por cima da tecla MC: para a direita para ligar, para a esquerda para desligar. Desligar não apaga as notas nem o histórico — tudo fica guardado na memória interna." },
    { q: "Quanto tempo dura a bateria?", a: "A autonomia depende da utilização (o WiFi e a câmara são o que mais consome); o nível da bateria em % aparece em Definicoes → Bateria. O carregamento completo demora cerca de 2 horas por USB-C." },
    { q: "Porque é que o AI Chat precisa de WiFi?", a: "As respostas são calculadas pelo servidor (modelo Gemini). Sem WiFi só funcionam a calculadora, as notas e os testes. Configuração: Definicoes → WiFi e conta → Rede WiFi." },
    { q: "O que é a tecla Panic?", a: "É uma tecla de regresso rápido ao modo calculadora (MU por predefinição). A partir de qualquer ecrã, volta com um só toque aos cálculos normais — por exemplo, quando quer passar rapidamente para contas ou fechar o ecrã de IA. Pode alterá-la em Definicoes → Seguranca → Tecla panico." },
    { q: "Como adiciono notas / testes?", a: "Apenas através do painel de cliente em kalkmate.pl/panel. A calculadora sincroniza-os por WiFi (Notas → v = sync). No dispositivo só os lê, não os edita." },
    { q: "Para que serve o „código de IA\"?", a: "Um código de quatro dígitos (predefinido 1111) que escreve no modo calculadora para abrir o menu de IA. Sem ele, o dispositivo funciona como uma calculadora normal." },
    { q: "Como associo a calculadora à minha conta?", a: "1) Crie uma conta em kalkmate.pl. 2) Ative o código da caixa no separador AI — adiciona 2 milhões de tokens (em compras online é atribuído automaticamente). 3) Na calculadora: Definicoes → WiFi e conta → ID aparelho + QR — regista-se no servidor. 4) No painel, na secção Calculadora, introduza o Device ID + o código de IA." },
    { q: "O ecrã pisca / mostra riscas brancas — o que faço?", a: "Normalmente é o conversor de 12V (MT3608) a zumbir/instável. Contacte-nos através do formulário — enviamos-lhe uma placa nova. Coberto pela garantia de 24 meses." },
    { q: "Uma tecla não funciona — dá para resolver por software?", a: "Se for um problema de mapeamento (após ressoldar) — sim, temos a ferramenta keymap_scan, que remapeia as teclas. Escreva-nos através do formulário e enviamos o ficheiro." },
    { q: "Como atualizo o firmware?", a: "Definicoes → Sistema → Atualizacao → OK. A calculadora consulta o servidor, pede confirmação, transfere + grava + reinicia. Todo o processo demora ~1 minuto com WiFi." },
    { q: "Esqueci-me da palavra-passe da conta", a: "Aceda a kalkmate.pl/auth/forgot-password — enviamos uma ligação de reposição para o seu email (válida durante 60 minutos)." },
    { q: "Posso devolver a calculadora?", a: "Cada KalkMate é personalizada para a sua encomenda (o seu código de IA + nome/alcunha na etiqueta), pelo que, nos termos do artigo 38.º, ponto 3, da Lei polaca dos direitos do consumidor, o direito de livre resolução de 14 dias não se aplica ao dispositivo em si — informamos disso no formulário de encomenda. Já os pacotes de tokens de IA têm direito de livre resolução de 14 dias. A calculadora tem 24 meses de garantia a contar da compra, além dos seus direitos legais de garantia — se algo correr mal, escreva para kontakt@kalkmate.pl com o número da encomenda (tratamos as reclamações no prazo de 14 dias). Mais detalhes: [Termos e Condições, §5–6](/regulamin#sek-5)." },
  ],
  fr: [
    { q: "Comment allumer / éteindre la calculatrice ?", a: "Poussez le curseur « F 5/4 CUT » en façade, au-dessus de la touche MC : vers la droite pour allumer, vers la gauche pour éteindre. L'extinction n'efface ni les notes ni l'historique — tout est enregistré dans la mémoire interne." },
    { q: "Quelle est l'autonomie de la batterie ?", a: "L'autonomie dépend de l'utilisation (le WiFi et la caméra consomment le plus) ; le niveau de batterie en % s'affiche dans Parametres → Batterie. Une recharge complète prend environ 2 heures en USB-C." },
    { q: "Pourquoi AI Chat a-t-il besoin du WiFi ?", a: "Les réponses sont calculées par le serveur (modèle Gemini). Sans WiFi, seuls la calculatrice, les notes et les contrôles fonctionnent. Configuration : Parametres → WiFi et compte → Reseau WiFi." },
    { q: "Qu'est-ce que la touche Panic ?", a: "C'est une touche de retour rapide au mode calculatrice (MU par défaut). Depuis n'importe quel écran, vous revenez d'une seule pression aux calculs classiques — par exemple pour passer vite à un calcul ou fermer l'écran IA. Vous pouvez la changer dans Parametres → Securite → Touche panic." },
    { q: "Comment ajouter des notes / contrôles ?", a: "Uniquement via l'espace client sur kalkmate.pl/panel. La calculatrice les synchronise en WiFi (Notes → v = sync). Sur l'appareil, vous pouvez seulement les lire, pas les modifier." },
    { q: "À quoi sert le „code IA\" ?", a: "Un code à quatre chiffres (par défaut 1111) que vous tapez en mode calculatrice pour ouvrir le menu IA. Sans lui, l'appareil fonctionne comme une calculatrice ordinaire." },
    { q: "Comment associer la calculatrice à mon compte ?", a: "1) Créez un compte sur kalkmate.pl. 2) Activez le code de la boîte dans l'onglet AI — il ajoute 2 millions de tokens (attribué automatiquement en cas d'achat en ligne). 3) Sur la calculatrice : Parametres → WiFi et compte → ID appareil + QR — elle s'enregistre sur le serveur. 4) Dans l'espace client, rubrique Calculatrice, saisissez le Device ID + le code IA." },
    { q: "L'écran clignote / affiche des bandes blanches — que faire ?", a: "Le plus souvent, c'est le convertisseur 12V (MT3608) qui bourdonne ou est instable. Contactez-nous via le formulaire — nous vous enverrons une nouvelle carte. Couvert par la garantie de 24 mois." },
    { q: "Une touche ne fonctionne pas — peut-on corriger cela par logiciel ?", a: "S'il s'agit d'un problème d'affectation (après ressoudure) — oui, nous avons l'outil keymap_scan qui réaffecte les touches. Écrivez-nous via le formulaire, nous vous enverrons le fichier." },
    { q: "Comment mettre à jour le firmware ?", a: "Parametres → Systeme → Mise a jour → OK. La calculatrice interroge le serveur, demande confirmation, télécharge + flashe + redémarre. L'ensemble prend ~1 minute avec le WiFi." },
    { q: "J'ai oublié le mot de passe de mon compte", a: "Rendez-vous sur kalkmate.pl/auth/forgot-password — nous enverrons un lien de réinitialisation à votre e-mail (valable 60 minutes)." },
    { q: "Puis-je retourner la calculatrice ?", a: "Chaque KalkMate est personnalisée pour votre commande (votre code IA + prénom/pseudo sur l'étiquette) ; c'est pourquoi, conformément à l'article 38, point 3, de la loi polonaise relative aux droits des consommateurs, le droit de rétractation de 14 jours ne s'applique pas à l'appareil lui-même — nous l'indiquons dans le formulaire de commande. Le droit de rétractation de 14 jours s'applique en revanche aux packs de tokens IA. La calculatrice bénéficie d'une garantie de 24 mois à compter de l'achat, en plus de vos droits légaux — en cas de problème, écrivez à kontakt@kalkmate.pl avec votre numéro de commande (nous traitons les réclamations sous 14 jours). Détails : [Conditions générales de vente, §5–6](/regulamin#sek-5)." },
  ],
  it: [
    { q: "Come accendo / spengo la calcolatrice?", a: "Sposta l'interruttore «F 5/4 CUT» sul lato anteriore, sopra il tasto MC: a destra per accendere, a sinistra per spegnere. Lo spegnimento non cancella le note né la cronologia — tutto resta salvato nella memoria interna." },
    { q: "Quanto dura la batteria?", a: "L'autonomia dipende dall'uso (WiFi e fotocamera sono ciò che consuma di più); il livello della batteria in % è visibile in Impostazioni → Batteria. Una ricarica completa richiede circa 2 ore via USB-C." },
    { q: "Perché AI Chat ha bisogno del WiFi?", a: "Le risposte vengono calcolate dal server (modello Gemini). Senza WiFi funzionano solo calcolatrice, note e verifiche. Configurazione: Impostazioni → WiFi e account → Rete WiFi." },
    { q: "Cos'è il tasto Panic?", a: "È un tasto di ritorno rapido alla modalità calcolatrice (MU per impostazione predefinita). Da qualsiasi schermata torni con una sola pressione ai calcoli normali — ad esempio quando vuoi passare rapidamente ai conti o chiudere la schermata IA. Puoi cambiarlo in Impostazioni → Sicurezza → Tasto panico." },
    { q: "Come aggiungo note / verifiche?", a: "Solo tramite il pannello clienti su kalkmate.pl/panel. La calcolatrice le sincronizza via WiFi (Note → v = sync). Sul dispositivo puoi solo leggerle, non modificarle." },
    { q: "A cosa serve il „codice IA\"?", a: "Un codice a quattro cifre (predefinito 1111) che digiti in modalità calcolatrice per aprire il menu IA. Senza di esso, il dispositivo funziona come una normale calcolatrice." },
    { q: "Come collego la calcolatrice al mio account?", a: "1) Crea un account su kalkmate.pl. 2) Attiva il codice nella confezione nella scheda AI — aggiunge 2 milioni di token (con l'acquisto online viene assegnato automaticamente). 3) Sulla calcolatrice: Impostazioni → WiFi e account → ID disposit. + QR — si registra sul server. 4) Nel pannello, sezione Calcolatrice, inserisci il Device ID + il codice IA." },
    { q: "Lo schermo sfarfalla / mostra righe bianche — cosa faccio?", a: "Di solito è il convertitore a 12V (MT3608) che ronza o è instabile. Contattaci tramite il modulo — ti invieremo una scheda nuova. Coperto dalla garanzia di 24 mesi." },
    { q: "Un tasto non funziona — si può risolvere via software?", a: "Se è un problema di mappatura (dopo una risaldatura) — sì, abbiamo lo strumento keymap_scan che rimappa i tasti. Scrivici tramite il modulo e ti invieremo il file." },
    { q: "Come aggiorno il firmware?", a: "Impostazioni → Sistema → Aggiornamento → OK. La calcolatrice interroga il server, chiede conferma, scarica + scrive + si riavvia. L'intero processo richiede ~1 minuto con il WiFi." },
    { q: "Ho dimenticato la password dell'account", a: "Vai su kalkmate.pl/auth/forgot-password — invieremo un link per reimpostarla alla tua email (valido 60 minuti)." },
    { q: "Posso restituire la calcolatrice?", a: "Ogni KalkMate viene personalizzata per il tuo ordine (il tuo codice IA + nome/nickname sull'etichetta), quindi, ai sensi dell'art. 38, punto 3, della legge polacca sui diritti dei consumatori, il diritto di recesso di 14 giorni non si applica al dispositivo stesso — lo indichiamo nel modulo d'ordine. Il recesso di 14 giorni vale invece per i pacchetti di token IA. La calcolatrice ha 24 mesi di garanzia dall'acquisto, oltre ai tuoi diritti di garanzia legale — se qualcosa non va, scrivi a kontakt@kalkmate.pl con il numero d'ordine (gestiamo i reclami entro 14 giorni). Dettagli: [Termini e condizioni, §5–6](/regulamin#sek-5)." },
  ],
};

/** Wewnętrzny link w odpowiedzi FAQ: [etykieta](/ścieżka#kotwica). */
export const FAQ_LINK_RE = /\[([^\]]+)\]\((\/[^)\s]*)\)/g;

/** Tekst odpowiedzi bez markupu (do JSON-LD) — to samo, co widzi użytkownik. */
export function pomocFaqPlainText(s: string): string {
  return s
    .replace(FAQ_LINK_RE, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
}

/** FAQPage JSON-LD dla /pomoc w danym języku — string gotowy do <script type="application/ld+json">. */
export function pomocFaqJsonLd(lang: Locale): string {
  const json = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: lang,
    mainEntity: POMOC_FAQS[lang].map((f) => ({
      "@type": "Question",
      name: pomocFaqPlainText(f.q),
      acceptedAnswer: { "@type": "Answer", text: pomocFaqPlainText(f.a) },
    })),
  });
  // "<" jako \u003c — tekst nie może zamknąć tagu <script>.
  return json.replace(/</g, "\\u003c");
}
