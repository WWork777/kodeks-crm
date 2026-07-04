CREATE TABLE IF NOT EXISTS public.app_settings (
  team_id uuid PRIMARY KEY,
  bitrix_sync_minutes integer NOT NULL DEFAULT 60,
  bitrix_last_sync_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "as team read" ON public.app_settings FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "as admin insert" ON public.app_settings FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));
CREATE POLICY "as admin update" ON public.app_settings FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));

INSERT INTO public.app_settings (team_id, bitrix_sync_minutes)
SELECT id, 60 FROM public.teams
ON CONFLICT (team_id) DO NOTHING;