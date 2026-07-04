DO $$
DECLARE
  r RECORD;
  v_chat_id uuid;
BEGIN
  FOR r IN SELECT id, team_id, title, created_by, responsible_id FROM public.deals LOOP
    v_chat_id := public.ensure_entity_chat(
      r.team_id, 'deal', 'deal', r.id,
      COALESCE(r.title, 'Сделка'),
      ARRAY[r.created_by, r.responsible_id]::uuid[]
    );
    IF NOT EXISTS (SELECT 1 FROM public.chat_messages WHERE chat_id = v_chat_id) THEN
      PERFORM public.post_system_message(v_chat_id, r.team_id,
        'Сделка создана: ' || COALESCE(r.title, ''),
        jsonb_build_object('event','created','entity_type','deal','entity_id',r.id));
    END IF;
  END LOOP;

  FOR r IN SELECT id, team_id, name, created_by, responsible_id FROM public.leads LOOP
    v_chat_id := public.ensure_entity_chat(
      r.team_id, 'lead', 'lead', r.id,
      'Лид: ' || COALESCE(r.name, ''),
      ARRAY[r.created_by, r.responsible_id]::uuid[]
    );
    IF NOT EXISTS (SELECT 1 FROM public.chat_messages WHERE chat_id = v_chat_id) THEN
      PERFORM public.post_system_message(v_chat_id, r.team_id,
        'Лид создан: ' || COALESCE(r.name, ''),
        jsonb_build_object('event','created','entity_type','lead','entity_id',r.id));
    END IF;
  END LOOP;

  FOR r IN SELECT id, team_id, title, created_by, assignee_id FROM public.tasks LOOP
    v_chat_id := public.ensure_entity_chat(
      r.team_id, 'task', 'task', r.id,
      COALESCE(r.title, 'Задача'),
      ARRAY[r.created_by, r.assignee_id]::uuid[]
    );
    IF NOT EXISTS (SELECT 1 FROM public.chat_messages WHERE chat_id = v_chat_id) THEN
      PERFORM public.post_system_message(v_chat_id, r.team_id,
        'Задача создана: ' || COALESCE(r.title, ''),
        jsonb_build_object('event','created','entity_type','task','entity_id',r.id));
    END IF;
  END LOOP;
END $$;