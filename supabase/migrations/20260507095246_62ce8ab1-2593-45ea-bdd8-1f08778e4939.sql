grant execute on function public.get_user_team_id(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.is_admin(uuid) to authenticated;

drop policy if exists "profiles read team" on public.profiles;
create policy "profiles read team"
on public.profiles
for select
to authenticated
using (
  id = auth.uid()
  or team_id = public.get_user_team_id(auth.uid())
);

drop policy if exists "teams read own" on public.teams;
create policy "teams read own"
on public.teams
for select
to authenticated
using (
  id = public.get_user_team_id(auth.uid())
  or created_by = auth.uid()
);

drop policy if exists "teams insert any auth" on public.teams;
create policy "teams insert any auth"
on public.teams
for insert
to authenticated
with check (
  auth.uid() is not null
  and created_by = auth.uid()
);