-- Pulizia dei doppioni rimasti dal trasferimento all'archivio comune (14/12/2026).
-- Le app leggono clienti, lavori e dati dell'impresa da app = 'archivio': queste vecchie copie non servono più.
-- Prima le salva nella tabella copia_doppioni_20261214 (protetta: nessun utente dell'app la legge),
-- poi le elimina. Se serve recuperarle: insert into documenti_app select app, percorso, id, dati, creato, aggiornato, aggiornato_da from copia_doppioni_20261214;

begin;

create table if not exists public.copia_doppioni_20261214 as
  select * from public.documenti_app where false;
alter table public.copia_doppioni_20261214 enable row level security;
revoke all on public.copia_doppioni_20261214 from anon, authenticated;

insert into public.copia_doppioni_20261214
  select d.* from public.documenti_app d
   where ((d.app = 'fv' and d.percorso in ('clienti', 'lavori'))
       or (d.app = 'commesse' and d.percorso in ('team/archivio/clienti', 'team/archivio/indirizzi', 'team/archivio/lavori'))
       or (d.app = 'commesse' and d.percorso = 'team' and d.id = 'impresa')
       or (d.app = 'fv' and d.percorso = 'config' and d.id = 'azienda'))
     and not exists (select 1 from public.copia_doppioni_20261214 c where c.app = d.app and c.percorso = d.percorso and c.id = d.id);

delete from public.documenti_app d
 using public.copia_doppioni_20261214 c
 where c.app = d.app and c.percorso = d.percorso and c.id = d.id;

commit;

select app || '/' || percorso as raccolta, count(*) as copie_salvate from public.copia_doppioni_20261214 group by 1 order by 1;
