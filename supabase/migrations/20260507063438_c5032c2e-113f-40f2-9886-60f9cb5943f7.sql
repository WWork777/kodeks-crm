
CREATE TABLE IF NOT EXISTS public.task_boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  position int NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.task_boards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "boards read" ON public.task_boards FOR SELECT TO authenticated USING (true);
CREATE POLICY "boards insert" ON public.task_boards FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "boards update" ON public.task_boards FOR UPDATE TO authenticated USING ((created_by = auth.uid()) OR is_admin(auth.uid()));
CREATE POLICY "boards delete" ON public.task_boards FOR DELETE TO authenticated USING ((created_by = auth.uid()) OR is_admin(auth.uid()));

CREATE TABLE IF NOT EXISTS public.task_statuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES public.task_boards(id) ON DELETE CASCADE,
  key text NOT NULL,
  name text NOT NULL,
  color text,
  position int NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, key)
);
ALTER TABLE public.task_statuses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ts read" ON public.task_statuses FOR SELECT TO authenticated USING (true);
CREATE POLICY "ts insert" ON public.task_statuses FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "ts update" ON public.task_statuses FOR UPDATE TO authenticated USING ((created_by = auth.uid()) OR is_admin(auth.uid()));
CREATE POLICY "ts delete" ON public.task_statuses FOR DELETE TO authenticated USING ((created_by = auth.uid()) OR is_admin(auth.uid()));

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS board_id uuid REFERENCES public.task_boards(id) ON DELETE SET NULL;
ALTER TABLE public.tasks ALTER COLUMN status DROP DEFAULT;
ALTER TABLE public.tasks ALTER COLUMN status TYPE text USING status::text;
ALTER TABLE public.tasks ALTER COLUMN status SET DEFAULT 'todo';
