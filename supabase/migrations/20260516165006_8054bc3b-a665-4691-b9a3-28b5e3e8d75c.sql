ALTER TABLE public.finance_operations
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS paid_at date;

ALTER TABLE public.finance_operations
  DROP CONSTRAINT IF EXISTS finance_operations_status_check;
ALTER TABLE public.finance_operations
  ADD CONSTRAINT finance_operations_status_check CHECK (status IN ('planned','paid'));

UPDATE public.finance_operations SET paid_at = op_date WHERE status = 'paid' AND paid_at IS NULL;

CREATE INDEX IF NOT EXISTS finance_operations_status_idx ON public.finance_operations (team_id, status, op_date);

ALTER TABLE public.finance_operations ALTER COLUMN status SET DEFAULT 'planned';