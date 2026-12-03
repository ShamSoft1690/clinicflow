drop policy if exists "clinic admins read own subscription" on public.clinic_subscriptions;
create policy "clinic admins read own subscription" on public.clinic_subscriptions for select to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.clinic=clinic_subscriptions.clinic and p.role in ('admin','doctor','pharmacy','reception')));
