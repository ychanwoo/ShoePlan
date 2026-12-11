alter table public.user_profile
  add column if not exists running_mix jsonb;
