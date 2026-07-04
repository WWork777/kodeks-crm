
DROP POLICY IF EXISTS "stages admin insert" ON public.crm_stages;
DROP POLICY IF EXISTS "stages admin update" ON public.crm_stages;
DROP POLICY IF EXISTS "stages admin delete" ON public.crm_stages;

CREATE POLICY "stages auth insert" ON public.crm_stages FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "stages auth update" ON public.crm_stages FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY "stages auth delete" ON public.crm_stages FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);
