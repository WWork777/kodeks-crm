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