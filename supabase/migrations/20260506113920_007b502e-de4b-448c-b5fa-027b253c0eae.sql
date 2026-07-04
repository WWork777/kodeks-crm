DROP POLICY IF EXISTS "leads update" ON public.leads;
DROP POLICY IF EXISTS "deals update" ON public.deals;
CREATE POLICY "leads update" ON public.leads FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "deals update" ON public.deals FOR UPDATE TO authenticated USING (true) WITH CHECK (true);