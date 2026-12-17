#!/usr/bin/env python3
"""Integration tests for supabase/migrations/20261217171500_feedback_triage_and_resolution.sql.

Runs the additive migration inside a rolled-back transaction against the local
Supabase Postgres container so schema changes, triggers, RLS privacy boundaries,
staff RPCs, retention purge, and delete_own_account() compatibility are verified
without modifying persistent state.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / "supabase" / "migrations" / "20261217171500_feedback_triage_and_resolution.sql"
CONTAINER = os.environ.get("LYNX_PG_CONTAINER", "supabase_db_lynxr-ios-local")


def strip_outer_tx(sql: str) -> str:
    lines = sql.splitlines()
    out = []
    for line in lines:
        stripped = line.strip().lower()
        if stripped in {"begin;", "commit;"}:
            continue
        out.append(line)
    return "\n".join(out)


def build_test_sql(migration_body: str) -> str:
    # Execute migration twice in one transaction to verify idempotency, then test
    # constraints, triggers, RLS boundaries, staff RPCs, retention, and deletion.
    return f"""
BEGIN;

{migration_body}

{migration_body}

-- Fixture UUIDs scoped to this transaction
DO $$
DECLARE
  v_a uuid := 'aaaaaaaa-1111-4111-8111-111111111111';
  v_b uuid := 'bbbbbbbb-2222-4222-8222-222222222222';
  v_staff uuid := 'cccccccc-3333-4333-8333-333333333333';
  v_old_detached uuid := 'dddddddd-4444-4444-8444-444444444444';
  v_recent_detached uuid := 'eeeeeeee-5555-4555-8555-555555555555';
  v_old_linked uuid := 'ffffffff-6666-4666-8666-666666666666';
  v_b_row uuid := '99999999-7777-4777-8777-777777777777';
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES
    (v_a, 'fb-test-a@example.com'),
    (v_b, 'fb-test-b@example.com'),
    (v_staff, 'fb-test-staff@example.com')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.lynxr_staff (id)
  VALUES (v_staff)
  ON CONFLICT (id) DO NOTHING;

  -- Legacy detached > 90d (eligible for purge)
  INSERT INTO public.lynxr_feedback (id, creator_id, email, kind, message, page, created_at)
  VALUES (
    v_old_detached,
    NULL,
    'legacy@example.com',
    'broken',
    'Old Safari bug',
    '/creator',
    now() - interval '120 days'
  );

  -- Recent detached < 30d (must NOT be purged)
  INSERT INTO public.lynxr_feedback (id, creator_id, email, kind, message, page, created_at)
  VALUES (
    v_recent_detached,
    NULL,
    '',
    'idea',
    'Recent suggestion',
    '/creator',
    now() - interval '10 days'
  );

  -- Linked > 90d (must NOT be purged by detached cleanup)
  INSERT INTO public.lynxr_feedback (id, creator_id, email, kind, message, page, created_at)
  VALUES (
    v_old_linked,
    v_a,
    'a@example.com',
    'idea',
    '{{"version":1,"category":"request","message":"Add dark waveforms","consent":true}}',
    '/studio',
    now() - interval '120 days'
  );

  -- B linked row to verify delete_own_account() removes it cleanly
  INSERT INTO public.lynxr_feedback (id, creator_id, email, kind, message, page)
  VALUES (
    v_b_row,
    v_b,
    '',
    'idea',
    '{{"version":1,"category":"rating","rating":5,"message":"Great script","consent":true}}',
    '/script'
  );

  -- Verify trigger derivation for legacy and structured inserts
  IF (SELECT category FROM public.lynxr_feedback WHERE id = v_old_detached) <> 'bug' THEN
    RAISE EXCEPTION 'Expected broken legacy row to derive bug category';
  END IF;
  IF (SELECT category FROM public.lynxr_feedback WHERE id = v_recent_detached) <> 'legacy' THEN
    RAISE EXCEPTION 'Expected idea legacy row to derive legacy category';
  END IF;
  IF (SELECT category FROM public.lynxr_feedback WHERE id = v_old_linked) <> 'request' THEN
    RAISE EXCEPTION 'Expected v1 request envelope to derive request category';
  END IF;
  IF (SELECT category FROM public.lynxr_feedback WHERE id = v_b_row) <> 'rating' THEN
    RAISE EXCEPTION 'Expected v1 rating envelope to derive rating category';
  END IF;
