-- Mathified.com 011 (2026-12-11): Grace's messages to families and students.
-- Session updates (3 boxes -> email to the account holder), quick emails to the account holder,
-- and posts to the student's private Google Classroom. Every one is logged here.
-- "Note needed": a past session with no session update yet (bookings.note_done_at is null).

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families(id) on delete set null,
  student_id uuid references public.students(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  kind text not null check (kind in ('session_update','email_parent','classroom_post')),
  covered text, win text, practice text,
  subject text, body text not null,
  sent_to text[] not null default '{}',
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists messages_student on public.messages (student_id, created_at desc);
alter table public.messages enable row level security;
drop policy if exists msg_admin_read on public.messages;
create policy msg_admin_read on public.messages for select
  using (exists (select 1 from public.admins a where a.user_id = auth.uid()));

alter table public.bookings add column if not exists note_done_at timestamptz;
