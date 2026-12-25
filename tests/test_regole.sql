-- Prove delle regole di accesso e delle funzioni (Postgres locale con stub_supabase.sql)
\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on

-- Utenti: il primo diventa admin, gli altri nascono esterni
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-000000000001','admin@fusaro.it'),
 ('00000000-0000-0000-0000-000000000002','editor@fusaro.it'),
 ('00000000-0000-0000-0000-000000000003','lettore@fusaro.it'),
 ('00000000-0000-0000-0000-000000000004','progettista@esterno.it');
select 'ruoli: ' || string_agg(email || '=' || ruolo, ', ' order by email) from public.profili;
update public.profili set ruolo = 'editor' where email = 'editor@fusaro.it';
update public.profili set ruolo = 'viewer' where email = 'lettore@fusaro.it';
insert into public.permessi (utente, app, livello) values ('00000000-0000-0000-0000-000000000002','cavi','nessuno');

create or replace function pg_temp.come(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create or replace function pg_temp.prova(nome text, sql text, deve_fallire boolean) returns text language plpgsql as $$
declare n int;
begin
  begin
    execute sql; get diagnostics n = row_count;
    if deve_fallire then
      return case when n = 0 then 'OK   ' || nome || ' (0 righe)' else 'ERRORE ' || nome || ': riuscito ma doveva fallire' end;
    end if;
    return 'OK   ' || nome || ' (' || n || ' righe)';
  exception when others then
    return case when deve_fallire then 'OK   ' || nome || ' (bloccato: ' || left(sqlerrm, 60) || ')' else 'ERRORE ' || nome || ': ' || sqlerrm end;
  end;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ADMIN
select pg_temp.come('00000000-0000-0000-0000-000000000001');
set role authenticated;
insert into public.soggetti (id, tipo, denominazione, cf) values
 ('10000000-0000-0000-0000-000000000001','persona_fisica','Mario Rossi','RSSMRA80A01F205X'),
 ('10000000-0000-0000-0000-000000000002','persona_giuridica','Condominio Aurora','');
insert into public.indirizzi (id, proprietario_id, via, civico, comune, prov) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Via Roma','12','Vicenza','VI');
insert into public.commesse (id, committente_id, indirizzo_id, descrizione, anno) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Impianto FV condominio', 2027),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001',null,'Secondo lavoro', 2027),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002',null,'Lavoro 2028', 2028);
insert into public.commesse (numero, numero_origine, descrizione) values ('2025/044','2025/044','Commessa vecchia');
select 'numeri: ' || string_agg(numero, ', ' order by creato, numero) from public.commesse;
insert into public.credenziali (portale, utente_portale, segreto) values ('GSE','mario','x');
insert into public.commesse_esterni values ('00000000-0000-0000-0000-000000000004','30000000-0000-0000-0000-000000000001');
reset role;
update public.profili set ruolo = 'external' where email = 'progettista@esterno.it';
insert into public.permessi (utente, app, livello) values ('00000000-0000-0000-0000-000000000004','fv','lettura');

-- EDITOR
select pg_temp.come('00000000-0000-0000-0000-000000000002');
set role authenticated;
select pg_temp.prova('editor crea soggetto', $q$insert into public.soggetti (denominazione, cf) values ('Rossi Mario','rssmra80a01f205x')$q$, false);
select pg_temp.prova('editor cancella soggetto', $q$delete from public.soggetti where denominazione = 'Mario Rossi'$q$, true);
select pg_temp.prova('editor crea progetto pulsantiere', $q$insert into public.progetti (app, commessa_id, nome) values ('pulsantiere','30000000-0000-0000-0000-000000000001','Casa Rossi')$q$, false);
select pg_temp.prova('editor crea progetto cavi (permesso nessuno)', $q$insert into public.progetti (app, nome) values ('cavi','Quadro')$q$, true);
select pg_temp.prova('editor legge credenziali', $q$select * from public.credenziali$q$, true);
select pg_temp.prova('editor legge registro', $q$select * from public.registro$q$, true);
select pg_temp.prova('editor si promuove admin', $q$update public.profili set ruolo='admin' where id = auth.uid()$q$, true);
select pg_temp.prova('editor tocca contatori', $q$update public.contatori_commesse set ultimo = 0$q$, true);
select 'doppioni per "Rossi Mario": ' || string_agg(denominazione || ' [' || motivo || ']', '; ') from public.soggetti_simili('Rossi Mario', 'RSSMRA80A01F205X', null);
select 'doppioni per "Condominio Aurora 2": ' || string_agg(denominazione || ' [' || motivo || ']', '; ') from public.soggetti_simili('Condominio Aurora 2');
select pg_temp.prova('editor aggiorna progetto (versione)', $q$update public.progetti set nome = 'Casa Rossi 2' where nome = 'Casa Rossi'$q$, false);
select 'versione progetto: ' || versione from public.progetti where nome = 'Casa Rossi 2';
reset role;

