ALTER TABLE public.tasks REPLICA IDENTITY FULL;
ALTER TABLE public.task_statuses REPLICA IDENTITY FULL;
ALTER TABLE public.task_boards REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.task_statuses;
ALTER PUBLICATION supabase_realtime ADD TABLE public.task_boards;