-- Per-clinic granular access rights managed by clinic admins and ShamSoft Master.
begin;

create table if not exists public.clinic_user_permissions (
  clinic_id text not null references public.clinics(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  permissions jsonb not null default '{}'::jsonb
    check (jsonb_typeof(permissions) = 'object'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (clinic_id, user_id)
);

create index if not exists clinic_user_permissions_user_idx
  on public.clinic_user_permissions(user_id);

alter table public.clinic_user_permissions enable row level security;
revoke all on public.clinic_user_permissions from public, anon;
grant select, insert, update, delete on public.clinic_user_permissions to authenticated;

drop policy if exists clinic_user_permissions_select on public.clinic_user_permissions;
create policy clinic_user_permissions_select
on public.clinic_user_permissions
for select to authenticated
using (
  user_id = (select auth.uid())
  or (select public.my_role()) = 'master'
  or (
    (select public.my_role()) = 'admin'
    and clinic_id = (select public.my_clinic())
  )
);

drop policy if exists clinic_user_permissions_insert on public.clinic_user_permissions;
create policy clinic_user_permissions_insert
on public.clinic_user_permissions
for insert to authenticated
with check (
  updated_by = (select auth.uid())
  and (
    (select public.my_role()) = 'master'
    or (
      (select public.my_role()) = 'admin'
      and clinic_id = (select public.my_clinic())
      and user_id <> (select auth.uid())
    )
  )
  and exists (
    select 1 from public.profiles p
    where p.id = user_id and p.clinic = clinic_id and p.role <> 'master'
      and ((select public.my_role()) = 'master' or p.role <> 'admin')
  )
);

drop policy if exists clinic_user_permissions_update on public.clinic_user_permissions;
create policy clinic_user_permissions_update
on public.clinic_user_permissions
for update to authenticated
using (
  (select public.my_role()) = 'master'
  or (
    (select public.my_role()) = 'admin'
    and clinic_id = (select public.my_clinic())
    and user_id <> (select auth.uid())
  )
)
with check (
  updated_by = (select auth.uid())
  and (
    (select public.my_role()) = 'master'
    or (
      (select public.my_role()) = 'admin'
      and clinic_id = (select public.my_clinic())
      and user_id <> (select auth.uid())
    )
  )
  and exists (
    select 1 from public.profiles p
    where p.id = user_id and p.clinic = clinic_id and p.role <> 'master'
      and ((select public.my_role()) = 'master' or p.role <> 'admin')
  )
);

drop policy if exists clinic_user_permissions_delete on public.clinic_user_permissions;
create policy clinic_user_permissions_delete
on public.clinic_user_permissions
for delete to authenticated
using (
  (select public.my_role()) = 'master'
  or (
    (select public.my_role()) = 'admin'
    and clinic_id = (select public.my_clinic())
    and user_id <> (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = user_id and p.clinic = clinic_id and p.role not in ('admin','master')
    )
  )
);

commit;
