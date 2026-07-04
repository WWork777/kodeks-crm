
CREATE OR REPLACE FUNCTION public.seed_default_crm_stages(_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pfx text := replace(_team_id::text, '-', '');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.crm_stages WHERE team_id = _team_id AND entity_type = 'lead') THEN
    INSERT INTO public.crm_stages (team_id, entity_type, key, name, position, color, is_won, is_lost) VALUES
      (_team_id, 'lead', pfx||'_new',         'Новый',          0, '#64748b', false, false),
      (_team_id, 'lead', pfx||'_contacted',   'Связались',      1, '#0ea5e9', false, false),
      (_team_id, 'lead', pfx||'_qualified',   'Квалифицирован', 2, '#6366f1', false, false),
      (_team_id, 'lead', pfx||'_proposal',    'Предложение',    3, '#a855f7', false, false),
      (_team_id, 'lead', pfx||'_won',         'Конвертирован',  4, '#10b981', true,  false),
      (_team_id, 'lead', pfx||'_lost',        'Потерян',        5, '#ef4444', false, true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.crm_stages WHERE team_id = _team_id AND entity_type = 'deal') THEN
    INSERT INTO public.crm_stages (team_id, entity_type, key, name, position, color, is_won, is_lost) VALUES
      (_team_id, 'deal', pfx||'_consultation', 'Консультация',   0, '#64748b', false, false),
      (_team_id, 'deal', pfx||'_negotiation',  'Переговоры',     1, '#0ea5e9', false, false),
      (_team_id, 'deal', pfx||'_contract',     'Договор',        2, '#6366f1', false, false),
      (_team_id, 'deal', pfx||'_in_progress',  'В работе',       3, '#a855f7', false, false),
      (_team_id, 'deal', pfx||'_won',          'Выиграна',       4, '#10b981', true,  false),
      (_team_id, 'deal', pfx||'_lost',         'Проиграна',      5, '#ef4444', false, true);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_team_for_current_user(_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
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

  insert into public.user_roles (user_id, role, team_id)
  values (v_user_id, 'admin', v_team_id) on conflict do nothing;

  PERFORM public.seed_default_crm_stages(v_team_id);
  return v_team_id;
end;
$$;

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT id FROM public.teams LOOP
    PERFORM public.seed_default_crm_stages(t.id);
  END LOOP;
END $$;
