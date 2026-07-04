
-- Fix 1: Restrict storage.objects DELETE/UPDATE on 'attachments' to the owner (uploader) or admins
DROP POLICY IF EXISTS "attach auth delete" ON storage.objects;
DROP POLICY IF EXISTS "attach auth update" ON storage.objects;

CREATE POLICY "attach owner or admin delete" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'attachments'
  AND (owner = auth.uid() OR public.is_admin(auth.uid()))
);

CREATE POLICY "attach owner or admin update" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'attachments'
  AND (owner = auth.uid() OR public.is_admin(auth.uid()))
)
WITH CHECK (
  bucket_id = 'attachments'
  AND (owner = auth.uid() OR public.is_admin(auth.uid()))
);

-- Fix 2: Restrict chat_members self-insert to public group chats only.
-- Joining task/deal/lead/direct chats must go through SECURITY DEFINER RPCs
-- (join_chat, get_or_create_direct_chat, ensure_entity_chat) which bypass RLS.
DROP POLICY IF EXISTS "chat_members insert self or admin" ON public.chat_members;

CREATE POLICY "chat_members insert self for group or admin" ON public.chat_members
FOR INSERT TO authenticated
WITH CHECK (
  team_id = public.get_user_team_id(auth.uid())
  AND (
    public.is_admin(auth.uid())
    OR (
      user_id = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.chats c
        WHERE c.id = chat_members.chat_id
          AND c.kind = 'group'
          AND c.entity_id IS NULL
      )
    )
  )
);
