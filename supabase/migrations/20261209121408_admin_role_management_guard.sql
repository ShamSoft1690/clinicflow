-- Permit clinic administrators to assign only non-privileged clinic staff roles.
-- Master remains the only role that can create/promote clinic administrators.
create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  r text;
begin
  if auth.uid() is null then
    return new;
  end if;

  select role into r
  from public.profiles
  where id = auth.uid() and status = 'approved';

  new.id := old.id;
  new.email := old.email;

  if r = 'master' then
    null;
  elsif r = 'admin' then
    new.clinic := old.clinic;
    if old.id = auth.uid()
       or old.role in ('master', 'admin')
       or new.role not in ('doctor', 'reception', 'pharmacy') then
      new.role := old.role;
    end if;
  else
    new.role := old.role;
    new.clinic := old.clinic;
  end if;

  if r is null or r not in ('master', 'admin') then
    new.status := old.status;
    new.lic_status := old.lic_status;
    new.lic_note := old.lic_note;
    new.lic_checked_at := old.lic_checked_at;
    new.lic_checked_by := old.lic_checked_by;
  end if;

  if r = 'admin' and old.role in ('master', 'admin') and old.id <> auth.uid() then
    new.status := old.status;
    new.lic_status := old.lic_status;
    new.lic_note := old.lic_note;
    new.lic_checked_at := old.lic_checked_at;
    new.lic_checked_by := old.lic_checked_by;
  end if;

  if new.lic is distinct from old.lic then
    new.lic_status := 'unverified';
    new.lic_note := null;
    new.lic_checked_at := null;
    new.lic_checked_by := null;
  elsif new.lic_status is distinct from old.lic_status then
    new.lic_checked_at := now();
    new.lic_checked_by := auth.uid();
  end if;

  return new;
end;
$function$;
