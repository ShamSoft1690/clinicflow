begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.has_clinic_permission(
  p_clinic text,
  p_module text,
  p_action text
)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_permissions jsonb;
  v_value text;
begin
  if auth.uid() is null then
    return false;
  end if;

  v_role := public.my_role();
  if v_role = 'master' then
    return true;
  end if;

  if p_clinic is null or p_clinic is distinct from public.my_clinic() then
    return false;
  end if;

  if v_role not in ('admin', 'doctor', 'reception', 'pharmacy') then
    return false;
  end if;

  select permissions into v_permissions
  from public.clinic_user_permissions
  where clinic_id = p_clinic and user_id = auth.uid();

  if found then
    v_value := v_permissions #>> array[p_module, p_action];
    return coalesce(v_value = 'true', false);
  end if;

  if v_role = 'admin' then
    return true;
  elsif v_role = 'doctor' then
    return (p_module = 'patients' and p_action = 'view')
        or (p_module = 'appointments' and p_action in ('view','create','modify'))
        or (p_module = 'doctors' and p_action = 'view')
        or (p_module = 'notifications' and p_action = 'view')
        or (p_module = 'settings' and p_action = 'view');
  elsif v_role = 'reception' then
    return (p_module in ('patients','appointments','reception') and p_action in ('view','create','modify'))
        or (p_module = 'doctors' and p_action = 'view')
        or (p_module = 'notifications' and p_action = 'view')
        or (p_module = 'settings' and p_action = 'view');
  elsif v_role = 'pharmacy' then
    return (p_module = 'pharmacy' and p_action in ('view','create','modify','delete'))
        or (p_module = 'patients' and p_action = 'view')
        or (p_module = 'doctors' and p_action = 'view')
        or (p_module = 'notifications' and p_action = 'view')
        or (p_module = 'settings' and p_action = 'view');
  end if;

  return false;
end;
$function$;

revoke all on function private.has_clinic_permission(text,text,text) from public, anon;
grant execute on function private.has_clinic_permission(text,text,text) to authenticated;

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
    and private.has_clinic_permission(clinic_id,'users','view')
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
      and private.has_clinic_permission(clinic_id,'users','modify')
    )
  )
  and exists (
    select 1 from public.profiles p
    where p.id = user_id
      and p.clinic = clinic_id
      and p.role <> 'master'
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
    and private.has_clinic_permission(clinic_id,'users','modify')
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
      and private.has_clinic_permission(clinic_id,'users','modify')
    )
  )
  and exists (
    select 1 from public.profiles p
    where p.id = user_id
      and p.clinic = clinic_id
      and p.role <> 'master'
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
    and private.has_clinic_permission(clinic_id,'users','modify')
    and exists (
      select 1 from public.profiles p
      where p.id = user_id
        and p.clinic = clinic_id
        and p.role not in ('admin','master')
    )
  )
);

drop policy if exists prof_sel on public.profiles;
create policy prof_sel
on public.profiles
for select to authenticated
using (
  id = (select auth.uid())
  or (select public.my_role()) = 'master'
  or (
    (select public.my_role()) = 'admin'
    and clinic = (select public.my_clinic())
    and private.has_clinic_permission(clinic,'users','view')
  )
  or (
    status = 'approved'
    and role = 'doctor'
    and clinic = (select public.my_clinic())
    and private.has_clinic_permission(clinic,'doctors','view')
  )
);

drop policy if exists prof_upd on public.profiles;
create policy prof_upd
on public.profiles
for update to authenticated
using (
  id = (select auth.uid())
  or (select public.my_role()) = 'master'
  or (
    (select public.my_role()) = 'admin'
    and clinic = (select public.my_clinic())
    and private.has_clinic_permission(clinic,'users','modify')
  )
)
with check (
  id = (select auth.uid())
  or (select public.my_role()) = 'master'
  or (
    (select public.my_role()) = 'admin'
    and clinic = (select public.my_clinic())
    and private.has_clinic_permission(clinic,'users','modify')
  )
);

drop policy if exists audit_sel on public.audit_log;
create policy audit_sel
on public.audit_log
for select to authenticated
using (
  (select public.my_role()) = 'master'
  or (
    (select public.my_role()) = 'admin'
    and clinic = (select public.my_clinic())
    and private.has_clinic_permission(clinic,'settings','view')
  )
);

