-- Allow approved clinic admins to change only their own clinic display name through a guarded RPC.
create or replace function public.clinic_update_name(p_clinic text, p_name text)
returns boolean
language plpgsql
security definer
set search_path = public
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
  elsif v_role = 'admin' and v_clinic = p_clinic then
    null;
  else
    raise exception 'Not authorized to update this clinic';
  end if;

  update public.clinics
  set name = trim(p_name)
  where id = p_clinic;

  if not found then
    raise exception 'Clinic not found';
  end if;

  return true;
end;
$function$;

revoke execute on function public.clinic_update_name(text,text) from public, anon;
grant execute on function public.clinic_update_name(text,text) to authenticated;
