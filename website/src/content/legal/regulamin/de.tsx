import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie niemieckie pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "AGB: Bestellungen, Rücksendungen und Garantie | KalkMate",
  metaDescription:
    "AGB des KalkMate-Shops: Bestellungen, Zahlungen (Przelewy24, Karte), Versand (InPost in Polen kostenlos), Widerrufsrecht und Ausnahme für das personalisierte Gerät, 24 Monate Garantie und Chat mit einem KI-Assistenten.",
  badge: "Konform mit dem polnischen Verbraucherrechtegesetz",
  dateLabel: "Gültig ab · 2026-12-21",
  eyebrow: "[ agb ] · 15 Abschnitte",
  h1: "Allgemeine",
  h1Accent: "Geschäfts­bedingungen",
  intro: "Regeln für Bestellungen, Zahlungen, Lieferung, Rücksendungen und Reklamationen im Onlineshop kalkmate.pl.",
  bindingNote: (
    <>
      Dies ist eine Übersetzung, die zu Ihrer Information bereitgestellt wird. Rechtlich verbindlich ist die
      polnische Fassung — bei Abweichungen hat die <A href="/regulamin">polnische Fassung</A> Vorrang.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Allgemeine Bestimmungen", title: "Allgemeine", accent: "Bestimmungen",
      body: (
        <>
          <P>
            Diese AGB regeln den Verkauf von Produkten im Onlineshop unter der Adresse
            kalkmate.pl, betrieben von <B>Kacper Popko</B>{" "}
            (Ausübung einer gewerblichen Tätigkeit unter der Firma <B>KAJPA Kacper Popko</B>),
            nachfolgend „Verkäufer“ genannt.
          </P>
          <CompanyBox
            rows={[
              { label: "Steuernummer (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Geschäftssitz", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Bestellungen", title: "Bestellungen", accent: "",
      body: (
        <OL>
          <li>Bestellungen werden über die Website kalkmate.pl rund um die Uhr, 7 Tage die Woche, entgegengenommen.</li>
          <li>Mit der Aufgabe einer Bestellung akzeptiert der Käufer diese AGB.</li>
          <li>Nach Aufgabe der Bestellung erhält der Käufer eine Bestätigung an die angegebene E-Mail-Adresse.</li>
          <li>Der Verkäufer behält sich das Recht vor, die Ausführung einer Bestellung in begründeten Fällen abzulehnen.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Preise und Zahlungen", title: "Preise", accent: "und Zahlungen",
      body: (
        <OL>
          <li>Alle auf der Website angegebenen Preise sind Bruttopreise (inkl. Mehrwertsteuer).</li>
          <li>Zahlungen werden über den Dienst Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań) abgewickelt.</li>
          <li>Verfügbare Zahlungsmethoden: Zahlungskarte, BLIK, Banküberweisung sowie weitere im Dienst Przelewy24 verfügbare Methoden.</li>
          <li>
            Zahlungen für Auslandsbestellungen (in EUR) und für KI-Token-Pakete können über Stripe (Stripe Payments Europe
            Ltd., Irland) abgewickelt werden — per Zahlungskarte oder einer anderen im Zahlungsformular angezeigten Methode
            (z. B. Klarna). Beim Rechnungskauf mit Klarna gelten zusätzlich die Bedingungen von Klarna.
          </li>
          <li>
            Eine mit BLIK oder Überweisung zu bezahlende Bestellung, die nicht innerhalb von 30 Tagen nach Aufgabe bezahlt
            wird, wird automatisch storniert. Zuvor kann der Verkäufer eine Zahlungserinnerung senden (siehe §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Abwicklung und Lieferung", title: "Abwicklung", accent: "und Lieferung",
      body: (
        <OL>
          <li>Das Produkt KalkMate wird auf Bestellung in Eigenproduktion hergestellt.</li>
          <li>Die Bearbeitungszeit beträgt bis zu 4 Wochen ab Gutschrift der Zahlung. Die übliche Bearbeitungszeit beträgt 1–2 Wochen.</li>
          <li>Die Lieferung innerhalb Polens erfolgt über InPost (Paketautomat — Paczkomat). Versandkosten innerhalb Polens: 0 PLN.</li>
          <li>Lieferung ins Ausland (EU-Länder): 20 EUR. Lieferung außerhalb der EU: 35 EUR. Auslandssendungen werden von einem vom Verkäufer gewählten Versanddienstleister (z. B. DPD, UPS, GLS) an die angegebene Adresse zugestellt.</li>
          <li>
            Sendungen in Länder außerhalb der Europäischen Union unterliegen der Zollabfertigung im Land des Empfängers. Der
            Verkäufer übermittelt dem Versanddienstleister und den Zollbehörden die für die Abfertigung erforderlichen Daten
            und Dokumente. Produktpreis und Versandkosten enthalten keine Einfuhrabgaben des Empfängerlandes. Zölle,
            Einfuhrsteuern (z. B. Einfuhrumsatzsteuer) sowie Abfertigungsgebühren des Versanddienstleisters oder der
            Zollbehörde trägt der Käufer — ihre Höhe und Freigrenzen richten sich nach dem Recht des Empfängerlandes und
            werden bei der Zustellung vom Versanddienstleister oder der Zollbehörde erhoben. Vor dem Kauf kann der Käufer
            beim Verkäufer die voraussichtlichen Abgaben für sein Land erfragen.
          </li>
          <li>Der Käufer erhält die Sendungsnummer zur Sendungsverfolgung nach dem Versand.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Widerrufsrecht", title: "Recht auf", accent: "Widerruf",
      body: (
        <>
          <P>
            Der Verbraucher hat das Recht, einen Fernabsatzvertrag innerhalb von 14 Kalendertagen
            ohne Angabe von Gründen zu widerrufen, vorbehaltlich der nachstehend beschriebenen Ausnahme.
          </P>
          <Callout title="Ausnahme — auf Bestellung personalisiertes Gerät">
            <CalloutP>
              Jedes KalkMate-Gerät wird vor dem Versand auf Wunsch des Verbrauchers individuell
              personalisiert: (a) Es wird der vom Verbraucher im Bestellformular gewählte Code zur
              Freischaltung der KI-Funktionen aufgespielt und (b) auf das Etikett des jeweiligen Exemplars
              wird der vom Verbraucher angegebene Name/Nickname gedruckt. Gemäß{" "}
              <B>Art. 38 Nr. 3 des polnischen Verbraucherrechtegesetzes vom 30. Mai 2014</B>{" "}
              besteht das Widerrufsrecht nicht bei Waren, die nach den Spezifikationen des Verbrauchers
              hergestellt werden oder seinen individuellen Bedürfnissen dienen. Diese Information sowie das
              Erfordernis einer gesonderten Zustimmung werden dem Verbraucher vor Vertragsschluss im
              Bestellformular mitgeteilt.
            </CalloutP>
            <CalloutP className="mt-3">
              Diese Ausnahme <B>gilt nicht</B> für den Kauf von Paketen
              (Aufladungen) mit KI-Tokens, für die das Widerrufsrecht nach den allgemeinen Regeln gilt.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              Die folgenden Absätze betreffen Fälle, in denen das Widerrufsrecht besteht
              (d. h. andere Käufe als das personalisierte KalkMate-Gerät):
            </P>
          </div>
          <OL>
            <li>Die Widerrufsfrist endet 14 Tage nach dem Tag, an dem der Verbraucher die Ware in Besitz genommen hat.</li>
            <li>Um das Widerrufsrecht auszuüben, muss der Verbraucher den Verkäufer per E-Mail an folgende Adresse über seine Entscheidung informieren: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              Die Ware ist an folgende Adresse zurückzusenden: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              Die Rückzahlung erfolgt innerhalb von 14 Tagen ab dem Tag des Eingangs der zurückgesandten Ware.
              Hat der Verbraucher ausdrücklich verlangt, dass mit der Erbringung einer Dienstleistung (z. B.
              KI-Lösungen) vor Ablauf der Widerrufsfrist begonnen wird, ist der Verkäufer berechtigt, vom
              Erstattungsbetrag die Vergütung für die bis zum Widerruf tatsächlich erbrachten Leistungen
              abzuziehen (Art. 35 des Verbraucherrechtegesetzes), und bei einer zurückgesandten Ware mit
              Gebrauchsspuren, die über das zur Feststellung der Beschaffenheit und Funktionsweise der Ware
              notwendige Maß hinausgehen —
              auch einen dem Wertverlust entsprechenden Betrag (Art. 34 Abs. 4 des Verbraucherrechtegesetzes).
            </li>
            <li>Das Recht auf Reklamation aus gesetzlicher Gewährleistung (rękojmia) und Garantie (§6) besteht unabhängig von den vorstehenden Bestimmungen und wird durch diese nicht eingeschränkt.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Reklamationen und Garantie", title: "Reklamationen", accent: "und Garantie",
      body: (
        <OL>
          <li>Auf die Produkte gewährt der Verkäufer eine Garantie von 24 Monaten ab dem Kaufdatum.</li>
          <li>Reklamationen sind per E-Mail an <B>kontakt@kalkmate.pl</B> unter Angabe der Bestellnummer und einer Beschreibung des Mangels zu melden.</li>
          <li>Der Verkäufer bearbeitet Reklamationen innerhalb von 14 Kalendertagen.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Schutz personenbezogener Daten", title: "Schutz", accent: "der Daten",
      body: (
        <OL>
          <li>Verantwortlicher für die personenbezogenen Daten ist der Verkäufer.</li>
          <li>
            Personenbezogene Daten werden zur Abwicklung von Bestellungen und zur Erbringung der Dienste (Konto, Chat,
            KI-Funktionen, Partnerprogramm) verarbeitet sowie im in der Datenschutzerklärung beschriebenen Umfang auch zu
            statistischen und buchhalterischen Zwecken und, mit Einwilligung, zu Werbezwecken. Empfänger sind u. a.
            Zahlungsdienstleister, Kurierunternehmen, Hosting- und E-Mail-Anbieter sowie Anbieter von KI-Modellen — die
            vollständige Liste finden Sie in der <A href="/de/polityka-prywatnosci#sek-3">Datenschutzerklärung</A>.
          </li>
          <li>Der Käufer hat das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit, Widerspruch und Widerruf der Einwilligung sowie das Recht auf Beschwerde beim Präsidenten des polnischen Datenschutzamtes (UODO).</li>
          <li>
            Die Website verwendet Cookies und Browserspeicher. Das Analysetool Microsoft Clarity (Heatmaps,
            Sitzungsaufzeichnungen) und das Speichern der Besuchsquelle werden ausschließlich nach Erteilung der Einwilligung
            im Cookie-Banner geladen. Besuchsstatistik und anonyme Kaufanalyse funktionieren ohne Cookies. Einzelheiten
            finden Sie in der <A href="/de/polityka-prywatnosci#sek-9">Datenschutzerklärung</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Chat mit dem KI-Assistenten", title: "Chat", accent: "mit dem KI-Assistenten",
      body: (
        <OL>
          <li>
            Auf der Website kalkmate.pl stellt der Verkäufer einen kostenlosen, elektronisch erbrachten Dienst bereit:
            einen Chat mit einem Assistenten, dessen Antworten von <B>künstlicher Intelligenz (KI)</B> generiert werden.
            Der Assistent ist kein Mensch. Er beantwortet Fragen zu Produkten, Bestellungen und zur Funktionsweise des Rechners.
          </li>
          <li>
            Für den Beginn eines Gesprächs sind erforderlich: ein Webbrowser mit aktiviertem JavaScript, die Angabe einer
            E-Mail-Adresse, die Bestätigung, dass der Nutzer kein Bot ist (im Browser durchgeführte Prüfung), sowie die
            Annahme dieses Paragraphen. Der Vertrag über die Erbringung des Dienstes kommt mit Beginn des Gesprächs zustande
            und endet mit dessen Abschluss (Schaltfläche „Beenden“ oder Schließen der Seite). Der Nutzer kann
            die Nutzung des Chats jederzeit beenden.
          </li>
          <li>
            Die Antworten des Assistenten dienen ausschließlich Informationszwecken, können Fehler enthalten und stellen weder
            ein Angebot im Sinne des polnischen Zivilgesetzbuchs noch eine Willenserklärung des Verkäufers dar. Bei Abweichungen
            sind diese AGB, die Produktbeschreibung auf der Website sowie die in der Bestellbestätigung übermittelten
            Informationen maßgeblich. Der Assistent hat keinen Zugriff auf Bestellungen oder Konten — Anliegen zu konkreten
            Bestellungen, Rücksendungen und Reklamationen sind an die Adresse kontakt@kalkmate.pl zu richten.
          </li>
          <li>
            Der Verkäufer kann eine Frage aus dem Chat per E-Mail an die angegebene Adresse beantworten, insbesondere wenn
            der Assistent die Antwort nicht kennt.
          </li>
          <li>
            Es ist untersagt, im Chat rechtswidrige, beleidigende oder die Rechte Dritter verletzende Inhalte zu übermitteln,
            ebenso besonders geschützte Daten, Passwörter, Zahlungskartendaten und den KI-Code des Rechners. Der Verkäufer
            kann ein Gespräch, das gegen diese Regeln verstößt, sperren sowie die Anzahl der Nachrichten begrenzen.
          </li>
          <li>
            Der Assistent kann von sich aus Hilfe anbieten, indem er neben der Chat-Schaltfläche eine kurze Nachricht anzeigt
            (z. B. nach einer gewissen Zeit auf der Seite oder bei der Preisliste). Eine solche Nachricht erscheint höchstens
            zweimal pro Besuch und nach dem Schließen nicht erneut.
          </li>
          <li>
            Der Inhalt der Gespräche, die E-Mail-Adresse und technische Informationen (die Seite, von der die Nachricht
            gesendet wurde, der Browser) werden gespeichert und sind dem Verkäufer sowie von ihm befugten Personen zugänglich,
            um Anfragen zu bearbeiten und den Kundenservice zu verbessern. Hat der Nutzer in Analyse-Cookies eingewilligt,
            werden dem Gespräch außerdem der Verlauf des Besuchs auf der Website (besuchte Unterseiten und angesehene
            Abschnitte) sowie die Kennung der Sitzungsaufzeichnung in Microsoft Clarity zugeordnet. Einzelheiten,
            Rechtsgrundlagen und die Speicherdauer (12 Monate ab der letzten Nachricht) beschreibt die{" "}
            <A href="/de/polityka-prywatnosci#sek-3">Datenschutzerklärung</A>.
          </li>
          <li>
            Personen unter 16 Jahren dürfen den Chat mit Zustimmung eines Elternteils oder des gesetzlichen Vertreters nutzen.
          </li>
          <li>
            Reklamationen zur Funktionsweise des Chats können an kontakt@kalkmate.pl gerichtet werden. Der Verkäufer
            bearbeitet sie innerhalb von 14 Tagen.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Partnerprogramm", title: "Partnerprogramm", accent: "",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Teilnehmer des Partnerprogramms („Partner“) kann jeder registrierte Nutzer des Dienstes kalkmate.pl
            mit bestätigter E-Mail-Adresse sein. Der Partner erstellt im Kundenbereich einen eigenen Partnercode
            (4 bis 16 Zeichen: Buchstaben A–Z und Ziffern).
          </li>
          <li>
            Ein Käufer, der bei der Bestellung einen Partnercode angibt, erhält <B>7% Rabatt</B>{" "}
            auf den Preis der Produkte. Der Partnercode kann nicht mit anderen Rabattgutscheinen kombiniert werden (das
            Bestellformular akzeptiert einen Code). Der Partner kann seinen eigenen Code nicht verwenden.
          </li>
          <li>
            Für jede bezahlte Bestellung mit dem Code erhält der Partner eine Provision, die vom Warenwert nach Rabatt
            ohne Versandkosten berechnet wird. Die Höhe der Provision hängt von der Stufe des Partners ab, die anhand der
            Anzahl der vor der jeweiligen Bestellung mit seinem Code verkauften Stück bestimmt wird:
            <TierTable
              head={["Stufe", "Verkaufte Stück", "Provision"]}
              rows={[
                ["Start", "0–2", "5%"],
                ["Bronze", "3–9", "7%"],
                ["Silber", "10–24", "9%"],
                ["Gold", "25–49", "11%"],
                ["Diamant", "ab 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Provisionen werden in Złoty (PLN) abgerechnet; der Wert von Bestellungen in EUR wird zum festen Kurs von 4,25 PLN für 1 EUR umgerechnet.
            </span>
          </li>
          <li>
            Die Provision wird 30 Tage nach Bezahlung der Bestellung verfügbar. Die Provision wird zurückgebucht, wenn die
            Bestellung storniert, die Zahlung erstattet oder die Zahlung angefochten wird — auch dann, wenn sie bereits
            getauscht oder ausgezahlt wurde; das Guthaben des Partners kann dadurch negativ werden und wird mit künftigen
            Provisionen ausgeglichen.
          </li>
          <li>
            Verfügbare Mittel kann der Partner: (a) in KI-Tokens tauschen — ab 10 PLN, zum Kurs 1 PLN = 65.000 Tokens,
            sofort; (b) per Überweisung auf ein Bankkonto auszahlen lassen — ab 100 PLN, nur wenn der Partner volljährig
            ist. Die Auszahlung erfolgt in der Regel innerhalb von 7 Werktagen. Vor der Auszahlung kann der Verkäufer
            die für die steuerliche Abrechnung erforderlichen Angaben anfordern.
          </li>
          <li>
            Untersagt sind: das Versenden von Spam, das Auftreten als KalkMate oder als Verkäufer, Suchmaschinenwerbung
            auf Suchbegriffe, die die Marke KalkMate enthalten, Empfehlungen an sich selbst sowie fingierte Bestellungen. Bei
            Verstößen kann der Verkäufer den Partnercode deaktivieren und nicht geschuldete Provisionen stornieren.
          </li>
          <li>
            Der Verkäufer kann die Bedingungen des Partnerprogramms mit einer Vorankündigung von 14 Tagen ändern und
            informiert darüber auf der Website. Die Änderungen gelten nicht für Provisionen, die vor ihrem Inkrafttreten
            angefallen sind.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "E-Mails und Newsletter", title: "E-Mail-", accent: "Nachrichten",
      body: (
        <OL>
          <li>
            Im Zusammenhang mit einer Bestellung, einem Konto oder dem Partnerprogramm sendet der Verkäufer Transaktions- und
            Servicenachrichten, insbesondere: Bestell- und Zahlungsbestätigungen, Versand- und Zustellinformationen,
            Rechnungen, Kontonachrichten und wichtige Informationen zu einem Produkt, das der Käufer besitzt. Diese
            Nachrichten sind Teil des Dienstes und enthalten keine Werbung.
          </li>
          <li>
            Bleibt eine mit BLIK oder Überweisung zu bezahlende Bestellung unbezahlt, kann der Verkäufer eine Erinnerung mit
            einem Link zum Abschließen der Zahlung senden. Wird eine Kartenzahlung (Stripe) begonnen, aber nicht abgeschlossen,
            kann der Verkäufer eine Erinnerung senden (höchstens einmal in 7 Tagen an dieselbe Adresse). Personen ohne
            Einwilligung in den Empfang von Werbung (Nr. 6) erhalten die Erinnerung ohne Rabatte oder Werbeinhalte. Bei Personen mit
            einer solchen Einwilligung kann die Erinnerung einen persönlichen Rabattcode nach §13 Nr. 2 enthalten; wird der Code
            nicht genutzt, kann kurz vor seinem Ablauf eine weitere Nachricht folgen. Von solchen Erinnerungen kann man sich
            über den Link in der Nachricht abmelden.
          </li>
          <li>
            Nach Zustellung einer Bestellung kann der Verkäufer eine Bitte um eine Bewertung senden (§11). Von
            Bewertungsanfragen kann man sich über den Link in der Nachricht abmelden.
          </li>
          <li>
            Der Verkäufer sendet außerdem automatische Servicenachrichten zu einer Bestellung, einem Konto oder einem Dienst, ohne
            Werbeinhalte, insbesondere: Hinweis, dass das Paket vorbereitet (verpackt) und versandt wurde, Tipps zur Einrichtung und
            Nutzung des Geräts nach der Zustellung, Hinweis auf ein niedriges KI-Token-Guthaben im Konto, Nachrichten zu einer
            Geschenkkarte (§13 Nr. 4) und zu einer Prämie aus „Freunde werben“ sowie Nachrichten für Teilnehmer des
            Partnerprogramms (§9 — z. B. Verkaufsübersichten und Erinnerungen an ein auszahlbares Guthaben; Übersichten können im
            Kundenbereich abgeschaltet werden).
          </li>
          <li>
            Wer sich über das Formular „Benachrichtigen, wenn verfügbar“ einträgt, erhält eine Nachricht, sobald das Produkt wieder
            verfügbar ist. Die dort angegebene E-Mail-Adresse wird nur zu diesem Zweck verwendet und nach dem Versand der
            Benachrichtigung, spätestens 180 Tage nach dem Eintrag, gelöscht. Der Eintrag ist keine Einwilligung in den Newsletter.
          </li>
          <li>
            Der Newsletter (Neuigkeiten, Aktionen und Gutscheine von KalkMate) ist ein kostenloser elektronischer Dienst, der
            nur an Personen gesendet wird, die gesondert und freiwillig eingewilligt haben — bei der Registrierung, im
            Bestellformular, im Kundenbereich oder über ein Anmeldeformular auf der Website (bestätigt über einen Link an die
            angegebene Adresse). Eine fehlende Einwilligung hat keinen Einfluss auf die Möglichkeit zu bestellen. Im Rahmen des
            Newsletters kann der Verkäufer auch automatische Werbenachrichten senden, insbesondere eine Willkommensserie (bis zu drei
            Nachrichten innerhalb von etwa 7 Tagen nach der Anmeldung), saisonale Kampagnen (z. B. vor dem Abitur/der Matura oder zum
            Schuljahresbeginn), eine Einladung zu „Freunde werben“ (§13 Nr. 3) und Nachrichten mit persönlichen Rabattcodes
            (§13 Nr. 2).
          </li>
          <li>
            Wer sich über ein Formular mit dem Angebot des Materials „30 Matura-Aufgaben“ (PDF) für den Newsletter anmeldet, erhält
            nach Bestätigung der Anmeldung Zugang zu diesem Material. Das Material ist kostenlos und die Einwilligung in den
            Newsletter freiwillig — man kann es herunterladen und sich jederzeit abmelden, ohne den Zugang zur heruntergeladenen Datei
            zu verlieren. Das Material ist urheberrechtlich geschützt und nur für das eigene Lernen bestimmt.
          </li>
          <li>
            Die Einwilligung in den Newsletter kann jederzeit ohne Angabe von Gründen und kostenlos widerrufen werden — über den
            Link „Abmelden“ in jeder Nachricht, im Kundenbereich oder per E-Mail an kontakt@kalkmate.pl. Der Vertrag über den
            Newsletter endet mit dem Widerruf der Einwilligung.
          </li>
          <li>
            Für den Empfang von E-Mails sind eine aktive E-Mail-Adresse und ein E-Mail-Programm oder Browser erforderlich.
            Reklamationen zum Newsletter können an kontakt@kalkmate.pl gerichtet werden; der Verkäufer bearbeitet sie innerhalb
            von 14 Tagen. Die Datenverarbeitung beschreibt die <A href="/de/polityka-prywatnosci#sek-3">Datenschutzerklärung</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Kundenbewertungen", title: "Kunden-", accent: "bewertungen",
      body: (
        <OL>
          <li>
            Auf der Website werden Bewertungen aus zwei Quellen veröffentlicht: (a) im Shop kalkmate.pl gesammelte Bewertungen
            — das Bewertungsformular ist nur über einen persönlichen Link erreichbar, der dem Käufer nach Zustellung einer
            bezahlten Bestellung per E-Mail gesendet wird (Link 60 Tage gültig, eine Bewertung pro Bestellung), sodass der
            Verkäufer prüft, dass der Verfasser das Produkt gekauft und erhalten hat; (b) frühere Kundenbewertungen, die der
            Verkäufer vor dem Start des Shops gesammelt hat (Bewertungsformular und der Marktplatz Allegro), die nur mit
            Einwilligung ihrer Verfasser veröffentlicht werden.
          </li>
          <li>
            Die Kennzeichnung „verifizierter Kauf“ erhalten nur Bewertungen aus Quelle (a) sowie diejenigen Bewertungen aus
            Quelle (b), für die der Verkäufer den Kauf bestätigt hat. Bewertungen ohne diese Kennzeichnung wurden nicht als Kauf
            verifiziert. Auf nicht polnischen Versionen der Website kann der Text eine maschinelle Übersetzung sein — er ist dann
            gekennzeichnet und das Original ist verfügbar.
          </li>
          <li>
            Eine Bewertung aus Quelle (a) enthält eine Bewertung von 1–5 Sternen, optionalen Text (bis 1000 Zeichen) und eine
            Signatur (bis 40 Zeichen, z. B. Vorname und Initiale des Nachnamens). Sie wird nur mit der im Formular erteilten
            Einwilligung des Verfassers veröffentlicht, zusammen mit Signatur, Bewertung und Datum.
          </li>
          <li>
            Der Verkäufer ändert den Inhalt von Bewertungen nicht und gewährt für deren Abgabe keine Rabatte, Tokens oder
            sonstigen Vorteile. Der Verkäufer kann die Veröffentlichung einer Bewertung ablehnen oder sie entfernen, wenn sie:
            nicht das Produkt oder den Kauf betrifft, rechtswidrige, beleidigende oder vulgäre Inhalte, personenbezogene Daten
            anderer Personen, Werbung oder Links enthält oder Rechte Dritter verletzt.
          </li>
          <li>
            Die Gesamtbewertung des Produkts (Durchschnitt und Anzahl) wird aus Bewertungen der Quelle (a) berechnet, sobald es
            mindestens fünf gibt; bis dahin — aus Bewertungen der Quelle (b).
          </li>
          <li>Der Verfasser kann jederzeit per E-Mail an kontakt@kalkmate.pl die Entfernung seiner Bewertung verlangen.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Informative Inhalte und Nutzung", title: "Informative", accent: "Inhalte",
      body: (
        <OL>
          <li>
            Auf der Website veröffentlichte Inhalte, insbesondere Blogbeiträge (kalkmate.pl/blog), die Hilfeseite und die FAQ,
            dienen ausschließlich Informations- und Bildungszwecken. Der Verkäufer bemüht sich um Aktualität und Richtigkeit,
            garantiert jedoch nicht deren Vollständigkeit oder Eignung für einen bestimmten Zweck; in Prüfungsangelegenheiten
            sind die Mitteilungen der polnischen Zentralen Prüfungskommission (CKE) bzw. der zuständigen Prüfungsbehörden maßgeblich.
          </li>
          <li>
            Von den KI-Funktionen (Rechner, AI Chat, Website-Chat) erzeugte Lösungen werden automatisch von KI-Modellen erstellt
            und können Fehler enthalten. Sie unterstützen das Lernen — der Nutzer sollte sie überprüfen. Der Verkäufer garantiert
            keine bestimmten Ergebnisse beim Lernen, bei Tests oder Prüfungen, einschließlich des Abiturs (Matura).
          </li>
          <li>
            <B>KalkMate ist für die Verwendung bei Abitur (Matura), Prüfungen, Klassenarbeiten und Tests nicht zugelassen.</B>{" "}
            Das Mitbringen und Verwenden elektronischer Geräte (einschließlich Rechnern mit drahtloser Verbindung und Kamera)
            während einer Prüfung ist nach den Regeln und Mitteilungen der CKE (und anderer Prüfungsbehörden) verboten und kann
            zur Annullierung der Prüfung führen. Das Gerät ist für das Lernen zu Hause bestimmt. Für eine Nutzung entgegen den
            Prüfungsregeln oder der Schulordnung ist der Nutzer verantwortlich.
          </li>
          <li>
            Die Inhalte der Website (Texte, Fotos, Grafiken, Blogbeiträge) sind urheberrechtlich geschützt. Sie dürfen im Rahmen
            der gesetzlich erlaubten Nutzung verwendet werden, einschließlich Zitaten mit Quellenangabe; jede andere Nutzung
            bedarf der Zustimmung des Verkäufers.
          </li>
          <li>
            <B>Die KalkMate-App</B> (iOS und Android) ist eine kostenlose Ergänzung zum Rechner. Sie verbindet sich nach der
            Kopplung mit dem auf dem Bildschirm des Rechners angezeigten Code per Bluetooth mit dem Rechner und ermöglicht:
            Aufgaben über die Internetverbindung des Smartphones zu senden, wenn der Rechner kein WLAN hat („Internet über das
            Smartphone“), die Einstellungen des Rechners zu ändern, Verlauf, Notizen und Tests anzusehen, Notizen zu
            bearbeiten und die Software des Rechners zu aktualisieren. Erforderlich sind ein Smartphone mit Bluetooth Low
            Energy, die App aus dem App Store oder von Google Play (deren Bedingungen ebenfalls gelten) und ein Rechner mit
            Bluetooth-fähiger Software. Der Rechner funktioniert vollständig auch ohne App (über WLAN); der Verkäufer kann
            die Funktionen der App weiterentwickeln und ändern.
          </li>
          <li>
            Beim „Internet über das Smartphone“ leitet die App nur verschlüsselte Daten zwischen Rechner und KalkMate-Server
            weiter, ohne Einblick in deren Inhalt (Datenverarbeitung — Datenschutzerklärung, Punkt 3.19). Die KI-Funktionen
            gelten wie über WLAN (einschließlich der Abrechnung von KI-Tokens über das Konto). Die Daten werden über die
            Internetverbindung des Smartphones übertragen — etwaige Kosten des Mobilfunkanbieters für die Datenübertragung
            trägt der Nutzer gemäß seinem Tarif (eine Aufgabe mit Foto umfasst meist einige hundert KB, ein Software-Update
            einige MB).
          </li>
          <li>
            Ein Software-Update über das Smartphone muss immer am Rechner bestätigt werden; der Rechner installiert nur vom
            Verkäufer signierte Software und prüft vor der Installation den Akkustand. Wenn Sie in den Einstellungen des
            Rechners den Update-Kanal „Beta“ wählen, erhalten Sie Testversionen, die Fehler enthalten können; Sie können
            jederzeit zum stabilen Kanal zurückkehren.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Rabattcodes, Empfehlungen und Geschenkkarten", title: "Rabattcodes", accent: "und Geschenkkarten",
      body: (
        <OL>
          <li>
            <B>Rabattcodes — allgemeine Regeln.</B> Ein Rabattcode wird vor der Zahlung im Bestellformular eingegeben. Pro
            Bestellung kann ein Code verwendet werden (Rabattcode, Partnercode, Empfehlungscode oder Geschenkkarte). Der Rabatt gilt
            für den Preis der Produkte, nicht für die Versandkosten. Codes können nicht in Bargeld oder andere Leistungen umgetauscht
            werden; die Bedingungen eines Codes (Rabatthöhe, Gültigkeit, Anzahl der Nutzungen, ggf. Bindung an eine E-Mail-Adresse)
            stehen in der Nachricht oder dem Hinweis, mit dem der Code bereitgestellt wurde. Der Rabatt wird gewährt, wenn der Code
            bei Beginn der Zahlung gültig ist.
          </li>
          <li>
            <B>Persönliche Codes in Nachrichten.</B> Persönliche Rabattcodes (z. B. in einer Erinnerung an eine nicht abgeschlossene
            Zahlung — §10 Nr. 2, oder in der Willkommensserie des Newsletters — §10 Nr. 6) sendet der Verkäufer nur an Personen, die
            in den Empfang von Werbung auf elektronischem Weg eingewilligt haben. Der Code in einer Zahlungserinnerung senkt den
            Preis um 5 %, ist 4 Tage ab Versand gültig (genaues Ablaufdatum und Uhrzeit stehen in der Nachricht), einmalig nutzbar
            und <B>an die E-Mail-Adresse gebunden</B>, an die er gesendet wurde — er funktioniert nur bei einer Bestellung mit
            dieser Adresse. An dieselbe E-Mail-Adresse sendet der Verkäufer höchstens einen solchen Code innerhalb von 30 Tagen. Ein
            Anspruch auf Erhalt eines Codes besteht nicht.
          </li>
          <li>
            <B>„Freunde werben“.</B> Kunden mit Konto und bezahlter Bestellung erhalten einen persönlichen Empfehlungscode (im
            Kundenbereich; eine Einladung per E-Mail nur mit Einwilligung in Werbung). Die geworbene Person, die den Code eingibt
            oder über den Empfehlungslink kommt, erhält 5 % Rabatt auf ihren ersten Einkauf im Shop. Der Werbende erhält als Prämie
            500.000 KI-Tokens, die seinem Kontoguthaben gutgeschrieben werden, sobald die Bestellung der geworbenen Person bezahlt
            ist, seit der Zahlung 14 Tage vergangen sind und die Bestellung in dieser Zeit nicht storniert oder zurückgegeben wurde
            (auch nicht durch Widerruf oder Reklamation). Keine Prämie gibt es für die Selbstempfehlung (Bestellung aus dem Konto
            oder mit der E-Mail-Adresse des Werbenden) oder wenn die geworbene Person bereits früher gekauft hat. Tokens können nicht
            in Bargeld umgetauscht werden. „Freunde werben“ ist vom Partnerprogramm (§9) getrennt.
          </li>
          <li>
            <B>Geschenkkarten.</B> Eine Geschenkkarte kann unter kalkmate.pl/karta-podarunkowa über einen gewählten Betrag (50 PLN
            bis 2.000 PLN) gekauft und in Złoty bezahlt werden. Der Käufer gibt Name und E-Mail-Adresse des Beschenkten, eine
            optionale Widmung und das Versanddatum an (spätestens 365 Tage nach dem Kauf). Nach Zahlungseingang erhält der Käufer
            eine Bestätigung mit dem Kartencode, der Beschenkte am gewählten Tag (gegen 9:00 Uhr polnischer Zeit) eine Nachricht mit
            dem Code. Die Karte ist 12 Monate ab dem Versand an den Beschenkten gültig (Datum in der Nachricht), einmalig nutzbar
            und dient der Bezahlung einer Bestellung im Shop kalkmate.pl in PLN. Übersteigt der Kartenwert den Bestellpreis, verfällt
            der Überschuss (zu zahlen bleibt der Mindestbetrag des Zahlungsdienstleisters von 2 PLN). Die Karte kann nicht in
            Bargeld umgetauscht werden; ein nach Ablauf ungenutzter Wert wird nicht erstattet. Ein Käufer, der Verbraucher ist, kann
            vom Kauf der Karte innerhalb von 14 Tagen nach dem Kauf zurücktreten, sofern die Karte nicht genutzt wurde — der
            Verkäufer erstattet dann den gezahlten Betrag und sperrt die Karte. Der Käufer ist für die Richtigkeit der
            E-Mail-Adresse des Beschenkten verantwortlich.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Schlussbestimmungen", title: "Abschließende", accent: "Bestimmungen",
      body: (
        <OL>
          <li>In Angelegenheiten, die in diesen AGB nicht geregelt sind, gelten die Vorschriften des polnischen Zivilgesetzbuchs, des Verbraucherrechtegesetzes sowie des Gesetzes über die Erbringung elektronischer Dienstleistungen.</li>
          <li>
            Der Verkäufer kann diese AGB aus wichtigen Gründen ändern (z. B. Gesetzesänderungen, Änderungen der Zahlungs- oder
            Versandarten, neue Dienste). Änderungen treten am Tag ihrer Veröffentlichung auf der Website in Kraft; Nutzer mit
            Konto oder fortlaufenden Diensten (z. B. Newsletter) werden per E-Mail informiert. Für Verträge, die vor Inkrafttreten
            einer Änderung geschlossen wurden, gelten die AGB in der am Tag des Vertragsschlusses geltenden Fassung.
          </li>
          <li>
            Streitigkeiten mit Unternehmern entscheidet das für den Sitz des Verkäufers zuständige Gericht. Streitigkeiten mit
            Verbrauchern entscheidet das nach den allgemeinen Vorschriften zuständige Gericht; Verbrauchern wird dadurch nicht der
            Schutz der zwingenden Vorschriften des Rechts ihres gewöhnlichen Aufenthaltsstaates entzogen. Verbraucher können
            außerdem außergerichtliche Beschwerde- und Rechtsbehelfsverfahren nutzen, z. B. Verbraucherschlichtungsstellen oder
            Verbraucherzentralen.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "Änderungshistorie", title: "Änderungs-", accent: "historie",
      body: (
        <>
          <P>Fassung der AGB vom 21. Dezember 2026. Frühere Änderungen:</P>
          <OL>
            <li><B>2026-12-21</B> — §12 KalkMate-App (Bluetooth, „Internet über das Smartphone“, Updates über das Smartphone, Beta-Kanal).</li>
            <li><B>2026-12-19</B> — §10 automatische Nachrichten (Service und Werbung), Zahlungserinnerung mit Rabattcode für Personen mit Einwilligung, „Benachrichtigen, wenn verfügbar“, Material „30 Matura-Aufgaben“; neuer §13 (Rabattcodes, „Freunde werben“, Geschenkkarten); bisherige §13–14 sind jetzt §14–15.</li>
            <li><B>2026-12-14</B> — §3 Zahlungen über Stripe/Klarna und Stornierung unbezahlter Bestellungen; §4 Auslandsversand und Zoll; §7 aktualisierte Datenschutzregeln; neue §10 (E-Mails und Newsletter), §11 (Kundenbewertungen), §12 (informative Inhalte, Blog, Verbot der Nutzung bei Prüfungen); §13 Regeln für Änderungen und Gerichtsstand für Verbraucher.</li>
            <li><B>2026-10-28</B> — §9 Partnerprogramm.</li>
            <li><B>2026-01-01</B> — erste Fassung der AGB.</li>
          </OL>
          <P>Frühere Fassungen stellt der Verkäufer auf Anfrage zur Verfügung (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Vielen Dank für Ihr Vertrauen und den Kauf von KalkMate. Bei Fragen zu Ihrer Bestellung,
      einer Rücksendung oder einer Reklamation sind wir unter kontakt@kalkmate.pl für Sie da.
    </>
  ),
  footerNote: "Gültig ab · 2026-12-21 · Fassung 2026-12-21 (§12 KalkMate-App; Änderungshistorie in §15)",
  otherDocLabel: "→ Datenschutzerklärung",
  homeLabel: "← Startseite",
};

export default doc;
