ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS case_number text,
  ADD COLUMN IF NOT EXISTS court_name text,
  ADD COLUMN IF NOT EXISTS court_url text,
  ADD COLUMN IF NOT EXISTS plaintiff text,
  ADD COLUMN IF NOT EXISTS defendant text;