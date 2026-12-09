-- Mathified.com, Build 4 Part 3 (2026-12-08): Cal.com bookings -> credits.
-- Run once in the Supabase SQL editor, after 002_stripe_credits.sql.
--
-- The cal-webhook Edge Function calls public.cal_booking() for every
-- Cal.com booking created, rescheduled or cancelled.
--   member-session (hidden, free, for plan/pack holders): booking uses 1 credit;
--     cancelling 24+ hours before start gives it back; later = late_cancel, kept.
--   assessment, session-30, session-55, group: paid or free in Cal.com, so the
--     booking is recorded for Grace but no credit moves.
-- A member-session booked with 0 credits is still recorded (balance goes
-- negative) and flagged in the note so Grace can follow up.

create unique index credit_ledger_cal_once on public.credit_ledger (cal_ref, kind) where cal_ref is not null;

alter table public.bookings add column attendee_email text;
alter table public.bookings add column note text;

create or replace function public.cal_booking(
  p_trigger text, p_uid text, p_old_uid text, p_type text,
  p_start timestamptz, p_email text
) returns text
language plpgsql security definer set search_path = public as $$
declare
  fam uuid;
  bal integer;
  b bookings%rowtype;
  flag text;
begin
  select id into fam from families where lower(email) = lower(p_email) order by created_at limit 1;

  if p_trigger = 'BOOKING_CREATED' then
    if exists (select 1 from bookings where cal_uid = p_uid) then return 'duplicate'; end if;
    if p_type = 'member-session' then
      select coalesce(credits_left, 0) into bal from family_balance where family_id = fam;
      if fam is null then flag := 'NO ACCOUNT: booked member session without My Mathified sign-in';
      elsif coalesce(bal, 0) < 1 then flag := 'NO CREDITS: booked member session with 0 sessions left';
      end if;
    end if;
    insert into bookings (family_id, cal_uid, event_type, starts_at, attendee_email, note)
    values (fam, p_uid, p_type, p_start, lower(p_email), flag);
    if p_type = 'member-session' and fam is not null then
      insert into credit_ledger (family_id, delta, kind, cal_ref, note)
      values (fam, -1, 'booking', p_uid, 'Booked ' || to_char(p_start at time zone 'America/Los_Angeles', 'Mon DD HH12:MI AM') || ' PT')
      on conflict (cal_ref, kind) where cal_ref is not null do nothing;
    end if;
    return coalesce(flag, 'booked');
  end if;

  if p_trigger = 'BOOKING_RESCHEDULED' then
    -- Same credit, new time. Move the booking and its ledger row to the new uid.
    update bookings set cal_uid = p_uid, starts_at = p_start
     where cal_uid = p_old_uid;
    if not found then
      return public.cal_booking('BOOKING_CREATED', p_uid, null, p_type, p_start, p_email);
    end if;
    update credit_ledger set cal_ref = p_uid where cal_ref = p_old_uid;
    return 'rescheduled';
  end if;

  if p_trigger = 'BOOKING_CANCELLED' then
    select * into b from bookings where cal_uid = p_uid;
    if not found or b.status <> 'booked' then return 'ignored'; end if;
    if b.starts_at - now() >= interval '24 hours' then
      update bookings set status = 'cancelled' where id = b.id;
      if b.event_type = 'member-session' and b.family_id is not null then
        insert into credit_ledger (family_id, delta, kind, cal_ref, note)
        values (b.family_id, 1, 'cancel_return', p_uid, 'Cancelled 24+ hours ahead, session returned')
        on conflict (cal_ref, kind) where cal_ref is not null do nothing;
      end if;
      return 'cancelled';
    else
      update bookings set status = 'late_cancel' where id = b.id;
      return 'late_cancel';
    end if;
  end if;

  return 'ignored';
end;
$$;
revoke all on function public.cal_booking(text, text, text, text, timestamptz, text) from public, anon, authenticated;
