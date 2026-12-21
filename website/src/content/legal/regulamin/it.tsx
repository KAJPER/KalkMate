import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie wloskie pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "Termini e condizioni: ordini, resi e garanzia | KalkMate",
  metaDescription:
    "Termini e condizioni del negozio KalkMate: ordini, pagamenti (Przelewy24, carta), spedizione (InPost gratuita in Polonia), diritto di recesso e l’eccezione per il dispositivo personalizzato, 24 mesi di garanzia e chat con l’assistente IA.",
  badge: "Conforme alla legge polacca sui diritti dei consumatori",
  dateLabel: "In vigore dal · 2026-12-21",
  eyebrow: "[ termini ] · 15 sezioni",
  h1: "Termini",
  h1Accent: "e condizioni",
  intro: "Regole per l’effettuazione degli ordini, i pagamenti, la consegna, i resi e i reclami nel negozio online kalkmate.pl.",
  bindingNote: (
    <>
      La presente traduzione è fornita a titolo puramente informativo. Fa fede esclusivamente la versione
      polacca dei presenti termini e condizioni: in caso di discrepanze tra i due testi prevale la{" "}
      <A href="/regulamin">versione polacca</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Disposizioni generali", title: "Disposizioni", accent: "generali",
      body: (
        <>
          <P>
            I presenti termini e condizioni disciplinano la vendita di prodotti nel negozio online
            disponibile all’indirizzo kalkmate.pl, gestito da <B>Kacper Popko</B>{" "}
            che esercita attività d’impresa con la denominazione <B>KAJPA Kacper Popko</B>,
            di seguito denominato «Venditore».
          </P>
          <CompanyBox
            rows={[
              { label: "Partita IVA polacca (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Sede legale", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Ordini", title: "Ordini", accent: "",
      body: (
        <OL>
          <li>Gli ordini vengono accettati tramite il sito web kalkmate.pl 24 ore su 24, 7 giorni su 7.</li>
          <li>L’effettuazione dell’ordine equivale all’accettazione dei presenti termini e condizioni.</li>
          <li>Dopo aver effettuato l’ordine, l’Acquirente riceve una conferma all’indirizzo e-mail indicato.</li>
          <li>Il Venditore si riserva il diritto di rifiutare l’evasione di un ordine in casi giustificati.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Prezzi e pagamenti", title: "Prezzi", accent: "e pagamenti",
      body: (
        <OL>
          <li>Tutti i prezzi indicati sul sito sono prezzi lordi (IVA inclusa).</li>
          <li>I pagamenti sono gestiti dal servizio Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Metodi di pagamento disponibili: carta di pagamento, BLIK, bonifico bancario e altri metodi disponibili nel servizio Przelewy24.</li>
          <li>
            I pagamenti degli ordini internazionali (in EUR) e dei pacchetti di token IA possono essere gestiti da Stripe
            (Stripe Payments Europe Ltd., Irlanda) — con carta di pagamento o con un altro metodo indicato nel modulo di
            pagamento (ad es. Klarna). Per il pagamento posticipato Klarna si applicano inoltre le condizioni di Klarna.
          </li>
          <li>
            Un ordine da pagare con BLIK o bonifico che non viene pagato entro 30 giorni dalla sua effettuazione viene
            annullato automaticamente. Prima di tale termine il Venditore può inviare un promemoria di pagamento (cfr. §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Evasione e consegna", title: "Evasione", accent: "e consegna",
      body: (
        <OL>
          <li>Il prodotto KalkMate è fabbricato su ordinazione, come produzione propria del Venditore.</li>
          <li>Il termine di evasione è di massimo 4 settimane dal momento dell’accredito del pagamento. Il tempo di evasione standard è di 1–2 settimane.</li>
          <li>La consegna in Polonia avviene tramite InPost (armadietto automatico Paczkomat). Costo di consegna in Polonia: 0 PLN.</li>
          <li>Consegna all’estero (paesi dell’UE): 20 EUR. Consegna fuori dall’UE: 35 EUR. Le spedizioni internazionali vengono consegnate all’indirizzo indicato da un corriere scelto dal Venditore (ad es. DPD, UPS, GLS).</li>
          <li>
            Le spedizioni verso paesi al di fuori dell’Unione europea sono soggette a sdoganamento nel paese del destinatario.
            Il Venditore trasmette al corriere e alle autorità doganali i dati e i documenti necessari allo sdoganamento. Il
            prezzo del prodotto e il costo di consegna non comprendono gli oneri all’importazione del paese del destinatario.
            Dazi doganali, imposte all’importazione (ad es. IVA all’importazione) e commissioni del corriere o per lo
            sdoganamento sono a carico dell’Acquirente — il loro importo e le soglie di esenzione dipendono dalla legge del
            paese del destinatario e sono riscossi dal corriere o dall’ufficio doganale alla consegna. Prima dell’acquisto
            l’Acquirente può chiedere al Venditore una stima degli oneri per il proprio paese.
          </li>
          <li>L’Acquirente riceve il numero di tracciamento della spedizione dopo l’invio.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Diritto di recesso", title: "Diritto", accent: "di recesso",
      body: (
        <>
          <P>
            Il Consumatore ha il diritto di recedere dal contratto concluso a distanza entro 14 giorni
            di calendario senza indicarne il motivo, fatta salva l’eccezione descritta di seguito.
          </P>
          <Callout title="Eccezione — dispositivo personalizzato su ordinazione">
            <CalloutP>
              Ogni esemplare del dispositivo KalkMate viene personalizzato individualmente su richiesta del
              Consumatore prima della spedizione: (a) vi viene caricato il codice di sblocco delle funzioni IA
              scelto dal Consumatore nel modulo d’ordine e (b) sull’etichetta dell’esemplare viene stampato il
              nome/nickname indicato dal Consumatore. Ai sensi{" "}
              <B>dell’art. 38, punto 3, della legge polacca del 30 maggio 2014 sui diritti dei consumatori</B>,
              il diritto di recesso non si applica ai beni prodotti secondo le specifiche del consumatore o
              destinati a soddisfare le sue esigenze individualizzate. Tale informazione e la richiesta di un
              consenso separato vengono presentate al Consumatore prima della conclusione del contratto, nel
              modulo d’ordine.
            </CalloutP>
            <CalloutP className="mt-3">
              Tale eccezione <B>non riguarda</B> gli acquisti di pacchetti
              (ricariche) di token IA, per i quali il diritto di recesso si applica secondo le regole generali.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              I commi seguenti riguardano i casi in cui il diritto di recesso spetta
              (ossia gli acquisti diversi dal dispositivo KalkMate personalizzato):
            </P>
          </div>
          <OL>
            <li>Il termine per recedere dal contratto scade dopo 14 giorni dal giorno in cui il Consumatore è entrato in possesso del bene.</li>
            <li>Per esercitare il diritto di recesso, il Consumatore deve informare il Venditore della propria decisione via e-mail all’indirizzo: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              Il bene deve essere restituito all’indirizzo: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              Il rimborso del pagamento avviene entro 14 giorni dal giorno di ricevimento del bene restituito.
              Se il Consumatore ha espressamente richiesto l’inizio della prestazione del servizio (ad es. soluzioni IA)
              prima della scadenza del termine di recesso, il Venditore ha il diritto di trattenere dall’importo del
              rimborso il corrispettivo per i servizi effettivamente prestati fino al momento del recesso (art. 35 della
              legge polacca sui diritti dei consumatori) e, nel caso di un bene restituito che presenti segni d’uso
              eccedenti quanto necessario per stabilire la natura e il funzionamento del bene, anche un importo
              corrispondente alla diminuzione del suo valore (art. 34, comma 4, della legge polacca sui diritti dei consumatori).
            </li>
            <li>Il diritto di reclamo a titolo di garanzia legale (rękojmia) e di garanzia convenzionale (§6) spetta indipendentemente dalle disposizioni di cui sopra e non è da esse limitato.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Reclami e garanzia", title: "Reclami", accent: "e garanzia",
      body: (
        <OL>
          <li>I prodotti sono coperti dalla garanzia del Venditore per un periodo di 24 mesi dalla data di acquisto.</li>
          <li>I reclami devono essere inviati via e-mail all’indirizzo: <B>kontakt@kalkmate.pl</B>, indicando il numero d’ordine e la descrizione del difetto.</li>
          <li>Il Venditore esamina i reclami entro 14 giorni di calendario.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Protezione dei dati personali", title: "Protezione", accent: "dei dati",
      body: (
        <OL>
          <li>Titolare del trattamento dei dati personali è il Venditore.</li>
          <li>
            I dati personali sono trattati ai fini dell’evasione degli ordini e della prestazione dei servizi (account, chat,
            funzioni IA, programma partner) e, nella misura descritta nell’Informativa sulla privacy, anche per finalità
            statistiche e contabili e, previo consenso, di marketing. Tra i destinatari figurano gli operatori di pagamento, i
            corrieri, i fornitori di hosting e di posta elettronica e i fornitori di modelli di IA — l’elenco completo è
            riportato nella <A href="/it/polityka-prywatnosci#sek-3">Informativa sulla privacy</A>.
          </li>
          <li>L’Acquirente ha il diritto di accesso ai propri dati, di rettifica, di cancellazione, di limitazione del trattamento, alla portabilità dei dati, di opposizione e di revoca del consenso, nonché il diritto di proporre reclamo al Presidente dell’Ufficio polacco per la protezione dei dati personali (UODO).</li>
          <li>
            Il sito utilizza cookie e la memoria del browser. Lo strumento di analisi Microsoft Clarity (mappe di calore,
            registrazioni delle sessioni) e la memorizzazione della fonte di traffico vengono caricati esclusivamente previo
            consenso espresso nel banner dei cookie. Le statistiche delle visite e l’analisi anonima degli acquisti
            funzionano senza cookie. I dettagli sono riportati nella{" "}
            <A href="/it/polityka-prywatnosci#sek-9">Informativa sulla privacy</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Chat con l’assistente IA", title: "Chat", accent: "con l’assistente IA",
      body: (
        <OL>
          <li>
            Sul sito kalkmate.pl il Venditore mette a disposizione un servizio gratuito prestato per via elettronica:
            una chat con un assistente le cui risposte sono generate da un’<B>intelligenza artificiale (IA)</B>.
            L’assistente non è una persona. Risponde a domande sui prodotti, sugli ordini e sul funzionamento della calcolatrice.
          </li>
          <li>
            Per avviare una conversazione sono necessari: un browser con JavaScript attivato, l’indicazione di un
            indirizzo e-mail, la conferma che l’utente non è un automa (verifica eseguita nel browser) e
            l’accettazione del presente paragrafo. Il contratto di prestazione del servizio si conclude al momento
            dell’avvio della conversazione e si scioglie al momento della sua conclusione (pulsante «Termina» o
            chiusura della pagina). L’utente può smettere di utilizzare la chat in qualsiasi momento.
          </li>
          <li>
            Le risposte dell’assistente hanno carattere esclusivamente informativo, possono contenere errori e non
            costituiscono un’offerta ai sensi del Codice civile polacco né una dichiarazione di volontà del Venditore.
            In caso di discrepanze fanno fede i presenti termini e condizioni, la descrizione del prodotto sul sito e
            le informazioni fornite nella conferma d’ordine. L’assistente non ha accesso agli ordini né agli account —
            le questioni relative a specifici ordini, resi e reclami vanno indirizzate a kontakt@kalkmate.pl.
          </li>
          <li>
            Il Venditore può rispondere a una domanda posta in chat con un messaggio e-mail all’indirizzo indicato,
            in particolare quando l’assistente non conosce la risposta.
          </li>
          <li>
            È vietato inviare nella chat contenuti illeciti, offensivi o lesivi dei diritti di terzi, nonché dati
            particolarmente protetti, password, dati di carte di pagamento e il codice IA della calcolatrice. Il
            Venditore può bloccare una conversazione che violi tali regole e applicare limiti al numero di messaggi.
          </li>
          <li>
            L’assistente può offrire spontaneamente il proprio aiuto mostrando un breve messaggio accanto al pulsante
            della chat (ad es. dopo un certo tempo trascorso sul sito o in corrispondenza del listino prezzi). Tale
            messaggio compare al massimo due volte nel corso di una visita e non ricompare dopo essere stato chiuso.
          </li>
          <li>
            Il contenuto delle conversazioni, l’indirizzo e-mail e le informazioni tecniche (pagina da cui è stato
            inviato il messaggio, browser) vengono registrati e sono accessibili al Venditore e alle persone da questi
            autorizzate, al fine di gestire le richieste e migliorare l’assistenza clienti. Se l’utente ha acconsentito
            ai cookie analitici, alla conversazione vengono associati anche il percorso della visita sul sito (pagine
            visitate e sezioni visualizzate) e l’identificativo della registrazione della sessione in Microsoft Clarity.
            I dettagli, le basi giuridiche e il periodo di conservazione (12 mesi dall’ultimo messaggio) sono descritti
            nella{" "}
            <A href="/it/polityka-prywatnosci#sek-3">Informativa sulla privacy</A>.
          </li>
          <li>
            Le persone che non hanno compiuto 16 anni possono utilizzare la chat con il consenso di un genitore o di un tutore legale.
          </li>
          <li>
            I reclami relativi al funzionamento della chat possono essere inviati a kontakt@kalkmate.pl. Il Venditore
            li esamina entro 14 giorni.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Programma partner", title: "Programma", accent: "partner",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Può partecipare al programma partner («Partner») qualsiasi utente registrato del sito kalkmate.pl
            con indirizzo e-mail confermato. Il Partner crea nell’area clienti un unico codice partner personale
            (da 4 a 16 caratteri: lettere A–Z e cifre).
          </li>
          <li>
            L’Acquirente che inserisce un codice partner al momento dell’ordine ottiene uno <B>sconto del 7%</B>{" "}
            sul prezzo dei prodotti. Il codice partner non è cumulabile con altri buoni sconto (il modulo d’ordine
            accetta un solo codice). Il Partner non può utilizzare il proprio codice.
          </li>
          <li>
            Per ogni ordine pagato con il codice, il Partner riceve una commissione calcolata sul valore dei prodotti
            dopo lo sconto, spese di spedizione escluse. L’entità della commissione dipende dal livello del Partner,
            determinato in base al numero di unità vendute con il suo codice prima dell’ordine in questione:
            <TierTable
              head={["Livello", "Unità vendute", "Commissione"]}
              rows={[
                ["Start", "0–2", "5%"],
                ["Bronzo", "3–9", "7%"],
                ["Argento", "10–24", "9%"],
                ["Oro", "25–49", "11%"],
                ["Diamante", "da 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Le commissioni sono conteggiate in zloty (PLN); il valore degli ordini in EUR è convertito al tasso fisso di 4,25 PLN per 1 EUR.
            </span>
          </li>
          <li>
            La commissione diventa disponibile 30 giorni dopo il pagamento dell’ordine. La commissione viene stornata
            in caso di annullamento dell’ordine, rimborso del pagamento o contestazione relativa al pagamento — anche
            qualora sia già stata convertita o pagata; il saldo del Partner può in tal caso diventare negativo e viene
            compensato con le commissioni successive.
          </li>
          <li>
            Il Partner può utilizzare i fondi disponibili per: (a) convertirli in token IA — a partire da 10 PLN, al
            tasso di 1 PLN = 65 000 token, immediatamente; (b) prelevarli tramite bonifico su un conto bancario — a
            partire da 100 PLN, solo se il Partner è maggiorenne. Il pagamento viene effettuato di norma entro 7 giorni
            lavorativi. Prima del pagamento il Venditore può richiedere i dati necessari agli adempimenti fiscali.
          </li>
          <li>
            È vietato: inviare spam, spacciarsi per KalkMate o per il Venditore, pubblicare annunci sui motori di
            ricerca per parole chiave contenenti il marchio KalkMate, utilizzare il proprio codice a proprio favore
            ed effettuare ordini fittizi. In caso di violazioni il Venditore può disattivare il codice partner e
            annullare le commissioni non dovute.
          </li>
          <li>
            Il Venditore può modificare le condizioni del programma partner con un preavviso di 14 giorni, dandone
            comunicazione sul sito. Le modifiche non riguardano le commissioni maturate prima della loro entrata in vigore.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "E-mail e newsletter", title: "Messaggi", accent: "e-mail",
      body: (
        <OL>
          <li>
            In relazione a un ordine, a un account o al programma partner, il Venditore invia messaggi transazionali e di
            servizio, in particolare: conferme dell’ordine e del pagamento, informazioni sulla spedizione e sulla consegna,
            fatture, messaggi relativi all’account e informazioni importanti su un prodotto posseduto dall’Acquirente. Tali
            messaggi fanno parte del servizio e non contengono pubblicità.
          </li>
          <li>
            Se un ordine da pagare con BLIK o bonifico rimane non pagato, il Venditore può inviare un promemoria con un link per
            completare il pagamento. Se un pagamento con carta (Stripe) viene avviato ma non completato, il Venditore può inviare
            un promemoria (non più di una volta ogni 7 giorni allo stesso indirizzo). Le persone che non hanno acconsentito a
            ricevere informazioni commerciali (punto 6) ricevono il promemoria senza sconti né pubblicità. Le persone che hanno
            prestato tale consenso possono ricevere un promemoria contenente un codice sconto personale ai sensi del §13,
            punto 2, e — se il codice non viene utilizzato — un ulteriore messaggio poco prima della sua scadenza. È possibile
            disiscriversi da tali promemoria tramite il link contenuto nel messaggio.
          </li>
          <li>
            Dopo la consegna di un ordine il Venditore può inviare una richiesta di recensione (§11). È possibile disiscriversi
            dalle richieste di recensione tramite il link contenuto nel messaggio.
          </li>
          <li>
            Il Venditore invia inoltre messaggi di servizio automatici relativi a un ordine, a un account o a un servizio, privi
            di pubblicità, in particolare: l’avviso che il pacco è in preparazione (imballaggio) ed è stato spedito, consigli
            sulla configurazione e sull’uso del dispositivo dopo la consegna, un avviso quando il saldo di token IA dell’account
            è basso, messaggi relativi a una carta regalo (§13, punto 4) e a un premio «Invita un amico», nonché messaggi per i
            partecipanti al programma partner (§9 — ad es. riepiloghi delle vendite e promemoria su un saldo disponibile per il
            pagamento; i partner possono disattivare i riepiloghi nell’area clienti).
          </li>
          <li>
            Chi si iscrive tramite il modulo «Avvisami quando disponibile» riceve un unico messaggio quando il prodotto torna
            disponibile. L’indirizzo e-mail indicato in tale modulo è utilizzato esclusivamente a questo scopo e viene
            cancellato dopo l’invio dell’avviso e comunque al più tardi 180 giorni dopo l’iscrizione. L’iscrizione non
            costituisce consenso alla newsletter.
          </li>
          <li>
            La newsletter (novità KalkMate, promozioni e buoni sconto) è un servizio elettronico gratuito inviato esclusivamente
            alle persone che hanno prestato un consenso separato e volontario — in fase di registrazione, nel modulo d’ordine,
            nell’area clienti o in un modulo di iscrizione sul sito (confermato tramite un link inviato all’indirizzo indicato).
            Il mancato consenso non incide sulla possibilità di effettuare un ordine. Nell’ambito della newsletter il Venditore
            può inviare anche messaggi commerciali automatici, in particolare una serie di benvenuto (fino a tre messaggi entro
            circa 7 giorni dall’iscrizione), campagne stagionali (ad es. prima dell’esame di maturità polacco — la matura — o
            dell’inizio dell’anno scolastico), un invito al programma «Invita un amico» (§13, punto 3) e messaggi con codici
            sconto personali (§13, punto 2).
          </li>
          <li>
            Chi si iscrive alla newsletter tramite un modulo che offre il materiale «30 esercizi della matura» (PDF) vi accede
            dopo aver confermato l’iscrizione. Il materiale è gratuito e il consenso alla newsletter è volontario — è possibile
            scaricarlo e disiscriversi in qualsiasi momento senza perdere l’accesso al file scaricato. Il materiale è protetto
            dal diritto d’autore ed è destinato esclusivamente allo studio personale.
          </li>
          <li>
            Il consenso alla newsletter può essere revocato in qualsiasi momento, senza indicarne il motivo e gratuitamente —
            tramite il link «disiscriviti» presente in ogni messaggio, nell’area clienti o scrivendo a kontakt@kalkmate.pl. Il
            contratto di prestazione del servizio di newsletter si scioglie al momento della revoca del consenso.
          </li>
          <li>
            Per ricevere i messaggi e-mail sono necessari un indirizzo e-mail attivo e un programma di posta o un browser. I
            reclami relativi alla newsletter possono essere inviati a kontakt@kalkmate.pl; il Venditore li esamina entro 14
            giorni. Il trattamento dei dati è descritto nella{" "}
            <A href="/it/polityka-prywatnosci#sek-3">Informativa sulla privacy</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Recensioni dei clienti", title: "Recensioni", accent: "dei clienti",
      body: (
        <OL>
          <li>
            Il sito presenta recensioni provenienti da due fonti: (a) recensioni raccolte nel negozio kalkmate.pl — il modulo
            di recensione è accessibile esclusivamente tramite un link personale inviato via e-mail all’Acquirente dopo la
            consegna di un ordine pagato (link valido 60 giorni, una recensione per ordine), il che consente al Venditore di
            verificare che l’autore abbia acquistato e ricevuto il prodotto; (b) recensioni precedenti di clienti raccolte dal
            Venditore prima dell’avvio del negozio (modulo di recensione e piattaforma Allegro), pubblicate esclusivamente con
            il consenso dei loro autori.
          </li>
          <li>
            Il contrassegno «acquisto verificato» viene attribuito solo alle recensioni della fonte (a) e alle recensioni della
            fonte (b) per le quali il Venditore ha confermato l’acquisto. Le recensioni prive del contrassegno non sono state
            verificate quanto all’acquisto. Nelle versioni non polacche del sito il testo della recensione può essere una
            traduzione automatica — in tal caso è contrassegnato come tale e l’originale è disponibile.
          </li>
          <li>
            Una recensione della fonte (a) comprende una valutazione da 1 a 5 stelle, un testo facoltativo (fino a 1000
            caratteri) e una firma (fino a 40 caratteri, ad es. nome e iniziale del cognome). Viene pubblicata esclusivamente
            con il consenso dell’autore espresso nel modulo, insieme alla firma, alla valutazione e alla data.
          </li>
          <li>
            Il Venditore non modifica il contenuto delle recensioni e non concede sconti, token o altri vantaggi in cambio del
            loro rilascio. Il Venditore può rifiutare la pubblicazione o rimuovere una recensione che: non riguardi il prodotto
            o l’acquisto, contenga contenuti illeciti, offensivi o volgari, dati personali di altre persone, pubblicità o link,
            oppure violi diritti di terzi.
          </li>
          <li>
            La valutazione complessiva del prodotto (media e numero di recensioni) è calcolata sulle recensioni della fonte (a)
            quando ve ne sono almeno cinque; fino ad allora — sulle recensioni della fonte (b).
          </li>
          <li>L’autore può in qualsiasi momento chiedere la rimozione della propria recensione scrivendo a kontakt@kalkmate.pl.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Contenuti informativi e regole d’uso", title: "Contenuti", accent: "informativi",
      body: (
        <OL>
          <li>
            I contenuti pubblicati sul sito, in particolare gli articoli del blog (kalkmate.pl/blog), la pagina di assistenza e
            le FAQ, hanno carattere esclusivamente informativo ed educativo. Il Venditore si impegna a mantenerli aggiornati e
            corretti, ma non ne garantisce la completezza né l’idoneità a uno scopo particolare; in materia di esami prevalgono
            le comunicazioni della Commissione centrale d’esame polacca (CKE) e delle autorità d’esame competenti.
          </li>
          <li>
            Le soluzioni generate dalle funzioni IA (calcolatrice, Chat IA, chat sul sito) sono prodotte automaticamente da
            modelli di intelligenza artificiale e possono contenere errori. Servono a supportare lo studio — l’utente deve
            verificarle. Il Venditore non garantisce alcun risultato particolare nello studio, nelle verifiche o negli esami,
            compresa la matura.
          </li>
          <li>
            <B>KalkMate non è ammesso durante la matura, gli esami, le verifiche o le interrogazioni.</B> Portare e utilizzare
            dispositivi elettronici (comprese calcolatrici dotate di connettività wireless e fotocamera) durante un esame è
            vietato dalle regole e dalle comunicazioni della CKE (nonché dalle regole di altre autorità d’esame) e può comportare
            l’annullamento dell’esame. Il dispositivo è destinato allo studio a casa. L’utente è responsabile dell’uso del
            dispositivo in violazione delle regole d’esame o del regolamento scolastico.
          </li>
          <li>
            I contenuti del sito (testi, foto, grafiche, articoli del blog) sono protetti dal diritto d’autore. Possono essere
            utilizzati nei limiti dell’uso consentito dalla legge, compresa la citazione di estratti con indicazione della fonte;
            qualsiasi altro utilizzo richiede il consenso del Venditore.
          </li>
          <li>
            <B>L’app mobile KalkMate</B> (iOS e Android) è un complemento gratuito della calcolatrice. Si collega alla
            calcolatrice tramite Bluetooth dopo l’abbinamento con il codice visualizzato sullo schermo della
            calcolatrice e consente di: inviare esercizi tramite la connessione internet del telefono quando la
            calcolatrice non ha il Wi-Fi («Internet tramite telefono»), modificare le impostazioni della calcolatrice,
            consultare la cronologia, le note e le verifiche, modificare le note e aggiornare il software della
            calcolatrice. Servono un telefono con Bluetooth Low Energy, l’app scaricata dall’App Store o da Google
            Play (si applicano anche le condizioni di tali store) e una calcolatrice con software che supporta il
            Bluetooth. La calcolatrice funziona pienamente anche senza l’app (tramite Wi-Fi); il Venditore può
            sviluppare e modificare le funzioni dell’app.
          </li>
          <li>
            Con «Internet tramite telefono» l’app si limita a inoltrare dati crittografati tra la calcolatrice e il
            server KalkMate, senza accesso al loro contenuto (trattamento dei dati — Informativa sulla privacy, punto
            3.19). Le funzioni IA operano alle stesse condizioni che tramite Wi-Fi (compreso l’addebito dei token IA
            sull’account). I dati vengono trasmessi tramite la connessione internet del telefono — gli eventuali costi
            dell’operatore per il traffico dati sono a carico dell’utente secondo la propria tariffa (un esercizio con
            foto occupa di solito qualche centinaio di KB, un aggiornamento del software alcuni MB).
          </li>
          <li>
            L’aggiornamento del software tramite telefono deve sempre essere confermato sulla calcolatrice; la
            calcolatrice installa solo software firmato dal Venditore e controlla il livello della batteria prima
            dell’installazione. Se l’utente sceglie il canale di aggiornamento «beta» nelle impostazioni della
            calcolatrice, riceve versioni di prova che possono contenere errori; può tornare al canale stabile in
            qualsiasi momento.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Codici sconto, inviti e carte regalo", title: "Codici sconto", accent: "e carte regalo",
      body: (
        <OL>
          <li>
            <B>Codici sconto — regole generali.</B> Il codice sconto si inserisce nel modulo d’ordine prima del pagamento. Per
            ogni ordine è possibile utilizzare un solo codice (codice sconto, codice partner, codice invito o carta regalo). Lo
            sconto si applica al prezzo dei prodotti, non alle spese di spedizione. I codici non possono essere convertiti in
            denaro né in altre prestazioni; le condizioni di un determinato codice (entità dello sconto, validità, numero di
            utilizzi, eventuale associazione a un indirizzo e-mail) sono indicate nel messaggio o nell’avviso con cui il codice
            è stato messo a disposizione. Lo sconto viene applicato se il codice è valido al momento dell’avvio del pagamento.
          </li>
          <li>
            <B>Codici personali nei messaggi.</B> I codici sconto personali (ad es. in un promemoria relativo a un pagamento non
            completato — §10, punto 2, o nella serie di benvenuto della newsletter — §10, punto 6) vengono inviati esclusivamente
            alle persone che hanno acconsentito a ricevere informazioni commerciali per via elettronica. Il codice contenuto in
            un promemoria di pagamento non completato riduce il prezzo del 5%, è valido 4 giorni dall’invio (la data e l’ora
            esatte di scadenza sono indicate nel messaggio), è monouso ed è <B>associato all’indirizzo e-mail</B> al quale è
            stato inviato — funziona solo per un ordine effettuato con tale indirizzo. Il Venditore non invia più di un codice
            di questo tipo allo stesso indirizzo e-mail nell’arco di 30 giorni. Il ricevimento di un codice non è garantito e
            non sussiste alcun diritto alla sua emissione.
          </li>
          <li>
            <B>Programma «Invita un amico».</B> Il cliente che dispone di un account e di un ordine pagato riceve un codice invito
            personale (visibile nell’area clienti; l’invito via e-mail viene inviato solo previo consenso alle informazioni
            commerciali). La persona invitata che inserisce il codice o utilizza il link di invito ottiene uno sconto del 5% sul
            suo primo acquisto nel negozio. Chi invita riceve un premio di 500 000 token IA accreditati sul saldo del proprio
            account una volta che l’ordine della persona invitata è stato pagato, sono trascorsi 14 giorni dal pagamento e in
            tale periodo l’ordine non è stato annullato né restituito (anche a seguito di recesso dal contratto o reclamo). Il
            premio non spetta per l’invito di se stessi (ordine dall’account o con l’indirizzo e-mail di chi invita) né se la
            persona invitata ha già effettuato acquisti in precedenza. I token non possono essere convertiti in denaro. Il
            programma «Invita un amico» è distinto dal programma partner di cui al §9.
          </li>
          <li>
            <B>Carte regalo.</B> Una carta regalo può essere acquistata su kalkmate.pl/karta-podarunkowa per un importo a scelta
            (da 50 PLN a 2000 PLN), pagabile in zloty. L’acquirente indica il nome e l’indirizzo e-mail del destinatario, una
            dedica facoltativa e la data di invio (al più tardi 365 giorni dall’acquisto). Dopo l’accredito del pagamento,
            l’acquirente riceve una conferma con il codice della carta e il destinatario riceve un messaggio con il codice nel
            giorno scelto (verso le 9:00 ora polacca). La carta è valida 12 mesi dal giorno dell’invio al destinatario (la data
            è indicata nel messaggio), è monouso e serve al pagamento di un ordine nel negozio kalkmate.pl pagato in PLN. Se il
            valore della carta supera il prezzo dell’ordine, l’eccedenza va persa (resta da pagare l’importo minimo
            dell’operatore di pagamento, pari a 2 PLN). La carta non può essere convertita in denaro e il valore non utilizzato
            non viene rimborsato dopo la scadenza. L’acquirente che è un consumatore può recedere dall’acquisto della carta entro
            14 giorni dall’acquisto, se la carta non è stata utilizzata — il Venditore rimborsa in tal caso l’importo pagato e
            annulla la carta. L’acquirente è responsabile della correttezza dell’indirizzo e-mail del destinatario.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Disposizioni finali", title: "Disposizioni", accent: "finali",
      body: (
        <OL>
          <li>Per quanto non disciplinato dai presenti termini e condizioni si applicano le disposizioni del Codice civile polacco, della legge polacca sui diritti dei consumatori e della legge polacca sulla prestazione di servizi per via elettronica.</li>
          <li>
            Il Venditore può modificare i presenti termini e condizioni per motivi rilevanti (ad es. modifiche legislative,
            modifiche dei metodi di pagamento o di consegna, nuovi servizi). Le modifiche entrano in vigore il giorno della loro
            pubblicazione sul sito; gli utenti che dispongono di un account o utilizzano servizi continuativi (ad es. la
            newsletter) ne vengono informati via e-mail. Ai contratti conclusi prima dell’entrata in vigore di una modifica si
            applicano i termini e condizioni nella versione vigente alla data della loro conclusione.
          </li>
          <li>
            Le controversie con professionisti sono risolte dal tribunale competente per la sede del Venditore. Le controversie
            con consumatori sono risolte dal tribunale competente secondo le regole generali; ciò non priva il consumatore della
            tutela garantitagli dalle disposizioni inderogabili della legge del paese della sua residenza abituale. Il
            consumatore può inoltre avvalersi di procedure extragiudiziali di trattamento dei reclami e di risoluzione delle
            controversie, ad es. dei difensori civici dei consumatori o delle associazioni dei consumatori.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "Cronologia delle modifiche", title: "Cronologia", accent: "delle modifiche",
      body: (
        <>
          <P>Versione dei termini e condizioni del 21 dicembre 2026. Modifiche precedenti:</P>
          <OL>
            <li><B>2026-12-21</B> — §12 app mobile KalkMate (Bluetooth, «Internet tramite telefono», aggiornamenti tramite telefono, canale beta).</li>
            <li><B>2026-12-19</B> — §10 messaggi automatici (di servizio e di marketing), promemoria di pagamento non completato con codice sconto per chi ha prestato il consenso, «Avvisami quando disponibile», materiale «30 esercizi della matura»; nuovo §13 (codici sconto, programma «Invita un amico», carte regalo); gli ex §13–14 diventano §14–15.</li>
            <li><B>2026-12-14</B> — §3 pagamenti Stripe/Klarna e annullamento degli ordini non pagati; §4 spedizioni internazionali e dogana; §7 aggiornamento delle regole di protezione dei dati; nuovi §10 (e-mail e newsletter), §11 (recensioni dei clienti), §12 (contenuti informativi, blog, divieto di utilizzo durante gli esami); §13 regole di modifica e foro competente per i consumatori.</li>
            <li><B>2026-10-28</B> — §9 programma partner.</li>
            <li><B>2026-01-01</B> — prima versione dei termini e condizioni.</li>
          </OL>
          <P>Le versioni precedenti sono disponibili su richiesta presso il Venditore (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Grazie per la fiducia e per aver acquistato KalkMate. Per qualsiasi domanda su ordini,
      resi o reclami siamo a disposizione all’indirizzo kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "In vigore dal · 2026-12-21 · versione 2026-12-21 (§12 app mobile KalkMate; cronologia delle modifiche al §15)",
  otherDocLabel: "→ Informativa sulla privacy",
  homeLabel: "← Home",
};

export default doc;
