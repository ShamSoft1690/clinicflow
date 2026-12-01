-- Restricted Google OAuth pending-profile completion for ClinicFlow.
-- Intended for controlled rollout: QA first, production only after review.

create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare r text;
begin
 if auth.uid() is null then return new; end if;

 if current_setting('clinicflow.qa_bootstrap',true)='1'
    and old.id=auth.uid() and old.status='pending' and new.id=old.id
    and new.role='master' and new.status='approved'
    and not exists(select 1 from public.profiles where role='master') then
   return new;
 end if;

 if current_setting('clinicflow.google_profile_completion',true)='1'
    and auth.jwt()->>'provider'='google'
    and old.id=auth.uid() and old.status='pending'
    and new.id=old.id and new.status='pending'
    and new.role in ('doctor','reception','pharmacy')
    and new.clinic is not null
    and exists(select 1 from public.clinics c where c.id=new.clinic and not c.frozen) then
   return new;
 end if;

 select role into r from public.profiles where id=auth.uid() and status='approved';
 new.id:=old.id; new.email:=old.email;
 if r is distinct from 'master' then new.role:=old.role; new.clinic:=old.clinic; end if;
 if r is null or r not in ('master','admin') then
   new.status:=old.status; new.lic_status:=old.lic_status; new.lic_note:=old.lic_note;
   new.lic_checked_at:=old.lic_checked_at; new.lic_checked_by:=old.lic_checked_by;
 end if;
 if r='admin' and old.role in ('master','admin') and old.id<>auth.uid() then
   new.status:=old.status; new.lic_status:=old.lic_status; new.lic_note:=old.lic_note;
   new.lic_checked_at:=old.lic_checked_at; new.lic_checked_by:=old.lic_checked_by;
 end if;
 if new.lic is distinct from old.lic then
   new.lic_status:='unverified'; new.lic_note:=null; new.lic_checked_at:=null; new.lic_checked_by:=null;
 elsif new.lic_status is distinct from old.lic_status then
   new.lic_checked_at:=now(); new.lic_checked_by:=auth.uid();
 end if;
 return new;
end
$function$;

create or replace function public.google_complete_profile(
 p_clinic text, p_first text, p_mid text, p_last text, p_phone text,
 p_role text, p_dept text, p_lic text
) returns boolean
language plpgsql
security definer
set search_path to 'public','auth'
as $function$
declare u uuid:=auth.uid(); v_provider text;
begin
 if u is null then raise exception 'Authentication required'; end if;
 select coalesce(raw_app_meta_data->>'provider','') into v_provider from auth.users where id=u;
 if v_provider <> 'google' then raise exception 'Google sign-in required'; end if;
 if p_role not in ('doctor','reception','pharmacy') then raise exception 'Invalid role'; end if;
 if nullif(trim(p_first),'') is null or nullif(trim(p_last),'') is null or nullif(trim(p_phone),'') is null then
   raise exception 'Required profile details missing';
 end if;
 if p_role <> 'reception' and (nullif(trim(p_dept),'') is null or nullif(trim(p_lic),'') is null) then
   raise exception 'Department and license are required';
 end if;
 if not exists(select 1 from public.clinics c where c.id=p_clinic and not c.frozen) then
   raise exception 'Clinic not found or paused';
 end if;
 if not exists(select 1 from public.profiles p where p.id=u and p.status='pending') then
   raise exception 'Only pending profiles can be completed';
 end if;
 perform set_config('clinicflow.google_profile_completion','1',true);
 update public.profiles
 set first=trim(p_first), mid=coalesce(trim(p_mid),''), last=trim(p_last), phone=trim(p_phone),
     clinic=p_clinic, role=p_role,
     dept=case when p_role='reception' then 'Reception' when p_role='pharmacy' then 'Pharmacy' else trim(p_dept) end,
     lic=case when p_role='reception' then 'N/A' else trim(p_lic) end,
     status='pending'
 where id=u and status='pending';
 if not found then raise exception 'Profile update failed'; end if;
 return true;
end
$function$;

revoke execute on function public.google_complete_profile(text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.google_complete_profile(text,text,text,text,text,text,text,text) to authenticated;
