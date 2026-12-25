-- Service-role-only encrypted token vault for Instagram Unified Login.
-- Separated from public.lynxr_instagram_accounts so authenticated RLS reads never touch ciphertext.

begin;

create table if not exists public.lynxr_instagram_tokens (
  creator_id     uuid not null references auth.users(id) on delete cascade,
  ig_account_id  text not null check (ig_account_id ~ '^[0-9]{1,32}$'),
  token_cipher   text not null,
  key_id         text not null check (key_id ~ '^[0-9a-f]{8}$'),
  token_type     text not null default 'bearer',
  expires_at     timestamptz,
  updated_at     timestamptz not null default now(),
  primary key (creator_id, ig_account_id)
);

alter table public.lynxr_instagram_tokens enable row level security;
-- Intentionally NO authenticated policies: accessible strictly by Edge Function service role.

commit;
