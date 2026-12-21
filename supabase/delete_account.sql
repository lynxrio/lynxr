-- ---------------------------------------------------------------------------
-- DELETE YOUR OWN ACCOUNT (2026-08-17)
-- Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to re-run.
-- ---------------------------------------------------------------------------
-- The privacy policy promises deletion within 30 days. This makes it immediate
-- and self-serve, which is better for the creator and removes a manual job.
--
-- WHY A FUNCTION AND NOT AN API CALL. Deleting a row from auth.users needs the
-- service-role key. The browser only ever holds the publishable key — this repo
-- is public, so anything the page ships is readable by everyone — and a page
-- that could reach the admin API would let ANY visitor delete ANY account.
--
-- security definer runs the body as the function's owner (postgres), which can
-- write to auth.users, while `auth.uid()` pins it to whoever is calling. So a
-- signed-in creator can delete exactly one account: their own. There is no
-- parameter, deliberately — an id argument is the whole vulnerability.
--
-- WHAT GOES WITH IT. Nothing here deletes application data by hand, because the
-- foreign keys already say what should happen:
--     lynxr_creators.id  references auth.users(id) ON DELETE CASCADE
--         -> their brands, library, scripts and trash go with the account.
--     lynxr_staff.id     references auth.users(id) ON DELETE CASCADE
--     lynxr_feedback.creator_id references auth.users(id) ON DELETE SET NULL
--         -> linked feedback is purged by the explicit delete below.
--            Previously detached legacy feedback needs a separate retention review.
--     lynxr_roster.creator_id references auth.users(id) ON DELETE CASCADE
--         -> the roster seat goes with the account; the agency can re-invite.
--     lynxr_agency_deliveries.creator_id references auth.users(id) ON DELETE CASCADE
--         -> the deliveries go; the brief snapshot itself survives because it
--            is the agency's own document, not the creator's.
--     (supabase/agency_roster.sql — comment change only, this function needs
--      no edit and that file needs no re-run.)
--
-- NOT deleted: lynxr_sources. That table is keyed by canonical video URL and
-- holds facts about publicly posted videos — no creator id, no personal data —
-- and it is shared across everyone. The privacy policy is written to match:
-- it promises "your companies, your saved links, your scripts", all of which
-- live in lynxr_creators. Keep the two in step if you change either.
--
-- THE LIVE-SUBSCRIPTION GUARD (2026-09-21; corrected 2026-12-13).
-- lynxr_billing.creator_id cascades
-- too, so deleting a paying account would drop our only record of its Stripe
-- subscription while Stripe went on charging the card every month. Only a
-- Stripe-backed unresolved subscription blocks deletion; a complimentary
-- `provider = 'comp'` row has no payment provider and must not strand its owner.
-- Past_due, paused, incomplete and unpaid rows are always blocked: these
-- states are not termination. Incomplete can still finish payment; paused and
-- unpaid subscriptions can resume. Never drop their only account linkage.
-- Otherwise cancellation is safe only when its scheduled date is no later than
-- the recorded current period end. A later cancel_at can allow another renewal
-- first, and a missing current_period_end is not enough evidence that billing
-- has stopped. The page matches the literal 'active_subscription' in the error
-- body, so keep that word. Requires supabase/billing.sql first.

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
  -- Same lock as begin_checkout_attempt: no checkout may appear between the
  -- pending check and Auth deletion. FK RESTRICT is a second safety barrier.
  perform 1 from auth.users where id=uid for update;
  if exists (
    select 1 from public.lynxr_checkout_attempts a
    where a.creator_id=uid and a.state<>'expired'
      and not (a.state='complete' and a.provider_subscription_id is not null and exists (
        select 1 from public.lynxr_billing b
        where b.creator_id=uid and b.provider='stripe'
          and b.provider_subscription_id=a.provider_subscription_id
          and (b.status in ('canceled','refunded') or (
            b.status in ('active','trialing') and b.cancel_at is not null
            and b.current_period_end is not null and b.cancel_at<=b.current_period_end
          ))
      ))
  ) then
    raise exception 'active_subscription'
      using hint='An existing checkout needs reconciliation before deletion. Contact support; do not start another purchase.';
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
  delete from public.lynxr_checkout_attempts where creator_id = uid;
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
