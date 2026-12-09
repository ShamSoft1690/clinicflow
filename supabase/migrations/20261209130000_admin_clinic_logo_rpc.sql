-- Approved clinic admins may update only the logo of their own clinic.
create or replace function public.clinic_update_logo(p_clinic text, p_logo text)
returns boolean
language plpgsql
security definer
set search_path = ''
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

  select role, clinic
  into v_role, v_clinic
  from public.profiles
  where id = auth.uid() and status = 'approved';

  if v_role is distinct from 'admin' or v_clinic is distinct from p_clinic then
    raise exception 'Only this clinic approved administrator can update its logo';
  end if;

  update public.clinics
  set logo_url = p_logo
  where id = p_clinic;

  if not found then
    raise exception 'Clinic not found';
  end if;

  return true;
end;
$function$;

revoke all on function public.clinic_update_logo(text,text) from public, anon;
grant execute on function public.clinic_update_logo(text,text) to authenticated;
