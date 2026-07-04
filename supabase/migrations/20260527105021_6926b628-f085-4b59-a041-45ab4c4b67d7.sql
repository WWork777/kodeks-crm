CREATE TRIGGER tasks_chat_ins AFTER INSERT ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_chat_handler();
CREATE TRIGGER tasks_chat_upd AFTER UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_chat_handler();
CREATE TRIGGER deals_chat_ins AFTER INSERT ON public.deals FOR EACH ROW EXECUTE FUNCTION public.deal_chat_handler();
CREATE TRIGGER deals_chat_upd AFTER UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION public.deal_chat_handler();
CREATE TRIGGER leads_chat_ins AFTER INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION public.lead_chat_handler();
CREATE TRIGGER leads_chat_upd AFTER UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.lead_chat_handler();