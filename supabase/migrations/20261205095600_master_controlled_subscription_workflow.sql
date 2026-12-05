-- Phase 1: enforce Master-controlled subscription lifecycle.
-- Clinic Admins may submit requests and read their own subscription; only
-- ShamSoft Master may approve/reject requests or change subscription state.
-- This migration is prepared on a feature branch and is NOT applied to production.

begin;

-- Requests are kept separate from the live subscription so a pending request
-- can never downgrade, replace, or activate the clinic's current plan.
create table if not exists public.clinic_subscription_requests (
  id uuid primary key default gen_random_uuid(),
  clinic text not null references public.clinics(id) on delete cascade,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  plan text not null check (plan in ('weekly','monthly')),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by uuid references public.profiles(id) on delete set null,
  notes text
);

create index if not exists clinic_subscription_requests_clinic_created_idx
  on public.clinic_subscription_requests (clinic, created_at desc);
create index if not exists clinic_subscription_requests_status_created_idx
  on public.clinic_subscription_requests (status, created_at desc);
create index if not exists clinic_subscription_requests_requested_by_idx
  on public.clinic_subscription_requests (requested_by);
create index if not exists clinic_subscription_requests_processed_by_idx
  on public.clinic_subscription_requests (processed_by);

alter table public.clinic_subscription_requests enable row level security;

drop policy if exists "clinic admins read own subscription requests" on public.clinic_subscription_requests;
drop policy if exists "master reads all subscription requests" on public.clinic_subscription_requests;
drop policy if exists "admins and master read subscription requests" on public.clinic_subscription_requests;
create policy "admins and master read subscription requests"
  on public.clinic_subscription_requests
  for select to authenticated
  using (
    (select public.my_role()) = 'master'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.clinic = clinic_subscription_requests.clinic
        and p.role = 'admin'
        and p.status = 'approved'
    )
  );

revoke all on public.clinic_subscription_requests from public, anon, authenticated;
grant select on public.clinic_subscription_requests to authenticated;

-- Remove direct table mutation paths. All subscription changes go through
-- the Master-checked RPC below; SELECT remains available under existing RLS.
revoke all on public.clinic_subscriptions from public, anon;
revoke insert, update, delete, truncate, references, trigger
  on public.clinic_subscriptions from authenticated;
grant select on public.clinic_subscriptions to authenticated;

-- Keep one read policy for Admin-own-clinic and Master-wide access. All writes
-- are intentionally routed through the Master-guarded SECURITY DEFINER RPC.
drop policy if exists "master manages subscriptions" on public.clinic_subscriptions;
drop policy if exists "clinic admins read own subscription" on public.clinic_subscriptions;
drop policy if exists "admins and master read subscriptions" on public.clinic_subscriptions;
create policy "admins and master read subscriptions"
  on public.clinic_subscriptions
  for select to authenticated
  using (
    (select public.my_role()) = 'master'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.clinic = clinic_subscriptions.clinic
        and p.role = 'admin'
        and p.status = 'approved'
    )
  );

-- Replace the legacy function without changing its result shape for callers.
-- It now only creates a pending request and never changes the live plan.
create or replace function public.request_clinic_subscription(p_plan text)
returns table(plan text, status text, ends_at timestamptz)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_clinic text;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'CLINIC_ADMIN_ONLY';
  end if;

  if p_plan not in ('weekly','monthly') then
    raise exception 'INVALID_PLAN';
  end if;

  select p.clinic into v_clinic
  from public.profiles p
  where p.id = auth.uid()
    and p.status = 'approved'
    and p.role = 'admin';

  if v_clinic is null then
    raise exception 'CLINIC_ADMIN_ONLY';
  end if;

  insert into public.clinic_subscription_requests
    (clinic, requested_by, plan, status)
  values
    (v_clinic, auth.uid(), p_plan, 'pending');

  return query select p_plan, 'pending_payment'::text, null::timestamptz;
end;
$function$;

revoke all on function public.request_clinic_subscription(text) from public, anon;
grant execute on function public.request_clinic_subscription(text) to authenticated;

