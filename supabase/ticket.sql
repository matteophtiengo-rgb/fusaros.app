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

-- Tessera per l'amministratore
insert into public.sezioni (codice, app, gruppo, gruppo_ordine, nome, descrizione, icona, ordine, url_attuale, modulo, ruolo_minimo, pagina) values
 ('ticket', 'archivio', 'Amministrazione', 90, 'Ticket di assistenza', 'Segnalazioni e richieste degli utenti', 'lifebuoy', 15, null, 'interno:ticket', 'admin', null)
on conflict (codice) do update set app = excluded.app, gruppo = excluded.gruppo, gruppo_ordine = excluded.gruppo_ordine,
  nome = excluded.nome, descrizione = excluded.descrizione, icona = excluded.icona, ordine = excluded.ordine,
  modulo = excluded.modulo, ruolo_minimo = excluded.ruolo_minimo, pagina = excluded.pagina, attiva = true;
