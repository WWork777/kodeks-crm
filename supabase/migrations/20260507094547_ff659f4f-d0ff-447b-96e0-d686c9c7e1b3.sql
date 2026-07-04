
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
