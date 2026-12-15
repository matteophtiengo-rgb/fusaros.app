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