drop policy if exists "clinic admins and master can view push devices" on public.push_devices;
create policy "clinic admins and master can view push devices"
on public.push_devices
for select to authenticated
using (
  (select public.my_role()) = 'master'
  or (
    (select public.my_role()) = 'admin'
    and clinic = (select public.my_clinic())
    and private.has_clinic_permission(clinic,'notifications','view')
  )
);

drop policy if exists "admins and master read subscription requests" on public.clinic_subscription_requests;
create policy "admins and master read subscription requests"
on public.clinic_subscription_requests
for select to authenticated
using (
  (select public.my_role()) = 'master'
  or (
    clinic = (select public.my_clinic())
    and (select public.my_role()) = 'admin'
    and private.has_clinic_permission(clinic,'settings','view')
  )
);

drop policy if exists "admins and master read subscriptions" on public.clinic_subscriptions;
create policy "admins and master read subscriptions"
on public.clinic_subscriptions
for select to authenticated
using (
  (select public.my_role()) = 'master'
  or (
    clinic = (select public.my_clinic())
    and (select public.my_role()) = 'admin'
    and private.has_clinic_permission(clinic,'settings','view')
  )
);

drop policy if exists rec_admin on public.records;
create policy rec_admin_select on public.records
for select to authenticated
using (
  (select public.my_role()) = 'admin'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and private.has_clinic_permission(clinic,
    case
      when kind = 'pts' then 'patients'
      when kind = 'appts' then 'appointments'
      when kind = 'docs' then 'doctors'
      when kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg') then 'pharmacy'
      when kind = 'msgs' then 'patients'
      when kind = 'meta' then 'reception'
      else 'settings'
    end, 'view')
);
create policy rec_admin_insert on public.records
for insert to authenticated
with check (
  (select public.my_role()) = 'admin'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and private.has_clinic_permission(clinic,
    case
      when kind = 'pts' then 'patients'
      when kind = 'appts' then 'appointments'
      when kind = 'docs' then 'doctors'
      when kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg') then 'pharmacy'
      when kind = 'msgs' then 'patients'
      when kind = 'meta' then 'reception'
      else 'settings'
    end, 'create')
);
create policy rec_admin_update on public.records
for update to authenticated
using (
  (select public.my_role()) = 'admin'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and private.has_clinic_permission(clinic,
    case
      when kind = 'pts' then 'patients'
      when kind = 'appts' then 'appointments'
      when kind = 'docs' then 'doctors'
      when kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg') then 'pharmacy'
      when kind = 'msgs' then 'patients'
      when kind = 'meta' then 'reception'
      else 'settings'
    end, 'modify')
)
with check (
  (select public.my_role()) = 'admin'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and private.has_clinic_permission(clinic,
    case
      when kind = 'pts' then 'patients'
      when kind = 'appts' then 'appointments'
      when kind = 'docs' then 'doctors'
      when kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg') then 'pharmacy'
      when kind = 'msgs' then 'patients'
      when kind = 'meta' then 'reception'
      else 'settings'
    end, 'modify')
);
create policy rec_admin_delete on public.records
for delete to authenticated
using (
  (select public.my_role()) = 'admin'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and private.has_clinic_permission(clinic,
    case
      when kind = 'pts' then 'patients'
      when kind = 'appts' then 'appointments'
      when kind = 'docs' then 'doctors'
      when kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg') then 'pharmacy'
      when kind = 'msgs' then 'patients'
      when kind = 'meta' then 'reception'
      else 'settings'
    end, 'delete')
);

drop policy if exists rec_doc_appts on public.records;
create policy rec_doc_appts_select on public.records
for select to authenticated
using (
  (select public.my_role()) = 'doctor'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind = 'appts'
  and data ->> 'did' = 'd' || (select auth.uid())::text
  and private.has_clinic_permission(clinic,'appointments','view')
);
create policy rec_doc_appts_insert on public.records
for insert to authenticated
with check (
  (select public.my_role()) = 'doctor'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind = 'appts'
  and data ->> 'did' = 'd' || (select auth.uid())::text
  and private.has_clinic_permission(clinic,'appointments','create')
);
create policy rec_doc_appts_update on public.records
for update to authenticated
using (
  (select public.my_role()) = 'doctor'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind = 'appts'
  and data ->> 'did' = 'd' || (select auth.uid())::text
  and private.has_clinic_permission(clinic,'appointments','modify')
)
with check (
  (select public.my_role()) = 'doctor'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind = 'appts'
  and data ->> 'did' = 'd' || (select auth.uid())::text
  and private.has_clinic_permission(clinic,'appointments','modify')
);
create policy rec_doc_appts_delete on public.records
for delete to authenticated
using (
  (select public.my_role()) = 'doctor'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind = 'appts'
  and data ->> 'did' = 'd' || (select auth.uid())::text
  and private.has_clinic_permission(clinic,'appointments','delete')
);

