create or replace function public.clinic_update_logo(p_clinic text, p_logo text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_role text;
  v_clinic text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_logo is not null and (
    length(p_logo) > 2500000
    or p_logo !~ '^data:image/png;base64,[A-Za-z0-9+/=]+$'
  ) then
    raise exception 'Logo must be an optimized PNG under the allowed size';
  end if;

  select role, clinic into v_role, v_clinic
  from public.profiles
  where id = auth.uid() and status = 'approved';

  if v_role is distinct from 'admin'
     or v_clinic is distinct from p_clinic
     or not private.has_clinic_permission(p_clinic,'settings','modify') then
    raise exception 'Only an authorized administrator of this clinic can update its logo';
  end if;

  update public.clinics set logo_url = p_logo where id = p_clinic;
  if not found then raise exception 'Clinic not found'; end if;
  return true;
end;
$function$;

create or replace function public.clinic_update_name(p_clinic text, p_name text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
  v_clinic text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if nullif(trim(p_name), '') is null or length(trim(p_name)) > 120 then
    raise exception 'Clinic name must be 1 to 120 characters';
  end if;

  select role, clinic into v_role, v_clinic
  from public.profiles
  where id = auth.uid() and status = 'approved';

  if v_role = 'master' then
    null;
  elsif v_role = 'admin'
        and v_clinic = p_clinic
        and private.has_clinic_permission(p_clinic,'settings','modify') then
    null;
  else
    raise exception 'Not authorized to update this clinic';
  end if;

  update public.clinics set name = trim(p_name) where id = p_clinic;
  if not found then raise exception 'Clinic not found'; end if;
  return true;
end;
$function$;
