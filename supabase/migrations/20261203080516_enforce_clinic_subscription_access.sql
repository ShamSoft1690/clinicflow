create or replace function public.clinic_has_access(p_clinic text)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.clinic_subscriptions s where s.clinic=p_clinic and (
  (s.plan='trial' and s.status='trial' and s.ends_at>now()) or
  (s.plan='free_forever' and s.status='active') or
  (s.plan in ('weekly','monthly') and s.status='active' and (s.ends_at is null or s.ends_at>now()))
 ))
$$;
revoke all on function public.clinic_has_access(text) from public;
grant execute on function public.clinic_has_access(text) to anon,authenticated;

drop policy if exists rec_admin on public.records;
create policy rec_admin on public.records for all to authenticated
using(my_role()='admin' and clinic=my_clinic() and public.clinic_has_access(clinic))
with check(my_role()='admin' and clinic=my_clinic() and public.clinic_has_access(clinic));
drop policy if exists rec_doc_appts on public.records;
create policy rec_doc_appts on public.records for all to authenticated
using(my_role()='doctor' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind='appts' and data->>'did'=('d'||auth.uid()::text))
with check(my_role()='doctor' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind='appts' and data->>'did'=('d'||auth.uid()::text));
drop policy if exists rec_doc_pts on public.records;
create policy rec_doc_pts on public.records for select to authenticated
using(my_role()='doctor' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind='pts' and doc_has_pt(id));
drop policy if exists rec_doc_r on public.records;
create policy rec_doc_r on public.records for select to authenticated
using(my_role()='doctor' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind in ('cfg','docs'));
drop policy if exists rec_pharm_all on public.records;
create policy rec_pharm_all on public.records for all to authenticated
using(my_role()='pharmacy' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg'))
with check(my_role()='pharmacy' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind in ('ph_item','ph_batch','ph_sup','ph_txn','ph_iss','ph_cfg'));
drop policy if exists rec_pharm_cfg on public.records;
create policy rec_pharm_cfg on public.records for select to authenticated
using(my_role()='pharmacy' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind='cfg');
drop policy if exists rec_recep_r on public.records;
create policy rec_recep_r on public.records for select to authenticated
using(my_role()='reception' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind in ('cfg','docs'));
drop policy if exists rec_recep_rw on public.records;
create policy rec_recep_rw on public.records for all to authenticated
using(my_role()='reception' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind in ('pts','appts','msgs','meta'))
with check(my_role()='reception' and clinic=my_clinic() and public.clinic_has_access(clinic) and kind in ('pts','appts','msgs','meta'));
