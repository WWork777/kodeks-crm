CREATE TABLE public.task_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  task_id uuid NOT NULL,
  author_id uuid,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_task_comments_task_id ON public.task_comments(task_id, created_at DESC);

ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "team read" ON public.task_comments
  FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));

CREATE POLICY "team insert" ON public.task_comments
  FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND author_id = auth.uid());

CREATE POLICY "own update" ON public.task_comments
  FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND author_id = auth.uid())
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND author_id = auth.uid());

CREATE POLICY "own delete" ON public.task_comments
  FOR DELETE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND (author_id = auth.uid() OR is_admin(auth.uid())));