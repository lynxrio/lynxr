-- Additive schema for rights-safe SFX soundboard assets and multi-snapshot sound trend observations.
-- Does NOT redistribute copyrighted clips and NEVER treats single-point observations as trending growth.

begin;

create table if not exists public.lynxr_sfx_assets (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  label               text not null check (length(label) between 1 and 80),
  category            text not null check (category in ('punch', 'transition', 'reaction', 'ui', 'ambience')),
  duration_ms         integer not null check (duration_ms between 50 and 15000),
  license_type        text not null check (license_type in ('cc0', 'royalty_free_commercial', 'owned_original')),
  source_attribution  text check (source_attribution is null or length(source_attribution) <= 240),
  storage_path        text check (storage_path is null or storage_path ~ '^sfx/[a-zA-Z0-9._/-]+$'),
  commercial_ok       boolean not null default false,
  tags                text[] not null default '{}',
  created_at          timestamptz not null default now()
);

alter table public.lynxr_sfx_assets enable row level security;

drop policy if exists "sfx_assets_read_commercial" on public.lynxr_sfx_assets;
create policy "sfx_assets_read_commercial"
  on public.lynxr_sfx_assets
  for select to authenticated
  using (commercial_ok = true);

-- Multi-snapshot observations for authorized/permitted sound IDs across Instagram & TikTok.
-- Single observations never imply velocity; repeated observed_at rows are required for trend math.
create table if not exists public.lynxr_sound_observations (
  id              uuid primary key default gen_random_uuid(),
  platform        text not null check (platform in ('tiktok', 'instagram')),
  audio_id        text not null check (length(audio_id) between 1 and 128),
  audio_title     text check (audio_title is null or length(audio_title) <= 160),
  published_at    timestamptz not null,
  observed_at     timestamptz not null default now(),
  video_count     bigint check (video_count is null or video_count >= 0),
  play_count      bigint check (play_count is null or play_count >= 0),
  source_kind     text not null check (source_kind in ('official_api', 'authorized_creator', 'licensed_dataset')),
  provenance_ref  text not null check (length(provenance_ref) between 1 and 200),
  created_at      timestamptz not null default now(),
  unique (platform, audio_id, observed_at, source_kind)
);

alter table public.lynxr_sound_observations enable row level security;

create index if not exists lynxr_sound_obs_platform_audio_idx
  on public.lynxr_sound_observations (platform, audio_id, observed_at desc);

create index if not exists lynxr_sound_obs_published_idx
  on public.lynxr_sound_observations (published_at desc);

commit;
