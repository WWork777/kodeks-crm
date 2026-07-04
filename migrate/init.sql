-- АВТОСБОРКА из supabase/migrations (54 файлов)
-- Накатывать на self-hosted Supabase (нужны схема auth и роли anon/authenticated/service_role).
-- Сгенерировано 2026-06-23T15:39:10.833Z


-- ======================================================================
-- 20260506105712_006c9187-935a-43b9-b5b8-6454c0f13e0c.sql
-- ======================================================================

-- ============ ROLES ============
CREATE TYPE public.app_role AS ENUM ('admin', 'lawyer', 'assistant');

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.is_admin(_user_id UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT public.has_role(_user_id, 'admin') $$;

CREATE POLICY "user_roles select own or admin" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "user_roles admin manage" ON public.user_roles FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

-- ============ PROFILES ============
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  position TEXT,
  phone TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles all auth read" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "profiles update own" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "profiles admin manage" ON public.profiles FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

-- Trigger: auto-create profile + default role on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  user_count INT;
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)));

  SELECT COUNT(*) INTO user_count FROM auth.users;
  IF user_count = 1 THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'lawyer');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- updated_at helper
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

-- ============ CLIENTS ============
CREATE TYPE public.client_type AS ENUM ('individual', 'company');

CREATE TABLE public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type client_type NOT NULL DEFAULT 'individual',
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  inn TEXT,
  address TEXT,
  notes TEXT,
  responsible_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER clients_updated BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "clients auth read" ON public.clients FOR SELECT TO authenticated USING (true);
CREATE POLICY "clients auth insert" ON public.clients FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "clients update own or admin" ON public.clients FOR UPDATE TO authenticated
  USING (responsible_id = auth.uid() OR created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "clients delete admin" ON public.clients FOR DELETE TO authenticated USING (public.is_admin(auth.uid()));

-- ============ LEADS ============
CREATE TYPE public.lead_stage AS ENUM ('new','contacted','qualified','converted','lost');

CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact TEXT,
  source TEXT,
  stage lead_stage NOT NULL DEFAULT 'new',
  amount NUMERIC(12,2) DEFAULT 0,
  notes TEXT,
  responsible_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER leads_updated BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "leads auth read" ON public.leads FOR SELECT TO authenticated USING (true);
CREATE POLICY "leads insert" ON public.leads FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "leads update" ON public.leads FOR UPDATE TO authenticated
  USING (responsible_id = auth.uid() OR created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "leads delete" ON public.leads FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

-- ============ DEALS ============
CREATE TYPE public.deal_stage AS ENUM ('consultation','contract','in_progress','payment','closed_won','closed_lost');

CREATE TABLE public.deals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  stage deal_stage NOT NULL DEFAULT 'consultation',
  amount NUMERIC(12,2) DEFAULT 0,
  close_date DATE,
  notes TEXT,
  responsible_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER deals_updated BEFORE UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "deals read" ON public.deals FOR SELECT TO authenticated USING (true);
CREATE POLICY "deals insert" ON public.deals FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "deals update" ON public.deals FOR UPDATE TO authenticated
  USING (responsible_id = auth.uid() OR created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "deals delete" ON public.deals FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

-- ============ CASES ============
CREATE TYPE public.case_type AS ENUM ('civil','criminal','administrative','arbitration','family','labor','other');
CREATE TYPE public.case_stage AS ENUM ('intake','preparation','filed','hearing','judgment','appeal','closed');

CREATE TABLE public.cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number TEXT,
  title TEXT NOT NULL,
  court TEXT,
  case_type case_type NOT NULL DEFAULT 'civil',
  stage case_stage NOT NULL DEFAULT 'intake',
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  opponent TEXT,
  description TEXT,
  next_hearing TIMESTAMPTZ,
  statute_deadline DATE,
  lawyer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER cases_updated BEFORE UPDATE ON public.cases FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "cases read" ON public.cases FOR SELECT TO authenticated USING (true);
CREATE POLICY "cases insert" ON public.cases FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "cases update" ON public.cases FOR UPDATE TO authenticated
  USING (lawyer_id = auth.uid() OR created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "cases delete" ON public.cases FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

-- ============ CASE EVENTS ============
CREATE TABLE public.case_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  event_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  event_type TEXT,
  description TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.case_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "case_events read" ON public.case_events FOR SELECT TO authenticated USING (true);
CREATE POLICY "case_events insert" ON public.case_events FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "case_events delete" ON public.case_events FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

-- ============ DOCUMENTS ============
CREATE TABLE public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  doc_type TEXT,
  file_url TEXT,
  content TEXT,
  case_id UUID REFERENCES public.cases(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER documents_updated BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "documents read" ON public.documents FOR SELECT TO authenticated USING (true);
CREATE POLICY "documents insert" ON public.documents FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "documents update" ON public.documents FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "documents delete" ON public.documents FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

CREATE TABLE public.document_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  doc_type TEXT,
  body TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.document_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "templates read" ON public.document_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY "templates insert" ON public.document_templates FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "templates update" ON public.document_templates FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "templates delete" ON public.document_templates FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

-- ============ TASKS ============
CREATE TYPE public.task_status AS ENUM ('todo','in_progress','done','cancelled');

CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  due_date TIMESTAMPTZ,
  status task_status NOT NULL DEFAULT 'todo',
  assignee_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  case_id UUID REFERENCES public.cases(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER tasks_updated BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "tasks read" ON public.tasks FOR SELECT TO authenticated USING (true);
CREATE POLICY "tasks insert" ON public.tasks FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "tasks update" ON public.tasks FOR UPDATE TO authenticated
  USING (assignee_id = auth.uid() OR created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "tasks delete" ON public.tasks FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

-- ============ CALENDAR EVENTS ============
CREATE TYPE public.event_type AS ENUM ('hearing','meeting','deadline','call','other');

CREATE TABLE public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  event_type event_type NOT NULL DEFAULT 'meeting',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  location TEXT,
  case_id UUID REFERENCES public.cases(id) ON DELETE SET NULL,
  owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "events read" ON public.calendar_events FOR SELECT TO authenticated USING (true);
CREATE POLICY "events insert" ON public.calendar_events FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "events update" ON public.calendar_events FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "events delete" ON public.calendar_events FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

-- ============ TIME ENTRIES ============
CREATE TABLE public.time_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID REFERENCES public.cases(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  rate NUMERIC(10,2) NOT NULL DEFAULT 0,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "time read" ON public.time_entries FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "time insert" ON public.time_entries FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "time update" ON public.time_entries FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "time delete" ON public.time_entries FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- ============ INVOICES ============
CREATE TYPE public.invoice_status AS ENUM ('draft','sent','paid','overdue','cancelled');

CREATE TABLE public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  number TEXT,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  case_id UUID REFERENCES public.cases(id) ON DELETE SET NULL,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  status invoice_status NOT NULL DEFAULT 'draft',
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  paid_date DATE,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER invoices_updated BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "invoices read" ON public.invoices FOR SELECT TO authenticated USING (true);
CREATE POLICY "invoices insert" ON public.invoices FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "invoices update" ON public.invoices FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "invoices delete" ON public.invoices FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

-- ======================================================================
-- 20260506105725_978d3405-e7e4-496b-a524-5db3873a52ea.sql
-- ======================================================================

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_admin(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_updated_at() FROM PUBLIC, anon, authenticated;

-- ======================================================================
-- 20260506110806_3097d292-5cd4-4c17-915f-2be8cc67e93c.sql
-- ======================================================================

-- 1. CRM stages (customizable pipelines)
CREATE TABLE public.crm_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('lead','deal')),
  key text NOT NULL,
  name text NOT NULL,
  color text,
  position int NOT NULL DEFAULT 0,
  is_won boolean NOT NULL DEFAULT false,
  is_lost boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_type, key)
);

ALTER TABLE public.crm_stages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stages read" ON public.crm_stages FOR SELECT TO authenticated USING (true);
CREATE POLICY "stages admin insert" ON public.crm_stages FOR INSERT TO authenticated WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "stages admin update" ON public.crm_stages FOR UPDATE TO authenticated USING (is_admin(auth.uid()));
CREATE POLICY "stages admin delete" ON public.crm_stages FOR DELETE TO authenticated USING (is_admin(auth.uid()));

-- Seed default stages
INSERT INTO public.crm_stages (entity_type, key, name, position) VALUES
  ('lead','new','Новый',0),
  ('lead','contacted','Контакт',1),
  ('lead','qualified','Квалифицирован',2),
  ('lead','converted','Конвертирован',3),
  ('lead','lost','Отказ',4),
  ('deal','consultation','Консультация',0),
  ('deal','contract','Договор',1),
  ('deal','in_progress','В работе',2),
  ('deal','payment','Оплата',3),
  ('deal','closed_won','Закрыта успешно',4),
  ('deal','closed_lost','Закрыта проигр.',5);

UPDATE public.crm_stages SET is_won = true WHERE key IN ('converted','closed_won');
UPDATE public.crm_stages SET is_lost = true WHERE key IN ('lost','closed_lost');

-- 2. Convert leads.stage and deals.stage to text so custom stages work
ALTER TABLE public.leads ALTER COLUMN stage DROP DEFAULT;
ALTER TABLE public.leads ALTER COLUMN stage TYPE text USING stage::text;
ALTER TABLE public.leads ALTER COLUMN stage SET DEFAULT 'new';

ALTER TABLE public.deals ALTER COLUMN stage DROP DEFAULT;
ALTER TABLE public.deals ALTER COLUMN stage TYPE text USING stage::text;
ALTER TABLE public.deals ALTER COLUMN stage SET DEFAULT 'consultation';

-- 3. Clients: ensure enum includes 'company' (already has individual/company per design); add company-specific fields
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.client_type'::regtype AND enumlabel = 'company') THEN
    ALTER TYPE public.client_type ADD VALUE 'company';
  END IF;
EXCEPTION WHEN others THEN NULL;
END $$;

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.clients(id) ON DELETE SET NULL;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS position text;

-- 4. leads.client_id link
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL;

-- 5. CRM comments (team chat per lead/deal)
CREATE TABLE public.crm_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('lead','deal')),
  entity_id uuid NOT NULL,
  author_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_crm_comments_entity ON public.crm_comments(entity_type, entity_id);
ALTER TABLE public.crm_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "comments read" ON public.crm_comments FOR SELECT TO authenticated USING (true);
CREATE POLICY "comments insert" ON public.crm_comments FOR INSERT TO authenticated WITH CHECK (auth.uid() = author_id);
CREATE POLICY "comments delete" ON public.crm_comments FOR DELETE TO authenticated USING (author_id = auth.uid() OR is_admin(auth.uid()));

-- 6. CRM history (audit log)
CREATE TABLE public.crm_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('lead','deal')),
  entity_id uuid NOT NULL,
  actor_id uuid,
  action text NOT NULL,
  field text,
  old_value text,
  new_value text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_crm_history_entity ON public.crm_history(entity_type, entity_id, created_at DESC);
ALTER TABLE public.crm_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "history read" ON public.crm_history FOR SELECT TO authenticated USING (true);
CREATE POLICY "history insert" ON public.crm_history FOR INSERT TO authenticated WITH CHECK (true);

-- 7. Triggers to log changes
CREATE OR REPLACE FUNCTION public.log_lead_changes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, new_value)
    VALUES ('lead', NEW.id, auth.uid(), 'created', NEW.name);
    RETURN NEW;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'stage', OLD.stage::text, NEW.stage::text);
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'amount', OLD.amount::text, NEW.amount::text);
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'responsible_id', OLD.responsible_id::text, NEW.responsible_id::text);
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.log_deal_changes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, new_value)
    VALUES ('deal', NEW.id, auth.uid(), 'created', NEW.title);
    RETURN NEW;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'stage', OLD.stage::text, NEW.stage::text);
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'amount', OLD.amount::text, NEW.amount::text);
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'responsible_id', OLD.responsible_id::text, NEW.responsible_id::text);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_log_lead_ins AFTER INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION public.log_lead_changes();
CREATE TRIGGER trg_log_lead_upd AFTER UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.log_lead_changes();
CREATE TRIGGER trg_log_deal_ins AFTER INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION public.log_deal_changes();
CREATE TRIGGER trg_log_deal_upd AFTER UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION public.log_deal_changes();

