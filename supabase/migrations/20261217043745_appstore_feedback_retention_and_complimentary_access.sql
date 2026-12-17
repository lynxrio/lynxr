-- App Store release: no grants, subscriptions, charges or customer deletion performed.
-- Existing functions only; permission and billing guards retained.
begin;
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
-- Stripe-backed active / trialing / past_due row blocks deletion; a complimentary
-- `provider = 'comp'` row has no payment provider and must not strand its owner.
-- A past_due row is always blocked because Stripe may still retry payment.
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
  if exists (
    select 1 from public.lynxr_billing b
     where b.creator_id = uid
       and b.provider = 'stripe'
       and b.status in ('active','trialing','past_due')
       and (
         b.status = 'past_due'
         or b.cancel_at is null
         or b.current_period_end is null
         or b.cancel_at > b.current_period_end
       )
  ) then
    raise exception 'active_subscription'
      using hint = 'Resolve past-due payments and ensure cancellation is scheduled no later than the current billing period end.';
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

create or replace function public.entitlement_for(p_creator uuid)
returns table (granted int, period_days int, daily_max int, plan_code text)
language sql stable security definer set search_path = ''
as $$
  select granted, period_days, daily_max, plan_code from (
    select 1 as rk, coalesce(b.granted_override, p.granted) as granted, p.period_days,
           coalesce(b.daily_max_override, p.daily_max) as daily_max, p.code as plan_code
      from public.lynxr_billing b join public.lynxr_billing_plans p on p.code = b.plan_code
     where b.creator_id = p_creator and b.status in ('active','trialing','past_due')
    union all
    select 1.5, p.granted, p.period_days, p.daily_max, p.code
      from public.lynxr_feature_grants g cross join public.lynxr_billing_plans p
     where g.creator_id = p_creator and g.feature = 'complimentary_pro'
       and g.granted_at <= now() and g.granted_at > now() - interval '30 days'
       and p.code = 'pro'
    union all
    select 2, l.granted, l.period_days, coalesce(f.daily_max, 0), 'free'
      from public.lynxr_allowance l left join public.lynxr_billing_plans f on f.code = 'free'
     where l.id = p_creator
    union all
    select 3, f.granted, f.period_days, f.daily_max, 'free'
      from public.lynxr_billing_plans f where f.code = 'free'
  ) s order by rk limit 1;
$$;
revoke all on function public.entitlement_for(uuid) from public, anon, authenticated;
grant execute on function public.entitlement_for(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- (d) features_for — the plan's features, plus any one-off grants
-- ---------------------------------------------------------------------------
create or replace function public.features_for(p_creator uuid)
returns text[] language sql stable security definer set search_path = ''
as $$
  select coalesce(array(
    select distinct f from (
      select unnest(p.features) as f
        from public.lynxr_billing b
        join public.lynxr_billing_plans p on p.code = b.plan_code
       where b.creator_id = p_creator and b.status in ('active','trialing','past_due')
      union
      select g.feature from public.lynxr_feature_grants g where g.creator_id = p_creator
        and (g.feature <> 'complimentary_pro' or
             (g.granted_at <= now() and g.granted_at > now() - interval '30 days'))
      union
      select unnest(p.features) from public.lynxr_feature_grants g
        cross join public.lynxr_billing_plans p
       where g.creator_id = p_creator and g.feature = 'complimentary_pro'
         and g.granted_at <= now() and g.granted_at > now() - interval '30 days'
         and p.code = 'pro'
    ) s order by f
  ), '{}');
$$;
revoke all on function public.features_for(uuid) from public, anon, authenticated;
grant execute on function public.features_for(uuid) to service_role;


notify pgrst, 'reload schema';
commit;
