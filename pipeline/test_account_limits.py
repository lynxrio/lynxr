"""Checks on supabase/account_limits.sql, run against a throwaway local Postgres.

Never touches a hosted project: it starts its own server in a temp folder, stubs the
few Supabase pieces the SQL needs, and applies the real files in their real order. Run with

    ./venv/bin/python pipeline/test_account_limits.py

Skips (and says so) when no Postgres server binaries are installed. Every number here is
made up for the test; the live ones are set in the database only."""

import glob
import os
import pwd
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BIN = next(iter(sorted(glob.glob("/usr/lib/postgresql/*/bin") + glob.glob("/opt/homebrew/opt/postgresql*/bin"),
                       reverse=True)), None) or (os.path.dirname(shutil.which("initdb") or "") or None)
if not BIN:
    print("skip  no local Postgres (initdb) found")
    sys.exit(0)

FAILS = []
TMP = Path(tempfile.mkdtemp(prefix="lynxr-limits-"))
AS_ROOT = os.geteuid() == 0          # Postgres refuses to run as root
if AS_ROOT:
    who = next((u for u in ("postgres", "nobody") if any(p.pw_name == u for p in pwd.getpwall())), "nobody")
    shutil.chown(TMP, who)


def run(*cmd, **kw):
    if AS_ROOT:
        cmd = ("runuser", "-u", who, "--", *cmd)
    return subprocess.run(cmd, capture_output=True, text=True, cwd=TMP, **kw)


