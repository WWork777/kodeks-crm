REVOKE EXECUTE ON FUNCTION public.is_chat_member(uuid, uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.touch_chat_on_message() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.ensure_entity_chat(uuid, public.chat_kind, text, uuid, text, uuid[]) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_or_create_direct_chat(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.mark_chat_read(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.post_system_message(uuid, uuid, text, jsonb) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.task_chat_handler() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.deal_chat_handler() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.lead_chat_handler() FROM anon, public;

GRANT EXECUTE ON FUNCTION public.is_chat_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_entity_chat(uuid, public.chat_kind, text, uuid, text, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_chat(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_chat_read(uuid) TO authenticated;