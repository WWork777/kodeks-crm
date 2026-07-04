-- ============== ENUMS ==============
DO $$ BEGIN
  CREATE TYPE public.chat_kind AS ENUM ('task','deal','lead','direct','group');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.chat_message_kind AS ENUM ('text','system','file');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============== TABLES ==============
CREATE TABLE IF NOT EXISTS public.chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  kind public.chat_kind NOT NULL,
  entity_type text,
  entity_id uuid,
  title text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS chats_entity_unique
  ON public.chats(team_id, entity_type, entity_id)
  WHERE entity_type IS NOT NULL AND entity_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS chats_team_idx ON public.chats(team_id);
CREATE INDEX IF NOT EXISTS chats_kind_idx ON public.chats(kind);

CREATE TABLE IF NOT EXISTS public.chat_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  chat_id uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chat_id, user_id)
);

CREATE INDEX IF NOT EXISTS chat_members_user_idx ON public.chat_members(user_id);
CREATE INDEX IF NOT EXISTS chat_members_chat_idx ON public.chat_members(chat_id);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  chat_id uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  author_id uuid,
  kind public.chat_message_kind NOT NULL DEFAULT 'text',
  body text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_messages_chat_created_idx
  ON public.chat_messages(chat_id, created_at DESC);

-- ============== RLS ==============
ALTER TABLE public.chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- helper to check membership without recursion
CREATE OR REPLACE FUNCTION public.is_chat_member(_chat_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.chat_members WHERE chat_id = _chat_id AND user_id = _user_id);
$$;

-- chats
DROP POLICY IF EXISTS "chats team read" ON public.chats;
CREATE POLICY "chats team read" ON public.chats FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND public.is_chat_member(id, auth.uid()));

DROP POLICY IF EXISTS "chats team insert" ON public.chats;
CREATE POLICY "chats team insert" ON public.chats FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()));

DROP POLICY IF EXISTS "chats team update" ON public.chats;
CREATE POLICY "chats team update" ON public.chats FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND public.is_chat_member(id, auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()));

DROP POLICY IF EXISTS "chats team delete" ON public.chats;
CREATE POLICY "chats team delete" ON public.chats FOR DELETE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));

-- chat_members
DROP POLICY IF EXISTS "chat_members read" ON public.chat_members;
CREATE POLICY "chat_members read" ON public.chat_members FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND (user_id = auth.uid() OR public.is_chat_member(chat_id, auth.uid())));

DROP POLICY IF EXISTS "chat_members insert" ON public.chat_members;
CREATE POLICY "chat_members insert" ON public.chat_members FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()));

DROP POLICY IF EXISTS "chat_members update" ON public.chat_members;
CREATE POLICY "chat_members update" ON public.chat_members FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND user_id = auth.uid())
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND user_id = auth.uid());

DROP POLICY IF EXISTS "chat_members delete" ON public.chat_members;
CREATE POLICY "chat_members delete" ON public.chat_members FOR DELETE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND (user_id = auth.uid() OR is_admin(auth.uid())));

-- chat_messages
DROP POLICY IF EXISTS "chat_messages read" ON public.chat_messages;
CREATE POLICY "chat_messages read" ON public.chat_messages FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND public.is_chat_member(chat_id, auth.uid()));

DROP POLICY IF EXISTS "chat_messages insert" ON public.chat_messages;
CREATE POLICY "chat_messages insert" ON public.chat_messages FOR INSERT TO authenticated
  WITH CHECK (
    team_id = get_user_team_id(auth.uid())
    AND public.is_chat_member(chat_id, auth.uid())
    AND author_id = auth.uid()
    AND kind = 'text'
  );

DROP POLICY IF EXISTS "chat_messages delete own" ON public.chat_messages;
CREATE POLICY "chat_messages delete own" ON public.chat_messages FOR DELETE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND (author_id = auth.uid() OR is_admin(auth.uid())));

-- ============== HELPERS ==============

-- bump updated_at on chats when a message arrives
CREATE OR REPLACE FUNCTION public.touch_chat_on_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.chats SET updated_at = NEW.created_at WHERE id = NEW.chat_id;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS chat_messages_touch ON public.chat_messages;
CREATE TRIGGER chat_messages_touch AFTER INSERT ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_chat_on_message();