-- 8. Realtime for chat
ALTER PUBLICATION supabase_realtime ADD TABLE public.crm_comments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.crm_history;

-- ======================================================================
-- 20260506112334_b2c6345b-96b2-4aa9-8c8b-c231e491a5a9.sql
-- ======================================================================

-- 1. Remove contact field from leads
ALTER TABLE public.leads DROP COLUMN IF EXISTS contact;

-- 2. Deal attachments (files/links)
CREATE TABLE IF NOT EXISTS public.deal_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('file','link')),
  title text,
  url text NOT NULL,
  storage_path text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.deal_attachments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deal_att read" ON public.deal_attachments FOR SELECT TO authenticated USING (true);
CREATE POLICY "deal_att insert" ON public.deal_attachments FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "deal_att delete" ON public.deal_attachments FOR DELETE TO authenticated USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

-- 3. Storage bucket for attachments (deals + documents)
INSERT INTO storage.buckets (id, name, public) VALUES ('attachments','attachments', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "attach public read" ON storage.objects FOR SELECT USING (bucket_id = 'attachments');
CREATE POLICY "attach auth upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'attachments');
CREATE POLICY "attach auth update" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'attachments');
CREATE POLICY "attach auth delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'attachments');

-- ======================================================================
-- 20260506113317_9310da1e-78cd-4e97-880a-09aa51e720c9.sql
-- ======================================================================

DROP POLICY IF EXISTS "stages admin insert" ON public.crm_stages;
DROP POLICY IF EXISTS "stages admin update" ON public.crm_stages;
DROP POLICY IF EXISTS "stages admin delete" ON public.crm_stages;

CREATE POLICY "stages auth insert" ON public.crm_stages FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "stages auth update" ON public.crm_stages FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY "stages auth delete" ON public.crm_stages FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

