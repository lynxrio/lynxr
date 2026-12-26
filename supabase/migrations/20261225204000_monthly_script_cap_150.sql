-- Enforce backend monthly cap of 150 scripts per rolling 30 days on paid plans
-- (owner requested 2026-12-25). Leaves free tier (3 lifetime) unchanged.

update public.lynxr_billing_plans
   set granted     = 150,
       period_days = 30,
       daily_max   = least(case when daily_max = 0 then 30 else daily_max end, 30),
       updated_at  = now()
 where code in ('pro', 'max');
