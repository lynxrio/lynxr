-- Free goes from 3 scripts every 7 days to 3 in total.
-- Dashboard → SQL Editor. TWO PARTS, RUN ON TWO DAYS. Run each part once.
--
-- The terms promise current users an email at least 14 days before a change that
-- affects them. So new accounts change first, and current accounts keep what they
-- have until their notice is up. Nothing here touches a paid plan, and scripts already
-- written stay.
--
-- Run billing.sql first (live). Works with or without account_limits.sql.
--
-- Use this INSTEAD of migrations/20261223030000 on the app branch, which changes only
-- the free row: that would end everyone's free scripts the same day, and anyone who has
-- already written 3 would have none left.

-- ---------------------------------------------------------------------------
-- PART 1. The day the new terms go live and the notice is emailed.
-- ---------------------------------------------------------------------------
begin;
-- Every account that exists now keeps 3 per 7 days, as its own row. An account already
-- given scripts by hand is left alone. For a paid account the row waits underneath.
insert into public.lynxr_allowance (id, granted, period_days, note)
select u.id, 3, 7, 'free until notice ends' from auth.users u
on conflict (id) do nothing;
-- Every account made from now on: 3 in total.
update public.lynxr_billing_plans
   set granted = 3, period_days = 0, daily_max = 0, updated_at = now()
 where code = 'free';
commit;

-- ---------------------------------------------------------------------------
-- PART 2. The date in the notice, 14 days or more after the last email went out.
-- ---------------------------------------------------------------------------
-- begin;
-- update public.lynxr_allowance a
--    set granted = 3 + (select count(*) from public.lynxr_script_charges c where c.creator_id = a.id),
--        period_days = 0, note = 'free, 3 more in total', updated_at = now()
--  where a.note = 'free until notice ends';
-- commit;

-- Undo part 1 (before part 2):
--   update public.lynxr_billing_plans set period_days = 7, updated_at = now() where code = 'free';
--   delete from public.lynxr_allowance where note = 'free until notice ends';
