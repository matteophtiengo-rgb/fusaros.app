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
