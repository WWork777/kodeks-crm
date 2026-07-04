
-- 1) Backfill board_id for imported tasks (each team's first board)
UPDATE public.tasks t
SET board_id = (
  SELECT id FROM public.task_boards b
  WHERE b.team_id = t.team_id
  ORDER BY b.position NULLS LAST, b.created_at ASC
  LIMIT 1
)
WHERE t.board_id IS NULL;

-- 2) Ensure a single team-wide "Общий чат" group chat exists, with all team members
CREATE OR REPLACE FUNCTION public.ensure_team_general_chat(_team_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_chat_id uuid;
BEGIN
  SELECT id INTO v_chat_id FROM public.chats
   WHERE team_id = _team_id AND kind = 'group'
     AND entity_id IS NULL AND title = 'Общий чат' LIMIT 1;
  IF v_chat_id IS NULL THEN
    INSERT INTO public.chats (team_id, kind, title)
    VALUES (_team_id, 'group', 'Общий чат') RETURNING id INTO v_chat_id;
  END IF;
  INSERT INTO public.chat_members (team_id, chat_id, user_id)
  SELECT _team_id, v_chat_id, p.id FROM public.profiles p
  WHERE p.team_id = _team_id
  ON CONFLICT (chat_id, user_id) DO NOTHING;
  RETURN v_chat_id;
END $$;

-- Create general chats for all existing teams
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.teams LOOP
    PERFORM public.ensure_team_general_chat(r.id);
  END LOOP;
END $$;

-- 3) Overdue task notifications -> post once into the task's entity chat AND general chat
CREATE OR REPLACE FUNCTION public.notify_overdue_tasks(_team_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_chat_id uuid;
  v_general uuid;
  v_count int := 0;
BEGIN
  v_general := public.ensure_team_general_chat(_team_id);

  FOR r IN
    SELECT t.id, t.title, t.team_id, t.due_date, t.created_by, t.assignee_id
    FROM public.tasks t
    WHERE t.team_id = _team_id
      AND t.due_date IS NOT NULL
      AND t.due_date < now()
      AND t.status NOT IN ('done','cancelled')
  LOOP
    v_chat_id := public.ensure_entity_chat(
      r.team_id, 'task', 'task', r.id,
      COALESCE(r.title,'Задача'),
      ARRAY[r.created_by, r.assignee_id]::uuid[]
    );

    -- skip if we've already posted an overdue notice for this task
    IF EXISTS (
      SELECT 1 FROM public.chat_messages m
      WHERE m.chat_id = v_chat_id
        AND m.kind = 'system'
        AND m.meta->>'event' = 'overdue'
        AND (m.meta->>'entity_id')::uuid = r.id
    ) THEN CONTINUE; END IF;

    PERFORM public.post_system_message(v_chat_id, r.team_id,
      'Задача просрочена: ' || COALESCE(r.title,''),
      jsonb_build_object('event','overdue','entity_type','task','entity_id',r.id,'due_date',r.due_date));

    PERFORM public.post_system_message(v_general, r.team_id,
      'Просрочена задача: ' || COALESCE(r.title,''),
      jsonb_build_object('event','overdue','entity_type','task','entity_id',r.id,'due_date',r.due_date));

    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END $$;