-- VISUALIZZATORE
select pg_temp.come('00000000-0000-0000-0000-000000000003');
set role authenticated;
select 'lettore vede commesse: ' || count(*) from public.commesse;
select pg_temp.prova('lettore crea soggetto', $q$insert into public.soggetti (denominazione) values ('X')$q$, true);
select pg_temp.prova('lettore modifica progetto', $q$update public.progetti set nome = 'Y'$q$, true);
select 'lettore livello cavi: ' || public.livello_app('cavi');
reset role;

-- ESTERNO
select pg_temp.come('00000000-0000-0000-0000-000000000004');
set role authenticated;
select 'esterno vede commesse: ' || coalesce(string_agg(descrizione, ', '), '-') from public.commesse;
select 'esterno vede soggetti: ' || coalesce(string_agg(denominazione, ', ' order by denominazione), '-') from public.soggetti;
select 'esterno vede indirizzi: ' || count(*) from public.indirizzi;
select 'esterno vede progetti pulsantiere: ' || count(*) from public.progetti where app = 'pulsantiere';
select 'esterno vede articoli: ' || count(*) from public.articoli;
select pg_temp.prova('esterno crea soggetto', $q$insert into public.soggetti (denominazione) values ('Z')$q$, true);
reset role;

-- ANONIMO
set role anon;
select pg_temp.prova('anonimo legge soggetti', $q$select * from public.soggetti$q$, true);
reset role;

select 'righe nel registro: ' || count(*) from public.registro;

-- SEZIONI
reset role;
insert into public.permessi (utente, app, sezione, livello) values ('00000000-0000-0000-0000-000000000002','fv','fv_fiscali','lettura');
select pg_temp.come('00000000-0000-0000-0000-000000000001'); set role authenticated;
select 'admin tessere: ' || count(*) from public.mie_sezioni(); reset role;
select pg_temp.come('00000000-0000-0000-0000-000000000002'); set role authenticated;
select 'editor tessere: ' || count(*) || ' · credenziali=' || public.livello_sezione('credenziali') || ' · fv_fiscali=' || public.livello_sezione('fv_fiscali') || ' · quadri=' || public.livello_sezione('quadri') || ' · soggetti=' || public.livello_sezione('soggetti') from public.mie_sezioni(); reset role;
select pg_temp.come('00000000-0000-0000-0000-000000000003'); set role authenticated;
select 'lettore tessere: ' || count(*) || ' · livelli=' || string_agg(distinct livello, ',') from public.mie_sezioni(); reset role;
select pg_temp.come('00000000-0000-0000-0000-000000000004'); set role authenticated;
select 'esterno tessere: ' || coalesce(string_agg(codice || '=' || livello, ', '), '-') from public.mie_sezioni(); reset role;

-- PREFERENZE: ognuno salva le sue, senza poter toccare ruolo o altro
select pg_temp.come('00000000-0000-0000-0000-000000000003'); set role authenticated;
select public.salva_preferenze('{"vista":"grande","chiusi":["Documenti"]}');
reset role;
select 'preferenze lettore: ' || preferenze::text || ' · ruolo ' || ruolo from public.profili where email = 'lettore@fusaro.it';

