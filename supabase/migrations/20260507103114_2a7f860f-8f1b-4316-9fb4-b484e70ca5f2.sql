create or replace function public.create_team_for_current_user(_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_team_id uuid;
begin
  if v_user_id is null then
    raise exception 'not authenticated';
  end if;

  select ur.team_id
    into v_team_id
  from public.user_roles ur
  where ur.user_id = v_user_id
    and ur.team_id is not null
  order by ur.created_at asc
  limit 1;

  if v_team_id is null then
    select t.id
      into v_team_id
    from public.teams t
    where t.created_by = v_user_id
    order by t.created_at asc
    limit 1;
  end if;

  if v_team_id is null then
    insert into public.teams (name, created_by)
    values (nullif(trim(_name), ''), v_user_id)
    returning id into v_team_id;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now();

  insert into public.user_roles (user_id, role, team_id)
  values (v_user_id, 'admin', v_team_id)
  on conflict do nothing;

  return v_team_id;
end;
$$;

grant execute on function public.create_team_for_current_user(text) to authenticated;

create or replace function public.ensure_profile_for_current_user()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_team_id uuid;
begin
  if v_user_id is null then
    return null;
  end if;

  select ur.team_id
    into v_team_id
  from public.user_roles ur
  where ur.user_id = v_user_id
    and ur.team_id is not null
  order by ur.created_at asc
  limit 1;

  if v_team_id is null then
    select team_id into v_team_id from public.profiles where id = v_user_id;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now()
  returning team_id into v_team_id;

  return v_team_id;
end;
$$;

grant execute on function public.ensure_profile_for_current_user() to authenticated;