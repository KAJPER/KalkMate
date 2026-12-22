import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie niemieckie pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Datenschutzerklärung: DSGVO und Cookies | KalkMate",
  metaDescription:
    "Wie KalkMate Ihre Daten schützt: was wir erheben und wozu, wie lange wir sie speichern, Statistik ohne Cookies, Microsoft Clarity, Newsletter, der KI-Chat sowie Ihre Rechte nach der DSGVO.",
  badge: "DSGVO · konform mit EU 2016/679",
  dateLabel: "Aktualisierung · 2026-12-22",
  eyebrow: "[ datenschutz ] · 14 Abschnitte",
  h1: "Datenschutz-",
  h1Accent: "erklärung",
  intro: "Welche Daten wir erheben, warum wir sie verarbeiten, wer Zugriff darauf hat und wie Sie Ihre Rechte wahrnehmen können. Gemäß DSGVO.",
  bindingNote: (
    <>
      Dies ist eine Übersetzung, die zu Ihrer Information bereitgestellt wird. Rechtlich verbindlich ist die
      polnische Fassung — bei Abweichungen hat die <A href="/polityka-prywatnosci">polnische Fassung</A> Vorrang.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Allgemeine Bestimmungen", title: "Allgemeine", accent: "Bestimmungen",
      body: (
        <>
          <P>
            Diese Datenschutzerklärung legt die Grundsätze der Verarbeitung und des Schutzes personenbezogener Daten
            der Nutzer des Dienstes KalkMate.pl (nachfolgend: „Dienst“) fest, einschließlich des Onlineshops, des
            Kundenbereichs, des Chat-Assistenten, des Blogs und der über den KalkMate-Rechner verfügbaren Dienste
            (zusammen: „Dienste“).
          </P>
          <Gap>
            <P>
              Der Verantwortliche legt besonderen Wert auf die Achtung der Privatsphäre der Nutzer
              sowie die Sicherheit ihrer personenbezogenen Daten. Personenbezogene Daten werden gemäß der
              Verordnung (EU) 2016/679 des Europäischen Parlaments und des Rates vom 27. April 2016
              (DSGVO) sowie den Vorschriften des polnischen Rechts verarbeitet, einschließlich des Gesetzes über
              elektronische Kommunikation vom 12. Juli 2024 (hinsichtlich Cookies und elektronischer Werbung).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Verantwortliche Stelle", title: "Verantwortliche", accent: "Stelle",
      body: (
        <>
          <P>
            Verantwortlicher für die über den Dienst erhobenen personenbezogenen Daten ist <B>Kacper Popko</B>,
            der ein Gewerbe unter der Firma <B>KAJPA Kacper Popko</B> betreibt (nachfolgend: „Verantwortlicher“):
          </P>
          <CompanyBox
            rows={[
              { label: "Steuernummer (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Geschäftssitz", value: "ul. Zastawie I 37, 16-070 Choroszcz, Polen" },
              { label: "Kurzbezeichnung", value: "KAJPA", mono: true },
              { label: "E-Mail", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Telefon", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              Der Verantwortliche hat keinen Datenschutzbeauftragten benannt. In Angelegenheiten der Verarbeitung
              personenbezogener Daten ist der Verantwortliche erreichbar über:
            </P>
          </Gap>
          <UL>
            <li>E-Mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>telefonisch: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>das auf der Website verfügbare Kontaktformular.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Umfang der erhobenen Daten", title: "Umfang", accent: "der Daten",
      body: (
        <>
          <P>
            Wir verarbeiten die nachstehend beschriebenen Datenkategorien. Zwecke, Rechtsgrundlagen und Speicherfristen
            sind in den Abschnitten 4 und 5 zusammengefasst, die Empfänger in Abschnitt 6.
          </P>

          <SubH>3.1. Von Ihnen angegebene Daten (Bestellung, Konto, Kontakt)</SubH>
          <UL>
            <li>Vor- und Nachname, E-Mail-Adresse, Telefonnummer,</li>
            <li>die Adresse der InPost-Abholstelle (Paketautomat Paczkomat) oder — bei Versand ins Ausland — die Lieferadresse (Straße, Postleitzahl, Ort, Land),</li>
            <li>Personalisierung Ihres Geräts: der von Ihnen gewählte KI-Freischaltcode und der auf das Geräteetikett gedruckte Vorname oder Nickname,</li>
            <li>ein in der Bestellung verwendeter Rabatt- oder Partnercode,</li>
            <li>
              bei der Kontoerstellung: E-Mail-Adresse, Passwort (wir speichern nur seinen bcrypt-Hash), optional Ihr Name;
              bei der Anmeldung mit Google — die von Google übermittelte E-Mail-Adresse, Name und Profilbild,
            </li>
            <li>im Konto gespeicherte Inhalte: mit dem Rechner synchronisierte Notizen und Tests, Unterhaltungen im AI Chat im Kundenbereich (einschließlich angehängter Bilder), das gewählte KI-Modell und die Sprache,</li>
            <li>der Inhalt Ihrer Korrespondenz mit uns (E-Mail, Kontaktformular, Reklamation).</li>
          </UL>

          <SubH>3.2. Besuchsstatistik (ohne Cookies)</SubH>
          <P>Beim Aufruf einer Seite sendet Ihr Browser eine kurze Nachricht an unseren Server. Wir speichern:</P>
          <UL>
            <li>einen Hash Ihrer IP-Adresse — 16 Zeichen eines SHA-256-Hashes mit geheimem Schlüssel; die IP-Adresse selbst wird nicht gespeichert,</li>
            <li>Browserinformationen (User-Agent), die Adresse der besuchten Seite (ohne Parameter mit Tokens oder Zahlungsdaten) und die Domain,</li>
            <li>
              bei der ersten Seite eines Besuchs: die verweisende Seite (Referrer), Kampagnenparameter aus der Adresse
              (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) und ob die Adresse eine Werbeklick-Kennung
              enthielt (z. B. <Mono>gclid</Mono>, <Mono>fbclid</Mono> — den Wert selbst speichern wir nicht); daraus ermitteln wir die
              Besuchsquelle (Suchmaschine, Werbung, soziale Medien, E-Mail, KI-Chat, Empfehlungslink, direkter Aufruf).
            </li>
          </UL>
          <P>
            Dieser Mechanismus speichert oder liest nichts auf Ihrem Gerät. Sendet Ihr Browser das Signal „Do Not Track“,
            werden Besuche nicht erfasst. Der IP-Hash ist ein pseudonymisiertes Datum — wir behandeln ihn als
            personenbezogenes Datum. Wir speichern diese Daten 180 Tage.
          </P>

          <SubH>3.3. Anonyme Kaufanalyse</SubH>
          <P>
            Um zu verstehen, an welchem Schritt Kunden den Kauf abbrechen, zählen wir anonyme Ereignisse: Aufruf der
            Startseite, Anzeige des Kaufbereichs, Scrolltiefe (25/50/75/100 %), angesehene Abschnitte, Klicks auf markierte
            Schaltflächen, geöffnete FAQ-Fragen, Öffnen und Absenden des Bestellformulars, Änderung von Menge oder Land, das
            Ergebnis der Prüfung eines Rabattcodes (ohne den Code selbst), die Art eines Formularfehlers, das Schließen des
            Bestellfensters, den Beginn einer Zahlung und das Ergebnis der Rückkehr vom Zahlungsportal (bezahlt / ausstehend / Fehler). Zu jedem Ereignis speichern wir nur: Sprache der Seite, Gerätetyp
            (Telefon/Computer), das im Formular gewählte Lieferland, den Zahlungsanbieter, die ungefähre Zeit seit dem Laden
            der Seite, den Besuchskanal, den Kampagnennamen und das Kampagnenmedium (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            Wir speichern keine IP-Adressen, keinen User-Agent, keine Kennung einer Person, eines Geräts oder einer Sitzung,
            keine Formulardaten und keine Cookies — Ereignisse einer Person lassen sich nicht miteinander verknüpfen. Diese
            Daten ermöglichen keine Identifizierung, daher werden sie unabhängig von Ihrer Wahl im Cookie-Banner erhoben. Sie
            werden nach 395 Tagen (13 Monaten) automatisch gelöscht.
          </P>

          <SubH>3.4. Herkunft der Bestellung</SubH>
          <P>
            Bei einer Bestellung speichern wir, wie Sie zu uns gefunden haben — den ersten und letzten Besuch (Kanal, Quelle,
            Medium, Kampagne, erste besuchte Seite, Datum). Haben Sie in Analyse-Cookies eingewilligt, merkt sich Ihr Browser
            diese Angaben (Schlüssel <Mono>km-attr</Mono>, bis zu 90 Tage) und übermittelt sie mit der Bestellung. Ohne diese
            Einwilligung wird nichts auf Ihrem Gerät gespeichert, und wir ermitteln die Quelle durch Abgleich des IP-Hashes der
            Bestellung mit der Besuchsstatistik der letzten 30 Tage (Punkt 3.2). Die Herkunft speichern wir zusammen mit den
            Bestelldaten und nutzen sie nur zur Bewertung der Vertriebskanäle und zur Abrechnung des Partnerprogramms — nicht für
            Werbung oder Profiling.
          </P>

          <SubH>3.5. Transaktionsdaten</SubH>
          <UL>
            <li>Bestellhistorie, Bearbeitungsstatus, Sendungsnummern und Sendungsstatus,</li>
            <li>
              Zahlungsdaten — verarbeitet durch Przelewy24 (BLIK, Überweisung, Karte) und Stripe (Karten und weitere im
              Zahlungsformular angezeigte Methoden, z. B. Klarna — bei Auslandsbestellungen und KI-Token-Paketen); vollständige
              Kartennummern erhalten und speichern wir nicht,
            </li>
            <li>Rechnungen und Kassenbelege,</li>
            <li>Informationen über Guthaben, Käufe und Aktivierungen von KI-Tokens (einschließlich aktivierter Lizenzcodes aus der Verpackung).</li>
          </UL>
          <P>
            Nach einem erfolgreichen Kauf kann ein Fenster „Google Kundenrezensionen“ erscheinen, in dem Sie gefragt werden, ob
            Sie von Google eine Umfrage zu Ihrem Kauf erhalten möchten. Um es anzuzeigen, übergeben wir dem Google-Skript Ihre
            E-Mail-Adresse, die Bestellnummer, das Lieferland und das voraussichtliche Lieferdatum. Google sendet die Umfrage nur,
            wenn Sie in diesem Fenster zustimmen; ab dann verarbeitet Google die Daten als eigenständiger Verantwortlicher gemäß
            der <A href="https://policies.google.com/privacy">Datenschutzerklärung von Google</A>.
          </P>

          <SubH>3.6. Chat mit dem KI-Assistenten auf der Website</SubH>
          <P>Wenn Sie im Chatfenster auf der Website ein Gespräch beginnen (AGB §8), verarbeiten wir:</P>
          <UL>
            <li>die beim Start des Gesprächs angegebene E-Mail-Adresse,</li>
            <li>den Inhalt Ihrer Nachrichten und der Antworten des Assistenten, mit Datum und Uhrzeit,</li>
            <li>die Adresse der Unterseite, von der die Nachricht gesendet wurde, die Sprache der Seite und Informationen über den Browser (User-Agent),</li>
            <li>
              <B>nur wenn Sie in Analyse-Cookies eingewilligt haben</B>: den Verlauf
              Ihres Besuchs auf der Website (besuchte Unterseiten und angesehene Abschnitte, mit Uhrzeit) sowie eine
              Gesprächskennung, die der Sitzungsaufzeichnung in Microsoft Clarity hinzugefügt wird — so können wir sehen,
              wonach Sie gesucht haben, und Ihnen besser antworten. Ohne diese Einwilligung wird der Besuchsverlauf nicht erfasst.
            </li>
          </UL>
          <P>
            Die Bestätigung „Ich bin kein Roboter“ führt eine Berechnung in Ihrem Browser durch — sie nutzt keine Dienste
            externer Unternehmen und speichert keine Cookies. Das Gespräch (ohne Ihre E-Mail-Adresse) wird an den Anbieter des
            KI-Modells — Anthropic (Claude), ersatzweise OpenRouter (siehe Abschnitt 6) — ausschließlich zur Generierung einer
            Antwort übermittelt.
          </P>

          <SubH>3.7. Aufgabenfotos und Lösungen aus dem KalkMate-Rechner</SubH>
          <P>
            Wenn Sie eine Aufgabe mit einem KalkMate-Rechner lösen, der mit Ihrem Konto verknüpft ist, sendet
            der Rechner ein mit der eingebauten Kamera aufgenommenes Foto der Aufgabe (JPEG-Datei) oder den über
            die Tastatur eingegebenen Aufgabentext an unseren Server. Dabei verarbeiten wir:
          </P>
          <UL>
            <li>das Foto der Aufgabe bzw. den eingegebenen Aufgabentext sowie die generierte Lösung, mit Datum und Uhrzeit,</li>
            <li>die beim Lösen verwendeten Einstellungen des Rechners (Antwortsprache, Detailgrad),</li>
            <li>die Zuordnung zu Ihrem Konto — Foto und Lösung werden dem Konto zugeordnet, mit dem der Rechner beim Senden der Aufgabe verknüpft war,</li>
            <li>die Kennung des Rechners (Device ID), seine Firmware-Version, die letzte IP-Adresse, von der aus sich der Rechner mit dem Server verbunden hat, sowie ein technisches Ereignisprotokoll des Geräts (z. B. Neustarts, WLAN-Fehler; nur die neuesten Einträge werden aufbewahrt).</li>
          </UL>
          <P>
            Das Foto dient der Lösung der Aufgabe, kann aber zufällig personenbezogene Daten enthalten — z. B. Ihre
            Handschrift, einen Namen auf einem Arbeitsblatt oder Daten anderer Personen. <B>Bitte fotografieren Sie nur die
            Aufgabe selbst</B> — ohne Namen, Unterschriften, Dokumente und andere personenbezogene Daten.
          </P>
          <P>
            Das Foto (bzw. den Aufgabentext) übermitteln wir über OpenRouter, Inc. (USA) an den Anbieter des KI-Modells —
            standardmäßig Google (Gemini) oder, falls im Kundenbereich ein anderes Modell gewählt wurde, an dessen Anbieter
            (siehe Abschnitte 6 und 7) — ausschließlich zur Generierung der Lösung. Ihre E-Mail-Adresse, Ihr Name und die Kennung
            des Rechners werden der Anfrage nicht beigefügt. Dies erfolgt im Rahmen des von Ihnen angeforderten Dienstes
            (Art. 6 Abs. 1 lit. b DSGVO). Wir verwenden Aufgabenfotos und Lösungen nicht zum Training von KI-Modellen.
          </P>
          <P>
            Die Fotos speichern wir auf unserem Server. Sie können sie zusammen mit dem Aufgabenverlauf im Kundenbereich
            ansehen; befugte Personen auf Seiten des Verantwortlichen können sie im Administrationsbereich ansehen — nur zur
            Fehlerdiagnose, Bearbeitung Ihrer Anfragen und Missbrauchsverhinderung (berechtigtes Interesse, Art. 6 Abs. 1 lit. f
            DSGVO). Fotos werden 180 Tage nach der Aufnahme automatisch gelöscht, früher — mit der Löschung des Kontos. Den
            Verlauf der Aufgaben und Lösungen speichern wir für die Dauer des Kontos und löschen ihn mit diesem. Eine frühere
            Löschung können Sie unter <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> verlangen.
          </P>
          <P>
            Ein Rechner kann höchstens einmal in 30 Tagen auf ein anderes Konto übertragen werden. Um dies durchzusetzen und die Umgehung von Limits zu verhindern, speichern wir beim Rechner die Kennung des zuletzt verknüpften Kontos und das Datum des letzten Kontowechsels — auch nach dem Entkoppeln des Rechners (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Die Kennung löschen wir automatisch 30 Tage nach dem Entkoppeln, das Datum 30 Tage nach dem Kontowechsel. Löschen Sie Ihr Konto, wird die Kennung sofort entfernt und bis zum Ende dieser Frist bleibt nur das Datum. Sie können dieser Verarbeitung widersprechen — schreiben Sie an{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Fernhilfe am Rechner</SubH>
          <P>
            Wenn Sie am Rechner selbst den Modus „Fernhilfe“ einschalten (Einstellungen → WLAN und Konto), übertragen wir für die
            Dauer der Sitzung eine Live-Ansicht des Rechnerbildschirms in den Administrationsbereich, und ein Support-Mitarbeiter
            kann Tasten fernsteuern. Während der gesamten Sitzung ist eine Markierung in der Bildschirmecke sichtbar; die Sitzung
            läuft automatisch ab. Die Bildschirmansicht wird nicht archiviert — jedes neue Bild ersetzt das vorherige.
          </P>

          <SubH>3.9. Newsletter und Werbeeinwilligung</SubH>
          <P>
            Den Newsletter (Neuigkeiten, Aktionen und Gutscheine) senden wir nur an Personen, die die freiwillige Einwilligung
            angekreuzt haben — bei der Registrierung, im Bestellformular oder im Kundenbereich. Als Nachweis der Einwilligung
            speichern wir: E-Mail-Adresse, Datum, Ort der Einwilligung, Wortlaut der Einwilligung und IP-Adresse (bei
            Gastbestellungen ohne Konto ohne IP-Adresse). Beim Versand verwenden wir außerdem Ihren Namen und Ihre Sprache;
            Links im Newsletter enthalten eine Kampagnenkennung (<Mono>utm_source=newsletter</Mono>), damit wir die Gesamtzahl der
            Besuche aus einer Ausgabe sehen. Das Öffnen von E-Mails verfolgen wir nicht.
          </P>
          <P>
            Sie können sich auch über ein Formular auf der Website für den Newsletter anmelden (z. B. mit dem Angebot des kostenlosen
            PDF „30 Matura-Aufgaben“). Eine solche Anmeldung bestätigen Sie über einen Link an die angegebene Adresse (bis zur
            Bestätigung speichern wir Adresse, Sprache, Anmeldequelle und IP-Adresse — ohne Bestätigung etwa 7 Tage); die
            Einwilligung wird erst nach der Bestätigung gespeichert. Das Material erhalten Sie nach der Bestätigung; eine Abmeldung
            nimmt Ihnen die heruntergeladene Datei nicht weg.
          </P>
          <P>
            Im Rahmen der Werbeeinwilligung senden wir auch automatische Nachrichten: eine Willkommensserie (bis zu drei Nachrichten
            innerhalb von etwa 7 Tagen nach der Anmeldung), saisonale Kampagnen (z. B. vor der Matura oder zum Schuljahresbeginn),
            eine Einladung zu „Freunde werben“ und Nachrichten mit persönlichen Rabattcodes. Ein persönlicher Code wird in unserer
            Datenbank zusammen mit der E-Mail-Adresse gespeichert, an die er gebunden ist (er funktioniert nur bei einer Bestellung
            mit dieser Adresse), sowie mit Ablaufdatum und der Nachricht, aus der er stammt. Links in diesen Nachrichten enthalten
            eine Kennung des Nachrichtentyps (<Mono>utm_source=email&amp;utm_medium=flow</Mono>), damit wir die Gesamtzahl der Besuche
            und Bestellungen aus einer Nachricht sehen.
          </P>
          <P>
            Sie können die Einwilligung jederzeit widerrufen — über den Link „Abmelden“ in jeder Nachricht oder im Kundenbereich.
            Ohne Einwilligung senden wir nur Servicenachrichten (Punkt 3.15), ohne Werbeinhalte.
          </P>

          <SubH>3.10. Zahlungserinnerungen</SubH>
          <UL>
            <li>
              <B>Bestellungen mit BLIK oder Überweisung (Przelewy24)</B>, die unbezahlt bleiben, erhalten eine E-Mail-Erinnerung mit
              einem Link zum Abschließen der Zahlung (einige Stunden nach der Bestellung). Unbezahlte Bestellungen werden nach
              30 Tagen automatisch storniert.
            </li>
            <li>
              <B>Kartenzahlungen (Stripe)</B> — wenn Sie eine Zahlung beginnen und nicht abschließen, speichern wir E-Mail-Adresse,
              Name, Sprache, Land, Betrag und Warenkorbübersicht und senden <B>eine</B> Erinnerung (2–48 Stunden später, höchstens
              eine pro 7 Tage). Ohne aktive Werbeeinwilligung (Punkt 3.9) enthält die Erinnerung keine Rabatte oder Werbung
              (Grundlage: berechtigtes Interesse). Mit Einwilligung kann sie einen persönlichen 5-%-Code enthalten — 4 Tage gültig,
              einmalig, an Ihre E-Mail-Adresse gebunden (höchstens ein solcher Code in 30 Tagen) — und, falls der Code ungenutzt
              bleibt, eine Nachricht kurz vor seinem Ablauf (Grundlage: Einwilligung). Die Nachricht enthält einen Link „Abmelden“; die Abmeldung speichern wir
              (nur die E-Mail-Adresse), damit wir Sie nie wieder erinnern. Einträge zu abgebrochenen Zahlungen löschen wir nach 30 Tagen.
            </li>
          </UL>

          <SubH>3.11. Bewertungsanfragen und Veröffentlichung von Bewertungen</SubH>
          <P>
            5–14 Tage nach Zustellung einer bezahlten Bestellung können wir eine Bewertungsanfrage senden (höchstens einmal alle
            60 Tage pro Adresse; Adressen, die sich vom Newsletter abgemeldet haben, fragen wir nicht). Wenn Sie eine Bewertung
            abgeben, speichern wir Bewertung, Text, Signatur (z. B. „Anna M.“), Sprache und Datum. Wir veröffentlichen die
            Bewertung auf der Website (mit Signatur, Bewertung und Datum) nur mit der im Bewertungsformular angekreuzten
            Einwilligung und nach Prüfung, dass sie den AGB entspricht. Über das Formular im Shop können nur Personen bewerten,
            die das Produkt gekauft und erhalten haben (Link aus der Bestellung). Wir veröffentlichen außerdem frühere
            Kundenbewertungen, die vor dem Start des Shops gesammelt wurden (Bewertungsformular, Allegro) — mit Vorname und
            Initiale des Nachnamens, Ort, Bewertung und Datum, nur mit Einwilligung ihrer Verfasser (AGB §11).
          </P>

          <SubH>3.12. Partnerprogramm</SubH>
          <P>
            Wenn Sie am Partnerprogramm teilnehmen (AGB §9), verarbeiten wir Ihren Partnercode, mit Ihrem Code aufgegebene
            Bestellungen (ohne Daten der Käufer — Sie sehen nur Anzahl und Wert), Provisionen und — bei Auszahlungen — den Namen
            des Kontoinhabers, die Kontonummer (IBAN) und für die steuerliche Abrechnung erforderliche Daten. Einen Partnercode
            aus einem Empfehlungslink (<Mono>?ref=</Mono>) merkt sich Ihr Browser bis zu 30 Tage, damit der Rabatt bei der Bestellung
            greift (Abschnitt 9).
          </P>

          <SubH>3.13. Korrespondenz und Kundenservice</SubH>
          <P>
            Nachrichten an <Mono>kontakt@kalkmate.pl</Mono> oder über das Kontaktformular werden in unserem Postfach gespeichert. Um
            schneller zu antworten, können wir mit einem KI-Modell (Anthropic — Claude, ersatzweise OpenRouter) einen <B>Entwurf</B>{" "}
            der Antwort erstellen und ihm dazu die Nachricht und die für die Antwort erforderlichen Daten Ihrer Bestellungen
            übermitteln. Den Entwurf liest, bearbeitet und versendet immer ein Mensch — die KI versendet keine Nachrichten
            selbstständig und trifft keine Entscheidungen in Ihrer Angelegenheit.
          </P>

          <SubH>3.14. Auslandsversand und Zoll</SubH>
          <P>
            Beim Versand ins Ausland übermitteln wir dem Versanddienstleister (siehe Abschnitt 6) Name, Lieferadresse, Telefon und
            E-Mail des Empfängers. Beim Versand außerhalb der Europäischen Union erhalten der Versanddienstleister und die
            Zollbehörden des Ziellandes zusätzlich Zolldokumente (Beschreibung und Wert der Ware, Empfängerdaten) — dies ist zur
            Vertragserfüllung erforderlich.
          </P>

          <SubH>3.15. Automatische Nachrichten und Versandprotokoll</SubH>
          <P>
            Manche Nachrichten senden wir automatisch, wenn ein bestimmtes Ereignis eintritt. <B>Servicenachrichten</B> (ohne
            Werbung, zur Vertragserfüllung oder auf Grundlage unseres berechtigten Interesses an der Kundenbetreuung): Hinweis, dass
            das Paket vorbereitet (verpackt) und versandt wurde, Tipps zur Einrichtung und Nutzung des Rechners nach der Zustellung,
            Hinweis auf ein niedriges KI-Token-Guthaben im Konto (höchstens einmal in 30 Tagen), Nachrichten zu einer Geschenkkarte
            und zu einer Prämie aus „Freunde werben“ sowie Nachrichten für Partner des Partnerprogramms (Verkaufsübersichten,
            Erinnerung an ein auszahlbares Guthaben — Übersichten lassen sich im Kundenbereich abschalten).{" "}
            <B>Werbenachrichten</B> (Willkommensserie, saisonale Kampagnen, Einladung zu „Freunde werben“, persönliche
            Rabattcodes) senden wir nur mit aktiver Einwilligung (Punkt 3.9).
          </P>
          <P>
            Jeder Versand wird protokolliert: E-Mail-Adresse, Nachrichtentyp, Ereigniskennung (z. B. Bestellnummer), Sprache, Status
            und Datum. Das Protokoll verhindert doppelte Nachrichten, dient dem Nachweis, dass eine Werbenachricht mit gültiger
            Einwilligung gesendet wurde, und der Zählung der Versände. Das Öffnen von E-Mails verfolgen wir nicht (keine
            Tracking-Pixel).
          </P>

          <SubH>3.16. Benachrichtigung bei Verfügbarkeit</SubH>
          <P>
            Wenn Sie sich über das Formular „Benachrichtigen, wenn verfügbar“ eintragen, speichern wir E-Mail-Adresse, Produkt,
            Sprache und Datum nur, um eine Nachricht zu senden, sobald das Produkt wieder erhältlich ist (Grundlage: Art. 6 Abs. 1
            lit. b DSGVO — Leistung auf Ihren Wunsch). Der Eintrag ist keine Einwilligung in den Newsletter. Die Adresse löschen wir
            nach dem Versand der Benachrichtigung, spätestens 180 Tage nach dem Eintrag; auf Wunsch früher.
          </P>

          <SubH>3.17. Geschenkkarten</SubH>
          <P>
            Beim Kauf einer Geschenkkarte verarbeiten wir Name und E-Mail-Adresse des Käufers, Name und E-Mail-Adresse des
            Beschenkten, die Widmung, den Kartenwert, das gewählte Versanddatum, Zahlungsdaten und den Kartencode. Die Adresse des
            Beschenkten nutzen wir nur, um ihm die Karte am gewählten Tag zu senden (und ggf. Servicenachrichten zu dieser Karte) —
            sie wird nicht in den Newsletter aufgenommen. Der Käufer sollte den Beschenkten über die Angabe seiner Daten informieren;
            der Beschenkte kann seine Rechte jederzeit ausüben (Abschnitt 8).
          </P>

          <SubH>3.18. „Freunde werben“</SubH>
          <P>
            Kunden mit Konto und bezahlter Bestellung erhalten einen persönlichen Empfehlungscode. Bestellt jemand mit diesem Code,
            speichern wir die Verknüpfung: Code, Bestellnummer, Konto oder E-Mail-Adresse der geworbenen Person, Anzahl der Tokens
            und Status der Prämie (ausstehend / gewährt / zurückgenommen). Wir prüfen, ob die geworbene Person zum ersten Mal kauft
            und ob keine Selbstempfehlung vorliegt. Im Kundenbereich sieht der Werbende nur die Zahl der Empfehlungen und Prämien —
            ohne Daten der geworbenen Personen. Grundlage: Art. 6 Abs. 1 lit. b DSGVO (Programmbedingungen, AGB §13).
          </P>
          <P>
            Die Vermietung von Rechnern und die Identitätsprüfung für die Miete ohne Kaution werden nur in Polen angeboten und
            sind in der <A href="/polityka-prywatnosci#sek-3">polnischen Fassung</A> dieser Erklärung beschrieben.
          </P>
          <SubH>3.19. KalkMate-App für Smartphones (Bluetooth)</SubH>
          <P>
            Die KalkMate-App (iOS und Android) verbindet sich per Bluetooth Low Energy mit Ihrem Rechner. Damit kann
            der Rechner Aufgaben über die Internetverbindung des Smartphones senden, wenn er kein WLAN hat („Internet
            über das Smartphone“), und Sie können die Einstellungen des Rechners ändern, den darauf gespeicherten
            Verlauf, Notizen und Tests ansehen, Notizen bearbeiten und die Software des Rechners aktualisieren. Die
            Bluetooth-Funktionen funktionieren ohne Konto und ohne Anmeldung; die Anmeldung beim KalkMate-Konto in der
            App ist freiwillig (siehe unten).
          </P>
          <UL>
            <li>
              <B>Kopplung.</B> Das Smartphone verbindet sich nur mit einem Rechner, mit dem es über den auf dem
              Bildschirm des Rechners angezeigten Code gekoppelt wurde (den Kopplungsmodus starten Sie im Menü des
              Rechners). Die Bluetooth-Verbindung ist verschlüsselt. Der Rechner speichert höchstens 3 gekoppelte
              Smartphones; Sie können sie am Rechner entfernen, ein Zurücksetzen auf Werkseinstellungen entfernt alle.
            </li>
            <li>
              <B>Internet über das Smartphone — ohne Einblick in den Inhalt.</B> Der Rechner verschlüsselt seine
              Verbindung zu unserem Server (TLS) auf dem gesamten Weg vom Rechner bis zum Server. Die App leitet nur
              verschlüsselte Daten weiter und nur an KalkMate-Server (<Mono>api.kalkmate.pl</Mono>,{" "}
              <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>) — weder die App noch das Smartphone können die
              Aufgabe, das Foto, die Lösung oder die Zugangsdaten des Rechners einsehen, und sie speichern sie nicht.
              Die Aufgabe wird genauso verarbeitet wie über WLAN (Punkt 3.7).
            </li>
            <li>
              <B>Was wir auf dem Server speichern.</B> Bei einer über das Smartphone gesendeten Aufgabe speichern wir
              zusätzlich, dass sie über die App kam, sowie Plattform und Version der App (z. B. <Mono>ios/1.0.0</Mono>)
              — zusammen mit der Rechner-ID. Die letzte IP-Adresse des Rechners ist dann die Adresse des Netzes, das
              das Smartphone nutzt. Dies dient Statistiken, der Fehlerdiagnose und der Missbrauchsverhinderung
              (Anfragelimits). Bei einem Software-Update lädt die App die Datei direkt von unserem Server mit einem
              24 Stunden gültigen, für Ihren Rechner ausgestellten Ticket herunter — der Server sieht dabei die
              IP-Adresse des Smartphones und die Rechner-ID aus dem Ticket.
            </li>
            <li>
              <B>Was auf dem Smartphone bleibt.</B> Nur die für die erneute Verbindung nötigen Daten:
              Bluetooth-Kopplungsschlüssel (vom Betriebssystem verwaltet), ID und Name des Rechners und — wenn Sie das
              wählen — der KI-Code im geschützten Speicher des Systems (iOS-Schlüsselbund / Android Keystore),
              entsperrt per Biometrie oder Gerätecode und von Backups ausgeschlossen. Verlauf, Notizen und Tests zeigt
              die App nur an, indem sie sie vom Rechner liest, und speichert sie nicht auf dem Smartphone. Eine
              Update-Datei wird vorübergehend gespeichert und nach der Installation, spätestens nach 7 Tagen, gelöscht.
              Die App enthält keine Werbung und keine Analysewerkzeuge.
            </li>
            <li>
              <B>KalkMate-Konto in der App (iOS, freiwillig).</B> Sie können sich in der App bei demselben Konto
              anmelden wie auf kalkmate.pl — mit E-Mail und Passwort oder mit „Mit Apple anmelden“ — sowie ein Konto
              anlegen, Ihr Passwort zurücksetzen (den Link senden wir per E-Mail) und <B>Ihr Konto direkt in der App
              löschen</B> (gleicher Umfang wie im Webpanel, Abschnitt 8). Nach der Anmeldung lädt die App Ihre
              Kontodaten von unserem Server und zeigt sie an: Profil, Bestellungen und Versandstatus, mit dem Konto
              verknüpfte Rechner, Guthaben und Verlauf der KI-Tokens, Lösungsverlauf, Notizen und Tests, Ihren Code
              „Freunde werben“, Daten des Partnerprogramms sowie E-Mail-Benachrichtigungen — wie das Webpanel, ohne sie
              dauerhaft auf dem Smartphone zu speichern. Bei „Mit Apple anmelden“ erhalten wir von Apple die Kennung
              Ihres Apple-Kontos (mit Ihrem KalkMate-Konto verknüpft), Ihre E-Mail-Adresse und — nur bei der ersten
              Anmeldung und wenn Sie ihn freigeben — Ihren Namen; wählen Sie „E-Mail-Adresse verbergen“, erhalten wir
              nur die Weiterleitungsadresse von Apple (<Mono>…@privaterelay.appleid.com</Mono>), an die wir
              Kontonachrichten senden. Mit einem bestehenden Konto verknüpfen wir Apple nur, wenn Apple die
              E-Mail-Adresse bestätigt. Nach der Anmeldung speichert die App ein Sitzungstoken (zufällig, bis zu 60 Tage
              gültig, erneuert) im iOS-Schlüsselbund, nur auf diesem Gerät und ohne iCloud-Kopie; auf dem Server
              speichern wir nur seinen Hash, den Gerätenamen und den Zeitpunkt der letzten Nutzung. Abmelden, Ändern
              oder Zurücksetzen des Passworts oder das Löschen des Kontos beendet die Sitzung. Beim Löschen des Kontos
              widerrufen wir auch den Zugriff über „Mit Apple anmelden“. Die App verkauft keine KI-Tokens oder anderen
              Inhalte — sie zeigt nur das Guthaben an.
            </li>
            <li>
              <B>Push-Benachrichtigungen (iOS und Android, optional).</B> Wenn Du nach der Anmeldung
              Benachrichtigungen erlaubst, speichern wir auf unserem Server das Push-Token dieses Telefons — von
              Apple (APNs) auf dem iPhone, von Google (Firebase Cloud Messaging) unter Android —, verknüpft mit
              Deinem Konto und der App-Sitzung, sowie die App-Sprache und die gewählten Kategorien (Bestellungen und
              Versand, KI-Tokens, Rechner-Updates). Benachrichtigungen versenden wir über den Apple Push
              Notification Service (iOS) oder Firebase Cloud Messaging von Google (Android); sie enthalten z. B.
              Bestellnummer, Sendungsstatus, Token-Guthaben oder Softwareversion — niemals Inhalte Deiner Aufgaben
              oder Lösungen. Das Token löschen wir bei Abmeldung, Kontolöschung oder wenn Apple oder Google es als
              ungültig meldet. Kategorien schaltest Du in der App ab (Konto → Push-Benachrichtigungen), alle
              Benachrichtigungen in den Einstellungen von iOS bzw. Android. Rechtsgrundlage: Art. 6 Abs. 1 lit. b
              DSGVO.
            </li>
            <li>
              <B>Berechtigungen.</B> Bluetooth (unter Android: „Geräte in der Nähe“; unter Android 11 und älter
              verlangt das System für die Suche nach Bluetooth-Geräten zusätzlich die Standortberechtigung — die App
              liest Ihren Standort nicht aus), Internetzugriff, Benachrichtigungen (optional — z. B. dass der Rechner
              eine Aufgabe über das Smartphone sendet) und Ausführung im Hintergrund (damit der Rechner eine Aufgabe
              senden kann, wenn die App nicht geöffnet ist; unter Android wird dann eine dauerhafte Benachrichtigung
              angezeigt). Sie können diese Berechtigungen jederzeit in den Einstellungen des Smartphones widerrufen —
              der Rechner funktioniert weiter über WLAN.
            </li>
          </UL>
          <P>
            Sie laden die App aus dem App Store (Apple) oder von Google Play (Google) herunter; die Betreiber der
            Stores verarbeiten Daten im Zusammenhang mit Download und Aktualisierung der App als eigenständige
            Verantwortliche nach ihren eigenen Regeln. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (von Ihnen
            angeforderte Leistung), für Statistiken und Missbrauchsverhinderung Art. 6 Abs. 1 lit. f DSGVO
            (berechtigtes Interesse).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Zweck und Rechtsgrundlage", title: "Zweck", accent: "der Verarbeitung",
      body: (
        <>
          <P>Übersicht der Verarbeitungszwecke und der entsprechenden Rechtsgrundlagen nach der DSGVO.</P>
          <BasisTable
            head={["Zweck der Verarbeitung", "Rechtsgrundlage (DSGVO)"]}
            rows={[
              ["Erfüllung des Kaufvertrags, einschließlich Personalisierung des Geräts (KI-Code, Name auf dem Etikett)", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Zahlungsabwicklung (Przelewy24, Stripe)", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Kontoführung, Anmeldung (auch mit Google), Notizen und Tests", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Bereitstellung des AI Chat im Kundenbereich", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Lösen von Aufgaben mit dem KalkMate-Rechner (Übermittlung des Fotos oder Textes an das KI-Modell, Aufgaben- und Fotoverlauf im Kundenbereich)", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["KalkMate-App: Weiterleitung verschlüsselter Aufgaben über das Smartphone, Einstellungen, Notizen und Updates des Rechners", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Art der Übermittlung einer Aufgabe (WLAN / Smartphone, App-Version) — Statistiken, Fehlerdiagnose, Anfragelimits", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
              ["Speichern und Ansehen von Aufgabenfotos zur Fehlerdiagnose, Bearbeitung von Anfragen und Missbrauchsverhinderung", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
              ["Begrenzung des Kontowechsels eines Rechners (Kennung des letzten Kontos, Datum des Wechsels) — Verhinderung der Umgehung von Limits", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
              ["Fernhilfe am Rechner (auf Ihren Wunsch)", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Chat mit dem KI-Assistenten auf der Website (Gespräch, E-Mail, Antwort per E-Mail)", "Art. 6 Abs. 1 lit. b DSGVO (Dienst auf Ihren Wunsch)"],
              ["Auswertung der Chat-Gespräche zur Verbesserung des Supports und des Assistenten", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
              ["Zuordnung des Besuchsverlaufs und der Clarity-Aufzeichnung zum Gespräch", "Art. 6 Abs. 1 lit. a DSGVO (Einwilligung in Analyse-Cookies)"],
              ["Versand der Produkte, einschließlich Auslandsversand und Zollabfertigung", "Art. 6 Abs. 1 lit. b und c DSGVO"],
              ["Geltendmachung und Abwehr von Ansprüchen", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
              ["Bearbeitung von Reklamationen und Korrespondenz, einschließlich KI-gestützter Antwortentwürfe", "Art. 6 Abs. 1 lit. b, c und f DSGVO"],
              ["Ausstellung von Rechnungen und Belegen, Aufbewahrung der Buchhaltungsunterlagen", "Art. 6 Abs. 1 lit. c DSGVO (rechtliche Verpflichtung)"],
              ["Partnerprogramm (Code, Provisionen, Auszahlungen)", "Art. 6 Abs. 1 lit. b und c DSGVO"],
              ["Newsletter und Werbeinformationen per E-Mail", "Art. 6 Abs. 1 lit. a DSGVO (Einwilligung) i. V. m. Art. 398 des polnischen Gesetzes über elektronische Kommunikation"],
              ["Aufbewahrung des Nachweises der Werbeeinwilligung und der Liste abgemeldeter Adressen", "Art. 6 Abs. 1 lit. c und f DSGVO (Rechenschaftspflicht)"],
              ["Erinnerung an eine unbezahlte Bestellung (Przelewy24)", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Eine Erinnerung an eine nicht abgeschlossene Kartenzahlung (Stripe) ohne Rabatt", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse; Abmeldung möglich)"],
              ["Zahlungserinnerung mit persönlichem Rabattcode, Willkommensserie, saisonale Kampagnen, Einladung zu „Freunde werben“", "Art. 6 Abs. 1 lit. a DSGVO (Einwilligung) i. V. m. Art. 398 des polnischen Gesetzes über elektronische Kommunikation"],
              ["An eine E-Mail-Adresse gebundener persönlicher Rabattcode (Prüfung bei der Bestellung)", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Automatische Servicenachrichten (Versand, Tipps nach dem Kauf, niedriges Token-Guthaben, Partnernachrichten)", "Art. 6 Abs. 1 lit. b und f DSGVO"],
              ["Protokoll automatischer Nachrichten (Schutz vor Duplikaten, Nachweis der Einwilligungen)", "Art. 6 Abs. 1 lit. c und f DSGVO"],
              ["Benachrichtigung bei Verfügbarkeit", "Art. 6 Abs. 1 lit. b DSGVO (Leistung auf Wunsch)"],
              ["Geschenkkarte (Käufer und Beschenkter)", "Art. 6 Abs. 1 lit. b DSGVO; Daten des Beschenkten — Art. 6 Abs. 1 lit. f DSGVO (Zustellung der Karte)"],
              ["„Freunde werben“ (Code, Rabatt, Token-Prämie)", "Art. 6 Abs. 1 lit. b DSGVO"],
              ["Bewertungsanfrage nach der Zustellung", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
              ["Veröffentlichung einer Bewertung mit Signatur", "Art. 6 Abs. 1 lit. a DSGVO (Einwilligung)"],
              ["Besuchsstatistik ohne Cookies (IP-Hash, Seite, Besuchsquelle)", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
              ["Ermittlung der Bestellherkunft anhand der Besuchsstatistik", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
              ["Speichern der Besuchsquelle im Browser (km-attr) und Microsoft Clarity", "Art. 6 Abs. 1 lit. a DSGVO (Einwilligung in Analyse-Cookies)"],
              ["Anonyme Kaufanalyse (Funnel)", "Anonyme Daten — die DSGVO findet keine Anwendung"],
              ["Datensicherungen, Sicherheit, Anfragelimits, Missbrauchsverhinderung", "Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse)"],
            ]}
          />
          <Gap>
            <P>
              Die Angabe der Daten ist freiwillig, aber für den Abschluss und die Erfüllung des Vertrags erforderlich (z. B.
              können wir ohne Lieferadresse nicht versenden). Die Angabe von Daten für den Newsletter und Bewertungen ist
              vollständig freiwillig.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Speicherdauer", title: "Dauer der", accent: "Speicherung",
      body: (
        <>
          <P>
            Wir speichern personenbezogene Daten für die gesetzlich vorgeschriebenen Zeiträume oder so lange, wie es zur
            Erreichung der Verarbeitungszwecke erforderlich ist:
          </P>
          <ULWide>
            <li><B>Transaktionsdaten, Rechnungen und Belege:</B> 5 Jahre ab Ende des Kalenderjahres, in dem die Steuerpflicht entstanden ist.</li>
            <li><B>Vertragsdaten:</B> für die Dauer des Vertrags und den gesetzlich vorgeschriebenen Zeitraum (z. B. 6 Jahre wegen der Verjährung von Ansprüchen).</li>
            <li><B>Herkunft der Bestellung:</B> zusammen mit den Bestelldaten.</li>
            <li><B>Konto, Notizen, Tests:</B> bis zur Löschung des Kontos (Sie können dies selbst im Kundenbereich tun). Bestellungen bleiben dann ohne Verknüpfung mit dem Konto erhalten, soweit gesetzlich erforderlich.</li>
            <li><B>Daten zu KI-Tokens</B> (Guthaben, Paketkäufe, aktivierte Codes)<B>:</B> für die Dauer des Kontos und 3 Jahre nach dessen Löschung.</li>
            <li><B>AI-Chat-Verlauf:</B> bis zur Löschung des Gesprächs oder des Kontos durch den Nutzer.</li>
            <li><B>Aufgabenfotos aus dem Rechner:</B> 180 Tage ab Aufnahme, danach automatische Löschung; früher — bei Löschung des Kontos oder auf Ihren Wunsch.</li>
            <li><B>Art der Übermittlung einer Aufgabe</B> (WLAN / Smartphone, App-Version)<B>:</B> zusammen mit dem Aufgabenverlauf; die letzte Verbindungsart des Rechners — zusammen mit den Daten des Rechners.</li>
            <li><B>Aufgaben- und Lösungsverlauf aus dem Rechner</B> (eingegebener Aufgabentext, Lösung, Datum)<B>:</B> für die Dauer des Kontos; Löschung mit dem Konto oder früher auf Ihren Wunsch.</li>
            <li><B>Verknüpfung des Rechners mit einem Konto:</B> Kennung des letzten Kontos — 30 Tage nach dem Entkoppeln des Rechners (bei Kontolöschung sofort entfernt); Datum des letzten Kontowechsels — 30 Tage ab dem Wechsel.</li>
            <li><B>Besuchsstatistik</B> (IP-Hash, Browser, Seiten, Besuchsquelle)<B>:</B> 180 Tage, danach automatische Löschung.</li>
            <li><B>Anonyme Kaufanalyse:</B> 395 Tage (13 Monate), danach automatische Löschung.</li>
            <li><B>Microsoft Clarity</B> (nur mit Einwilligung)<B>:</B> gemäß den Regeln von Microsoft — Sitzungsaufzeichnungen in der Regel bis zu 30 Tage, aggregierte Daten bis zu 13 Monate.</li>
            <li><B>Newsletter:</B> bis zum Widerruf der Einwilligung. Den Nachweis der Einwilligung und ihres Widerrufs bewahren wir für die Verjährungsfrist von Ansprüchen (bis zu 6 Jahre) oder bis zur Löschung des Kontos auf; eine vom Newsletter oder von Erinnerungen abgemeldete Adresse bleibt auf der Abmeldeliste, damit wir sie nie wieder anschreiben.</li>
            <li><B>Nicht abgeschlossene Kartenzahlungen:</B> 30 Tage.</li>
            <li><B>Protokoll automatischer Nachrichten:</B> 24 Monate ab Versand, danach automatisch gelöscht.</li>
            <li><B>An eine E-Mail-Adresse gebundene persönliche Rabattcodes:</B> die Adresse wird 24 Monate nach Ablauf des Codes automatisch entfernt; ein in einer Bestellung genutzter Code bleibt in den Bestelldaten.</li>
            <li><B>Einträge „Benachrichtigen, wenn verfügbar“:</B> bis zum Versand der Benachrichtigung, höchstens 180 Tage.</li>
            <li><B>Unbestätigte Newsletter-Anmeldungen:</B> bis zum Ablauf des Bestätigungslinks (7 Tage), danach automatisch gelöscht (spätestens am Folgetag).</li>
            <li><B>Geschenkkarten:</B> wie Transaktionsdaten — 5 Jahre ab Ende des Kalenderjahres, in dem die Karte bezahlt wurde.</li>
            <li><B>„Freunde werben“:</B> solange das Konto des Werbenden besteht; Prämiendaten (Tokens) — wie Daten zu KI-Tokens.</li>
            <li><B>Bewertungen:</B> eine veröffentlichte Bewertung — bis zu ihrer Entfernung auf Ihren Wunsch (oder durch uns); übrige Daten der Bewertungsanfrage — zusammen mit den Bestelldaten.</li>
            <li><B>Gespräche im Website-Chat</B> (E-Mail, Inhalt, Besuchsverlauf)<B>:</B> 12 Monate ab der letzten Nachricht im Gespräch, danach automatische Löschung; früher auf Ihren Wunsch.</li>
            <li><B>E-Mail-Korrespondenz:</B> solange zur Bearbeitung der Angelegenheit erforderlich und danach bis zum Ablauf der Verjährungsfrist möglicher Ansprüche.</li>
            <li><B>Partnerprogramm:</B> für die Dauer der Teilnahme; Auszahlungsdaten — 5 Jahre ab Ende des Steuerjahres.</li>
            <li><B>Datenbanksicherungen:</B> Sicherungen auf dem Server — 30 Tage (immer mindestens die 7 neuesten); Sicherungen außerhalb des Servers (auf einem eigenen privaten Server des Verantwortlichen in Polen) — 90 Tage. Aus der Datenbank gelöschte Daten verschwinden mit der Rotation der Sicherungen.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Weitergabe von Daten", title: "Weitergabe", accent: "",
      body: (
        <>
          <P>Personenbezogene Daten können an folgende Kategorien von Empfängern weitergegeben werden:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Posen, Polen – Zahlungsdienstleister für BLIK, Überweisungen und Karten.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Irland) – Zahlungsdienstleister für Karten und weitere Methoden bei Auslandsbestellungen und KI-Token-Paketen. Wenn Sie den Rechnungskauf mit <B>Klarna</B> wählen, verarbeitet Klarna Ihre Daten als eigenständiger Verantwortlicher (auch zur Bonitätsprüfung).</li>
            <li><B>InPost</B> – Zustellung an Paketautomaten; die Karte zur Auswahl des Paketautomaten (InPost Geowidget) wird erst geladen, wenn Sie sie im Bestellformular öffnen.</li>
            <li><B>Versandvermittler und Versanddienstleister</B> – Base Courier (früher BLPaczka) und Furgonetka (Buchung von Sendungen) sowie die zustellenden Versanddienstleister (InPost, DPD, UPS, GLS und weitere in der Versandmitteilung genannte); bei Versand außerhalb der EU — auch Zollagenten und Zollbehörden des Ziellandes.</li>
            <li><B>E-Mail-Hosting-Anbieter</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Polen (KRS 0000939910, NIP 9721323212) (Versand von Transaktions-E-Mails und Newsletter, Postfach kontakt@kalkmate.pl).</li>
            <li><B>Server-Anbieter (VPS)</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Polen (KRS 0000220286, NIP 8992520556), Rechenzentrum in Mailand (Italien, EU) (Speicherung der Datenbank, Aufgabenfotos und Dateien des Dienstes).</li>
                        <li><B>OpenRouter, Inc.</B> (USA) – Vermittler beim Zugang zu KI-Modellen; erhält Nachrichten aus dem AI Chat im Kundenbereich sowie Fotos und Texte von Aufgaben aus dem KalkMate-Rechner (Punkt 3.7), ersatzweise auch Nachrichten aus dem Website-Chat. Ihre E-Mail-Adresse übermitteln wir nicht.</li>
            <li><B>Anbieter von KI-Modellen</B> (über OpenRouter) – standardmäßig Google (Gemini); wenn im Kundenbereich ein anderes Modell gewählt wurde — dessen Anbieter (derzeit u. a. Modelle von Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI und Perplexity) oder eine Stelle, die dieses Modell im Auftrag von OpenRouter bereitstellt. Sie erhalten den Inhalt der Anfrage, einschließlich Foto oder Text der Aufgabe aus dem Rechner, ausschließlich zur Generierung einer Antwort; in den OpenRouter-Einstellungen haben wir die Nutzung der Anfragen zum Training von Modellen deaktiviert, und DeepSeek- und Qwen-Modelle werden von durch OpenRouter ausgewählten Anbietern bereitgestellt, nicht von ihren chinesischen Entwicklern.</li>
            <li><B>Anthropic, PBC</B> (USA) – das KI-Modell Claude: Antworten im Website-Chat (Punkt 3.6), Antwortentwürfe für Korrespondenz (Punkt 3.13) und Übersetzung von Newsletter-Inhalten.</li>
            <li><B>Google</B> – Anmeldung mit einem Google-Konto (falls gewählt), das Fenster „Google Kundenrezensionen“ nach einem Kauf (Punkt 3.5) und die Zustellung von Push-Benachrichtigungen unter Android — Firebase Cloud Messaging (falls aktiviert, Punkt 3.19).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – Analysewerkzeug (Heatmaps, Sitzungsaufzeichnungen), das nur nach Einwilligung in Analyse-Cookies eingesetzt wird — siehe Abschnitt 9.</li>
            <li><B>Anbieter der Buchhaltungssoftware</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Warschau, Polen (KRS 0000424600, NIP 5222885734) — Online-Buchhaltungssystem (Buchführung, Rechnungsdaten).</li>
            <li><B>Gesetzlich befugte Stellen</B> – Behörden, einschließlich Steuer- und Zollbehörden, und Gerichte (soweit gesetzlich vorgeschrieben).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              Stellen, die Daten in unserem Auftrag verarbeiten, tun dies auf Grundlage von Auftragsverarbeitungsverträgen und
              sind zur Vertraulichkeit und zu angemessenen Sicherheitsmaßnahmen verpflichtet. Zahlungsdienstleister,
              Versanddienstleister, Google (für die Umfrage), Klarna und Behörden können eigenständige Verantwortliche sein — sie
              verarbeiten die Daten dann nach eigenen Regeln. Wir verkaufen keine personenbezogenen Daten.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Übermittlung außerhalb des EWR", title: "Übermittlung", accent: "außerhalb des EWR",
      body: (
        <>
          <P>
            Einige Empfänger (u. a. OpenRouter, Anthropic, Anbieter von KI-Modellen, Google, Microsoft sowie US-Gesellschaften
            der Stripe-Gruppe) können Daten außerhalb des Europäischen Wirtschaftsraums (EWR) verarbeiten, insbesondere in den USA.
            In solchen Fällen:
          </P>
          <UL>
            <li>erfolgt die Übermittlung auf Grundlage eines Angemessenheitsbeschlusses der Europäischen Kommission (bei nach dem EU-US Data Privacy Framework zertifizierten Stellen) oder von Standardvertragsklauseln der Europäischen Kommission,</li>
            <li>beim Versand einer Bestellung in ein Land außerhalb des EWR übermitteln wir die Empfängerdaten an den Versanddienstleister und die Zollbehörden dieses Landes, weil dies zur Vertragserfüllung erforderlich ist (Art. 49 Abs. 1 lit. b DSGVO).</li>
          </UL>
          <Gap>
            <P>Eine Kopie der angewandten Garantien erhalten Sie unter <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Rechte der Nutzer", title: "Rechte", accent: "der Nutzer",
      body: (
        <>
          <P>Nach der DSGVO stehen Ihnen folgende Rechte zu:</P>

          <SubH>8.1. Auskunft — Art. 15 DSGVO</SubH>
          <P>
            Sie haben das Recht, eine Bestätigung darüber zu verlangen, ob wir Ihre personenbezogenen Daten verarbeiten,
            und gegebenenfalls Auskunft über diese Daten sowie eine Kopie zu erhalten.
          </P>

          <SubH>8.2. Berichtigung — Art. 16 DSGVO</SubH>
          <P>Sie haben das Recht, die unverzügliche Berichtigung unrichtiger oder die Vervollständigung unvollständiger Daten zu verlangen.</P>

          <SubH>8.3. Löschung („Recht auf Vergessenwerden“) — Art. 17 DSGVO</SubH>
          <P>
            In bestimmten Fällen haben Sie das Recht, die Löschung Ihrer personenbezogenen Daten zu verlangen. Ihr Konto können
            Sie selbst im Kundenbereich löschen — wir löschen dann das Konto, Notizen, Tests, AI-Chat-Gespräche, Aufgabenverlauf
            und -fotos aus dem Rechner sowie Einwilligungen; Bestellungen bewahren wir auf, soweit gesetzlich erforderlich.
          </P>

          <SubH>8.4. Einschränkung der Verarbeitung — Art. 18 DSGVO</SubH>
          <P>In bestimmten Situationen können Sie die Einschränkung der Verarbeitung verlangen.</P>

          <SubH>8.5. Datenübertragbarkeit — Art. 20 DSGVO</SubH>
          <P>
            Sie haben das Recht, Ihre Daten in einem strukturierten, gängigen und maschinenlesbaren Format zu erhalten und
            einem anderen Verantwortlichen zu übermitteln.
          </P>

          <SubH>8.6. Widerspruch — Art. 21 DSGVO</SubH>
          <P>
            Sie haben das Recht, der Verarbeitung zu Werbezwecken oder auf Grundlage berechtigter Interessen zu widersprechen
            (z. B. Besuchsstatistik, Ermittlung der Bestellherkunft, Zahlungserinnerungen, Bewertungsanfragen, automatische
            Servicenachrichten). Von
            Zahlungserinnerungen und Bewertungsanfragen können Sie sich über den Link in der Nachricht abmelden.
          </P>

          <SubH>8.7. Widerruf der Einwilligung — Art. 7 Abs. 3 DSGVO</SubH>
          <P>
            Beruht die Verarbeitung auf einer Einwilligung, können Sie diese jederzeit widerrufen (Newsletter — Link „Abmelden“
            oder Kundenbereich; Analyse-Cookies — Abschnitt 9; Veröffentlichung einer Bewertung — per E-Mail). Der Widerruf
            berührt nicht die Rechtmäßigkeit der bis dahin erfolgten Verarbeitung.
          </P>

          <SubH>8.8. Beschwerde bei der Aufsichtsbehörde — Art. 77 DSGVO</SubH>
          <P>
            Sie haben das Recht, sich beim Präsidenten des polnischen Amtes für den Schutz personenbezogener Daten (PUODO)
            oder bei der Aufsichtsbehörde in Ihrem Wohnsitzland zu beschweren, wenn Sie der Ansicht sind, dass die Verarbeitung
            Ihrer Daten gegen die DSGVO verstößt.
          </P>
          <InfoBox title="PUODO · Kontakt">
            ul. Stawki 2, 00-193 Warszawa, Polen<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>Zur Ausübung der oben genannten Rechte kontaktieren Sie uns bitte per E-Mail oder über das Kontaktformular.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookies", title: "Cookies", accent: "",
      body: (
        <>
          <SubH>9.1. Was sind Cookies und Browserspeicher</SubH>
          <P>
            Cookies sind kleine Textdateien, die beim Besuch einer Website auf dem Gerät des Nutzers gespeichert werden.
            Ähnlich funktioniert der Browserspeicher (localStorage, sessionStorage) — nachfolgend beschreiben wir beides gemeinsam.
          </P>

          <SubH>9.2. Kategorien und Einwilligung</SubH>
          <ULWide>
            <li><B>Notwendige</B> — erforderlich für von Ihnen gewünschte Funktionen (Anmeldung, Warenkorb, Bestellformular, Zahlung, Chat, Speichern Ihrer Wahl im Banner). Sie erfordern keine Einwilligung.</li>
            <li><B>Analytische</B> — Microsoft Clarity (Heatmaps, Sitzungsaufzeichnungen), Speichern der Besuchsquelle und der Besuchsverlauf zu einem Chat-Gespräch. Wir setzen sie <B>nur ein, nachdem Sie im Einwilligungsbanner auf „Alle akzeptieren“ geklickt haben</B>.</li>
          </ULWide>
          <P>
            Wir verwenden keine Werbe-Cookies und keine Pixel von Werbenetzwerken. Die Besuchsstatistik (Punkt 3.2) und die
            anonyme Kaufanalyse (Punkt 3.3) funktionieren ohne Cookies und ohne Speicherung auf Ihrem Gerät.
          </P>

          <SubH>9.3. Liste der Cookies und Browserspeicher-Schlüssel</SubH>
          <DataTable
            head={["Name", "Art", "Zweck", "Dauer", "Kategorie"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "Ihre Wahl im Einwilligungsbanner (Version, Wahl, Datum)", "bis zur Änderung", "notwendig"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "Cookie (HttpOnly)", "Sitzung des angemeldeten Nutzers", "30 Tage", "notwendig"],
              ["next-auth.csrf-token, next-auth.callback-url (auch mit Präfix __Host- / __Secure-)", "Cookie", "CSRF-Schutz der Anmeldung, Rückkehr nach der Anmeldung", "Browsersitzung", "notwendig"],
              ["next-auth.state, next-auth.pkce.code_verifier", "Cookie", "Absicherung der Anmeldung mit Google", "bis zu 15 Min.", "notwendig"],
              ["km_post_auth_redirect", "localStorage", "Rückkehr zur richtigen Seite nach Registrierung oder E-Mail-Bestätigung", "24 Std.", "notwendig"],
              ["km_cart", "localStorage", "Inhalt des Warenkorbs", "bis zum Leeren des Warenkorbs", "notwendig"],
              ["km_checkout_ctx", "sessionStorage", "Land und E-Mail aus dem Formular während der Weiterleitung zur Zahlung", "bis zum Schließen des Tabs", "notwendig"],
              ["__stripe_mid, __stripe_sid", "Cookie (Stripe)", "Betrugsprävention bei Kartenzahlung — von Stripe gesetzt, nachdem Sie das Bestellformular öffnen (oder nach Analyse-Einwilligung, wenn der Klarna-Zahlungshinweis angezeigt wird)", "1 Jahr / 30 Min.", "notwendig"],
              ["km_ref", "localStorage", "Partnercode aus einem Empfehlungslink, damit der Rabatt bei der Bestellung greift", "30 Tage", "notwendig (auf Ihren Wunsch — Aufruf über einen Link mit Code)"],
              ["kalkmate-panel-lang", "localStorage", "Sprache des Kundenbereichs", "bis zur Änderung", "notwendig"],
              ["km-support-chat", "localStorage", "Kennung Ihres Chat-Gesprächs (Fortsetzung nach Neuladen)", "bis zum Klick auf „Beenden“", "notwendig"],
              ["km-support-journey", "sessionStorage", "Besuchsverlauf zum Chat-Gespräch (Punkt 3.6)", "bis zum Schließen des Tabs", "analytisch (Einwilligung)"],
              ["km-attr", "localStorage", "erste und letzte Besuchsquelle, mit der Bestellung übermittelt (Punkt 3.4)", "90 Tage", "analytisch (Einwilligung)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "Cookie (Microsoft Clarity)", "Wiedererkennung wiederkehrender Nutzer, Sitzungsaufzeichnungen, Heatmaps", "Sitzung bis 1 Jahr (laut Microsoft)", "analytisch (Einwilligung)"],
            ]}
          />
          <P>
            Das Fenster „Google Kundenrezensionen“ nach einem Kauf (Punkt 3.5) lädt ein Google-Skript, das gemäß den Richtlinien
            von Google eigene Google-Cookies setzen kann. Der Administrationsbereich (nur für Mitarbeiter) verwendet ein
            separates Sitzungs-Cookie.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity wird nur nach Einwilligung in Analyse-Cookies im Einwilligungsbanner („Alle akzeptieren“) geladen.
            Wir zeichnen den Kundenbereich, die Anmelde- und Registrierungsseiten, die Kopplung des Rechners und das
            Bewertungsformular nicht auf; die Aufzeichnung stoppt, wenn die Seitenadresse Tokens oder Zahlungsdaten enthält. Die
            Daten werden von der Microsoft Corporation gemäß der{" "}
            <A href="https://learn.microsoft.com/en-us/clarity/faq">Datenschutzerklärung von Microsoft Clarity</A> verarbeitet.
          </P>

          <SubH>9.5. Änderung Ihrer Entscheidung und Verwaltung von Cookies</SubH>
          <P>
            Sie können Ihre Einwilligung jederzeit ändern oder widerrufen — über den Link „Cookie-Einstellungen“ in der
            Fußzeile jeder Seite. Das Einwilligungsbanner erscheint erneut; nach Auswahl von „Nur notwendige“ löschen wir die
            im Browser gespeicherten Analyse-Cookies und -Daten, und die Analysewerkzeuge werden beendet. Sie können Cookies auch in den Browsereinstellungen blockieren; das Deaktivieren notwendiger
            Cookies kann jedoch die Anmeldung, die Nutzung des Warenkorbs oder eine Bestellung verhindern.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Datensicherheit", title: "Sicherheit", accent: "",
      body: (
        <>
          <P>Wir setzen geeignete technische und organisatorische Maßnahmen ein, um personenbezogene Daten zu schützen vor:</P>
          <UL>
            <li>unbefugtem Zugriff,</li>
            <li>Verlust,</li>
            <li>Zerstörung,</li>
            <li>unbefugter Änderung,</li>
            <li>unbefugter Weitergabe.</li>
          </UL>
          <Gap size={5}>
            <P>Insbesondere setzen wir ein:</P>
          </Gap>
          <UL>
            <li>SSL/TLS-Verschlüsselung (HTTPS), auch zwischen Rechner und Server,</li>
            <li>eine verschlüsselte Bluetooth-Verbindung zur App, nur für Smartphones, die mit dem Code vom Bildschirm des Rechners gekoppelt wurden; über das Smartphone gesendete Aufgaben sind auf dem gesamten Weg zwischen Rechner und Server verschlüsselt (Punkt 3.19),</li>
            <li>sichere Speicherung von Passwörtern (bcrypt mit Salt),</li>
            <li>gesicherte Nutzersitzungen (HttpOnly-, Secure-Cookies),</li>
            <li>Pseudonymisierung von IP-Adressen in Statistiken (Hash mit geheimem Schlüssel),</li>
            <li>Zugriff auf Daten nur für befugte Personen, mit Zwei-Faktor-Anmeldung zum Administrationsbereich,</li>
            <li>Anfragelimits und Schutz vor Bots,</li>
            <li>regelmäßige Software- und Systemaktualisierungen,</li>
            <li>Sicherheitsüberwachung der Infrastruktur,</li>
            <li>tägliche Datenbanksicherungen mit Zugriff nur für den Verantwortlichen.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automatisierung und Profiling", title: "Automatisierung", accent: "",
      body: (
        <>
          <P>
            Im Rahmen des Dienstes findet keine automatisierte Entscheidungsfindung einschließlich Profiling statt, die
            rechtliche Wirkung gegenüber den Nutzern entfaltet oder sie in ähnlicher Weise erheblich beeinträchtigt.
          </P>
          <Gap>
            <P>
              Der AI Chat im Kundenbereich, das Lösen von Aufgaben aus dem Rechner und der Chat-Assistent auf der Website sind
              unterstützende Werkzeuge, die Fragen der Nutzer beantworten, aber keine automatisierten Entscheidungen mit
              rechtlicher Wirkung treffen. Der einem Gespräch zugeordnete Besuchsverlauf (nur mit Einwilligung) dient
              ausschließlich der Anpassung der Antwort und der Verbesserung der Website. Bestellherkunft und Besuchsstatistik
              dienen nur der Bewertung der Vertriebskanäle — wir erstellen daraus keine Kundenprofile und schalten keine
              gezielte Werbung. Dass Sie mit einer KI sprechen, teilen wir im Chatfenster mit.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Daten von Kindern", title: "Daten", accent: "von Kindern",
      body: (
        <>
          <P>
            Der Dienst KalkMate.pl kann von Minderjährigen (Schülern weiterführender Schulen) genutzt werden. Ist ein Nutzer
            jünger als 18 Jahre, erfordern der Kauf des Rechners und die Nutzung des AI Chat die Zustimmung eines Elternteils
            oder gesetzlichen Vertreters.
          </P>
          <Gap>
            <P>
              Wir erheben wissentlich keine personenbezogenen Daten von Kindern unter 13 Jahren ohne Zustimmung der
              Eltern/Erziehungsberechtigten. In Newsletter, Veröffentlichung einer Bewertung oder Analyse-Cookies kann eine Person
              unter 16 Jahren nur mit Zustimmung eines Elternteils oder gesetzlichen Vertreters einwilligen.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Änderungen der Erklärung", title: "Änderungen", accent: "der Erklärung",
      body: (
        <>
          <P>
            Diese Datenschutzerklärung kann sich aufgrund technologischer Entwicklungen, Gesetzesänderungen oder Änderungen
            der Tätigkeit des Dienstes ändern.
          </P>
          <Gap>
            <P>Über wesentliche Änderungen informieren wir die Nutzer durch:</P>
          </Gap>
          <UL>
            <li>eine Mitteilung auf der Startseite des Dienstes,</li>
            <li>eine E-Mail (für registrierte Nutzer).</li>
          </UL>
          <Gap>
            <P>
              Die aktuelle Fassung der Datenschutzerklärung ist stets abrufbar unter:{" "}
              <A href="/de/polityka-prywatnosci">kalkmate.pl/de/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Änderungshistorie</SubH>
          <UL>
            <li><B>2026-12-22</B> — Push-Benachrichtigungen unter Android über Firebase Cloud Messaging von Google (Punkt 3.19, Abschnitt 6); Begrenzung des Kontowechsels eines Rechners: Kennung des letzten Kontos und Datum des Wechsels (Punkt 3.7, Abschnitte 4 und 5).</li>
            <li><B>2026-12-21</B> — KalkMate-App: Bluetooth, „Internet über das Smartphone“, Updates über das Smartphone, Berechtigungen, KalkMate-Konto in der iOS-App mit „Mit Apple anmelden“ und Kontolöschung (Punkt 3.19, Abschnitte 4, 5 und 10).</li>
            <li><B>2026-12-19</B> — automatische Nachrichten (Service und Werbung) und Versandprotokoll (Punkt 3.15), Zahlungserinnerung mit 5-%-Code für Personen mit Einwilligung (Punkt 3.10), Newsletter-Anmeldeformular und Material „30 Matura-Aufgaben“ (Punkt 3.9), Benachrichtigung bei Verfügbarkeit (Punkt 3.16), Geschenkkarten (Punkt 3.17), „Freunde werben“ (Punkt 3.18); neue Speicherfristen (Abschnitt 5).</li>
            <li><B>2026-12-14</B> — Besuchsstatistik ohne Cookies, anonyme Kaufanalyse, Bestellherkunft, Newsletter und Werbeeinwilligung, Zahlungserinnerungen, Bewertungsanfragen, Google Kundenrezensionen, Anthropic (Claude), Versanddienstleister und Zoll, Fernhilfe, Liste der Cookies und des Browserspeichers; korrigierte Angaben zu Anbietern (E-Mail, Datenbank).</li>
            <li><B>2026-12-02</B> — Aufgabenfotos aus dem Rechner.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Kontakt", title: "Kontakt", accent: "",
      body: (
        <>
          <P>Fragen zur Verarbeitung personenbezogener Daten und zur Ausübung Ihrer Rechte richten Sie bitte an:</P>
          <UL>
            <li>E-Mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Telefon: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>das auf der Website verfügbare{" "}<A href="/de/pomoc#kontakt">Kontaktformular</A>.</li>
          </UL>
          <Gap size={5}>
            <P>Wir antworten unverzüglich, spätestens innerhalb eines Monats nach Eingang des Antrags (Art. 12 Abs. 3 DSGVO).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Vielen Dank für Ihr Vertrauen und die Nutzung von KalkMate.pl. Der Schutz Ihrer Privatsphäre
      und die Sicherheit Ihrer personenbezogenen Daten liegen uns besonders am Herzen.
    </>
  ),
  footerNote: "Letzte Aktualisierung · 2026-12-22 (Push-Benachrichtigungen unter Android)",
  otherDocLabel: "→ AGB",
  homeLabel: "← Startseite",
};

export default doc;
