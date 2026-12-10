-- Mathified.com 009 (2026-12-10): group seats booked with the student's Google email map to the parent's family.
-- Run once in the Supabase SQL editor after 008.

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
  pl text := case p_type when 'member-session' then '55' when 'member-session-30' then '30'
                         when 'group' then 'group' else null end;
  em text := lower(coalesce(p_email, ''));
  k text := case when p_type = 'group' then p_uid || '#' || lower(coalesce(p_email, '')) else p_uid end;
  label text := case p_type when 'member-session-30' then '30-minute session'
                            when 'group' then 'group seat' else 'session' end;
begin
  select id into fam from families where lower(email) = em order by created_at limit 1;
  -- Group seats are booked in the student's own email: find the family through the student.
  if fam is null and em <> '' then
    select family_id into fam from students where lower(google_email) = em order by created_at limit 1;
  end if;

  if p_trigger = 'BOOKING_CREATED' then
    if exists (select 1 from bookings where cal_uid = k) then return 'duplicate'; end if;
    if pl is not null then
      select coalesce(credits_left, 0) into bal from family_pools where family_id = fam and pool = pl;
      if fam is null then flag := 'NO ACCOUNT: booked ' || label || ' without My Mathified sign-in';
      elsif coalesce(bal, 0) < 1 then flag := 'NO CREDITS: booked ' || label || ' with 0 left';
      end if;
    end if;
    insert into bookings (family_id, cal_uid, event_type, starts_at, attendee_email, note)
    values (fam, k, p_type, p_start, em, flag);
    if pl is not null and fam is not null then
      insert into credit_ledger (family_id, delta, kind, pool, cal_ref, note)
      values (fam, -1, 'booking', pl, k, 'Booked ' || label || ' ' ||
              to_char(p_start at time zone 'America/Los_Angeles', 'Mon DD HH12:MI AM') || ' PT')
      on conflict (cal_ref, kind) where cal_ref is not null do nothing;
    end if;
    return coalesce(flag, 'booked');
  end if;

  if p_trigger = 'BOOKING_RESCHEDULED' then
    -- Same credit, new time. Move the booking and its ledger row to the new uid.
    update bookings set cal_uid = k, starts_at = p_start
     where cal_uid in (p_old_uid, p_old_uid || '#' || em);
    if not found then
      return public.cal_booking('BOOKING_CREATED', p_uid, null, p_type, p_start, p_email);
    end if;
    update credit_ledger set cal_ref = k where cal_ref in (p_old_uid, p_old_uid || '#' || em);
    return 'rescheduled';
  end if;

  if p_trigger = 'BOOKING_CANCELLED' then
    select * into b from bookings where cal_uid = p_uid;
    if not found then select * into b from bookings where cal_uid = p_uid || '#' || em; end if;
    if not found or b.status <> 'booked' then return 'ignored'; end if;
    pl := case b.event_type when 'member-session' then '55' when 'member-session-30' then '30'
                            when 'group' then 'group' else null end;
    if b.starts_at - now() >= interval '24 hours' then
      update bookings set status = 'cancelled' where id = b.id;
      if pl is not null and b.family_id is not null then
        insert into credit_ledger (family_id, delta, kind, pool, cal_ref, note)
        values (b.family_id, 1, 'cancel_return', pl, b.cal_uid, 'Cancelled 24+ hours ahead, session returned')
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