-- ======================================================================
-- 20260506113920_007b502e-de4b-448c-b5fa-027b253c0eae.sql
-- ======================================================================
DROP POLICY IF EXISTS "leads update" ON public.leads;
DROP POLICY IF EXISTS "deals update" ON public.deals;
CREATE POLICY "leads update" ON public.leads FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "deals update" ON public.deals FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- ======================================================================
-- 20260507061118_90caddd8-1427-410b-b94f-e223dfd73fbb.sql
-- ======================================================================

-- 1) Invoice transaction type (income/expense)
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS transaction_type text NOT NULL DEFAULT 'income';

-- 2) Custom fields for clients
CREATE TABLE IF NOT EXISTS public.client_custom_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  field_key text NOT NULL,
  field_value text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.client_custom_fields ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ccf read" ON public.client_custom_fields FOR SELECT TO authenticated USING (true);
CREATE POLICY "ccf insert" ON public.client_custom_fields FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "ccf update" ON public.client_custom_fields FOR UPDATE TO authenticated USING ((created_by = auth.uid()) OR is_admin(auth.uid()));
CREATE POLICY "ccf delete" ON public.client_custom_fields FOR DELETE TO authenticated USING ((created_by = auth.uid()) OR is_admin(auth.uid()));

-- 3) Staff invitations
CREATE TABLE IF NOT EXISTS public.staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  role app_role NOT NULL DEFAULT 'lawyer',
  invited_by uuid,
  accepted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "inv admin all" ON public.staff_invitations FOR ALL TO authenticated
  USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));

-- 4) Update handle_new_user to apply pending invitation role
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  user_count INT;
  invited_role app_role;
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)));

  SELECT role INTO invited_role FROM public.staff_invitations
    WHERE lower(email) = lower(NEW.email) AND accepted = false LIMIT 1;

  IF invited_role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, invited_role);
    UPDATE public.staff_invitations SET accepted = true WHERE lower(email) = lower(NEW.email);
  ELSE
    SELECT COUNT(*) INTO user_count FROM auth.users;
    IF user_count = 1 THEN
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
    ELSE
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'lawyer');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 5) Allow admins to delete profiles (already covered by ALL policy on profiles admin manage)
-- Add delete policy on user_roles is also covered by admin manage ALL.

-- ======================================================================
-- 20260507062929_1059a147-0f5e-4dc3-8925-4d5568eff4ac.sql
-- ======================================================================
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS client_id uuid;

-- ======================================================================
-- 20260507063438_c5032c2e-113f-40f2-9886-60f9cb5943f7.sql
-- ======================================================================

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

-- ======================================================================
-- 20260507075439_4e7fe3c3-45ad-4c91-97ba-ac79f1a4d7b7.sql
-- ======================================================================
CREATE TABLE public.user_hidden_pages (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  page_key text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(user_id, page_key)
);

ALTER TABLE public.user_hidden_pages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "uhp admin manage" ON public.user_hidden_pages
  FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "uhp read own" ON public.user_hidden_pages
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE INDEX idx_user_hidden_pages_user ON public.user_hidden_pages(user_id);

-- ======================================================================
-- 20260507094459_1e263a64-e02e-4a54-9b9b-e7b2c7c2e1ca.sql
-- ======================================================================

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

-- ======================================================================
-- 20260507094516_9c461503-beba-496f-8758-8c962b17dbd1.sql
-- ======================================================================

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.is_admin(uuid) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.get_user_team_id(uuid) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.touch_updated_at() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.log_deal_changes() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.log_lead_changes() FROM anon, authenticated, public;

-- ======================================================================
-- 20260507094547_ff659f4f-d0ff-447b-96e0-d686c9c7e1b3.sql
-- ======================================================================

CREATE OR REPLACE FUNCTION public.current_team_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT team_id FROM public.profiles WHERE id = auth.uid()
$$;
REVOKE EXECUTE ON FUNCTION public.current_team_id() FROM anon, authenticated, public;
GRANT EXECUTE ON FUNCTION public.current_team_id() TO authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'calendar_events','case_events','cases','client_custom_fields','clients',
    'crm_comments','crm_history','crm_stages','deal_attachments','deals',
    'document_templates','documents','invoices','leads',
    'task_boards','task_statuses','tasks','time_entries'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN team_id SET DEFAULT public.current_team_id()', t);
  END LOOP;
END $$;

-- ======================================================================
-- 20260507094610_530936b0-1da7-4724-89c8-6d69205bbfcc.sql
-- ======================================================================
ALTER TABLE public.team_invitations ALTER COLUMN team_id SET DEFAULT public.current_team_id();

-- ======================================================================
-- 20260507094936_eb7f0a1f-5ad6-4093-8962-3cc6ff25f6f0.sql
-- ======================================================================

DROP POLICY IF EXISTS "teams read own" ON public.teams;
CREATE POLICY "teams read own" ON public.teams FOR SELECT TO authenticated
  USING (id = public.get_user_team_id(auth.uid()) OR created_by = auth.uid());