def sql(q, ok=True):
    p = run(f"{BIN}/psql", "-h", str(TMP), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt", input=q)
    if ok and p.returncode:
        raise RuntimeError(p.stderr[-1500:])
    return p.stdout.strip() if ok else p.stderr


def apply(name):
    sql((ROOT / "supabase" / name).read_text())


def check(name, got, want):
    good = got == want
    if not good:
        FAILS.append(name)
    print(f"{'ok  ' if good else 'FAIL'}  {name}: got {got!r}, want {want!r}")


N = [0]


def account(email, days_old=0):
    N[0] += 1
    uid = f"00000000-0000-4000-8000-{N[0]:012d}"
    sql(f"insert into auth.users (id, email, created_at) values ('{uid}', '{email}', now() - interval '{days_old} days')")
    return uid


def charge(uid, *ids):
    out = sql("select public.charge_scripts('%s', array[%s])" % (uid, ",".join(f"'{i}'" for i in ids)))
    return sorted(out.split()) if out else []


def state(uid, key):
    return sql(f"select public.allowance_state('{uid}')->>'{key}'")


def as_user(uid, q, ok=True):
    return sql(f"set test.uid = '{uid}'; set role authenticated; {q}", ok)


STUB = """
create role anon; create role authenticated; create role service_role bypassrls; create role supabase_auth_admin;
create schema auth;
create table auth.users (id uuid primary key, email text, created_at timestamptz not null default now(),
  raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to authenticated;
create table public.lynxr_staff (id uuid primary key);
create function public.is_staff() returns boolean language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.lynxr_staff where id = auth.uid()) $$;
create table public.lynxr_feedback (creator_id uuid);
"""

try:
    r = run(f"{BIN}/initdb", "-D", str(TMP / "db"), "-U", "postgres", "-A", "trust")
    if r.returncode:
        raise RuntimeError(r.stderr)
    r = subprocess.run((["runuser", "-u", who, "--"] if AS_ROOT else []) + [
        f"{BIN}/pg_ctl", "-D", str(TMP / "db"), "-l", str(TMP / "log"), "-w",
        "-o", f"-c listen_addresses='' -k {TMP}", "start"], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, cwd=TMP)
    if r.returncode:
        raise RuntimeError(r.stderr)
    sql(STUB)
    for f in ("allowance_ledger.sql", "billing.sql", "delete_account.sql"):
        apply(f)
    old = account("early@example.com", 40)
    before = sql(f"select public.allowance_state('{old}')")
    check("a script charged before the file exists", charge(old, "old1"), ["old1"])
    apply("account_limits.sql")
    apply("account_limits.sql")           # safe to re-run

    # ---- applying it changes nothing ------------------------------------
    fresh = account("fresh@example.com")
    check("applied and unset: allowance_state is unchanged but for hold",
          sql(f"select (public.allowance_state('{fresh}') - 'hold')::text"), before)
    a = account("sam@example.com")
    check("free tier still writes 3", charge(a, "a1", "a2", "a3", "a4"), ["a1", "a2", "a3"])
    b = account("Sam@Example.com ")
    check("unset: another account is its own", state(b, "granted"), "3")

    # ---- per person ------------------------------------------------------
    sql("update public.lynxr_limits set person_from = now() - interval '1 day'")
    check("same address: nothing left", (state(b, "granted"), state(b, "hold"), charge(b, "b1")), ("0", "free_used", []))
    check("own scripts are not counted twice", (state(a, "granted"), state(a, "used")), ("3", "3"))
    check("a +tag or another address is another person",
          (state(account("sam+two@example.com"), "granted"), state(account("sam2@example.com"), "granted")), ("3", "3"))
    c = account("someone@else.example")
    check("a different person has 3", (state(c, "granted"), state(c, "hold")), ("3", ""))
    charge(c, "c1", "c2")
    sql("select public.refund_script('c2')")
    as_user(c, "select public.delete_own_account()")
    c2 = account("Someone@Else.example")
    check("deleted and back: the one refunded is free again, the one written is not", state(c2, "granted"), "2")
    check("the kept record holds no email or account id",
          sql("select count(*) from public.lynxr_free_uses where email_key like '%@%' or email_key !~ '^[0-9a-f]{64}$'"), "0")
    o2 = account("EARLY@example.com")
    check("scripts from before the file count for a later account", state(o2, "granted"), "2")
    o3 = account("early@Example.com", 30)
    check("an account older than the start date is untouched", state(o3, "granted"), "3")
    sql("update public.lynxr_free_uses set used_at = now() - interval '8 days' where adaptation_id = 'old1'")
    check("a 7-day free tier forgets after 7 days", state(o2, "granted"), "3")
    sql("update public.lynxr_billing_plans set period_days = 0 where code = 'free'")
    check("a lifetime free tier does not", state(o2, "granted"), "2")

    # ---- a hand grant ----------------------------------------------------
    p = account("p@example.com")
    charge(p, "p1", "p2", "p3")
    q = account("Early@Example.com")
    check("same address, any case: old1 counts", state(q, "granted"), "2")
    sql(f"insert into public.lynxr_allowance (id, granted, note) values ('{q}', 5, 'by hand')")
    check("a hand grant wins", (state(q, "granted"), state(q, "hold")), ("5", ""))

    # ---- pausing ---------------------------------------------------------
    staff = account("staff@example.com")
    sql(f"insert into public.lynxr_staff values ('{staff}')")
    paid = account("paid@example.com")
    sql(f"insert into public.lynxr_billing (creator_id, status, plan_code) values ('{paid}', 'active', 'pro')")
    check("a paid account is untouched", (state(paid, "granted"), state(paid, "hold")), ("150", ""))
    pause = "select public.staff_pause_account('%s', %s, 'testing')"
    check("only staff can pause", "not staff" in as_user(p, pause % (paid, "true"), False), True)
    check("only staff can list", "not staff" in as_user(p, "select * from public.staff_busy_accounts()", False), True)
    as_user(staff, pause % (paid, "true"))
    check("paused: a paid account writes none", (state(paid, "hold"), state(paid, "plan"), charge(paid, "d1")), ("paused", "pro", []))
    check("staff see it", "paid@example.com|pro|0|0" in as_user(staff, "select * from public.staff_busy_accounts()"), True)
    as_user(staff, pause % (paid, "false"))
    check("resumed", charge(paid, "d1"), ["d1"])
    as_user(staff, pause % (q, "true"))
    as_user(q, "select public.delete_own_account()")
    q2 = account("early@example.COM")
    check("a pause outlives the account", state(q2, "hold"), "paused")
    as_user(staff, pause % (q, "false"))
    check("and ends for both", (state(q2, "hold"), state(q2, "granted")), ("", "2"))

    # ---- alerts ----------------------------------------------------------
    check("quiet until set", sql("select public.usage_alerts()"), '{"accounts": []}')
    sql("update public.lynxr_limits set alert_account_24h = 3, alert_day_min = 5, alert_day_times = 2, alert_signups_24h = 5")
    got = sql("select public.usage_alerts()::jsonb - 'signups'")
    check("busy account and busy day", ('"id8": "00000000"' in got, '"day"' in got, "@" in got), (True, True, False))
    check("sign-up spike", sql("select (public.usage_alerts()->'signups'->>'n')::int >= 5"), "t")
    sql("update public.lynxr_limits set alert_day_min = 5000, alert_account_24h = 5000, alert_signups_24h = 5000")
    check("under the limits: quiet", sql("select public.usage_alerts()"), '{"accounts": []}')

    # ---- closed to the browser -------------------------------------------
    for t in ("lynxr_limits", "lynxr_free_uses", "lynxr_account_pauses"):
        check(f"{t} is unreadable", "permission denied" in as_user(p, f"select * from public.{t}", False), True)
    for f in ("usage_alerts()", "email_key('a@b.co')", f"is_paused('{p}')",
              f"allowance_numbers('{p}')"):
        check(f"{f.split('(')[0]} is uncallable", "permission denied" in as_user(p, f"select public.{f}", False), True)
    check("the app still reads its own numbers", as_user(p, "select public.my_allowance()->>'used'"), "3")

    # ---- billing.sql re-run, then this file ------------------------------
    apply("billing.sql")
    apply("account_limits.sql")
    check("re-run after billing.sql", (state(b, "hold"), state(p, "used")), ("free_used", "3"))
finally:
    run(f"{BIN}/pg_ctl", "-D", str(TMP / "db"), "-m", "immediate", "stop")
    shutil.rmtree(TMP, ignore_errors=True)

print(f"\n{len(FAILS)} failed" if FAILS else "\nall ok")
sys.exit(1 if FAILS else 0)