-- DOCUMENTI DELLE APP
reset role;
select pg_temp.come('00000000-0000-0000-0000-000000000002'); set role authenticated;
select pg_temp.prova('editor salva documento pulsantiere', $q$insert into public.documenti_app (app, percorso, id, dati) values ('pulsantiere','projects','p1','{"nome":"Casa"}')$q$, false);
select pg_temp.prova('editor salva documento cavi (nessuno)', $q$insert into public.documenti_app (app, percorso, id, dati) values ('cavi','orders','o1','{}')$q$, true);
reset role;
select pg_temp.come('00000000-0000-0000-0000-000000000003'); set role authenticated;
select 'lettore legge documenti pulsantiere: ' || count(*) from public.documenti_app where app = 'pulsantiere';
select pg_temp.prova('lettore modifica documento', $q$update public.documenti_app set dati = '{}' where id = 'p1'$q$, true);
reset role;
select pg_temp.come('00000000-0000-0000-0000-000000000004'); set role authenticated;
select 'esterno legge documenti pulsantiere: ' || count(*) from public.documenti_app where app = 'pulsantiere';
reset role;

-- NOME UTENTE
reset role;
select 'nomi utente: ' || string_agg(coalesce(utente,'-'), ', ' order by email) from public.profili;
update auth.users set encrypted_password = extensions.crypt('Giusta123', extensions.gen_salt('bf', 4)) where email = 'editor@fusaro.it';
set role anon;
select 'accesso EDITOR con password giusta: ' || coalesce(public.accesso_utente('EDITOR','Giusta123'), 'nessuno');
select 'accesso editor con password sbagliata: ' || coalesce(public.accesso_utente('editor','sbagliata'), 'nessuno');
select 'accesso inesistente: ' || coalesce(public.accesso_utente('inesistente','x'), 'nessuno');
reset role;
select pg_temp.come('00000000-0000-0000-0000-000000000002'); set role authenticated;
select 'cambio in "admin" (già usato?): ' || coalesce(public.aggiorna_mio_utente('admin'), 'ok');
select 'cambio in "luca": ' || coalesce(public.aggiorna_mio_utente('luca'), 'ok');
select 'cambio in "x": ' || coalesce(public.aggiorna_mio_utente('x'), 'ok');
reset role;
select 'dopo: ' || string_agg(coalesce(utente,'-'), ', ' order by email) from public.profili;

-- ---------- Correzioni del 25/12/2026 ----------
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.documenti_app (app, percorso, id, dati) values
 ('fv','impianti','i1','{"anag":{"nLavoro":"C26001"},"autotest":[{"id":"fv/file1"}],"cred":[{"utente":"u","password":"segreta"}]}'),
 ('fv','impianti','i2','{"anag":{"nLavoro":"C26002"},"autotest":[{"id":"fv/file2"}]}'),
 ('fv','credenziali','k1','{"password":"segreta"}'),
 ('commesse','team/archivio/listino','l1','{"costo":"12"}'),
 ('archivio','impresa','impresa','{"rag":"Prova"}'),
 ('archivio','lavori','C26001','{"job":"C26001","clienteId":"c1"}'),
 ('archivio','clienti','c1','{"nome":"Uno"}'), ('archivio','clienti','c2','{"nome":"Due"}'),
 ('cavi','orders','o1','{"name":"C26001 Villa"}'), ('cavi','orders','o2','{"name":"C260015 Altro"}')
 on conflict do nothing;
insert into storage.objects (bucket_id, name) values ('allegati','fv/file1'), ('allegati','fv/file2');
insert into public.esterni_lavori values ('00000000-0000-0000-0000-000000000004','C26001');
insert into public.permessi (utente, app, livello) values ('00000000-0000-0000-0000-000000000004','cavi','lettura') on conflict do nothing;
select case when not exists (select 1 from public.documenti_app where app='fv' and percorso='impianti' and dati ? 'cred')
  and (select dati->'cred'->0->>'password' from public.documenti_app where percorso='impianti_cred' and id='i1') = 'segreta' then 'OK   credenziali separate' else 'ERRORE credenziali separate' end;
