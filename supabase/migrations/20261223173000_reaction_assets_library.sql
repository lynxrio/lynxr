-- Rights-safe reaction GIF/meme asset library for reversible auto-editing.
-- REVIEW BEFORE APPLYING TO PRODUCTION:
--   - Only rows with `active = true` AND `rights_verified = true` are readable by clients.
--   - Uncleared clips (including unverified onboarding gifs) must NEVER be flagged rights_verified.
--   - Service role manages ingestion/licensing verification.

begin;

create table if not exists public.lynxr_reaction_assets (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (length(btrim(title)) between 1 and 120),
  mood            text not null check (mood in (
                    'shock', 'laugh', 'facepalm', 'win', 'confused',
                    'wait', 'hype', 'deadpan', 'emphasis', 'celebrate'
                  )),
  beat_role       text not null check (beat_role in (
                    'hook', 'punchline', 'transition', 'reaction', 'cta'
                  )),
  tags            text[] not null default '{}',
  duration_ms     int not null check (duration_ms between 100 and 15000),
  width           int not null check (width between 16 and 2048),
  height          int not null check (height between 16 and 2048),
  mime_type       text not null check (mime_type in ('image/gif', 'image/webp', 'video/mp4')),
  storage_path    text check (storage_path is null or length(storage_path) <= 500),
  source_url      text check (source_url is null or (source_url ~ '^https://' and length(source_url) <= 1000)),
  license_source  text not null check (license_source in (
                    'own_original', 'giphy_api', 'klipy_api', 'tenor_api', 'licensed_pack'
                  )),
  license_ref     text not null check (length(btrim(license_ref)) between 1 and 300),
  rights_verified boolean not null default false,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  check (storage_path is not null or source_url is not null)
);

create index if not exists lynxr_reaction_assets_mood_role_idx
  on public.lynxr_reaction_assets (mood, beat_role)
  where active = true and rights_verified = true;

alter table public.lynxr_reaction_assets enable row level security;

drop policy if exists "reaction_assets_read_verified" on public.lynxr_reaction_assets;
create policy "reaction_assets_read_verified"
  on public.lynxr_reaction_assets
  for select
  to authenticated, anon
  using (active = true and rights_verified = true);

create or replace function public.lynxr_reaction_candidates_for_mood(
  p_mood text,
  p_beat_role text default null,
  p_limit int default 5
)
returns table (
  id uuid,
  title text,
  mood text,
  beat_role text,
  tags text[],
  duration_ms int,
  width int,
  height int,
  mime_type text,
  storage_path text,
  source_url text,
  license_source text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, a.title, a.mood, a.beat_role, a.tags, a.duration_ms,
         a.width, a.height, a.mime_type, a.storage_path, a.source_url, a.license_source
    from public.lynxr_reaction_assets a
   where a.active = true
     and a.rights_verified = true
     and a.mood = p_mood
     and (p_beat_role is null or a.beat_role = p_beat_role)
   order by a.created_at desc
   limit least(greatest(coalesce(p_limit, 5), 1), 10);
$$;

revoke all on function public.lynxr_reaction_candidates_for_mood(text, text, int) from public;
grant execute on function public.lynxr_reaction_candidates_for_mood(text, text, int) to authenticated;

commit;
