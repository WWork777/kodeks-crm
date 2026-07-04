
-- 1) Invoice transaction type (income/expense)
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS transaction_type text NOT NULL DEFAULT 'income';

-- 2) Custom fields for clients
CREATE TABLE IF NOT EXISTS public.client_custom_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  field_key text NOT NULL,
  field_value text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.client_custom_fields ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ccf read" ON public.client_custom_fields FOR SELECT TO authenticated USING (true);
CREATE POLICY "ccf insert" ON public.client_custom_fields FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "ccf update" ON public.client_custom_fields FOR UPDATE TO authenticated USING ((created_by = auth.uid()) OR is_admin(auth.uid()));
CREATE POLICY "ccf delete" ON public.client_custom_fields FOR DELETE TO authenticated USING ((created_by = auth.uid()) OR is_admin(auth.uid()));

-- 3) Staff invitations
CREATE TABLE IF NOT EXISTS public.staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  role app_role NOT NULL DEFAULT 'lawyer',
  invited_by uuid,
  accepted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "inv admin all" ON public.staff_invitations FOR ALL TO authenticated
  USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));

-- 4) Update handle_new_user to apply pending invitation role
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  user_count INT;
  invited_role app_role;
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)));

  SELECT role INTO invited_role FROM public.staff_invitations
    WHERE lower(email) = lower(NEW.email) AND accepted = false LIMIT 1;

  IF invited_role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, invited_role);
    UPDATE public.staff_invitations SET accepted = true WHERE lower(email) = lower(NEW.email);
  ELSE
    SELECT COUNT(*) INTO user_count FROM auth.users;
    IF user_count = 1 THEN
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
    ELSE
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'lawyer');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 5) Allow admins to delete profiles (already covered by ALL policy on profiles admin manage)
-- Add delete policy on user_roles is also covered by admin manage ALL.
