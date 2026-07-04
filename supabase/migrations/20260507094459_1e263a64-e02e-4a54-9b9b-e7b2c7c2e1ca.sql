
-- 1) Очистка данных
TRUNCATE TABLE
  public.calendar_events, public.case_events, public.cases,
  public.client_custom_fields, public.clients,
  public.crm_comments, public.crm_history, public.crm_stages,
  public.deal_attachments, public.deals,
  public.document_templates, public.documents,
  public.invoices, public.leads,
  public.task_boards, public.task_statuses, public.tasks,
  public.time_entries,
  public.user_hidden_pages, public.user_roles, public.staff_invitations,
  public.profiles
RESTART IDENTITY CASCADE;

-- 2) Команды и приглашения
CREATE TABLE public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.team_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  email text NOT NULL,
  role app_role NOT NULL DEFAULT 'lawyer',
  invited_by uuid,
  accepted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_team_inv_email ON public.team_invitations (lower(email)) WHERE accepted = false;

-- 3) Колонки team_id
ALTER TABLE public.profiles ADD COLUMN team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL;
ALTER TABLE public.user_roles ADD COLUMN team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE;
ALTER TABLE public.user_hidden_pages ADD COLUMN team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'calendar_events','case_events','cases','client_custom_fields','clients',
    'crm_comments','crm_history','crm_stages','deal_attachments','deals',
    'document_templates','documents','invoices','leads',
    'task_boards','task_statuses','tasks','time_entries'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE', t);
    EXECUTE format('CREATE INDEX idx_%I_team ON public.%I(team_id)', t, t);
  END LOOP;
END $$;

-- 4) Функции
CREATE OR REPLACE FUNCTION public.get_user_team_id(_uid uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT team_id FROM public.profiles WHERE id = _uid
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = _user_id
      AND ur.role = _role
      AND ur.team_id = p.team_id
  )
$$;

CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_user_id, 'admin')
$$;

-- 5) handle_new_user: только профиль, без авто-команды
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  inv RECORD;
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)));

  SELECT team_id, role INTO inv FROM public.team_invitations
   WHERE lower(email) = lower(NEW.email) AND accepted = false LIMIT 1;

  IF inv.team_id IS NOT NULL THEN
    UPDATE public.profiles SET team_id = inv.team_id WHERE id = NEW.id;
    INSERT INTO public.user_roles (user_id, role, team_id) VALUES (NEW.id, inv.role, inv.team_id);
    UPDATE public.team_invitations SET accepted = true WHERE lower(email) = lower(NEW.email) AND team_id = inv.team_id;
  END IF;
  RETURN NEW;
END;
$$;

-- Триггер на создание пользователя (на случай если ещё не висит)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 6) RLS для teams и team_invitations
CREATE POLICY "teams read own" ON public.teams FOR SELECT TO authenticated
  USING (id = public.get_user_team_id(auth.uid()));
CREATE POLICY "teams insert any auth" ON public.teams FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = created_by);
CREATE POLICY "teams update admin" ON public.teams FOR UPDATE TO authenticated
  USING (id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid()));

CREATE POLICY "inv admin manage" ON public.team_invitations FOR ALL TO authenticated
  USING (team_id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid()))
  WITH CHECK (team_id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid()));

-- 7) Обновить RLS на data-таблицах: заменим все old policies на team-scoped
DO $$
DECLARE
  tbl text;
  pol record;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'calendar_events','case_events','cases','client_custom_fields','clients',
    'crm_comments','crm_history','crm_stages','deal_attachments','deals',
    'document_templates','documents','invoices','leads',
    'task_boards','task_statuses','tasks','time_entries'
  ] LOOP
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=tbl LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY "team read" ON public.%I FOR SELECT TO authenticated USING (team_id = public.get_user_team_id(auth.uid()))', tbl);
    EXECUTE format(
      'CREATE POLICY "team insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (team_id = public.get_user_team_id(auth.uid()))', tbl);
    EXECUTE format(
      'CREATE POLICY "team update" ON public.%I FOR UPDATE TO authenticated USING (team_id = public.get_user_team_id(auth.uid())) WITH CHECK (team_id = public.get_user_team_id(auth.uid()))', tbl);
    EXECUTE format(
      'CREATE POLICY "team delete" ON public.%I FOR DELETE TO authenticated USING (team_id = public.get_user_team_id(auth.uid()))', tbl);
  END LOOP;
END $$;

-- 8) profiles RLS — видеть только свою команду
DROP POLICY IF EXISTS "profiles all auth read" ON public.profiles;
DROP POLICY IF EXISTS "profiles admin manage" ON public.profiles;
DROP POLICY IF EXISTS "profiles update own" ON public.profiles;

CREATE POLICY "profiles read team" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR team_id = public.get_user_team_id(auth.uid()));
CREATE POLICY "profiles update own" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "profiles update by admin" ON public.profiles FOR UPDATE TO authenticated
  USING (team_id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid()));
CREATE POLICY "profiles set team self" ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

-- 9) user_roles RLS
DROP POLICY IF EXISTS "user_roles admin manage" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles select own or admin" ON public.user_roles;

CREATE POLICY "ur read team" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR team_id = public.get_user_team_id(auth.uid()));
CREATE POLICY "ur admin manage" ON public.user_roles FOR ALL TO authenticated
  USING (team_id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid()))
  WITH CHECK (team_id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid()));
CREATE POLICY "ur self insert when creating team" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- 10) user_hidden_pages
DROP POLICY IF EXISTS "uhp admin manage" ON public.user_hidden_pages;
DROP POLICY IF EXISTS "uhp read own" ON public.user_hidden_pages;
CREATE POLICY "uhp read" ON public.user_hidden_pages FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (team_id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid())));
CREATE POLICY "uhp admin manage" ON public.user_hidden_pages FOR ALL TO authenticated
  USING (team_id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid()))
  WITH CHECK (team_id = public.get_user_team_id(auth.uid()) AND public.is_admin(auth.uid()));

-- 11) Старая таблица staff_invitations больше не нужна
DROP TABLE IF EXISTS public.staff_invitations CASCADE;
