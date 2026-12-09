-- Student phone number (optional). Parent name and phone already live on public.families.
alter table public.students add column if not exists phone text;
