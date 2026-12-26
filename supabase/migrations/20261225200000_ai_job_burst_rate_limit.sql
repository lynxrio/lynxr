-- Per-user burst rate limiter for AI script generation jobs.
-- Additive and non-destructive: prevents unlimited-plan runaway bursts against
-- Anthropic and Apify while keeping normal creator usage (<= 20/hr) unrestricted.

create table if not exists public.lynxr_ai_rate_windows (
  creator_id uuid not null,
  window_start timestamptz not null,
  job_count integer not null default 0 check (job_count >= 0),
  primary key (creator_id, window_start)
);

alter table public.lynxr_ai_rate_windows enable row level security;

revoke all on table public.lynxr_ai_rate_windows from public, anon, authenticated;

create or replace function public.lynxr_check_ai_burst_limit(
  p_limit integer default 20,
  p_window_seconds integer default 3600
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  bucket timestamptz;
  current_count integer;
begin
  if uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_limit <= 0 or p_window_seconds <= 0 then
    raise exception 'Invalid rate limit configuration' using errcode = '22023';
  end if;

  bucket := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds
  );

  insert into public.lynxr_ai_rate_windows (creator_id, window_start, job_count)
  values (uid, bucket, 1)
  on conflict (creator_id, window_start)
  do update set job_count = public.lynxr_ai_rate_windows.job_count + 1
  returning job_count into current_count;

  if current_count > p_limit then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public.lynxr_check_ai_burst_limit(integer, integer) from public, anon;
grant execute on function public.lynxr_check_ai_burst_limit(integer, integer) to authenticated, service_role;

comment on function public.lynxr_check_ai_burst_limit(integer, integer) is
  'Per-user burst rate limiter for AI generation requests (default 20 requests per hour).';
