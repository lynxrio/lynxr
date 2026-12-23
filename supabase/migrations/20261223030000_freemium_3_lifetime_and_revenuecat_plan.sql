-- Freemium policy update (owner confirmed 2026-12-22):
--   - Free tier: 3 lifetime scripts (period_days = 0)
--   - Paid tier: $29.99/month Unlimited via RevenueCat product `lynxr_unlimited_monthly`
--
-- REVIEW BEFORE APPLYING TO PRODUCTION:
--   1. Check existing rows first:
--        select code, provider_price_id, granted, period_days, daily_max
--          from public.lynxr_billing_plans;
--   2. If any real customer accounts are on the rolling 7-day free tier, confirm
--      whether the Terms' 14-day advance notice applies before changing period_days.
--   3. Because `pro.provider_price_id` may currently hold a Stripe price ID,
--      confirm before overwriting it; alternatively add a dedicated price mapping
--      in `revenuecat-webhook` if both Stripe web and Apple IAP run simultaneously.

update public.lynxr_billing_plans
   set granted     = 3,
       period_days = 0,
       daily_max   = 0,
       updated_at  = now()
 where code = 'free';
