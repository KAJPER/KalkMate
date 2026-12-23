// Krótkie filmy instruktażowe na /pomoc (public/filmy, 1080×1080, bez dźwięku).
// Wersje z tekstem na ekranie kalkulatora są dwie: _pl i _en (pozostałe języki dostają _en).

import type { Locale } from "@/lib/i18n";

export type FilmId =
  | "ladowanie" | "skladanie" | "wlaczanie" | "kod-ai" | "wifi"
  | "klawisze" | "zdjecie" | "dobre-zdjecie" | "zapomniany-kod";

/** Bez napisów na ekranie — jeden plik na wszystkie języki. */
const WITHOUT_TEXT: FilmId[] = ["ladowanie", "skladanie", "wlaczanie"];
/** Zapętlone, bo pokazują powtarzalny ruch bez początku i końca. */
const LOOPED: FilmId[] = ["klawisze"];

export function filmFile(id: FilmId, lang: Locale) {
  const name = WITHOUT_TEXT.includes(id) ? id : `${id}_${lang === "pl" ? "pl" : "en"}`;
  return { src: `/filmy/${name}.mp4`, poster: `/filmy/${name}.webp`, loop: LOOPED.includes(id) };
}

type FilmTexts = {
  /** Etykieta przycisku dla czytników ekranu, np. „Odtwórz film: Ładowanie”. */
  play: string;
  /** [tytuł, podpis] */
  films: Record<FilmId, [string, string]>;
  forgot: { issue: string; fix: string; warning: string };
};