-- ensure chat exists for a given entity, return chat_id
CREATE OR REPLACE FUNCTION public.ensure_entity_chat(
  _team_id uuid,
  _kind public.chat_kind,
  _entity_type text,
  _entity_id uuid,
  _title text,
  _members uuid[]
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_chat_id uuid;
  v_uid uuid;
BEGIN
  SELECT id INTO v_chat_id FROM public.chats
   WHERE team_id = _team_id AND entity_type = _entity_type AND entity_id = _entity_id;

  IF v_chat_id IS NULL THEN
    INSERT INTO public.chats (team_id, kind, entity_type, entity_id, title)
    VALUES (_team_id, _kind, _entity_type, _entity_id, _title)
    RETURNING id INTO v_chat_id;
  ELSE
    UPDATE public.chats SET title = COALESCE(_title, title) WHERE id = v_chat_id;
  END IF;

  IF _members IS NOT NULL THEN
    FOREACH v_uid IN ARRAY _members LOOP
      IF v_uid IS NOT NULL THEN
        INSERT INTO public.chat_members (team_id, chat_id, user_id)
        VALUES (_team_id, v_chat_id, v_uid)
        ON CONFLICT (chat_id, user_id) DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  RETURN v_chat_id;
END $$;

-- direct chat between two users
CREATE OR REPLACE FUNCTION public.get_or_create_direct_chat(_other_user_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team_id uuid := get_user_team_id(auth.uid());
  v_me uuid := auth.uid();
  v_chat_id uuid;
BEGIN
  IF v_me IS NULL OR _other_user_id IS NULL OR v_team_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated or missing user';
  END IF;

  -- find existing direct chat
  SELECT c.id INTO v_chat_id
  FROM public.chats c
  WHERE c.team_id = v_team_id
    AND c.kind = 'direct'
    AND c.entity_id IS NULL
    AND EXISTS (SELECT 1 FROM public.chat_members m WHERE m.chat_id = c.id AND m.user_id = v_me)
    AND EXISTS (SELECT 1 FROM public.chat_members m WHERE m.chat_id = c.id AND m.user_id = _other_user_id)
    AND (SELECT count(*) FROM public.chat_members m WHERE m.chat_id = c.id) = 2
  LIMIT 1;

  IF v_chat_id IS NOT NULL THEN
    RETURN v_chat_id;
  END IF;

  INSERT INTO public.chats (team_id, kind, created_by) VALUES (v_team_id, 'direct', v_me) RETURNING id INTO v_chat_id;
  INSERT INTO public.chat_members (team_id, chat_id, user_id) VALUES (v_team_id, v_chat_id, v_me);
  INSERT INTO public.chat_members (team_id, chat_id, user_id) VALUES (v_team_id, v_chat_id, _other_user_id);

  RETURN v_chat_id;
END $$;

-- mark chat read
CREATE OR REPLACE FUNCTION public.mark_chat_read(_chat_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.chat_members SET last_read_at = now()
   WHERE chat_id = _chat_id AND user_id = auth.uid();
$$;

-- system message helper
CREATE OR REPLACE FUNCTION public.post_system_message(_chat_id uuid, _team_id uuid, _body text, _meta jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.chat_messages (chat_id, team_id, kind, body, meta, author_id)
  VALUES (_chat_id, _team_id, 'system', _body, COALESCE(_meta, '{}'::jsonb), NULL);
$$;

-- ============== ENTITY CHAT TRIGGERS ==============

-- TASKS: create chat + add assignee/creator; system message on status change
CREATE OR REPLACE FUNCTION public.task_chat_handler()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_chat_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_chat_id := public.ensure_entity_chat(
      NEW.team_id, 'task', 'task', NEW.id,
      COALESCE(NEW.title, 'Задача'),
      ARRAY[NEW.created_by, NEW.assignee_id]::uuid[]
    );
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Задача создана: ' || COALESCE(NEW.title,''),
      jsonb_build_object('event','created','entity_type','task','entity_id',NEW.id));
    RETURN NEW;
  END IF;

  v_chat_id := public.ensure_entity_chat(
    NEW.team_id, 'task', 'task', NEW.id,
    COALESCE(NEW.title, 'Задача'),
    ARRAY[NEW.created_by, NEW.assignee_id]::uuid[]
  );

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Статус: ' || OLD.status || ' → ' || NEW.status,
      jsonb_build_object('event','status_changed','field','status','from',OLD.status,'to',NEW.status,'entity_type','task','entity_id',NEW.id));
  END IF;
  IF NEW.assignee_id IS DISTINCT FROM OLD.assignee_id THEN
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Ответственный изменён',
      jsonb_build_object('event','assignee_changed','from',OLD.assignee_id,'to',NEW.assignee_id,'entity_type','task','entity_id',NEW.id));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS task_chat_after ON public.tasks;
CREATE TRIGGER task_chat_after AFTER INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.task_chat_handler();

-- DEALS: extend the existing log_deal_changes to also post chat messages
CREATE OR REPLACE FUNCTION public.deal_chat_handler()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_chat_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_chat_id := public.ensure_entity_chat(
      NEW.team_id, 'deal', 'deal', NEW.id,
      COALESCE(NEW.title, 'Сделка'),
      ARRAY[NEW.created_by, NEW.responsible_id]::uuid[]
    );
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Сделка создана: ' || COALESCE(NEW.title,''),
      jsonb_build_object('event','created','entity_type','deal','entity_id',NEW.id));
    RETURN NEW;
  END IF;

  v_chat_id := public.ensure_entity_chat(
    NEW.team_id, 'deal', 'deal', NEW.id,
    COALESCE(NEW.title, 'Сделка'),
    ARRAY[NEW.created_by, NEW.responsible_id]::uuid[]
  );

  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Стадия: ' || OLD.stage || ' → ' || NEW.stage,
      jsonb_build_object('event','stage_changed','field','stage','from',OLD.stage,'to',NEW.stage,'entity_type','deal','entity_id',NEW.id));
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount THEN
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Сумма: ' || COALESCE(OLD.amount::text,'0') || ' → ' || COALESCE(NEW.amount::text,'0'),
      jsonb_build_object('event','amount_changed','field','amount','from',OLD.amount,'to',NEW.amount,'entity_type','deal','entity_id',NEW.id));
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Ответственный изменён',
      jsonb_build_object('event','responsible_changed','from',OLD.responsible_id,'to',NEW.responsible_id,'entity_type','deal','entity_id',NEW.id));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS deal_chat_after ON public.deals;
