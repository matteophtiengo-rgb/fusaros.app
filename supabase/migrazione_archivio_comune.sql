-- Archivio comune: clienti, indirizzi e lavori di Commesse e di Archivio FV in un solo posto (app 'archivio').
-- Si può rilanciare: copia solo ciò che manca. Le righe originali restano come copia di sicurezza
-- (le app ora leggono e scrivono solo l'archivio comune).

-- Clienti di Commesse (nome unico, indirizzo principale) + campi equivalenti di FV
insert into public.documenti_app (app, percorso, id, dati)
select 'archivio', 'clienti', d.id,
       d.dati || jsonb_build_object(
         'sedeVia', coalesce(d.dati->>'via', ''), 'sedeCivico', coalesce(d.dati->>'civ', ''), 'sedeCap', coalesce(d.dati->>'cap', ''),
         'sedeComune', coalesce(d.dati->>'comune', ''), 'sedeProv', coalesce(d.dati->>'prov', ''))
  from public.documenti_app d
 where d.app = 'commesse' and d.percorso = 'team/archivio/clienti'
on conflict (app, percorso, id) do nothing;

-- Clienti di FV: nome unico e indirizzo principale anche nei campi di Commesse; gli indirizzi vanno a parte
insert into public.documenti_app (app, percorso, id, dati)
select 'archivio', 'clienti', d.id,
       (d.dati - 'indirizzi') || jsonb_build_object(
         'nome', case when d.dati->>'tipoSoggetto' in ('Persona giuridica', 'Pubblica amministrazione') then coalesce(d.dati->>'ragSoc', '')
                      else btrim(coalesce(d.dati->>'nomePers', '') || ' ' || coalesce(d.dati->>'cognome', '')) end,
         'via', coalesce(d.dati->>'sedeVia', ''), 'civ', coalesce(d.dati->>'sedeCivico', ''), 'cap', coalesce(d.dati->>'sedeCap', ''),
         'comune', coalesce(d.dati->>'sedeComune', ''), 'prov', coalesce(d.dati->>'sedeProv', ''))
  from public.documenti_app d
 where d.app = 'fv' and d.percorso = 'clienti'
on conflict (app, percorso, id) do nothing;

-- Indirizzi di Commesse
insert into public.documenti_app (app, percorso, id, dati)
select 'archivio', 'indirizzi', d.id, d.dati
  from public.documenti_app d
 where d.app = 'commesse' and d.percorso = 'team/archivio/indirizzi'
on conflict (app, percorso, id) do nothing;

-- Indirizzi di FV (erano dentro la scheda cliente): uno per riga, collegati al cliente, nello stesso ordine
insert into public.documenti_app (app, percorso, id, dati)
select 'archivio', 'indirizzi', d.id || '_' || (a.n - 1),
       (a.v - 'indirizzo' - 'civico') || jsonb_build_object(
         'clienteId', d.id, 'ord', a.n - 1, 'via', coalesce(a.v->>'indirizzo', ''), 'civ', coalesce(a.v->>'civico', ''))
  from public.documenti_app d, jsonb_array_elements(coalesce(d.dati->'indirizzi', '[]'::jsonb)) with ordinality a(v, n)
 where d.app = 'fv' and d.percorso = 'clienti'
   and a.v <> '{"etichetta": "Principale"}'::jsonb
on conflict (app, percorso, id) do nothing;

-- Lavori: stesso codice per tutte le app (in FV si chiamavano job_<numero>)
insert into public.documenti_app (app, percorso, id, dati)
select 'archivio', 'lavori', d.id, d.dati
  from public.documenti_app d
 where d.app = 'commesse' and d.percorso = 'team/archivio/lavori'
on conflict (app, percorso, id) do nothing;
insert into public.documenti_app (app, percorso, id, dati)
select 'archivio', 'lavori', regexp_replace(d.id, '^job_', ''), d.dati
  from public.documenti_app d
 where d.app = 'fv' and d.percorso = 'lavori'
on conflict (app, percorso, id) do update set dati = public.documenti_app.dati || excluded.dati;

select percorso, count(*) from public.documenti_app where app = 'archivio' group by 1 order by 1;

-- Dati dell'impresa: un solo documento (La mia impresa di Commesse, Azienda di FV)
insert into public.documenti_app (app, percorso, id, dati)
select 'archivio', 'impresa', 'impresa',
       d.dati || jsonb_build_object(
         'ragSoc', coalesce(d.dati->>'rag', ''), 'sedeVia', coalesce(d.dati->>'via', ''), 'sedeCivico', coalesce(d.dati->>'civ', ''),
         'sedeCap', coalesce(d.dati->>'cap', ''), 'sedeComune', coalesce(d.dati->>'comune', ''), 'sedeProv', coalesce(d.dati->>'prov', ''),
         'email', coalesce(d.dati->>'mail', ''),
         'lrNome', split_part(btrim(coalesce(d.dati->>'resp', '')), ' ', 1),
         'lrCognome', btrim(substr(btrim(coalesce(d.dati->>'resp', '')), length(split_part(btrim(coalesce(d.dati->>'resp', '')), ' ', 1)) + 1)),
         'rtNome', split_part(btrim(coalesce(d.dati->>'rt', '')), ' ', 1),
         'rtCognome', btrim(substr(btrim(coalesce(d.dati->>'rt', '')), length(split_part(btrim(coalesce(d.dati->>'rt', '')), ' ', 1)) + 1)))
  from public.documenti_app d
 where d.app = 'commesse' and d.percorso = 'team' and d.id = 'impresa'
on conflict (app, percorso, id) do nothing;
