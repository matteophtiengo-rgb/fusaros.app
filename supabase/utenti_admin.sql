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
