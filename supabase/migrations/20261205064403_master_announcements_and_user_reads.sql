begin;

create table if not exists public.master_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 140),
  body text not null check (length(trim(body)) between 1 and 2000),
  link text not null default '/',
  image_url text,
  target_roles text[] not null default array['admin','reception','doctor','pharmacy']::text[],
  status text not null default 'published' check (status in ('draft','published','archived')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  push_sent integer not null default 0,
  push_error text,
  constraint master_announcement_link_internal check (link like '/%'),
  constraint master_announcement_roles_valid check (target_roles <@ array['admin','reception','doctor','pharmacy']::text[])
);
create index if not exists master_announcements_active_idx on public.master_announcements(status, starts_at desc, expires_at);
create table if not exists public.master_announcement_reads (
  announcement_id uuid not null references public.master_announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id,user_id)
);
alter table public.master_announcements enable row level security;
alter table public.master_announcement_reads enable row level security;
revoke all on public.master_announcements from public, anon;
grant select on public.master_announcements to authenticated;
drop policy if exists "approved users read active targeted master announcements" on public.master_announcements;
create policy "approved users read active targeted master announcements" on public.master_announcements for select to authenticated
using ((select public.my_role()) = 'master' or (
 status='published' and starts_at<=now() and (expires_at is null or expires_at>now())
 and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='approved' and p.role=any(master_announcements.target_roles))
));
revoke all on public.master_announcement_reads from public, anon;
grant select, insert, update on public.master_announcement_reads to authenticated;
drop policy if exists "users read own announcement receipts" on public.master_announcement_reads;
create policy "users read own announcement receipts" on public.master_announcement_reads for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "users create own announcement receipts" on public.master_announcement_reads;
create policy "users create own announcement receipts" on public.master_announcement_reads for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists "users update own announcement receipts" on public.master_announcement_reads;
create policy "users update own announcement receipts" on public.master_announcement_reads for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
