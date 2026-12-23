// Słownik strony /pomoc — niemiecki.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const de: Dict = {
  metaTitle: "Hilfe und Bedienungsanleitung — KalkMate",
  metaDesc:
    "Bedienungsanleitung für den KalkMate-Taschenrechner: erste Inbetriebnahme, WLAN-Einrichtung, KI-Modus, Fehlerbehebung und Firmware-Verlauf.",
  navHome: "← Startseite",
  navPanel: "Panel",
  heroEyebrow: "[ hilfe ] · v3.0",
  heroTitleLine1: "Hilfe &",
  heroTitleAccent: "Dokumentation",
  heroDesc: (v) =>
    `Alles, was du zum Starten brauchst: Anleitung, Videos, FAQ und Kontakt zu uns. Inhalte aktualisiert für Firmware v${v}.`,
  sections: [
    { id: "start", label: "01 · Erste Inbetriebnahme" },
    { id: "klawiatura", label: "02 · Tastatur-Navigation" },
    { id: "ai", label: "03 · KI-Modus" },
    { id: "notatki", label: "04 · Notizen & Tests" },
    { id: "bateria", label: "05 · Akku & Laden" },
    { id: "ota", label: "06 · Updates (OTA)" },
    { id: "problemy", label: "07 · Fehlerbehebung" },
    { id: "faq", label: "08 · FAQ" },
    { id: "changelog", label: "09 · Firmware-Changelog" },
    { id: "kontakt", label: "10 · Kontakt" },
  ],
  s1: {
    eyebrow: "01 · Start", title: "Erste Inbetriebnahme.", accent: "Inbetriebnahme",
    videoLabel: "Video: Erste Inbetriebnahme",
    steps: [
      { title: "Aufladen", body: "Der USB-C-Anschluss liegt unter dem hinteren Gehäuse: Löse die 2 Schrauben oben auf der Rückseite und hebe das Gehäuse von oben an. Verbinde das mitgelieferte Kabel mit einem Ladegerät mit ≥5V/1A. Beim Laden leuchtet auf der Platine eine rote LED, eine volle Ladung dauert ~2h. Berühre innen nur den Anschluss." },
      { title: "Einschalten", body: "Schiebe den Schalter „F 5/4 CUT“ über der Taste MC nach rechts. Nach ~2s siehst du den KalkMate-Startbildschirm, danach den **Taschenrechner-Bildschirm** (Digitalanzeige)." },
      { title: "KI-Menü öffnen", body: "Gib auf der Tastatur den **Entsperrcode** ein (Standard `1111`) — nur Ziffern, ohne Rechenzeichen dazwischen. Der Bildschirm zeigt kurz „AI\" und öffnet das Hauptmenü. Erst jetzt sind Einstellungen und weitere Funktionen verfügbar." },
      { title: "WLAN einrichten", body: "Einstellungen → WLAN & Konto → WLAN-Netz → Netzwerk aus der Liste wählen → Passwort eingeben (Bildschirmtastatur). Erforderlich für KI, Notizen-Sync und OTA-Updates." },
      { title: "Konto verknüpfen", body: "Erstelle ein Konto auf kalkmate.pl (E-Mail bestätigen). Auf dem Rechner: Einstellungen → WLAN & Konto → Geräte-ID + QR — registriert sich beim Server und zeigt einen QR-Code zum Scannen. Bestätige die Verknüpfung im kalkmate.pl-Panel. Ohne das läuft der Rechner im Offline-Modus." },
    ],
  },
  s2: {
    eyebrow: "02 · Tastatur", title: "Navigation mit der Tastatur.", accent: "Tastatur",
    intro: "Die Tastatur hat 27 Tasten im 5×6-Layout. In Menüs/Einstellungen navigierst du mit dem **Nummernblock**:",
    note: "Im **Taschenrechner-Modus** funktionieren Zifferntasten/Rechenzeichen normal (5 = fünf, 4 = vier usw.). Der Nummernblock dient nur in Menüs und Einstellungen der Navigation.",
    videoLabel: "Navigation der KI-Bildschirmtastatur",
    legend: { nav: "NAVIGATION", panic: "PANIC", standard: "STANDARD" },
    keyRows: [
      { key: "8", desc: "Hoch" },
      { key: "2", desc: "Runter" },
      { key: "4", desc: "Links" },
      { key: "6", desc: "Rechts" },
      { key: "5", desc: "OK / Bestätigen", accent: true },
      { key: "C/CE", desc: "Zurück / Abbrechen" },
      { key: "MU", desc: "PANIC — sofort zurück zum Taschenrechner-Modus", accent: true },
      { key: "▶", desc: "Im Taschenrechner-Modus: Rückschritt" },
    ],
  },
  s3: {
    eyebrow: "03 · KI-Modus", title: "Aufgaben lösen.", accent: "lösen",
    intro: "KalkMate sendet deine Aufgabe an die KI (Gemini-Modell über unseren Server) und liefert eine Schritt-für-Schritt-Lösung. Funktioniert für **Mathe, Physik, Chemie, Biologie**.",
    steps: [
      { title: "KI-Code eingeben", body: "Gib im Taschenrechner-Modus die 4 Ziffern ein (Standard `1111`) ohne Rechenzeichen dazwischen. Das KI-Menü öffnet sich." },
      { title: "Modus wählen", body: "**Foto** — richte die Kamera auf die Aufgabe. Live-Vorschau auf dem Bildschirm (Schärfeanzeige rechts), drücke `5 (OK)`, um das Foto aufzunehmen und an die KI zu senden.\n\n**Text** — Bildschirm-QWERTZ-Tastatur: 8/4/6/2 = navigieren, 5 = Zeichen wählen, mit der AUFGABE-Taste bestätigen (max. 2000 Zeichen).\n\n**Verlauf** — vorherige Lösungen durchsehen (offline). Die Taste → (rechts) öffnet die Frage zum Bearbeiten und erneuten Senden an die KI." },
      { title: "Lösungsdetail", body: "Unter Einstellungen → Aufgaben lösen → Lösungsmodus wählst du:", list: ["**Ausführlich** — Schritt für Schritt mit Erklärungen", "**Berechnungen** — nur Formeln + Rechenschritte", "**Ergebnis** — nur die Endantwort"] },
      { title: "Antwort lesen", body: "Mit 8 / 2 (hoch/runter) scrollst du lange Antworten. C/CE geht zurück zum Menü. Jede Antwort wird automatisch im Verlauf gespeichert." },
    ],
  },
  s4: {
    eyebrow: "04 · Speicher", title: "Notizen und Tests.", accent: "Tests",
    intro: "KalkMate speichert bis zu **50 Notizen (60 KB)** und **50 Tests (160 KB)** offline — du liest sie auch ohne WLAN. Bearbeitet werden sie auf kalkmate.pl/panel.",
    steps: [
      { title: "Auf der Webseite hinzufügen", body: "Gehe zu kalkmate.pl/panel → Tab Notizen / Tests → Inhalt hinzufügen (bis 4000 Zeichen pro Notiz, 30.000 pro Test). LaTeX und Markdown werden unterstützt." },
      { title: "Mit dem Rechner synchronisieren", body: "Auf dem Rechner: Menü → Notizen → Pfeil nach unten klicken (Sync). Erfordert WLAN. Lädt alles vom Konto herunter." },
      { title: "Offline lesen", body: "Nach dem Sync liegen sie im Flash-Speicher des Rechners — überall lesbar. LaTeX wird automatisch in ASCII für das OLED-Display umgewandelt (∞ als Bitmap, Brüche als `(a)/(b)` usw.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Akku", title: "Laden und Akku.", accent: "Laden",
    note: "Die Laufzeit hängt von der Nutzung ab (am meisten Strom verbrauchen **WLAN und Kamera**); den Akkustand in % siehst du unter Einstellungen → Akku. Ein kürzerer Auto-Sleep des Bildschirms (z. B. 1–2 Minuten) spart ebenfalls Akku — Einstellungen → Anzeige → Auto-Ruhe.",
    body: "**Laden**: Der USB-C-Anschluss liegt unter dem hinteren Gehäuse. Löse die 2 Schrauben oben auf der Rückseite und hebe das Gehäuse von oben an. Jedes Ladegerät mit ≥5V/1A funktioniert (PD nicht erforderlich). Die rote LED auf der Platine leuchtet beim Laden und erlischt bei 100%. Der Akku ist vor Überladung geschützt (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Kapazität (LiPo)" },
      { val: "~2", unit: "h", label: "Volle Ladung" },
      { val: "3.7", unit: "V", label: "Nennspannung" },
      { val: "USB-C", label: "Ladeanschluss" },
    ],
  },
  s6: {
    eyebrow: "06 · Updates", title: "OTA — Firmware-Updates.", accent: "Updates",
    step1Title: "Verfügbarkeit prüfen",
    step1: (v) => `Einstellungen → System → Software-Update → OK. Der Rechner fragt den Server, ob es eine neuere Version als deine aktuelle gibt (angezeigt als \`v${v}\` usw.).`,
    step2Title: "Installieren",
    step2: "Falls es eine neue Version gibt — werden die Änderungen angezeigt + ein Installieren-Button. Lädt (~1 MB) herunter, flasht die OTA-Partition, startet neu. ~1 Minute. Trenne während des Updates nicht die Stromversorgung.",
    note: "Updates sind **kostenlos** und freiwillig. Alte Firmware funktioniert weiterhin, aber neue Funktionen (z. B. besseres LaTeX) erfordern das Update.",
    versionLabel: "/ AKTUELLE SERVER-VERSION:",
    versionHint: "Prüfe deine Version unter Einstellungen → System → Software-Update (oder Einstellungen → Informationen → Geräteinfo)",
  },
  s7: {
    eyebrow: "07 · Probleme", title: "Häufige Probleme lösen.", accent: "Probleme",
    problems: [
      { issue: "Bildschirm geht nicht an / bleibt schwarz", fix: "1) Schalter „F 5/4 CUT“ über der Taste MC prüfen (sollte nach rechts geschoben sein). 2) 30+ Minuten laden — der Akku könnte leer sein. 3) Leuchtet die Lade-LED beim Anschließen von USB-C nicht — Kabel/Anschluss defekt." },
      { issue: "WLAN findet keine Netzwerke / leere Liste", fix: "Einstellungen → WLAN & Konto → WLAN-Netz → Scannen. Bleibt es leer — der Rechner setzt das Funkmodul vor dem Scan automatisch zurück. Nach 5 Sekunden erneut versuchen. Manche 5-GHz-Netzwerke werden nicht unterstützt (ESP32 = nur 2,4 GHz)." },
      { issue: "KI-Chat: „AI error 400\" oder Timeout", fix: "1) WLAN prüfen (Einstellungen → WLAN & Konto → Kontostatus — sollte „Verbunden\" zeigen). 2) Das Konto braucht KI-Tokens — Guthaben prüfen und aufladen im Panel, Tab AI. 3) Kürzere Aufgabe versuchen — Limit ~2000 Zeichen." },
      { issue: "Manche Tasten reagieren nicht", fix: "Einstellungen → Diagnose → Tastaturtest. Leuchtet die Taste beim Drücken — funktioniert sie einwandfrei (Problem liegt anderswo). Leuchtet sie nicht — physisches Problem (kalte Lötstelle, FFC-Kabel). Melde dich über das Formular." },
      { issue: "Notizen/Tests synchronisieren nicht", fix: "1) WLAN muss funktionieren. 2) Das Konto muss verknüpft sein (Einstellungen → WLAN & Konto → Kontostatus = „Verbunden\"). 3) Prüfe auf kalkmate.pl/panel, ob sie im Konto vorhanden sind. 4) Bei zu vielen Daten (>50 Tests oder insgesamt >160 KB) lädt der Rechner nicht alles herunter." },
      { issue: "MT3608-Boost-Wandler summt / Bildschirm hat Streifen", fix: "Das ist ein Hardware-Problem mit den keramischen (piezoelektrischen) Kondensatoren. Melde dich über das Formular — wir tauschen die Platine im Rahmen der Garantie aus." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Häufig gestellte Fragen.", accent: "Fragen",
    faqs: POMOC_FAQS.de,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Firmware-Verlauf.", accent: "Verlauf",
    intro: "Alle veröffentlichten Versionen. Update über Einstellungen → System → Software-Update.",
  },
  s10: {
    eyebrow: "10 · Kontakt", title: "Schreib uns.", accent: "uns",
    intro: "Ich antworte innerhalb von 24h (meist schneller). Du kannst auch direkt an kontakt@kalkmate.pl schreiben.",
    sentTitle: "/ GESENDET",
    sentBody: "Danke für deine Nachricht. Ich melde mich so schnell wie möglich an die angegebene E-Mail-Adresse.",
    sentAgain: "Weitere senden →",
    labelName: "Name", labelEmail: "E-Mail", labelSubject: "Betreff", labelSubjectOptional: "optional", labelMessage: "Nachricht",
    placeholderName: "Max Mustermann", placeholderEmail: "deine@email.de", placeholderSubject: "z. B. WLAN-Problem", placeholderMessage: "Beschreibe das Problem oder stelle deine Frage...",
    errorLabel: "/ FEHLER", sending: "Wird gesendet...", send: "Nachricht senden",
    errSend: "Nachricht konnte nicht gesendet werden", errNetwork: "Netzwerkfehler",
  },
  footerTagline: "KI-Taschenrechner",
  footerTerms: "AGB",
  footerPrivacy: "Datenschutzerklärung",
  footerCe: "CE-Konformitätserklärung",
};
