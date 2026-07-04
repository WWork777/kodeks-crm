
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