END $$;

-- 1) Creator A writes with spoofed triage fields -> trigger forces status='new', priority='normal', cleared resolution
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{{"sub":"aaaaaaaa-1111-4111-8111-111111111111","role":"authenticated"}}';

INSERT INTO public.lynxr_feedback (
  id, creator_id, email, kind, category, status, priority, resolution_note, action_ref, resolved_by, message, page
) VALUES (
  '12121212-1111-4111-8111-111111111111',
  'aaaaaaaa-1111-4111-8111-111111111111',
  'creator-a@example.com',
  'idea',
  'correction',
  'resolved',
  'urgent',
  'forged note',
  'forged PR',
  'aaaaaaaa-1111-4111-8111-111111111111',
  '{{"version":1,"category":"correction","message":"Hook was too long","consent":true}}',
  '/script'
);

-- Creator A cannot select from lynxr_feedback directly (privacy preserved)
DO $$
DECLARE
  v_cnt int;
  v_err text;
BEGIN
  SELECT count(*) INTO v_cnt FROM public.lynxr_feedback;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'Non-staff creator must not read lynxr_feedback directly (got %)', v_cnt;
  END IF;

  -- Creator A cannot insert under Creator B's UID
  BEGIN
    INSERT INTO public.lynxr_feedback (creator_id, kind, message)
    VALUES ('bbbbbbbb-2222-4222-8222-222222222222', 'idea', 'spoof');
    RAISE EXCEPTION 'Expected RLS error inserting for another creator_id';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Non-staff cannot invoke staff RPCs
  BEGIN
    PERFORM public.staff_feedback_list(NULL, NULL, 50);
    RAISE EXCEPTION 'Expected forbidden from staff_feedback_list';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    IF v_err NOT LIKE '%forbidden%' THEN
      RAISE EXCEPTION 'Unexpected error on staff_feedback_list: %', v_err;
    END IF;
  END;

  BEGIN
    PERFORM public.staff_update_feedback('12121212-1111-4111-8111-111111111111', 'triaged', 'high', 'x', 'y');
    RAISE EXCEPTION 'Expected forbidden from staff_update_feedback';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    IF v_err NOT LIKE '%forbidden%' THEN
      RAISE EXCEPTION 'Unexpected error on staff_update_feedback: %', v_err;
    END IF;
  END;

  BEGIN
    PERFORM public.staff_purge_detached_feedback(90);
    RAISE EXCEPTION 'Expected forbidden from staff_purge_detached_feedback';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    IF v_err NOT LIKE '%forbidden%' THEN
      RAISE EXCEPTION 'Unexpected error on staff_purge_detached_feedback: %', v_err;
    END IF;
  END;
END $$;

-- 2) Staff user verifies forced defaults, triages, resolves, reopens, and purges old detached rows
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{{"sub":"cccccccc-3333-4333-8333-333333333333","role":"authenticated"}}';

DO $$
DECLARE
  v_a_id uuid := '12121212-1111-4111-8111-111111111111';
  v_list jsonb;
  v_row jsonb;
  v_res jsonb;
  v_purge jsonb;
