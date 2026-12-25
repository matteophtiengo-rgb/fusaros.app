# App Fusaro Impianti

Le app di Fusaro Impianti con **un solo login** e **un solo archivio centrale** (Supabase, PostgreSQL).
Ogni app resta separata e si apre solo quando serve. Tutte leggono gli stessi dati comuni: soggetti, indirizzi, commesse, progettisti, impresa, articoli e utenti.

Lo schema completo, con tabelle e collegamenti, è nel documento *Archivio centrale Fusaro Impianti – schema*.

## Struttura

| Percorso | Contenuto |
| --- | --- |
| `index.html` | Launcher: accesso e tutte le tessere, divise in gruppi |
| `shared/` | Parti comuni: `config.js` (collegamento all'archivio), `fusaro.js` (login, permessi, tema), `launcher.js`, `fusaro.css`, `icone.css`, logo |
| `app/` | Le 5 app trasferite dagli artefatti: codice originale più i ritocchi elencati in `app/<app>/ORIGINE.txt` (vedi `CONFRONTO.md`) |
| `shared/ponte.js` | Collega le app trasferite al login unico e all'archivio centrale |
| `strumenti/importa_app.py` | Reimporta un'app quando viene aggiornata nell'artefatto e riapplica i ritocchi; `strumenti/correzioni.py` contiene le correzioni del controllo del 25/12/2026 |
| `shared/vendor/` | Librerie copiate nel sito, versione fissa (`VERSIONI.md`) |
| `sezioni/` | Sezioni nuove, scritte direttamente sull'archivio centrale (`soggetti.js`, `calcolo_tv*.js`) |
| `sw.js`, `manifest.webmanifest` | Cache per aperture veloci e installazione come app sul telefono |
| `supabase/schema.sql` | Script che crea tabelle, numerazione delle commesse, controllo doppioni e regole di accesso |
| `tests/` | Prove automatiche dello script e della pagina |

## Messa in funzione

1. **Supabase.** Crea un progetto (regione Francoforte, *eu-central-1*). Poi vai in **SQL Editor → New query**, incolla tutto `supabase/schema.sql` e premi **Run**. Lo script si può rilanciare senza perdere dati.
2. **Indirizzi di ritorno.** In **Authentication → URL Configuration**, metti l'indirizzo del sito in *Site URL* e in *Redirect URLs* (per esempio `https://matteophtiengo-rgb.github.io/fusaros.app/`). Servono per i link di conferma e di recupero password.
3. **Collegamento.** In `shared/config.js` inserisci *Project URL* e chiave *anon public* (si trovano in **Project Settings → API**). La chiave *service_role* non va mai inserita qui.
4. **Pubblicazione.** In **Settings → Pages** del repository scegli *Deploy from a branch*, ramo `main`, cartella `/ (root)`.
5. **Primo accesso.** Apri il sito e scegli **Crea account**: il primo account registrato diventa amministratore.
6. **Chiudere le iscrizioni.** Metti `permettiRegistrazione: false` in `shared/config.js` e disattiva le iscrizioni in Supabase (**Authentication → Sign In / Providers**). I colleghi si invitano da **Authentication → Users → Invite user**. Nascono come *Esterno* senza accesso, e l'amministratore assegna ruolo e app da **Menu → Utenti e permessi**.

## Ruoli

| Ruolo | Cosa può fare |
| --- | --- |
| Amministratore | Tutto, compresi utenti, permessi, impresa e credenziali |
| Editor | Legge e modifica nelle app assegnate (di base tutte) |
| Visualizzatore | Solo lettura |
| Esterno | Solo le app assegnate una per una e, in quelle, solo i documenti e i file dei **lavori assegnati** |

Le regole stanno nel database (Row Level Security). Anche chi aggira le pagine non legge i dati senza permesso.

- **Esterni**: in *Utenti e permessi* si scrivono i numeri dei lavori assegnati (tabella `esterni_lavori`). Il database mostra solo i documenti con quel numero: DiCo, quadri, piani, manuali, cabine, computi (prezzi compresi), impianti FV e i loro file. In Cavi, Domotica e Luci il numero va scritto nel nome del progetto. Listino, costi e altri lavori restano chiusi.
- **Credenziali FV**: stanno in due raccolte (`credenziali`, `impianti_cred`) che il database fa leggere solo agli amministratori. L'editor può modificare l'impianto senza vederle né cancellarle.
- **La mia impresa**: la leggono tutti, la modifica solo l'amministratore.
- **File allegati**: vale il livello dell'app a cui appartengono.
- Deve restare sempre almeno un amministratore attivo (lo controlla il database). Con più amministratori, dentro le app il primo creato si chiama `admin`, gli altri hanno il loro nome utente.
- **Accesso con il nome utente**: l'e-mail non viene mai rivelata; dopo 10 password sbagliate il nome utente si blocca 15 minuti.

## Tessere e permessi

Le 50 tessere sono nella tabella `sezioni` (più *Calcolo impianto TV*, aggiunta dal launcher a chi ha Quadri e cavi). Ognuna appartiene a un'app (commesse, fv, cavi, pulsantiere, luci, fv3d, archivio).

- Il **livello dell'app intera** (nessuno, lettura, modifica) vale per tutte le sue tessere e protegge anche i dati nel database.
- Il **livello della singola sezione** decide quali tessere si vedono e se si aprono in sola lettura.
- Credenziali e Utenti e permessi si vedono solo dagli amministratori.

Ogni tessera apre l'app trasferita (colonna `pagina`) direttamente sulla sezione giusta, oppure una sezione nuova (colonna `modulo`).

Per tenere leggero il launcher, all'apertura si scaricano circa 30 KB compressi, più la libreria di Supabase. Ogni sezione si scarica solo quando la apri, oppure in anticipo quando il dito o il mouse si avvicina alla tessera. Le icone sono solo quelle usate (`tests/genera_icone.py`) invece del font completo.

## Aspetto comune

Tema (Chiaro, Penombra, Scuro, Sistema), colore, vetro e tono sono quelli di Gestione documenti commesse e valgono per la pagina iniziale e per tutte le app. Si scelgono dal menu utente oppure dalle impostazioni di qualsiasi app: la scelta passa alle altre e segue l'utente su ogni dispositivo (`shared/aspetto.js`, `shared/ponte.js`).

## Una sola app

Ogni app ha la stessa testata: il selettore «Nome app · sezione ▾» con le sezioni permesse, Impostazioni e «Tutte le voci dell'app». Home, logo e schede interne delle app sono nascosti: c'è una sola scheda per app nella pagina iniziale e le sezioni della stessa app si aprono lì (`shared/ponte.js`, `shared/launcher.js`).

## Archivio comune

Commesse e Archivio FV usano gli stessi dati, salvati una volta sola con app `archivio` in `documenti_app`:

| Dato | Commesse | Archivio FV |
| --- | --- | --- |
| Clienti | `team/archivio/clienti` (nome unico) | `clienti` (ragione sociale o nome e cognome, sede) |
| Indirizzi | `team/archivio/indirizzi` | dentro la scheda cliente (`indirizzi`) |
| Lavori | `team/archivio/lavori` (codice = numero) | `lavori` (codice `job_<numero>`) |
| Impresa | `team/impresa` | `config/azienda` |

**Logo dell'impresa**: uno solo per tutte le app: è il logo della copertina di Commesse (`impresa.logoCop = 'lib:<id>'`, immagini in `logosCop`). FV lo legge in `config/copertina.logo` (non più salvato lì), Quadri e cavi in Impostazioni › Report, Domotica e Luci in Impostazioni › PDF. Cambiarlo o toglierlo in un'app vale per tutte; una copia (`fusaro-logo`) resta nel browser per l'avvio.

Il ponte traduce i campi nei due sensi e tiene anche quelli propri dell'altra app. Lo script `supabase/migrazione_archivio_comune.sql` ha copiato i dati esistenti (le righe originali restano come copia). Listino materiale (listino) e per dichiarazioni sono già unici, in Commesse; cataloghi tecnici (moduli FV, apparecchi, comandi, cavi, piastre) restano delle singole app. Prova: `python3 tests/prova_archivio_comune.py . /tmp/a`.

## Utenti

L'amministratore crea gli account da **Utenti e permessi › Nuovo utente**: nome, nome utente, password iniziale, ruolo ed e-mail facoltativa. Senza e-mail l'account ha un indirizzo tecnico `<utente>@utenti.fusaro.invalid` (non riceve posta) e si entra con il nome utente. In ogni utente, **E-mail e password** permette di collegare o togliere l'e-mail, impostare una nuova password ed eliminare l'account. Funzioni nel database: `supabase/utenti_admin.sql` (già incluso in `schema.sql`).

## Schede fissate

Nella barra delle schede, la scheda aperta ha il tasto puntina per fissarla in alto: le fissate stanno a sinistra (solo icona), non hanno la X e seguono l'utente su ogni dispositivo. La prima volta sono fissate Commesse e Impianti FV (se permesse). Se l'amministratore toglie l'accesso, la scheda resta fissata ma bloccata (lucchetto) con un avviso e il tasto per toglierla.

## Importa anagrafiche

Sezione *Archivi › Importa anagrafiche* (`shared/anagrafiche.js`): si caricano i **Moduli dati anagrafici** compilati (PDF con campi, privati e società; i moduli vuoti sono in `shared/moduli/`). I campi vengono letti nel browser, si controllano e si salvano nell'archivio comune: cliente (con tipo soggetto, CF, P.IVA, PEC, SDI) più gli indirizzi *Domicilio*, *Sede amministrativa*, *Luogo di intervento*. Se esiste già un cliente con stesso CF, P.IVA o nome, si propone di aggiornarlo riempiendo solo i campi vuoti. Tipologia di intervento, uso dell'edificio e note finiscono nelle note del cliente.

## Catalogo Metel

Il catalogo completo del gestionale (centinaia di migliaia di articoli) sta nella tabella `metel` (`supabase/metel.sql`, già in `schema.sql`), protetta: lo leggono solo gli utenti con accesso a Commesse. L'amministratore lo carica da *Archivi › Catalogo Metel* con il file TXT (tracciato Metel; stessa lettura di Commesse: prezzi al pezzo, sconto, netto). In Commesse, *Catalogo Metel* cerca sul server (`cerca_metel`) e *Aggiorna i prezzi del listino dal catalogo* usa `metel_per_codici`: il catalogo non viene mai scaricato tutto. Al caricamento si scelgono le **marche da tenere nel database** (proposte: quelle usate nel listino, le più comuni e quelle scelte l'altra volta); **tutte** le marche vanno anche in un file compresso per marca nel bucket privato `metel`. In Commesse, scegliendo una marca che non è nel database o scrivendo un suo codice, il ponte apre il file di quella marca (poi resta nel browser finché il catalogo non cambia); anche l'aggiornamento dei prezzi per codice cerca nei file i codici che il database non ha. I prezzi non vanno mai nel repository. In *Listino materiale › Opere compiute › Analisi interne* il pulsante **Ricalcola da Metel** (`strumenti/ricalcola_int.js`) aggiorna i prezzi dei materiali delle analisi interne (categoria aperta o tutte) dal catalogo Metel, o dal listino Metel se un codice manca: prima mostra cosa cambia, segnala le variazioni oltre il 15% e i codici non trovati; la manodopera resta invariata e il nuovo prezzo va nello storico. Nel computo, un codice di analisi interna (o di un'altra opera compiuta del listino) scritto direttamente nella voce la compila e la collega al **preziario del computo**; nel preziario, **Aggiorna dai listini** (`strumenti/voce_listino.js`) aggiunge le voci con codice del listino non ancora collegate e riporta i prezzi a quelli attuali (es. dopo *Ricalcola da Metel*). Come già per i materiali collegati delle analisi, i prezzi del computo presi dalle **analisi interne** (righe del preziario e voci inserite dal listino o col codice) **si sincronizzano da soli** con il listino: all'apertura del computo e quando il listino cambia mentre è aperto. Le voci prese dalle analisi interne entrano da sole nel preziario del computo. Correzione: i materiali delle voci con «Nostra voce dal listino» erano collegati all'intera analisi e prendevano tutti il suo prezzo totale; ora ognuno prende il prezzo del materiale con lo stesso codice nell'analisi interna. Il preziario elenca anche le analisi interne usate come «Nostra voce». Nella finestra *Analisi del prezzo*, i campi di **Nostra voce corrispondente** (codice e descrizione) cercano direttamente nel nostro listino (prima le analisi interne): scelta la voce, si collega come con «Dal listino».

