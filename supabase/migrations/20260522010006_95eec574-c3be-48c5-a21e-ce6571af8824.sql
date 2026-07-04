-- Relax read access: any team member can see team chats and read messages
DROP POLICY IF EXISTS "chats team read" ON public.chats;
CREATE POLICY "chats team read"
  ON public.chats FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));

DROP POLICY IF EXISTS "chat_messages read" ON public.chat_messages;
CREATE POLICY "chat_messages read"
  ON public.chat_messages FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));

-- Also allow reading the member list of any team chat (so participant counts work)
DROP POLICY IF EXISTS "chat_members read" ON public.chat_members;
CREATE POLICY "chat_members read"
  ON public.chat_members FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));

-- Ensure each existing team has a general chat with all profiles as members
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT DISTINCT team_id FROM public.profiles WHERE team_id IS NOT NULL LOOP
    PERFORM public.ensure_team_general_chat(t.team_id);
  END LOOP;
END $$;

-- RPC for the client to auto-join a chat as a current user (idempotent)
CREATE OR REPLACE FUNCTION public.join_chat(_chat_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team uuid;
  v_chat_team uuid;
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  SELECT team_id INTO v_team FROM public.profiles WHERE id = auth.uid();
  SELECT team_id INTO v_chat_team FROM public.chats WHERE id = _chat_id;
  IF v_team IS NULL OR v_chat_team IS NULL OR v_team <> v_chat_team THEN RETURN; END IF;
  INSERT INTO public.chat_members (team_id, chat_id, user_id)
    VALUES (v_team, _chat_id, auth.uid())
    ON CONFLICT (chat_id, user_id) DO NOTHING;
END $$;