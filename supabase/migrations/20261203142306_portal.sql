-- Portail copropriétaire : jetons aléatoires stockés sous forme de hash

create function private.hash_text(p text) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.digest(convert_to(p, 'UTF8'), 'sha256');
$$;

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
end $$;

-- Crée (ou régénère) le lien d'un appartement. Le jeton n'est renvoyé qu'une fois.
create function public.admin_issue_portal_token(p_apartment_number integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_apartment uuid;
  v_token text;
begin
  perform private.require_admin();
  select id into v_apartment from public.apartments where number = p_apartment_number;
  if v_apartment is null then
    raise exception 'Appartement % inconnu', p_apartment_number;
  end if;
  update public.portal_tokens set revoked_at = now(), revoked_by = auth.uid()
   where apartment_id = v_apartment and revoked_at is null;
  v_token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.portal_tokens (apartment_id, token_hash, created_by)
  values (v_apartment, private.hash_text(v_token), auth.uid());
  return v_token;
end $$;

create function public.admin_revoke_portal_token(p_apartment_number integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  perform private.require_admin();
  update public.portal_tokens t set revoked_at = now(), revoked_by = auth.uid()
    from public.apartments a
   where a.id = t.apartment_id and a.number = p_apartment_number and t.revoked_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Seul point d'entrée du portail. Ne renvoie que les données de l'appartement du jeton.
-- Renvoie {"error": ...} au lieu de lever une exception, pour que la tentative soit journalisée.
create function public.portal_situation(p_token text, p_client text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_client bytea := case when p_client is null then null else private.hash_text(p_client) end;
  v_token public.portal_tokens;
  v_apartment public.apartments;
  v_building public.buildings;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
begin
  -- Limitation des tentatives : globale (1 min) et par client (15 min)
  if (select count(*) from public.portal_access_log
       where not success and attempted_at > now() - interval '1 minute') >= 100
     or (v_client is not null and (select count(*) from public.portal_access_log
       where client_hash = v_client and not success and attempted_at > now() - interval '15 minutes') >= 10) then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  if p_token is not null and p_token ~ '^[A-Za-z0-9_-]{43}$' then
    select * into v_token from public.portal_tokens
     where token_hash = private.hash_text(p_token) and revoked_at is null;
  end if;

  if v_token.id is null then
    insert into public.portal_access_log (client_hash, success) values (v_client, false);
    return jsonb_build_object('error', 'invalid');
  end if;

  insert into public.portal_access_log (client_hash, token_id, success) values (v_client, v_token.id, true);
  select * into v_apartment from public.apartments where id = v_token.apartment_id;
  select * into v_building from public.buildings where id = v_apartment.building_id;

  return jsonb_build_object(
    'building', jsonb_build_object('name', v_building.name, 'currency', v_building.currency),
    'apartment', jsonb_build_object(
      'number', v_apartment.number,
      'owner_name', v_apartment.owner_name,
      'fiber_active', exists (
        select 1 from public.fiber_subscriptions f
         where f.apartment_id = v_apartment.id and f.start_date <= v_today
           and (f.end_date is null or f.end_date > v_today)
      )
    )
  );
end $$;

revoke execute on function private.hash_text(text) from public, anon, authenticated;
revoke execute on function private.require_admin() from public, anon, authenticated;
revoke execute on function public.admin_issue_portal_token(integer) from public, anon;
revoke execute on function public.admin_revoke_portal_token(integer) from public, anon;
revoke execute on function public.portal_situation(text, text) from public;
grant execute on function public.admin_issue_portal_token(integer) to authenticated;
grant execute on function public.admin_revoke_portal_token(integer) to authenticated;
grant execute on function public.portal_situation(text, text) to anon, authenticated;
