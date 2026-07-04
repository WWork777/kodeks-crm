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