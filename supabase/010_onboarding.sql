-- Mathified.com 010 (2026-12-10): first-session prep.
-- "Show me the math" Classroom assignment, its turn-in state, and the one-time welcome email.
-- Run once in the Supabase SQL editor after 009.

alter table public.classes
  add column if not exists start_work_id text,      -- Classroom courseWork id of the upload assignment
  add column if not exists start_work_link text;    -- its Classroom web link

alter table public.students
  add column if not exists work_state text not null default 'none'
    check (work_state in ('none','assigned','turned_in','returned')),
  add column if not exists work_turned_in_at timestamptz,
  add column if not exists welcome_sent_at timestamptz;
