create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  clinic text not null references public.clinics(id) on delete cascade,
  platform text not null default 'android' check (platform in ('android','ios','web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon;
grant select, insert, update, delete on public.push_devices to authenticated;
create policy "push device owner manages own token"
on public.push_devices for all to authenticated
using (user_id = (select auth.uid()) and clinic = (select public.my_clinic()))
with check (user_id = (select auth.uid()) and clinic = (select public.my_clinic()));
create policy "clinic admins and master can view push devices"
on public.push_devices for select to authenticated
using ((select public.my_role()) = 'master' or ((select public.my_role()) = 'admin' and clinic = (select public.my_clinic())));
