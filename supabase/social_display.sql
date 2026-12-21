-- Candidate only. Apply AFTER platform_insights.sql in an explicitly authorized
-- environment. No client grant is widened and no provider is enabled here.
-- Display counts are NOT watch-time observations. Keep latest bounded evidence
-- on the private grant so disconnect/profile/account deletion removes it atomically.
begin;
create or replace function public.valid_display_snapshot(v jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare item jsonb; field text; number_value numeric; ids text[] := '{}';
begin
  if jsonb_typeof(v) is distinct from 'object' or
     (select array_agg(k order by k) from jsonb_object_keys(v) k) is distinct from
       array['account','coverage','observedAt','provider','version','videos']::text[] or
     v->'version' is distinct from '1'::jsonb or v->>'provider' is distinct from 'tiktok_display_v2' or
     jsonb_typeof(v->'observedAt') is distinct from 'string' or length(v->>'observedAt') > 40 or
     (v->>'observedAt') !~ '^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:\d{2})$' then return false; end if;
  perform (v->>'observedAt')::timestamptz;
  if jsonb_typeof(v->'account') is distinct from 'object' or
     (select array_agg(k order by k) from jsonb_object_keys(v->'account') k) is distinct from
       array['followers','following','likes','publicVideos']::text[] then return false; end if;
  foreach field in array array['followers','following','likes','publicVideos'] loop
    if v#>array['account',field] <> 'null'::jsonb then
      if jsonb_typeof(v#>array['account',field]) <> 'number' then return false; end if;
      number_value := (v#>>array['account',field])::numeric;
      if number_value < 0 or number_value > 9007199254740991 or trunc(number_value) <> number_value then return false; end if;
    end if;
  end loop;
  if jsonb_typeof(v->'coverage') is distinct from 'object' or
     (select array_agg(k order by k) from jsonb_object_keys(v->'coverage') k) is distinct from
       array['fields','hasMore','limit','pages','scope','statisticsAuthorized']::text[] or
     v#>>'{coverage,scope}' is distinct from 'authorized_account_public_videos' or
     v#>'{coverage,limit}' is distinct from '100'::jsonb or
     jsonb_typeof(v#>'{coverage,pages}') is distinct from 'number' or
     trunc((v#>>'{coverage,pages}')::numeric) <> (v#>>'{coverage,pages}')::numeric or
     (v#>>'{coverage,pages}')::int not between 1 and 5 or
     jsonb_typeof(v#>'{coverage,hasMore}') is distinct from 'boolean' or
     jsonb_typeof(v#>'{coverage,statisticsAuthorized}') is distinct from 'boolean' or
     v#>'{coverage,fields}' is distinct from '["id","create_time","share_url","video_description","duration","title","view_count","like_count","comment_count","share_count"]'::jsonb
     then return false; end if;
  if v#>'{coverage,statisticsAuthorized}'='false'::jsonb and
     exists(select 1 from jsonb_each(v->'account') a where a.value <> 'null'::jsonb) then return false; end if;
  if jsonb_typeof(v->'videos') is distinct from 'array' or jsonb_array_length(v->'videos') > 100 then return false; end if;
  for item in select * from jsonb_array_elements(v->'videos') loop
    if jsonb_typeof(item) is distinct from 'object' or
       (select array_agg(k order by k) from jsonb_object_keys(item) k) is distinct from
         array['caption','comments','durationSeconds','id','likes','publishedAt','shares','url','views']::text[] or
       jsonb_typeof(item->'id') is distinct from 'string' or (item->>'id') !~ '^\d{1,32}$' or
       (item->>'id')=any(ids) then return false; end if;
    ids := array_append(ids,item->>'id');
    if item->'url' <> 'null'::jsonb and (jsonb_typeof(item->'url') <> 'string' or
       (item->>'url') !~ ('^https://www[.]tiktok[.]com/@[^/?#]+/video/'||(item->>'id')||'/?$')) then return false; end if;
    if item->'caption' <> 'null'::jsonb and (jsonb_typeof(item->'caption') <> 'string' or length(item->>'caption')>5000) then return false; end if;
    if item->'publishedAt' <> 'null'::jsonb then
      if jsonb_typeof(item->'publishedAt') <> 'string' or length(item->>'publishedAt')>40 or
        (item->>'publishedAt') !~ '^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:\d{2})$' then return false; end if;
      perform (item->>'publishedAt')::timestamptz;
    end if;
    if item->'durationSeconds' <> 'null'::jsonb and (jsonb_typeof(item->'durationSeconds') <> 'number' or
       (item->>'durationSeconds')::numeric not between 0 and 86400) then return false; end if;
    foreach field in array array['views','likes','comments','shares'] loop
      if item->field <> 'null'::jsonb then
        if jsonb_typeof(item->field) <> 'number' then return false; end if;
        number_value := (item->>field)::numeric;
        if number_value < 0 or number_value > 9007199254740991 or trunc(number_value) <> number_value then return false; end if;
      end if;
    end loop;
  end loop;
  return octet_length(v::text) <= 1000000;
exception when others then return false;
end $$;
alter table public.lynxr_oauth_states add column if not exists provider_api text
  check (provider_api is null or (platform='instagram' and provider_api='instagram_graph_v25') or (platform='tiktok' and provider_api='tiktok_display_v2'));
alter table public.lynxr_oauth_states add column if not exists claim_id uuid;
alter table public.lynxr_platform_tokens add column if not exists provider_api text
  check (provider_api is null or (platform='instagram' and provider_api='instagram_graph_v25') or (platform='tiktok' and provider_api='tiktok_display_v2'));
alter table public.lynxr_platform_tokens add column if not exists grant_revision uuid not null default gen_random_uuid();
alter table public.lynxr_platform_tokens add column if not exists authorization_started_at timestamptz
  check (authorization_started_at is null or isfinite(authorization_started_at));
alter table public.lynxr_platform_tokens add column if not exists refresh_expires_at timestamptz;
alter table public.lynxr_platform_tokens add column if not exists refresh_state text not null default 'idle'
  check (refresh_state in ('idle','refreshing','uncertain'));
alter table public.lynxr_platform_tokens add column if not exists refresh_attempt uuid;
alter table public.lynxr_platform_tokens add column if not exists refresh_started_at timestamptz;
alter table public.lynxr_platform_tokens add column if not exists provider_snapshot jsonb
  check (provider_snapshot is null or (
    provider_api is not null and provider_api='tiktok_display_v2'
    and public.valid_display_snapshot(provider_snapshot)
  ));

-- Deletion through any route must purge private figures before a late worker can
-- recreate them. The legacy revoke_insights wrapper remains compatible/idempotent.
create or replace function public.insights_token_deleted()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.lynxr_post_insights i using public.lynxr_posts p
   where i.post_id=p.id and i.creator_id=old.creator_id and i.platform=old.platform and p.handle=old.handle;
  update public.lynxr_posts set insights_state='no_token', insights_at=null,
    insights_fails=0, platform_media_id=null, duration_s=null
   where creator_id=old.creator_id and platform=old.platform and handle=old.handle;
  if to_regclass('public.lynxr_creator_brain') is not null then
    execute 'update public.lynxr_creator_brain set body=body-''how_people_watch'' where creator_id=$1' using old.creator_id;
  end if;
  return old;
end $$;

-- Minimal, pseudonymous privacy-event state. No raw provider ID, owner, payload,
-- token or receipt capability. Expired entries require operator cleanup as well
-- as the opportunistic cleanup in callback/status RPCs.
create table if not exists public.lynxr_meta_withdrawals (
  subject_hash text primary key check (subject_hash ~ '^[0-9a-f]{64}$'),
  deleted_before timestamptz not null check (isfinite(deleted_before)),
  expires_at timestamptz not null
);
create table if not exists public.lynxr_meta_deletions (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  request_hash text not null unique check (request_hash ~ '^[0-9a-f]{64}$'),
  completed_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '30 days'
);
create index if not exists lynxr_meta_withdrawals_expiry_idx on public.lynxr_meta_withdrawals(expires_at);
create index if not exists lynxr_meta_deletions_expiry_idx on public.lynxr_meta_deletions(expires_at);
alter table public.lynxr_meta_withdrawals enable row level security;
alter table public.lynxr_meta_deletions enable row level security;
revoke all on public.lynxr_meta_withdrawals, public.lynxr_meta_deletions from public,anon,authenticated;
grant all on public.lynxr_meta_withdrawals, public.lynxr_meta_deletions to service_role;

create or replace function public.complete_insights_connect(p_state text,p_claim uuid,p_api text,p_fields jsonb)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare pending public.lynxr_oauth_states%rowtype; owned uuid; provider_platform text;
begin
  provider_platform := case p_api when 'tiktok_display_v2' then 'tiktok' when 'instagram_graph_v25' then 'instagram' end;
  if provider_platform is null then return false; end if;
  select * into pending from public.lynxr_oauth_states where state=p_state;
  if not found or pending.claim_id is distinct from p_claim or pending.provider_api is distinct from p_api or pending.platform is distinct from provider_platform or pending.expires_at<=now() then return false; end if;
  if p_api='instagram_graph_v25' then
    if jsonb_typeof(p_fields) is distinct from 'object' or coalesce(p_fields->>'subject_hash','') !~ '^[0-9a-f]{64}$' then
      raise exception 'invalid Meta subject metadata';
    end if;
    -- The first callback may not yet have a mapped grant when withdrawal arrives.
    -- Same lock order as the provider event: subject, then Auth/profile/state.
    perform pg_advisory_xact_lock(hashtextextended('lynxr-meta:'||(p_fields->>'subject_hash'),0));
    if exists(select 1 from public.lynxr_meta_withdrawals where subject_hash=p_fields->>'subject_hash'
       and expires_at>now() and pending.created_at<deleted_before) then return false; end if;
  end if;
  select id into owned from auth.users where id=pending.creator_id for update;
  if not found then return false; end if;
  perform 1 from public.lynxr_profiles where creator_id=pending.creator_id and platform=provider_platform and handle=pending.handle and verified_at is not null for update;
  if not found then return false; end if;
  select * into pending from public.lynxr_oauth_states where state=p_state and claim_id=p_claim for update;
  if not found or pending.creator_id<>owned or pending.provider_api is distinct from p_api or pending.platform is distinct from provider_platform or pending.expires_at<=now() then return false; end if;
  if jsonb_typeof(p_fields) is distinct from 'object' or
     (select array_agg(k order by k) from jsonb_object_keys(case when p_api='instagram_graph_v25' then p_fields-'subject_hash' else p_fields end) k) is distinct from
       array['expires_at','key_id','platform_user_id','refresh_cipher','refresh_expires_at','scopes','token_cipher']::text[] or
     exists(select 1 from jsonb_each(p_fields) f where f.key not in ('refresh_cipher','refresh_expires_at') and jsonb_typeof(f.value)<>'string') or
     length(coalesce(p_fields->>'platform_user_id','')) not between 1 and 64 or
     length(coalesce(p_fields->>'token_cipher','')) not between 24 and 20000 or
     length(coalesce(p_fields->>'scopes','')) not between 1 and 500 or
     (p_fields->>'expires_at')::timestamptz<=now()
     then raise exception 'invalid connected grant metadata'; end if;
  if p_api='tiktok_display_v2' then
    if coalesce(p_fields->>'key_id','') !~ '^display-v2:[0-9a-f]{8}$' or
       jsonb_typeof(p_fields->'refresh_cipher') is distinct from 'string' or
       jsonb_typeof(p_fields->'refresh_expires_at') is distinct from 'string' or
       length(coalesce(p_fields->>'refresh_cipher','')) not between 24 and 20000 or
       not (string_to_array(p_fields->>'scopes',',') @> array['user.info.basic','user.info.profile','video.list']) or
       (p_fields->>'refresh_expires_at')::timestamptz<=now()
       then raise exception 'invalid Display grant metadata'; end if;
  else
    if coalesce(p_fields->>'key_id','') !~ '^instagram-v25:[0-9a-f]{8}$' or
       coalesce(p_fields->>'platform_user_id','') !~ '^[0-9]{1,32}$' or
       p_fields->'refresh_cipher' is distinct from 'null'::jsonb or
       p_fields->'refresh_expires_at' is distinct from 'null'::jsonb or
       not (string_to_array(p_fields->>'scopes',',') @> array['instagram_business_basic','instagram_business_manage_insights'])
       then raise exception 'invalid Instagram grant metadata'; end if;
  end if;
  -- A new authorization replaces a consent boundary; refresh does not. Purge
  -- the previous connection's private observations through the existing trigger.
  delete from public.lynxr_platform_tokens where creator_id=pending.creator_id and platform=provider_platform and handle=pending.handle;
  insert into public.lynxr_platform_tokens(creator_id,platform,handle,platform_user_id,token_cipher,refresh_cipher,key_id,scopes,expires_at,refresh_expires_at,provider_api,authorization_started_at)
   values(pending.creator_id,provider_platform,pending.handle,p_fields->>'platform_user_id',p_fields->>'token_cipher',p_fields->>'refresh_cipher',p_fields->>'key_id',p_fields->>'scopes',(p_fields->>'expires_at')::timestamptz,(p_fields->>'refresh_expires_at')::timestamptz,p_api,pending.created_at)
   on conflict(creator_id,platform,handle) do update set
    platform_user_id=excluded.platform_user_id,token_cipher=excluded.token_cipher,refresh_cipher=excluded.refresh_cipher,key_id=excluded.key_id,scopes=excluded.scopes,
    expires_at=excluded.expires_at,refresh_expires_at=excluded.refresh_expires_at,provider_api=excluded.provider_api,
    grant_revision=gen_random_uuid(),connected_at=now(),authorization_started_at=excluded.authorization_started_at,refreshed_at=null,provider_snapshot=null,
    refresh_state='idle',refresh_attempt=null,refresh_started_at=null,status='active',poll_fails=0;
  delete from public.lynxr_oauth_states where state=p_state and claim_id=p_claim;
  update public.lynxr_posts set insights_state='pending',insights_fails=0
   where creator_id=pending.creator_id and platform=provider_platform and handle=pending.handle;
  return true;
end $$;
-- Preserve the original Display caller contract; both providers share the same
-- owner/profile/state lock boundary, but never a token family or metadata shape.
create or replace function public.complete_display_connect(p_state text,p_claim uuid,p_fields jsonb)
returns boolean language sql volatile security definer set search_path = ''
as $$ select public.complete_insights_connect(p_state,p_claim,'tiktok_display_v2',p_fields); $$;
revoke all on function public.complete_insights_connect(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.complete_insights_connect(text,uuid,text,jsonb) to service_role;
revoke all on function public.revoke_insights(uuid,text,text) from public,anon,authenticated;
grant execute on function public.revoke_insights(uuid,text,text) to service_role;
revoke all on function public.complete_display_connect(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.complete_display_connect(text,uuid,jsonb) to service_role;

-- Keep the existing signature. The additional state cancellation is necessary
-- even when no grant has finished connecting yet.
create or replace function public.revoke_insights(p_creator uuid,p_platform text,p_handle text)
returns int language plpgsql volatile security definer set search_path = ''
as $$
declare n int;
begin
  perform 1 from auth.users where id=p_creator for update;
  perform 1 from public.lynxr_profiles where creator_id=p_creator and platform=p_platform and handle=p_handle for update;
  delete from public.lynxr_oauth_states where creator_id=p_creator and platform=p_platform and handle=p_handle;
  delete from public.lynxr_platform_tokens where creator_id=p_creator and platform=p_platform and handle=p_handle;
  get diagnostics n=row_count;
  -- Trigger also handles conditional service-side grant deletion.
  delete from public.lynxr_post_insights i using public.lynxr_posts p
    where i.post_id=p.id and i.creator_id=p_creator and i.platform=p_platform and p.handle=p_handle;
  update public.lynxr_posts set insights_state='no_token',insights_at=null,insights_fails=0,platform_media_id=null,duration_s=null
    where creator_id=p_creator and platform=p_platform and handle=p_handle;
  if to_regclass('public.lynxr_creator_brain') is not null then
    execute 'update public.lynxr_creator_brain set body=body-''how_people_watch'' where creator_id=$1' using p_creator;
  end if;
  return n;
end $$;

-- Provider errors/events must not revoke a grant that replaced their snapshot.
-- A verified provider event timestamp also protects later reconnections and
-- later authorization attempts. The event has only whole-second precision.
create or replace function public.revoke_insights_revision(p_creator uuid,p_platform text,p_handle text,p_revision uuid,p_before timestamptz default null)
returns int language plpgsql volatile security definer set search_path = ''
as $$
declare n int;
begin
  perform 1 from auth.users where id=p_creator for update;
  perform 1 from public.lynxr_profiles where creator_id=p_creator and platform=p_platform and handle=p_handle for update;
  perform 1 from public.lynxr_platform_tokens where creator_id=p_creator and platform=p_platform and handle=p_handle
    and grant_revision=p_revision and (p_before is null or coalesce(authorization_started_at,connected_at)<p_before) for update;
  if not found then return 0; end if;
  delete from public.lynxr_oauth_states where creator_id=p_creator and platform=p_platform and handle=p_handle
    and (p_before is null or created_at<p_before);
  delete from public.lynxr_platform_tokens where creator_id=p_creator and platform=p_platform and handle=p_handle and grant_revision=p_revision;
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function public.revoke_insights_revision(uuid,text,text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.revoke_insights_revision(uuid,text,text,uuid,timestamptz) to service_role;

-- These RPCs are private service contracts. The Edge callback verifies Meta's
-- signed event and derives the keyed subject digest before calling them.
create or replace function public.purge_expired_meta_privacy()
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  -- Never let overlapping opportunistic sweeps invert a callback's subject-row
  -- locks. A busy sweep is skipped; the monitored maintenance job must retry and
  -- verify expired-row counts. Deletion/status still enforce expiry themselves.
  if not pg_try_advisory_xact_lock(hashtextextended('lynxr-meta-cleanup:v1',0)) then return; end if;
  delete from public.lynxr_meta_deletions where expires_at<=now();
  delete from public.lynxr_meta_withdrawals where expires_at<=now();
end $$;
create or replace function public.record_meta_disconnect(p_subject text,p_user text,p_before timestamptz)
returns int language plpgsql volatile security definer set search_path = ''
as $$
declare grant_row record; current_revision uuid; n int := 0;
begin
  if p_subject is null or p_subject !~ '^[0-9a-f]{64}$' or p_user is null or p_user !~ '^[0-9]{1,32}$' or
     p_before is null or not isfinite(p_before) or p_before>now()+interval '301 seconds' then raise exception 'invalid Meta privacy event'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lynxr-meta:'||p_subject,0));
  perform public.purge_expired_meta_privacy();
  insert into public.lynxr_meta_withdrawals(subject_hash,deleted_before,expires_at)
    values(p_subject,p_before,now()+interval '30 days') on conflict(subject_hash) do update
    set deleted_before=greatest(lynxr_meta_withdrawals.deleted_before,excluded.deleted_before),expires_at=excluded.expires_at;
  -- Legacy grants also store the app-scoped ID. Later explicit authorizations
  -- survive delayed callbacks; the conditional revoker locks Auth/profile/grant.
  for grant_row in select creator_id,handle from public.lynxr_platform_tokens
      where platform='instagram' and platform_user_id=p_user order by creator_id,handle loop
    perform 1 from auth.users where id=grant_row.creator_id for update;
    perform 1 from public.lynxr_profiles where creator_id=grant_row.creator_id and platform='instagram' and handle=grant_row.handle for update;
    -- Refresh rotates grant_revision without changing consent/connected_at. Read
    -- the CURRENT revision under the row lock; an earlier snapshot must not let
    -- a concurrent refresh escape a user's provider-side withdrawal.
    select grant_revision into current_revision from public.lynxr_platform_tokens
      where creator_id=grant_row.creator_id and platform='instagram' and handle=grant_row.handle
        and platform_user_id=p_user and coalesce(authorization_started_at,connected_at)<p_before for update;
    if found then
      n := n+public.revoke_insights_revision(grant_row.creator_id,'instagram',grant_row.handle,current_revision,p_before);
    end if;
  end loop;
  return n;
end $$;
create or replace function public.complete_meta_deletion(p_subject text,p_user text,p_before timestamptz,p_request text,p_code text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare receipt public.lynxr_meta_deletions%rowtype;
begin
  if p_request is null or p_request !~ '^[0-9a-f]{64}$' or p_code is null or p_code !~ '^[0-9a-f]{64}$' then raise exception 'invalid Meta receipt'; end if;
  -- Revocation and receipt commit together. A receipt can never acknowledge an
  -- uncommitted purge. Same subject/request replays are serialized and idempotent.
  perform public.record_meta_disconnect(p_subject,p_user,p_before);
  insert into public.lynxr_meta_deletions(code_hash,request_hash) values(p_code,p_request)
    on conflict(request_hash) do nothing;
  select * into receipt from public.lynxr_meta_deletions where request_hash=p_request;
  if receipt.code_hash is distinct from p_code then raise exception 'Meta receipt conflict'; end if;
  return jsonb_build_object('status','completed','completedAt',receipt.completed_at,'expiresAt',receipt.expires_at);
end $$;
create or replace function public.meta_deletion_status(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare receipt public.lynxr_meta_deletions%rowtype;
begin
  perform public.purge_expired_meta_privacy();
  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into receipt from public.lynxr_meta_deletions where code_hash=p_code and expires_at>now();
  if not found then return null; end if;
  return jsonb_build_object('status','completed','completedAt',receipt.completed_at,'expiresAt',receipt.expires_at);
end $$;
revoke all on function public.purge_expired_meta_privacy() from public,anon,authenticated;
revoke all on function public.record_meta_disconnect(text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.complete_meta_deletion(text,text,timestamptz,text,text) from public,anon,authenticated;
revoke all on function public.meta_deletion_status(text) from public,anon,authenticated;
grant execute on function public.purge_expired_meta_privacy() to service_role;
grant execute on function public.record_meta_disconnect(text,text,timestamptz) to service_role;
grant execute on function public.complete_meta_deletion(text,text,timestamptz,text,text) to service_role;
grant execute on function public.meta_deletion_status(text) to service_role;

-- Project known fields only, even if a future service accidentally stores more.
-- No Auth email, open_id, scopes, grant revision, token/cipher or refresh state.
create or replace function public.my_connected_account_evidence()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := auth.uid(); result jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'platform', t.platform, 'handle', t.handle,
    'snapshot', jsonb_build_object(
      'version', 1, 'provider', 'tiktok_display_v2',
      'observedAt', t.provider_snapshot->'observedAt',
      'account', jsonb_build_object(
        'followers', t.provider_snapshot#>'{account,followers}',
        'following', t.provider_snapshot#>'{account,following}',
        'likes', t.provider_snapshot#>'{account,likes}',
        'publicVideos', t.provider_snapshot#>'{account,publicVideos}'),
      'coverage', jsonb_build_object(
        'scope', t.provider_snapshot#>'{coverage,scope}',
        'limit', t.provider_snapshot#>'{coverage,limit}',
        'pages', t.provider_snapshot#>'{coverage,pages}',
        'hasMore', t.provider_snapshot#>'{coverage,hasMore}',
        'fields', t.provider_snapshot#>'{coverage,fields}',
        'statisticsAuthorized', t.provider_snapshot#>'{coverage,statisticsAuthorized}'),
      'videos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v->'id', 'url', v->'url', 'caption', v->'caption',
        'publishedAt', v->'publishedAt', 'durationSeconds', v->'durationSeconds',
        'views', v->'views', 'likes', v->'likes', 'comments', v->'comments', 'shares', v->'shares'))
        from jsonb_array_elements(t.provider_snapshot->'videos') v), '[]'::jsonb)
    )) order by t.platform,t.handle), '[]'::jsonb) into result
   from public.lynxr_platform_tokens t
   where t.creator_id=uid and t.provider_api='tiktok_display_v2' and t.status='active' and t.provider_snapshot is not null;
  return jsonb_build_object('version',1,'accounts',result);
end $$;
revoke all on function public.my_connected_account_evidence() from public, anon;
grant execute on function public.my_connected_account_evidence() to authenticated;

create or replace function public.my_insights()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := auth.uid(); plat jsonb := '{"instagram":false,"tiktok":false}';
begin
  if uid is null then raise exception 'not signed in'; end if;
  if to_regclass('public.lynxr_ops') is not null then
    execute 'select coalesce((select value from public.lynxr_ops where key=''insights.platforms''),$1)' into plat using plat;
  end if;
  return jsonb_build_object('platforms',jsonb_build_object(
    'instagram',coalesce((plat->'instagram')='true'::jsonb,false),
    'tiktok',coalesce((plat->'tiktok')='true'::jsonb,false)),
    'connected',coalesce((select jsonb_agg(jsonb_build_object('platform',t.platform,'handle',t.handle,'since',t.connected_at,'status',t.status,'provider_api',t.provider_api) order by t.connected_at)
      from public.lynxr_platform_tokens t where t.creator_id=uid),'[]'::jsonb));
end $$;
revoke all on function public.my_insights() from public,anon;
grant execute on function public.my_insights() to authenticated;

-- Keep new private columns unavailable through table SELECT, including staff.
revoke select (provider_api,grant_revision,authorization_started_at,refresh_expires_at,refresh_state,refresh_attempt,refresh_started_at,provider_snapshot)
  on public.lynxr_platform_tokens from anon, authenticated;
notify pgrst, 'reload schema';
commit;

-- Rollout: test locally, obtain separate production approval, apply metadata,
-- deploy reviewed function, then configure approved sandbox credentials/scopes.
-- No live product/scope activation follows from this file.
-- Rollback: stop new Display starts/sync first; preserve grants and uncertain
-- refresh outcomes. Do not drop columns, erase data or reclassify Display grants
-- as Business. Display key_id namespace causes an older function to fail closed.
