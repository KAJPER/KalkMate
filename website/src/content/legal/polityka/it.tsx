import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie wloskie pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Informativa sulla privacy: GDPR e cookie | KalkMate",
  metaDescription:
    "Come KalkMate protegge i Suoi dati: cosa raccogliamo e perché, per quanto tempo li conserviamo, statistiche senza cookie, Microsoft Clarity, newsletter, chat con l’IA e i Suoi diritti ai sensi del GDPR.",
  badge: "GDPR · conforme al Regolamento (UE) 2016/679",
  dateLabel: "Aggiornamento · 2026-12-22",
  eyebrow: "[ privacy ] · 14 sezioni",
  h1: "Informativa",
  h1Accent: "sulla privacy",
  intro: "Quali dati raccogliamo, perché li trattiamo, chi vi ha accesso e come può esercitare i Suoi diritti. In conformità al GDPR.",
  bindingNote: (
    <>
      La presente traduzione è fornita a titolo puramente informativo. Fa fede esclusivamente la versione
      polacca della presente informativa sulla privacy: in caso di discrepanze tra i due testi prevale la{" "}
      <A href="/polityka-prywatnosci">versione polacca</A>.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Disposizioni generali", title: "Disposizioni", accent: "generali",
      body: (
        <>
          <P>
            La presente Informativa sulla privacy definisce le regole di trattamento e di protezione dei dati personali
            degli Utenti del sito KalkMate.pl (di seguito: «Sito»), compresi il negozio online, l’area clienti, l’assistente
            della chat, il blog e i servizi disponibili dalla calcolatrice KalkMate (insieme: «Servizi»).
          </P>
          <Gap>
            <P>
              Il Titolare del trattamento attribuisce particolare importanza al rispetto della privacy degli Utenti e alla
              sicurezza dei loro dati personali. I dati personali sono trattati in conformità al Regolamento (UE) 2016/679 del
              Parlamento europeo e del Consiglio del 27 aprile 2016 (GDPR) e alle disposizioni del diritto polacco, compresa
              la legge polacca del 12 luglio 2024 sulle comunicazioni elettroniche (per quanto riguarda i cookie e il
              marketing elettronico).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Titolare del trattamento", title: "Titolare", accent: "del trattamento",
      body: (
        <>
          <P>
            Il titolare del trattamento dei dati personali raccolti tramite il Sito è <B>Kacper Popko</B>, che esercita
            attività d’impresa con la denominazione <B>KAJPA Kacper Popko</B> (di seguito: «Titolare del trattamento»):
          </P>
          <CompanyBox
            rows={[
              { label: "Partita IVA polacca (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Sede legale", value: "ul. Zastawie I 37, 16-070 Choroszcz, Polonia" },
              { label: "Denominazione abbreviata", value: "KAJPA", mono: true },
              { label: "E-mail", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Telefono", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              Il Titolare del trattamento non ha nominato un responsabile della protezione dei dati. È possibile contattare
              il Titolare del trattamento per questioni relative al trattamento dei dati personali tramite:
            </P>
          </Gap>
          <UL>
            <li>e-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>telefono: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>il modulo di contatto disponibile sul sito.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Dati raccolti", title: "Dati", accent: "raccolti",
      body: (
        <>
          <P>
            Trattiamo le categorie di dati descritte di seguito. Le finalità, le basi giuridiche e i periodi di conservazione
            sono riepilogati nelle sezioni 4 e 5, i destinatari nella sezione 6.
          </P>

          <SubH>3.1. Dati da Lei forniti (ordine, account, contatto)</SubH>
          <UL>
            <li>nome e cognome, indirizzo e-mail, numero di telefono,</li>
            <li>l’indirizzo del punto di ritiro InPost (armadietto automatico Paczkomat) oppure — per le spedizioni all’estero — l’indirizzo di consegna (via, codice postale, città, paese),</li>
            <li>la personalizzazione del Suo esemplare: il codice di sblocco IA da Lei scelto e il nome o nickname stampato sull’etichetta del dispositivo,</li>
            <li>il codice sconto o il codice partner utilizzato nell’ordine,</li>
            <li>
              alla creazione di un account: indirizzo e-mail, password (conserviamo solo il suo hash bcrypt), facoltativamente
              il nome; in caso di accesso con Google — l’indirizzo e-mail, il nome e l’immagine del profilo forniti da Google,
            </li>
            <li>i contenuti salvati nell’account: note e verifiche sincronizzate con la calcolatrice, conversazioni AI Chat nell’area clienti (comprese le immagini allegate), il modello di IA e la lingua scelti,</li>
            <li>il contenuto della corrispondenza con noi (e-mail, modulo di contatto, reclamo).</li>
          </UL>

          <SubH>3.2. Statistiche delle visite (senza cookie)</SubH>
          <P>Quando una pagina viene visualizzata, il Suo browser invia un breve messaggio al nostro server. Registriamo:</P>
          <UL>
            <li>un hash dell’indirizzo IP — 16 caratteri di un hash SHA-256 con chiave segreta; l’indirizzo IP in sé non viene registrato,</li>
            <li>informazioni sul browser (user agent), l’indirizzo della pagina visitata (senza i parametri contenenti token o dati di pagamento) e il dominio,</li>
            <li>
              per la prima pagina di una visita: la pagina di provenienza (referrer), i parametri della campagna presenti
              nell’indirizzo (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) e se l’indirizzo
              conteneva un identificativo di clic pubblicitario (ad es. <Mono>gclid</Mono>, <Mono>fbclid</Mono> — il valore in
              sé non viene registrato); da ciò determiniamo la fonte del traffico (motore di ricerca, pubblicità, social media,
              e-mail, chat IA, link partner, accesso diretto).
            </li>
          </UL>
          <P>
            Questo meccanismo non salva né legge nulla sul Suo dispositivo. Se il Suo browser invia il segnale «Do Not Track»,
            le visite non vengono registrate. L’hash dell’IP è un dato pseudonimizzato — lo trattiamo come dato personale.
            Conserviamo questi dati per 180 giorni.
          </P>

          <SubH>3.3. Analisi anonima degli acquisti</SubH>
          <P>
            Per capire in quale fase i clienti abbandonano l’acquisto, contiamo eventi anonimi: visualizzazione della pagina
            principale, visualizzazione della sezione di acquisto, profondità di scorrimento (25/50/75/100%), sezioni
            visualizzate, clic su pulsanti contrassegnati, domande delle FAQ aperte, apertura e invio del modulo d’ordine,
            modifica della quantità o del paese, esito della verifica di un codice sconto (senza il codice stesso), tipo di
            errore del modulo, chiusura della finestra d’ordine, avvio del pagamento ed esito del ritorno dal gateway di pagamento (pagato / in attesa / errore). Con ogni evento registriamo solo: la
            lingua della pagina, il tipo di dispositivo (telefono/computer), il paese di consegna scelto nel modulo, il
            fornitore del pagamento, il tempo approssimativo trascorso dal caricamento della pagina, il canale di traffico, il
            nome della campagna e il suo mezzo (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            Non registriamo indirizzi IP, user agent, alcun identificativo di persona, dispositivo o sessione, dati dei moduli
            né cookie — gli eventi di una stessa persona non possono essere collegati tra loro. Questi dati non consentono di
            identificarLa, pertanto sono raccolti indipendentemente dalla Sua scelta nel banner dei cookie. Vengono cancellati
            automaticamente dopo 395 giorni (13 mesi).
          </P>

          <SubH>3.4. Fonte dell’ordine</SubH>
          <P>
            Quando effettua un ordine, registriamo come ci ha trovati — la prima e l’ultima visita (canale, fonte, mezzo,
            campagna, prima pagina visitata, data). Se ha acconsentito ai cookie analitici, il Suo browser memorizza queste
            informazioni (chiave <Mono>km-attr</Mono>, fino a 90 giorni) e le invia con l’ordine. Senza tale consenso non viene
            salvato nulla sul Suo dispositivo e determiniamo la fonte confrontando l’hash dell’IP dell’ordine con le statistiche
            delle visite degli ultimi 30 giorni (punto 3.2). Conserviamo la fonte insieme ai dati dell’ordine e la utilizziamo
            solo per valutare i canali di vendita e per i conteggi del programma partner — non per pubblicità o profilazione.
          </P>

          <SubH>3.5. Dati delle transazioni</SubH>
          <UL>
            <li>cronologia degli ordini, stato di evasione, numeri di spedizione e stato del tracciamento,</li>
            <li>
              dati di pagamento — trattati da Przelewy24 (BLIK, bonifico, carta) e da Stripe (carte e altri metodi indicati nel
              modulo di pagamento, ad es. Klarna — per gli ordini internazionali e i pacchetti di token IA); non riceviamo né
              conserviamo mai i numeri completi delle carte di pagamento,
            </li>
            <li>fatture e scontrini fiscali,</li>
            <li>informazioni sul saldo, sugli acquisti e sulle attivazioni di token IA (compresi i codici di licenza attivati presenti nella confezione).</li>
          </UL>
          <P>
            Dopo un acquisto andato a buon fine può comparire una finestra «Recensioni clienti Google» che chiede se desidera
            ricevere da Google un sondaggio sull’acquisto. Per mostrarla trasmettiamo allo script di Google il Suo indirizzo
            e-mail, il numero d’ordine, il paese di consegna e la data di consegna prevista. Google invia il sondaggio solo se
            Lei acconsente in tale finestra; da quel momento Google tratta i dati come titolare autonomo del trattamento ai sensi
            delle <A href="https://policies.google.com/privacy">norme sulla privacy di Google</A>.
          </P>

          <SubH>3.6. Chat con l’assistente IA sul sito</SubH>
          <P>Quando avvia una conversazione nella finestra della chat sul sito (Termini §8), trattiamo:</P>
          <UL>
            <li>l’indirizzo e-mail indicato all’avvio della conversazione,</li>
            <li>il contenuto dei Suoi messaggi e delle risposte dell’assistente, con data e ora,</li>
            <li>l’indirizzo della pagina da cui è stato inviato il messaggio, la lingua della pagina e le informazioni sul browser (user agent),</li>
            <li>
              <B>solo se ha acconsentito ai cookie analitici</B>: il percorso della Sua visita sul sito (pagine visitate e
              sezioni visualizzate, con l’ora) e un identificativo della conversazione aggiunto alla registrazione della
              sessione in Microsoft Clarity — così possiamo vedere cosa stava cercando e risponderLe meglio. Senza tale consenso
              il percorso della visita non viene raccolto.
            </li>
          </UL>
          <P>
            La verifica «Non sono un robot» esegue un calcolo nel Suo browser — non utilizza servizi di terzi e non imposta
            cookie. La conversazione (senza il Suo indirizzo e-mail) viene trasmessa al fornitore del modello di IA — Anthropic
            (Claude), con OpenRouter come soluzione di riserva (cfr. sezione 6) — esclusivamente per generare la risposta.
          </P>

          <SubH>3.7. Foto degli esercizi e soluzioni dalla calcolatrice KalkMate</SubH>
          <P>
            Quando risolve un esercizio con una calcolatrice KalkMate collegata al Suo account, la calcolatrice invia al nostro
            server una foto dell’esercizio scattata con la fotocamera integrata (file JPEG) oppure il testo dell’esercizio
            digitato sulla tastiera. Trattiamo:
          </P>
          <UL>
            <li>la foto dell’esercizio o il testo digitato e la soluzione generata, con data e ora,</li>
            <li>le impostazioni della calcolatrice utilizzate (lingua della risposta, livello di dettaglio),</li>
            <li>il collegamento al Suo account — la foto e la soluzione sono associate all’account a cui la calcolatrice era collegata al momento dell’invio dell’esercizio,</li>
            <li>l’identificativo della calcolatrice (Device ID), la versione del firmware, l’ultimo indirizzo IP da cui si è connessa al server e un registro tecnico degli eventi del dispositivo (ad es. riavvii, errori Wi-Fi; vengono conservate solo le voci più recenti).</li>
          </UL>
          <P>
            La foto serve a risolvere l’esercizio, ma può contenere accidentalmente dati personali — ad es. la Sua grafia, un
            nome su una scheda di esercizi o dati di altre persone. <B>La preghiamo di fotografare solo l’esercizio</B> — senza
            nomi, firme, documenti o altri dati personali.
          </P>
          <P>
            Trasmettiamo la foto (o il testo dell’esercizio) tramite OpenRouter, Inc. (USA) al fornitore del modello di IA — per
            impostazione predefinita Google (Gemini) oppure, se nell’area clienti è stato scelto un altro modello, al fornitore
            di tale modello (cfr. sezioni 6 e 7) — esclusivamente per generare la soluzione. Non alleghiamo alla richiesta il Suo
            indirizzo e-mail, il Suo nome né l’identificativo della calcolatrice. Ciò fa parte del servizio da Lei richiesto
            (art. 6, par. 1, lett. b), del GDPR). Non utilizziamo le foto degli esercizi né le soluzioni per addestrare modelli
            di IA.
          </P>
          <P>
            Le foto sono conservate sul nostro server. Può visualizzarle insieme alla cronologia degli esercizi nell’area
            clienti, e le persone autorizzate dal Titolare del trattamento possono visualizzarle nel pannello di amministrazione
            — solo per diagnosticare errori, gestire le Sue richieste e prevenire abusi (legittimo interesse, art. 6, par. 1,
            lett. f), del GDPR). Le foto vengono cancellate automaticamente 180 giorni dopo essere state scattate, o prima in
            caso di cancellazione dell’account. La cronologia degli esercizi e delle soluzioni è conservata finché esiste
            l’account e viene cancellata insieme ad esso. Può chiedere una cancellazione anticipata scrivendo a{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            Una calcolatrice può essere trasferita a un altro account al massimo una volta ogni 30 giorni. Per far rispettare questa regola e impedire l’elusione dei limiti, conserviamo insieme alla calcolatrice l’identificativo dell’ultimo account a cui è stata associata e la data dell’ultimo cambio di account, anche dopo la dissociazione (legittimo interesse, art. 6, par. 1, lett. f), del GDPR). L’identificativo viene cancellato automaticamente 30 giorni dopo la dissociazione e la data 30 giorni dopo il cambio di account. Se elimina il Suo account, l’identificativo scompare subito e fino alla fine di tale termine resta solo la data. Può opporsi a questo trattamento scrivendo a{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Assistenza remota sulla calcolatrice</SubH>
          <P>
            Se attiva Lei stesso l’«Assistenza remota» sulla calcolatrice (Impostazioni → WiFi e account), durante la sessione
            trasmettiamo l’immagine in tempo reale dello schermo della calcolatrice al pannello di amministrazione e un addetto
            all’assistenza può premere i tasti da remoto. Per tutta la durata della sessione è visibile un indicatore nell’angolo
            dello schermo; la sessione scade automaticamente. L’immagine dello schermo non viene archiviata — ogni nuova
            immagine sostituisce la precedente.
          </P>

          <SubH>3.9. Newsletter e consenso al marketing</SubH>
          <P>
            Inviamo la newsletter (novità, promozioni e buoni sconto) solo alle persone che hanno spuntato il consenso
            volontario — in fase di registrazione, nel modulo d’ordine o nell’area clienti. Come prova del consenso conserviamo:
            indirizzo e-mail, data, luogo in cui è stato prestato il consenso, testo del consenso e indirizzo IP (nessun
            indirizzo IP per gli ordini senza account). Per l’invio utilizziamo anche il Suo nome e la Sua lingua, e i link della
            newsletter contengono un contrassegno di campagna (<Mono>utm_source=newsletter</Mono>), così possiamo vedere il
            numero complessivo di visite da un numero della newsletter. Non tracciamo l’apertura delle e-mail.
          </P>
          <P>
            Può iscriversi alla newsletter anche tramite un modulo sul sito (ad es. un modulo che offre il PDF gratuito «30
            esercizi della matura»). Conferma tale iscrizione tramite un link inviato all’indirizzo indicato (fino alla
            conferma conserviamo l’indirizzo, la lingua, la fonte dell’iscrizione e l’indirizzo IP — in assenza di conferma per
            circa 7 giorni); il consenso viene registrato solo dopo la conferma. Riceve il materiale dopo la conferma e la
            disiscrizione non Le toglie il file scaricato.
          </P>
          <P>
            Nell’ambito del consenso al marketing inviamo anche messaggi automatici: una serie di benvenuto (fino a tre messaggi
            entro circa 7 giorni dall’iscrizione), campagne stagionali (ad es. prima della matura o dell’inizio dell’anno
            scolastico), un invito al programma «Invita un amico» e messaggi con codici sconto personali. Un codice personale è
            salvato nel nostro database insieme all’indirizzo e-mail a cui è associato (il codice funziona solo per un ordine
            effettuato con tale indirizzo), alla data di scadenza e al messaggio da cui proviene. I link di questi messaggi
            contengono un contrassegno del tipo di messaggio (<Mono>utm_source=email&amp;utm_medium=flow</Mono>), così possiamo
            vedere il numero complessivo di visite e ordini generati da un messaggio.
          </P>
          <P>
            Può revocare il consenso in qualsiasi momento — tramite il link «disiscriviti» presente in ogni messaggio o
            nell’area clienti. Senza consenso inviamo solo messaggi di servizio (punto 3.15), privi di contenuti pubblicitari.
          </P>

          <SubH>3.10. Promemoria di pagamento</SubH>
          <UL>
            <li>
              <B>Ordini da pagare con BLIK o bonifico (Przelewy24)</B> rimasti non pagati: un promemoria via e-mail con un link
              per completare il pagamento (alcune ore dopo l’ordine). Gli ordini non pagati vengono annullati automaticamente dopo
              30 giorni.
            </li>
            <li>
              <B>Pagamenti con carta (Stripe)</B> — se avvia un pagamento e non lo completa, registriamo il Suo indirizzo
              e-mail, nome, lingua, paese, importo e riepilogo del carrello e inviamo <B>un solo</B> promemoria (da 2 a 48 ore
              dopo, al massimo uno ogni 7 giorni). Se non ha un consenso al marketing attivo (punto 3.9), il promemoria non
              contiene sconti né pubblicità (base: legittimo interesse). Se lo ha, il promemoria può contenere un codice
              personale del 5% — valido 4 giorni, monouso, associato al Suo indirizzo e-mail (al massimo un codice di questo tipo
              ogni 30 giorni) — e, se il codice resta inutilizzato, un messaggio poco prima della sua scadenza (base: consenso).
              Il messaggio contiene un link «disiscriviti»; memorizziamo la disiscrizione (solo l’indirizzo e-mail) per non
              ricontattarLa mai più. I dati dei pagamenti abbandonati vengono cancellati dopo 30 giorni.
            </li>
          </UL>

          <SubH>3.11. Richieste di recensione e pubblicazione delle recensioni</SubH>
          <P>
            Da 5 a 14 giorni dopo la consegna di un ordine pagato possiamo inviare una richiesta di recensione (non più di una
            volta ogni 60 giorni per indirizzo; non contattiamo gli indirizzi disiscritti dalla newsletter). Se lascia una
            recensione, conserviamo la valutazione, il testo, la firma (ad es. «Marco R.»), la lingua e la data. Pubblichiamo la
            recensione sul sito (con firma, valutazione e data) solo con il consenso da Lei spuntato nel modulo di recensione e
            dopo aver verificato la sua conformità ai Termini. Tramite il modulo del negozio possono lasciare una recensione solo
            le persone che hanno acquistato e ricevuto il prodotto (link dall’ordine). Pubblichiamo anche recensioni precedenti
            di clienti raccolte prima dell’avvio del negozio (modulo di recensione, Allegro) — con nome e iniziale del cognome,
            località, valutazione e data, solo con il consenso dei loro autori (Termini §11).
          </P>

          <SubH>3.12. Programma partner</SubH>
          <P>
            Se partecipa al programma partner (Termini §9), trattiamo il Suo codice partner, gli ordini effettuati con il Suo
            codice (senza i dati degli acquirenti — vede solo il numero e il valore), le commissioni e — per i pagamenti — il
            nome del titolare del conto, il numero di conto bancario (IBAN) e i dati necessari agli adempimenti fiscali. Un codice
            partner proveniente da un link partner (<Mono>?ref=</Mono>) viene memorizzato dal Suo browser fino a 30 giorni,
            affinché lo sconto si applichi al momento dell’ordine (sezione 9).
          </P>

          <SubH>3.13. Corrispondenza e assistenza clienti</SubH>
          <P>
            I messaggi inviati a <Mono>kontakt@kalkmate.pl</Mono> o tramite il modulo di contatto sono conservati nella nostra
            casella di posta. Per rispondere più rapidamente possiamo preparare una <B>bozza</B> di risposta con un modello di
            IA (Anthropic — Claude, con OpenRouter come soluzione di riserva), trasmettendogli il messaggio e i dati dei Suoi
            ordini necessari per la risposta. Una persona legge, corregge e invia sempre la bozza — l’IA non invia mai messaggi
            autonomamente e non prende decisioni sulla Sua pratica.
          </P>

          <SubH>3.14. Spedizioni internazionali e dogana</SubH>
          <P>
            Per le spedizioni all’estero trasmettiamo al corriere il nome del destinatario, l’indirizzo di consegna, il telefono
            e l’e-mail (cfr. sezione 6). Per le spedizioni al di fuori dell’Unione europea il corriere e le autorità doganali del
            paese di destinazione ricevono anche i documenti doganali (descrizione e valore della merce, dati del destinatario)
            — ciò è necessario per l’esecuzione del contratto.
          </P>

          <SubH>3.15. Messaggi automatici e registro degli invii</SubH>
          <P>
            Alcuni messaggi vengono inviati automaticamente al verificarsi di un determinato evento. <B>Messaggi di servizio</B>{" "}
            (senza pubblicità, per l’esecuzione del contratto o sulla base del nostro legittimo interesse alla cura dei clienti):
            avviso che il pacco è in preparazione (imballaggio) ed è stato spedito, consigli sulla configurazione e sull’uso
            della calcolatrice dopo la consegna, avviso quando il saldo di token IA del Suo account è basso (al massimo una volta
            ogni 30 giorni), messaggi relativi a una carta regalo e a un premio «Invita un amico» e messaggi per i partner del
            programma partner (riepiloghi delle vendite, promemoria su un saldo disponibile per il pagamento — i riepiloghi
            possono essere disattivati nell’area clienti). <B>Messaggi di marketing</B> (serie di benvenuto, campagne
            stagionali, invito «Invita un amico», codici sconto personali): inviati solo in presenza di un consenso attivo
            (punto 3.9).
          </P>
          <P>
            Ogni invio viene annotato in un registro: indirizzo e-mail, tipo di messaggio, identificativo dell’evento (ad es.
            numero d’ordine), lingua, stato e data. Il registro garantisce che lo stesso messaggio non venga inviato due volte,
            ci consente di dimostrare che un messaggio di marketing è stato inviato con un consenso valido e serve al conteggio
            degli invii. Non tracciamo l’apertura delle e-mail (nessun pixel di tracciamento).
          </P>

          <SubH>3.16. Avviso di disponibilità</SubH>
          <P>
            Se si iscrive tramite il modulo «Avvisami quando disponibile», conserviamo il Suo indirizzo e-mail, il prodotto, la
            lingua e la data di iscrizione esclusivamente per inviare un unico messaggio quando il prodotto torna in vendita
            (base: art. 6, par. 1, lett. b), del GDPR — servizio prestato su Sua richiesta). L’iscrizione non costituisce
            consenso alla newsletter. Cancelliamo l’indirizzo dopo l’invio dell’avviso e comunque al più tardi 180 giorni dopo
            l’iscrizione; prima, su richiesta.
          </P>

          <SubH>3.17. Carte regalo</SubH>
          <P>
            All’acquisto di una carta regalo trattiamo il nome e l’indirizzo e-mail dell’acquirente, il nome e l’indirizzo
            e-mail del destinatario, la dedica, il valore della carta, la data di invio scelta, i dati di pagamento e il codice
            della carta. L’indirizzo del destinatario serve solo per inviargli la carta nel giorno scelto (ed eventuali messaggi
            di servizio relativi a tale carta) — non viene aggiunto alla newsletter. Nel fornire i dati del destinatario,
            l’acquirente dovrebbe informarlo; il destinatario può esercitare i propri diritti in qualsiasi momento (sezione 8).
          </P>

          <SubH>3.18. Programma «Invita un amico»</SubH>
          <P>
            Il cliente che dispone di un account e di un ordine pagato riceve un codice invito personale. Quando qualcuno ordina
            con tale codice, registriamo il collegamento: codice, numero d’ordine, account o indirizzo e-mail della persona
            invitata, numero di token e stato del premio (in attesa / concesso / stornato). Verifichiamo che la persona invitata
            acquisti per la prima volta e che non si tratti di un invito a se stessi. Nell’area clienti chi invita vede solo il
            numero di inviti e di premi — senza i dati delle persone invitate. Base: art. 6, par. 1, lett. b), del GDPR
            (condizioni del programma, Termini §13).
          </P>
          <P>
            Il noleggio della calcolatrice e la verifica dell’identità per il noleggio senza deposito sono offerti solo in
            Polonia e sono descritti nella <A href="/polityka-prywatnosci#sek-3">versione polacca</A> della presente
            informativa.
          </P>
          <SubH>3.19. App mobile KalkMate (Bluetooth)</SubH>
          <P>
            L’app mobile KalkMate (iOS e Android) si collega alla Sua calcolatrice tramite Bluetooth Low Energy.
            Consente alla calcolatrice di inviare esercizi tramite la connessione internet del telefono quando non ha
            il Wi-Fi («Internet tramite telefono») e Le permette di modificare le impostazioni della calcolatrice,
            consultare la cronologia, le note e le verifiche in essa salvate, modificare le note e aggiornare il
            software della calcolatrice. Le funzioni Bluetooth funzionano senza account e senza accesso; l’accesso al
            Suo account KalkMate nell’app è facoltativo (vedi sotto).
          </P>
          <UL>
            <li>
              <B>Abbinamento.</B> Il telefono si collega solo alla calcolatrice con cui è stato abbinato tramite il
              codice visualizzato sullo schermo della calcolatrice (la modalità di abbinamento si attiva nel menu
              della calcolatrice). La connessione Bluetooth è crittografata. La calcolatrice memorizza al massimo 3
              telefoni abbinati; può rimuoverli dalla calcolatrice e il ripristino delle impostazioni di fabbrica li
              rimuove tutti.
            </li>
            <li>
              <B>Internet tramite telefono — senza accesso al contenuto.</B> La calcolatrice crittografa la
              connessione con il nostro server (TLS) lungo tutto il percorso, dalla calcolatrice al server. L’app
              inoltra solo dati crittografati e solo ai server KalkMate (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>)
              — né l’app né il telefono hanno accesso al contenuto dell’esercizio, alla foto, alla soluzione o alle
              credenziali della calcolatrice, e non li memorizzano. L’esercizio viene trattato esattamente come
              tramite Wi-Fi (punto 3.7).
            </li>
            <li>
              <B>Cosa registriamo sul server.</B> Per un esercizio inviato tramite telefono registriamo inoltre che è
              arrivato tramite l’app, nonché la piattaforma e la versione dell’app (ad es. <Mono>ios/1.0.0</Mono>),
              insieme all’identificativo della calcolatrice. L’ultimo indirizzo IP della calcolatrice è in tal caso
              l’indirizzo della rete utilizzata dal telefono. Ciò serve per statistiche, diagnosi degli errori e
              prevenzione degli abusi (limiti di richieste). Per un aggiornamento del software l’app scarica il file
              direttamente dal nostro server utilizzando un ticket valido 24 ore emesso per la Sua calcolatrice — il
              server vede allora l’indirizzo IP del telefono e l’identificativo della calcolatrice indicato nel
              ticket.
            </li>
            <li>
              <B>Cosa resta sul telefono.</B> Solo i dati necessari per ricollegarsi: le chiavi di abbinamento
              Bluetooth (gestite dal sistema del telefono), l’identificativo e il nome della calcolatrice e — se lo
              sceglie — il codice IA nell’archivio protetto del sistema (Portachiavi iOS / Android Keystore),
              sbloccato con la biometria o con il codice del telefono ed escluso dai backup. L’app si limita a
              visualizzare la cronologia, le note e le verifiche leggendole dalla calcolatrice e non le salva sul
              telefono. Il file di aggiornamento viene conservato temporaneamente ed eliminato dopo l’installazione,
              al più tardi dopo 7 giorni. L’app non contiene pubblicità né strumenti di analisi.
            </li>
            <li>
              <B>Account KalkMate nell’app (iOS, facoltativo).</B> Può accedere nell’app allo stesso account che
              utilizza su kalkmate.pl — con e-mail e password oppure con «Accedi con Apple» — e anche creare un
              account, reimpostare la password (inviamo il link via e-mail) e <B>cancellare l’account direttamente
              nell’app</B> (con la stessa portata dell’area clienti, sezione 8). Dopo l’accesso, l’app scarica dal
              nostro server e visualizza i dati dell’account: profilo, ordini e stato della spedizione, calcolatrici
              associate, saldo e cronologia dei token IA, cronologia delle soluzioni, note e verifiche, il Suo codice
              «Invita un amico», i dati del programma partner e le impostazioni delle notifiche e-mail — come l’area
              clienti web, senza salvarli in modo permanente sul telefono. Con «Accedi con Apple» riceviamo da Apple
              l’identificativo del Suo account Apple (collegato all’account KalkMate), il Suo indirizzo e-mail e —
              solo al primo accesso e se sceglie di condividerlo — il Suo nome; se sceglie «Nascondi la mia email»,
              riceviamo solo l’indirizzo di inoltro di Apple (<Mono>…@privaterelay.appleid.com</Mono>), al quale
              inviamo i messaggi relativi all’account. Colleghiamo Apple a un account esistente solo quando Apple
              conferma l’indirizzo e-mail. Dopo l’accesso, l’app conserva un token di sessione (casuale, valido fino a
              60 giorni, rinnovato) nel Portachiavi iOS, solo su questo dispositivo e senza copia su iCloud; sul
              server conserviamo solo il suo hash, il nome del dispositivo e l’ora dell’ultimo utilizzo. La
              disconnessione, la modifica o la reimpostazione della password o la cancellazione dell’account
              invalidano la sessione. Alla cancellazione dell’account revochiamo anche l’accesso «Accedi con Apple».
              L’app non vende token IA né altri contenuti — mostra solo il saldo.
            </li>
            <li>
              <B>Notifiche push (iOS e Android, facoltative).</B> Se dopo l’accesso consenti le notifiche, salviamo
              sul nostro server il token di notifica di questo telefono — di Apple (APNs) su iPhone, di Google
              (Firebase Cloud Messaging) su Android —, collegato al tuo account e alla sessione dell’app, insieme
              alla lingua dell’app e alle categorie scelte (ordini e spedizioni, token IA, aggiornamenti della
              calcolatrice). Le notifiche vengono inviate tramite Apple Push Notification service (iOS) o Firebase
              Cloud Messaging di Google (Android) e contengono ad esempio il numero d’ordine, lo stato della
              spedizione, il saldo dei token o la versione del software — mai il contenuto degli esercizi o delle
              soluzioni. Eliminiamo il token al logout, all’eliminazione dell’account o quando Apple o Google lo
              segnala come non più valido. Puoi disattivare le categorie nell’app (Account → Notifiche push) e tutte
              le notifiche nelle Impostazioni di iOS o Android. Base giuridica: art. 6, par. 1, lett. b) GDPR.
            </li>
            <li>
              <B>Autorizzazioni.</B> Bluetooth (su Android: «Dispositivi nelle vicinanze»; su Android 11 e versioni
              precedenti il sistema richiede anche l’autorizzazione alla posizione per cercare dispositivi Bluetooth —
              l’app non legge la Sua posizione), accesso a internet, notifiche (facoltative — ad es. per segnalare che
              la calcolatrice sta inviando un esercizio tramite il telefono) ed esecuzione in background (affinché la
              calcolatrice possa inviare un esercizio quando l’app non è aperta; su Android viene allora mostrata una
              notifica permanente). Può revocare queste autorizzazioni in qualsiasi momento nelle impostazioni del
              telefono — la calcolatrice continua a funzionare tramite Wi-Fi.
            </li>
          </UL>
          <P>
            L’app si scarica dall’App Store (Apple) o da Google Play (Google); i gestori degli store trattano i dati
            relativi al download e all’aggiornamento dell’app in qualità di titolari autonomi, secondo le proprie
            regole. Base giuridica: art. 6, par. 1, lett. b), del GDPR (servizio da Lei richiesto) e, per le
            statistiche e la prevenzione degli abusi, art. 6, par. 1, lett. f), del GDPR (legittimo interesse).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Finalità e base giuridica", title: "Finalità", accent: "del trattamento",
      body: (
        <>
          <P>Panoramica delle finalità del trattamento e delle corrispondenti basi giuridiche ai sensi del GDPR.</P>
          <BasisTable
            head={["Finalità del trattamento", "Base giuridica (GDPR)"]}
            rows={[
              ["Esecuzione del contratto di vendita, compresa la personalizzazione dell’esemplare (codice IA, nome sull’etichetta)", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Gestione dei pagamenti (Przelewy24, Stripe)", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Gestione dell’account, accesso (anche con Google), note e verifiche", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Prestazione del servizio AI Chat nell’area clienti", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Risoluzione di esercizi con la calcolatrice KalkMate (invio della foto o del testo dell’esercizio al modello di IA, cronologia degli esercizi e delle foto nell’area clienti)", "Art. 6, par. 1, lett. b), del GDPR"],
              ["App mobile KalkMate: inoltro di esercizi crittografati tramite il telefono, impostazioni, note e aggiornamenti della calcolatrice", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Modalità di invio dell’esercizio (Wi-Fi / telefono, versione dell’app) — statistiche, diagnosi, limiti di richieste", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
              ["Conservazione e consultazione delle foto degli esercizi per diagnosticare errori, gestire richieste e prevenire abusi", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
              ["Limitazione del cambio di account della calcolatrice (identificativo dell’ultimo account, data del cambio) — prevenzione dell’elusione dei limiti", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
              ["Assistenza remota sulla calcolatrice (su Sua richiesta)", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Chat con l’assistente IA sul sito (conversazione, e-mail, risposta via e-mail)", "Art. 6, par. 1, lett. b), del GDPR (servizio prestato su Sua richiesta)"],
              ["Analisi delle conversazioni della chat per migliorare l’assistenza e l’assistente", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
              ["Associazione del percorso della visita e della registrazione Clarity alla conversazione", "Art. 6, par. 1, lett. a), del GDPR (consenso ai cookie analitici)"],
              ["Spedizione dei prodotti, comprese le spedizioni internazionali e lo sdoganamento", "Art. 6, par. 1, lett. b) e c), del GDPR"],
              ["Accertamento, esercizio e difesa di diritti", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
              ["Gestione dei reclami e della corrispondenza, comprese le bozze di risposta preparate con l’ausilio dell’IA", "Art. 6, par. 1, lett. b), c) e f), del GDPR"],
              ["Emissione di fatture e scontrini, tenuta della contabilità", "Art. 6, par. 1, lett. c), del GDPR (obbligo legale)"],
              ["Programma partner (codice, commissioni, pagamenti)", "Art. 6, par. 1, lett. b) e c), del GDPR"],
              ["Newsletter e informazioni commerciali via e-mail", "Art. 6, par. 1, lett. a), del GDPR (consenso) in combinato disposto con l’art. 398 della legge polacca sulle comunicazioni elettroniche"],
              ["Conservazione delle prove del consenso al marketing e dell’elenco degli indirizzi disiscritti", "Art. 6, par. 1, lett. c) e f), del GDPR (responsabilizzazione)"],
              ["Promemoria per un ordine non pagato (Przelewy24)", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Un unico promemoria per un pagamento con carta non completato (Stripe), senza sconto", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse; possibilità di disiscrizione)"],
              ["Promemoria di pagamento non completato con codice sconto personale, serie di benvenuto, campagne stagionali, invito «Invita un amico»", "Art. 6, par. 1, lett. a), del GDPR (consenso) in combinato disposto con l’art. 398 della legge polacca sulle comunicazioni elettroniche"],
              ["Codice sconto personale associato a un indirizzo e-mail (verifica al momento dell’ordine)", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Messaggi di servizio automatici (spedizione, consigli dopo l’acquisto, saldo di token basso, messaggi ai partner)", "Art. 6, par. 1, lett. b) e f), del GDPR"],
              ["Registro dei messaggi automatici (protezione dai duplicati, responsabilizzazione in materia di consensi)", "Art. 6, par. 1, lett. c) e f), del GDPR"],
              ["Avviso di disponibilità", "Art. 6, par. 1, lett. b), del GDPR (servizio prestato su Sua richiesta)"],
              ["Carta regalo (acquirente e destinatario)", "Art. 6, par. 1, lett. b), del GDPR; dati del destinatario — art. 6, par. 1, lett. f), del GDPR (consegna della carta)"],
              ["Programma «Invita un amico» (codice, sconto, premio in token)", "Art. 6, par. 1, lett. b), del GDPR"],
              ["Richiesta di recensione dopo la consegna", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
              ["Pubblicazione di una recensione con firma", "Art. 6, par. 1, lett. a), del GDPR (consenso)"],
              ["Statistiche delle visite senza cookie (hash dell’IP, pagina, fonte del traffico)", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
              ["Determinazione della fonte dell’ordine sulla base delle statistiche delle visite", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
              ["Memorizzazione della fonte del traffico nel browser (km-attr) e Microsoft Clarity", "Art. 6, par. 1, lett. a), del GDPR (consenso ai cookie analitici)"],
              ["Analisi anonima degli acquisti (funnel)", "Dati anonimi — il GDPR non si applica"],
              ["Backup, sicurezza, limitazione delle richieste, prevenzione degli abusi", "Art. 6, par. 1, lett. f), del GDPR (legittimo interesse)"],
            ]}
          />
          <Gap>
            <P>
              Il conferimento dei dati è volontario, ma necessario per la conclusione e l’esecuzione del contratto (ad es. non
              possiamo spedire un ordine senza indirizzo di consegna). Il conferimento dei dati per la newsletter e le recensioni
              è del tutto volontario.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Periodo di conservazione", title: "Periodo", accent: "di conservazione",
      body: (
        <>
          <P>
            Conserviamo i dati personali per i periodi previsti dalla legge o per il tempo necessario al conseguimento delle
            finalità del trattamento:
          </P>
          <ULWide>
            <li><B>Dati delle transazioni, fatture e scontrini:</B> 5 anni dalla fine dell’anno solare in cui è sorto l’obbligo fiscale.</li>
            <li><B>Dati relativi al contratto:</B> per la durata del contratto e per il periodo richiesto dalla legge (ad es. 6 anni in ragione della prescrizione dei diritti).</li>
            <li><B>Fonte dell’ordine:</B> insieme ai dati dell’ordine.</li>
            <li><B>Account, note, verifiche:</B> fino alla cancellazione dell’account (può farlo Lei stesso nell’area clienti). Gli ordini vengono poi conservati senza collegamento all’account, nella misura richiesta dalla legge.</li>
            <li><B>Dati relativi ai token IA</B> (saldo, acquisti di pacchetti, codici attivati)<B>:</B> finché esiste l’account e per 3 anni dalla sua cancellazione.</li>
            <li><B>Cronologia AI Chat:</B> fino alla cancellazione della conversazione o dell’account da parte dell’utente.</li>
            <li><B>Foto degli esercizi dalla calcolatrice:</B> 180 giorni dallo scatto, poi cancellazione automatica; prima — alla cancellazione dell’account o su Sua richiesta.</li>
            <li><B>Modalità di invio dell’esercizio</B> (Wi-Fi / telefono, versione dell’app)<B>:</B> insieme alla cronologia degli esercizi; l’ultima modalità di connessione della calcolatrice — insieme ai dati della calcolatrice.</li>
            <li><B>Cronologia degli esercizi e delle soluzioni dalla calcolatrice</B> (testo digitato dell’esercizio, soluzione, data)<B>:</B> finché esiste l’account; cancellata insieme all’account o prima su Sua richiesta.</li>
            <li><B>Associazione della calcolatrice a un account:</B> identificativo dell’ultimo account — 30 giorni dopo la dissociazione della calcolatrice (cancellato subito in caso di eliminazione dell’account); data dell’ultimo cambio di account — 30 giorni dal cambio.</li>
            <li><B>Statistiche delle visite</B> (hash dell’IP, browser, pagine, fonte del traffico)<B>:</B> 180 giorni, poi cancellazione automatica.</li>
            <li><B>Analisi anonima degli acquisti:</B> 395 giorni (13 mesi), poi cancellazione automatica.</li>
            <li><B>Microsoft Clarity</B> (solo previo consenso)<B>:</B> secondo le regole di Microsoft — registrazioni delle sessioni di norma fino a 30 giorni, dati aggregati fino a 13 mesi.</li>
            <li><B>Newsletter:</B> fino alla revoca del consenso. La prova del consenso e della sua revoca è conservata per il periodo di prescrizione dei diritti (fino a 6 anni) o fino alla cancellazione dell’account; un indirizzo disiscritto dalla newsletter o dai promemoria resta nell’elenco di esclusione, affinché non Le scriviamo mai più.</li>
            <li><B>Pagamenti con carta non completati:</B> 30 giorni.</li>
            <li><B>Registro dei messaggi automatici:</B> 24 mesi dall’invio, poi cancellazione automatica.</li>
            <li><B>Codici sconto personali associati a un indirizzo e-mail:</B> l’indirizzo viene rimosso automaticamente dal codice 24 mesi dopo la sua scadenza; un codice utilizzato in un ordine resta nei dati dell’ordine.</li>
            <li><B>Iscrizioni «Avvisami quando disponibile»:</B> fino all’invio dell’avviso, al massimo 180 giorni.</li>
            <li><B>Iscrizioni alla newsletter non confermate:</B> fino alla scadenza del link di conferma (7 giorni), poi cancellazione automatica (al più tardi entro il giorno successivo).</li>
            <li><B>Carte regalo:</B> come i dati delle transazioni — 5 anni dalla fine dell’anno solare in cui la carta è stata pagata.</li>
            <li><B>Programma «Invita un amico»:</B> finché esiste l’account di chi invita; dati relativi ai premi (token) — come i dati relativi ai token IA.</li>
            <li><B>Recensioni:</B> recensione pubblicata — fino alla sua rimozione su Sua richiesta (o da parte nostra); altri dati relativi alle richieste di recensione — insieme ai dati dell’ordine.</li>
            <li><B>Conversazioni della chat sul sito</B> (e-mail, contenuto, percorso della visita)<B>:</B> 12 mesi dall’ultimo messaggio della conversazione, poi cancellazione automatica; prima, su Sua richiesta.</li>
            <li><B>Corrispondenza e-mail:</B> per il tempo necessario a gestire la pratica e successivamente fino alla scadenza del termine di prescrizione di eventuali pretese.</li>
            <li><B>Programma partner:</B> per la durata della partecipazione; dati relativi ai pagamenti — 5 anni dalla fine dell’anno fiscale.</li>
            <li><B>Backup del database:</B> backup sul server — 30 giorni (sempre almeno i 7 più recenti); backup fuori dal server (su un server privato del Titolare del trattamento in Polonia) — 90 giorni. I dati cancellati dal database scompaiono dai backup man mano che questi vengono sostituiti.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Comunicazione dei dati", title: "Destinatari", accent: "",
      body: (
        <>
          <P>I dati personali possono essere comunicati alle seguenti categorie di destinatari:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznań, Polonia – operatore di pagamento per BLIK, bonifici e carte.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Irlanda) – operatore di pagamento per carte e altri metodi negli ordini internazionali e nei pacchetti di token IA. Se sceglie il pagamento posticipato <B>Klarna</B>, Klarna tratta i Suoi dati come titolare autonomo del trattamento (anche ai fini della valutazione del merito creditizio).</li>
            <li><B>InPost</B> – consegna negli armadietti automatici; la mappa per la scelta dell’armadietto (InPost Geowidget) viene caricata dai server di InPost solo quando la apre nel modulo d’ordine.</li>
            <li><B>Intermediari di spedizione e corrieri</B> – Base Courier (in precedenza BLPaczka) e Furgonetka (prenotazione delle spedizioni) e i corrieri che consegnano il pacco (InPost, DPD, UPS, GLS e altri indicati nell’avviso di spedizione); per le spedizioni fuori dall’UE — anche agenti e autorità doganali del paese di destinazione.</li>
            <li><B>Fornitore di hosting di posta elettronica</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Polonia (KRS 0000939910, NIP 9721323212) (invio delle e-mail transazionali e della newsletter, casella kontakt@kalkmate.pl).</li>
            <li><B>Fornitore del server (VPS)</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Polonia (KRS 0000220286, NIP 8992520556), data center a Milano (Italia, UE) (archiviazione del database, delle foto degli esercizi e dei file dei Servizi).</li>
            <li><B>OpenRouter, Inc.</B> (USA) – intermediario per l’accesso ai modelli di IA; riceve i messaggi AI Chat dall’area clienti e le foto e i testi degli esercizi inviati dalla calcolatrice KalkMate (punto 3.7) e, come soluzione di riserva, i messaggi della chat sul sito. Non gli trasmettiamo il Suo indirizzo e-mail.</li>
            <li><B>Fornitori di modelli di IA</B> (tramite OpenRouter) – per impostazione predefinita Google (Gemini); se nell’area clienti è stato scelto un altro modello — il suo fornitore (attualmente sono disponibili, tra gli altri, modelli di Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI e Perplexity) o un soggetto che mette a disposizione tale modello per conto di OpenRouter. Ricevono il contenuto della richiesta, compresa la foto o il testo dell’esercizio dalla calcolatrice, esclusivamente per generare una risposta; nelle impostazioni di OpenRouter abbiamo disattivato l’uso delle richieste per l’addestramento dei modelli, e i modelli DeepSeek e Qwen sono messi a disposizione da fornitori scelti da OpenRouter, non dai loro sviluppatori cinesi.</li>
            <li><B>Anthropic, PBC</B> (USA) – il modello di IA Claude: risposte nella chat sul sito (punto 3.6), bozze di risposta alla corrispondenza (punto 3.13) e traduzione dei contenuti della newsletter.</li>
            <li><B>Google</B> – accesso con un account Google (se lo sceglie), finestra «Recensioni clienti Google» dopo un acquisto (punto 3.5) e recapito delle notifiche push su Android — Firebase Cloud Messaging (se le attiva, punto 3.19).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – strumento di analisi (mappe di calore, registrazioni delle sessioni) utilizzato solo previo consenso ai cookie analitici — cfr. sezione 9.</li>
            <li><B>Fornitore del software di contabilità</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Varsavia, Polonia (KRS 0000424600, NIP 5222885734) — sistema di contabilità online (tenuta dei libri contabili, dati delle fatture).</li>
            <li><B>Soggetti autorizzati per legge</B> – autorità pubbliche, comprese le autorità fiscali e doganali, e tribunali (qualora la legge lo richieda).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              I soggetti che trattano dati per nostro conto lo fanno sulla base di accordi sul trattamento dei dati e sono
              tenuti a mantenerne la riservatezza e ad applicare misure di sicurezza adeguate. Gli operatori di pagamento, i
              corrieri, Google (per il sondaggio), Klarna e le autorità pubbliche possono essere titolari autonomi del
              trattamento — in tal caso trattano i dati secondo le proprie regole. Non vendiamo dati personali.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Trasferimenti fuori dal SEE", title: "Trasferimenti", accent: "fuori dal SEE",
      body: (
        <>
          <P>
            Alcuni destinatari (tra cui OpenRouter, Anthropic, i fornitori di modelli di IA, Google, Microsoft e le società
            statunitensi del gruppo Stripe) possono trattare dati al di fuori dello Spazio economico europeo (SEE), in
            particolare negli USA. In tali casi:
          </P>
          <UL>
            <li>il trasferimento si basa su una decisione di adeguatezza della Commissione europea (per i soggetti certificati nell’ambito dell’EU-US Data Privacy Framework) o su clausole contrattuali tipo approvate dalla Commissione europea,</li>
            <li>quando un ordine viene spedito in un paese al di fuori del SEE, trasmettiamo i dati del destinatario al corriere e alle autorità doganali di tale paese, poiché ciò è necessario per l’esecuzione del contratto (art. 49, par. 1, lett. b), del GDPR).</li>
          </UL>
          <Gap>
            <P>Può ottenere una copia delle garanzie applicate scrivendo a <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Diritti degli utenti", title: "Diritti", accent: "degli utenti",
      body: (
        <>
          <P>Ai sensi del GDPR, Le spettano i seguenti diritti:</P>

          <SubH>8.1. Accesso ai dati — art. 15 del GDPR</SubH>
          <P>
            Ha il diritto di ottenere la conferma che sia o meno in corso un trattamento dei Suoi dati personali e, in tal caso,
            di accedervi e di riceverne una copia.
          </P>

          <SubH>8.2. Rettifica — art. 16 del GDPR</SubH>
          <P>Ha il diritto di ottenere senza ingiustificato ritardo la rettifica dei dati inesatti o l’integrazione dei dati incompleti.</P>

          <SubH>8.3. Cancellazione («diritto all’oblio») — art. 17 del GDPR</SubH>
          <P>
            In determinati casi ha il diritto di chiedere la cancellazione dei Suoi dati personali. Può cancellare Lei stesso
            l’account nell’area clienti — in tal caso cancelliamo l’account, le note, le verifiche, le conversazioni AI Chat, la
            cronologia degli esercizi e le foto dalla calcolatrice e i consensi; gli ordini vengono conservati nella misura
            richiesta dalla legge.
          </P>

          <SubH>8.4. Limitazione del trattamento — art. 18 del GDPR</SubH>
          <P>In determinate situazioni può chiedere la limitazione del trattamento dei dati.</P>

          <SubH>8.5. Portabilità dei dati — art. 20 del GDPR</SubH>
          <P>
            Ha il diritto di ricevere i Suoi dati in un formato strutturato, di uso comune e leggibile da dispositivo automatico
            e di trasmetterli a un altro titolare del trattamento.
          </P>

          <SubH>8.6. Opposizione — art. 21 del GDPR</SubH>
          <P>
            Ha il diritto di opporsi al trattamento per finalità di marketing o basato sul legittimo interesse (ad es.
            statistiche delle visite, determinazione della fonte dell’ordine, promemoria di pagamento, richieste di recensione,
            messaggi di servizio automatici). Può disiscriversi dai promemoria di pagamento e dalle richieste di recensione
            tramite il link contenuto nel messaggio.
          </P>

          <SubH>8.7. Revoca del consenso — art. 7, par. 3, del GDPR</SubH>
          <P>
            Se il trattamento si basa sul consenso, può revocarlo in qualsiasi momento (newsletter — link «disiscriviti» o area
            clienti; cookie analitici — sezione 9; pubblicazione di una recensione — via e-mail). La revoca non pregiudica la
            liceità del trattamento effettuato prima della revoca.
          </P>

          <SubH>8.8. Reclamo all’autorità di controllo — art. 77 del GDPR</SubH>
          <P>
            Ha il diritto di proporre reclamo al Presidente dell’Ufficio polacco per la protezione dei dati personali (PUODO) o
            all’autorità di controllo del Suo paese di residenza
            qualora ritenga che il trattamento dei Suoi dati violi il GDPR.
          </P>
          <InfoBox title="PUODO · contatti">
            ul. Stawki 2, 00-193 Warszawa, Polonia<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>Per esercitare i diritti sopra indicati, La preghiamo di contattarci via e-mail o tramite il modulo di contatto.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookie", title: "Cookie", accent: "",
      body: (
        <>
          <SubH>9.1. Cosa sono i cookie e la memoria del browser</SubH>
          <P>
            I cookie sono piccoli file di testo salvati sul dispositivo dell’utente durante la navigazione di un sito web. La
            memoria del browser (localStorage, sessionStorage) funziona in modo analogo — di seguito descriviamo entrambi
            insieme.
          </P>

          <SubH>9.2. Categorie e consenso</SubH>
          <ULWide>
            <li><B>Necessari</B> — indispensabili per le funzioni da Lei richieste (accesso, carrello, modulo d’ordine, pagamento, chat, memorizzazione della Sua scelta nel banner). Non richiedono consenso.</li>
            <li><B>Analitici</B> — Microsoft Clarity (mappe di calore, registrazioni delle sessioni), memorizzazione della fonte del traffico e percorso della visita associato a una conversazione della chat. Li utilizziamo <B>solo dopo che ha cliccato su «Accetta tutti»</B> nel banner del consenso.</li>
          </ULWide>
          <P>
            Non utilizziamo cookie pubblicitari né pixel di reti pubblicitarie. Le statistiche delle visite (punto 3.2) e
            l’analisi anonima degli acquisti (punto 3.3) funzionano senza cookie e senza salvare nulla sul Suo dispositivo.
          </P>

          <SubH>9.3. Elenco dei cookie e delle chiavi della memoria del browser</SubH>
          <DataTable
            head={["Nome", "Tipo", "Finalità", "Durata", "Categoria"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "la Sua scelta nel banner del consenso (versione, scelta, data)", "fino a modifica", "necessario"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "cookie (HttpOnly)", "sessione dell’utente che ha effettuato l’accesso", "30 giorni", "necessario"],
              ["next-auth.csrf-token, next-auth.callback-url (anche con prefisso __Host- / __Secure-)", "cookie", "protezione CSRF dell’accesso, ritorno dopo l’accesso", "sessione del browser", "necessario"],
              ["next-auth.state, next-auth.pkce.code_verifier", "cookie", "protezione dell’accesso con Google", "fino a 15 min", "necessario"],
              ["km_post_auth_redirect", "localStorage", "ritorno alla pagina corretta dopo la registrazione o la conferma dell’e-mail", "24 h", "necessario"],
              ["km_cart", "localStorage", "contenuto del carrello", "fino allo svuotamento del carrello", "necessario"],
              ["km_checkout_ctx", "sessionStorage", "paese ed e-mail del modulo durante il reindirizzamento al pagamento", "fino alla chiusura della scheda", "necessario"],
              ["__stripe_mid, __stripe_sid", "cookie (Stripe)", "prevenzione delle frodi nei pagamenti con carta — impostati da Stripe dopo l’apertura del modulo d’ordine (o dopo il consenso analitico, quando viene mostrato il messaggio di pagamento Klarna)", "1 anno / 30 min", "necessario"],
              ["km_ref", "localStorage", "codice partner da un link partner, affinché lo sconto si applichi al momento dell’ordine", "30 giorni", "necessario (su Sua richiesta — accesso tramite un link con codice)"],
              ["kalkmate-panel-lang", "localStorage", "lingua dell’area clienti", "fino a modifica", "necessario"],
              ["km-support-chat", "localStorage", "identificativo della Sua conversazione nella chat (ripresa dopo il ricaricamento)", "fino al clic su «Termina»", "necessario"],
              ["km-support-journey", "sessionStorage", "percorso della visita associato alla conversazione della chat (punto 3.6)", "fino alla chiusura della scheda", "analitico (consenso)"],
              ["km-attr", "localStorage", "prima e ultima fonte del traffico, inviate con l’ordine (punto 3.4)", "90 giorni", "analitico (consenso)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "cookie (Microsoft Clarity)", "riconoscimento degli utenti che ritornano, registrazioni delle sessioni, mappe di calore", "dalla sessione a 1 anno (secondo Microsoft)", "analitico (consenso)"],
            ]}
          />
          <P>
            La finestra «Recensioni clienti Google» dopo un acquisto (punto 3.5) carica uno script di Google, che può impostare
            propri cookie Google secondo le regole di Google. Il pannello di amministrazione (solo per il personale) utilizza un
            cookie di sessione separato.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity viene caricato solo previo consenso ai cookie analitici nel banner del consenso («Accetta tutti»).
            Non registriamo l’area clienti, le pagine di accesso e registrazione, il collegamento della calcolatrice né il modulo
            di recensione, e la registrazione si interrompe quando l’indirizzo della pagina contiene token o dati di pagamento. I
            dati sono trattati da Microsoft Corporation in conformità all’
            <A href="https://learn.microsoft.com/en-us/clarity/faq">informativa sulla privacy di Microsoft Clarity</A>.
          </P>

          <SubH>9.5. Modifica della scelta e gestione dei cookie</SubH>
          <P>
            Può modificare o revocare il consenso in qualsiasi momento tramite il link «Impostazioni cookie» nel piè di pagina di
            ogni pagina — il banner del consenso comparirà di nuovo; dopo aver scelto «Solo essenziali» cancelliamo i cookie
            analitici e i dati salvati nel Suo browser e gli strumenti di analisi smettono di funzionare. Può inoltre bloccare i
            cookie nelle impostazioni del browser; tuttavia, la disattivazione dei cookie necessari può impedire l’accesso,
            l’uso del carrello o l’effettuazione di un ordine.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Sicurezza dei dati", title: "Sicurezza", accent: "",
      body: (
        <>
          <P>Applichiamo misure tecniche e organizzative adeguate per proteggere i dati personali da:</P>
          <UL>
            <li>accesso non autorizzato,</li>
            <li>perdita,</li>
            <li>distruzione,</li>
            <li>modifica non autorizzata,</li>
            <li>divulgazione non autorizzata.</li>
          </UL>
          <Gap size={5}>
            <P>In particolare utilizziamo:</P>
          </Gap>
          <UL>
            <li>la crittografia SSL/TLS (HTTPS), anche tra la calcolatrice e il server,</li>
            <li>la connessione Bluetooth crittografata con l’app mobile, disponibile solo per i telefoni abbinati con il codice visualizzato sullo schermo della calcolatrice; gli esercizi inviati tramite il telefono sono crittografati lungo tutto il percorso tra la calcolatrice e il server (punto 3.19),</li>
            <li>l’archiviazione sicura delle password (bcrypt con salt),</li>
            <li>la protezione delle sessioni utente (cookie HttpOnly, Secure),</li>
            <li>la pseudonimizzazione degli indirizzi IP nelle statistiche (hash con chiave segreta),</li>
            <li>l’accesso ai dati limitato alle persone autorizzate, con accesso a due fattori al pannello di amministrazione,</li>
            <li>limiti alle richieste e protezione dai bot,</li>
            <li>aggiornamenti regolari del software e del sistema,</li>
            <li>il monitoraggio della sicurezza dell’infrastruttura,</li>
            <li>backup giornalieri del database con accesso riservato al Titolare del trattamento.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automazione e profilazione", title: "Automazione", accent: "",
      body: (
        <>
          <P>
            Il Sito non ricorre a processi decisionali automatizzati, compresa la profilazione, che producano effetti giuridici
            nei confronti degli Utenti o incidano in modo analogo significativamente sulla loro persona.
          </P>
          <Gap>
            <P>
              AI Chat nell’area clienti, la risoluzione di esercizi dalla calcolatrice e l’assistente della chat sul sito sono
              strumenti di supporto che rispondono alle domande degli utenti, ma non prendono decisioni automatizzate con
              effetti giuridici. Il percorso della visita associato a una conversazione (solo previo consenso) serve
              esclusivamente ad adattare la risposta e a migliorare il sito. La fonte dell’ordine e le statistiche delle visite
              servono solo a valutare i canali di vendita — non li utilizziamo per creare profili dei clienti né per indirizzare pubblicità.
              Nella finestra della chat La informiamo che sta conversando con un’IA.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Dati dei minori", title: "Dati", accent: "dei minori",
      body: (
        <>
          <P>
            Il Sito KalkMate.pl può essere utilizzato da minorenni (studenti delle scuole secondarie). Se l’utente ha meno di
            18 anni, l’acquisto della calcolatrice e l’utilizzo di AI Chat richiedono il consenso di un genitore o di un tutore
            legale.
          </P>
          <Gap>
            <P>
              Non raccogliamo consapevolmente dati personali di minori di 13 anni senza il consenso dei loro genitori/tutori.
              Una persona di età inferiore a 16 anni può prestare il consenso alla newsletter, alla pubblicazione di una
              recensione o ai cookie analitici solo con il consenso di un genitore o di un tutore legale.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Modifiche dell’informativa", title: "Modifiche", accent: "dell’informativa",
      body: (
        <>
          <P>
            La presente Informativa sulla privacy può essere modificata in seguito allo sviluppo tecnologico, a modifiche
            della normativa o a cambiamenti nell’attività del Sito.
          </P>
          <Gap>
            <P>Informeremo gli Utenti di tutte le modifiche sostanziali tramite:</P>
          </Gap>
          <UL>
            <li>un avviso sulla pagina principale del Sito,</li>
            <li>un messaggio e-mail (per gli utenti registrati).</li>
          </UL>
          <Gap>
            <P>
              La versione aggiornata dell’Informativa sulla privacy è sempre disponibile all’indirizzo:{" "}
              <A href="/it/polityka-prywatnosci">kalkmate.pl/it/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Cronologia delle modifiche</SubH>
          <UL>
            <li><B>2026-12-22</B> — notifiche push su Android tramite Firebase Cloud Messaging di Google (punto 3.19, sezione 6); limitazione del cambio di account della calcolatrice: identificativo dell’ultimo account e data del cambio (punto 3.7, sezioni 4 e 5).</li>
            <li><B>2026-12-21</B> — app mobile KalkMate: Bluetooth, «Internet tramite telefono», aggiornamenti tramite telefono, autorizzazioni, account KalkMate nell’app iOS con «Accedi con Apple» e cancellazione dell’account (punto 3.19, sezioni 4, 5 e 10).</li>
            <li><B>2026-12-19</B> — messaggi automatici (di servizio e di marketing) e registro degli invii (punto 3.15), promemoria di pagamento non completato con codice del 5% per chi ha prestato il consenso (punto 3.10), modulo di iscrizione alla newsletter e materiale «30 esercizi della matura» (punto 3.9), avviso di disponibilità (punto 3.16), carte regalo (punto 3.17), programma «Invita un amico» (punto 3.18); nuovi periodi di conservazione (sezione 5).</li>
            <li><B>2026-12-14</B> — statistiche delle visite senza cookie, analisi anonima degli acquisti, fonte dell’ordine, newsletter e consenso al marketing, promemoria di pagamento, richieste di recensione, Recensioni clienti Google, Anthropic (Claude), corrieri e dogana, assistenza remota, elenco dei cookie e della memoria del browser; correzione dei dati dei fornitori (e-mail, database).</li>
            <li><B>2026-12-02</B> — foto degli esercizi dalla calcolatrice.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Contatti", title: "Contatti", accent: "",
      body: (
        <>
          <P>
            Per qualsiasi domanda relativa al trattamento dei dati personali e all’esercizio dei diritti che Le spettano, La
            preghiamo di rivolgersi a:
          </P>
          <UL>
            <li>E-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Telefono: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li><A href="/it/pomoc#kontakt">Modulo di contatto</A>{" "}disponibile sul sito.</li>
          </UL>
          <Gap size={5}>
            <P>Rispondiamo senza ingiustificato ritardo e comunque entro un mese dal ricevimento della richiesta (art. 12, par. 3, del GDPR).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Grazie per la fiducia e per aver scelto KalkMate.pl. Attribuiamo particolare importanza
      alla tutela della Sua privacy e alla sicurezza dei Suoi dati personali.
    </>
  ),
  footerNote: "Ultimo aggiornamento · 2026-12-22 (notifiche push su Android)",
  otherDocLabel: "→ Termini e condizioni",
  homeLabel: "← Home",
};

export default doc;
