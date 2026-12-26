-- Lynxr account limits: free scripts per email address and per phone, the sign-up
-- check,
-- usage alerts and pausing an account.
-- Dashboard → SQL Editor → New query → paste → Run. Safe to re-run.
--
-- RUN ORDER: billing.sql, invites.sql and delete_account.sql first (all live), then
-- this file, then blocked_email_domains.sql. RE-RUNNING billing.sql PUTS ITS OWN
-- entitlement_for() AND allowance_state() BACK, so run this file again after it.
--
-- APPLYING THIS FILE CHANGES NOTHING FOR ANYONE. Every rule reads its number or its
-- start date from the one row of lynxr_limits, and every one of them is seeded null,
-- which means off. The values are set in the SQL editor and never written here,
-- because this repo is public. Pausing works at once; nobody starts out paused.
--
-- Undo: set every column of lynxr_limits back to null, or re-run billing.sql.

-- ---------------------------------------------------------------------------
-- (a) SETTINGS AND TABLES. RLS on, no policies: service role and the functions below only.
-- ---------------------------------------------------------------------------
create table if not exists public.lynxr_limits (
  id                 int primary key default 1 check (id = 1),
  person_from        timestamptz,                         -- accounts created from here share free scripts per email address
  phone_from         timestamptz,                         -- accounts created from here need a checked phone for free scripts
  phone_accounts     int check (phone_accounts between 1 and 3), -- accounts with free scripts per phone; null is 3, the most Apple's two marks can count
  signup_ip_max      int check (signup_ip_max > 0),       -- new accounts per network inside signup_ip_hours
  signup_ip_hours    int check (signup_ip_hours between 1 and 48),
  alert_account_24h  int check (alert_account_24h > 0),   -- one account's scripts in 24 hours
  alert_day_min      int check (alert_day_min > 0),       -- never alert on a day smaller than this
  alert_day_times    numeric check (alert_day_times > 1), -- times the usual day
  alert_signups_24h  int check (alert_signups_24h > 0),
  -- Mixed into every hash below, made here, never shown. Changing it forgets every hash.
  salt               text not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
insert into public.lynxr_limits (id) values (1) on conflict (id) do nothing;

-- One row per free script, filed under a one-way hash of the email address. It has no
-- account id and no foreign key, so it outlives the account. Rows go after 12 months.
create table if not exists public.lynxr_free_uses (
  adaptation_id text primary key,
  email_key     text not null,
  used_at       timestamptz not null
);
create index if not exists lynxr_free_uses_key_idx on public.lynxr_free_uses (email_key, used_at);

-- What Apple said about the phone. No phone identifier: Apple never gives one. `mark` is
-- the count this account is writing to Apple while it is 'pending'.
create table if not exists public.lynxr_phone_checks (
  creator_id uuid primary key references auth.users(id) on delete cascade,
  state      text not null check (state in ('pending', 'fresh', 'used')),
  mark       int,
  checked_at timestamptz not null default now()
);

-- No foreign key: a pause outlives the account, like the hash beside it.
create table if not exists public.lynxr_account_pauses (
  creator_id uuid primary key,
  email_key  text,
  note       text not null default '',
  paused_by  uuid,
  paused_at  timestamptz not null default now()
);
create index if not exists lynxr_account_pauses_key_idx on public.lynxr_account_pauses (email_key);

create table if not exists public.lynxr_blocked_email_domains (domain text primary key);

-- Networks as hashes, kept two days. `outcome` is allowed | domain | network.
create table if not exists public.lynxr_signup_checks (
  id      bigint generated always as identity primary key,
  ip_key  text,
  outcome text not null,
  at      timestamptz not null default now()
);
create index if not exists lynxr_signup_checks_idx on public.lynxr_signup_checks (at, ip_key);

alter table public.lynxr_limits                enable row level security;
alter table public.lynxr_free_uses             enable row level security;
alter table public.lynxr_phone_checks          enable row level security;
alter table public.lynxr_account_pauses        enable row level security;
alter table public.lynxr_blocked_email_domains enable row level security;
alter table public.lynxr_signup_checks         enable row level security;
revoke all on public.lynxr_limits, public.lynxr_free_uses, public.lynxr_phone_checks, public.lynxr_account_pauses,
              public.lynxr_blocked_email_domains, public.lynxr_signup_checks from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- (b) HASHES
-- ---------------------------------------------------------------------------
create or replace function public.limit_hash(p_value text)
returns text language sql stable security definer set search_path = ''
as $$
  select case when coalesce(p_value, '') = '' then null
              else encode(sha256(convert_to(l.salt || '|' || p_value, 'UTF8')), 'hex') end
    from public.lynxr_limits l where l.id = 1;
$$;

-- One mailbox, one key: case, a +tag and Gmail's dots don't make a different person.
create or replace function public.email_key(p_email text)
returns text language sql stable security definer set search_path = ''
as $$
  select public.limit_hash(
    case when dom in ('gmail.com', 'googlemail.com') then replace(loc, '.', '') || '@gmail.com'
         when loc = '' or dom = '' then null
         else loc || '@' || dom end)
  from (select split_part(regexp_replace(lower(trim(p_email)), '@[^@]*$', ''), '+', 1) as loc,
               substring(lower(trim(p_email)) from '@([^@]*)$') as dom) e;
$$;
revoke all on function public.limit_hash(text) from public, anon, authenticated;
revoke all on function public.email_key(text)  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- (c) THE FREE-USE RECORD, kept in step with lynxr_script_charges
-- ---------------------------------------------------------------------------
-- Triggers, so charge_scripts() and refund_script() stay exactly as they are. A
-- problem in here must never stop a script being charged or refunded: it warns.
create or replace function public.note_free_use()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select e.plan_code from public.entitlement_for(new.creator_id) e) = 'free' then
      insert into public.lynxr_free_uses (adaptation_id, email_key, used_at)
      select new.adaptation_id, public.email_key(u.email), new.charged_at
        from auth.users u where u.id = new.creator_id and public.email_key(u.email) is not null
      on conflict (adaptation_id) do nothing;
    end if;
  elsif exists (select 1 from auth.users u where u.id = old.creator_id) then
    -- The account is still here, so this is a refund. When the whole account is being
    -- deleted its row is already gone, and the record stays.
    delete from public.lynxr_free_uses where adaptation_id = old.adaptation_id;
  end if;
  return null;
