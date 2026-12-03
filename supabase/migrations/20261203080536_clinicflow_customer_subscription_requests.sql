create or replace function public.request_clinic_subscription(p_plan text)
returns table(plan text,status text,ends_at timestamptz)
language plpgsql security definer set search_path=public as $$
declare v_clinic text; v_role text;
begin
 select clinic,role into v_clinic,v_role from public.profiles where id=auth.uid();
 if v_clinic is null or v_role<>'admin' then raise exception 'CLINIC_ADMIN_ONLY'; end if;
 if p_plan not in ('weekly','monthly','free_forever') then raise exception 'INVALID_PLAN'; end if;
 if p_plan='free_forever' then
  update public.clinic_subscriptions set plan='free_forever',status='active',starts_at=now(),ends_at=null,amount=0,updated_at=now() where clinic=v_clinic;
 else
  update public.clinic_subscriptions set plan=p_plan,status='pending_payment',starts_at=now(),ends_at=null,updated_at=now() where clinic=v_clinic;
 end if;
 return query select s.plan,s.status,s.ends_at from public.clinic_subscriptions s where s.clinic=v_clinic;
end $$;
revoke all on function public.request_clinic_subscription(text) from public;
grant execute on function public.request_clinic_subscription(text) to authenticated;
