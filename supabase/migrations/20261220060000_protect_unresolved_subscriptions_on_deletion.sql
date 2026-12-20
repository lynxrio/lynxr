-- Source-only migration; requires separate staging and production authorization.
-- Replaces the existing no-ID RPC only. No provider calls, charges, cancellations,
-- entitlement changes, table changes or customer backfill.
-- Keep canonical definition synchronized with supabase/delete_account.sql.

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
-- Pinned so a caller-controlled search_path cannot shadow `auth` with their own
-- schema and point the delete somewhere else.
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if exists (
    select 1 from public.lynxr_billing b
     where b.creator_id = uid
       and b.provider = 'stripe'
       and b.status in ('active','trialing','past_due','paused','incomplete','unpaid')
       and (
         b.status in ('past_due','paused','incomplete','unpaid')
         or b.cancel_at is null
         or b.current_period_end is null
         or b.cancel_at > b.current_period_end
       )
  ) then
    raise exception 'active_subscription'
      using hint = 'Resolve the existing subscription before deleting. Contact support for paused, pending or unpaid billing; active cancellation must be no later than the current period end.';
  end if;
  -- Feedback may contain a creator's explicitly submitted personal information.
  -- Remove linked content before the FK can detach it permanently.
  delete from public.lynxr_feedback where creator_id = uid;
  delete from auth.users where id = uid;
end
$$;

-- anon must never reach this. Only a signed-in caller, and even then it can
-- only ever act on their own row.
revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

comment on function public.delete_own_account() is
  'Deletes the CALLING user''s auth.users row; application data follows via ON
   DELETE CASCADE. Takes no arguments on purpose — auth.uid() is the only
   subject it will ever act on.';
