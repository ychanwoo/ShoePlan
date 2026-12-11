begin;

alter table public.user_profile
  add column active_shoe_id uuid,
  add column shoe_nickname text,
  add column shoe_mileage_reference_at timestamp without time zone;

create table public.user_shoes (
  id uuid primary key default gen_random_uuid(),
  oauth_id text not null references public.user_profile (oauth_id) on delete cascade,
  shoe_brand text,
  shoe_model text not null check (btrim(shoe_model) <> ''),
  nickname text check (char_length(nickname) between 1 and 32),
  shoe_age text,
  running_distance text,
  running_distance_custom text,
  running_type text,
  running_mix jsonb,
  is_running boolean,
  accumulated_distance integer,
  mileage_checkpoint jsonb,
  mileage_reference_at timestamp without time zone,
  created_at timestamptz not null default now(),
  unique (oauth_id, id)
);

alter table public.user_shoes enable row level security;
revoke all on public.user_shoes from public, anon, authenticated;
grant select, insert, update on public.user_shoes to service_role;

alter table public.user_profile add constraint user_profile_active_shoe_owner
  foreign key (oauth_id, active_shoe_id) references public.user_shoes (oauth_id, id);

with migrated as (
  insert into public.user_shoes (
    oauth_id, shoe_brand, shoe_model, shoe_age, running_distance, running_distance_custom,
    running_type, running_mix, is_running, accumulated_distance, mileage_checkpoint, mileage_reference_at
  )
  select oauth_id, shoe_brand, shoe_model, shoe_age, running_distance, running_distance_custom,
    running_type, running_mix, is_running, accumulated_distance, mileage_checkpoint, coalesce(updated_at, created_at)
  from public.user_profile
  where nullif(btrim(shoe_model), '') is not null
  returning id, oauth_id, mileage_reference_at
)
update public.user_profile as profile
set active_shoe_id = migrated.id, shoe_mileage_reference_at = migrated.mileage_reference_at
from migrated where profile.oauth_id = migrated.oauth_id;

-- Existing web and mobile APIs operate on the selected shoe through user_profile.
create function public.sync_selected_user_shoe()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_shoe_id uuid;
begin
  if nullif(btrim(new.shoe_model), '') is null then
    return null;
  end if;

  if new.active_shoe_id is null then
    insert into public.user_shoes (
      oauth_id, shoe_brand, shoe_model, nickname, shoe_age, running_distance, running_distance_custom,
      running_type, running_mix, is_running, accumulated_distance, mileage_checkpoint, mileage_reference_at
    ) values (
      new.oauth_id, new.shoe_brand, new.shoe_model, new.shoe_nickname, new.shoe_age, new.running_distance,
      new.running_distance_custom, new.running_type, new.running_mix, new.is_running, new.accumulated_distance,
      new.mileage_checkpoint, coalesce(new.shoe_mileage_reference_at, new.updated_at, new.created_at)
    ) returning id into new_shoe_id;

    update public.user_profile
    set active_shoe_id = new_shoe_id,
        shoe_mileage_reference_at = coalesce(new.shoe_mileage_reference_at, new.updated_at, new.created_at)
    where oauth_id = new.oauth_id;
  elsif tg_op = 'UPDATE' and old.active_shoe_id = new.active_shoe_id then
    update public.user_shoes
    set shoe_brand = new.shoe_brand, shoe_model = new.shoe_model, nickname = new.shoe_nickname,
        shoe_age = new.shoe_age, running_distance = new.running_distance,
        running_distance_custom = new.running_distance_custom, running_type = new.running_type,
        running_mix = new.running_mix, is_running = new.is_running,
        accumulated_distance = new.accumulated_distance, mileage_checkpoint = new.mileage_checkpoint,
        mileage_reference_at = new.shoe_mileage_reference_at
    where id = new.active_shoe_id and oauth_id = new.oauth_id;
  end if;

  return null;
end;
$$;

