create or replace function public.cf_create_trial_subscription()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.clinic_subscriptions(clinic,plan,status,starts_at,ends_at,trial_started_at,amount,currency)
 values(new.id,'trial','trial',now(),null,null,0,'PKR')
 on conflict(clinic) do nothing;
 return new;
end $$;