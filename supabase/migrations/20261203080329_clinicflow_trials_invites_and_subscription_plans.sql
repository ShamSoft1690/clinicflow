alter table public.clinics add column if not exists join_code text;
update public.clinics set join_code=upper(substr(encode(gen_random_bytes(5),'hex'),1,8)) where join_code is null or btrim(join_code)='';
create unique index if not exists clinics_join_code_unique on public.clinics(join_code);

create table if not exists public.clinic_subscriptions (
 id uuid primary key default gen_random_uuid(),
 clinic text not null unique references public.clinics(id) on delete cascade,
 plan text not null default 'trial' check (plan in ('trial','weekly','monthly','free_forever')),
 status text not null default 'trial' check (status in ('trial','active','pending_payment','expired','suspended')),
 starts_at timestamptz not null default now(), ends_at timestamptz, amount numeric(12,2),
 currency text not null default 'PKR', payment_method text, payment_reference text, notes text,
 updated_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table if not exists public.clinic_invites (
 id uuid primary key default gen_random_uuid(),
 clinic text not null references public.clinics(id) on delete cascade,
 token uuid not null unique default gen_random_uuid(),
 role text check (role is null or role in ('admin','doctor','pharmacy','reception')),
 active boolean not null default true, expires_at timestamptz,
 max_uses integer not null default 100, uses integer not null default 0,
 created_by uuid references auth.users(id), created_at timestamptz not null default now()
);

create or replace function public.cf_set_join_code()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.join_code is null or btrim(new.join_code)='' then
  new.join_code:=upper(substr(encode(gen_random_bytes(5),'hex'),1,8));
 end if;
 return new;
end $$;
drop trigger if exists cf_set_join_code_trg on public.clinics;
create trigger cf_set_join_code_trg before insert on public.clinics for each row execute function public.cf_set_join_code();

create or replace function public.cf_create_trial_subscription()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.clinic_subscriptions(clinic,plan,status,starts_at,ends_at,amount,currency)
 values(new.id,'trial','trial',now(),now()+interval '14 days',0,'PKR')
 on conflict(clinic) do nothing;
 return new;
end $$;
drop trigger if exists cf_create_trial_subscription_trg on public.clinics;
create trigger cf_create_trial_subscription_trg after insert on public.clinics for each row execute function public.cf_create_trial_subscription();

insert into public.clinic_subscriptions(clinic,plan,status,starts_at,ends_at,amount,currency)
select c.id,'trial','trial',now(),now()+interval '14 days',0,'PKR' from public.clinics c
where not exists(select 1 from public.clinic_subscriptions s where s.clinic=c.id);

alter table public.clinic_subscriptions enable row level security;
alter table public.clinic_invites enable row level security;
drop policy if exists "master manages subscriptions" on public.clinic_subscriptions;
create policy "master manages subscriptions" on public.clinic_subscriptions for all to authenticated
using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='master'))
with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='master'));
drop policy if exists "clinic admins read own subscription" on public.clinic_subscriptions;
create policy "clinic admins read own subscription" on public.clinic_subscriptions for select to authenticated
using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.clinic=clinic and p.role in ('admin','doctor','pharmacy','reception')));
drop policy if exists "master manages clinic invites" on public.clinic_invites;
create policy "master manages clinic invites" on public.clinic_invites for all to authenticated
using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='master'))
with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='master'));

create or replace function public.resolve_clinic_code(p_code text)
returns table(clinic_id text,clinic_name text,brand text,logo_url text,brand_color text)
language sql stable security definer set search_path=public as $$
 select c.id,coalesce(c.display_name,c.name),c.brand,c.logo_url,c.brand_color
 from public.clinics c where upper(c.join_code)=upper(trim(p_code)) and c.frozen=false limit 1
$$;
revoke all on function public.resolve_clinic_code(text) from public;
grant execute on function public.resolve_clinic_code(text) to anon,authenticated;

create or replace function public.resolve_clinic_invite(p_token uuid)
returns table(clinic_id text,clinic_name text,invite_role text)
language sql stable security definer set search_path=public as $$
 select c.id,coalesce(c.display_name,c.name),i.role from public.clinic_invites i
 join public.clinics c on c.id=i.clinic
 where i.token=p_token and i.active=true and c.frozen=false
 and (i.expires_at is null or i.expires_at>now()) and i.uses<i.max_uses limit 1
$$;
revoke all on function public.resolve_clinic_invite(uuid) from public;
grant execute on function public.resolve_clinic_invite(uuid) to anon,authenticated;

create or replace function public.create_clinic_invite(p_clinic text,p_role text default null)
returns table(token uuid,join_url text)
language plpgsql security definer set search_path=public as $$
declare v_token uuid;
begin
 if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='master') then raise exception 'MASTER_ONLY'; end if;
 if p_role is not null and p_role not in ('admin','doctor','pharmacy','reception') then raise exception 'INVALID_ROLE'; end if;
 if not exists(select 1 from public.clinics where id=p_clinic) then raise exception 'CLINIC_NOT_FOUND'; end if;
 insert into public.clinic_invites(clinic,role,created_by) values(p_clinic,p_role,auth.uid()) returning clinic_invites.token into v_token;
 return query select v_token,'/join/'||v_token::text;
end $$;
revoke all on function public.create_clinic_invite(text,text) from public;
grant execute on function public.create_clinic_invite(text,text) to authenticated;

create or replace function public.consume_clinic_invite(p_token uuid)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 update public.clinic_invites set uses=uses+1 where token=p_token and active=true and uses<max_uses and (expires_at is null or expires_at>now());
 return found;
end $$;
revoke all on function public.consume_clinic_invite(uuid) from public;
grant execute on function public.consume_clinic_invite(uuid) to authenticated;
grant select on public.clinic_subscriptions to authenticated;
grant select on public.clinic_invites to authenticated;
