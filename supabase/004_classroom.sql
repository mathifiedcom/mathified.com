-- Mathified.com Build 4 Part 4 (2026-12-08): Google Classroom classes + private Meet rooms.
-- Run once in Supabase SQL editor.
-- Every student gets their own PRIVATE class (minors). Grace can also make shared classes
-- (siblings tutored together, groups) and add any students to them.

alter table public.students
  add column if not exists meet_link text,           -- permanent private Meet room ("Join my session")
  add column if not exists meet_event_id text,       -- weekly event on grace@'s calendar
  add column if not exists classroom_error text;

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  course_id text unique not null,                    -- Google Classroom course id
  name text not null,
  kind text not null default 'private' check (kind in ('private','shared')),
  link text,                                         -- Classroom web link
  created_at timestamptz not null default now()
);

create table if not exists public.class_members (
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited','joined','error')),
  note text,
  created_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

alter table public.classes enable row level security;
alter table public.class_members enable row level security;

-- Families see their own students' classes; admins see all. Only the Edge Function writes.
create policy cls_select on public.classes for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.class_members m join public.students s on s.id = m.student_id
    where m.class_id = classes.id and s.family_id = auth.uid()));
create policy clm_select on public.class_members for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.students s where s.id = class_members.student_id and s.family_id = auth.uid()));

grant select on public.classes, public.class_members to authenticated;

-- Has this family paid for anything? (plan, pack, manual credit, or a paid Cal.com booking)
create or replace function public.family_has_paid(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from credit_ledger where family_id = fid and delta > 0
                   and kind in ('plan_monthly','pack5','single','group','manual'))
      or exists (select 1 from bookings where family_id = fid
                   and event_type in ('session-30','session-55','group')
                   and status in ('booked','completed','late_cancel','no_show'));
$$;
revoke execute on function public.family_has_paid(uuid) from public, anon, authenticated;
