-- Additive Instagram Unified Login schema (multi-account support, Reels publish journal,
-- and deduplicated webhook events). REVIEW BEFORE APPLYING TO PRODUCTION.
-- Does NOT alter TikTok tables, grants, or behavior.

begin;

create table if not exists public.lynxr_instagram_accounts (
  id                  uuid primary key default gen_random_uuid(),
  creator_id          uuid not null references auth.users(id) on delete cascade,
  ig_account_id       text not null check (ig_account_id ~ '^[0-9]{1,32}$'),
  ig_username         text not null check (ig_username ~ '^[a-z0-9._]{1,30}$'),
  client_business_id  text not null check (client_business_id ~ '^[0-9]{1,32}$'),
  api_family          text not null default 'instagram_unified_login'
                      check (api_family = 'instagram_unified_login'),
  granted_scopes      text[] not null default '{}',
  is_active           boolean not null default false,
  connection_status   text not null default 'active'
                      check (connection_status in ('active', 'expired', 'revoked', 'needs_reconnect')),
  last_error_code     text check (last_error_code is null or length(last_error_code) <= 80),
  token_expires_at    timestamptz,
  last_synced_at      timestamptz,
  connected_at        timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (creator_id, ig_account_id)
);

alter table public.lynxr_instagram_accounts enable row level security;

drop policy if exists "ig_accounts_owner_read" on public.lynxr_instagram_accounts;
create policy "ig_accounts_owner_read"
  on public.lynxr_instagram_accounts
  for select to authenticated
  using (creator_id = auth.uid());

drop policy if exists "ig_accounts_owner_switch" on public.lynxr_instagram_accounts;
create policy "ig_accounts_owner_switch"
  on public.lynxr_instagram_accounts
  for update to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

drop policy if exists "ig_accounts_owner_delete" on public.lynxr_instagram_accounts;
create policy "ig_accounts_owner_delete"
  on public.lynxr_instagram_accounts
  for delete to authenticated
  using (creator_id = auth.uid());

create table if not exists public.lynxr_instagram_publish_jobs (
  id                  uuid primary key default gen_random_uuid(),
  creator_id          uuid not null references auth.users(id) on delete cascade,
  ig_account_id       text not null check (ig_account_id ~ '^[0-9]{1,32}$'),
  idempotency_key     text not null check (length(idempotency_key) between 8 and 160),
  container_id        text check (container_id is null or container_id ~ '^[0-9]{1,32}$'),
  published_media_id  text check (published_media_id is null or published_media_id ~ '^[0-9]{1,32}$'),
  permalink           text check (permalink is null or permalink ~ '^https://'),
  caption             text not null default '' check (length(caption) <= 2200),
  status              text not null default 'queued'
                      check (status in ('queued', 'creating', 'processing', 'ready_to_publish', 'publishing', 'published', 'publish_unknown', 'failed')),
  error_code          text check (error_code is null or length(error_code) <= 80),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (creator_id, idempotency_key)
);

alter table public.lynxr_instagram_publish_jobs enable row level security;

drop policy if exists "ig_publish_jobs_owner_read" on public.lynxr_instagram_publish_jobs;
create policy "ig_publish_jobs_owner_read"
  on public.lynxr_instagram_publish_jobs
  for select to authenticated
  using (creator_id = auth.uid());

-- Service-role only deduplication table for Meta webhook deliveries (30-day retention).
create table if not exists public.lynxr_instagram_webhook_events (
  event_key    text primary key check (event_key ~ '^[0-9a-f]{64}$'),
  ig_account_id text not null check (ig_account_id ~ '^[0-9]{1,32}$'),
  event_type   text not null check (event_type in ('message', 'comment', 'other')),
  occurred_at  timestamptz not null,
  received_at  timestamptz not null default now(),
  expires_at   timestamptz not null
);

alter table public.lynxr_instagram_webhook_events enable row level security;

create index if not exists lynxr_ig_webhook_events_expires_idx
  on public.lynxr_instagram_webhook_events (expires_at);

commit;