-- Single Master-only entry point for request decisions and subscription
-- lifecycle management. No Clinic Admin can invoke a privileged operation.
create or replace function public.master_manage_clinic_subscription(
  p_action text,
  p_clinic text default null,
  p_request_id uuid default null,
  p_plan text default null,
  p_days integer default null,
  p_amount numeric default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_req public.clinic_subscription_requests%rowtype;
  v_clinic text;
  v_plan text;
  v_days integer;
  v_ends_at timestamptz;
  v_status text;
begin
  if public.my_role() is distinct from 'master' then
    raise exception 'MASTER_ONLY';
  end if;

  if p_action is null or p_action not in ('approve_request','reject_request','activate','change','renew','suspend') then
    raise exception 'INVALID_ACTION';
  end if;

  if p_action in ('approve_request','reject_request') then
    if p_request_id is null then
      raise exception 'REQUEST_ID_REQUIRED';
    end if;

    select * into v_req
    from public.clinic_subscription_requests
    where id = p_request_id
    for update;

    if not found then
      raise exception 'REQUEST_NOT_FOUND';
    end if;
    if v_req.status <> 'pending' then
      raise exception 'REQUEST_ALREADY_PROCESSED';
    end if;

    if p_action = 'reject_request' then
      update public.clinic_subscription_requests
      set status = 'rejected',
          processed_at = now(),
          processed_by = auth.uid(),
          notes = coalesce(p_notes, notes)
      where id = v_req.id;

      insert into public.audit_log(clinic, actor, action, detail)
      values (v_req.clinic, auth.uid(), 'subscription_request_rejected',
              jsonb_build_object('request_id', v_req.id, 'plan', v_req.plan, 'notes', p_notes));

      return jsonb_build_object('ok', true, 'request_id', v_req.id, 'status', 'rejected');
    end if;

    v_clinic := v_req.clinic;
    v_plan := v_req.plan;
  else
    if p_clinic is null then
      raise exception 'CLINIC_REQUIRED';
    end if;
    v_clinic := p_clinic;
    v_plan := p_plan;
  end if;

  if p_action <> 'suspend' then
    if v_plan not in ('trial','weekly','monthly','free_forever') then
      raise exception 'INVALID_PLAN';
    end if;
    if p_action in ('activate','change','renew') and p_plan is null then
      raise exception 'PLAN_REQUIRED';
    end if;
    v_days := coalesce(p_days,
      case v_plan when 'weekly' then 7 when 'monthly' then 30 when 'trial' then 14 else null end);
    if v_plan <> 'free_forever' and (v_days is null or v_days < 1 or v_days > 3660) then
      raise exception 'INVALID_DURATION';
    end if;
    v_ends_at := case when v_plan = 'free_forever' then null else now() + make_interval(days => v_days) end;

    insert into public.clinic_subscriptions
      (clinic, plan, status, starts_at, ends_at, amount, updated_at)
    values
      (v_clinic, v_plan, 'active', now(), v_ends_at, coalesce(p_amount, 0), now())
    on conflict (clinic) do update
      set plan = excluded.plan,
          status = 'active',
          starts_at = excluded.starts_at,
          ends_at = excluded.ends_at,
          amount = coalesce(p_amount, public.clinic_subscriptions.amount),
          notes = coalesce(p_notes, public.clinic_subscriptions.notes),
          updated_at = now();

    if p_action = 'approve_request' then
      update public.clinic_subscription_requests
      set status = 'approved',
          processed_at = now(),
          processed_by = auth.uid(),
          notes = coalesce(p_notes, notes)
      where id = v_req.id;
    end if;

    v_status := 'active';
  else
    update public.clinic_subscriptions
    set status = 'suspended',
        notes = coalesce(p_notes, notes),
        updated_at = now()
    where clinic = v_clinic;

    if not found then
      raise exception 'SUBSCRIPTION_NOT_FOUND';
    end if;
    v_status := 'suspended';
  end if;

  insert into public.audit_log(clinic, actor, action, detail)
  values (
    v_clinic,
    auth.uid(),
    'subscription_' || p_action,
    jsonb_build_object(
      'request_id', p_request_id,
      'plan', v_plan,
      'status', v_status,
      'days', v_days,
      'amount', p_amount,
      'notes', p_notes
    )
  );

  return jsonb_build_object(
    'ok', true,
    'clinic', v_clinic,
    'request_id', p_request_id,
    'plan', v_plan,
    'status', v_status,
    'ends_at', v_ends_at
  );
end;
$function$;

revoke all on function public.master_manage_clinic_subscription(text,text,uuid,text,integer,numeric,text) from public, anon;
grant execute on function public.master_manage_clinic_subscription(text,text,uuid,text,integer,numeric,text) to authenticated;

commit;
