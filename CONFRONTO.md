# Confronto tra gli artefatti originali e le app nel sito

Le 5 app sono copie degli artefatti con ritocchi applicati in automatico all'importazione. Questo documento descrive il **trasferimento iniziale del 13/12/2026** (sezioni 2–5); da allora i ritocchi sono cresciuti.

## 1. Codice originale e ritocchi

Il codice di partenza è quello dell'artefatto (impronta SHA-256 qui sotto e in `app/<app>/ORIGINE.txt`). Sopra ci sono oltre 100 ritocchi, soprattutto in Commesse: `strumenti/importa_app.py`, i file `strumenti/*.js` e `strumenti/correzioni.py`. L'elenco aggiornato è in `ORIGINE.txt` di ogni app.

Quelli che toccano i numeri: prezzo della voce bloccabile, tariffa oraria unica 28 €/h nei valori di partenza, colonne M/R/S dell'Excel collegate, lettura del punto delle migliaia. Le formule di dimensionamento (cavi, quadri, tubi, luci, FV) sono quelle originali.

| App | Dimensione | SHA-256 dell'originale (inizio) |
| --- | --- | --- |
| Gestione documenti commesse | 1,6 MB | 0924f783aabfddd0 |
| Archivio impianti FV | 1,2 MB | cddf55942cda1914 |
| Gestione cavi | 820 KB | fe8a25db27bc772f |
| Pulsantiere domotica | 321 KB | 549f22a93e435d2c |
| Progettazione luci | 588 KB | b93099093f39278f |

## 2. Cosa cambia (solo il "contorno")

Il file `shared/ponte.js` fornisce alle app lo stesso `window.claude` che avevano negli artefatti:

- **Dati**: le raccolte di ogni app finiscono nella tabella `documenti_app` dell'archivio centrale, con gli stessi nomi e lo stesso contenuto di prima.
- **Utenti**: l'app entra da sola con l'utente del login unico. Il ruolo dentro l'app (amministratore, editor, visualizzatore) viene dai permessi della pagina iniziale. Le schermate "utenti" interne delle app ora mostrano gli utenti del login unico e non servono più per modificarli.
- **File** (foto, PDF, copie di backup): vanno nell'archivio file di Supabase.
- **Download**: funzionano come prima, scaricando il file sul dispositivo.
- **Memoria del browser**: ogni app ha la sua, quindi Cavi e Pulsantiere (che usavano le stesse chiavi) non si mescolano.
- **Schede tipo Chrome** nella pagina iniziale: ogni sezione aperta resta in una scheda (×  per chiudere, + per aprirne un'altra), anche dopo la chiusura del browser. Se un'app è aperta da sola, in cima c'è la barra "← Tutte le sezioni".
- **Aspetto unico**: tema, colore, vetro e tono sono condivisi da tutte le app.
- **Tessere**: aprono l'app direttamente sulla sezione scelta.

## 3. Prove automatiche (telefono 390 px e PC 1280 px)

| Prova | Commesse | FV | Cavi | Pulsantiere | Luci |
| --- | --- | --- | --- | --- | --- |
| Errori JavaScript (originale / sito) | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Entra senza chiedere la password | sì | sì | sì | sì | sì |
| Stesse tessere e funzioni della Home | sì | sì | sì | sì | sì |
| Apertura diretta dalle tessere | Computi, Dichiarazioni, Cabine MT | Impianti, Credenziali, CCI | Lista cavi, Pressacavi, Quadri BT | Home | Home |
| Creazione salvata e ritrovata dopo il ricaricamento | dati di esempio (clienti, indirizzi, progettisti, materiali) | nuovo impianto | nuovo progetto | nuova casa | nuovo progetto luci |
| Utente in sola lettura: nessun dato scritto | sì | sì | sì | sì | sì |

Le sezioni di calcolo (Cavo singolo, Riempimento tubi e canali, Pressacavi, Elenco tasti, Soglie e norme, Catalogo modelli) mostrano le stesse righe dell'originale. Le uniche differenze sono:

- **Dati di esempio**: l'originale, aperto fuori da Claude, crea da solo progetti ed elementi d'archivio di prova ("2026-001 Impianto Alfa", "Villa Bianchi", cavi da 50 a 185 mm² "· archivio"). Nel sito l'archivio parte vuoto finché non importiamo i vostri dati.
- **Avvisi legati agli artefatti**: "Imposta password" e "Archivio condiviso non raggiungibile in questa vista" non compaiono più, perché l'accesso è quello unico.

## 4. Dati da trasferire

Oggi negli artefatti ci sono circa 3.000 documenti (4,8 MB in tutto). Le quantità le ho lette il 13/12/2026, senza copiare nessun dato.

| App | Documenti | Dimensione |
| --- | --- | --- |
| Gestione documenti commesse | 2.861 | 4,3 MB |
| Archivio impianti FV | 89 | 116 KB |
| Progettazione luci | 32 | 140 KB |
| Gestione cavi | 16 | 191 KB |
| Pulsantiere domotica | 4 | 5 KB |

Il trasferimento si fa quando il progetto Supabase è pronto. I documenti si copiano nella tabella `documenti_app` con gli stessi percorsi, poi le app li ritrovano come prima. In un secondo momento clienti, indirizzi e progettisti si unificano nelle tabelle comuni, con il controllo dei doppioni.

## 5. Da sapere

- Un'app aggiornata nell'artefatto originale va reimportata con `python3 strumenti/importa_app.py <app> <file.html>`.
- Clienti, indirizzi, lavori, impresa e logo sono comuni a Commesse e FV (vedi README, «Archivio comune»).
- Le prove di questo documento sono state fatte con un archivio Supabase simulato.
