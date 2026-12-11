alter table public.user_profile
  add column if not exists mileage_checkpoint jsonb;
