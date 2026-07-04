CREATE OR REPLACE FUNCTION public.create_team_for_current_user(_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_desired_role text := auth.jwt() -> 'user_metadata' ->> 'desired_role';
  v_role app_role;
  v_team_id uuid;
begin
  if v_user_id is null then raise exception 'not authenticated'; end if;

  select ur.team_id into v_team_id from public.user_roles ur
  where ur.user_id = v_user_id and ur.team_id is not null
  order by ur.created_at asc limit 1;

  if v_team_id is null then
    select t.id into v_team_id from public.teams t
    where t.created_by = v_user_id order by t.created_at asc limit 1;
  end if;

  if v_team_id is null then
    insert into public.teams (name, created_by)
    values (nullif(trim(_name), ''), v_user_id) returning id into v_team_id;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now();

  v_role := case
    when v_desired_role in ('admin','lawyer','assistant','receptionist','it') then v_desired_role::app_role
    else 'admin'::app_role
  end;

  insert into public.user_roles (user_id, role, team_id)
  values (v_user_id, v_role, v_team_id) on conflict do nothing;

  PERFORM public.seed_default_crm_stages(v_team_id);
  return v_team_id;
end;
$function$;