export const FILM_TEXTS: Record<Locale, FilmTexts> = {
  pl: {
    play: "Odtwórz film",
    films: {
      ladowanie: ["Ładowanie", "Odkręć 2 śrubki u góry z tyłu, podważ obudowę od góry i podłącz USB-C. Czerwona dioda oznacza ładowanie."],
      skladanie: ["Składanie po ładowaniu", "Odłącz kabel, wsuń obudowę dołem, dociśnij górę i wkręć 2 śrubki."],
      wlaczanie: ["Włączanie", "Przesuń w prawo suwak „F 5/4 CUT” nad klawiszem MC."],
      "kod-ai": ["Kod AI", "Wpisz swoje 4 cyfry (fabrycznie 1111). Menu otworzy się samo."],
      wifi: ["Połączenie z WiFi", "Ustawienia → WiFi i konto → Sieć WiFi → wybierz sieć i wpisz hasło."],
      klawisze: ["Klawisze w menu", "8 i 2 przesuwają zaznaczenie, 5 wchodzi, 4 cofa."],
      zdjecie: ["Od zdjęcia do rozwiązania", "Rozwiąż zadanie → Zdjęcie kamery → wyceluj i naciśnij 5."],
      "dobre-zdjecie": ["Jak zrobić dobre zdjęcie", "Trzymaj kalkulator równo nad kartką, z całym zadaniem w podglądzie. Po naciśnięciu 5 nie ruszaj nim, aż ekran błyśnie."],
      "zapomniany-kod": ["Reset, gdy nie pamiętasz kodu", "Na ekranie „0” przytrzymaj C/CE przez 5 sekund, potem naciśnij 5 (OK)."],
    },
    forgot: {
      issue: "Nie pamiętam kodu AI",
      fix: "Na ekranie kalkulatora „0” przytrzymaj C/CE przez 5 sekund, a potem naciśnij 5 (OK). C/CE anuluje. Po resecie działa kod fabryczny 1111. Wymaga firmware 1.7.2 lub nowszego.",
      warning: "Reset kasuje z kalkulatora wszystkie dane: WiFi, kod AI, historię, notatki i sprawdziany, a także powiązanie z kontem. Nie da się tego cofnąć.",
    },
  },
  en: {
    play: "Play video",
    films: {
      ladowanie: ["Charging", "Remove the 2 screws at the top of the back, lift the cover from the top and plug in USB-C. A red light means it is charging."],
      skladanie: ["Closing it after charging", "Unplug the cable, slide the cover in at the bottom, press the top down and put the 2 screws back."],
      wlaczanie: ["Switching on", "Slide the “F 5/4 CUT” switch above the MC key to the right."],
      "kod-ai": ["AI code", "Type your 4 digits (factory code 1111). The menu opens by itself."],
      wifi: ["Connecting to WiFi", "Settings → WiFi & account → WiFi network → pick your network and enter the password."],
      klawisze: ["Keys in the menu", "8 and 2 move the selection, 5 opens, 4 goes back."],
      zdjecie: ["From photo to solution", "Solve problem → Camera photo → aim and press 5."],
      "dobre-zdjecie": ["How to take a good photo", "Hold the calculator level above the page with the whole problem in the preview. After pressing 5, keep still until the screen flashes."],
      "zapomniany-kod": ["Reset if you forgot the code", "On the “0” screen hold C/CE for 5 seconds, then press 5 (OK)."],
    },
    forgot: {
      issue: "I forgot my AI code",
      fix: "On the calculator's “0” screen hold C/CE for 5 seconds, then press 5 (OK). C/CE cancels. After the reset the factory code 1111 works. Requires firmware 1.7.2 or newer.",
      warning: "The reset erases everything on the calculator: WiFi, AI code, history, notes and tests, and the link to your account. It cannot be undone.",
    },
  },
  de: {
    play: "Video abspielen",
    films: {
      ladowanie: ["Laden", "Löse die 2 Schrauben oben auf der Rückseite, hebe das Gehäuse von oben an und schließe USB-C an. Rotes Licht heißt: Es lädt."],
      skladanie: ["Nach dem Laden schließen", "Kabel abziehen, Gehäuse unten einsetzen, oben andrücken und die 2 Schrauben eindrehen."],
      wlaczanie: ["Einschalten", "Schiebe den Schalter „F 5/4 CUT“ über der Taste MC nach rechts."],
      "kod-ai": ["KI-Code", "Gib deine 4 Ziffern ein (ab Werk 1111). Das Menü öffnet sich von selbst."],
      wifi: ["Mit dem WLAN verbinden", "Öffne in den Einstellungen die WLAN-Netze, wähle dein Netz und gib das Passwort ein."],
      klawisze: ["Tasten im Menü", "8 und 2 bewegen die Auswahl, 5 öffnet, 4 geht zurück."],
      zdjecie: ["Vom Foto zur Lösung", "Aufgabe lösen → Kamerafoto → zielen und 5 drücken."],
      "dobre-zdjecie": ["So gelingt ein gutes Foto", "Halte den Rechner gerade über das Blatt, mit der ganzen Aufgabe in der Vorschau. Nach dem Drücken der 5 stillhalten, bis der Bildschirm blitzt."],
      "zapomniany-kod": ["Zurücksetzen bei vergessenem Code", "Halte auf dem Bildschirm „0“ C/CE 5 Sekunden gedrückt, dann drücke 5 (OK)."],
    },
    forgot: {
      issue: "Ich habe meinen KI-Code vergessen",
      fix: "Halte auf dem Rechnerbildschirm „0“ C/CE 5 Sekunden gedrückt und drücke dann 5 (OK). C/CE bricht ab. Danach gilt wieder der Werkscode 1111. Erfordert Firmware 1.7.2 oder neuer.",
      warning: "Der Reset löscht alles auf dem Rechner: WLAN, KI-Code, Verlauf, Notizen und Tests sowie die Verknüpfung mit deinem Konto. Das lässt sich nicht rückgängig machen.",
    },
  },
  cs: {
    play: "Přehrát video",
    films: {
      ladowanie: ["Nabíjení", "Vyšroubuj 2 šroubky nahoře vzadu, nadzvedni kryt shora a připoj USB-C. Červená dioda znamená, že se nabíjí."],
      skladanie: ["Složení po nabití", "Odpoj kabel, nasaď kryt nejdřív dole, přitiskni horní část a zašroubuj 2 šroubky."],
      wlaczanie: ["Zapnutí", "Posuň přepínač „F 5/4 CUT“ nad klávesou MC doprava."],
      "kod-ai": ["Kód AI", "Zadej své 4 číslice (z výroby 1111). Menu se otevře samo."],
      wifi: ["Připojení k WiFi", "V nastavení otevři sítě WiFi, vyber svou síť a zadej heslo."],
      klawisze: ["Klávesy v menu", "8 a 2 posouvají výběr, 5 otevře, 4 se vrátí zpět."],
      zdjecie: ["Od fotky k řešení", "Otevři řešení úlohy, zvol fotku z kamery, zamiř a stiskni 5."],
      "dobre-zdjecie": ["Jak udělat dobrou fotku", "Drž kalkulačku rovně nad papírem, s celou úlohou v náhledu. Po stisknutí 5 s ní nehýbej, dokud displej neblikne."],
      "zapomniany-kod": ["Reset při zapomenutém kódu", "Na obrazovce „0“ podrž C/CE 5 sekund, potom stiskni 5 (OK)."],
    },
    forgot: {
      issue: "Nepamatuji si kód AI",
      fix: "Na obrazovce kalkulačky „0“ podrž C/CE 5 sekund a potom stiskni 5 (OK). C/CE akci zruší. Po resetu platí tovární kód 1111. Vyžaduje firmware 1.7.2 nebo novější.",
      warning: "Reset smaže z kalkulačky všechna data: WiFi, kód AI, historii, poznámky a testy i propojení s účtem. Nejde to vrátit zpět.",
    },
  },
  sk: {
    play: "Prehrať video",
    films: {
      ladowanie: ["Nabíjanie", "Vyskrutkuj 2 skrutky hore vzadu, nadvihni kryt zhora a pripoj USB-C. Červená dióda znamená, že sa nabíja."],
      skladanie: ["Zloženie po nabití", "Odpoj kábel, nasaď kryt najprv dole, pritlač hornú časť a zaskrutkuj 2 skrutky."],
      wlaczanie: ["Zapnutie", "Posuň prepínač „F 5/4 CUT“ nad klávesom MC doprava."],
      "kod-ai": ["Kód AI", "Zadaj svoje 4 číslice (z výroby 1111). Menu sa otvorí samo."],
      wifi: ["Pripojenie k WiFi", "V nastaveniach otvor siete WiFi, vyber svoju sieť a zadaj heslo."],
      klawisze: ["Klávesy v menu", "8 a 2 posúvajú výber, 5 otvorí, 4 sa vráti späť."],
      zdjecie: ["Od fotky k riešeniu", "Otvor riešenie úlohy, zvoľ fotku z kamery, zamier a stlač 5."],
      "dobre-zdjecie": ["Ako urobiť dobrú fotku", "Drž kalkulačku rovno nad papierom, s celou úlohou v náhľade. Po stlačení 5 ňou nehýb, kým displej neblikne."],
      "zapomniany-kod": ["Reset pri zabudnutom kóde", "Na obrazovke „0“ podrž C/CE 5 sekúnd, potom stlač 5 (OK)."],
    },
    forgot: {
      issue: "Nepamätám si kód AI",
      fix: "Na obrazovke kalkulačky „0“ podrž C/CE 5 sekúnd a potom stlač 5 (OK). C/CE akciu zruší. Po resete platí továrenský kód 1111. Vyžaduje firmware 1.7.2 alebo novší.",
      warning: "Reset vymaže z kalkulačky všetky údaje: WiFi, kód AI, históriu, poznámky a testy aj prepojenie s účtom. Nedá sa to vrátiť späť.",
    },
  },
  lt: {
    play: "Paleisti vaizdo įrašą",
    films: {
      ladowanie: ["Įkrovimas", "Atsukite 2 varžtelius galinės pusės viršuje, pakelkite dangtelį nuo viršaus ir prijunkite USB-C. Raudona lemputė reiškia, kad kraunasi."],
      skladanie: ["Surinkimas po įkrovimo", "Atjunkite laidą, įstatykite dangtelį nuo apačios, prispauskite viršų ir įsukite 2 varžtelius."],
      wlaczanie: ["Įjungimas", "Pastumkite jungiklį „F 5/4 CUT“ virš klavišo MC į dešinę."],
      "kod-ai": ["DI kodas", "Įveskite savo 4 skaitmenis (gamyklinis kodas 1111). Meniu atsidarys pats."],
      wifi: ["Prisijungimas prie WiFi", "Nustatymuose atidarykite WiFi tinklus, pasirinkite savo tinklą ir įveskite slaptažodį."],
      klawisze: ["Klavišai meniu", "8 ir 2 perkelia žymėjimą, 5 atidaro, 4 grįžta atgal."],
      zdjecie: ["Nuo nuotraukos iki sprendimo", "Atidarykite uždavinio sprendimą, pasirinkite kameros nuotrauką, nutaikykite ir paspauskite 5."],
      "dobre-zdjecie": ["Kaip padaryti gerą nuotrauką", "Laikykite skaičiuotuvą lygiai virš lapo, kad peržiūroje matytųsi visas uždavinys. Paspaudę 5 nejudinkite, kol ekranas sumirksės."],
      "zapomniany-kod": ["Atkūrimas pamiršus kodą", "Ekrane „0“ palaikykite C/CE 5 sekundes, tada paspauskite 5 (OK)."],
    },
    forgot: {
      issue: "Pamiršau DI kodą",
      fix: "Skaičiuotuvo ekrane „0“ palaikykite C/CE 5 sekundes, tada paspauskite 5 (OK). C/CE atšaukia. Po atkūrimo veikia gamyklinis kodas 1111. Reikia 1.7.2 arba naujesnės programinės įrangos.",
      warning: "Atkūrimas ištrina iš skaičiuotuvo visus duomenis: WiFi, DI kodą, istoriją, užrašus ir testus bei susiejimą su paskyra. To atšaukti neįmanoma.",
    },
  },
  be: {
    play: "Прайграць відэа",
    films: {
      ladowanie: ["Зарадка", "Адкруціце 2 шрубкі ўверсе ззаду, падважце корпус зверху і падключыце USB-C. Чырвоны святлодыёд азначае, што ідзе зарадка."],
      skladanie: ["Зборка пасля зарадкі", "Адключыце кабель, устаўце корпус знізу, прыцісніце верх і закруціце 2 шрубкі."],
      wlaczanie: ["Уключэнне", "Перасуньце паўзунок «F 5/4 CUT» над клавішай MC управа."],
      "kod-ai": ["Код AI", "Увядзіце свае 4 лічбы (завадскі код 1111). Меню адкрыецца само."],
      wifi: ["Падключэнне да WiFi", "У наладах адкрыйце сеткі WiFi, выберыце сваю сетку і ўвядзіце пароль."],
      klawisze: ["Клавішы ў меню", "8 і 2 перамяшчаюць вылучэнне, 5 адкрывае, 4 вяртае назад."],
      zdjecie: ["Ад здымка да рашэння", "Адкрыйце рашэнне задачы, выберыце здымак камеры, навядзіце і націсніце 5."],
      "dobre-zdjecie": ["Як зрабіць добры здымак", "Трымайце калькулятар роўна над аркушам, каб уся задача была ў акне прагляду. Пасля націскання 5 не рухайце яго, пакуль экран не мільгне."],
      "zapomniany-kod": ["Скід, калі код забыты", "На экране «0» утрымлівайце C/CE 5 секунд, потым націсніце 5 (OK)."],
    },
    forgot: {
      issue: "Я не памятаю код AI",
      fix: "На экране калькулятара «0» утрымлівайце C/CE 5 секунд, а потым націсніце 5 (OK). C/CE адмяняе. Пасля скіду дзейнічае завадскі код 1111. Патрэбна прашыўка 1.7.2 або навейшая.",
      warning: "Скід выдаляе з калькулятара ўсе даныя: WiFi, код AI, гісторыю, нататкі і тэсты, а таксама прывязку да ўліковага запісу. Адмяніць гэта немагчыма.",
    },
  },
  es: {
    play: "Reproducir vídeo",
    films: {
      ladowanie: ["Carga", "Quita los 2 tornillos de la parte superior trasera, levanta la tapa desde arriba y conecta el USB-C. La luz roja indica que está cargando."],
      skladanie: ["Cerrarla después de cargar", "Desconecta el cable, encaja la tapa por abajo, presiona la parte de arriba y pon los 2 tornillos."],
      wlaczanie: ["Encendido", "Desliza a la derecha el interruptor «F 5/4 CUT», encima de la tecla MC."],
      "kod-ai": ["Código de IA", "Escribe tus 4 cifras (de fábrica, 1111). El menú se abre solo."],
      wifi: ["Conexión al WiFi", "En los ajustes abre las redes WiFi, elige la tuya y escribe la contraseña."],
      klawisze: ["Teclas en el menú", "8 y 2 mueven la selección, 5 entra y 4 vuelve atrás."],
      zdjecie: ["De la foto a la solución", "Abre la opción de resolver, elige la foto con la cámara, apunta y pulsa 5."],
      "dobre-zdjecie": ["Cómo hacer una buena foto", "Mantén la calculadora recta sobre la hoja, con todo el ejercicio en la vista previa. Tras pulsar 5, no la muevas hasta que la pantalla parpadee."],
      "zapomniany-kod": ["Restablecer si olvidaste el código", "En la pantalla «0» mantén pulsado C/CE 5 segundos y luego pulsa 5 (OK)."],
    },
    forgot: {
      issue: "He olvidado mi código de IA",
      fix: "En la pantalla «0» de la calculadora mantén pulsado C/CE 5 segundos y luego pulsa 5 (OK). C/CE cancela. Después funciona el código de fábrica 1111. Requiere firmware 1.7.2 o posterior.",
      warning: "El restablecimiento borra todo lo que hay en la calculadora: WiFi, código de IA, historial, notas y exámenes, y la vinculación con tu cuenta. No se puede deshacer.",
    },
  },
  pt: {
    play: "Reproduzir vídeo",
    films: {
      ladowanie: ["Carregamento", "Retire os 2 parafusos no topo da parte de trás, levante a tampa por cima e ligue o USB-C. A luz vermelha indica que está a carregar."],
      skladanie: ["Fechar depois de carregar", "Desligue o cabo, encaixe a tampa por baixo, pressione a parte de cima e coloque os 2 parafusos."],
      wlaczanie: ["Ligar", "Deslize para a direita o interruptor «F 5/4 CUT», por cima da tecla MC."],
      "kod-ai": ["Código de IA", "Introduza os seus 4 dígitos (de fábrica, 1111). O menu abre sozinho."],
      wifi: ["Ligação ao WiFi", "Nas definições abra as redes WiFi, escolha a sua e introduza a palavra-passe."],
      klawisze: ["Teclas no menu", "8 e 2 movem a seleção, 5 entra e 4 volta atrás."],
      zdjecie: ["Da foto à solução", "Abra a opção de resolver, escolha a foto com a câmara, aponte e prima 5."],
      "dobre-zdjecie": ["Como tirar uma boa foto", "Segure a calculadora direita sobre a folha, com todo o exercício na pré-visualização. Depois de premir 5, não a mova até o ecrã piscar."],
      "zapomniany-kod": ["Repor se esqueceu o código", "No ecrã «0» mantenha C/CE premido 5 segundos e depois prima 5 (OK)."],
    },
    forgot: {
      issue: "Esqueci-me do código de IA",
      fix: "No ecrã «0» da calculadora mantenha C/CE premido 5 segundos e depois prima 5 (OK). C/CE cancela. Depois funciona o código de fábrica 1111. Requer firmware 1.7.2 ou mais recente.",
      warning: "A reposição apaga tudo o que está na calculadora: WiFi, código de IA, histórico, notas e testes, e a ligação à sua conta. Não é possível anular.",
    },
  },
  fr: {
    play: "Lire la vidéo",
    films: {
      ladowanie: ["Recharge", "Retirez les 2 vis en haut à l'arrière, soulevez le capot par le haut et branchez l'USB-C. Le voyant rouge indique la charge."],
      skladanie: ["Refermer après la charge", "Débranchez le câble, insérez le capot par le bas, appuyez sur le haut et remettez les 2 vis."],
      wlaczanie: ["Mise en marche", "Poussez vers la droite le curseur « F 5/4 CUT » au-dessus de la touche MC."],
      "kod-ai": ["Code IA", "Saisissez vos 4 chiffres (1111 en sortie d'usine). Le menu s'ouvre tout seul."],
      wifi: ["Connexion au WiFi", "Dans les paramètres, ouvrez les réseaux WiFi, choisissez le vôtre et saisissez le mot de passe."],
      klawisze: ["Les touches dans le menu", "8 et 2 déplacent la sélection, 5 ouvre, 4 revient en arrière."],
      zdjecie: ["De la photo à la solution", "Ouvrez la résolution d'exercice, choisissez la photo, visez et appuyez sur 5."],
      "dobre-zdjecie": ["Réussir sa photo", "Tenez la calculatrice bien droite au-dessus de la feuille, avec tout l'exercice dans l'aperçu. Après avoir appuyé sur 5, ne bougez plus jusqu'au flash de l'écran."],
      "zapomniany-kod": ["Réinitialiser en cas de code oublié", "Sur l'écran « 0 », maintenez C/CE pendant 5 secondes, puis appuyez sur 5 (OK)."],
    },
    forgot: {
      issue: "J'ai oublié mon code IA",
      fix: "Sur l'écran « 0 » de la calculatrice, maintenez C/CE pendant 5 secondes, puis appuyez sur 5 (OK). C/CE annule. Ensuite, le code d'usine 1111 fonctionne. Nécessite le firmware 1.7.2 ou plus récent.",
      warning: "La réinitialisation efface tout le contenu de la calculatrice : WiFi, code IA, historique, notes et contrôles, ainsi que le lien avec votre compte. C'est irréversible.",
    },
  },
  it: {
    play: "Riproduci video",
    films: {
      ladowanie: ["Ricarica", "Svita le 2 viti in alto sul retro, solleva la scocca dall'alto e collega l'USB-C. La luce rossa indica che è in carica."],
      skladanie: ["Richiuderla dopo la ricarica", "Scollega il cavo, inserisci la scocca dal basso, premi la parte alta e rimetti le 2 viti."],
      wlaczanie: ["Accensione", "Sposta a destra l'interruttore «F 5/4 CUT» sopra il tasto MC."],
      "kod-ai": ["Codice IA", "Digita le tue 4 cifre (di fabbrica 1111). Il menu si apre da solo."],
      wifi: ["Connessione al WiFi", "Nelle impostazioni apri le reti WiFi, scegli la tua e inserisci la password."],
      klawisze: ["Tasti nel menu", "8 e 2 spostano la selezione, 5 entra, 4 torna indietro."],
      zdjecie: ["Dalla foto alla soluzione", "Apri la risoluzione dell'esercizio, scegli la foto con la fotocamera, inquadra e premi 5."],
      "dobre-zdjecie": ["Come scattare una buona foto", "Tieni la calcolatrice dritta sopra il foglio, con tutto l'esercizio nell'anteprima. Dopo aver premuto 5, non muoverla finché lo schermo non lampeggia."],
      "zapomniany-kod": ["Ripristino se hai dimenticato il codice", "Nella schermata «0» tieni premuto C/CE per 5 secondi, poi premi 5 (OK)."],
    },
    forgot: {
      issue: "Ho dimenticato il codice IA",
      fix: "Nella schermata «0» della calcolatrice tieni premuto C/CE per 5 secondi, poi premi 5 (OK). C/CE annulla. Dopo il ripristino vale il codice di fabbrica 1111. Richiede il firmware 1.7.2 o successivo.",
      warning: "Il ripristino cancella tutto dalla calcolatrice: WiFi, codice IA, cronologia, note e verifiche, e il collegamento al tuo account. Non si può annullare.",
    },
  },
};
