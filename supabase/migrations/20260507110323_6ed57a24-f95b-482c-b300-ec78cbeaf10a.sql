
CREATE TABLE public.client_communications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL DEFAULT current_team_id(),
  client_id uuid NOT NULL,
  channel text NOT NULL DEFAULT 'note',
  direction text,
  subject text,
  body text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.client_communications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "team read" ON public.client_communications FOR SELECT TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team insert" ON public.client_communications FOR INSERT TO authenticated
  WITH CHECK (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team update" ON public.client_communications FOR UPDATE TO authenticated
  USING (team_id = get_user_team_id(auth.uid())) WITH CHECK (team_id = get_user_team_id(auth.uid()));
CREATE POLICY "team delete" ON public.client_communications FOR DELETE TO authenticated
  USING (team_id = get_user_team_id(auth.uid()));

CREATE INDEX client_communications_client_idx ON public.client_communications(client_id, occurred_at DESC);
