CREATE TABLE IF NOT EXISTS public.bitrix_employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  bitrix_id text NOT NULL,
  email text,
  last_name text,
  first_name text,
  second_name text,
  full_name text,
  work_position text,
  work_phone text,
  personal_mobile text,
  personal_phone text,
  department text,
  photo_url text,
  active boolean NOT NULL DEFAULT true,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, bitrix_id)
);

ALTER TABLE public.bitrix_employees ENABLE ROW LEVEL SECURITY;

CREATE POLICY "be team read" ON public.bitrix_employees FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "be admin insert" ON public.bitrix_employees FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));
CREATE POLICY "be admin update" ON public.bitrix_employees FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));
CREATE POLICY "be admin delete" ON public.bitrix_employees FOR DELETE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));

CREATE TRIGGER tr_bitrix_employees_updated_at
  BEFORE UPDATE ON public.bitrix_employees
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();