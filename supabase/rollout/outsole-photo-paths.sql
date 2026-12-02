-- Run after the path-aware production app is serving requests.
-- Set project_origin to the Supabase URL used by that app, without a trailing slash.
begin;

lock table public.outsole_analysis in share row exclusive mode;

do $$
declare
  project_origin constant text := 'https://bfkbrmmhowblsgzuhkfy.supabase.co';
  public_prefix constant text := project_origin || '/storage/v1/object/public/outsole-images/';
  unresolved bigint;
begin
  -- Match only known legacy references to existing objects in the owner's
  -- legacy folder. Any other URL requires review before the bucket is changed.
  with candidates as (
    select a.oauth_id, side.name as side, side.reference,
      substring(side.reference from length(public_prefix) + 1) as path
    from public.outsole_analysis a
    cross join lateral (values ('left', a.left_image_url), ('right', a.right_image_url)) side(name, reference)
    where side.reference ~* '^https?://'
  )
  select count(*) into unresolved
  from candidates c
  where left(c.reference, length(public_prefix)) <> public_prefix
    or split_part(c.path, '/', 1) <> regexp_replace(c.oauth_id::text, '[^a-zA-Z0-9_-]', '_', 'g')
    or c.path !~ ('^[a-zA-Z0-9_-]+/' || c.side || '-outsole-[0-9]+\.[a-zA-Z0-9_-]{1,5}$')
    or not exists (
      select 1 from storage.objects o where o.bucket_id = 'outsole-images' and o.name = c.path
    );
  if unresolved <> 0 then
    raise exception 'Outsole photo backfill stopped: % legacy references need review', unresolved;
  end if;

  update public.outsole_analysis
  set left_image_url = case
        when left(left_image_url, length(public_prefix)) = public_prefix
        then substring(left_image_url from length(public_prefix) + 1) else left_image_url end,
      right_image_url = case
        when left(right_image_url, length(public_prefix)) = public_prefix
        then substring(right_image_url from length(public_prefix) + 1) else right_image_url end
  where left(left_image_url, length(public_prefix)) = public_prefix
     or left(right_image_url, length(public_prefix)) = public_prefix;
end $$;

-- Also block direct object operations if an older permissive storage policy
-- still covers this bucket. The server's service role bypasses RLS.
drop policy if exists outsole_images_server_only on storage.objects;
create policy outsole_images_server_only on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'outsole-images')
  with check (bucket_id <> 'outsole-images');

commit;
