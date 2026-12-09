-- Mathified.com database, Build 4 (2026-12-08). Run once in Supabase SQL editor.
-- Families sign in with Google (Supabase Auth). One family row per auth user.

create table public.families (
  id uuid primary key references auth.users(id) on delete cascade,
  parent_name text,
  email text not null,
  phone text,
  stripe_customer_id text unique,
  created_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  grade text,
  google_email text,                     -- used for the Google Classroom invite
  classroom_status text not null default 'none'
    check (classroom_status in ('none','invited','joined','error')),
  created_at timestamptz not null default now()
);

-- Every credit added or used. Balance = sum(delta) of rows not yet expired.
create table public.credit_ledger (
  id bigint generated always as identity primary key,
  family_id uuid not null references public.families(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  delta integer not null,                -- +N bought, -1 booked, +1 returned
  kind text not null check (kind in
    ('plan_monthly','pack5','single','group','booking','cancel_return','manual')),
  minutes integer not null default 55,
  expires_at timestamptz,                -- plan: end of billing month; pack: per Grace
  stripe_ref text,                       -- invoice / checkout session id
  cal_ref text,                          -- Cal.com booking uid
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index on public.credit_ledger (family_id);
create unique index credit_ledger_stripe_once on public.credit_ledger (stripe_ref, kind) where stripe_ref is not null;

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families(id) on delete set null,
  student_id uuid references public.students(id) on delete set null,
  cal_uid text unique not null,
  event_type text not null,              -- assessment, session-30, session-55, group, member-session
  starts_at timestamptz not null,
  status text not null default 'booked'
    check (status in ('booked','completed','cancelled','late_cancel','no_show')),
  created_at timestamptz not null default now()
);
create index on public.bookings (family_id, starts_at);

-- Grace (and Tyne) get admin rights by adding their auth user id here.
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Credits left per family (only unexpired rows count).
create or replace view public.family_balance with (security_invoker = on) as
select family_id,
       coalesce(sum(delta) filter (where expires_at is null or expires_at > now()), 0) as credits_left
from public.credit_ledger
group by family_id;

-- New Google sign-in -> family row.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.families (id, email, parent_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name')
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Row Level Security: families see their own data, admins see everything.
alter table public.families enable row level security;
alter table public.students enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.bookings enable row level security;
alter table public.admins enable row level security;

create policy fam_select on public.families for select to authenticated using (id = auth.uid() or public.is_admin());
create policy fam_update on public.families for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy fam_admin on public.families for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy stu_own on public.students for all to authenticated
  using (family_id = auth.uid() or public.is_admin())
  with check (family_id = auth.uid() or public.is_admin());

create policy led_select on public.credit_ledger for select to authenticated using (family_id = auth.uid() or public.is_admin());
create policy led_admin on public.credit_ledger for insert to authenticated with check (public.is_admin());

create policy book_select on public.bookings for select to authenticated using (family_id = auth.uid() or public.is_admin());
create policy book_admin on public.bookings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy adm_self on public.admins for select to authenticated using (user_id = auth.uid());

-- Auto-grant is off, so grant API access explicitly (RLS still applies).
grant select, update on public.families to authenticated;
grant select, insert, update, delete on public.students to authenticated;
grant select, insert on public.credit_ledger to authenticated;
grant select, update on public.bookings to authenticated;
grant select on public.admins to authenticated;
grant select on public.family_balance to authenticated;
grant execute on function public.is_admin() to authenticated;