BEGIN
  SELECT public.staff_feedback_list(NULL, 'correction', 50) INTO v_list;
  SELECT elem INTO v_row
    FROM jsonb_array_elements(v_list) elem
   WHERE elem->>'id' = v_a_id::text
   LIMIT 1;

  IF v_row IS NULL THEN
    RAISE EXCEPTION 'Inserted correction row missing from staff_feedback_list';
  END IF;
  IF (v_row->>'status') <> 'new' OR (v_row->>'priority') <> 'normal'
     OR coalesce(v_row->>'resolution_note', '') <> '' OR (v_row->>'resolved_by') IS NOT NULL THEN
    RAISE EXCEPTION 'Trigger failed to strip forged creator triage fields: %', v_row;
  END IF;

  -- Triage -> resolved sets resolved_at & resolved_by
  SELECT public.staff_update_feedback(v_a_id, 'resolved', 'high', 'Shortened hook template', 'PR #99') INTO v_res;
  IF coalesce((v_res->>'ok')::boolean, false) IS NOT TRUE
     OR (v_res->>'status') <> 'resolved'
     OR (v_res->>'priority') <> 'high'
     OR (v_res->>'resolved_at') IS NULL THEN
    RAISE EXCEPTION 'Unexpected staff_update_feedback resolve payload: %', v_res;
  END IF;

  -- Reopen -> clears resolved_at & resolved_by
  SELECT public.staff_update_feedback(v_a_id, 'in_progress', 'urgent', 'Reopened in QA', 'PR #99') INTO v_res;
  IF coalesce((v_res->>'ok')::boolean, false) IS NOT TRUE
     OR (v_res->>'status') <> 'in_progress'
     OR (v_res->>'resolved_at') IS NOT NULL THEN
    RAISE EXCEPTION 'Reopen failed to clear resolved_at: %', v_res;
  END IF;

  -- Guard < 30 days on purge
  SELECT public.staff_purge_detached_feedback(14) INTO v_purge;
  IF coalesce((v_purge->>'ok')::boolean, true) IS NOT FALSE OR (v_purge->>'why') <> 'min_30_days' THEN
    RAISE EXCEPTION 'Expected min_30_days guard: %', v_purge;
  END IF;

  -- Purge detached > 90d removes v_old_detached only
  SELECT public.staff_purge_detached_feedback(90) INTO v_purge;
  IF coalesce((v_purge->>'ok')::boolean, false) IS NOT TRUE OR (v_purge->>'deleted')::int < 1 THEN
    RAISE EXCEPTION 'Expected at least 1 purged detached row: %', v_purge;
  END IF;
END $$;

-- Check exact rows kept vs purged as superuser
RESET ROLE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.lynxr_feedback WHERE id = 'dddddddd-4444-4444-8444-444444444444') THEN
    RAISE EXCEPTION 'Old detached row should have been purged';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lynxr_feedback WHERE id = 'eeeeeeee-5555-4555-8555-555555555555') THEN
    RAISE EXCEPTION 'Recent detached row should have been retained';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lynxr_feedback WHERE id = 'ffffffff-6666-4666-8666-666666666666') THEN
    RAISE EXCEPTION 'Old linked creator row must never be deleted by detached cleanup';
  END IF;
END $$;

-- 3) Verify Creator B delete_own_account() cleans up their linked feedback row
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{{"sub":"bbbbbbbb-2222-4222-8222-222222222222","role":"authenticated"}}';
SELECT public.delete_own_account();

RESET ROLE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.lynxr_feedback WHERE id = '99999999-7777-4777-8777-777777777777') THEN
    RAISE EXCEPTION 'delete_own_account() did not delete Creator B feedback row';
  END IF;
END $$;

SELECT 'ALL_DB_FEEDBACK_TESTS_PASSED' AS result;

ROLLBACK;
"""


def main() -> int:
    if not MIGRATION.is_file():
        print(f"FAIL: missing migration {MIGRATION}", file=sys.stderr)
        return 1

    ps = subprocess.run(
        ["docker", "inspect", "-f", "{{.State.Running}}", CONTAINER],
        capture_output=True,
        text=True,
    )
    if ps.returncode != 0 or ps.stdout.strip() != "true":
        print(f"FAIL: Postgres container {CONTAINER!r} is not running.", file=sys.stderr)
        return 1

    body = strip_outer_tx(MIGRATION.read_text("utf-8"))
    sql = build_test_sql(body)
    proc = subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            CONTAINER,
            "psql",
            "-U",
            "postgres",
            "-d",
            "postgres",
            "-v",
            "ON_ERROR_STOP=1",
            "-qAt",
        ],
        input=sql,
        text=True,
        capture_output=True,
    )
    if proc.returncode != 0:
        print(proc.stdout)
        print(proc.stderr, file=sys.stderr)
        return proc.returncode

    if "ALL_DB_FEEDBACK_TESTS_PASSED" not in proc.stdout:
        print("FAIL: sentinel ALL_DB_FEEDBACK_TESTS_PASSED not observed", file=sys.stderr)
        print(proc.stdout)
        return 1

    print("ok    feedback triage migration + RLS + RPC + retention + delete_own_account (rolled back cleanly)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
