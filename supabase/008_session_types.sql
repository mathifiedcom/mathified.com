-- Mathified.com 008 (2026-12-10): session types, so every paid option goes through Stripe.
-- Run once in the Supabase SQL editor.
--
-- Three pools of sessions, each used only by its own booking type:
--   '55'    55-minute 1:1   plans, 5-pack, 55-minute single, manual  -> booked as member-session
--   '30'    30-minute 1:1   30-minute single (kind single30)          -> booked as member-session-30
--   'group' group seat      group seat (kind group)                   -> booked as group (seats, 2 to 4)
-- family_balance keeps meaning "55-minute sessions left", so existing pages keep working.
-- family_pools gives every pool.

alter table public.credit_ledger drop constraint if exists credit_ledger_kind_check;
alter table public.credit_ledger add constraint credit_ledger_kind_check check (kind in
  ('plan_monthly','pack5','single','single30','group','booking','cancel_return','manual'));

alter table public.credit_ledger add column if not exists pool text not null default '55';
alter table public.credit_ledger drop constraint if exists credit_ledger_pool_check;
alter table public.credit_ledger add constraint credit_ledger_pool_check check (pool in ('55','30','group'));

-- Purchases name their pool through the kind (Stripe grants and pending credits keep working as is).
create or replace function public.ledger_pool() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.kind = 'single30' then new.pool := '30';
  elsif new.kind = 'group' then new.pool := 'group';
  end if;
  return new;
end;
$$;
drop trigger if exists credit_ledger_pool on public.credit_ledger;
create trigger credit_ledger_pool before insert on public.credit_ledger
  for each row execute function public.ledger_pool();

create or replace view public.family_balance with (security_invoker = on) as
select family_id,
       coalesce(sum(delta) filter (where expires_at is null or expires_at > now()), 0) as credits_left
from public.credit_ledger
where pool = '55'
group by family_id;

create or replace view public.family_pools with (security_invoker = on) as
select family_id, pool,
       coalesce(sum(delta) filter (where expires_at is null or expires_at > now()), 0) as credits_left
from public.credit_ledger
group by family_id, pool;
grant select on public.family_pools to authenticated;

create or replace function public.family_has_paid(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from credit_ledger where family_id = fid and delta > 0
                   and kind in ('plan_monthly','pack5','single','single30','group','manual'))
      or exists (select 1 from bookings where family_id = fid
                   and event_type in ('session-30','session-55','group')
                   and status in ('booked','completed','late_cancel','no_show'));
$$;
revoke execute on function public.family_has_paid(uuid) from public, anon, authenticated;

-- Bookings. Group events use Cal.com seats: every seat in one time shares the Cal.com uid,
-- so a group seat is stored as uid#email.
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