-- ======================================================================
-- 20260507095246_62ce8ab1-2593-45ea-bdd8-1f08778e4939.sql
-- ======================================================================
grant execute on function public.get_user_team_id(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.is_admin(uuid) to authenticated;

drop policy if exists "profiles read team" on public.profiles;
create policy "profiles read team"
on public.profiles
for select
to authenticated
using (
  id = auth.uid()
  or team_id = public.get_user_team_id(auth.uid())
);

drop policy if exists "teams read own" on public.teams;
create policy "teams read own"
on public.teams
for select
to authenticated
using (
  id = public.get_user_team_id(auth.uid())
  or created_by = auth.uid()
);

drop policy if exists "teams insert any auth" on public.teams;
create policy "teams insert any auth"
on public.teams
for insert
to authenticated
with check (
  auth.uid() is not null
  and created_by = auth.uid()
);

-- ======================================================================
-- 20260507103114_2a7f860f-8f1b-4316-9fb4-b484e70ca5f2.sql
-- ======================================================================
create or replace function public.create_team_for_current_user(_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_team_id uuid;
begin
  if v_user_id is null then
    raise exception 'not authenticated';
  end if;

  select ur.team_id
    into v_team_id
  from public.user_roles ur
  where ur.user_id = v_user_id
    and ur.team_id is not null
  order by ur.created_at asc
  limit 1;

  if v_team_id is null then
    select t.id
      into v_team_id
    from public.teams t
    where t.created_by = v_user_id
    order by t.created_at asc
    limit 1;
  end if;

  if v_team_id is null then
    insert into public.teams (name, created_by)
    values (nullif(trim(_name), ''), v_user_id)
    returning id into v_team_id;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now();

  insert into public.user_roles (user_id, role, team_id)
  values (v_user_id, 'admin', v_team_id)
  on conflict do nothing;

  return v_team_id;
end;
$$;

grant execute on function public.create_team_for_current_user(text) to authenticated;

create or replace function public.ensure_profile_for_current_user()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_team_id uuid;
begin
  if v_user_id is null then
    return null;
  end if;

  select ur.team_id
    into v_team_id
  from public.user_roles ur
  where ur.user_id = v_user_id
    and ur.team_id is not null
  order by ur.created_at asc
  limit 1;

  if v_team_id is null then
    select team_id into v_team_id from public.profiles where id = v_user_id;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now()
  returning team_id into v_team_id;

  return v_team_id;
end;
$$;

grant execute on function public.ensure_profile_for_current_user() to authenticated;

-- ======================================================================
-- 20260507110323_6ed57a24-f95b-482c-b300-ec78cbeaf10a.sql
-- ======================================================================

CREATE TABLE public.client_communications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  client_id uuid NOT NULL,
  channel text NOT NULL DEFAULT 'note',
  direction text,
  subject text,
  body text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.client_communications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "team read" ON public.client_communications FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team insert" ON public.client_communications FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team update" ON public.client_communications FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid())) WITH CHECK (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team delete" ON public.client_communications FOR DELETE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));

CREATE INDEX client_communications_client_idx ON public.client_communications(client_id, occurred_at DESC);

-- ======================================================================
-- 20260507112327_29bdee4d-32f4-465f-be7d-a9b1a4c7a289.sql
-- ======================================================================

-- Auto-attach invited users to their team on first login by matching email in team_invitations
create or replace function public.ensure_profile_for_current_user()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := lower(auth.jwt() ->> 'email');
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_team_id uuid;
  v_invite record;
begin
  if v_user_id is null then
    return null;
  end if;

  -- existing team via roles
  select ur.team_id into v_team_id
  from public.user_roles ur
  where ur.user_id = v_user_id and ur.team_id is not null
  order by ur.created_at asc
  limit 1;

  if v_team_id is null then
    select team_id into v_team_id from public.profiles where id = v_user_id;
  end if;

  -- pick up pending invitation
  if v_team_id is null and v_email is not null then
    select * into v_invite
    from public.team_invitations
    where lower(email) = v_email and accepted = false
    order by created_at desc
    limit 1;

    if v_invite.id is not null then
      v_team_id := v_invite.team_id;
      insert into public.user_roles (user_id, role, team_id)
      values (v_user_id, v_invite.role, v_invite.team_id)
      on conflict do nothing;
      update public.team_invitations set accepted = true where id = v_invite.id;
    end if;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now()
  returning team_id into v_team_id;

  return v_team_id;
end;
$$;

-- ======================================================================
-- 20260507120658_382da1b7-2aaa-48cb-afad-faf381b8ce82.sql
-- ======================================================================

CREATE OR REPLACE FUNCTION public.seed_default_crm_stages(_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pfx text := replace(_team_id::text, '-', '');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.crm_stages WHERE team_id = _team_id AND entity_type = 'lead') THEN
    INSERT INTO public.crm_stages (team_id, entity_type, key, name, position, color, is_won, is_lost) VALUES
      (_team_id, 'lead', pfx||'_new',         'Новый',          0, '#64748b', false, false),
      (_team_id, 'lead', pfx||'_contacted',   'Связались',      1, '#0ea5e9', false, false),
      (_team_id, 'lead', pfx||'_qualified',   'Квалифицирован', 2, '#6366f1', false, false),
      (_team_id, 'lead', pfx||'_proposal',    'Предложение',    3, '#a855f7', false, false),
      (_team_id, 'lead', pfx||'_won',         'Конвертирован',  4, '#10b981', true,  false),
      (_team_id, 'lead', pfx||'_lost',        'Потерян',        5, '#ef4444', false, true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.crm_stages WHERE team_id = _team_id AND entity_type = 'deal') THEN
    INSERT INTO public.crm_stages (team_id, entity_type, key, name, position, color, is_won, is_lost) VALUES
      (_team_id, 'deal', pfx||'_consultation', 'Консультация',   0, '#64748b', false, false),
      (_team_id, 'deal', pfx||'_negotiation',  'Переговоры',     1, '#0ea5e9', false, false),
      (_team_id, 'deal', pfx||'_contract',     'Договор',        2, '#6366f1', false, false),
      (_team_id, 'deal', pfx||'_in_progress',  'В работе',       3, '#a855f7', false, false),
      (_team_id, 'deal', pfx||'_won',          'Выиграна',       4, '#10b981', true,  false),
      (_team_id, 'deal', pfx||'_lost',         'Проиграна',      5, '#ef4444', false, true);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_team_for_current_user(_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_team_id uuid;
begin
  if v_user_id is null then raise exception 'not authenticated'; end if;

  select ur.team_id into v_team_id from public.user_roles ur
  where ur.user_id = v_user_id and ur.team_id is not null
  order by ur.created_at asc limit 1;

  if v_team_id is null then
    select t.id into v_team_id from public.teams t
    where t.created_by = v_user_id order by t.created_at asc limit 1;
  end if;

  if v_team_id is null then
    insert into public.teams (name, created_by)
    values (nullif(trim(_name), ''), v_user_id) returning id into v_team_id;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now();

  insert into public.user_roles (user_id, role, team_id)
  values (v_user_id, 'admin', v_team_id) on conflict do nothing;

  PERFORM public.seed_default_crm_stages(v_team_id);
  return v_team_id;
end;
$$;

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT id FROM public.teams LOOP
    PERFORM public.seed_default_crm_stages(t.id);
  END LOOP;
END $$;

-- ======================================================================
-- 20260515134037_377b05f1-6dc9-4bf6-bbea-d66b3099bfd6.sql
-- ======================================================================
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

-- ======================================================================
-- 20260515134055_d5abcb0a-759f-4be5-a547-cf20dbc0ecb2.sql
-- ======================================================================
REVOKE EXECUTE ON FUNCTION public.is_chat_member(uuid, uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.touch_chat_on_message() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.ensure_entity_chat(uuid, public.chat_kind, text, uuid, text, uuid[]) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_or_create_direct_chat(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.mark_chat_read(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.post_system_message(uuid, uuid, text, jsonb) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.task_chat_handler() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.deal_chat_handler() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.lead_chat_handler() FROM anon, public;

GRANT EXECUTE ON FUNCTION public.is_chat_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_entity_chat(uuid, public.chat_kind, text, uuid, text, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_chat(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_chat_read(uuid) TO authenticated;

-- ======================================================================
-- 20260515134504_7a88e6a2-7f21-4f63-99ef-89533d17b170.sql
-- ======================================================================

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS lead_id uuid,
  ADD COLUMN IF NOT EXISTS deal_id uuid;

ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS lead_id uuid,
  ADD COLUMN IF NOT EXISTS deal_id uuid;

CREATE INDEX IF NOT EXISTS idx_tasks_lead_id ON public.tasks(lead_id);
CREATE INDEX IF NOT EXISTS idx_tasks_deal_id ON public.tasks(deal_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_lead_id ON public.calendar_events(lead_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_deal_id ON public.calendar_events(deal_id);

-- ======================================================================
-- 20260515140225_59eee194-87a3-4c57-9c14-f5c050fda5f0.sql
-- ======================================================================
DO $$
DECLARE
  r RECORD;
  v_chat_id uuid;
BEGIN
  FOR r IN SELECT id, team_id, title, created_by, responsible_id FROM public.deals LOOP
    v_chat_id := public.ensure_entity_chat(
      r.team_id, 'deal', 'deal', r.id,
      COALESCE(r.title, 'Сделка'),
      ARRAY[r.created_by, r.responsible_id]::uuid[]
    );
    IF NOT EXISTS (SELECT 1 FROM public.chat_messages WHERE chat_id = v_chat_id) THEN
      PERFORM public.post_system_message(v_chat_id, r.team_id,
        'Сделка создана: ' || COALESCE(r.title, ''),
        jsonb_build_object('event','created','entity_type','deal','entity_id',r.id));
    END IF;
  END LOOP;

  FOR r IN SELECT id, team_id, name, created_by, responsible_id FROM public.leads LOOP
    v_chat_id := public.ensure_entity_chat(
      r.team_id, 'lead', 'lead', r.id,
      'Лид: ' || COALESCE(r.name, ''),
      ARRAY[r.created_by, r.responsible_id]::uuid[]
    );
    IF NOT EXISTS (SELECT 1 FROM public.chat_messages WHERE chat_id = v_chat_id) THEN
      PERFORM public.post_system_message(v_chat_id, r.team_id,
        'Лид создан: ' || COALESCE(r.name, ''),
        jsonb_build_object('event','created','entity_type','lead','entity_id',r.id));
    END IF;
  END LOOP;

  FOR r IN SELECT id, team_id, title, created_by, assignee_id FROM public.tasks LOOP
    v_chat_id := public.ensure_entity_chat(
      r.team_id, 'task', 'task', r.id,
      COALESCE(r.title, 'Задача'),
      ARRAY[r.created_by, r.assignee_id]::uuid[]
    );
    IF NOT EXISTS (SELECT 1 FROM public.chat_messages WHERE chat_id = v_chat_id) THEN
      PERFORM public.post_system_message(v_chat_id, r.team_id,
        'Задача создана: ' || COALESCE(r.title, ''),
        jsonb_build_object('event','created','entity_type','task','entity_id',r.id));
    END IF;
  END LOOP;
END $$;

-- ======================================================================
-- 20260515143127_f0e5dbf4-abd9-4e50-b99d-b862c15e2255.sql
-- ======================================================================
-- 1. pipelines table
CREATE TABLE public.crm_pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  entity_type text NOT NULL CHECK (entity_type IN ('lead','deal')),
  name text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.crm_pipelines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "team read" ON public.crm_pipelines FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team insert" ON public.crm_pipelines FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team update" ON public.crm_pipelines FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()))
  WITH CHECK (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team delete" ON public.crm_pipelines FOR DELETE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));

-- 2. pipeline_id columns
ALTER TABLE public.crm_stages
  ADD COLUMN pipeline_id uuid REFERENCES public.crm_pipelines(id) ON DELETE CASCADE;
ALTER TABLE public.deals
  ADD COLUMN pipeline_id uuid REFERENCES public.crm_pipelines(id) ON DELETE SET NULL;
ALTER TABLE public.leads
  ADD COLUMN pipeline_id uuid REFERENCES public.crm_pipelines(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_crm_stages_pipeline ON public.crm_stages(pipeline_id);
CREATE INDEX IF NOT EXISTS idx_deals_pipeline ON public.deals(pipeline_id);
CREATE INDEX IF NOT EXISTS idx_leads_pipeline ON public.leads(pipeline_id);

-- 3. backfill default pipelines for every existing team
DO $$
DECLARE
  t_id uuid;
  legal_id uuid;
  court_id uuid;
  lead_default_id uuid;
  pfx text;
BEGIN
  FOR t_id IN SELECT id FROM public.teams LOOP
    INSERT INTO public.crm_pipelines (team_id, entity_type, name, position)
      VALUES (t_id, 'deal', 'Юридические услуги', 0) RETURNING id INTO legal_id;
    INSERT INTO public.crm_pipelines (team_id, entity_type, name, position)
      VALUES (t_id, 'deal', 'Суды', 1) RETURNING id INTO court_id;
    INSERT INTO public.crm_pipelines (team_id, entity_type, name, position)
      VALUES (t_id, 'lead', 'Основная', 0) RETURNING id INTO lead_default_id;

    UPDATE public.crm_stages SET pipeline_id = legal_id
      WHERE team_id = t_id AND entity_type = 'deal' AND pipeline_id IS NULL;
    UPDATE public.crm_stages SET pipeline_id = lead_default_id
      WHERE team_id = t_id AND entity_type = 'lead' AND pipeline_id IS NULL;
    UPDATE public.deals SET pipeline_id = legal_id WHERE team_id = t_id AND pipeline_id IS NULL;
    UPDATE public.leads SET pipeline_id = lead_default_id WHERE team_id = t_id AND pipeline_id IS NULL;

    pfx := replace(court_id::text, '-', '');
    INSERT INTO public.crm_stages (team_id, entity_type, key, name, position, color, is_won, is_lost, pipeline_id) VALUES
      (t_id, 'deal', pfx||'_prep',     'Подготовка иска', 0, '#64748b', false, false, court_id),
      (t_id, 'deal', pfx||'_filed',    'Подача в суд',    1, '#0ea5e9', false, false, court_id),
      (t_id, 'deal', pfx||'_hearings', 'Заседания',       2, '#a855f7', false, false, court_id),
      (t_id, 'deal', pfx||'_decision', 'Решение',         3, '#6366f1', false, false, court_id),
      (t_id, 'deal', pfx||'_won',      'Выиграно',        4, '#10b981', true,  false, court_id),
      (t_id, 'deal', pfx||'_lost',     'Проиграно',       5, '#ef4444', false, true,  court_id);
  END LOOP;
END $$;

-- 4. require pipeline_id on stages going forward
ALTER TABLE public.crm_stages ALTER COLUMN pipeline_id SET NOT NULL;

-- 5. updated seed function for new teams
CREATE OR REPLACE FUNCTION public.seed_default_crm_stages(_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  legal_id uuid;
  court_id uuid;
  lead_default_id uuid;
  pfx text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.crm_pipelines WHERE team_id = _team_id AND entity_type = 'lead') THEN
    INSERT INTO public.crm_pipelines (team_id, entity_type, name, position)
      VALUES (_team_id, 'lead', 'Основная', 0) RETURNING id INTO lead_default_id;
    pfx := replace(lead_default_id::text, '-', '');
    INSERT INTO public.crm_stages (team_id, entity_type, key, name, position, color, is_won, is_lost, pipeline_id) VALUES
      (_team_id, 'lead', pfx||'_new',         'Новый',          0, '#64748b', false, false, lead_default_id),
      (_team_id, 'lead', pfx||'_contacted',   'Связались',      1, '#0ea5e9', false, false, lead_default_id),
      (_team_id, 'lead', pfx||'_qualified',   'Квалифицирован', 2, '#6366f1', false, false, lead_default_id),
      (_team_id, 'lead', pfx||'_proposal',    'Предложение',    3, '#a855f7', false, false, lead_default_id),
      (_team_id, 'lead', pfx||'_won',         'Конвертирован',  4, '#10b981', true,  false, lead_default_id),
      (_team_id, 'lead', pfx||'_lost',        'Потерян',        5, '#ef4444', false, true,  lead_default_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.crm_pipelines WHERE team_id = _team_id AND entity_type = 'deal') THEN
    INSERT INTO public.crm_pipelines (team_id, entity_type, name, position)
      VALUES (_team_id, 'deal', 'Юридические услуги', 0) RETURNING id INTO legal_id;
    pfx := replace(legal_id::text, '-', '');
    INSERT INTO public.crm_stages (team_id, entity_type, key, name, position, color, is_won, is_lost, pipeline_id) VALUES
      (_team_id, 'deal', pfx||'_consultation', 'Консультация',   0, '#64748b', false, false, legal_id),
      (_team_id, 'deal', pfx||'_negotiation',  'Переговоры',     1, '#0ea5e9', false, false, legal_id),
      (_team_id, 'deal', pfx||'_contract',     'Договор',        2, '#6366f1', false, false, legal_id),
      (_team_id, 'deal', pfx||'_in_progress',  'В работе',       3, '#a855f7', false, false, legal_id),
      (_team_id, 'deal', pfx||'_won',          'Выиграна',       4, '#10b981', true,  false, legal_id),
      (_team_id, 'deal', pfx||'_lost',         'Проиграна',      5, '#ef4444', false, true,  legal_id);

    INSERT INTO public.crm_pipelines (team_id, entity_type, name, position)
      VALUES (_team_id, 'deal', 'Суды', 1) RETURNING id INTO court_id;
    pfx := replace(court_id::text, '-', '');
    INSERT INTO public.crm_stages (team_id, entity_type, key, name, position, color, is_won, is_lost, pipeline_id) VALUES
      (_team_id, 'deal', pfx||'_prep',     'Подготовка иска', 0, '#64748b', false, false, court_id),
      (_team_id, 'deal', pfx||'_filed',    'Подача в суд',    1, '#0ea5e9', false, false, court_id),
      (_team_id, 'deal', pfx||'_hearings', 'Заседания',       2, '#a855f7', false, false, court_id),
      (_team_id, 'deal', pfx||'_decision', 'Решение',         3, '#6366f1', false, false, court_id),
      (_team_id, 'deal', pfx||'_won',      'Выиграно',        4, '#10b981', true,  false, court_id),
      (_team_id, 'deal', pfx||'_lost',     'Проиграно',       5, '#ef4444', false, true,  court_id);
  END IF;
END;
$function$;

-- ======================================================================
-- 20260515143808_3043d427-cff6-40e9-96ee-de5c437948e6.sql
-- ======================================================================
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS case_number text,
  ADD COLUMN IF NOT EXISTS court_name text,
  ADD COLUMN IF NOT EXISTS court_url text,
  ADD COLUMN IF NOT EXISTS plaintiff text,
  ADD COLUMN IF NOT EXISTS defendant text;

-- ======================================================================
-- 20260516025320_cbcab36b-6f94-4963-b609-3c5aafc1a5c8.sql
-- ======================================================================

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

-- ======================================================================
-- 20260516033618_890d168a-8a0f-44d9-b597-3190d9a02124.sql
-- ======================================================================
UPDATE public.profiles SET team_id = '1f8c68b1-6f76-4b65-beb1-ddd6aeaa1130' WHERE id = 'bb3420df-91a9-4258-ab4d-10869e1a9c7b' AND team_id IS NULL;
UPDATE public.user_roles SET team_id = '1f8c68b1-6f76-4b65-beb1-ddd6aeaa1130' WHERE user_id = 'bb3420df-91a9-4258-ab4d-10869e1a9c7b' AND team_id IS NULL;

-- ======================================================================
-- 20260516165006_8054bc3b-a665-4691-b9a3-28b5e3e8d75c.sql
-- ======================================================================
ALTER TABLE public.finance_operations
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS paid_at date;

ALTER TABLE public.finance_operations
  DROP CONSTRAINT IF EXISTS finance_operations_status_check;
ALTER TABLE public.finance_operations
  ADD CONSTRAINT finance_operations_status_check CHECK (status IN ('planned','paid'));

UPDATE public.finance_operations SET paid_at = op_date WHERE status = 'paid' AND paid_at IS NULL;

CREATE INDEX IF NOT EXISTS finance_operations_status_idx ON public.finance_operations (team_id, status, op_date);

ALTER TABLE public.finance_operations ALTER COLUMN status SET DEFAULT 'planned';

-- ======================================================================
-- 20260518045818_2fbd6c5b-84a2-42c8-bc5c-f3be8d07c8a9.sql
-- ======================================================================

CREATE OR REPLACE FUNCTION public.create_team_for_current_user(_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_desired_role text := auth.jwt() -> 'user_metadata' ->> 'desired_role';
  v_role app_role;
  v_team_id uuid;
begin
  if v_user_id is null then raise exception 'not authenticated'; end if;

  select ur.team_id into v_team_id from public.user_roles ur
  where ur.user_id = v_user_id and ur.team_id is not null
  order by ur.created_at asc limit 1;

  if v_team_id is null then
    select t.id into v_team_id from public.teams t
    where t.created_by = v_user_id order by t.created_at asc limit 1;
  end if;

  if v_team_id is null then
    insert into public.teams (name, created_by)
    values (nullif(trim(_name), ''), v_user_id) returning id into v_team_id;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now();

  v_role := case
    when v_desired_role in ('admin','lawyer','assistant') then v_desired_role::app_role
    else 'admin'::app_role
  end;

  insert into public.user_roles (user_id, role, team_id)
  values (v_user_id, v_role, v_team_id) on conflict do nothing;

  PERFORM public.seed_default_crm_stages(v_team_id);
  return v_team_id;
end;
$function$;

-- ======================================================================
-- 20260519025720_ccf2c2b3-99eb-4b28-994a-71d164f78705.sql
-- ======================================================================
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS judge text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS instances jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ======================================================================
-- 20260520140446_788a8e71-3a4d-4195-a93b-9ecedb229b6e.sql
-- ======================================================================
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'receptionist';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'it';

-- ======================================================================
-- 20260520140527_102e5f7a-5867-45e8-8636-c385e1aaaad7.sql
-- ======================================================================
CREATE OR REPLACE FUNCTION public.create_team_for_current_user(_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_full_name text := coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
  v_desired_role text := auth.jwt() -> 'user_metadata' ->> 'desired_role';
  v_role app_role;
  v_team_id uuid;
begin
  if v_user_id is null then raise exception 'not authenticated'; end if;

  select ur.team_id into v_team_id from public.user_roles ur
  where ur.user_id = v_user_id and ur.team_id is not null
  order by ur.created_at asc limit 1;

  if v_team_id is null then
    select t.id into v_team_id from public.teams t
    where t.created_by = v_user_id order by t.created_at asc limit 1;
  end if;

  if v_team_id is null then
    insert into public.teams (name, created_by)
    values (nullif(trim(_name), ''), v_user_id) returning id into v_team_id;
  end if;

  insert into public.profiles (id, email, full_name, team_id)
  values (v_user_id, v_email, nullif(v_full_name, ''), v_team_id)
  on conflict (id) do update
    set team_id = coalesce(public.profiles.team_id, excluded.team_id),
        email = coalesce(public.profiles.email, excluded.email),
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        updated_at = now();

  v_role := case
    when v_desired_role in ('admin','lawyer','assistant','receptionist','it') then v_desired_role::app_role
    else 'admin'::app_role
  end;

  insert into public.user_roles (user_id, role, team_id)
  values (v_user_id, v_role, v_team_id) on conflict do nothing;

  PERFORM public.seed_default_crm_stages(v_team_id);
  return v_team_id;
end;
$function$;

-- ======================================================================
-- 20260520144955_4023df22-6db3-4b1f-a437-bca30a68a952.sql
-- ======================================================================
CREATE OR REPLACE FUNCTION public.log_lead_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, new_value, team_id)
    VALUES ('lead', NEW.id, auth.uid(), 'created', NEW.name, NEW.team_id);
    RETURN NEW;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'stage', OLD.stage::text, NEW.stage::text, NEW.team_id);
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'amount', OLD.amount::text, NEW.amount::text, NEW.team_id);
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'responsible_id', OLD.responsible_id::text, NEW.responsible_id::text, NEW.team_id);
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.log_deal_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, new_value, team_id)
    VALUES ('deal', NEW.id, auth.uid(), 'created', NEW.title, NEW.team_id);
    RETURN NEW;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'stage', OLD.stage::text, NEW.stage::text, NEW.team_id);
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'amount', OLD.amount::text, NEW.amount::text, NEW.team_id);
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'responsible_id', OLD.responsible_id::text, NEW.responsible_id::text, NEW.team_id);
  END IF;
  RETURN NEW;
END $function$;

-- ======================================================================
-- 20260520152653_de8078a6-750b-439c-a3d0-3789c2fc8eb9.sql
-- ======================================================================
ALTER TABLE public.crm_stages ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;

-- ======================================================================
-- 20260520160017_b2356bd3-be28-4b69-9c88-5668a9b727ec.sql
-- ======================================================================

-- 1) Backfill board_id for imported tasks (each team's first board)
UPDATE public.tasks t
SET board_id = (
  SELECT id FROM public.task_boards b
  WHERE b.team_id = t.team_id
  ORDER BY b.position NULLS LAST, b.created_at ASC
  LIMIT 1
)
WHERE t.board_id IS NULL;

-- 2) Ensure a single team-wide "Общий чат" group chat exists, with all team members
CREATE OR REPLACE FUNCTION public.ensure_team_general_chat(_team_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_chat_id uuid;
BEGIN
  SELECT id INTO v_chat_id FROM public.chats
   WHERE team_id = _team_id AND kind = 'group'
     AND entity_id IS NULL AND title = 'Общий чат' LIMIT 1;
  IF v_chat_id IS NULL THEN
    INSERT INTO public.chats (team_id, kind, title)
    VALUES (_team_id, 'group', 'Общий чат') RETURNING id INTO v_chat_id;
  END IF;
  INSERT INTO public.chat_members (team_id, chat_id, user_id)
  SELECT _team_id, v_chat_id, p.id FROM public.profiles p
  WHERE p.team_id = _team_id
  ON CONFLICT (chat_id, user_id) DO NOTHING;
  RETURN v_chat_id;
END $$;

-- Create general chats for all existing teams
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.teams LOOP
    PERFORM public.ensure_team_general_chat(r.id);
  END LOOP;
END $$;

-- 3) Overdue task notifications -> post once into the task's entity chat AND general chat
CREATE OR REPLACE FUNCTION public.notify_overdue_tasks(_team_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_chat_id uuid;
  v_general uuid;
  v_count int := 0;
BEGIN
  v_general := public.ensure_team_general_chat(_team_id);

  FOR r IN
    SELECT t.id, t.title, t.team_id, t.due_date, t.created_by, t.assignee_id
    FROM public.tasks t
    WHERE t.team_id = _team_id
      AND t.due_date IS NOT NULL
      AND t.due_date < now()
      AND t.status NOT IN ('done','cancelled')
  LOOP
    v_chat_id := public.ensure_entity_chat(
      r.team_id, 'task', 'task', r.id,
      COALESCE(r.title,'Задача'),
      ARRAY[r.created_by, r.assignee_id]::uuid[]
    );

    -- skip if we've already posted an overdue notice for this task
    IF EXISTS (
      SELECT 1 FROM public.chat_messages m
      WHERE m.chat_id = v_chat_id
        AND m.kind = 'system'
        AND m.meta->>'event' = 'overdue'
        AND (m.meta->>'entity_id')::uuid = r.id
    ) THEN CONTINUE; END IF;

    PERFORM public.post_system_message(v_chat_id, r.team_id,
      'Задача просрочена: ' || COALESCE(r.title,''),
      jsonb_build_object('event','overdue','entity_type','task','entity_id',r.id,'due_date',r.due_date));

    PERFORM public.post_system_message(v_general, r.team_id,
      'Просрочена задача: ' || COALESCE(r.title,''),
      jsonb_build_object('event','overdue','entity_type','task','entity_id',r.id,'due_date',r.due_date));

    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END $$;

-- ======================================================================
-- 20260520161017_c9b3a53d-cda9-4db0-8a12-55c665ac6aa8.sql
-- ======================================================================
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ======================================================================
-- 20260520161148_8e41142b-8b56-4016-9ae0-5fd136234db9.sql
-- ======================================================================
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

-- ======================================================================
-- 20260520161403_99a8b6ef-de5c-4498-bd0c-690f32af60e6.sql
-- ======================================================================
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

-- ======================================================================
-- 20260521155852_301bba35-3baf-4df5-b841-0711476bc869.sql
-- ======================================================================
ALTER TABLE public.tasks REPLICA IDENTITY FULL;
ALTER TABLE public.task_statuses REPLICA IDENTITY FULL;
ALTER TABLE public.task_boards REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.task_statuses;
ALTER PUBLICATION supabase_realtime ADD TABLE public.task_boards;

-- ======================================================================
-- 20260521160957_07f6e65d-88f1-4e37-b3c1-ed24923e1e73.sql
-- ======================================================================
DELETE FROM public.tasks WHERE title ILIKE 'задача тест%';

-- ======================================================================
-- 20260521161110_bee6d676-3b46-4d04-af46-7d645218f489.sql
-- ======================================================================
UPDATE public.app_settings SET bitrix_sync_minutes = 0, updated_at = now();

-- ======================================================================
-- 20260521165925_9ba01dd6-6d74-4d9e-9c2b-0548114863c1.sql
-- ======================================================================
create index if not exists idx_tasks_board_created_at on public.tasks (board_id, created_at desc);
create index if not exists idx_tasks_board_status_created_at on public.tasks (board_id, status, created_at desc);
create index if not exists idx_tasks_assignee_created_at on public.tasks (assignee_id, created_at desc);
create index if not exists idx_task_statuses_board_position on public.task_statuses (board_id, position);
create index if not exists idx_task_boards_team_position_created_at on public.task_boards (team_id, position, created_at);

create index if not exists idx_leads_pipeline_stage_created_at on public.leads (pipeline_id, stage, created_at desc);
create index if not exists idx_leads_responsible_created_at on public.leads (responsible_id, created_at desc);
create index if not exists idx_deals_pipeline_stage_created_at on public.deals (pipeline_id, stage, created_at desc);
create index if not exists idx_deals_responsible_created_at on public.deals (responsible_id, created_at desc);

create index if not exists idx_crm_pipelines_team_type_position on public.crm_pipelines (team_id, entity_type, position);
create index if not exists idx_crm_stages_pipeline_archived_position on public.crm_stages (pipeline_id, archived, position);

-- ======================================================================
-- 20260522003333_fe074d89-0dd9-4f49-b50b-fd0a31a1bbed.sql
-- ======================================================================
UPDATE public.tasks
SET description = NULLIF(regexp_replace(description, '\[bitrix:activity#\d+\]\s*', '', 'g'), '')
WHERE description LIKE '%[bitrix:activity#%';

-- ======================================================================
-- 20260522004544_dc584a1d-84b7-4f3b-b103-183430709aec.sql
-- ======================================================================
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

-- ======================================================================
-- 20260522010006_95eec574-c3be-48c5-a21e-ce6571af8824.sql
-- ======================================================================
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

-- ======================================================================
-- 20260522020955_8fb59b22-2ad2-4e1f-b342-7323a8aa633a.sql
-- ======================================================================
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

-- ======================================================================
-- 20260522182920_abaca78c-66dc-43ed-b24f-ade6bd4300b6.sql
-- ======================================================================
-- 1) user_roles: запрещаем self-присвоение admin/it и повторные роли
DROP POLICY IF EXISTS "ur self insert when creating team" ON public.user_roles;

CREATE POLICY "ur self insert non-privileged"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND role IN ('lawyer'::app_role, 'assistant'::app_role, 'receptionist'::app_role)
  AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid())
);

