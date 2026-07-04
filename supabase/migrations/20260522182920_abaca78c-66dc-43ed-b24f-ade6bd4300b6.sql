-- 1) user_roles: запрещаем self-присвоение admin/it и повторные роли
DROP POLICY IF EXISTS "ur self insert when creating team" ON public.user_roles;

CREATE POLICY "ur self insert non-privileged"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND role IN ('lawyer'::app_role, 'assistant'::app_role, 'receptionist'::app_role)
  AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid())
);

-- 2) chat_members: добавлять можно только себя (или админ)
DROP POLICY IF EXISTS "chat_members insert" ON public.chat_members;

CREATE POLICY "chat_members insert self or admin"
ON public.chat_members
FOR INSERT
TO authenticated
WITH CHECK (
  team_id = get_user_team_id(auth.uid())
  AND (user_id = auth.uid() OR is_admin(auth.uid()))
);

-- 3) team_invitations: разрешаем приглашённому видеть свои инвайты
CREATE POLICY "inv read own by email"
ON public.team_invitations
FOR SELECT
TO authenticated
USING (lower(email) = lower(auth.jwt() ->> 'email'));
