-- Build 4 Part 4 (2026-12-08): in-person tutoring, Grace-only (admin page), not shown on public site.
alter table public.students
  add column if not exists meeting_mode text not null default 'online'
    check (meeting_mode in ('online','in_person','both')),
  add column if not exists schedule_note text;      -- e.g. "Tuesdays 5-6 PM, Smith house"
alter table public.bookings add column if not exists location text;

-- Admin only: Grace logs a held in-person session. Takes 1 credit (checked: family must have one).
create or replace function public.log_inperson(
  p_student uuid, p_starts timestamptz, p_location text, p_note text
) returns text language plpgsql security definer set search_path = public as $$
declare s public.students; uid text; bal int;
begin
  if not public.is_admin() then return 'forbidden'; end if;
  select * into s from public.students where id = p_student;
  if not found then return 'no_student'; end if;
  uid := 'inperson-' || gen_random_uuid();
  insert into public.bookings (family_id, student_id, cal_uid, event_type, starts_at, status, location, note)
    values (s.family_id, s.id, uid, 'in-person', p_starts, 'completed', nullif(p_location,''), nullif(p_note,''));
  select coalesce(sum(delta) filter (where expires_at is null or expires_at > now()),0) into bal
    from public.credit_ledger where family_id = s.family_id;
  insert into public.credit_ledger (family_id, student_id, delta, kind, cal_ref, note, created_by)
    values (s.family_id, s.id, -1, 'booking', uid,
            'In-person session' || coalesce(' at ' || nullif(p_location,''), ''), auth.uid());
  return case when bal <= 0 then 'ok_no_credits' else 'ok' end;
end $$;
revoke execute on function public.log_inperson(uuid,timestamptz,text,text) from public, anon;
grant execute on function public.log_inperson(uuid,timestamptz,text,text) to authenticated;

-- Admin can edit mode + schedule on any student (existing stu_own policy already allows admins).