drop policy if exists rec_doc_pts on public.records;
create policy rec_doc_pts
on public.records
for select to authenticated
using (
  (select public.my_role()) = 'doctor'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind = 'pts'
  and doc_has_pt(id)
  and private.has_clinic_permission(clinic,'patients','view')
);

drop policy if exists rec_doc_r on public.records;
create policy rec_doc_r
on public.records
for select to authenticated
using (
  (select public.my_role()) = 'doctor'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('cfg','docs')
  and private.has_clinic_permission(clinic,
    case when kind = 'docs' then 'doctors' else 'settings' end, 'view')
);

drop policy if exists rec_pharm_all on public.records;
create policy rec_pharm_select on public.records
for select to authenticated
using (
  (select public.my_role()) = 'pharmacy'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg')
  and private.has_clinic_permission(clinic,'pharmacy','view')
);
create policy rec_pharm_insert on public.records
for insert to authenticated
with check (
  (select public.my_role()) = 'pharmacy'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg')
  and private.has_clinic_permission(clinic,'pharmacy','create')
);
create policy rec_pharm_update on public.records
for update to authenticated
using (
  (select public.my_role()) = 'pharmacy'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg')
  and private.has_clinic_permission(clinic,'pharmacy','modify')
)
with check (
  (select public.my_role()) = 'pharmacy'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg')
  and private.has_clinic_permission(clinic,'pharmacy','modify')
);
create policy rec_pharm_delete on public.records
for delete to authenticated
using (
  (select public.my_role()) = 'pharmacy'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg')
  and private.has_clinic_permission(clinic,'pharmacy','delete')
);

drop policy if exists rec_pharm_cfg on public.records;
create policy rec_pharm_cfg
on public.records
for select to authenticated
using (
  (select public.my_role()) = 'pharmacy'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind = 'cfg'
  and private.has_clinic_permission(clinic,'settings','view')
);

drop policy if exists rec_recep_r on public.records;
create policy rec_recep_r
on public.records
for select to authenticated
using (
  (select public.my_role()) = 'reception'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('cfg','docs')
  and private.has_clinic_permission(clinic,
    case when kind = 'docs' then 'doctors' else 'settings' end, 'view')
);

drop policy if exists rec_recep_rw on public.records;
create policy rec_recep_select on public.records
for select to authenticated
using (
  (select public.my_role()) = 'reception'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('pts','appts','msgs','meta')
  and private.has_clinic_permission(clinic,
    case when kind = 'pts' then 'patients'
         when kind = 'appts' then 'appointments'
         when kind = 'msgs' then 'patients'
         else 'reception' end, 'view')
);
create policy rec_recep_insert on public.records
for insert to authenticated
with check (
  (select public.my_role()) = 'reception'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('pts','appts','msgs','meta')
  and private.has_clinic_permission(clinic,
    case when kind = 'pts' then 'patients'
         when kind = 'appts' then 'appointments'
         when kind = 'msgs' then 'patients'
         else 'reception' end, 'create')
);
create policy rec_recep_update on public.records
for update to authenticated
using (
  (select public.my_role()) = 'reception'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('pts','appts','msgs','meta')
  and private.has_clinic_permission(clinic,
    case when kind = 'pts' then 'patients'
         when kind = 'appts' then 'appointments'
         when kind = 'msgs' then 'patients'
         else 'reception' end, 'modify')
)
with check (
  (select public.my_role()) = 'reception'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('pts','appts','msgs','meta')
  and private.has_clinic_permission(clinic,
    case when kind = 'pts' then 'patients'
         when kind = 'appts' then 'appointments'
         when kind = 'msgs' then 'patients'
         else 'reception' end, 'modify')
);
create policy rec_recep_delete on public.records
for delete to authenticated
using (
  (select public.my_role()) = 'reception'
  and clinic = (select public.my_clinic())
  and clinic_has_access(clinic)
  and kind in ('pts','appts','msgs','meta')
  and private.has_clinic_permission(clinic,
    case when kind = 'pts' then 'patients'
         when kind = 'appts' then 'appointments'
         when kind = 'msgs' then 'patients'
         else 'reception' end, 'delete')
);

commit;
