
-- ===== finance_access (один хэш пароля на команду) =====
CREATE TABLE public.finance_access (
  team_id uuid PRIMARY KEY,
  password_hash text NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_access ENABLE ROW LEVEL SECURITY;

CREATE POLICY "fa admin read" ON public.finance_access
  FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));
CREATE POLICY "fa admin insert" ON public.finance_access
  FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));
CREATE POLICY "fa admin update" ON public.finance_access
  FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));

-- ===== finance_members (кому открыт модуль) =====
CREATE TABLE public.finance_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id)
);
ALTER TABLE public.finance_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "fm read team" ON public.finance_members
  FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND (user_id = auth.uid() OR is_admin(auth.uid())));
CREATE POLICY "fm admin write" ON public.finance_members
  FOR ALL TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND is_admin(auth.uid()));

-- ===== helper: has_finance_access =====
CREATE OR REPLACE FUNCTION public.has_finance_access(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin(_user_id) OR EXISTS (
    SELECT 1 FROM public.finance_members fm
    JOIN public.profiles p ON p.id = fm.user_id
    WHERE fm.user_id = _user_id AND fm.team_id = p.team_id
  )
$$;

-- ===== shared policy template =====
-- All finance_* business tables: team scope + has_finance_access

-- finance_accounts
CREATE TABLE public.finance_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  name text NOT NULL,
  currency text NOT NULL DEFAULT 'RUB',
  opening_balance numeric NOT NULL DEFAULT 0,
  position integer NOT NULL DEFAULT 0,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "facc all" ON public.finance_accounts FOR ALL TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()));

-- finance_articles
CREATE TABLE public.finance_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('income','expense')),
  parent_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_articles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "fart all" ON public.finance_articles FOR ALL TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()));

-- finance_projects
CREATE TABLE public.finance_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  name text NOT NULL,
  category text,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "fproj all" ON public.finance_projects FOR ALL TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()));
CREATE TRIGGER trg_finance_projects_touch BEFORE UPDATE ON public.finance_projects
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- finance_counterparties
CREATE TABLE public.finance_counterparties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  name text NOT NULL,
  requisites jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_counterparties ENABLE ROW LEVEL SECURITY;
CREATE POLICY "fcp all" ON public.finance_counterparties FOR ALL TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()));
CREATE TRIGGER trg_finance_counterparties_touch BEFORE UPDATE ON public.finance_counterparties
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- finance_operations
CREATE TABLE public.finance_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  kind text NOT NULL CHECK (kind IN ('income','expense','transfer')),
  amount numeric NOT NULL,
  op_date date NOT NULL DEFAULT CURRENT_DATE,
  account_id uuid REFERENCES public.finance_accounts(id) ON DELETE SET NULL,
  account_to_id uuid REFERENCES public.finance_accounts(id) ON DELETE SET NULL,
  article_id uuid REFERENCES public.finance_articles(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.finance_projects(id) ON DELETE SET NULL,
  counterparty_id uuid REFERENCES public.finance_counterparties(id) ON DELETE SET NULL,
  description text,
  tags text[] NOT NULL DEFAULT '{}',
  include_in_liabilities boolean NOT NULL DEFAULT false,
  recurrence jsonb,
  vat numeric,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_finance_ops_team_date ON public.finance_operations (team_id, op_date DESC);
CREATE INDEX idx_finance_ops_project ON public.finance_operations (project_id);
CREATE INDEX idx_finance_ops_counterparty ON public.finance_operations (counterparty_id);
CREATE INDEX idx_finance_ops_account ON public.finance_operations (account_id);
ALTER TABLE public.finance_operations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "fop all" ON public.finance_operations FOR ALL TO authenticated
  USING (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()) AND has_finance_access(auth.uid()));
CREATE TRIGGER trg_finance_operations_touch BEFORE UPDATE ON public.finance_operations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