exception when others then
  raise warning 'note_free_use: %', sqlerrm;
  return null;
end $$;
revoke all on function public.note_free_use() from public, anon, authenticated;
drop trigger if exists lynxr_note_free_use on public.lynxr_script_charges;
create trigger lynxr_note_free_use after insert or delete on public.lynxr_script_charges
  for each row execute function public.note_free_use();

-- ---------------------------------------------------------------------------
-- (d) WHO IS ON HOLD, AND WHAT THEY MAY SPEND
-- ---------------------------------------------------------------------------
create or replace function public.is_paused(p_creator uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.lynxr_account_pauses p where p.creator_id = p_creator)
      or exists (select 1 from auth.users u join public.lynxr_account_pauses p on p.email_key = public.email_key(u.email)
                  where u.id = p_creator);
$$;
revoke all on function public.is_paused(uuid) from public, anon, authenticated;

-- 'phone_unchecked' | 'phone_used' | null, for an account on the plain free tier.
create or replace function public.phone_hold(p_creator uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case c.state when 'fresh' then null when 'used' then 'phone_used' else 'phone_unchecked' end
    from public.lynxr_limits l
    join auth.users u on u.id = p_creator and u.created_at >= l.phone_from
    left join public.lynxr_phone_checks c on c.creator_id = u.id
   where l.id = 1;
$$;
revoke all on function public.phone_hold(uuid) from public, anon, authenticated;

-- billing.sql's function with three things added: a pause gives any plan nothing, a
-- phone hold gives the free tier nothing, and free scripts already written under the
-- same email address come off the free tier. A paid plan, a complimentary grant and a
-- lynxr_allowance row (the way to help someone by hand) are touched by the pause only.
create or replace function public.entitlement_for(p_creator uuid)
returns table (granted int, period_days int, daily_max int, plan_code text)
language sql stable security definer set search_path = ''
as $$
  select case
           when public.is_paused(p_creator) then 0
           when s.rk < 3 then s.granted
           when public.phone_hold(p_creator) is not null then 0
           else greatest(s.granted - (
             select count(*)::int
               from public.lynxr_limits l
               join auth.users u on u.id = p_creator and u.created_at >= l.person_from
               join public.lynxr_free_uses f on f.email_key = public.email_key(u.email)
              where l.id = 1
                and (s.period_days = 0 or f.used_at > now() - make_interval(days => s.period_days))
                and not exists (select 1 from public.lynxr_script_charges c
                                 where c.adaptation_id = f.adaptation_id and c.creator_id = p_creator)), 0)
         end, s.period_days, s.daily_max, s.plan_code
  from (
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
    order by rk limit 1
  ) s;
$$;
revoke all on function public.entitlement_for(uuid) from public, anon, authenticated;
grant execute on function public.entitlement_for(uuid) to service_role;

-- Why an account has no room, when the reason isn't its own use:
-- 'paused' | 'phone_unchecked' | 'phone_used' | 'free_used' | null.
create or replace function public.account_hold(p_creator uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when public.is_paused(p_creator) then 'paused'
    when e.plan_code <> 'free' or e.granted > 0
      or exists (select 1 from public.lynxr_allowance a where a.id = p_creator) then null
    else coalesce(public.phone_hold(p_creator),
                  case when f.granted > 0 then 'free_used' end) end
  from public.entitlement_for(p_creator) e
  left join public.lynxr_billing_plans f on f.code = 'free';
$$;
revoke all on function public.account_hold(uuid) from public, anon, authenticated;
grant execute on function public.account_hold(uuid) to service_role;

-- billing.sql's allowance_state() under another name, plus `hold`. Its body stays in
-- one place: this renames it once, then wraps it. Re-running billing.sql puts a fresh
-- allowance_state() back, and re-running this file wraps that one.
do $$
begin
  if position('allowance_numbers' in pg_get_functiondef('public.allowance_state(uuid)'::regprocedure)) = 0 then
    drop function if exists public.allowance_numbers(uuid);
    alter function public.allowance_state(uuid) rename to allowance_numbers;
  end if;
end $$;
create or replace function public.allowance_state(p_creator uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select public.allowance_numbers(p_creator) || jsonb_build_object('hold', public.account_hold(p_creator));
$$;
revoke all on function public.allowance_numbers(uuid) from public, anon, authenticated;
revoke all on function public.allowance_state(uuid)   from public, anon, authenticated;
grant execute on function public.allowance_state(uuid) to service_role;

-- Scripts charged before this file existed, for accounts on the free tier now.
insert into public.lynxr_free_uses (adaptation_id, email_key, used_at)
select c.adaptation_id, public.email_key(u.email), c.charged_at
  from public.lynxr_script_charges c join auth.users u on u.id = c.creator_id
 where c.charged_at > now() - interval '12 months' and public.email_key(u.email) is not null
   and (select e.plan_code from public.entitlement_for(c.creator_id) e) = 'free'
on conflict (adaptation_id) do nothing;

-- ---------------------------------------------------------------------------
-- (e) THE PHONE CHECK. Called only by the phone-check Edge Function.
-- ---------------------------------------------------------------------------
-- With no count it reads. With p_count (how many accounts already had free scripts on this
-- phone, from Apple) it decides: 'used' when the phone is full, else 'pending' with the
-- new count to write. p_done says Apple has it. 'fresh' and 'used' are never changed.
create or replace function public.phone_check(p_creator uuid, p_count int default null, p_done boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  c     public.lynxr_phone_checks%rowtype;
  v_max int := coalesce((select l.phone_accounts from public.lynxr_limits l where l.id = 1), 3);
begin
  select * into c from public.lynxr_phone_checks where creator_id = p_creator for update;
  if p_done then
    update public.lynxr_phone_checks set state = 'fresh', checked_at = now()
     where creator_id = p_creator and state = 'pending' returning * into c;
    if not found then select * into c from public.lynxr_phone_checks where creator_id = p_creator; end if;
  elsif p_count is not null and coalesce(c.state, 'pending') = 'pending' then
    -- Apple already holds the count this account was writing: the last try got there and
    -- only its answer was lost.
    if c.state = 'pending' and p_count >= c.mark then c.state := 'fresh';
    elsif p_count >= v_max then c.state := 'used';
    else c.state := 'pending'; c.mark := p_count + 1; end if;
    insert into public.lynxr_phone_checks as t (creator_id, state, mark) values (p_creator, c.state, c.mark)
    on conflict (creator_id) do update set state = excluded.state, mark = excluded.mark, checked_at = now()
      where t.state = 'pending'
    returning * into c;
  end if;
  return jsonb_build_object('state', c.state, 'mark', c.mark);
end $$;
revoke all on function public.phone_check(uuid, int, boolean) from public, anon, authenticated;
grant execute on function public.phone_check(uuid, int, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- (f) THE SIGN-UP CHECK
-- ---------------------------------------------------------------------------
-- Turn on: Authentication → Hooks → Before User Created → Postgres → public.check_signup.
-- It runs for email, Apple and Google sign-ups, and never for signing in. A fault in
-- here lets the person in, like the invite gate: a broken check must not close sign-up.
create or replace function public.check_signup(event jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  l      public.lynxr_limits%rowtype;
  dom    text := lower(substring(trim(event->'user'->>'email') from '@([^@]*)$'));
  v_ip   text := nullif(event->'metadata'->>'ip_address', '');
  v_key  text;
begin
  select * into l from public.lynxr_limits where id = 1;
  if v_ip is not null then
    -- An IPv6 connection holds a whole /64, so that is one network.
    v_key := public.limit_hash(case when family(v_ip::inet) = 6
      then network(set_masklen(v_ip::inet, 64))::text else host(v_ip::inet) end);
  end if;

  -- The domain itself or any parent of it.
  if exists (
    select 1 from generate_series(1, array_length(string_to_array(dom, '.'), 1)) i
      join public.lynxr_blocked_email_domains b
        on b.domain = array_to_string((string_to_array(dom, '.'))[i:], '.')) then
    insert into public.lynxr_signup_checks (ip_key, outcome) values (v_key, 'domain');
    return jsonb_build_object('error', jsonb_build_object('http_code', 403,
      'message', 'Temporary email addresses don''t work here. Use your regular email.'));
  end if;

  if v_key is not null and l.signup_ip_max is not null and (
       select count(*) from public.lynxr_signup_checks c
        where c.ip_key = v_key and c.outcome = 'allowed'
          and c.at > now() - make_interval(hours => coalesce(l.signup_ip_hours, 24))) >= l.signup_ip_max then
    insert into public.lynxr_signup_checks (ip_key, outcome) values (v_key, 'network');
    return jsonb_build_object('error', jsonb_build_object('http_code', 429,
      'message', 'Too many new accounts from this connection. Try again later.'));
  end if;

  insert into public.lynxr_signup_checks (ip_key, outcome) values (v_key, 'allowed');
  return '{}'::jsonb;
exception when others then
  raise warning 'check_signup: %', sqlerrm;
  return '{}'::jsonb;
end $$;
revoke all on function public.check_signup(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.check_signup(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- (g) ALERTS. pipeline/watchdog.py asks on every check and pages the owner's phone.
-- ---------------------------------------------------------------------------
-- Only what is over a limit comes back, with 8-character ids and no emails.
create or replace function public.usage_alerts()
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  l       public.lynxr_limits%rowtype;
  v_day   int;
  v_usual numeric;
  v_new   int;
  r       jsonb := '{}'::jsonb;
begin
  delete from public.lynxr_signup_checks where at < now() - interval '2 days';
  delete from public.lynxr_free_uses where used_at < now() - interval '12 months';
  select * into l from public.lynxr_limits where id = 1;

  select r || jsonb_build_object('accounts', coalesce(jsonb_agg(jsonb_build_object('id8', left(b.creator_id::text, 8), 'n', b.n)), '[]'::jsonb))
    into r
    from (select c.creator_id, count(*) as n from public.lynxr_script_charges c
           where c.charged_at > now() - interval '24 hours' and not public.is_paused(c.creator_id)
           group by c.creator_id having count(*) >= l.alert_account_24h) b;

  select count(*) filter (where c.charged_at > now() - interval '24 hours'),
         count(*) filter (where c.charged_at <= now() - interval '24 hours') / 14.0
    into v_day, v_usual
    from public.lynxr_script_charges c where c.charged_at > now() - interval '15 days';
  if v_day >= l.alert_day_min and v_day >= v_usual * l.alert_day_times then
    r := r || jsonb_build_object('day', jsonb_build_object('n', v_day, 'usual', round(v_usual, 1)));
  end if;

  select count(*) into v_new from auth.users u where u.created_at > now() - interval '24 hours';
  if v_new >= l.alert_signups_24h then
    r := r || jsonb_build_object('signups', jsonb_build_object('n', v_new, 'blocked',
      (select count(*) from public.lynxr_signup_checks where outcome <> 'allowed' and at > now() - interval '24 hours')));
  end if;
  return r;
end $$;
revoke all on function public.usage_alerts() from public, anon, authenticated;
grant execute on function public.usage_alerts() to service_role;

-- ---------------------------------------------------------------------------
-- (h) THE AGENCY APP: who wrote the most today, and the pause button. Staff only.
-- ---------------------------------------------------------------------------
create or replace function public.staff_busy_accounts()
returns table (creator_id uuid, email text, plan_code text, used_24h bigint, used_30d bigint, paused_at timestamptz, note text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_staff() then raise exception 'not staff' using errcode = '42501'; end if;
  return query
  with used as (
    select c.creator_id as id, count(*) filter (where c.charged_at > now() - interval '24 hours') as d1, count(*) as d30
      from public.lynxr_script_charges c where c.charged_at > now() - interval '30 days' group by c.creator_id
  ), top as (
    select id from used where d1 > 0 order by d1 desc, d30 desc limit 10
  )
  select i.id, u.email::text, (select e.plan_code from public.entitlement_for(i.id) e where u.id is not null),
         coalesce(s.d1, 0), coalesce(s.d30, 0), p.paused_at, p.note
    from (select id from top union select a.creator_id from public.lynxr_account_pauses a) i
    left join auth.users u on u.id = i.id
    left join used s on s.id = i.id
    left join public.lynxr_account_pauses p on p.creator_id = i.id
   order by (p.paused_at is not null) desc, coalesce(s.d1, 0) desc, coalesce(s.d30, 0) desc;
end $$;

create or replace function public.staff_pause_account(p_creator uuid, p_paused boolean, p_note text default '')
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.is_staff() then raise exception 'not staff' using errcode = '42501'; end if;
  if p_paused then
    if not exists (select 1 from auth.users where id = p_creator) then raise exception 'no such account'; end if;
    insert into public.lynxr_account_pauses (creator_id, email_key, note, paused_by)
    select u.id, public.email_key(u.email), left(coalesce(p_note, ''), 200), auth.uid() from auth.users u where u.id = p_creator
    on conflict (creator_id) do nothing;
  else
    -- Every pause that reaches this account, including one made on an earlier account with the same address.
    delete from public.lynxr_account_pauses p
     where p.creator_id = p_creator
        or p.email_key = (select public.email_key(u.email) from auth.users u where u.id = p_creator);
  end if;
end $$;
revoke all on function public.staff_busy_accounts() from public, anon;
revoke all on function public.staff_pause_account(uuid, boolean, text) from public, anon;
grant execute on function public.staff_busy_accounts() to authenticated;
grant execute on function public.staff_pause_account(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
