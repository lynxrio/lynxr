-- Lynxr creator feedback — standalone base table + optional triage/staff RPCs.
-- For live migrations on existing deployments, apply
-- supabase/migrations/20261217171500_feedback_triage_and_resolution.sql.

create table if not exists public.lynxr_feedback (
  id              uuid primary key default gen_random_uuid(),
  creator_id      uuid references auth.users(id) on delete set null,
  email           text        not null default '',
  kind            text        not null default 'idea',   -- 'broken' | 'idea'
  category        text        not null default 'legacy' check (category in ('bug', 'correction', 'rating', 'request', 'legacy')),
  status          text        not null default 'new' check (status in ('new', 'triaged', 'in_progress', 'resolved', 'wont_fix')),
  priority        text        not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  message         text        not null,
  page            text        not null default '',
  resolution_note text        not null default '' check (char_length(resolution_note) <= 2000),
  action_ref      text        not null default '' check (char_length(action_ref) <= 200),
  resolved_at     timestamptz,
  resolved_by     uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists lynxr_feedback_created_idx
  on public.lynxr_feedback (created_at desc);

create index if not exists lynxr_feedback_status_created_idx
  on public.lynxr_feedback (status, created_at desc);

create index if not exists lynxr_feedback_category_created_idx
  on public.lynxr_feedback (category, created_at desc);

alter table public.lynxr_feedback enable row level security;

-- A creator may write their own feedback and read NOTHING — not even their own.
-- There is deliberately no select policy for `authenticated`, so no creator can
-- read anyone else's. Staff read and triage it via is_staff() / staff RPCs.
drop policy if exists "creator writes own feedback" on public.lynxr_feedback;
create policy "creator writes own feedback"
  on public.lynxr_feedback for insert
  to authenticated with check (auth.uid() = creator_id);

-- If the staff gate is already in place, give staff read access too. Wrapped so
-- this file still runs cleanly on a database that has never seen is_staff().
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'is_staff') then
    execute 'drop policy if exists "staff read feedback" on public.lynxr_feedback';
    execute 'create policy "staff read feedback" on public.lynxr_feedback '
         || 'for select to authenticated using (public.is_staff())';
    raise notice 'staff read policy added';
  else
    raise notice 'is_staff() not found — feedback is service-role readable only for now. '
                 'Re-run this file after applying the staff gate to add staff reads.';
  end if;
end $$;
