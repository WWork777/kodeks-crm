UPDATE public.tasks
SET description = NULLIF(regexp_replace(description, '\[bitrix:activity#\d+\]\s*', '', 'g'), '')
WHERE description LIKE '%[bitrix:activity#%';