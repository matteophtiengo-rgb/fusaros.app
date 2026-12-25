# Aggiornare un'app del portale dopo una modifica all'artefatto

Le 5 app del portale sono copie degli artefatti Claude originali, collegate al login unico e al database centrale (Supabase) da `shared/ponte.js`. Se modifichi un artefatto, il portale cambia solo quando la nuova versione viene importata.

| App | Codice | Artefatto (slug) |
| --- | --- | --- |
| Gestione documenti commesse | `commesse` | dba37edd-ec70-4d92-9233-1379868c5027 |
| Archivio impianti FV | `fv` | 013c7571-5ccb-4696-827c-5ae51d2fbe31 |
| Gestione cavi (Quadri e cavi) | `cavi` | 0f993be8-66f5-4b86-b5d8-2df3f3aade11 |
| Pulsantiere domotica | `pulsantiere` | 4d5c41e4-7180-4c33-aaa5-96712cc3e290 |
| Progettazione luci | `luci` | 178df4fd-5b95-4e8a-8126-9fd82981b875 |

## Procedura

1. Salva l'HTML attuale dell'artefatto, intero, in `/tmp/fz/<codice>.html` (lettura dell'artefatto, a pezzi se è grande). Salva anche le altre app che servono alle prove.
2. `python3 strumenti/importa_app.py <codice> /tmp/fz/<codice>.html`
   - copia il codice byte per byte, aggiunge le righe del ponte e riapplica i ritocchi di `ritocchi()` e le correzioni di `strumenti/correzioni.py`;
   - se un ritocco non trova più il suo testo, si ferma con un errore: adatta il ritocco al nuovo codice (o toglilo, se l'artefatto ha già corretto il problema), mai a formule e calcoli;
   - aggiorna `app/<codice>/ORIGINE.txt` (SHA-256 dell'originale e ritocchi applicati).
   - per Cavi, Pulsantiere e Luci compila anche la grafica Tailwind in `app/<codice>/tw.css` (serve `npx`, scarica la stessa versione usata dall'artefatto). Le classi composte dal programma sono in `strumenti/classi_<codice>.json`: se una modifica aggiunge schermate nuove, rigenerale aprendo tutte le sezioni (vedi `tests/raccogli_classi.py`) prima di importare;
3. Prove (Chrome in `/usr/bin/google-chrome`):
   - `python3 tests/prova_app.py . /tmp/fz /tmp/prove <codice>` → «errori originale: 0 | anteprima: 0 | collegata: 0»;
   - `python3 tests/prova_archivio_comune.py . /tmp/arch` se l'app è Commesse o FV (clienti, indirizzi, lavori, impresa, logo);
   - `python3 tests/prova_testata.py . /tmp/testa` → «ERRORI: 0» (barra in alto, menu, telefono/tablet/PC).
4. Guarda almeno uno screenshot per tema (chiaro e scuro) della parte modificata.
5. Aggiorna `VERSIONE` in `shared/launcher.js` e lo stesso testo in `shared/versione.json` (data e numero; se sono diversi il portale segnala sempre una versione nuova): compare in fondo al menu utente e permette di vedere se il browser ha la versione nuova.
6. Commit su `main` e push: GitHub Pages pubblica in circa un minuto. Il sito controlla la versione a ogni apertura; chi ha già il portale aperto vede «È disponibile una nuova versione» e deve premere Ricarica.
7. Se cambia `supabase/`, lo script va eseguito a mano su Supabase (SQL Editor) dopo un backup.

## Da sapere

- I **dati** inseriti negli artefatti non arrivano nel portale. Per portarli: nell'artefatto *Backup* → scarica il file; nel portale, stessa app, *Ripristina* (guida: «Spostare i dati nel portale»).
- Se l'artefatto cambia **dove salva i dati** (nomi delle raccolte), controlla in `shared/ponte.js` l'archivio comune (`ALIAS_DEF`, `ALIAS_DOC`, logo): clienti, indirizzi, lavori, impresa e logo sono condivisi tra le app.
- Le parti del portale (barra in alto, schede, archivio comune, logo, assistenza, utenti) stanno nel sito, non negli artefatti: un aggiornamento non le tocca.
- Mai mettere nel repository la chiave segreta di Supabase né dati sensibili: il sito è pubblico.
