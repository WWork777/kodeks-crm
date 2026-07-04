ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS judge text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS instances jsonb NOT NULL DEFAULT '{}'::jsonb;