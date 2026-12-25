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
