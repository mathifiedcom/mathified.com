-- Mathified.com, Build 4 Part 2 (2026-12-08): Stripe purchases -> credits.
-- Run once in the Supabase SQL editor, after 001_schema.sql.
--
-- The stripe-webhook Edge Function calls public.stripe_grant() for each paid
-- plan invoice or 5-pack checkout. If the buyer has not signed in to
-- My Mathified yet, the credits wait in pending_credits and move to the
-- family automatically on their first Google sign-in with the same email.

create table public.pending_credits (
  id bigint generated always as identity primary key,
  email text not null,                   -- lower-case buyer email from Stripe
  stripe_customer_id text,
  delta integer not null,
  kind text not null,
  minutes integer not null default 55,
  expires_at timestamptz,
  stripe_ref text not null,
  note text,
  created_at timestamptz not null default now(),
  unique (stripe_ref, kind)
);
create index on public.pending_credits (email);

alter table public.pending_credits enable row level security;
create policy pend_admin on public.pending_credits for select to authenticated using (public.is_admin());
grant select on public.pending_credits to authenticated;

-- Called only by the Edge Function (service connection). Safe to call twice
-- for the same Stripe event: the (stripe_ref, kind) unique keys stop doubles.
create or replace function public.stripe_grant(
  p_email text, p_customer text, p_delta integer, p_kind text,
  p_expires timestamptz, p_ref text, p_note text
) returns text
language plpgsql security definer set search_path = public as $$
declare fam uuid;
begin
  if p_customer is not null then
    select id into fam from families where stripe_customer_id = p_customer;
  end if;
  if fam is null and p_email is not null then
    select id into fam from families where lower(email) = lower(p_email) order by created_at limit 1;
    if fam is not null and p_customer is not null then
      update families set stripe_customer_id = p_customer
       where id = fam and stripe_customer_id is null;
    end if;
  end if;

  if fam is null then
    insert into pending_credits (email, stripe_customer_id, delta, kind, expires_at, stripe_ref, note)
    values (lower(coalesce(p_email, '')), p_customer, p_delta, p_kind, p_expires, p_ref, p_note)
    on conflict (stripe_ref, kind) do nothing;
    return 'pending';
  end if;

  insert into credit_ledger (family_id, delta, kind, expires_at, stripe_ref, note)
  values (fam, p_delta, p_kind, p_expires, p_ref, p_note)
  on conflict (stripe_ref, kind) where stripe_ref is not null do nothing;
  return 'granted';
end;
$$;
revoke all on function public.stripe_grant(text, text, integer, text, timestamptz, text, text) from public, anon, authenticated;

-- First Google sign-in: create the family row, then move any credits bought
-- earlier with the same email.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare cust text;
begin
  insert into public.families (id, email, parent_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name')
  on conflict (id) do nothing;

  select stripe_customer_id into cust from public.pending_credits
   where email = lower(new.email) and stripe_customer_id is not null
   order by created_at desc limit 1;
  if cust is not null and not exists (select 1 from public.families where stripe_customer_id = cust) then
    update public.families set stripe_customer_id = cust where id = new.id;
  end if;

  with moved as (
    delete from public.pending_credits where email = lower(new.email) returning *
  )
  insert into public.credit_ledger (family_id, delta, kind, minutes, expires_at, stripe_ref, note)
  select new.id, delta, kind, minutes, expires_at, stripe_ref, note from moved
  on conflict (stripe_ref, kind) where stripe_ref is not null do nothing;

  return new;
end;
$$;
