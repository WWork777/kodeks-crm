-- Fast chat overview + bulk mark read

CREATE OR REPLACE FUNCTION public.list_chats_overview()
RETURNS TABLE (
  id uuid,
  team_id uuid,
  kind chat_kind,
  entity_type text,
  entity_id uuid,
  title text,
  created_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
  last_message_id uuid,
  last_message_body text,
  last_message_kind chat_message_kind,
  last_message_author_id uuid,
  last_message_created_at timestamptz,
  last_message_meta jsonb,
  unread_count integer,
  member_ids uuid[],
  other_user_id uuid,
  other_full_name text,
  other_email text,
  other_avatar_url text
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH me AS (
    SELECT auth.uid() AS uid, public.get_user_team_id(auth.uid()) AS team_id
  ),
  team_chats AS (
    SELECT c.*
    FROM public.chats c, me
    WHERE c.team_id = me.team_id
  ),
  last_msg AS (
    SELECT DISTINCT ON (m.chat_id)
      m.chat_id, m.id, m.body, m.kind, m.author_id, m.created_at, m.meta
    FROM public.chat_messages m
    JOIN team_chats tc ON tc.id = m.chat_id
    ORDER BY m.chat_id, m.created_at DESC
  ),
  my_read AS (
    SELECT cm.chat_id, cm.last_read_at
    FROM public.chat_members cm, me
    WHERE cm.user_id = me.uid
  ),
  unread AS (
    SELECT m.chat_id, COUNT(*)::int AS cnt
    FROM public.chat_messages m
    JOIN team_chats tc ON tc.id = m.chat_id
    LEFT JOIN my_read r ON r.chat_id = m.chat_id, me
    WHERE m.author_id IS DISTINCT FROM me.uid
      AND (r.last_read_at IS NULL OR m.created_at > r.last_read_at)
    GROUP BY m.chat_id
  ),
  members_agg AS (
    SELECT cm.chat_id, array_agg(cm.user_id) AS ids
    FROM public.chat_members cm
    JOIN team_chats tc ON tc.id = cm.chat_id
    GROUP BY cm.chat_id
  ),
  other_dm AS (
    SELECT tc.id AS chat_id, cm.user_id AS other_id
    FROM team_chats tc
    JOIN public.chat_members cm ON cm.chat_id = tc.id, me
    WHERE tc.kind = 'direct' AND cm.user_id <> me.uid
  )
  SELECT
    tc.id, tc.team_id, tc.kind, tc.entity_type, tc.entity_id, tc.title,
    tc.created_by, tc.created_at, tc.updated_at,
    lm.id, lm.body, lm.kind, lm.author_id, lm.created_at, lm.meta,
    COALESCE(u.cnt, 0),
    COALESCE(ma.ids, ARRAY[]::uuid[]),
    od.other_id,
    p.full_name, p.email, p.avatar_url
  FROM team_chats tc
  LEFT JOIN last_msg lm ON lm.chat_id = tc.id
  LEFT JOIN unread u ON u.chat_id = tc.id
  LEFT JOIN members_agg ma ON ma.chat_id = tc.id
  LEFT JOIN other_dm od ON od.chat_id = tc.id
  LEFT JOIN public.profiles p ON p.id = od.other_id
  ORDER BY COALESCE(lm.created_at, tc.updated_at) DESC
  LIMIT 500
$$;

CREATE OR REPLACE FUNCTION public.mark_all_chats_read()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN RETURN 0; END IF;
  UPDATE public.chat_members
     SET last_read_at = now()
   WHERE user_id = v_uid;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;