## Velocità

- **Copia locale delle raccolte grandi** (dal ponte, per tutte le app): sopra le 200 righe (es. listino materiale di Commesse) la raccolta resta nel browser (IndexedDB, separata per utente, cancellata all'uscita). Alla riapertura si scaricano solo le righe cambiate e l'elenco degli id; se qualcosa non torna si riscarica tutto.
- **Grafica precompilata**: Cavi, Pulsantiere e Luci usavano Tailwind compilato nel browser a ogni apertura; ora `tw.css` è preparato all'importazione (stessa versione 3.4.17). Confronto pixel per pixel di tutte le sezioni, chiaro/scuro, PC/telefono: identico.

## Calcolo impianto TV

Sezione di Quadri e cavi (`sezioni/calcolo_tv*.js`): disegno trascinabile con i livelli alle prese. **Salva** mette il disegno in `documenti_app` (app `cavi`, raccolta `team/tv`), collegato a un numero di lavoro. L'esportazione PDF, Word ed Excel usa `shared/report.js`, lo stesso motore dei report di Gestione cavi. Sono compresi nel backup unico (non nel vecchio backup di Gestione cavi). Se il segnale non basta, schema e PDF portano l'avviso «IMPIANTO DA CORREGGERE».

## Backup unico

*Amministrazione › Backup e ripristino* (`shared/backup.js`, solo amministratori): un file con i dati di tutte le app, volendo anche i file allegati (zip). Contiene credenziali FV e prezzi: va tenuto al sicuro.

- **Ripristino**: si scelgono le app, si vede quanti documenti cambiano e solo dopo si conferma. Prima di scrivere si salva l'archivio attuale. L'eliminazione dei documenti creati dopo il backup è facoltativa.
- **Copie automatiche**: una al giorno, alla prima apertura del portale da parte di un amministratore, in `allegati/backup/` (ultime 14, solo dati). Si attivano dopo `supabase/correzioni_25_12_2026.sql`, che rende quella cartella leggibile ai soli amministratori.
- **Promemoria** nella pagina iniziale se non si scarica un backup da 7 giorni.
- «Backup» dentro ogni app porta a questa pagina. I file vecchi delle singole app si ripristinano da *Backup vecchi di una singola app*.

## Grafica e versione

All'apertura di un'app si vede una schermata neutra con il logo finché dati e sezione non sono pronti. Il portale confronta la propria versione con `shared/versione.json` all'avvio, quando si torna sulla scheda e ogni 5 minuti: se è cambiata e nessuno sta lavorando si ricarica da solo, altrimenti avvisa.

## Assistenza

Il pulsante salvagente (in alto in ogni app, e nel menu della pagina iniziale) apre **Richiedi assistenza**: oggetto e descrizione, più app, sezione, pagina, browser e schermo aggiunti da soli. I ticket vanno nella tabella `ticket` (`supabase/ticket.sql`, già in `schema.sql`): chiunque sia attivo può inviarli, **solo gli amministratori li leggono** (sezione *Ticket di assistenza*, con stato, nota interna ed eliminazione; il numero dei ticket aperti compare nel menu).

## Tema automatico

Con il tema "Sistema" il ponte passa a ogni app "chiaro" o "scuro" già deciso: in automatico alcune app originali mescolavano riquadri chiari e testo chiaro.

## Importazioni

Quando un'app salva molti documenti di fila (ripristino o importazione) compare una barra di avanzamento e lo schermo resta bloccato fino alla fine; chiudendo la pagina il browser chiede conferma.

## Numerazione delle commesse

In Commesse › Lavori, **+ Nuovo lavoro** propone il numero successivo dell'anno nello stesso stile di quelli già usati (es. C26181 → C26182, 26166 → 26167); se l'anno non ha ancora lavori parte da **C + anno + 000** (C27000). Il numero si può cambiare. Se due persone creano lo stesso numero insieme, la seconda riceve il successivo.

La funzione `numera_commessa` dello schema riguarda la tabella `commesse`, che le app trasferite non usano.

## Più persone insieme

- Ogni salvataggio passa dalla funzione `salva_documento`: se intanto un altro ha salvato lo stesso documento, le due modifiche si **uniscono**; se avete cambiato lo stesso dato compare una finestra con tre scelte (i miei valori, i suoi, salva la mia come copia).
- Il numero progressivo delle DiCo lo conferma il database: due persone non possono prendere lo stesso.
- Chiudendo una scheda o il browser con modifiche non salvate viene chiesta conferma.
- Prima di eseguire `supabase/correzioni_25_12_2026.sql` il sito funziona come prima, senza questi controlli.

## Numeri

Il punto seguito da tre cifre separa le **migliaia** (1.250 = milleduecentocinquanta), la virgola i **decimali**. Uscendo dal campo il numero si sistema con un avviso e il tasto «Intendevo 1,250»; unità e simboli (€, m, %) si tolgono; un testo che non è un numero si segnala in rosso. Eccezione: le misure in metri di Progettazione luci, dove 1.250 resta 1,25. I valori già salvati non si toccano.

## Doppioni

Prima di salvare un soggetto, le app chiamano `soggettiSimili()` (funzione `soggetti_simili` nel database). La funzione segnala i soggetti con lo stesso codice fiscale, la stessa partita IVA o un nome simile, così si possono verificare prima di salvare.

## Prove

```bash
# Script SQL su un Postgres locale con le parti di Supabase simulate (serve l'estensione pgcrypto)
psql -d prova -f tests/stub_supabase.sql -f supabase/schema.sql -f tests/test_regole.sql
# Pagina su telefono, tablet e PC, tema chiaro e scuro (richiede Playwright)
python3 tests/prova_pagina.py . /tmp/screenshot
```

## Trasferimento sul server della ditta

1. Si esporta il database da Supabase (backup) e lo si importa sul server della ditta, che può essere Supabase installato in proprio o un PostgreSQL.
2. Si aggiorna `shared/config.js` con il nuovo indirizzo.
3. Il dominio della ditta, per esempio `app.fusaroimpianti.it`, si può collegare a questo sito da **Settings → Pages → Custom domain**.

## Materiali Metel da Excel (Commesse)
Nel computo: **Materiali Metel da Excel…** (sotto i capitoli) oppure, dentro l'analisi di una voce, **Importa Excel Metel**.
Il file ha una riga per articolo con le colonne *Sigla*, *Codice articolo*, *Quantità*, *U.M.*, *Descrizione* (facoltative *Capitolo*, *Quadro*, *Note*); ogni foglio è un elenco (es. un quadro).
- Si scelgono i fogli (quelli senza capitoli, tipo «Unico», di norma ripetono gli altri e non sono spuntati) e come creare le voci: una per foglio, una per capitolo del foglio o una per articolo.
- Prezzo = netto Metel: listino Metel dell'app, poi catalogo (sigla + codice, poi lo stesso codice in qualsiasi marca: es. «SCH» nel file → «SNR» in Metel; questi casi sono segnalati da controllare).
- Gli articoli senza prezzo entrano con il prezzo vuoto e sono elencati prima di importare. I tempi di posa vanno completati nell'analisi.

## Campi di testo
Mentre si scrive in un campo, gli aggiornamenti dei dati arrivati dal server aspettano (finché si esce dal campo o ci si ferma 2–3 secondi): la pagina non si ridisegna sotto le dita.

## Prezzo della voce bloccabile (Commesse)
Nel computo il prezzo di ogni voce si può sempre scrivere, anche quando viene dall'analisi o dal preziario (il valore calcolato si vede in grigio nel campo).
- Scrivendo sopra un prezzo calcolato, la voce si blocca da sola (lucchetto pieno).
- Lucchetto chiuso: vale il prezzo scritto, nei totali, nel PDF e negli Excel; analisi, preziario e listino non lo cambiano. Costi, ore e margini restano quelli dell'analisi.
- Lucchetto aperto: il prezzo torna a seguire analisi o preziario.

## Computo PDF (tracciato PriMus)
Il PDF di computo con «Num.Ord. / TARIFFA / DESIGNAZIONE DEI LAVORI / SOMMANO» (anche senza prezzi) è letto come capitoli, voci con codice, U.M. e righe di misura.
- Dopo la lettura il messaggio dice se i numeri d'ordine sono completi («56 voci su 56») oppure quali mancano.
- Funziona per «Importa computo», «Aggiungi da computo di terzi» (la numerazione dei capitoli prosegue) e «Importa nel listino» (codice, descrizione, U.M., prezzo se c'è).
- Se il PDF ha i «SOMMANO» ma non è leggibile con certezza, non si importa nulla invece di creare righe sbagliate.

## Aggiornamenti del sito
Il sito si controlla a ogni apertura (nessuna copia vecchia per 10 minuti). La versione è in fondo al menu utente; se esce una nuova versione mentre l'app è aperta compare «È disponibile una nuova versione» con il pulsante Ricarica.

### Aspetto uguale ovunque
Il tema scelto nella pagina iniziale o in una qualsiasi app vale per tutte le schede: quella in vista si ricarica appena non si sta scrivendo, le altre quando ci si torna. Dopo un refresh resta quello scelto (il salvataggio sul profilo usa sempre l'aspetto più recente).
