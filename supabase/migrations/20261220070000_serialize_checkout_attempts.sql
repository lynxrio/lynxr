-- Coordinated source-only rollout. Separate staging and production approval required.
-- Additive source contract, service-only. No production execution authorized.
-- Stores reconciliation identifiers only; never URLs, credentials or payment data.
create table if not exists public.lynxr_checkout_attempts (
  creator_id uuid primary key references auth.users(id) on delete restrict,
  attempt_id uuid not null unique,
  plan_code text not null references public.lynxr_billing_plans(code),
  provider_price_id text not null,
  state text not null check(state in ('initializing','unknown','open','complete','expired')),
  provider_session_id text unique check(provider_session_id ~ '^cs_[A-Za-z0-9_]{1,200}$'),
  provider_subscription_id text check(provider_subscription_id ~ '^sub_[A-Za-z0-9]{1,200}$'),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.lynxr_checkout_attempts enable row level security;
revoke all on public.lynxr_checkout_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.lynxr_checkout_attempts to service_role;

create or replace function public.begin_checkout_attempt(p_creator uuid, p_plan text)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare
  a public.lynxr_checkout_attempts;
  b public.lynxr_billing;
  price text;
  fresh uuid;
begin
  if p_plan not in ('pro','max') or p_plan is null then raise exception 'unknown_plan'; end if;
  -- Serialize with account deletion and every first-checkout claim for this owner.
  perform 1 from auth.users where id=p_creator for update;
  if not found then raise exception 'owner_missing'; end if;
  select * into b from public.lynxr_billing where creator_id=p_creator;
  if b.provider='stripe' and b.status in ('active','trialing','past_due','paused','incomplete','unpaid') then
    return jsonb_build_object('result','already_subscribed');
  end if;
  select provider_price_id into price from public.lynxr_billing_plans where code=p_plan;
  select * into a from public.lynxr_checkout_attempts where creator_id=p_creator;
  if a.creator_id is not null and a.state<>'expired'
     and not coalesce((a.state='complete' and a.provider_subscription_id is not null
              and b.provider='stripe' and b.provider_subscription_id=a.provider_subscription_id
              and b.status in ('canceled','refunded')),false) then
    return jsonb_build_object('result',case when a.provider_session_id is not null then 'resume' else 'checkout_pending' end,
      'attemptId',a.attempt_id,'sessionId',a.provider_session_id,'plan',a.plan_code,'priceId',a.provider_price_id,
      'canResume',a.plan_code=p_plan and price is not null and price<>'' and a.provider_price_id=price);
  end if;
  if price is null or price='' then return jsonb_build_object('result','not_for_sale'); end if;
  fresh := gen_random_uuid();
  insert into public.lynxr_checkout_attempts(creator_id,attempt_id,plan_code,provider_price_id,state)
    values(p_creator,fresh,p_plan,price,'initializing')
    on conflict(creator_id) do update set attempt_id=excluded.attempt_id,plan_code=excluded.plan_code,
      provider_price_id=excluded.provider_price_id,state='initializing',provider_session_id=null,
      provider_subscription_id=null,expires_at=null,created_at=now(),updated_at=now();
  return jsonb_build_object('result','created','attemptId',fresh,'priceId',price,'plan',p_plan,
    'customerId',b.provider_customer_id);
end $$;

create or replace function public.record_checkout_session(
  p_creator uuid,p_attempt uuid,p_session text,p_state text,p_subscription text,p_expires timestamptz
)
returns void language plpgsql security definer set search_path=public,auth as $$
declare a public.lynxr_checkout_attempts;
begin
  perform 1 from auth.users where id=p_creator for update;
  if not found then raise exception 'owner_missing'; end if;
  select * into a from public.lynxr_checkout_attempts where creator_id=p_creator and attempt_id=p_attempt;
  if a.creator_id is null then raise exception 'checkout_conflict'; end if;
  if p_session is null or p_session !~ '^cs_[A-Za-z0-9_]{1,200}$'
     or p_state is null or p_state not in ('open','complete','expired')
     or p_subscription is not null and p_subscription !~ '^sub_[A-Za-z0-9]{1,200}$'
     or p_expires is null or not isfinite(p_expires)
     or a.provider_session_id is not null and a.provider_session_id<>p_session
     or a.provider_subscription_id is not null and p_subscription is distinct from a.provider_subscription_id
     or a.state='expired' and p_state<>'expired'
     or a.state='complete' and p_state<>'complete' then raise exception 'checkout_conflict'; end if;
  update public.lynxr_checkout_attempts set state=p_state,provider_session_id=p_session,
    provider_subscription_id=coalesce(p_subscription,provider_subscription_id),expires_at=p_expires,updated_at=now()
    where creator_id=p_creator and attempt_id=p_attempt;
end $$;

create or replace function public.mark_checkout_uncertain(p_creator uuid,p_attempt uuid,p_session text default null)
returns void language plpgsql security definer set search_path=public,auth as $$
begin
  perform 1 from auth.users where id=p_creator for update;
  if not found then raise exception 'owner_missing'; end if;
  if p_session is not null and p_session !~ '^cs_[A-Za-z0-9_]{1,200}$' then raise exception 'checkout_conflict'; end if;
  -- A late/failed worker must never overwrite a receipt or a newer attempt.
  update public.lynxr_checkout_attempts set state='unknown',
    provider_session_id=coalesce(provider_session_id,p_session),updated_at=now()
    where creator_id=p_creator and attempt_id=p_attempt and state in ('initializing','unknown')
      and (provider_session_id is null or p_session is null or provider_session_id=p_session);
end $$;

revoke all on function public.begin_checkout_attempt(uuid,text) from public,anon,authenticated;
revoke all on function public.record_checkout_session(uuid,uuid,text,text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.mark_checkout_uncertain(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.begin_checkout_attempt(uuid,text) to service_role;
grant execute on function public.record_checkout_session(uuid,uuid,text,text,text,timestamptz) to service_role;
grant execute on function public.mark_checkout_uncertain(uuid,uuid,text) to service_role;

notify pgrst, 'reload schema';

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