revoke all on function public.sync_selected_user_shoe() from public, anon, authenticated;

create trigger sync_selected_user_shoe
after insert or update of active_shoe_id, shoe_brand, shoe_model, shoe_nickname, shoe_age, running_distance,
  running_distance_custom, running_type, running_mix, is_running, accumulated_distance,
  mileage_checkpoint, shoe_mileage_reference_at
on public.user_profile
for each row execute function public.sync_selected_user_shoe();

create function public.select_user_shoe(p_owner text, p_shoe_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected public.user_shoes%rowtype;
begin
  perform 1 from public.user_profile where oauth_id = p_owner for update;
  select * into selected from public.user_shoes where id = p_shoe_id and oauth_id = p_owner;
  if not found then
    return false;
  end if;

  update public.user_profile
  set active_shoe_id = selected.id, shoe_brand = selected.shoe_brand, shoe_model = selected.shoe_model,
      shoe_nickname = selected.nickname, shoe_age = selected.shoe_age, running_distance = selected.running_distance,
      running_distance_custom = selected.running_distance_custom, running_type = selected.running_type,
      running_mix = selected.running_mix, is_running = selected.is_running,
      accumulated_distance = selected.accumulated_distance, mileage_checkpoint = selected.mileage_checkpoint,
      shoe_mileage_reference_at = selected.mileage_reference_at,
      updated_at = greatest(clock_timestamp() at time zone 'UTC', updated_at + interval '1 millisecond')
  where oauth_id = p_owner and active_shoe_id is distinct from selected.id;
  return true;
end;
$$;

create function public.add_user_shoe(
  p_owner text, p_shoe_id uuid, p_shoe jsonb,
  p_expected_active_shoe uuid default null, p_expected_updated_at timestamp without time zone default null,
  p_height integer default null, p_weight integer default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  profile public.user_profile%rowtype;
  inserted uuid;
begin
  insert into public.user_profile (oauth_id) values (p_owner) on conflict (oauth_id) do nothing;
  select * into profile from public.user_profile where oauth_id = p_owner for update;

  -- A retry can return the original pair without selecting it again.
  if exists (select 1 from public.user_shoes where id = p_shoe_id and oauth_id = p_owner) then
    return p_shoe_id;
  end if;
  if p_expected_active_shoe is not null and
     (profile.active_shoe_id is distinct from p_expected_active_shoe or profile.updated_at is distinct from p_expected_updated_at) then
    return null;
  end if;

  insert into public.user_shoes (
    id, oauth_id, shoe_brand, shoe_model, nickname, shoe_age, running_distance, running_distance_custom,
    running_type, running_mix, is_running, accumulated_distance, mileage_checkpoint
  ) values (
    p_shoe_id, p_owner, p_shoe ->> 'shoe_brand', p_shoe ->> 'shoe_model', p_shoe ->> 'nickname',
    p_shoe ->> 'shoe_age', p_shoe ->> 'running_distance', p_shoe ->> 'running_distance_custom',
    p_shoe ->> 'running_type', p_shoe -> 'running_mix', true,
    (p_shoe ->> 'accumulated_distance')::integer, p_shoe -> 'mileage_checkpoint'
  ) on conflict (id) do nothing returning id into inserted;

  if inserted is null then
    return null;
  end if;
  perform public.select_user_shoe(p_owner, inserted);
  if p_height is not null and p_weight is not null then
    update public.user_profile set height = p_height, weight = p_weight where oauth_id = p_owner;
  end if;
  return inserted;
end;
$$;

revoke all on function public.select_user_shoe(text, uuid) from public, anon, authenticated;
revoke all on function public.add_user_shoe(text, uuid, jsonb, uuid, timestamp without time zone, integer, integer) from public, anon, authenticated;
grant execute on function public.select_user_shoe(text, uuid) to service_role;
grant execute on function public.add_user_shoe(text, uuid, jsonb, uuid, timestamp without time zone, integer, integer) to service_role;

commit;
