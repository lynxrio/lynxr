-- Candidate only. After creator_brain.sql and social_display.sql. Requires the
-- coordinated worker/function update; old private writers deliberately fail closed.
begin;
alter table public.lynxr_post_insights add column if not exists evidence_revision uuid not null default gen_random_uuid();
create unique index if not exists lynxr_post_insights_evidence_revision_idx on public.lynxr_post_insights(evidence_revision);

create or replace function public.guard_private_insight_write()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists(select 1 from public.lynxr_posts p join public.lynxr_platform_tokens t
     on t.creator_id=p.creator_id and t.platform=p.platform and t.handle=p.handle
     where p.id=new.post_id and p.creator_id=new.creator_id and p.platform=new.platform
       and t.status='active' and t.provider_api is distinct from 'tiktok_display_v2'
       and t.grant_revision::text=current_setting('lynxr.insights_revision',true))
    then raise exception 'insight_grant_changed' using errcode='42501'; end if;
  new.evidence_revision := gen_random_uuid();
  return new;
end $$;
drop trigger if exists lynxr_private_insight_write on public.lynxr_post_insights;
create trigger lynxr_private_insight_write before insert or update on public.lynxr_post_insights
  for each row execute function public.guard_private_insight_write();

create or replace function public.guard_private_insight_metadata()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare permitted boolean; connected boolean;
begin
  if (new.platform_media_id is distinct from old.platform_media_id and new.platform_media_id is not null)
     or (new.insights_state='ok' and (new.insights_state is distinct from old.insights_state
       or new.insights_at is distinct from old.insights_at)) then
    select exists(select 1 from public.lynxr_platform_tokens t where t.creator_id=new.creator_id
      and t.platform=new.platform and t.handle=new.handle and t.status='active'
      and t.provider_api is distinct from 'tiktok_display_v2') into connected;
    select exists(select 1 from public.lynxr_platform_tokens t where t.creator_id=new.creator_id
      and t.platform=new.platform and t.handle=new.handle and t.status='active'
      and t.provider_api is distinct from 'tiktok_display_v2'
      and t.grant_revision::text=current_setting('lynxr.insights_revision',true)) into permitted;
    if not permitted then
      new.platform_media_id := null; new.duration_s := old.duration_s;
      new.insights_state := case when connected then 'pending' else 'no_token' end;
      new.insights_at := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists lynxr_private_insight_metadata on public.lynxr_posts;
create trigger lynxr_private_insight_metadata before update on public.lynxr_posts
  for each row execute function public.guard_private_insight_metadata();

create or replace function public.record_platform_insights(p_creator uuid,p_post bigint,p_revision uuid,p_day int,p_at timestamptz,p_fields jsonb,p_media_id text default null,p_duration int default null)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare post public.lynxr_posts%rowtype; field text;
begin
  if p_at is null or p_at>now()+interval '5 minutes' or p_day not between 0 and 3650 or
     p_duration is not null and p_duration not between 1 and 3600 or
     p_media_id is not null and (length(p_media_id) not between 1 and 64 or p_media_id !~ '^[0-9]+$') or
     jsonb_typeof(p_fields) is distinct from 'object' or
     octet_length(p_fields::text)>50000 or
     (select array_agg(k order by k) from jsonb_object_keys(p_fields) k) is distinct from
       array['avg_watch_ms','finished_rate','reach','skipped_3s_rate','sources','total_watch_ms']::text[]
       then raise exception 'invalid insight observation'; end if;
  foreach field in array array['avg_watch_ms','total_watch_ms','finished_rate','skipped_3s_rate','reach'] loop
    if p_fields->field<>'null'::jsonb and jsonb_typeof(p_fields->field)<>'number' then raise exception 'invalid insight metric'; end if;
  end loop;
  perform 1 from auth.users where id=p_creator for update;
  if not found then return false; end if;
  select * into post from public.lynxr_posts where id=p_post and creator_id=p_creator;
  if not found then return false; end if;
  perform 1 from public.lynxr_profiles where creator_id=p_creator and platform=post.platform
    and handle=post.handle and verified_at is not null for update;
  if not found then return false; end if;
  perform 1 from public.lynxr_platform_tokens where creator_id=p_creator and platform=post.platform
    and handle=post.handle and grant_revision=p_revision and status='active'
    and provider_api is distinct from 'tiktok_display_v2' for update;
  if not found then return false; end if;
  perform set_config('lynxr.insights_revision',p_revision::text,true);
  if exists(select 1 from jsonb_each(p_fields) f where f.value<>'null'::jsonb) then
    insert into public.lynxr_post_insights(post_id,creator_id,platform,day,at,avg_watch_ms,total_watch_ms,finished_rate,skipped_3s_rate,reach,sources)
      values(p_post,p_creator,post.platform,p_day,p_at,(p_fields->>'avg_watch_ms')::bigint,
        (p_fields->>'total_watch_ms')::bigint,(p_fields->>'finished_rate')::numeric,
        (p_fields->>'skipped_3s_rate')::numeric,(p_fields->>'reach')::bigint,nullif(p_fields->'sources','null'::jsonb))
      on conflict(post_id,day) do update set at=excluded.at,avg_watch_ms=excluded.avg_watch_ms,
        total_watch_ms=excluded.total_watch_ms,finished_rate=excluded.finished_rate,
        skipped_3s_rate=excluded.skipped_3s_rate,reach=excluded.reach,sources=excluded.sources;
  end if;
  update public.lynxr_posts set insights_state='ok',insights_at=p_at,insights_fails=0,
    platform_media_id=case when platform='instagram' then coalesce(p_media_id,platform_media_id) else platform_media_id end,
    duration_s=coalesce(duration_s,p_duration) where id=p_post and creator_id=p_creator;
  return true;
