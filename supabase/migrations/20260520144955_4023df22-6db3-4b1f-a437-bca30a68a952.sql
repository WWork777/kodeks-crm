CREATE OR REPLACE FUNCTION public.log_lead_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, new_value, team_id)
    VALUES ('lead', NEW.id, auth.uid(), 'created', NEW.name, NEW.team_id);
    RETURN NEW;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'stage', OLD.stage::text, NEW.stage::text, NEW.team_id);
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'amount', OLD.amount::text, NEW.amount::text, NEW.team_id);
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('lead', NEW.id, auth.uid(), 'updated', 'responsible_id', OLD.responsible_id::text, NEW.responsible_id::text, NEW.team_id);
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.log_deal_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, new_value, team_id)
    VALUES ('deal', NEW.id, auth.uid(), 'created', NEW.title, NEW.team_id);
    RETURN NEW;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'stage', OLD.stage::text, NEW.stage::text, NEW.team_id);
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'amount', OLD.amount::text, NEW.amount::text, NEW.team_id);
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    INSERT INTO public.crm_history(entity_type, entity_id, actor_id, action, field, old_value, new_value, team_id)
    VALUES ('deal', NEW.id, auth.uid(), 'updated', 'responsible_id', OLD.responsible_id::text, NEW.responsible_id::text, NEW.team_id);
  END IF;
  RETURN NEW;
END $function$;