-- 2) chat_members: добавлять можно только себя (или админ)
DROP POLICY IF EXISTS "chat_members insert" ON public.chat_members;

CREATE POLICY "chat_members insert self or admin"
ON public.chat_members
FOR INSERT
TO authenticated
WITH CHECK (
  team_id = get_user_team_id(auth.uid())
  AND (user_id = auth.uid() OR is_admin(auth.uid()))
);

-- 3) team_invitations: разрешаем приглашённому видеть свои инвайты
CREATE POLICY "inv read own by email"
ON public.team_invitations
FOR SELECT
TO authenticated
USING (lower(email) = lower(auth.jwt() ->> 'email'));

-- ======================================================================
-- 20260522182936_5ccee230-f4c7-4c0a-97e4-551ac46d5529.sql
-- ======================================================================
REVOKE EXECUTE ON FUNCTION public.list_chats_overview() FROM anon;
REVOKE EXECUTE ON FUNCTION public.mark_all_chats_read() FROM anon;
REVOKE EXECUTE ON FUNCTION public.mark_chat_read(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.join_chat(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_or_create_direct_chat(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.ensure_team_general_chat(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.ensure_entity_chat(uuid, chat_kind, text, uuid, text, uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION public.post_system_message(uuid, uuid, text, jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION public.create_team_for_current_user(text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.ensure_profile_for_current_user() FROM anon;
REVOKE EXECUTE ON FUNCTION public.notify_overdue_tasks(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.seed_default_crm_stages(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_chat_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_admin(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_user_team_id(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.current_team_id() FROM anon;

-- ======================================================================
-- 20260522194700_2e71ef6d-50df-498a-9fc0-9b1bc16dae20.sql
-- ======================================================================

-- Drop scheduler job(s) if any
DO $$
DECLARE r record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR r IN SELECT jobid FROM cron.job WHERE jobname ILIKE 'bitrix%' OR command ILIKE '%bitrix%' LOOP
      PERFORM cron.unschedule(r.jobid);
    END LOOP;
  END IF;
END $$;

-- Drop helper function
DROP FUNCTION IF EXISTS public._bitrix_sync_call(text);

-- Drop Bitrix employees table
DROP TABLE IF EXISTS public.bitrix_employees CASCADE;

-- Drop Bitrix-related columns
ALTER TABLE public.app_settings
  DROP COLUMN IF EXISTS bitrix_sync_minutes,
  DROP COLUMN IF EXISTS bitrix_last_sync_at,
  DROP COLUMN IF EXISTS bitrix_last_sync_tasks,
  DROP COLUMN IF EXISTS bitrix_last_sync_contacts,
  DROP COLUMN IF EXISTS bitrix_last_sync_companies,
  DROP COLUMN IF EXISTS bitrix_last_sync_leads,
  DROP COLUMN IF EXISTS bitrix_last_sync_deals,
  DROP COLUMN IF EXISTS bitrix_sync_secret;

ALTER TABLE public.leads   DROP COLUMN IF EXISTS bitrix_id;
ALTER TABLE public.deals   DROP COLUMN IF EXISTS bitrix_id;
ALTER TABLE public.tasks   DROP COLUMN IF EXISTS bitrix_id;
ALTER TABLE public.clients DROP COLUMN IF EXISTS bitrix_contact_id,
                           DROP COLUMN IF EXISTS bitrix_company_id;

-- ======================================================================
-- 20260524135308_c40ca54c-16ab-43c4-b033-82c35143ebbf.sql
-- ======================================================================
ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.chats REPLICA IDENTITY FULL;
ALTER TABLE public.chat_members REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chats;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_members;

-- ======================================================================
-- 20260524141904_c2736702-16fe-4d1f-9589-887f2b809cc8.sql
-- ======================================================================

-- Fix 1: Restrict storage.objects DELETE/UPDATE on 'attachments' to the owner (uploader) or admins
DROP POLICY IF EXISTS "attach auth delete" ON storage.objects;
DROP POLICY IF EXISTS "attach auth update" ON storage.objects;

CREATE POLICY "attach owner or admin delete" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'attachments'
  AND (owner = auth.uid() OR public.is_admin(auth.uid()))
);

CREATE POLICY "attach owner or admin update" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'attachments'
  AND (owner = auth.uid() OR public.is_admin(auth.uid()))
)
WITH CHECK (
  bucket_id = 'attachments'
  AND (owner = auth.uid() OR public.is_admin(auth.uid()))
);

-- Fix 2: Restrict chat_members self-insert to public group chats only.
-- Joining task/deal/lead/direct chats must go through SECURITY DEFINER RPCs
-- (join_chat, get_or_create_direct_chat, ensure_entity_chat) which bypass RLS.
DROP POLICY IF EXISTS "chat_members insert self or admin" ON public.chat_members;

CREATE POLICY "chat_members insert self for group or admin" ON public.chat_members
FOR INSERT TO authenticated
WITH CHECK (
  team_id = public.get_user_team_id(auth.uid())
  AND (
    public.is_admin(auth.uid())
    OR (
      user_id = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.chats c
        WHERE c.id = chat_members.chat_id
          AND c.kind = 'group'
          AND c.entity_id IS NULL
      )
    )
  )
);

-- ======================================================================
-- 20260527105021_6926b628-f085-4b59-a041-45ab4c4b67d7.sql
-- ======================================================================
CREATE TRIGGER tasks_chat_ins AFTER INSERT ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_chat_handler();
CREATE TRIGGER tasks_chat_upd AFTER UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_chat_handler();
CREATE TRIGGER deals_chat_ins AFTER INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION public.deal_chat_handler();
CREATE TRIGGER deals_chat_upd AFTER UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION public.deal_chat_handler();
CREATE TRIGGER leads_chat_ins AFTER INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION public.lead_chat_handler();
CREATE TRIGGER leads_chat_upd AFTER UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.lead_chat_handler();

-- ======================================================================
-- 20260527105253_659ec589-d50c-45fb-9450-8973c78e9c0d.sql
-- ======================================================================
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
