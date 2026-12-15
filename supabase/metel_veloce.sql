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
