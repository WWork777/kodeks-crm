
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
