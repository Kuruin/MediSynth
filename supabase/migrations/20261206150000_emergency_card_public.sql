-- The public Emergency card (spec #23 stories 24-25, §5, §6.4, §6.6; ADR 0003).
--
-- The QR holds a token: 32 random bytes, base64url (43 characters). Only its SHA-256 is
-- stored (`emergency_cards.token_hash`), so the token is shown to the Patient once, when it is
-- issued (on activation, and on every regenerate), and can't be shown again: a lost token
-- means a new one, which stops the old QR working.
--
-- `issue_emergency_card_token()`: the signed-in Patient's active card gets a new token
--   (replacing any old one); returns it, or null without an active card. The API logs
--   `emergency_card.regenerate` (or `.update` on activation) in the same transaction.
-- `emergency_card_has_token()`: whether the Patient's card has a token (they can't read
--   `token_hash` itself).
-- `get_emergency_card(token, ip, user_agent)`: the only way to read a card without signing
--   in, and with `get_shared_record` (#46) the only functions `anon` may call. Answers only for
--   an active card's current token, with the identity first responders need (name, age, sex,
--   preferred language; never the date of birth or IDs), the required fields, and the
--   optional fields the Patient answered and made visible. Writes `emergency_card.view`
--   (actor `emergency_public`) to the Access log in the caller's transaction.

create function public.issue_emergency_card_token()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  token text := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
begin
  update public.emergency_cards
     set token_hash = sha256(convert_to(token, 'UTF8'))
   where patient_id = (select auth.uid())
     and active
     and public.has_current_consent();
  if not found then
    return null;
  end if;
  return token;
end;
$$;

create function public.emergency_card_has_token()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.emergency_cards
     where patient_id = (select auth.uid()) and token_hash is not null
  );
$$;

create function public.get_emergency_card(
  token text,
  ip inet default null,
  user_agent text default null
)
returns table (
  full_name text,
  age integer,
  sex text,
  preferred_language text,
  fields jsonb,
  updated_at timestamptz,
  photo_object text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  card public.emergency_cards;
begin
  if token is null or length(token) <> 43 then
    return;
  end if;
  select c.* into card
    from public.emergency_cards c
   where c.token_hash = sha256(convert_to(token, 'UTF8'))
     and c.active;
  if not found then
    return;
  end if;

  insert into public.access_log
    (patient_id, actor_type, actor_id, action, target_type, target_id, ip, user_agent)
  values
    (card.patient_id, 'emergency_public', null, 'emergency_card.view', 'emergency_card',
     card.patient_id, ip, left(user_agent, 512));

  return query
  select p.full_name,
         extract(year from age(current_date, p.date_of_birth))::integer,
         p.sex,
         p.preferred_language,
         coalesce(
           (select jsonb_object_agg(f.key, f.value)
              from jsonb_each(card.fields) f
             where f.key in ('allergies', 'blood_thinners', 'critical_conditions',
                             'emergency_contacts')
                or (jsonb_typeof(f.value) = 'object'
                    and coalesce((f.value ->> 'visible')::boolean, true)
                    and f.value ->> 'state' is not null)),
           '{}'::jsonb),
         card.updated_at,
         (select o.name
            from storage.objects o
           where coalesce((card.fields ->> 'photo_visible')::boolean, false)
             and o.bucket_id = 'emergency-photos'
             and o.name = card.patient_id::text || '/photo')
    from public.patients p
   where p.user_id = card.patient_id;
end;
$$;

revoke all on function public.issue_emergency_card_token(), public.emergency_card_has_token()
  from public, anon, authenticated, service_role;
grant execute on function public.issue_emergency_card_token(), public.emergency_card_has_token()
  to authenticated;

revoke all on function public.get_emergency_card(text, inet, text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_emergency_card(text, inet, text) to anon;

-- A trigger function needs no EXECUTE grant to fire; don't leave it callable by `anon`.
revoke all on function public.access_log_is_append_only() from public, anon;
