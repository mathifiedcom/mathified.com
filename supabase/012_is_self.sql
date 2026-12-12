-- 012: "This student is me" is the only thing that marks a student independent.
-- Run 2026-12-12 (Mathified Claude account, Supabase connector). Kept here for the record.
alter table public.students add column if not exists is_self boolean not null default false;
update public.students s set is_self = true
  from public.families f
  where f.id = s.family_id and s.google_email is not null and f.email is not null
    and lower(s.google_email) = lower(f.email) and s.is_self = false;