CREATE TRIGGER deal_chat_after AFTER INSERT OR UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.deal_chat_handler();

-- LEADS
CREATE OR REPLACE FUNCTION public.lead_chat_handler()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_chat_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_chat_id := public.ensure_entity_chat(
      NEW.team_id, 'lead', 'lead', NEW.id,
      'Лид: ' || COALESCE(NEW.name,''),
      ARRAY[NEW.created_by, NEW.responsible_id]::uuid[]
    );
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Лид создан: ' || COALESCE(NEW.name,''),
      jsonb_build_object('event','created','entity_type','lead','entity_id',NEW.id));
    RETURN NEW;
  END IF;

  v_chat_id := public.ensure_entity_chat(
    NEW.team_id, 'lead', 'lead', NEW.id,
    'Лид: ' || COALESCE(NEW.name,''),
    ARRAY[NEW.created_by, NEW.responsible_id]::uuid[]
  );

  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Стадия: ' || OLD.stage || ' → ' || NEW.stage,
      jsonb_build_object('event','stage_changed','field','stage','from',OLD.stage,'to',NEW.stage,'entity_type','lead','entity_id',NEW.id));
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount THEN
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Сумма: ' || COALESCE(OLD.amount::text,'0') || ' → ' || COALESCE(NEW.amount::text,'0'),
      jsonb_build_object('event','amount_changed','field','amount','from',OLD.amount,'to',NEW.amount,'entity_type','lead','entity_id',NEW.id));
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    PERFORM public.post_system_message(v_chat_id, NEW.team_id,
      'Ответственный изменён',
      jsonb_build_object('event','responsible_changed','from',OLD.responsible_id,'to',NEW.responsible_id,'entity_type','lead','entity_id',NEW.id));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS lead_chat_after ON public.leads;
CREATE TRIGGER lead_chat_after AFTER INSERT OR UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.lead_chat_handler();

-- ============== REALTIME ==============
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chats;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_members;