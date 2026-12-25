-- =====================================================================
--  FUSARO IMPIANTI · Archivio centrale (Supabase / PostgreSQL)
--  Versione 1 · dicembre 2026
--
--  Come si usa: Supabase → SQL Editor → New query → incolla tutto → Run.
--  Lo script si può rilanciare: non cancella dati esistenti.
--
--  Contenuto
--   1. Estensioni
--   2. Elenco delle app
--   3. Utenti (profili) e permessi
--   4. Tabelle comuni: impresa, soggetti, indirizzi, progettisti,
--      commesse, articoli
--   5. Dati delle app: progetti, credenziali, allegati
--   6. Registro delle modifiche
--   7. Funzioni di accesso e regole (Row Level Security)
--   8. Archivio file (Storage)
-- =====================================================================

-- 1. ESTENSIONI ---------------------------------------------------------
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- Funzione comune: aggiorna data e autore dell'ultima modifica
create or replace function public.tocca_aggiornato()
returns trigger language plpgsql as $$
begin
  new.aggiornato := now();
  new.aggiornato_da := auth.uid();
  return new;
end $$;

-- 2. ELENCO DELLE APP ---------------------------------------------------
create table if not exists public.app_elenco (
  codice      text primary key,
  nome        text not null,
  descrizione text,
  icona       text,                 -- nome icona per la pagina iniziale
  percorso    text,                 -- cartella nel sito (es. 'cavi/')
  url_attuale text,                 -- indirizzo della versione attuale finché non è trasferita
  gruppo      text not null default 'leggera' check (gruppo in ('leggera','3d')),
  ordine      int  not null default 0,
  attiva      boolean not null default true
);

insert into public.app_elenco (codice, nome, descrizione, icona, percorso, url_attuale, gruppo, ordine) values
 ('commesse',    'Gestione documenti commesse', 'Lavori, computi, dichiarazioni, quadri CE, manutenzioni', 'folders',    'commesse/',    'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', 'leggera', 10),
 ('fv',          'Archivio impianti FV',        'Cantieri, impianti, pratiche, credenziali, CCI',          'solar-panel','fv/',          'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', 'leggera', 20),
 ('cavi',        'Gestione cavi',               'Pressacavi e piastre, lista cavi, quadri BT',             'plug',       'cavi/',        'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', 'leggera', 30),
 ('pulsantiere', 'Pulsantiere domotica',        'Case e stanze, tasti, foglio cantiere, distinta',         'device-tablet','pulsantiere/','https://claude.ai/artifact/AZ4at64FSCciBRQCwmZuRH', 'leggera', 40),
 ('luci',        'Progettazione luci',          'Planimetrie, punti luce, verifiche, vista 3D',            'bulb',       'luci/',        'https://claude.ai/artifact/3uhaCZSvcCezRNhe3KeXHv', '3d',      50),
 ('archivio',    'Archivio comune',             'Soggetti, articoli, impresa',                             'database',   null,           null,                                                'leggera',  5),
 ('fv3d',        'Fotovoltaico 3D',             'Falde, moduli, ombre e stringhe (in sviluppo)',           'cube',       'fv3d/',        null,                                                '3d',      60)
on conflict (codice) do nothing;
update public.app_elenco set nome = 'Archivio comune', descrizione = 'Clienti, indirizzi, lavori e dati dell''impresa, comuni a tutte le app' where codice = 'archivio';

-- 2b. SEZIONI (le tessere del launcher) -------------------------------
-- Ogni tessera appartiene a un'app: i permessi si danno per app ('*')
-- o per singola sezione. ruolo_minimo = 'admin' la mostra solo agli amministratori.
create table if not exists public.sezioni (
  codice        text primary key,
  app           text not null references public.app_elenco(codice) on delete cascade,
  gruppo        text not null,
  gruppo_ordine int  not null default 0,
  nome          text not null,
  descrizione   text,
  icona         text,
  ordine        int  not null default 0,
  url_attuale   text,               -- versione attuale finché la sezione non è trasferita
  modulo        text,               -- file della sezione nel sito (es. 'sezioni/soggetti.js')
  pagina        text,               -- app trasferita che contiene la sezione (es. 'app/cavi/?apri=Lista cavi')
  ruolo_minimo  text check (ruolo_minimo in ('admin')),
  attiva        boolean not null default true
);

-- Se la tabella esisteva già (script rilanciato), aggiungo la colonna
alter table public.sezioni add column if not exists pagina text;

