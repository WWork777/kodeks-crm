
-- Auto-attach invited users to their team on first login by matching email in team_invitations
create or replace function public.ensure_profile_for_current_user()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := lower(auth.jwt() ->> 'email');
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_team_id uuid;
  v_invite record;
begin
  if v_user_id is null then
    return null;
  end if;

  -- existing team via roles
  select ur.team_id into v_team_id
  from public.user_roles ur
  where ur.user_id = v_user_id and ur.team_id is not null
  order by ur.created_at asc
  limit 1;

  if v_team_id is null then
    select team_id into v_team_id from public.profiles where id = v_user_id;
  end if;

  -- pick up pending invitation
  if v_team_id is null and v_email is not null then
    select * into v_invite
    from public.team_invitations
    where lower(email) = v_email and accepted = false
    order by created_at desc
    limit 1;

    if v_invite.id is not null then
      v_team_id := v_invite.team_id;
      insert into public.user_roles (user_id, role, team_id)
      values (v_user_id, v_invite.role, v_invite.team_id)
      on conflict do nothing;
      update public.team_invitations set accepted = true where id = v_invite.id;
    end if;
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
