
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