end $$;
revoke all on function public.record_platform_insights(uuid,bigint,uuid,int,timestamptz,jsonb,text,int) from public,anon,authenticated;
grant execute on function public.record_platform_insights(uuid,bigint,uuid,int,timestamptz,jsonb,text,int) to service_role;

create or replace function public.guard_private_brain_write()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Direct older writers have no transaction-bound proof. Do not wait for Auth
  -- while holding this row: the RPC acquires Auth first to avoid lock inversion.
  if new.body ? 'how_people_watch' and current_setting('lynxr.brain_owner',true) is distinct from new.creator_id::text then
    new.body := new.body-'how_people_watch';
    if jsonb_typeof(new.body->'not_known')='array' then
      new.body := jsonb_set(new.body,'{not_known}',(new.body->'not_known')||'["Connected-account watching evidence changed or is unavailable; refresh before using it."]'::jsonb);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists lynxr_private_brain_write on public.lynxr_creator_brain;
create trigger lynxr_private_brain_write before insert or update on public.lynxr_creator_brain
  for each row execute function public.guard_private_brain_write();

create or replace function public.store_creator_brain(p_creator uuid,p_body jsonb,p_built_at timestamptz)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare revisions jsonb; wanted int; retained int; body jsonb:=p_body; valid boolean:=true;
begin
  if jsonb_typeof(body) is distinct from 'object' or octet_length(body::text)>1000000
    or p_built_at is null or p_built_at>now()+interval '5 minutes' then raise exception 'invalid derived document'; end if;
  perform 1 from auth.users where id=p_creator for update;
  if not found then return false; end if;
  if exists(select 1 from public.lynxr_creator_brain where creator_id=p_creator and built_at>p_built_at) then return false; end if;
  if body ? 'how_people_watch' then
    revisions := body#>'{how_people_watch,source_revisions}';
    if jsonb_typeof(revisions) is distinct from 'array' then valid:=false;
    elsif jsonb_array_length(revisions) not between 1 and 2000 then valid:=false;
    elsif exists(select 1 from jsonb_array_elements(revisions) r where jsonb_typeof(r)<>'string'
      or r#>>'{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then valid:=false;
    else
      select count(distinct r) into wanted from jsonb_array_elements_text(revisions) r;
      if wanted<>jsonb_array_length(revisions) then valid:=false;
      else
        select count(*) into retained from public.lynxr_post_insights i
          where i.creator_id=p_creator and i.evidence_revision in(select r::uuid from jsonb_array_elements_text(revisions) r);
        valid := retained=wanted;
      end if;
    end if;
    if not valid then
      body := body-'how_people_watch';
      if jsonb_typeof(body->'not_known')='array' then body:=jsonb_set(body,'{not_known}',(body->'not_known')||'["Connected-account watching evidence changed or is unavailable; refresh before using it."]'::jsonb); end if;
    end if;
  end if;
  perform set_config('lynxr.brain_owner',p_creator::text,true);
  insert into public.lynxr_creator_brain(creator_id,body,built_at) values(p_creator,body,p_built_at)
    on conflict(creator_id) do update set body=excluded.body,built_at=excluded.built_at;
  return true;
end $$;
revoke all on function public.store_creator_brain(uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.store_creator_brain(uuid,jsonb,timestamptz) to service_role;

-- Repair pre-guard orphaned private data while retaining independent public
-- counts. Existing derived documents are revalidated, not relabelled measured.
delete from public.lynxr_post_insights i where not exists(
  select 1 from public.lynxr_posts p join public.lynxr_platform_tokens t
    on t.creator_id=p.creator_id and t.platform=p.platform and t.handle=p.handle
    where p.id=i.post_id and p.creator_id=i.creator_id and p.platform=i.platform
      and t.provider_api is distinct from 'tiktok_display_v2');
update public.lynxr_posts p set platform_media_id=null,duration_s=null,insights_state='no_token',insights_at=null
  where (p.platform_media_id is not null or p.insights_state='ok') and not exists(
    select 1 from public.lynxr_platform_tokens t where t.creator_id=p.creator_id and t.platform=p.platform
      and t.handle=p.handle and t.provider_api is distinct from 'tiktok_display_v2');
do $$ declare r record; begin
  for r in select creator_id,body,built_at from public.lynxr_creator_brain where body ? 'how_people_watch' order by creator_id loop
    perform public.store_creator_brain(r.creator_id,r.body,r.built_at);
  end loop;
end $$;
notify pgrst,'reload schema';
commit;

-- Rollback retains the guards and data. Stop private collection first; old direct
-- writers cannot safely replace these RPCs. Never disable consent guards to make
-- an old worker appear compatible. Public tracking and other brain sections remain.
