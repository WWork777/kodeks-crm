
-- Drop scheduler job(s) if any
DO $$
DECLARE r record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR r IN SELECT jobid FROM cron.job WHERE jobname ILIKE 'bitrix%' OR command ILIKE '%bitrix%' LOOP
      PERFORM cron.unschedule(r.jobid);
    END LOOP;
  END IF;
END $$;

-- Drop helper function
DROP FUNCTION IF EXISTS public._bitrix_sync_call(text);

-- Drop Bitrix employees table
DROP TABLE IF EXISTS public.bitrix_employees CASCADE;

-- Drop Bitrix-related columns
ALTER TABLE public.app_settings
  DROP COLUMN IF EXISTS bitrix_sync_minutes,
  DROP COLUMN IF EXISTS bitrix_last_sync_at,
  DROP COLUMN IF EXISTS bitrix_last_sync_tasks,
  DROP COLUMN IF EXISTS bitrix_last_sync_contacts,
  DROP COLUMN IF EXISTS bitrix_last_sync_companies,
  DROP COLUMN IF EXISTS bitrix_last_sync_leads,
  DROP COLUMN IF EXISTS bitrix_last_sync_deals,
  DROP COLUMN IF EXISTS bitrix_sync_secret;

ALTER TABLE public.leads   DROP COLUMN IF EXISTS bitrix_id;
ALTER TABLE public.deals   DROP COLUMN IF EXISTS bitrix_id;
ALTER TABLE public.tasks   DROP COLUMN IF EXISTS bitrix_id;
ALTER TABLE public.clients DROP COLUMN IF EXISTS bitrix_contact_id,
                           DROP COLUMN IF EXISTS bitrix_company_id;
