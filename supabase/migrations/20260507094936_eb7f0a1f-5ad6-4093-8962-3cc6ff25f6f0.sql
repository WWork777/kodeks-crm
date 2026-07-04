
DROP POLICY IF EXISTS "teams read own" ON public.teams;
CREATE POLICY "teams read own" ON public.teams FOR SELECT TO authenticated
  USING (id = public.get_user_team_id(auth.uid()) OR created_by = auth.uid());
