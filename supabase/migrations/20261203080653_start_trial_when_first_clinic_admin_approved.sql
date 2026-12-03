alter table public.clinic_subscriptions add column if not exists trial_started_at timestamptz;
update public.clinic_subscriptions set trial_started_at=coalesce(trial_started_at,starts_at),ends_at=coalesce(ends_at,starts_at+interval '14 days') where plan='trial' and status='trial';
create or replace function public.cf_start_trial_on_first_admin()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.role='admin' and new.status='approved' and new.clinic is not null then
  update public.clinic_subscriptions set trial_started_at=now(),starts_at=now(),ends_at=now()+interval '14 days',updated_at=now()
  where clinic=new.clinic and plan='trial' and status='trial' and trial_started_at is null;
 end if;
 return new;
end $$;
drop trigger if exists cf_start_trial_on_first_admin_trg on public.profiles;
create trigger cf_start_trial_on_first_admin_trg after insert or update of status,role,clinic on public.profiles for each row execute function public.cf_start_trial_on_first_admin();