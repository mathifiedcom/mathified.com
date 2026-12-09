-- When a family agreed to the Terms (18+ or parent/guardian permission).
alter table public.families add column if not exists terms_accepted_at timestamptz;