insert into public.sezioni (codice, app, gruppo, gruppo_ordine, nome, descrizione, icona, ordine, url_attuale, modulo, ruolo_minimo, pagina) values
 ('commesse', 'commesse', 'Commesse e documenti', 10, 'Lavori', 'Lavori comuni a tutte le app, con i loro documenti', 'folders', 10, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Lavori'),
 ('computi', 'commesse', 'Commesse e documenti', 10, 'Computi', 'Computi metrici, analisi costi, varianti e revisioni', 'calculator', 20, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Computi'),
 ('dichiarazioni', 'commesse', 'Commesse e documenti', 10, 'Dichiarazioni', 'DiCo secondo l''Allegato I del D.M. 37/08', 'file-certificate', 30, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Dichiarazioni'),
 ('quadri_ce', 'commesse', 'Commesse e documenti', 10, 'Quadri CE', 'Dichiarazione UE e verbale di collaudo', 'layout-grid', 40, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Quadri CE'),
 ('manutenzioni', 'commesse', 'Commesse e documenti', 10, 'Manutenzioni', 'Piani e scadenzario', 'shield-check', 50, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Manutenzioni'),
 ('manuali', 'commesse', 'Commesse e documenti', 10, 'Manuali d''uso', 'Libretti d''uso per impianto', 'book', 60, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Manuali d''uso'),
 ('cabine', 'commesse', 'Commesse e documenti', 10, 'Cabine MT', 'Schede di manutenzione CEI 78-17', 'bolt', 70, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Cabine MT'),
 ('cantieri_fv', 'fv', 'Fotovoltaico', 20, 'Cantieri FV', 'Gli stessi lavori, con pratiche e checklist del fotovoltaico', 'folder', 10, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, null, 'app/fv/?apri=Cantieri'),
 ('impianti_fv', 'fv', 'Fotovoltaico', 20, 'Impianti FV', 'Elenco, stato e pratiche di ogni impianto', 'solar-panel', 20, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, null, 'app/fv/?apri=Impianti'),
 ('fv_tecnici', 'fv', 'Fotovoltaico', 20, 'Dati tecnici', 'Moduli, inverter, accumuli, autotest e protezioni', 'sun', 30, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, null, 'app/fv/?apri=Dati tecnici impianti'),
 ('fv_fiscali', 'fv', 'Fotovoltaico', 20, 'Dati fiscali', 'Titolare, proprietà, ubicazione, POD e dati GSE', 'receipt', 40, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, null, 'app/fv/?apri=Dati fiscali impianti'),
 ('credenziali', 'fv', 'Fotovoltaico', 20, 'Credenziali', 'Inverter (utente e installatore) e altre credenziali', 'key', 50, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, 'admin', 'app/fv/?apri=Credenziali'),
 ('manuali_fv', 'fv', 'Fotovoltaico', 20, 'Manuali FV', 'Guide dell''app FusionSolar, per impianto', 'book-2', 60, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, null, 'app/fv/?apri=Manuali'),
 ('cci', 'fv', 'Fotovoltaico', 20, 'CCI', 'Controllore centrale d''impianto: obbligo, dati e verifiche', 'cpu', 70, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, null, 'app/fv/?apri=CCI'),
 ('progetti_cavi', 'cavi', 'Quadri e cavi', 30, 'Progetti cavi', 'Ordini, quadri, colonne ed elenco cavi', 'list-details', 10, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Progetti'),
 ('pressacavi', 'cavi', 'Quadri e cavi', 30, 'Pressacavi e piastre', 'Soluzione, fori, layout, piastre e magazzino', 'box', 20, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Pressacavi e piastre'),
 ('lista_cavi', 'cavi', 'Quadri e cavi', 30, 'Lista cavi', 'Tracciato dei cavi del progetto', 'plug', 30, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Lista cavi'),
 ('quadri', 'cavi', 'Quadri e cavi', 30, 'Quadri BT', 'Interruttori, cavi, Δu e Icc', 'bolt', 40, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Quadri BT'),
 ('schema_quadro', 'cavi', 'Quadri e cavi', 30, 'Schema quadro', 'Linee, unifilare, distinta e targhette', 'schema', 50, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Schema quadro'),
 ('cavo_singolo', 'cavi', 'Quadri e cavi', 30, 'Cavo singolo', 'Pressacavo e piastra per un solo cavo', 'calculator', 60, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Cavo singolo'),
 ('riempimento', 'cavi', 'Quadri e cavi', 30, 'Riempimento tubi e canali', 'TAZ, FMP, CTA e canaline metalliche', 'ruler-2', 70, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Riempimento tubi e canali'),
 ('pulsantiere', 'pulsantiere', 'Domotica', 40, 'Case e pulsantiere', 'Zone, stanze e composizione delle placche', 'device-tablet', 10, 'https://claude.ai/artifact/AZ4at64FSCciBRQCwmZuRH', null, null, 'app/pulsantiere/?apri=Case e pulsantiere'),
 ('elenco_tasti', 'pulsantiere', 'Domotica', 40, 'Elenco tasti', 'Funzione, tipo e carico di ogni tasto', 'list', 20, 'https://claude.ai/artifact/AZ4at64FSCciBRQCwmZuRH', null, null, 'app/pulsantiere/?apri=Elenco tasti'),
 ('foglio_cantiere', 'pulsantiere', 'Domotica', 40, 'Foglio di cantiere', 'Griglia da stampare per l''installatore', 'file-text', 30, 'https://claude.ai/artifact/AZ4at64FSCciBRQCwmZuRH', null, null, 'app/pulsantiere/?apri=Foglio di cantiere'),
 ('distinta_domotica', 'pulsantiere', 'Domotica', 40, 'Distinta materiali', 'Codici con quantità e importi', 'packages', 40, 'https://claude.ai/artifact/AZ4at64FSCciBRQCwmZuRH', null, null, 'app/pulsantiere/?apri=Materiali'),
 ('luci', 'luci', 'Progettazione 3D', 50, 'Progetti luci', 'Elenco, dati e pianta di ogni progetto', 'bulb', 10, 'https://claude.ai/artifact/3uhaCZSvcCezRNhe3KeXHv', null, null, 'app/luci/?apri=Progetti luci'),
 ('planimetria', 'luci', 'Progettazione 3D', 50, 'Planimetria', 'Ambienti, apparecchi e lux sulla pianta', 'map', 20, 'https://claude.ai/artifact/3uhaCZSvcCezRNhe3KeXHv', null, null, 'app/luci/?apri=Planimetria'),
 ('vista_3d', 'luci', 'Progettazione 3D', 50, 'Vista 3D', 'Grezzo, rendering, sole e luce esterna', 'cube', 30, 'https://claude.ai/artifact/3uhaCZSvcCezRNhe3KeXHv', null, null, 'app/luci/?apri=Vista 3D'),
 ('punti_luce', 'luci', 'Progettazione 3D', 50, 'Punti luce', 'Tabella degli apparecchi', 'table', 40, 'https://claude.ai/artifact/3uhaCZSvcCezRNhe3KeXHv', null, null, 'app/luci/?apri=Punti luce'),
 ('producibilita', 'luci', 'Progettazione 3D', 50, 'Producibilità FV', 'Producibilità mese per mese', 'chart-bar', 50, 'https://claude.ai/artifact/3uhaCZSvcCezRNhe3KeXHv', null, null, 'app/luci/?apri=Fotovoltaico'),
 ('riepilogo_luci', 'luci', 'Progettazione 3D', 50, 'Riepilogo luci', 'Potenze, lux ed esportazioni', 'report', 60, 'https://claude.ai/artifact/3uhaCZSvcCezRNhe3KeXHv', null, null, 'app/luci/?apri=Riepilogo'),
 ('fv3d', 'fv3d', 'Progettazione 3D', 50, 'Fotovoltaico 3D', 'Falde, moduli, ombre e stringhe (in sviluppo)', 'cube-plus', 70, null, null, null, null),
 ('listino', 'commesse', 'Archivi', 60, 'Listino materiale', 'Listino: prezzi e analisi per i computi', 'tag', 20, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Listino materiale'),
 ('catalogo_metel', 'archivio', 'Archivi', 60, 'Catalogo Metel', 'Carica il listino Metel del gestionale (file TXT)', 'database-import', 32, null, 'interno:metel', 'admin', null),
 ('anagrafiche', 'archivio', 'Archivi', 60, 'Importa anagrafiche', 'Dai moduli dati anagrafici compilati dai clienti (PDF)', 'file-import', 31, null, 'interno:anagrafiche', null, null),
 ('clienti_commesse', 'commesse', 'Archivi', 60, 'Clienti e indirizzi', 'Archivio unico di clienti, proprietari e indirizzi', 'users', 30, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Clienti e indirizzi'),
 ('progettisti', 'commesse', 'Archivi', 60, 'Progettisti', 'Tecnici e studi di progettazione', 'user-check', 40, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Progettisti'),
 ('materiali_commesse', 'commesse', 'Archivi', 60, 'Materiali per dichiarazioni', 'Componenti e marcature per le DiCo', 'package', 50, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, null, 'app/commesse/?apri=Materiali'),
 ('catalogo_fv', 'fv', 'Archivi', 60, 'Catalogo modelli FV', 'Moduli, inverter e accumuli', 'solar-panel-2', 70, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, null, 'app/fv/?apri=Catalogo modelli'),
 ('soglie_fv', 'fv', 'Archivi', 60, 'Soglie e norme FV', 'Limiti e riferimenti normativi', 'scale', 80, 'https://claude.ai/artifact/19rWJ9oheeipFazi5eZiyn', null, null, 'app/fv/?apri=Soglie e norme'),
 ('archivio_piastre', 'cavi', 'Archivi', 60, 'Archivio piastre', 'Piastre e forature', 'layout-board', 90, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Archivio piastre'),
 ('archivio_cavi', 'cavi', 'Archivi', 60, 'Archivio cavi', 'Sigle, sezioni e diametri', 'plug-connected', 100, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Archivio cavi'),
 ('matrici', 'cavi', 'Archivi', 60, 'Matrici', 'Matrici di foratura', 'grid-dots', 110, 'https://claude.ai/artifact/2vifSHm6B5VRGndbALcz6c', null, null, 'app/cavi/?apri=Matrici'),
 ('archivio_comandi', 'pulsantiere', 'Archivi', 60, 'Archivio comandi', 'Comandi Vimar e prezzi', 'toggle-left', 120, 'https://claude.ai/artifact/AZ4at64FSCciBRQCwmZuRH', null, null, 'app/pulsantiere/?apri=Archivio comandi'),
 ('archivio_apparecchi', 'luci', 'Archivi', 60, 'Archivio apparecchi', 'Apparecchi di illuminazione', 'lamp', 130, 'https://claude.ai/artifact/3uhaCZSvcCezRNhe3KeXHv', null, null, 'app/luci/?apri=Archivio apparecchi'),
 ('utenti', 'archivio', 'Amministrazione', 90, 'Utenti e permessi', 'Ruoli, nomi utente e accesso alle sezioni', 'users', 10, null, 'interno:utenti', 'admin', null),
 ('impresa', 'commesse', 'Amministrazione', 90, 'La mia impresa', 'Dati di Fusaro Impianti per i documenti', 'building', 20, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, 'admin', 'app/commesse/?apri=La mia impresa'),
 ('ticket', 'archivio', 'Amministrazione', 90, 'Ticket di assistenza', 'Segnalazioni e richieste degli utenti', 'lifebuoy', 15, null, 'interno:ticket', 'admin', null),
 ('backup', 'archivio', 'Amministrazione', 90, 'Backup e ripristino', 'Un solo backup per tutte le app', 'database-export', 30, null, 'interno:backup', 'admin', null),
 ('attivita', 'commesse', 'Amministrazione', 90, 'Attività e modifiche', 'Chi ha fatto cosa in Commesse', 'history', 40, 'https://claude.ai/artifact/U858ZCaZJoct9N9BLiNNge', null, 'admin', 'app/commesse/?apri=Attività e modifiche')
on conflict (codice) do update set app = excluded.app, gruppo = excluded.gruppo, gruppo_ordine = excluded.gruppo_ordine,
  nome = excluded.nome, descrizione = excluded.descrizione, icona = excluded.icona, ordine = excluded.ordine,
  url_attuale = excluded.url_attuale, modulo = excluded.modulo, ruolo_minimo = excluded.ruolo_minimo, pagina = excluded.pagina, attiva = true;

-- Tessere sostituite (le sezioni accorpate prima sono ora separate come nelle app)
update public.sezioni set attiva = false where codice not in ('commesse', 'computi', 'dichiarazioni', 'quadri_ce', 'manutenzioni', 'manuali', 'cabine', 'cantieri_fv', 'impianti_fv', 'fv_tecnici', 'fv_fiscali', 'credenziali', 'manuali_fv', 'cci', 'progetti_cavi', 'pressacavi', 'lista_cavi', 'quadri', 'schema_quadro', 'cavo_singolo', 'riempimento', 'pulsantiere', 'elenco_tasti', 'foglio_cantiere', 'distinta_domotica', 'luci', 'planimetria', 'vista_3d', 'punti_luce', 'producibilita', 'riepilogo_luci', 'fv3d', 'listino', 'clienti_commesse', 'anagrafiche', 'catalogo_metel', 'progettisti', 'materiali_commesse', 'catalogo_fv', 'soglie_fv', 'archivio_piastre', 'archivio_cavi', 'matrici', 'archivio_comandi', 'archivio_apparecchi', 'utenti', 'ticket', 'impresa', 'backup', 'attivita');




-- 3. UTENTI E PERMESSI --------------------------------------------------
-- Un profilo per ogni account di Supabase Auth (creato in automatico).
create table if not exists public.profili (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text,
  nome         text,
  ruolo        text not null default 'external'
               check (ruolo in ('admin','editor','viewer','external')),
  disattivato  boolean not null default false,
  creato       timestamptz not null default now(),
  aggiornato   timestamptz not null default now(),
  aggiornato_da uuid
);

-- Livello per app (e in futuro per sezione: '*' = tutta l'app).
-- Se manca la riga vale il livello del ruolo: editor = modifica,
-- viewer = lettura, external = nessuno.
create table if not exists public.permessi (
  utente   uuid not null references public.profili(id) on delete cascade,
  app      text not null references public.app_elenco(codice) on delete cascade,
  sezione  text not null default '*',
  livello  text not null check (livello in ('nessuno','lettura','modifica')),
  primary key (utente, app, sezione)
);

-- Il primo account registrato diventa amministratore; i successivi
-- nascono "esterni" senza accesso finché l'amministratore non li abilita.
create or replace function public.nuovo_utente()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profili (id, email, nome, ruolo, utente)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)),
          case when exists (select 1 from public.profili) then 'external' else 'admin' end,
          (select case when exists (select 1 from public.profili where lower(utente) = b) then b || '.' || substr(md5(new.id::text), 1, 4) else b end
             from (select lower(regexp_replace(split_part(new.email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g')) as b) x))
  on conflict (id) do nothing;
  return new;
end $$;

-- Nome utente per entrare anche senza scrivere l'e-mail (es. 'matteo')
alter table public.profili add column if not exists utente text;
update public.profili set utente = lower(regexp_replace(split_part(email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g'))
 where utente is null and email is not null
   and not exists (select 1 from public.profili q where lower(q.utente) = lower(regexp_replace(split_part(profili.email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g')));
create unique index if not exists profili_utente on public.profili (lower(utente));

-- L'accesso con il nome utente usa accesso_utente() (in fondo allo script)
-- Ognuno può cambiare il proprio nome utente, se non è già usato
create or replace function public.aggiorna_mio_utente(p_utente text)
returns text language plpgsql security definer set search_path = public as $$
declare u text := lower(btrim(p_utente));
begin
  if u !~ '^[a-z0-9._-]{3,30}$' then return 'Il nome utente deve avere da 3 a 30 caratteri: lettere, numeri, punto, trattino.'; end if;
  if exists (select 1 from public.profili where lower(utente) = u and id <> auth.uid()) then return 'Questo nome utente è già usato.'; end if;
  update public.profili set utente = u where id = auth.uid();
  return null;
end $$;

-- Preferenze personali (vista delle tessere, gruppi chiusi…), seguono l'utente su ogni dispositivo
alter table public.profili add column if not exists preferenze jsonb not null default '{}'::jsonb;

create or replace function public.salva_preferenze(p jsonb)
returns void language sql security definer set search_path = public as $$
  update public.profili set preferenze = coalesce(p, '{}'::jsonb) where id = auth.uid()
$$;

-- Ognuno può correggere il proprio nome (non il ruolo)
create or replace function public.aggiorna_mio_nome(p_nome text)
returns void language sql security definer set search_path = public as $$
  update public.profili set nome = nullif(btrim(p_nome), '') where id = auth.uid()
$$;

drop trigger if exists su_nuovo_utente on auth.users;
create trigger su_nuovo_utente after insert on auth.users
  for each row execute function public.nuovo_utente();

-- Utenti creati dall'amministratore (nome utente e password), con e-mail facoltativa da collegare dopo.
-- Rilanciabile. Gli account senza e-mail hanno un indirizzo tecnico "<utente>@utenti.fusaro.invalid"
-- (dominio riservato: non riceve posta); si entra con il nome utente.
create extension if not exists pgcrypto with schema extensions;

create or replace function public.email_tecnica(p_utente text) returns text
language sql immutable as $$ select lower(btrim(p_utente)) || '@utenti.fusaro.invalid' $$;

create or replace function public.crea_utente(p_utente text, p_nome text, p_password text, p_ruolo text default 'viewer', p_email text default null)
returns uuid language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  u text := lower(btrim(p_utente));
  m text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  uid uuid := gen_random_uuid();
begin
  if not public.is_admin() then raise exception 'Solo l''amministratore può creare utenti.'; end if;
  if u !~ '^[a-z0-9._-]{3,30}$' then raise exception 'Il nome utente deve avere da 3 a 30 caratteri: lettere, numeri, punto, trattino.'; end if;
  if exists (select 1 from public.profili where lower(utente) = u) then raise exception 'Questo nome utente è già usato.'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'La password deve avere almeno 8 caratteri.'; end if;
  if coalesce(p_ruolo, '') not in ('admin','editor','viewer','external') then raise exception 'Ruolo non valido.'; end if;
  if m is not null and m !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail non valida.'; end if;
  m := coalesce(m, public.email_tecnica(u));
  if exists (select 1 from auth.users where lower(email) = m) then raise exception 'Questa e-mail è già usata da un altro account.'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', m,
          extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nome', nullif(btrim(p_nome), '')),
          now(), now(), '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', m, 'email_verified', true), 'email', now(), now(), now());

  -- il profilo nasce dal trigger: imposto nome utente, nome e ruolo scelti
  update public.profili set utente = u, nome = coalesce(nullif(btrim(p_nome), ''), u), ruolo = p_ruolo,
         aggiornato = now(), aggiornato_da = auth.uid()
   where id = uid;
  return uid;
end $$;

-- L'amministratore imposta una nuova password (utili per chi non ha e-mail)
create or replace function public.imposta_password(p_id uuid, p_password text)
returns void language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_admin() then raise exception 'Solo l''amministratore può cambiare la password di un altro utente.'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'La password deve avere almeno 8 caratteri.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_id;
  if not found then raise exception 'Utente non trovato.'; end if;
end $$;

-- Collega (o cambia, o togli) l'e-mail di un utente: serve per "Password dimenticata?" e per entrare con l'e-mail
create or replace function public.collega_email(p_id uuid, p_email text)
returns text language plpgsql security definer set search_path = public, extensions, auth as $$
declare m text := nullif(lower(btrim(coalesce(p_email, ''))), ''); u text;
begin
  if not public.is_admin() then raise exception 'Solo l''amministratore può cambiare l''e-mail di un utente.'; end if;
  select utente into u from public.profili where id = p_id;
  if u is null then raise exception 'Utente non trovato.'; end if;
  if m is not null and m !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail non valida.'; end if;
  m := coalesce(m, public.email_tecnica(u));
  if exists (select 1 from auth.users where lower(email) = m and id <> p_id) then raise exception 'Questa e-mail è già usata da un altro account.'; end if;
  update auth.users set email = m, email_confirmed_at = coalesce(email_confirmed_at, now()), email_change = '', email_change_token_new = '', updated_at = now() where id = p_id;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', m, 'email_verified', true), updated_at = now() where user_id = p_id and provider = 'email';
  update public.profili set email = m, aggiornato = now(), aggiornato_da = auth.uid() where id = p_id;
  return m;
end $$;

-- Elimina un account (non il proprio)
create or replace function public.elimina_utente(p_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Solo l''amministratore può eliminare utenti.'; end if;
  if p_id = auth.uid() then raise exception 'Non puoi eliminare il tuo account.'; end if;
  delete from auth.users where id = p_id;
end $$;

revoke all on function public.crea_utente(text, text, text, text, text) from public, anon;
revoke all on function public.imposta_password(uuid, text) from public, anon;
revoke all on function public.collega_email(uuid, text) from public, anon;
revoke all on function public.elimina_utente(uuid) from public, anon;
grant execute on function public.crea_utente(text, text, text, text, text) to authenticated;
grant execute on function public.imposta_password(uuid, text) to authenticated;
grant execute on function public.collega_email(uuid, text) to authenticated;
grant execute on function public.elimina_utente(uuid) to authenticated;

-- 4. TABELLE COMUNI -----------------------------------------------------
-- Impresa: una sola riga (id = 1).
create table if not exists public.impresa (
  id            int primary key default 1 check (id = 1),
  ragione_sociale text,
  forma_giuridica text,
  piva          text,
  cf            text,
  via text, civico text, cap text, comune text, prov text, localita text,
  tel text, cell text, email text, pec text, web text,
  cciaa text, rea text,
  logo          text,               -- percorso del logo nello Storage
  dati          jsonb not null default '{}'::jsonb,  -- legale rappresentante, responsabile tecnico, abilitazioni…
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid
);
insert into public.impresa (id, ragione_sociale) values (1, 'Fusaro Impianti') on conflict (id) do nothing;

-- Soggetti: clienti, proprietari, amministratori, enti.
create table if not exists public.soggetti (
  id            uuid primary key default gen_random_uuid(),
  tipo          text not null default 'persona_fisica'
                check (tipo in ('persona_fisica','persona_giuridica','pa')),
  denominazione text not null,      -- nome e cognome, o ragione sociale
  cognome text, nome text, forma_giuridica text,
  cf text, piva text,
  tel text, cell text, email text, pec text,
  via text, civico text, cap text, comune text, prov text, localita text,
  nascita_luogo text, nascita_prov text, nascita_data date,
  note          text,
  dati          jsonb not null default '{}'::jsonb,
  origine       text,               -- da quale app è stato importato
  origine_id    text,               -- id che aveva nell'app di origine
  creato        timestamptz not null default now(),
  creato_da     uuid default auth.uid(),
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid
);
create index if not exists soggetti_cf   on public.soggetti (upper(replace(cf,' ','')));
create index if not exists soggetti_piva on public.soggetti (replace(piva,' ',''));
create index if not exists soggetti_den  on public.soggetti using gin (lower(denominazione) gin_trgm_ops);

-- Indirizzi: luoghi dei lavori, ognuno con il suo proprietario.
create table if not exists public.indirizzi (
  id             uuid primary key default gen_random_uuid(),
  proprietario_id uuid references public.soggetti(id) on delete restrict,
  etichetta      text,
  via text, civico text, scala text, piano text, interno text,
  cap text, comune text, prov text, localita text, regione text, cod_istat text,
  foglio text, particella text, subalterno text, uso text,
  pod            text,
  potenza_disp   numeric(10,2),     -- kW
  lat double precision, lon double precision,
  note           text,
  dati           jsonb not null default '{}'::jsonb,
  origine text, origine_id text,
  creato        timestamptz not null default now(),
  creato_da     uuid default auth.uid(),
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid
);
create index if not exists indirizzi_proprietario on public.indirizzi (proprietario_id);
create index if not exists indirizzi_pod on public.indirizzi (pod);

create table if not exists public.progettisti (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null,
  qualifica text, albo text, albo_prov text, albo_num text,
  cf text, tel text, email text, note text,
  origine text, origine_id text,
  creato        timestamptz not null default now(),
  creato_da     uuid default auth.uid(),
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid
);

-- Commesse: numero automatico C + anno a 2 cifre + progressivo (C27000).
create table if not exists public.contatori_commesse (
  anno   int primary key,
  ultimo int not null
);

create table if not exists public.commesse (
  id              uuid primary key default gen_random_uuid(),
  numero          text unique,      -- assegnato in automatico se vuoto
  numero_origine  text,             -- numero dei periodi precedenti, se diverso
  anno            int,
  committente_id  uuid references public.soggetti(id) on delete restrict,
  indirizzo_id    uuid references public.indirizzi(id) on delete restrict,
  progettista_id  uuid references public.progettisti(id) on delete set null,
  descrizione     text,
  tipo_intervento text,
  stato           text not null default 'aperta'
                  check (stato in ('preventivo','aperta','sospesa','chiusa','annullata')),
  data_inizio date, data_fine date,
  note            text,
  dati            jsonb not null default '{}'::jsonb,
  origine text, origine_id text,
  creato        timestamptz not null default now(),
  creato_da     uuid default auth.uid(),
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid
);
create index if not exists commesse_committente on public.commesse (committente_id);
create index if not exists commesse_indirizzo   on public.commesse (indirizzo_id);

create or replace function public.numera_commessa()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a int; n int;
begin
  if new.anno is null then new.anno := extract(year from coalesce(new.data_inizio, current_date))::int; end if;
  if new.numero is null or btrim(new.numero) = '' then
    insert into public.contatori_commesse (anno, ultimo) values (new.anno, 0)
      on conflict (anno) do update set ultimo = public.contatori_commesse.ultimo + 1
      returning ultimo into n;
    new.numero := 'C' || lpad((new.anno % 100)::text, 2, '0')
                      || case when n < 1000 then lpad(n::text, 3, '0') else n::text end;
  end if;
  return new;
end $$;

drop trigger if exists commesse_numero on public.commesse;
create trigger commesse_numero before insert on public.commesse
  for each row execute function public.numera_commessa();

-- Esterni: vedono solo le commesse assegnate.
create table if not exists public.commesse_esterni (
  utente      uuid not null references public.profili(id) on delete cascade,
  commessa_id uuid not null references public.commesse(id) on delete cascade,
  primary key (utente, commessa_id)
);

-- Articoli: catalogo materiali unico per tutte le app.
create table if not exists public.articoli (
  id           uuid primary key default gen_random_uuid(),
  categoria    text not null
               check (categoria in ('materiale','cavo','apparecchio','comando','modulo_fv','inverter','altro')),
  marca        text,
  codice       text,
  descrizione  text not null,
  unita        text not null default 'pz',
  prezzo       numeric(12,2),       -- prezzo di listino, euro
  prezzo_data  date,
  attivo       boolean not null default true,
  dati_tecnici jsonb not null default '{}'::jsonb,
  note         text,
  origine text, origine_id text,
  creato        timestamptz not null default now(),
  creato_da     uuid default auth.uid(),
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid
);
create index if not exists articoli_cat    on public.articoli (categoria, marca, codice);
create index if not exists articoli_ricerca on public.articoli using gin (lower(coalesce(codice,'') || ' ' || descrizione) gin_trgm_ops);

-- 5. DATI DELLE APP ------------------------------------------------------
-- Un progetto = un documento di un'app (impianto FV, progetto cavi,
-- casa delle pulsantiere, progetto luci, dichiarazione, computo…).
create table if not exists public.progetti (
  id           uuid primary key default gen_random_uuid(),
  app          text not null references public.app_elenco(codice),
  tipo         text not null default 'progetto',  -- es. 'impianto', 'dico', 'computo'
  commessa_id  uuid references public.commesse(id) on delete restrict,  -- può restare vuoto (preventivi)
  indirizzo_id uuid references public.indirizzi(id) on delete set null,
  nome         text not null default '',
  dati         jsonb not null default '{}'::jsonb,
  archiviato   boolean not null default false,
  versione     int not null default 1,            -- per accorgersi di modifiche contemporanee
  origine text, origine_id text,
  creato        timestamptz not null default now(),
  creato_da     uuid default auth.uid(),
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid
);
create index if not exists progetti_app      on public.progetti (app, tipo);
create index if not exists progetti_commessa on public.progetti (commessa_id);

create or replace function public.incrementa_versione()
returns trigger language plpgsql as $$
begin new.versione := old.versione + 1; return new; end $$;

drop trigger if exists progetti_versione on public.progetti;
create trigger progetti_versione before update on public.progetti
  for each row execute function public.incrementa_versione();

-- Credenziali dei portali (GSE, distributori…): solo amministratori.
-- Da fare prima di caricarle: cifrare il campo segreto (Supabase Vault).
create table if not exists public.credenziali (
  id           uuid primary key default gen_random_uuid(),
  commessa_id  uuid references public.commesse(id) on delete cascade,
  progetto_id  uuid references public.progetti(id) on delete cascade,
  portale      text not null,
  utente_portale text,
  segreto      text,
  note         text,
  creato        timestamptz not null default now(),
  creato_da     uuid default auth.uid(),
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid
);

-- Allegati: file nello Storage, collegati a commessa e/o progetto.
create table if not exists public.allegati (
  id          uuid primary key default gen_random_uuid(),
  app         text references public.app_elenco(codice),
  commessa_id uuid references public.commesse(id) on delete cascade,
  progetto_id uuid references public.progetti(id) on delete cascade,
  tipo        text,
  nome_file   text not null,
  percorso    text not null,          -- percorso nel bucket 'allegati'
  dimensione  bigint,
  creato      timestamptz not null default now(),
  creato_da   uuid default auth.uid()
);

-- Documenti delle app esistenti (trasferite così come sono, con tutte le loro formule).
-- Ogni app salva qui le sue raccolte con lo stesso schema che usava negli artefatti:
-- percorso = raccolta (es. 'orders', 'team/archivio/computi'), id = documento.
create table if not exists public.documenti_app (
  app           text not null references public.app_elenco(codice),
  percorso      text not null,
  id            text not null,
  dati          jsonb not null default '{}'::jsonb,
  creato        timestamptz not null default now(),
  aggiornato    timestamptz not null default now(),
  aggiornato_da uuid default auth.uid(),
  primary key (app, percorso, id)
);
create index if not exists documenti_app_percorso on public.documenti_app (app, percorso);

create or replace function public.tocca_documento()
returns trigger language plpgsql as $$
begin new.aggiornato := now(); new.aggiornato_da := auth.uid(); return new; end $$;
drop trigger if exists documenti_app_aggiornato on public.documenti_app;
create trigger documenti_app_aggiornato before update on public.documenti_app
  for each row execute function public.tocca_documento();

-- Aggiornamenti in tempo reale tra dispositivi (pubblicazione di Supabase Realtime)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'documenti_app') then
    execute 'alter publication supabase_realtime add table public.documenti_app';
  end if;
end $$;

-- Trigger "ultima modifica"
do $$
declare t text;
begin
  foreach t in array array['profili','impresa','soggetti','indirizzi','progettisti','commesse','articoli','progetti','credenziali']
  loop
    execute format('drop trigger if exists %I_aggiornato on public.%I', t, t);
    execute format('create trigger %I_aggiornato before update on public.%I for each row execute function public.tocca_aggiornato()', t, t);
  end loop;
end $$;

-- 6. REGISTRO DELLE MODIFICHE -------------------------------------------
create table if not exists public.registro (
  id        bigint generated always as identity primary key,
  quando    timestamptz not null default now(),
  utente    uuid,
  tabella   text not null,
  azione    text not null,            -- INSERT / UPDATE / DELETE
  record_id uuid,
  app       text,
  dettagli  jsonb
);
create index if not exists registro_quando on public.registro (quando desc);

create or replace function public.registra()
returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := to_jsonb(coalesce(new, old));
  insert into public.registro (utente, tabella, azione, record_id, app, dettagli)
  values (auth.uid(), tg_table_name, tg_op, (r->>'id')::uuid, r->>'app',
          case when tg_op = 'UPDATE' then jsonb_build_object('versione', r->'versione')
               when tg_op = 'DELETE' then r
               else null end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['soggetti','indirizzi','progettisti','commesse','articoli','progetti','credenziali','allegati']
  loop
    execute format('drop trigger if exists %I_registro on public.%I', t, t);
    execute format('create trigger %I_registro after insert or update or delete on public.%I for each row execute function public.registra()', t, t);
  end loop;
end $$;

-- 7. FUNZIONI DI ACCESSO E REGOLE ---------------------------------------
create or replace function public.mio_ruolo()
returns text language sql stable security definer set search_path = public as $$
  select ruolo from public.profili where id = auth.uid() and not disattivato
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.mio_ruolo() = 'admin', false)
$$;

-- Interni = admin, editor, viewer attivi (vedono tutto l'archivio comune)
create or replace function public.is_interno()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.mio_ruolo() in ('admin','editor','viewer'), false)
$$;

-- Livello dell'utente su un'app: 'nessuno' | 'lettura' | 'modifica'
create or replace function public.livello_app(p_app text)
returns text language plpgsql stable security definer set search_path = public as $$
declare r text; l text;
begin
  r := public.mio_ruolo();
  if r is null then return 'nessuno'; end if;
  if r = 'admin' then return 'modifica'; end if;
  select livello into l from public.permessi
   where utente = auth.uid() and app = p_app and sezione = '*';
  if l is null then
    l := case r when 'editor' then 'modifica' when 'viewer' then 'lettura' else 'nessuno' end;
  end if;
  if r = 'viewer' and l = 'modifica' then l := 'lettura'; end if;  -- il visualizzatore non modifica mai
  return l;
end $$;

-- Livello su una singola sezione: prima la riga della sezione, poi quella dell'app
create or replace function public.livello_sezione(p_sezione text)
returns text language plpgsql stable security definer set search_path = public as $$
declare r text; z record; l text;
begin
  r := public.mio_ruolo();
  if r is null then return 'nessuno'; end if;
  select * into z from public.sezioni where codice = p_sezione and attiva;
  if not found then return 'nessuno'; end if;
  if r = 'admin' then return 'modifica'; end if;
  if z.ruolo_minimo = 'admin' then return 'nessuno'; end if;
  select livello into l from public.permessi where utente = auth.uid() and app = z.app and sezione = p_sezione;
  if l is null then l := public.livello_app(z.app); end if;
  if r = 'viewer' and l = 'modifica' then l := 'lettura'; end if;
  return l;
end $$;

-- Le tessere che l'utente collegato può vedere, con il suo livello (una sola chiamata dal launcher)
drop function if exists public.mie_sezioni();
create or replace function public.mie_sezioni()
returns table (codice text, app text, gruppo text, gruppo_ordine int, nome text, descrizione text,
               icona text, ordine int, url_attuale text, modulo text, pagina text, livello text)
language sql stable security definer set search_path = public as $$
  select * from (
    select s.codice, s.app, s.gruppo, s.gruppo_ordine, s.nome, s.descrizione, s.icona, s.ordine,
           s.url_attuale, s.modulo, s.pagina, public.livello_sezione(s.codice) as livello
      from public.sezioni s where s.attiva) t
   where t.livello <> 'nessuno'
   order by t.gruppo_ordine, t.ordine
$$;

-- Può modificare l'archivio comune: admin, o editor con almeno un'app in modifica
create or replace function public.puo_scrivere_comuni()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or (public.mio_ruolo() = 'editor'
          and exists (select 1 from public.app_elenco a where public.livello_app(a.codice) = 'modifica'))
$$;

-- Converte un testo in uuid senza errori (null se non è un uuid)
create or replace function public.uuid_o_null(t text)
returns uuid language sql immutable as $$
  select case when t ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid end
$$;

create or replace function public.esterno_vede_commessa(p_commessa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.commesse_esterni
                  where utente = auth.uid() and commessa_id = p_commessa)
$$;

-- Registro dei permessi (la tabella non ha colonna id uuid)
create or replace function public.registra_permessi()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.registro (utente, tabella, azione, record_id, app, dettagli)
  values (auth.uid(), 'permessi', tg_op, coalesce(new.utente, old.utente), coalesce(new.app, old.app),
          to_jsonb(coalesce(new, old)));
  return coalesce(new, old);
end $$;

drop trigger if exists permessi_registro on public.permessi;
create trigger permessi_registro after insert or update or delete on public.permessi
  for each row execute function public.registra_permessi();

-- Controllo doppioni: soggetti con lo stesso CF o P.IVA, o nome simile.
-- Usata dalle app prima di salvare un nuovo soggetto e durante l'importazione.
create or replace function public.soggetti_simili(
  p_denominazione text, p_cf text default null, p_piva text default null, p_escludi uuid default null)
returns table (id uuid, denominazione text, cf text, piva text, comune text, motivo text, somiglianza real)
language sql stable set search_path = public as $$
  select s.id, s.denominazione, s.cf, s.piva, s.comune,
         case
           when nullif(upper(replace(p_cf,' ','')),'') is not null
                and upper(replace(s.cf,' ','')) = upper(replace(p_cf,' ','')) then 'stesso codice fiscale'
           when nullif(replace(p_piva,' ',''),'') is not null
                and replace(s.piva,' ','') = replace(p_piva,' ','') then 'stessa partita IVA'
           else 'nome simile'
         end,
         similarity(lower(s.denominazione), lower(coalesce(p_denominazione,'')))
    from public.soggetti s
   where (p_escludi is null or s.id <> p_escludi)
     and (  (nullif(upper(replace(p_cf,' ','')),'') is not null and upper(replace(s.cf,' ','')) = upper(replace(p_cf,' ','')))
         or (nullif(replace(p_piva,' ',''),'') is not null and replace(s.piva,' ','') = replace(p_piva,' ',''))
         or similarity(lower(s.denominazione), lower(coalesce(p_denominazione,''))) >= 0.5 )
   order by 7 desc
   limit 10
$$;

-- Attivo le regole su tutte le tabelle
alter table public.app_elenco         enable row level security;
alter table public.sezioni            enable row level security;
alter table public.profili            enable row level security;
alter table public.permessi           enable row level security;
alter table public.impresa            enable row level security;
alter table public.soggetti           enable row level security;
alter table public.indirizzi          enable row level security;
alter table public.progettisti        enable row level security;
alter table public.contatori_commesse enable row level security;
alter table public.commesse           enable row level security;
alter table public.commesse_esterni   enable row level security;
alter table public.articoli           enable row level security;
alter table public.progetti           enable row level security;
alter table public.credenziali        enable row level security;
alter table public.allegati           enable row level security;
alter table public.registro           enable row level security;
alter table public.documenti_app      enable row level security;

-- Tolgo le regole precedenti (lo script si può rilanciare)
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- App
create policy app_leggi   on public.app_elenco for select to authenticated using (public.mio_ruolo() is not null);
create policy app_admin   on public.app_elenco for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy sezioni_leggi on public.sezioni for select to authenticated using (public.mio_ruolo() is not null);
create policy sezioni_admin on public.sezioni for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- Profili: ognuno vede il proprio; gli interni vedono i nomi dei colleghi; solo l'admin modifica
create policy profili_leggi on public.profili for select to authenticated
  using (id = auth.uid() or public.is_interno());
create policy profili_admin on public.profili for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy profili_admin_canc on public.profili for delete to authenticated
  using (public.is_admin() and id <> auth.uid());

-- Permessi
create policy permessi_leggi on public.permessi for select to authenticated
  using (utente = auth.uid() or public.is_admin());
create policy permessi_admin on public.permessi for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Impresa: la leggono tutti gli utenti attivi, la modifica l'admin
create policy impresa_leggi on public.impresa for select to authenticated using (public.mio_ruolo() is not null);
create policy impresa_admin on public.impresa for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Soggetti, indirizzi, progettisti, articoli: interni leggono, chi può scrivere scrive, admin cancella.
-- Gli esterni vedono solo ciò che riguarda le loro commesse.
create policy soggetti_leggi on public.soggetti for select to authenticated using (
  public.is_interno() or exists (
    select 1 from public.commesse c
     where public.esterno_vede_commessa(c.id)
       and (c.committente_id = soggetti.id
            or exists (select 1 from public.indirizzi i where i.id = c.indirizzo_id and i.proprietario_id = soggetti.id))));
create policy soggetti_nuovo on public.soggetti for insert to authenticated with check (public.puo_scrivere_comuni());
create policy soggetti_mod   on public.soggetti for update to authenticated using (public.puo_scrivere_comuni()) with check (public.puo_scrivere_comuni());
create policy soggetti_canc  on public.soggetti for delete to authenticated using (public.is_admin());

create policy indirizzi_leggi on public.indirizzi for select to authenticated using (
  public.is_interno() or exists (
    select 1 from public.commesse c where c.indirizzo_id = indirizzi.id and public.esterno_vede_commessa(c.id)));
create policy indirizzi_nuovo on public.indirizzi for insert to authenticated with check (public.puo_scrivere_comuni());
create policy indirizzi_mod   on public.indirizzi for update to authenticated using (public.puo_scrivere_comuni()) with check (public.puo_scrivere_comuni());
create policy indirizzi_canc  on public.indirizzi for delete to authenticated using (public.is_admin());

create policy progettisti_leggi on public.progettisti for select to authenticated using (
  public.is_interno() or exists (
    select 1 from public.commesse c where c.progettista_id = progettisti.id and public.esterno_vede_commessa(c.id)));
create policy progettisti_nuovo on public.progettisti for insert to authenticated with check (public.puo_scrivere_comuni());
create policy progettisti_mod   on public.progettisti for update to authenticated using (public.puo_scrivere_comuni()) with check (public.puo_scrivere_comuni());
create policy progettisti_canc  on public.progettisti for delete to authenticated using (public.is_admin());

create policy commesse_leggi on public.commesse for select to authenticated
  using (public.is_interno() or public.esterno_vede_commessa(id));
create policy commesse_nuovo on public.commesse for insert to authenticated with check (public.puo_scrivere_comuni());
create policy commesse_mod   on public.commesse for update to authenticated using (public.puo_scrivere_comuni()) with check (public.puo_scrivere_comuni());
create policy commesse_canc  on public.commesse for delete to authenticated using (public.is_admin());

create policy esterni_leggi on public.commesse_esterni for select to authenticated using (utente = auth.uid() or public.is_admin());
create policy esterni_admin on public.commesse_esterni for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy articoli_leggi on public.articoli for select to authenticated using (public.is_interno());
create policy articoli_nuovo on public.articoli for insert to authenticated with check (public.puo_scrivere_comuni());
create policy articoli_mod   on public.articoli for update to authenticated using (public.puo_scrivere_comuni()) with check (public.puo_scrivere_comuni());
create policy articoli_canc  on public.articoli for delete to authenticated using (public.is_admin());

-- Progetti: dipendono dal livello sull'app; gli esterni solo sulle loro commesse
create policy progetti_leggi on public.progetti for select to authenticated using (
  public.livello_app(app) <> 'nessuno'
  and (public.is_interno() or (commessa_id is not null and public.esterno_vede_commessa(commessa_id))));
create policy progetti_nuovo on public.progetti for insert to authenticated with check (
  public.livello_app(app) = 'modifica'
  and (public.is_interno() or (commessa_id is not null and public.esterno_vede_commessa(commessa_id))));
create policy progetti_mod on public.progetti for update to authenticated using (
  public.livello_app(app) = 'modifica'
  and (public.is_interno() or (commessa_id is not null and public.esterno_vede_commessa(commessa_id))))
  with check (
  public.livello_app(app) = 'modifica'
  and (public.is_interno() or (commessa_id is not null and public.esterno_vede_commessa(commessa_id))));
create policy progetti_canc on public.progetti for delete to authenticated using (
  public.is_admin() or (public.livello_app(app) = 'modifica' and creato_da = auth.uid() and public.is_interno()));

-- Credenziali: solo amministratori
create policy credenziali_admin on public.credenziali for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Allegati: come i progetti dell'app
create policy allegati_leggi on public.allegati for select to authenticated using (
  public.livello_app(coalesce(app,'commesse')) <> 'nessuno'
  and (public.is_interno() or (commessa_id is not null and public.esterno_vede_commessa(commessa_id))));
create policy allegati_nuovo on public.allegati for insert to authenticated with check (
  public.livello_app(coalesce(app,'commesse')) = 'modifica'
  and (public.is_interno() or (commessa_id is not null and public.esterno_vede_commessa(commessa_id))));
create policy allegati_canc on public.allegati for delete to authenticated using (
  public.is_admin() or (creato_da = auth.uid() and public.livello_app(coalesce(app,'commesse')) = 'modifica'));

-- Documenti delle app: leggere con livello lettura o modifica sull'app, scrivere con modifica
create policy documenti_leggi on public.documenti_app for select to authenticated using (public.livello_app(app) <> 'nessuno');
create policy documenti_nuovo on public.documenti_app for insert to authenticated with check (public.livello_app(app) = 'modifica');
create policy documenti_mod   on public.documenti_app for update to authenticated using (public.livello_app(app) = 'modifica') with check (public.livello_app(app) = 'modifica');
create policy documenti_canc  on public.documenti_app for delete to authenticated using (public.livello_app(app) = 'modifica');

-- Registro: lo legge solo l'admin; si scrive solo dai trigger
create policy registro_admin on public.registro for select to authenticated using (public.is_admin());

-- Nessuna regola su contatori_commesse: li tocca solo il trigger.

-- Permessi di base: nessun accesso senza login
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
grant execute on function public.soggetti_simili(text,text,text,uuid) to authenticated;
grant execute on function public.livello_app(text) to authenticated;
grant execute on function public.mio_ruolo() to authenticated;
grant execute on function public.livello_sezione(text) to authenticated;
grant execute on function public.mie_sezioni() to authenticated;
grant execute on function public.salva_preferenze(jsonb) to authenticated;
grant execute on function public.aggiorna_mio_nome(text) to authenticated;
grant execute on function public.aggiorna_mio_utente(text) to authenticated;

-- 8. ARCHIVIO FILE (STORAGE) --------------------------------------------
-- Bucket privato 'allegati'. I file si organizzano per commessa:
--   allegati/<id commessa>/<app>/<nome file>
insert into storage.buckets (id, name, public) values ('allegati', 'allegati', false)
on conflict (id) do nothing;

drop policy if exists allegati_file_leggi on storage.objects;
drop policy if exists allegati_file_carica on storage.objects;
drop policy if exists allegati_file_canc on storage.objects;

create policy allegati_file_leggi on storage.objects for select to authenticated using (
  bucket_id = 'allegati' and (public.is_interno()
    or public.livello_app(split_part(name,'/',1)) <> 'nessuno'
    or public.esterno_vede_commessa(public.uuid_o_null(split_part(name,'/',1)))));
create policy allegati_file_carica on storage.objects for insert to authenticated with check (
  bucket_id = 'allegati' and (public.puo_scrivere_comuni()
    or public.livello_app(split_part(name,'/',1)) = 'modifica'
    or public.esterno_vede_commessa(public.uuid_o_null(split_part(name,'/',1)))));
create policy allegati_file_canc on storage.objects for delete to authenticated using (
  bucket_id = 'allegati' and (public.is_admin() or public.livello_app(split_part(name,'/',1)) = 'modifica'));

-- Fine. Primo passo dopo lo script: registrati dalla pagina iniziale
-- delle app; il primo account diventa amministratore.

-- Ticket di assistenza: tutti gli utenti attivi possono inviarli, solo gli amministratori li vedono. Rilanciabile.
create table if not exists public.ticket (
  id          bigint generated always as identity primary key,
  autore      uuid not null default auth.uid() references public.profili(id) on delete cascade,
  oggetto     text not null check (length(btrim(oggetto)) between 3 and 200),
  testo       text not null check (length(testo) <= 8000),
  app         text,          -- app da cui è partito (commesse, fv…) o 'portale'
  sezione     text,          -- sezione aperta in quel momento
  dettagli    jsonb not null default '{}'::jsonb,   -- indirizzo della pagina, browser, schermo
  stato       text not null default 'aperto' check (stato in ('aperto','in_corso','chiuso')),
  nota_admin  text,
  creato      timestamptz not null default now(),
  aggiornato  timestamptz not null default now()
);
alter table public.ticket enable row level security;
drop policy if exists ticket_invia on public.ticket;
drop policy if exists ticket_admin_leggi on public.ticket;
drop policy if exists ticket_admin_modifica on public.ticket;
drop policy if exists ticket_admin_elimina on public.ticket;
-- chi invia non rilegge il ticket: lo vedono solo gli amministratori
create policy ticket_invia on public.ticket for insert to authenticated
  with check (autore = auth.uid() and exists (select 1 from public.profili p where p.id = auth.uid() and not p.disattivato) and stato = 'aperto');
create policy ticket_admin_leggi on public.ticket for select to authenticated using (public.is_admin());
create policy ticket_admin_modifica on public.ticket for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ticket_admin_elimina on public.ticket for delete to authenticated using (public.is_admin());
revoke all on public.ticket from anon;
grant select, insert, update, delete on public.ticket to authenticated;

-- Catalogo Metel completo nel database (ricerca fatta dal server). Rilanciabile.
-- Lo leggono gli utenti che hanno accesso a Commesse; lo carica/aggiorna solo l'amministratore.
-- I prezzi sono quelli del file del gestionale (già scontati): NON vanno mai nel repository pubblico.

create table if not exists public.metel (
  sigla       text not null,          -- sigla Metel del produttore (es. VIW, BTI)
  codice      text not null,          -- codice articolo come lo usa il listino di Commesse
  descrizione text not null default '',
  um          text not null default '',
  listino     text not null default '', -- prezzo di listino al pezzo, "1,234"
  sconto      text not null default '',
  costo       text not null default '', -- prezzo netto al pezzo, "1,234"
  fornitore   text not null default '',
  ean         text not null default '',
  primary key (sigla, codice)
);
create index if not exists metel_codice on public.metel (upper(codice));
alter table public.metel drop column if exists testo;   -- la ricerca la calcola al volo: risparmia spazio nel database

create table if not exists public.metel_info (
  id          int primary key default 1 check (id = 1),
  articoli    int not null default 0,
  aggiornato  text,                   -- data del file (gg/mm/aaaa)
  fonte       text,                   -- nome del file
  sigle       jsonb not null default '{}'::jsonb,   -- { sigla: numero articoli }
  nomi        jsonb not null default '{}'::jsonb,   -- { sigla: nome produttore }
  caricato    timestamptz not null default now()
);

alter table public.metel enable row level security;
alter table public.metel_info enable row level security;
drop policy if exists metel_leggi on public.metel;
drop policy if exists metel_admin on public.metel;
drop policy if exists metel_info_leggi on public.metel_info;
drop policy if exists metel_info_admin on public.metel_info;
create policy metel_leggi on public.metel for select to authenticated using (public.is_admin() or public.livello_app('commesse') <> 'nessuno');
create policy metel_admin on public.metel for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy metel_info_leggi on public.metel_info for select to authenticated using (public.is_admin() or public.livello_app('commesse') <> 'nessuno');
create policy metel_info_admin on public.metel_info for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.metel, public.metel_info from anon;
grant select, insert, update, delete on public.metel, public.metel_info to authenticated;

-- Riga nel formato che usa Commesse: sigla, codice, descrizione, um, listino, sconto, costo, fornitore (separati da tabulazione)
create or replace function public.metel_riga(m public.metel) returns text language sql immutable as
$$ select concat_ws(E'\t', m.sigla, m.codice, m.descrizione, m.um, m.listino, m.sconto, m.costo, m.fornitore) $$;

-- Ricerca: tutte le parole devono comparire (in codice, descrizione o produttore), come nel catalogo dell'artefatto
-- Indice per la ricerca di testo (pg_trgm): senza, una ricerca su tutto il catalogo richiedeva oltre 10 secondi
create extension if not exists pg_trgm;
create index if not exists metel_trgm on public.metel using gin ((lower(codice || ' ' || descrizione || ' ' || fornitore)) public.gin_trgm_ops);

create or replace function public.cerca_metel(p_testo text, p_sigle text[] default null, p_limite int default 150)
returns table (riga text, totale bigint) language plpgsql stable security invoker set search_path = public as $$
declare
  parole text[] := array(select x from unnest(regexp_split_to_array(lower(btrim(coalesce(p_testo, ''))), '\s+')) x where x <> '');
  lunga text;
begin
  if coalesce(array_length(parole, 1), 0) = 0 then return; end if;
  -- la parola più lunga passa dall'indice (pg_trgm), le altre si controllano sulle righe trovate
  select x into lunga from unnest(parole) x order by length(x) desc limit 1;
  return query
    with t as materialized (
      select public.metel_riga(m) as r, m.sigla, m.codice from public.metel m
       where lower(m.codice || ' ' || m.descrizione || ' ' || m.fornitore) like '%' || replace(replace(replace(lunga, '\', '\\'), '%', '\%'), '_', '\_') || '%'
         and (p_sigle is null or m.sigla = any(p_sigle))
         and not exists (select 1 from unnest(parole) w where position(w in lower(m.codice || ' ' || m.descrizione || ' ' || m.fornitore)) = 0)
       limit 5000   -- ricerche molto generiche: conto fino a 5000
    )
    select t.r, (select count(*) from t) from t order by t.sigla, t.codice limit greatest(1, least(p_limite, 500));
end $$;

-- Per aggiornare i prezzi del listino: righe dei codici richiesti
create or replace function public.metel_per_codici(p_codici text[])
returns setof text language sql stable security invoker set search_path = public as
$$ select public.metel_riga(m) from public.metel m where upper(m.codice) = any(select upper(x) from unnest(p_codici) x) $$;

-- Svuota prima di un nuovo caricamento (solo amministratore)
create or replace function public.metel_svuota() returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo l''amministratore può caricare il catalogo Metel.'; end if;
  truncate public.metel;
  delete from public.metel_info where id = 1;   -- con la condizione: Supabase blocca i DELETE senza WHERE
end $$;
revoke all on function public.metel_svuota() from public, anon;
grant execute on function public.metel_svuota() to authenticated;
grant execute on function public.cerca_metel(text, text[], int) to authenticated;
grant execute on function public.metel_per_codici(text[]) to authenticated;

-- ---------------- Marche nel database, le altre a file ----------------
-- Nel database restano solo le marche scelte (ricerca veloce dal server); tutte le marche stanno anche
-- in un file compresso per marca nel bucket privato 'metel' (<sigla>.tsv.gz), letto dal browser solo quando serve.
alter table public.metel_info add column if not exists in_db jsonb not null default '[]'::jsonb;   -- sigle caricate nel database
alter table public.metel_info add column if not exists file_ok boolean not null default false;    -- file per marca presenti

insert into storage.buckets (id, name, public) values ('metel', 'metel', false) on conflict (id) do nothing;
drop policy if exists metel_file_leggi on storage.objects;
drop policy if exists metel_file_admin on storage.objects;
create policy metel_file_leggi on storage.objects for select to authenticated using (
  bucket_id = 'metel' and (public.is_admin() or public.livello_app('commesse') <> 'nessuno'));
create policy metel_file_admin on storage.objects for all to authenticated using (bucket_id = 'metel' and public.is_admin())
  with check (bucket_id = 'metel' and public.is_admin());
-- Catalogo Metel veloce anche per gli utenti (non solo dall'editor SQL):
-- le regole di accesso si valutano una volta per richiesta, non su ogni riga (285.000 righe → timeout di 8 s)
drop policy if exists metel_leggi on public.metel;
create policy metel_leggi on public.metel for select to authenticated
  using ((select public.is_admin()) or (select public.livello_app('commesse')) <> 'nessuno');
drop policy if exists metel_admin on public.metel;
create policy metel_admin on public.metel for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists metel_info_leggi on public.metel_info;
create policy metel_info_leggi on public.metel_info for select to authenticated
  using ((select public.is_admin()) or (select public.livello_app('commesse')) <> 'nessuno');
drop policy if exists metel_info_admin on public.metel_info;
create policy metel_info_admin on public.metel_info for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
-- prezzi per codice: passa dall'indice upper(codice)
create or replace function public.metel_per_codici(p_codici text[])
returns setof text language sql stable security invoker set search_path = public as
$$ select public.metel_riga(m) from public.metel m where upper(m.codice) = any(array(select upper(btrim(x)) from unnest(p_codici) x)) $$;
grant execute on function public.metel_per_codici(text[]) to authenticated;
-- Prezzi per codice articolo senza sigla (la sigla nel file può differire da quella Metel, es. SCH / SNR):
-- confronto sul codice senza le prime 3 lettere (la sigla) e senza trattini e spazi, con indice
create index if not exists metel_articolo on public.metel (regexp_replace(upper(substr(codice, 4)), '[^A-Z0-9]', '', 'g'));
create or replace function public.metel_per_articoli(p_art text[])
returns setof text language sql stable security invoker set search_path = public as
$$ select public.metel_riga(m) from public.metel m
    where regexp_replace(upper(substr(m.codice, 4)), '[^A-Z0-9]', '', 'g') = any(array(select regexp_replace(upper(x), '[^A-Z0-9]', '', 'g') from unnest(p_art) x))
    limit 3000 $$;
grant execute on function public.metel_per_articoli(text[]) to authenticated;
analyze public.metel;

-- =====================================================================
--  Correzioni del controllo del 25/12/2026. Rilanciabile. (Già in fondo a schema.sql)
--  C01 salvataggi contemporanei · C03 credenziali FV · C04 esterni · C06 numero DiCo unico
--  C10 file per app · C24 accesso con nome utente · C25 ultimo amministratore · C26 impresa
--  Prima di eseguirlo: scaricare i backup delle app dal portale.
-- =====================================================================

-- App che l'utente collegato può almeno leggere ('lettura') o modificare ('modifica').
-- Nelle regole si calcola una volta sola per richiesta, non per ogni riga.
create or replace function public.mie_app(p_livello text)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(codice), '{}') from public.app_elenco
   where case p_livello when 'modifica' then public.livello_app(codice) = 'modifica'
                        else public.livello_app(codice) <> 'nessuno' end
$$;

-- ---------- C04 · Lavori assegnati agli utenti esterni ----------
create table if not exists public.esterni_lavori (
  utente uuid not null references public.profili(id) on delete cascade,
  lavoro text not null check (lavoro = upper(btrim(lavoro)) and lavoro <> ''),
  primary key (utente, lavoro)
);
alter table public.esterni_lavori enable row level security;
drop policy if exists esterni_lavori_leggi on public.esterni_lavori;
drop policy if exists esterni_lavori_admin on public.esterni_lavori;
create policy esterni_lavori_leggi on public.esterni_lavori for select to authenticated using (utente = auth.uid() or public.is_admin());
create policy esterni_lavori_admin on public.esterni_lavori for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.esterni_lavori from anon;
grant select, insert, update, delete on public.esterni_lavori to authenticated;

create or replace function public.miei_lavori()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(lavoro), '{}') from public.esterni_lavori where utente = auth.uid()
$$;

-- Un esterno vede un documento solo se è di un lavoro assegnato, più i cataloghi tecnici senza prezzi
-- e i dati dell'impresa. Tutto il resto (listino, costi, altri lavori) resta chiuso.
create or replace function public.esterno_vede_documento(p_app text, p_percorso text, p_id text, p_dati jsonb, p_lavori text[])
returns boolean language plpgsql stable security definer set search_path = public as $$
declare f text; l text;
begin
  if p_app = 'archivio' then
    if p_percorso = 'impresa' then return true; end if;
    if p_percorso = 'lavori' then return upper(btrim(coalesce(nullif(p_dati->>'job',''), p_id))) = any(p_lavori); end if;
    if p_percorso in ('clienti','indirizzi') then
      f := case p_percorso when 'clienti' then p_id else p_dati->>'clienteId' end;
      return exists (select 1 from public.documenti_app d where d.app = 'archivio' and d.percorso = 'lavori'
        and d.dati->>'clienteId' = f and upper(btrim(coalesce(nullif(d.dati->>'job',''), d.id))) = any(p_lavori));
    end if;
    return false;
  end if;
  if p_app = 'fv' then
    if p_percorso in ('catalogo','config') then return true; end if;
    if p_percorso = 'impianti' then return upper(btrim(p_dati->'anag'->>'nLavoro')) = any(p_lavori); end if;
    return false;
  end if;
  if p_app = 'commesse' then
    if p_percorso in ('team/archivio/dico','team/archivio/manutenzioni') then f := p_dati->'values'->>'job';
    elsif p_percorso in ('team/archivio/quadri','team/archivio/manuali','team/archivio/cabine','team/archivio/computi') then f := p_dati->>'commessa';
    elsif p_percorso = 'team/archivio/covars' then
      select d.dati->>'commessa' into f from public.documenti_app d
       where d.app = 'commesse' and d.percorso = 'team/archivio/computi' and d.id = p_dati->>'comp';
    end if;
    return coalesce(upper(btrim(f)) = any(p_lavori), false);
  end if;
  if (p_app = 'cavi' and p_percorso in ('cavi','matrici')) or (p_app = 'pulsantiere' and p_percorso = 'catalogo')
     or (p_app = 'luci' and p_percorso like 'a\_%') then return true; end if;
  if p_app = 'cavi' and p_percorso = 'team/tv' then
    f := coalesce(p_dati#>>'{doc,lavoro,job}', p_dati#>>'{lavoro,job}');
    if coalesce(f, '') <> '' then return upper(btrim(f)) = any(p_lavori); end if;
  end if;
  -- progetti di Cavi, Domotica e Luci: il numero di lavoro sta nel nome (es. «C26181 Villa Rossi»)
  if p_percorso in ('orders','projects','team/tv') then
    foreach l in array p_lavori loop
      if (' ' || regexp_replace(upper(coalesce(p_dati->>'name', p_dati->>'nome', p_dati->>'titolo', p_dati#>>'{doc,nome}', '')), '[^A-Z0-9]+', ' ', 'g') || ' ')
         like '% ' || regexp_replace(l, '[^A-Z0-9]+', ' ', 'g') || ' %' then return true; end if;
    end loop;
  end if;
  return false;
end $$;

-- ---------- C03 · Credenziali FV leggibili solo dagli amministratori ----------
create or replace function public.documento_riservato(p_app text, p_percorso text)
returns boolean language sql immutable as $$
  select p_app = 'fv' and p_percorso in ('credenziali', 'impianti_cred')
$$;

-- Le credenziali scritte dentro la scheda dell'impianto passano sempre nella raccolta riservata
create or replace function public.separa_credenziali()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(new.dati->'cred') = 'array' and jsonb_array_length(new.dati->'cred') > 0
     and (public.is_admin() or auth.uid() is null) then
    insert into public.documenti_app (app, percorso, id, dati) values ('fv', 'impianti_cred', new.id, jsonb_build_object('cred', new.dati->'cred'))
    on conflict (app, percorso, id) do update set dati = excluded.dati;
  end if;
  new.dati := new.dati - 'cred';
  return new;
end $$;
drop trigger if exists documenti_app_credenziali on public.documenti_app;
create trigger documenti_app_credenziali before insert or update on public.documenti_app
  for each row when (new.app = 'fv' and new.percorso = 'impianti' and new.dati ? 'cred')
  execute function public.separa_credenziali();
-- passaggio dei dati esistenti
update public.documenti_app set dati = dati where app = 'fv' and percorso = 'impianti' and dati ? 'cred';

-- ---------- Regole dei documenti (C03, C04, C26) ----------
drop policy if exists documenti_leggi on public.documenti_app;
drop policy if exists documenti_nuovo on public.documenti_app;
drop policy if exists documenti_mod   on public.documenti_app;
drop policy if exists documenti_canc  on public.documenti_app;
create policy documenti_leggi on public.documenti_app for select to authenticated using (
  (app = any ((select public.mie_app('lettura'))::text[]) or (app = 'archivio' and (select public.mio_ruolo()) = 'external'))
  and (not public.documento_riservato(app, percorso) or (select public.is_admin()))
  and ((select public.mio_ruolo()) <> 'external' or public.esterno_vede_documento(app, percorso, id, dati, (select public.miei_lavori())::text[])));
create policy documenti_nuovo on public.documenti_app for insert to authenticated with check (
  app = any ((select public.mie_app('modifica'))::text[])
  and ((not public.documento_riservato(app, percorso) and not (app = 'archivio' and percorso = 'impresa')) or (select public.is_admin()))
  and ((select public.mio_ruolo()) <> 'external' or public.esterno_vede_documento(app, percorso, id, dati, (select public.miei_lavori())::text[])));
create policy documenti_mod on public.documenti_app for update to authenticated using (
  app = any ((select public.mie_app('modifica'))::text[])
  and ((not public.documento_riservato(app, percorso) and not (app = 'archivio' and percorso = 'impresa')) or (select public.is_admin()))
  and ((select public.mio_ruolo()) <> 'external' or public.esterno_vede_documento(app, percorso, id, dati, (select public.miei_lavori())::text[])))
  with check (
  app = any ((select public.mie_app('modifica'))::text[])
  and ((not public.documento_riservato(app, percorso) and not (app = 'archivio' and percorso = 'impresa')) or (select public.is_admin()))
  and ((select public.mio_ruolo()) <> 'external' or public.esterno_vede_documento(app, percorso, id, dati, (select public.miei_lavori())::text[])));
create policy documenti_canc on public.documenti_app for delete to authenticated using (
  app = any ((select public.mie_app('modifica'))::text[])
  and ((not public.documento_riservato(app, percorso) and not (app = 'archivio' and percorso = 'impresa')) or (select public.is_admin()))
  and ((select public.mio_ruolo()) <> 'external' or public.esterno_vede_documento(app, percorso, id, dati, (select public.miei_lavori())::text[])));

-- ---------- C01, C06 · Salvataggio con controllo di versione e numero unico ----------
-- p_base: la data dell'ultima versione vista da chi salva (null = documento nuovo).
-- Risposte: ok · cambiato (con la versione attuale) · eliminato · numero (numero già usato, con quelli in uso)
create or replace function public.salva_documento(p_app text, p_percorso text, p_id text, p_dati jsonb,
                                                  p_base timestamptz default null, p_unico text default null)
returns jsonb language plpgsql volatile set search_path = public as $$
declare v public.documenti_app; campo text[]; t timestamptz;
begin
  if p_unico is not null then
    campo := string_to_array(p_unico, '.');
    if coalesce(p_dati #>> campo, '') <> '' then
      perform pg_advisory_xact_lock(hashtext(p_app || '|' || p_percorso));
      if exists (select 1 from public.documenti_app d where d.app = p_app and d.percorso = p_percorso and d.id <> p_id and d.dati #>> campo = p_dati #>> campo) then
        return jsonb_build_object('esito', 'numero', 'usati', (select jsonb_agg(d.dati #>> campo) from public.documenti_app d
          where d.app = p_app and d.percorso = p_percorso and coalesce(d.dati #>> campo, '') <> ''));
      end if;
    end if;
  end if;
  select * into v from public.documenti_app d where d.app = p_app and d.percorso = p_percorso and d.id = p_id for update;
  if found then
    if p_base is null or v.aggiornato <> p_base then
      return jsonb_build_object('esito', 'cambiato', 'dati', v.dati, 'aggiornato', v.aggiornato, 'da', v.aggiornato_da);
    end if;
    update public.documenti_app d set dati = p_dati where d.app = p_app and d.percorso = p_percorso and d.id = p_id returning d.aggiornato into t;
    return jsonb_build_object('esito', 'ok', 'aggiornato', t);
  end if;
  if p_base is not null then return jsonb_build_object('esito', 'eliminato'); end if;
  insert into public.documenti_app (app, percorso, id, dati) values (p_app, p_percorso, p_id, p_dati)
  on conflict do nothing returning aggiornato into t;
  if t is null then   -- creato da un altro nello stesso istante
    select * into v from public.documenti_app d where d.app = p_app and d.percorso = p_percorso and d.id = p_id;
    return jsonb_build_object('esito', 'cambiato', 'dati', v.dati, 'aggiornato', v.aggiornato, 'da', v.aggiornato_da);
  end if;
  return jsonb_build_object('esito', 'ok', 'aggiornato', t);
end $$;

-- L'ora della modifica è quella del salvataggio effettivo (non dell'inizio della transazione): due salvataggi
-- ravvicinati hanno sempre versioni diverse
create or replace function public.tocca_documento()
returns trigger language plpgsql as $$
begin new.aggiornato := greatest(clock_timestamp(), old.aggiornato + interval '1 microsecond'); new.aggiornato_da := auth.uid(); return new; end $$;

-- ---------- C10 · File allegati: vale il livello dell'app ----------
create or replace function public.esterno_vede_file(p_nome text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.documenti_app d where d.app = split_part(p_nome, '/', 1)
     and not public.documento_riservato(d.app, d.percorso) and d.percorso not in ('config', 'catalogo')
     and position(p_nome in d.dati::text) > 0
     and public.esterno_vede_documento(d.app, d.percorso, d.id, d.dati, public.miei_lavori()))
$$;
create or replace function public.puo_file(p_nome text, p_livello text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare a text := split_part(p_nome, '/', 1); r text := public.mio_ruolo();
begin
  if r is null then return false; end if;
  if a = 'backup' then return r = 'admin'; end if;   -- copie complete dei dati: solo amministratori
  if exists (select 1 from public.app_elenco where codice = a) then
    if not (a = any (public.mie_app(p_livello))) then return false; end if;
    return r <> 'external' or (p_livello = 'lettura' and public.esterno_vede_file(p_nome));
  end if;
  if public.uuid_o_null(a) is not null and public.esterno_vede_commessa(public.uuid_o_null(a)) then return true; end if;
  return case p_livello when 'modifica' then public.puo_scrivere_comuni() else public.is_interno() end;
end $$;
-- Versione delle regole del database: il portale attiva le copie automatiche solo se la trova
create or replace function public.versione_archivio() returns int language sql immutable as $$ select 51 $$;
grant execute on function public.versione_archivio() to authenticated;
update public.sezioni set descrizione = 'Un solo backup per tutte le app' where codice = 'backup';
drop policy if exists allegati_file_leggi on storage.objects;
drop policy if exists allegati_file_carica on storage.objects;
drop policy if exists allegati_file_canc on storage.objects;
create policy allegati_file_leggi on storage.objects for select to authenticated using (bucket_id = 'allegati' and public.puo_file(name, 'lettura'));
create policy allegati_file_carica on storage.objects for insert to authenticated with check (bucket_id = 'allegati' and public.puo_file(name, 'modifica'));
create policy allegati_file_canc on storage.objects for delete to authenticated using (
  bucket_id = 'allegati' and (public.is_admin() or (public.livello_app(split_part(name, '/', 1)) = 'modifica' and public.mio_ruolo() <> 'external')));

-- ---------- C24 · Accesso con il nome utente senza rivelare l'e-mail ----------
-- L'e-mail torna solo a chi scrive anche la password giusta; dopo 10 errori in 15 minuti il nome utente si blocca per 15 minuti.
create table if not exists public.accessi_falliti (utente text not null, quando timestamptz not null default now());
create index if not exists accessi_falliti_utente on public.accessi_falliti (utente, quando);
alter table public.accessi_falliti enable row level security;
revoke all on public.accessi_falliti from anon, authenticated;
create or replace function public.accesso_utente(p_utente text, p_password text)
returns text language plpgsql volatile security definer set search_path = public, extensions, auth as $$
declare u text := lower(btrim(p_utente)); e text; h text; ok boolean;
begin
  if length(coalesce(u, '')) not between 1 and 60 or length(coalesce(p_password, '')) not between 1 and 200 then return null; end if;
  delete from public.accessi_falliti where quando < now() - interval '1 day';
  if (select count(*) from public.accessi_falliti f where f.utente = u and f.quando > now() - interval '15 minutes') >= 10 then
    raise exception 'TROPPI_TENTATIVI';
  end if;
  select a.email, a.encrypted_password into e, h from public.profili p join auth.users a on a.id = p.id
   where lower(p.utente) = u and not p.disattivato limit 1;
  -- stesso tempo di risposta anche se l'utente non esiste
  ok := extensions.crypt(p_password, coalesce(h, '$2a$10$CwTycUXWue0Thq9StjUM0uJ8b1n6sY7Fz4aQ1d1M9y1QkqXv1q1oK')) = h;
  if ok is not true then insert into public.accessi_falliti (utente) values (u); return null; end if;
  delete from public.accessi_falliti f where f.utente = u;
  return e;
end $$;
revoke all on function public.accesso_utente(text, text) from public;
grant execute on function public.accesso_utente(text, text) to anon, authenticated;
drop function if exists public.email_per_accesso(text);

-- ---------- C25 · Almeno un amministratore attivo ----------
create or replace function public.proteggi_ultimo_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.ruolo = 'admin' and not old.disattivato
     and (tg_op = 'DELETE' or new.ruolo <> 'admin' or new.disattivato) then
    perform pg_advisory_xact_lock(hashtext('ultimo_admin'));
    if not exists (select 1 from public.profili where ruolo = 'admin' and not disattivato and id <> old.id) then
      raise exception 'Deve restare almeno un amministratore attivo.';
    end if;
  end if;
  return case tg_op when 'DELETE' then old else new end;
end $$;
drop trigger if exists profili_ultimo_admin on public.profili;
create trigger profili_ultimo_admin before update or delete on public.profili
  for each row execute function public.proteggi_ultimo_admin();

grant execute on function public.mie_app(text), public.miei_lavori(), public.documento_riservato(text,text),
  public.esterno_vede_documento(text,text,text,jsonb,text[]), public.esterno_vede_file(text), public.puo_file(text,text),
  public.salva_documento(text,text,text,jsonb,timestamptz,text) to authenticated;
revoke execute on function public.mie_app(text), public.miei_lavori(), public.esterno_vede_documento(text,text,text,jsonb,text[]),
  public.esterno_vede_file(text), public.puo_file(text,text), public.salva_documento(text,text,text,jsonb,timestamptz,text) from public, anon;
