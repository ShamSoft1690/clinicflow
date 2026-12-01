drop policy if exists "push device owner manages own token" on public.push_devices;
create policy "push device owner manages own token"
on public.push_devices for all to authenticated
using (user_id = (select auth.uid()) and (clinic = (select public.my_clinic()) or (select public.my_role()) = 'master'))
with check (user_id = (select auth.uid()) and (clinic = (select public.my_clinic()) or (select public.my_role()) = 'master'));
