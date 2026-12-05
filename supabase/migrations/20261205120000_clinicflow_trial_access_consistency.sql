-- Keep Master-activated 14-day trials usable by clinic staff.
-- The Master subscription RPC stores a trial as status='active'; legacy
-- trial creation may still use status='trial'. Both are valid until ends_at.
create or replace function public.clinic_has_access(p_clinic text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.clinic_subscriptions s
    where s.clinic = p_clinic
      and (
        (s.plan = 'trial' and s.status in ('trial','active') and s.ends_at > now())
        or (s.plan = 'free_forever' and s.status = 'active')
        or (s.plan in ('weekly','monthly') and s.status = 'active' and (s.ends_at is null or s.ends_at > now()))
      )
  );
$$;

revoke all on function public.clinic_has_access(text) from public;
grant execute on function public.clinic_has_access(text) to anon, authenticated;
