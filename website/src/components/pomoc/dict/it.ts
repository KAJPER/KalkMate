// Słownik strony /pomoc — włoski.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const it: Dict = {
  metaTitle: "Assistenza e manuale d'uso — KalkMate",
  metaDesc:
    "Manuale d'uso della calcolatrice KalkMate: primo avvio, configurazione WiFi, modalità IA, risoluzione dei problemi e cronologia del firmware.",
  navHome: "← Home",
  navPanel: "Pannello",
  heroEyebrow: "[ assistenza ] · v3.0",
  heroTitleLine1: "Assistenza &",
  heroTitleAccent: "documentazione",
  heroDesc: (v) =>
    `Tutto ciò che ti serve per iniziare: manuale, video, FAQ e contatti. Contenuti aggiornati per il firmware v${v}.`,
  sections: [
    { id: "start", label: "01 · Primo avvio" },
    { id: "klawiatura", label: "02 · Navigazione con la tastiera" },
    { id: "ai", label: "03 · Modalità IA" },
    { id: "notatki", label: "04 · Note e verifiche" },
    { id: "bateria", label: "05 · Batteria e ricarica" },
    { id: "ota", label: "06 · Aggiornamenti (OTA)" },
    { id: "problemy", label: "07 · Risoluzione dei problemi" },
    { id: "faq", label: "08 · FAQ" },
    { id: "changelog", label: "09 · Changelog del firmware" },
    { id: "kontakt", label: "10 · Contatti" },
  ],
  s1: {
    eyebrow: "01 · Avvio", title: "Primo avvio.", accent: "avvio",
    videoLabel: "Video: primo avvio",
    steps: [
      { title: "Caricala", body: "La porta USB-C è sotto la scocca posteriore: svita le 2 viti in alto sul retro e solleva la scocca dall'alto. Collega il cavo in dotazione a un caricatore ≥5V/1A. Durante la ricarica sulla scheda si accende un LED rosso; la ricarica completa richiede ~2 h. All'interno tocca solo la porta." },
      { title: "Accendila", body: "Sposta a destra l'interruttore «F 5/4 CUT» sopra il tasto MC. Dopo ~2 s vedrai la schermata di benvenuto KalkMate e poi la **schermata della calcolatrice** (display digitale)." },
      { title: "Apri il menu IA", body: "Sulla tastiera della calcolatrice digita il **codice di sblocco** (predefinito `1111`) — solo cifre, senza operatori in mezzo. Lo schermo mostra per un attimo „AI\" e apre il menu principale. Solo ora sono disponibili Impostazioni e le altre funzioni." },
      { title: "Configura il WiFi", body: "Impostazioni → WiFi e account → Rete WiFi → scegli una rete dall'elenco → inserisci la password (tastiera su schermo). Necessario per l'IA, la sincronizzazione delle note e gli aggiornamenti OTA." },
      { title: "Collega il tuo account", body: "Crea un account su kalkmate.pl (conferma l'email). Sulla calcolatrice: Impostazioni → WiFi e account → ID disposit. + QR — si registra sul server e mostra un codice QR da scansionare. Conferma il collegamento nel pannello kalkmate.pl. Senza questo passaggio la calcolatrice funziona in modalità offline." },
    ],
  },
  s2: {
    eyebrow: "02 · Tastiera", title: "Navigazione con i tasti.", accent: "tasti",
    intro: "La tastiera ha 27 tasti disposti in 5×6. Nei menu e nelle impostazioni ti muovi con il **tastierino numerico**:",
    note: "In **modalità calcolatrice** i tasti delle cifre e degli operatori funzionano normalmente (5 = cinque, 4 = quattro, ecc.). Il tastierino numerico funge da navigazione solo nei menu e nelle impostazioni.",
    videoLabel: "Navigazione nella tastiera su schermo dell'IA",
    legend: { nav: "NAVIGAZIONE", panic: "PANIC", standard: "STANDARD" },
    keyRows: [
      { key: "8", desc: "Su" },
      { key: "2", desc: "Giù" },
      { key: "4", desc: "Sinistra" },
      { key: "6", desc: "Destra" },
      { key: "5", desc: "OK / Conferma", accent: true },
      { key: "C/CE", desc: "Indietro / Annulla" },
      { key: "MU", desc: "PANIC — ritorno immediato alla modalità calcolatrice", accent: true },
      { key: "▶", desc: "In modalità calcolatrice: cancella (backspace)" },
    ],
  },
  s3: {
    eyebrow: "03 · Modalità IA", title: "Risolvere esercizi.", accent: "esercizi",
    intro: "KalkMate invia il tuo esercizio all'IA (modello Gemini tramite il nostro server) e restituisce la soluzione passo per passo. Funziona per **matematica, fisica, chimica e biologia**.",
    steps: [
      { title: "Inserisci il codice IA", body: "In modalità calcolatrice digita le 4 cifre (predefinito `1111`) senza alcuna operazione in mezzo. Si apre il menu IA." },
      { title: "Scegli una modalità", body: "**[1] Foto camera** — inquadra l'esercizio con la fotocamera. Anteprima dal vivo sullo schermo (indicatore di messa a fuoco a destra), premi `5 (OK)` per scattare la foto e inviarla all'IA.\n\n**[2] Scrivi testo** — tastiera QWERTY su schermo: 8/4/6/2 = navigazione, 5 = scegli carattere, conferma con il pulsante OK (max 2000 caratteri).\n\n**[3] Storico** — consulta le soluzioni precedenti (offline). Il pulsante → (destra) apre la domanda per modificarla e reinviarla all'IA." },
      { title: "Livello di dettaglio", body: "In Impostazioni → Risoluzione → Modo soluzione scegli:", list: ["**Dettagliato** — passo per passo con spiegazioni", "**Solo calc.** — solo formule + passaggi", "**Risultato** — solo la risposta finale"] },
      { title: "Leggere la risposta", body: "Con 8 / 2 (su/giù) scorri le risposte lunghe. C/CE torna al menu. Ogni risposta viene salvata automaticamente nella cronologia." },
    ],
  },
  s4: {
    eyebrow: "04 · Memoria", title: "Note e verifiche.", accent: "verifiche",
    intro: "KalkMate conserva fino a **50 note (60 KB)** e **50 verifiche (160 KB)** offline — le leggi anche senza WiFi. Le modifichi su kalkmate.pl/panel.",
    steps: [
      { title: "Aggiungile sul sito", body: "Vai su kalkmate.pl/panel → scheda Note / Verifiche → aggiungi il contenuto (fino a 4000 caratteri per nota, 30 000 per verifica). Supporta LaTeX e markdown." },
      { title: "Sincronizza con la calcolatrice", body: "Sulla calcolatrice: Note → clicca la freccia giù (v = sync). Richiede il WiFi. Scarica tutto dal tuo account." },
      { title: "Leggi offline", body: "Dopo la sincronizzazione sono salvate nella memoria flash della calcolatrice — leggile ovunque. Il LaTeX viene convertito automaticamente in ASCII sullo schermo OLED (∞ come bitmap, frazioni come `(a)/(b)`, ecc.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Batteria", title: "Ricarica e batteria.", accent: "Ricarica",
    note: "L'autonomia dipende dall'uso (**WiFi e fotocamera** sono ciò che consuma di più); il livello della batteria in % è visibile in Impostazioni → Batteria. Uno spegnimento automatico dello schermo più breve (ad es. 1–2 minuti) fa risparmiare batteria — Impostazioni → Schermo → Sospensione.",
    body: "**Ricarica**: la porta USB-C è sotto la scocca posteriore. Svita le 2 viti in alto sul retro e solleva la scocca dall'alto. Va bene qualsiasi caricatore ≥5V/1A (PD non necessario). Il LED rosso sulla scheda si accende durante la ricarica e si spegne al 100%. La batteria è protetta dal sovraccarico (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Capacità (LiPo)" },
      { val: "~2", unit: "h", label: "Ricarica completa" },
      { val: "3.7", unit: "V", label: "Tensione nominale" },
      { val: "USB-C", label: "Connettore di ricarica" },
    ],
  },
  s6: {
    eyebrow: "06 · Aggiornamenti", title: "OTA — aggiornamenti del firmware.", accent: "aggiornamenti",
    step1Title: "Verifica la disponibilità",
    step1: (v) => `Impostazioni → Sistema → Aggiornamento → OK. La calcolatrice chiede al server se esiste una versione più recente della tua (mostrata come \`v${v}\`, ecc.).`,
    step2Title: "Installa",
    step2: "Se ce n'è una nuova, mostra l'elenco delle modifiche + il pulsante `OK = installa`. Scarica (~1 MB), scrive la partizione OTA e si riavvia. ~1 minuto. Non scollegare l'alimentazione durante l'aggiornamento.",
    note: "Gli aggiornamenti sono **gratuiti** e facoltativi. Il vecchio firmware continuerà a funzionare, ma le nuove funzioni (ad es. un LaTeX migliore) richiedono l'aggiornamento.",
    versionLabel: "/ VERSIONE ATTUALE SUL SERVER:",
    versionHint: "Controlla la tua versione in Impostazioni → Sistema → Aggiornamento (oppure Impostazioni → Informazioni → Info disposit.).",
  },
  s7: {
    eyebrow: "07 · Problemi", title: "Risoluzione dei problemi comuni.", accent: "problemi",
    problems: [
      { issue: "Lo schermo non si accende / resta nero", fix: "1) Controlla l'interruttore «F 5/4 CUT» sopra il tasto MC (deve essere spostato a destra). 2) Ricarica per 30+ minuti — la batteria potrebbe essere completamente scarica. 3) Se il LED di ricarica non si accende collegando l'USB-C — il cavo/la porta è danneggiato." },
      { issue: "Il WiFi non trova reti / elenco vuoto", fix: "Impostazioni → WiFi e account → Rete WiFi → OK Cerca. Se resta vuoto — la calcolatrice resetta automaticamente la radio prima della ricerca. Riprova dopo 5 secondi. Le reti a 5 GHz non sono supportate (ESP32 = solo 2,4 GHz)." },
      { issue: "AI Chat: 'AI error 400' o timeout", fix: "1) Controlla il WiFi (Impostazioni → WiFi e account → Stato account — deve mostrare 'Stato: COLLEGATO'). 2) L'account deve avere token IA — controlla e ricarica il saldo nel pannello, scheda AI. 3) Prova un esercizio più breve — il limite è di ~2000 caratteri." },
      { issue: "Alcuni tasti non rispondono", fix: "Impostazioni → Diagnostica → Test tastiera. Se il tasto si illumina quando lo premi — funziona (il problema è altrove). Se non si illumina — è un guasto fisico (saldatura fredda, cavo FFC). Scrivici tramite il modulo." },
      { issue: "Le note/verifiche non si sincronizzano", fix: "1) Il WiFi deve funzionare. 2) L'account deve essere collegato (Impostazioni → WiFi e account → Stato account = 'Stato: COLLEGATO'). 3) Controlla su kalkmate.pl/panel che siano presenti nell'account. 4) Se i dati sono troppi (>50 verifiche o >160 KB in totale) — la calcolatrice non scaricherà tutto." },
      { issue: "Il convertitore MT3608 ronza / lo schermo ha delle righe", fix: "È un problema hardware dei condensatori ceramici (piezoelettrici). Contattaci tramite il modulo — sostituiremo la scheda in garanzia." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Domande frequenti.", accent: "frequenti",
    faqs: POMOC_FAQS.it,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Cronologia del firmware.", accent: "firmware",
    intro: "Tutte le versioni rilasciate. Aggiornamento tramite Impostazioni → Sistema → Aggiornamento.",
  },
  s10: {
    eyebrow: "10 · Contatti", title: "Scrivici.", accent: "Scrivici",
    intro: "Rispondo entro 24 ore (di solito prima). Puoi anche scrivere direttamente a kontakt@kalkmate.pl — anche in inglese.",
    sentTitle: "/ INVIATO",
    sentBody: "Grazie per il messaggio. Ti risponderò il prima possibile all'email indicata.",
    sentAgain: "Invia un altro →",
    labelName: "Nome", labelEmail: "Email", labelSubject: "Oggetto", labelSubjectOptional: "facoltativo", labelMessage: "Messaggio",
    placeholderName: "Giulia Rossi", placeholderEmail: "tua@email.it", placeholderSubject: "es. Problema con il WiFi", placeholderMessage: "Descrivi il problema o fai una domanda...",
    errorLabel: "/ ERRORE", sending: "Invio in corso...", send: "Invia messaggio",
    errSend: "Impossibile inviare il messaggio", errNetwork: "Errore di rete",
  },
  footerTagline: "Calcolatrice con IA",
  footerTerms: "Termini e condizioni",
  footerPrivacy: "Informativa sulla privacy",
  footerCe: "Dichiarazione UE di conformità (CE)",
};