create or replace function pg_temp.conta(nome text, sql text, atteso text) returns text language plpgsql as $$
declare r text; begin execute sql into r; return case when r is not distinct from atteso then 'OK   ' else 'ERRORE ' end || nome || ': ' || coalesce(r,'null'); exception when others then return 'ERRORE ' || nome || ': ' || sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.come('00000000-0000-0000-0000-000000000004'); set role authenticated;
select pg_temp.conta('esterno vede solo i suoi documenti', $q$select string_agg(app||'/'||id, ' ' order by app, id) from public.documenti_app$q$, 'archivio/C26001 archivio/c1 archivio/impresa cavi/o1 fv/i1');
select pg_temp.conta('esterno: solo i file del suo impianto', $q$select string_agg(name, ' ') from storage.objects$q$, 'fv/file1');
select pg_temp.prova('esterno non si assegna lavori', $q$insert into public.esterni_lavori values (auth.uid(),'C26002')$q$, true);
reset role; select pg_temp.come('00000000-0000-0000-0000-000000000003'); set role authenticated;
select pg_temp.conta('visualizzatore: niente credenziali', $q$select count(*)::text from public.documenti_app where percorso in ('credenziali','impianti_cred')$q$, '0');
reset role; select pg_temp.come('00000000-0000-0000-0000-000000000002'); set role authenticated;
select pg_temp.conta('editor: niente credenziali', $q$select count(*)::text from public.documenti_app where percorso in ('credenziali','impianti_cred')$q$, '0');
select pg_temp.prova('editor non modifica l''impresa', $q$update public.documenti_app set dati='{}' where percorso='impresa'$q$, true);
select pg_temp.prova('editor senza Cavi non carica file Cavi', $q$insert into storage.objects (bucket_id,name) values ('allegati','cavi/x')$q$, true);
select pg_temp.prova('editor carica file FV', $q$insert into storage.objects (bucket_id,name) values ('allegati','fv/x')$q$, false);
select pg_temp.conta('salvataggio nuovo', $q$select public.salva_documento('commesse','team/archivio/dico','d1','{"values":{"dico_num":"1/2026"}}',null,'values.dico_num')->>'esito'$q$, 'ok');
select pg_temp.conta('numero già usato', $q$select public.salva_documento('commesse','team/archivio/dico','d2','{"values":{"dico_num":"1/2026"}}',null,'values.dico_num')->>'esito'$q$, 'numero');
select pg_temp.conta('versione vecchia rifiutata', $q$select public.salva_documento('commesse','team/archivio/dico','d1','{}','2020-01-01')->>'esito'$q$, 'cambiato');
select pg_temp.conta('versione giusta accettata', $q$select public.salva_documento('commesse','team/archivio/dico','d1','{"a":1}',(select aggiornato from public.documenti_app where id='d1'))->>'esito'$q$, 'ok');
select pg_temp.conta('documento eliminato da altri', $q$select public.salva_documento('commesse','team/archivio/dico','dx','{}',now())->>'esito'$q$, 'eliminato');
select pg_temp.prova('editor senza Cavi non salva in Cavi', $q$select public.salva_documento('cavi','orders','o1','{}',(now())::timestamptz)$q$, false);
reset role; select pg_temp.come('00000000-0000-0000-0000-000000000001'); set role authenticated;
do $$ begin for i in 1..10 loop perform public.accesso_utente('lettore','no'); end loop; end $$;
select pg_temp.prova('dopo 10 errori il nome utente si blocca', $q$select public.accesso_utente('lettore','no')$q$, true);
select pg_temp.conta('amministratore: credenziali', $q$select count(*)::text from public.documenti_app where percorso in ('credenziali','impianti_cred')$q$, '2');
select pg_temp.prova('l''ultimo amministratore non si toglie', $q$update public.profili set ruolo='editor' where id=auth.uid()$q$, true);
reset role;
