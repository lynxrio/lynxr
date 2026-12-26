#!/usr/bin/env python3
"""Evaluate a fixed set of invariants against the live database and push a
notification to the owner's phone (ntfy.sh) when one breaks.

WHY THIS EXISTS
----------------
Every serious failure in this project so far has been silent: the Fly deploy
failing five runs straight, `upsert_source()` 400ing for weeks, AI steps
writing back `status="done"` with no script, a 25-minute claim lease
stranding a paste, and — on 2026-08-18 — `renew_claim()` racing the
completion graft, erasing a finished script and re-billing the same paste.
Every one was found by a human querying by hand, usually long after it
started costing something.

This module reads the database (never writes anything a creator can see) and
tells the owner when one of a fixed set of failure SHAPES shows up. THE RULE,
in the owner's own words: page only for something that would need his
attention — a creator affected, or about to be. Do not page for a redundancy
failure that a creator never felt (a double-bill that still delivered a
script, an analytics sensor going quiet). Every alarm below therefore carries
a `page` bit; `page: False` alarms still fire and still get carried — just
into the once-daily digest, never onto the phone.

PAGES THE PHONE (page: True):

    inflight:<id8>    a script stuck queued/running past 10 minutes
    inflight:many     more than 3 stuck at once (collapsed into one page)
    empty-script:<id8> finished "done" with a brand and zero beats
    gave-up:<id8>     the automatic retry loop stopped and the creator has no
                      script (finalWhy gave_up/no_script/exhausted) — a
                      permanent platform wall does NOT page here, see below
    fetch-wall:burst  3+ DISTINCT source videos failed to download or read
                      inside 6h — suspect a yt-dlp, ffmpeg or whisper break, not
                      one bad link. Failures that are the creator's INPUT
                      (fetchClass "input": cut-off link, private, deleted) never
                      count; post-download read failures (fetchClass "ours") do
    usage-*           one account, one day or sign-ups over the limits set in the
                      database (supabase/account_limits.sql). Nothing is broken; a
                      person decides whether to pause the account.
    spend-24h         process_adaptations.py's --daily-cap circuit breaker has
                      tripped — the worker is refusing ALL new work, so a
                      quiet queue means "capped", not "healthy"
    worker-down       tri-state, keyed on whether the github fallback loop is
                      covering (see below) — priority 3 ("fly down, github
                      covering" — degraded, not down, but no redundancy left),
                      priority 5 ("nothing is writing scripts" — both down),
                      or priority 4 ("heartbeat missing, fallback status
                      unknown" — cannot tell, today's original wording)
    ci-unverified     a GitHub job that keeps lynxr running failed AND
                      lynxr_ops itself was not readable, so this module
                      cannot tell whether Fly is covering either (see
                      ci_failure_verdict())
    canary            pipeline/canary.py (Fly, idle only) ran a known-good public
                      video through the real script path and the same check failed
                      2 passes in a row ('canary.health' in lynxr_ops). The title
                      names the failing stage; the body carries the rollback or
                      refresh hint. Soft stages never page.
    tracking-down:<lane>:<platform>
                      post tracking (pipeline/track_posts.py): TRACK_DOWN_STREAK
                      failures in a row on one lane across TRACK_DOWN_DISTINCT
                      different profiles, past TRACK_PAGE_AFTER_H hours. Every
                      creator on that platform loses new videos and counts. One
                      creator's private or deleted account never counts.
    tracking-stale    the tracking lane has not reported for TRACK_STALE_PAGE_H
                      hours although the worker is up.
    tracking-budget   no_token / ledger_unknown (a missing or dead Apify token),
                      past TRACK_PAGE_AFTER_H hours. The designed spend guard
                      (over_guard) stays digest-only.

DIGEST ONLY (page: False) — still reported, once a day, in digest()'s
"quiet:" line, never on the phone:

    rerun:<id8>       an entry that finished with beats and was then claimed
                      AGAIN (explicit marker) — a double-bill, but the
                      creator still got their script either way. What goes
                      unnoticed longer: nothing creator-facing — spend-24h
                      (which still pages) and the per-creator allowance
                      ledger both still bound total cost.
    sources-stalled   scripts finishing but lynxr_sources not growing — costs
                      the agency's sourcing signal (lynxr_sources, HANDOFF's
                      "moat"), never a creator's script.
    softfail:<sub>    a soft failure (source_upsert/video_upsert/cover/meta)
                      hit on 3+ of the last 5 finished scripts — worst visible
                      outcome is a library card with a generic title or no
                      thumbnail, on a script that was still delivered.
    thumb-ceiling     the sign-up tease's Instagram cover lookups (supabase/
                      functions/ig-thumb) hit this month's dollar ceiling —
                      visitors see a gradient instead of their video's cover.
                      Nobody lost a script and view counts are untouched.
    tracking-stale    the post-tracking lane (pipeline/track_posts.py, Fly) has
                      not written lynxr_ops 'track.health' in 3 hours although
                      the worker was seen in the last 10 minutes (first
                      TRACK_STALE_PAGE_H hours; it pages after that).
    tracking-budget   the Apify spend guard (80% of the cap) has been closed for
                      over 3 hours: Instagram checks, view counts and follower
                      counts are paused. TikTok is unaffected.
    tracking-down     a systemic post-tracking break, before TRACK_PAGE_AFTER_H
                      hours (it pages after that).
    tracking-stuck    profiles that have not scanned for 48h for no stated reason
                      (track.health.profiles).
    canary-paused     lynxr_ops 'canary.pause' is set: nothing checks the script
                      path between real pastes.
    canary-stale      the canary has not reported for 6 hours although the worker
                      is up.
    canary-soft       a soft canary stage (cover, clip, metadata, shot list, tags,
                      thin script, the Apify fallback) failed in the last 24h.
    canary-video      a test video in pipeline/canary.json no longer downloads
                      (its backup does): replace it.

p95 latency is DELIBERATELY not here — it lives in the daily digest instead.
The watchdog's first-ever run failed on `p95 1548s > 60s`, and at n=7 samples
p95 IS the worst sample, so one historical incident would pin a p95-based
pager red for 24h on an otherwise healthy system. A pager that is always red
gets muted, which is worse than no pager.

TWO EXTERNAL CALLERS, not one — worker-down is NOT structurally exclusive to
the GitHub fallback loop any more. `.github/workflows/adaptations.yml`'s
polling loop (`--as-fallback`) is the primary one, and it also writes
`fallback.heartbeat`, which is what lets worker-down tell "fly down, github
covering" apart from "nothing is writing scripts". `.github/workflows/
latency-watch.yml` is a SECOND external caller (plain `--once`, no
`--as-fallback` — an observer, not a worker, so it never claims to cover
anything). The Fly-side caller (`role="fly"`, from worker.py) can never raise
worker-down at all, by construction — see check_all()'s comment on that.
Those two GitHub callers also hand every newly opened paging alarm to the fixer
agent (workflow_dispatch of fixer.yml); see _fixer_hook.

NOTHING HERE MAY RAISE INTO A SCRIPT'S CRITICAL PATH. `notify()`, `ops_get`/
`ops_put`/`ops_del`, and `run_once()` all catch Exception and keep going. A
creator waiting is a UI problem; a creator losing their script is not, and
this module is not allowed to be the thing that costs them one.

DEGRADES SAFELY. With no NTFY_TOPIC set, `notify()` logs once and returns
False — everything else still runs. With no `lynxr_ops` table (step 1 of the
plan this module implements is an owner action in the Supabase SQL editor),
every `ops_*` call falls back to an in-process dict latch. Worse (no memory
across a restart, so a page can repeat once) but never a crash and never
total silence.

THE TOPIC IS A BEARER SECRET on a public ntfy.sh server — anyone who learns
it can read the alarms and publish fakes into them. Alarm bodies therefore
carry no creator PII: ids are truncated to 8 characters, and there are no
emails, source URLs or brand names anywhere in this file.

Usage:
    python watchdog.py --once            # the default — one check, no output changes
    python watchdog.py --dry-run         # print what would fire, touch nothing
    python watchdog.py --digest          # force the daily digest now
    python watchdog.py --json            # machine-readable
    python watchdog.py --self-test       # prove the channel + latch both work
    python watchdog.py --once --as-fallback  # THIS process IS the github fallback
                                              # loop — writes fallback.heartbeat
    python watchdog.py --ci-failed       # a github job that keeps lynxr running
                                          # just failed; page only if a creator
                                          # is actually affected (always exits 0)

Never exits non-zero on a breach — see main(). A workflow that goes red on a
single noisy sample gets muted; that is exactly the mistake latency-watch.yml
made with p95 before this module existed.
"""

import argparse
import json
import logging
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import latency_report as LR  # noqa: E402 — reused for fetch_rows/load_env/build_report/parse_iso.
import envcfg  # noqa: E402 — the one place a secret or config value is read; see its docstring.
# NEVER `import process_adaptations` here. That module runs logging.basicConfig
# and mkdir("output/") as import-time side effects — the trap already recorded
# for process_blueprints.py, and the reason canon_url is duplicated rather than
# imported. watchdog.py must stay as side-effect-free at import as latency_report
# itself, because worker.py imports this at module top.

try:
    import certifi
    SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    # This venv's Python has no system CA bundle — a bare default context fails
    # every request with CERTIFICATE_VERIFY_FAILED. Same guard every other
    # pipeline script uses.
    SSL_CTX = ssl.create_default_context()

log = logging.getLogger("watchdog")

# ---------------------------------------------------------------- thresholds
# Each one is measured, not guessed — see the module docstring and the plan
# this implements (~/.claude/plans/alarms-when-lynxr-breaks.md) for the data
# behind every number below.
INFLIGHT_SLA = 600            # 10min = 2.6x measured p90 (229s); every real
                               # failure measured (1504s, 1548s, 101171s) clears it easily.
INFLIGHT_MANY = 3             # more than this in one tick collapses into inflight:many
EMPTY_SCRIPT_WINDOW_S = 24 * 3600
GAVE_UP_WINDOW_S = 24 * 3600
RERUN_WINDOW_S = 48 * 3600     # widened from 24h — this is now a DIGEST line
                               # (Step 7), and the digest fires once a day, so a
                               # 24h window let a rerun that happened 25h before
                               # the digest go unreported by anything at all.
FETCH_WALL_MIN = 3            # this many DISTINCT source videos refusing...
FETCH_WALL_WINDOW_H = 6       # ...inside this window = a systemic fetch break
CANARY_PAGE_AFTER = int(envcfg.get("CANARY_PAGE_AFTER", "2"))     # the same canary check failing this many passes in a row pages
CANARY_STALE_H = float(envcfg.get("CANARY_STALE_H", "6"))
SOURCES_STALL_MIN = 3         # this many finished-with-source in the window...
SOURCES_STALL_WINDOW_H = 6    # ...and zero new lynxr_sources rows = stalled
SOFTFAIL_LAST_N = 5
SOFTFAIL_THRESHOLD = 3
WORKER_DOWN_MINUTES = 5       # heartbeat every 60s (worker.py) tolerates 5 misses —
                               # more than kill_timeout="300s" plus a cold boot.
FALLBACK_COVER_MINUTES = 15   # a fly deploy (strategy="immediate", kill_timeout
                               # 300s) plus a cold boot is ~3min; 15 is well
                               # clear of that and far short of an outage worth
                               # being woken for.
LATCH_REMIND_HOURS = 24       # how long an open alarm stays quiet before a reminder
DIGEST_HOUR_UTC = int(envcfg.get("DIGEST_HOUR_UTC", "15"))
# Same default and same env var process_adaptations.py's --daily-cap reads —
# so the breaker that refuses work and the alarm that pages about it can
# never disagree on where the line is.
DAILY_SCRIPT_CAP = int(envcfg.get("DAILY_SCRIPT_CAP", "250"))

COST_APIFY_TTL_S = int(envcfg.get("COST_APIFY_TTL_S", "900"))
# Reads the SAME env var process_adaptations.APIFY_MAX_MONTHLY_USD reads, with
# the same default, so the breaker that stops paid lookups and the line the Ops
# tab draws can never disagree — even when the owner overrides it.
APIFY_BREAKER_USD = float(envcfg.get("APIFY_MAX_MONTHLY_USD", "45"))

# POST TRACKING (plan ~/.claude/plans/tracking-always-works.md; owner decision D2). CODE CONSTANTS, NOT ENV, on purpose:
# the Fly worker AND the two GitHub callers all run check_all(), and run_once() clears any latched alarm a tick does not page
# for — two callers reading different values would open and "resolve" the same alarm every two minutes.
TRACK_DOWN_STREAK = 6          # failed attempts in a row on one lane...
TRACK_DOWN_DISTINCT = 3        # ...across this many different profiles...
TRACK_DOWN_FRESH_H = 24        # ...the latest within this many hours = lynxr or the platform, not one creator's account
TRACK_PAGE_AFTER_H = 6         # a systemic tracking break (or a dead Apify token) pages once it has lasted this long; None = digest only
TRACK_STALE_PAGE_H = 12        # tracking-stale pages past this many hours; None = digest only
TRACK_LANE_WORDS = {"scan": "new-video checks", "measure": "view counts", "followers": "follower counts", "verify": "bio checks"}

SOFTFAIL_SUBSYSTEMS = ("source_upsert", "video_upsert", "cover", "meta")

# DUPLICATED from process_adaptations.RAW_TEXT_NEEDLES — this module may not
# import that one (its import runs logging.basicConfig and mkdir("output/")).
# Change one, change both; pipeline/test_ai_retry.py asserts they match.
RAW_NOTE_NEEDLES = ("overloaded", "529", "credit balance", "rate_limit", "429",
                    "traceback", "anthropic", "error:", "yt-dlp", "--cookies",
                    "http error", "nonetype", "exception", "failed:", "api_key")


def raw_notes(rows):
    """id8s of live adaptations whose creator-visible note carries provider
    or internal text. Verified live 2026-08-18: 0 of 21 adaptations carry a
    note at all, so anything above zero is a regression in
    process_adaptations.set_note(). Scans `adaptations` only — two rows in
    `trash` still carry pre-FETCH_FAILURES yt-dlp stderr, and counting them
    would pin this line permanently non-zero, which teaches the owner to
    ignore it."""
    hits = []
    for row in rows:
        for a in (row.get("data") or {}).get("adaptations") or []:
            note = str(a.get("note") or "").lower()
            if note and any(n in note for n in RAW_NOTE_NEEDLES):
                hits.append(str(a.get("id") or "")[:8] or "????????")
    return hits


# =============================================================================
# 3a. notify()
# =============================================================================

_warned = False


def notify(title, body, priority=4, tags="rotating_light"):
    """POST one message to ntfy.sh. May not raise, ever — catches Exception
    and returns False on any failure, including "no topic configured"."""
    global _warned
    env = LR.load_env(LR.ROOT / ".env")
    topic = envcfg.first(os.environ.get("NTFY_TOPIC"), env.get("NTFY_TOPIC"))
    server = envcfg.first(os.environ.get("NTFY_SERVER"), env.get("NTFY_SERVER"),
                          default="https://ntfy.sh")
    if not topic:
        if not _warned:
            log.warning("NTFY_TOPIC not set — alarms will not reach the phone")
            _warned = True
        return False
    try:
        # HTTP header values must be ASCII — a title carrying a creator's emoji
        # or an accented name raises UnicodeEncodeError inside add_header.
        full_title = f"lynxr: {title}"[:200]
        ascii_title = full_title.encode("ascii", "ignore").decode()
        data = str(body)[:900].encode("utf-8")
        req = urllib.request.Request(f"{server}/{topic}", method="POST", data=data)
        req.add_header("X-Title", ascii_title)
        req.add_header("X-Priority", str(priority))
        req.add_header("X-Tags", tags)
        urllib.request.urlopen(req, timeout=8, context=SSL_CTX).read()
        return True
    except Exception as e:  # noqa: BLE001
        log.warning("notify() failed: %s", str(e)[:120])
        return False


# =============================================================================
# 3b. The latch — lynxr_ops helpers, plus raise_alarm / clear_alarm
# =============================================================================

# Falls back to this when Supabase (or the table itself) is unreachable, so an
# outage still produces exactly ONE page rather than none (silence) or one
# every tick (noise). Only touched from inside the except branches below — the
# whole point is that it only kicks in when the real thing failed.
_LOCAL_LATCH = {}


def ops_get(key, opskey):
    """{"value": {...}, "updated_at": iso} for one lynxr_ops row, or None."""
    try:
        q = urllib.parse.quote(opskey, safe="")
        req = urllib.request.Request(
            f"{LR.SB_URL}/rest/v1/lynxr_ops?key=eq.{q}&select=value,updated_at&limit=1")
        req.add_header("apikey", key)
        req.add_header("Authorization", f"Bearer {key}")
        with urllib.request.urlopen(req, timeout=10, context=SSL_CTX) as r:
            rows = json.load(r)
        if rows:
            return {"value": rows[0].get("value") or {}, "updated_at": rows[0].get("updated_at")}
        return None
    except Exception as e:  # noqa: BLE001
        log.warning("ops_get(%s) failed, falling back to the local latch: %s",
                    opskey, str(e)[:90])
        return _LOCAL_LATCH.get(opskey)


def ops_put(key, opskey, value):
    """Upsert one lynxr_ops row. Writes `updated_at` explicitly in the body —
    `default now()` does NOT re-apply on a merge-duplicates upsert, the same
    trap that leaves lynxr_videos.updated_at stale on re-upserts."""
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    body = {"key": opskey, "value": value, "updated_at": now}
    try:
        req = urllib.request.Request(
            f"{LR.SB_URL}/rest/v1/lynxr_ops?on_conflict=key", method="POST",
            data=json.dumps(body).encode())
        for h, v in (("apikey", key), ("Authorization", f"Bearer {key}"),
                     ("Content-Type", "application/json"),
                     ("Prefer", "resolution=merge-duplicates")):
            req.add_header(h, v)
        urllib.request.urlopen(req, timeout=10, context=SSL_CTX).read()
    except Exception as e:  # noqa: BLE001
        log.warning("ops_put(%s) failed, falling back to the local latch: %s",
                    opskey, str(e)[:90])
        _LOCAL_LATCH[opskey] = {"value": value, "updated_at": now}


def ops_del(key, opskey):
    try:
        q = urllib.parse.quote(opskey, safe="")
        req = urllib.request.Request(
            f"{LR.SB_URL}/rest/v1/lynxr_ops?key=eq.{q}", method="DELETE")
        req.add_header("apikey", key)
        req.add_header("Authorization", f"Bearer {key}")
        urllib.request.urlopen(req, timeout=10, context=SSL_CTX).read()
    except Exception as e:  # noqa: BLE001
        log.warning("ops_del(%s) failed, clearing the local latch instead: %s",
                    opskey, str(e)[:90])
        _LOCAL_LATCH.pop(opskey, None)


def _list_open_alarms(key):
    """Alarm keys (without the "alarm." prefix) currently latched open."""
    try:
        req = urllib.request.Request(
            f"{LR.SB_URL}/rest/v1/lynxr_ops?key=like.alarm.*&select=key,value")
        req.add_header("apikey", key)
        req.add_header("Authorization", f"Bearer {key}")
        with urllib.request.urlopen(req, timeout=10, context=SSL_CTX) as r:
            rows = json.load(r)
        return [row["key"][len("alarm."):] for row in rows
                if (row.get("value") or {}).get("open")]
    except Exception as e:  # noqa: BLE001
        log.warning("could not list open alarms: %s", str(e)[:90])
        return [ak[len("alarm."):] for ak, v in _LOCAL_LATCH.items()
                if ak.startswith("alarm.") and (v.get("value") or {}).get("open")]


def raise_alarm(key, alarm_key, title, body, priority=4, tags="rotating_light"):
    """Notify once per open episode; a reminder after LATCH_REMIND_HOURS if it
    is still open; an immediate re-page if it got WORSE (priority increased)
    even inside that quiet window; silent otherwise.

    The escalation branch exists because of Step 8's tri-state worker-down:
    an open episode can silently go from priority 3 ("fly down, github
    covering") to priority 5 ("nothing is writing scripts") while sharing one
    latch key, and without this the phone would stay quiet for up to
    LATCH_REMIND_HOURS while the true state got much worse.

    Existing latches carry no "priority" key, so `int(None or 0)` is 0 and the
    first tick after this deploys re-pages any alarm that is currently open —
    a one-time, harmless cost: `--dry-run --json` prints [] today, so zero
    alarms are open to re-page."""
    opskey = f"alarm.{alarm_key}"
    now = datetime.now(timezone.utc)
    latch = ops_get(key, opskey)
    value = (latch or {}).get("value") or {}
    now_s = now.isoformat().replace("+00:00", "Z")

    if not value.get("open"):
        notify(title, body, priority=priority, tags=tags)
        ops_put(key, opskey, {"open": True, "opened_at": now_s,
                              "notified_at": now_s, "reminders": 0,
                              "priority": priority})
        return

    if priority > int(value.get("priority") or 0):
        notify(f"worse — {title}", body, priority=priority, tags=tags)
        value["notified_at"] = now_s
        value["priority"] = priority
        ops_put(key, opskey, value)
        return

    notified_at = LR.parse_iso(value.get("notified_at"))
    if notified_at is None or (now - notified_at).total_seconds() > LATCH_REMIND_HOURS * 3600:
        notify(f"still broken — {title}", body, priority=3, tags=tags)
        value["notified_at"] = now_s
        value["reminders"] = int(value.get("reminders") or 0) + 1
        ops_put(key, opskey, value)


def clear_alarm(key, alarm_key, note):
    """If a latch is open, send a quiet resolve and delete it. If none is
    open — the common path — do nothing, cheaply and silently."""
    opskey = f"alarm.{alarm_key}"
    latch = ops_get(key, opskey)
    value = (latch or {}).get("value") or {}
    if not value.get("open"):
        return
    opened_at = LR.parse_iso(value.get("opened_at"))
    now = datetime.now(timezone.utc)
    dur = f"{(now - opened_at).total_seconds() / 60:.0f}m" if opened_at else "?"
    notify(note, f"open for {dur}", priority=2, tags="white_check_mark")
    ops_del(key, opskey)


# =============================================================================
# 3c. check_all() — pure, no network, no Supabase
# =============================================================================

def _parse_iso(v):
    """An aware datetime from an ISO string, or None for anything else (a missing, malformed or non-string value)."""
    if not isinstance(v, str) or not v:
        return None
    try:
        d = datetime.fromisoformat(v.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def check_all(rows, sources_recent, worker_seen_at, now=None, charges_24h=0,
              role="external", fallback_alive=None, thumb_ceiling=None, track_health=None, canary=None,
              usage=None):
    """The list of currently-breached invariants, each a dict with keys
    "key", "title", "body", "priority", "tags", "page". A pure function of
    its arguments — same reason LR.build_report is pure: it has to be
    testable without a network call, and this plan exists precisely because a
    documented alarm (`SLA BREACH` in fly logs) turned out never to have been
    built, so the detector itself has to be provably real.

    `charges_24h` defaults to 0 (never fires) so every existing caller that
    does not pass it keeps working unchanged.

    `role` and `fallback_alive` default to today's behaviour too (every
    existing test call and latency-watch.yml's plain `--once` unaffected):
    `role="external"` runs the worker-down check as before, and
    `fallback_alive=None` produces the "fallback status unknown" wording.

    `thumb_ceiling` is lynxr_ops 'thumb.ceiling''s value (or None); it only
    ever adds the digest-only thumb-ceiling line.

    `track_health` is lynxr_ops 'track.health''s value (or None), written by
    pipeline/track_posts.py at the end of every pass; it only ever adds the
    digest-only tracking-stale and tracking-budget lines.

    `canary` is lynxr_ops 'canary.health''s value (or None), written by
    pipeline/canary.py.

    `usage` is usage_alerts()'s answer (supabase/account_limits.sql), or None: what is over the
    limits set in the database. The limits themselves live there, not in this public repo."""
    now = now or datetime.now(timezone.utc)
    alarms = []

    # ---- usage-account:<id8> / usage-day / usage-signups --------------------
    usage = usage or {}
    where = "agency app > ops > busiest accounts to look or pause."
    for a in usage.get("accounts") or []:
        alarms.append({
            "key": f"usage-account:{str(a.get('id8') or '')[:8]}",
            "title": "one account is writing a lot",
            "body": f"account {str(a.get('id8') or '')[:8]} wrote {a.get('n')} scripts in 24h. {where}",
            "priority": 4, "tags": "eyes", "page": True,
        })
    if usage.get("day"):
        alarms.append({
            "key": "usage-day", "title": "unusually busy day",
            "body": f"{usage['day'].get('n')} scripts in 24h, usually {usage['day'].get('usual')}. {where}",
            "priority": 4, "tags": "eyes", "page": True,
        })
    if usage.get("signups"):
        alarms.append({
            "key": "usage-signups", "title": "a lot of new accounts",
            "body": f"{usage['signups'].get('n')} accounts made in 24h, {usage['signups'].get('blocked')} more refused.",
            "priority": 4, "tags": "eyes", "page": True,
        })

    # ---- spend-24h ----------------------------------------------------------
    # Pages the moment process_adaptations.py's --daily-cap breaker trips, so
    # a quiet worker (queue empty because it is REFUSING work, not because
    # there is none) does not read as healthy. No creator id, email or URL —
    # just the two numbers, same invariant every other body here holds to.
    if DAILY_SCRIPT_CAP and charges_24h >= DAILY_SCRIPT_CAP:
        alarms.append({
            "key": "spend-24h",
            "title": "no new scripts — 24h cap reached",
            "body": (f"{charges_24h} scripts charged in 24h (cap {DAILY_SCRIPT_CAP}). "
                     "the worker is refusing every new paste until this clears."),
            "priority": 4, "tags": "rotating_light", "page": True,
        })

    # ---- inflight:<id8> / inflight:many --------------------------------
    # Reuses LR.build_report so the addedAt/status parsing lives in one place.
    # "52w" (not "24h") because build_report skips anything older than --since,
    # INCLUDING in-flight entries — a paste stuck for days must still show up.
    report = LR.build_report(rows, "52w", INFLIGHT_SLA, now=now)
    breaches = report["inflight_breaches"]
    if len(breaches) > INFLIGHT_MANY:
        alarms.append({
            "key": "inflight:many",
            "title": f"{len(breaches)} scripts stuck over {INFLIGHT_SLA}s",
            "body": (f"{len(breaches)} entries queued/running past {INFLIGHT_SLA}s. "
                     "./venv/bin/python pipeline/latency_report.py --since 24h --sla 60"),
            "priority": 4, "tags": "rotating_light", "page": True,
        })
    else:
        for b in breaches:
            id8 = str(b.get("id") or "")[:8] or "????????"
            alarms.append({
                "key": f"inflight:{id8}",
                "title": f"script stuck {b['age']:.0f}s",
                "body": f"status={b['status']} age={b['age']:.0f}s (budget {INFLIGHT_SLA}s). fly logs",
                "priority": 4, "tags": "rotating_light", "page": True,
            })

    # ---- everything else needs the raw entries, not just build_report's
    # finished-sample summary (brandId, beats, softFails, attempts, aiFail
    # never leave this function or a script).
    finished = []   # (processedAt, entry) — every "done" entry with a processedAt
    fetch_walls = set()   # distinct sourceUrls with a fresh fetch failure (see (b) below)
    for row in rows:
        for a in (row.get("data") or {}).get("adaptations") or []:
            status = a.get("status")
            processed = LR.parse_iso(a.get("processedAt"))
            if status == "done" and processed:
                finished.append((processed, a))

            aid8 = str(a.get("id") or "")[:8] or "????????"

            # ---- empty-script:<id8> ---------------------------------------
            if (status == "done" and a.get("brandId")
                    and not ((a.get("adaptation") or {}).get("beats") or [])
                    and processed
                    and (now - processed).total_seconds() <= EMPTY_SCRIPT_WINDOW_S):
                alarms.append({
                    "key": f"empty-script:{aid8}",
                    "title": "done with zero beats",
                    "body": f"adaptation {aid8} finished with a brand and no beats. fly logs",
                    "priority": 4, "tags": "rotating_light", "page": True,
                })

            # ---- gave-up:<id8> ---------------------------------------------
            # A terminal state OF OURS — the automatic loop has stopped and the
            # creator has no script. Scoped by finalWhy so a permanent platform
            # wall (age-gated, deleted, off-platform) does NOT page: that class
            # is the creator's link, is answered accurately on the card, and
            # cannot be fixed by anyone being woken up. Live count on the
            # corpus: 0.
            # "wall" and "unreachable" (the platform never said why) are NOT in the
            # set below, so neither pages: they go to the digest's quality line.
            settled = LR.parse_iso(a.get("attemptedAt") or a.get("claimedAt"))
            if (status == "error" and a.get("final")
                    and a.get("finalWhy") in ("gave_up", "no_script", "exhausted")
                    and (settled is None
                         or (now - settled).total_seconds() <= GAVE_UP_WINDOW_S)):
                alarms.append({
                    "key": f"gave-up:{aid8}",
                    "title": "a script was given up on",
                    "body": (f"adaptation {aid8} final={a.get('finalWhy')} "
                             f"kind={(a.get('aiFail') or {}).get('kind')} "
                             f"tries={(a.get('aiFail') or {}).get('tries')} "
                             f"passes={a.get('passes')}. fly logs"),
                    "priority": 4, "tags": "rotating_light", "page": True,
                })

            # ---- fetch-wall:burst (accumulate; alarm raised after the loop) -
            # Input-class failures (a cut-off link, a private video) are the
            # creator's, so they never count; a failure AFTER the download
            # (Whisper, ffprobe) is ours and does, though its noteKind is "ours".
            if (status == "error" and a.get("fetchClass") != "input"
                    and (a.get("noteKind") == "fetch" or a.get("fetchClass") == "ours")):
                claimed = LR.parse_iso(a.get("claimedAt") or a.get("addedAt"))
                if claimed is not None and (now - claimed).total_seconds() <= FETCH_WALL_WINDOW_H * 3600:
                    fetch_walls.add(a.get("sourceUrl"))

            # ---- rerun:<id8> ------------------------------------------------
            # THE EXPLICIT MARKER ONLY. This used to infer the shape from
            # `done + attempts >= 2 + no aiFail`, which a SUCCESSFUL transient
            # retry imitates exactly — run_entry drops the aiFail marker when
            # an attempt succeeds, so a healed entry ends done/attempts=3/no
            # aiFail. That fired for real on 2026-08-18 (adaptation 644ba12d,
            # 11 beats, recovered fine) and paged at priority 4.
            #
            # process_adaptations.run_entry stamps a["rerun"] at claim time,
            # BEFORE any spend, when an entry that already finished with beats
            # is worked again — and never under --redo-ai. What that cannot
            # see is the original incident's own shape, where the racing graft
            # had erased the beats first; `inflight:` owns that class and
            # catches it ~10 minutes in (the real one sat running 1548s against
            # a 600s budget) instead of after the second bill.
            rerun = a.get("rerun") or {}
            rerun_at = LR.parse_iso(rerun.get("at"))
            # DIGEST ONLY (Step 7): a double-bill, but the creator still got
            # their script either way — not the "would need my attention"
            # shape. Still bounded by spend-24h (which still pages) and the
            # per-creator allowance ledger; still visible daily in the
            # digest's "quiet:" line.
            if rerun and (rerun_at is None
                          or (now - rerun_at).total_seconds() <= RERUN_WINDOW_S):
                alarms.append({
                    "key": f"rerun:{aid8}",
                    "title": "entry worked twice",
                    "body": (f"adaptation {aid8} attempts={a.get('attempts')} "
                             f"prevProcessedAt={rerun.get('prevProcessedAt')} "
                             f"beats={rerun.get('beats')}. "
                             "./venv/bin/python pipeline/latency_report.py --since 24h --sla 60"),
                    "priority": 2, "tags": "heavy_dollar_sign", "page": False,
                })

    # ---- fetch-wall:burst --------------------------------------------------
    # yt-dlp breaks on a schedule as platforms change their pages — which is
    # why .github/workflows/fly-refresh.yml force-rebuilds the image weekly —
    # and 17 of the 22 videos ever pasted here are Instagram, the extractor
    # that breaks most. When it goes, EVERY paste fails FAST with an accurate
    # wall, so nothing else here fires: sources-stalled needs 3+ FINISHED
    # scripts and inflight: needs a stall. This is that gap.
    #
    # DISTINCT URLS, not entries: the only fetch failure in the corpus was one
    # link pasted for two brands — 2 records, 1 bad video. Three distinct
    # videos refusing inside six hours has never happened and is what a
    # systemic break looks like.
    if len(fetch_walls) >= FETCH_WALL_MIN:
        alarms.append({
            "key": "fetch-wall:burst",
            "title": f"{len(fetch_walls)} videos refused in {FETCH_WALL_WINDOW_H}h",
            "body": (f"{len(fetch_walls)} distinct source videos failed to download or read "
                     f"in {FETCH_WALL_WINDOW_H}h — suspect a yt-dlp, ffmpeg or whisper break. "
                     "fly logs"),
            "priority": 4, "tags": "rotating_light", "page": True,
        })

    # ---- sources-stalled --------------------------------------------------
    # DIGEST ONLY (Step 7): the analytics sensor going quiet costs the agency's
    # sourcing signal (lynxr_sources, HANDOFF's "moat"), not any creator — no
    # script is affected. Still visible daily via the digest's "quiet:" line
    # and the "sources N total" count flatlining across consecutive digests.
    cutoff = now - timedelta(hours=SOURCES_STALL_WINDOW_H)
    finished_with_source = sum(
        1 for processed, a in finished if processed >= cutoff and a.get("sourceUrl"))
    if finished_with_source >= SOURCES_STALL_MIN and (sources_recent or 0) == 0:
        alarms.append({
            "key": "sources-stalled",
            "title": "lynxr_sources not growing",
            "body": (f"{finished_with_source} adaptations finished in "
                     f"{SOURCES_STALL_WINDOW_H}h with a source, 0 new lynxr_sources rows. "
                     "flyctl logs"),
            "priority": 2, "tags": "chart_with_downwards_trend", "page": False,
        })

    # ---- softfail:<subsystem> ---------------------------------------------
    # DIGEST ONLY (Step 7): the script was still delivered — worst case is a
    # library card with a generic title or no thumbnail. Still visible daily
    # via the digest's "quiet:" line.
    finished.sort(key=lambda t: t[0])
    last_n = [a for _, a in finished[-SOFTFAIL_LAST_N:]]
    if last_n:
        for subsystem in SOFTFAIL_SUBSYSTEMS:
            hits = sum(1 for a in last_n if (a.get("softFails") or {}).get(subsystem))
            if hits >= SOFTFAIL_THRESHOLD:
                alarms.append({
                    "key": f"softfail:{subsystem}",
                    "title": f"{subsystem} failing repeatedly",
                    "body": (f"{hits}/{len(last_n)} of the last finished scripts carry "
                             f"softFails.{subsystem}. fly logs"),
                    "priority": 2, "tags": "warning", "page": False,
                })

    # ---- thumb-ceiling ------------------------------------------------------
    # DIGEST ONLY: supabase/ig_thumb.sql's ig_thumb_take() writes lynxr_ops
    # 'thumb.ceiling' the first time a month's budget for the sign-up tease's
    # Instagram covers refuses a lookup. A visitor sees a gradient instead of
    # their video's cover — nobody lost a script, so this never pages.
    tc = thumb_ceiling if isinstance(thumb_ceiling, dict) else {}
    if tc.get("month") == now.strftime("%Y-%m"):
        try:
            spent = f"${float(tc.get('usd') or 0):.2f} of ${float(tc.get('cap') or 0):.2f}"
        except (TypeError, ValueError):
            spent = "the monthly ceiling"
        alarms.append({
            "key": "thumb-ceiling",
            "title": "sign-up cover lookups paused for the month",
            "body": (f"instagram covers for the sign-up tease hit {spent} for {tc['month']}. "
                     "the tease shows a gradient until the 1st (UTC). view counts unaffected."),
            "priority": 2, "tags": "warning", "page": False,
        })

    # ---- tracking-stale / tracking-budget / tracking-down / tracking-stuck ------------------------------------------------
    # pipeline/track_posts.py writes lynxr_ops 'track.health' at the end of every pass. Tracking is for EVERY tier since
    # 2026-10-03, so a platform-wide break costs every creator on it their new videos and counts (plan tracking-always-works.md):
    #   tracking-stale   the lane has not written health for 3h although the worker was seen in the last 10 minutes (not just
    #                    "Fly is down": worker-down covers that). Digest; pages past TRACK_STALE_PAGE_H.
    #   tracking-budget  `apify_closed_since` is over 3h old. The designed spend guard (over_guard) never pages; a missing or dead
    #                    token (no_token / ledger_unknown) pages past TRACK_PAGE_AFTER_H.
    #   tracking-down:<lane>:<platform>  track.health.lanes: TRACK_DOWN_STREAK failures in a row across TRACK_DOWN_DISTINCT
    #                    different profiles, the latest within TRACK_DOWN_FRESH_H. A creator's own private or deleted account is
    #                    never counted as a failure there. Digest; pages past TRACK_PAGE_AFTER_H.
    #   tracking-stuck   DIGEST ONLY: profiles that have not scanned for 48h for no stated reason (track.health.profiles).
    th = track_health if isinstance(track_health, dict) else {}
    th_at = _parse_iso(th.get("at"))
    if (th_at is not None and worker_seen_at is not None
            and (now - worker_seen_at).total_seconds() <= 10 * 60
            and (now - th_at).total_seconds() > 3 * 3600):
        stale_h = (now - th_at).total_seconds() / 3600
        page = TRACK_STALE_PAGE_H is not None and stale_h >= TRACK_STALE_PAGE_H
        alarms.append({
            "key": "tracking-stale",
            "title": f"post tracking has not run for {stale_h:.0f} hours",
            "body": (f"the tracking lane has not reported in {stale_h:.0f} hours although the worker is up. "
                     "profile checks, new videos and counts are late for every creator. fly logs: grep track_posts"),
            "priority": 3 if page else 2, "tags": "warning", "page": page,
        })
    closed = _parse_iso(th.get("apify_closed_since"))
    if closed is not None and (now - closed).total_seconds() > 3 * 3600:
        closed_h = (now - closed).total_seconds() / 3600
        why = th.get("apify_why")
        if why == "no_token":
            title = "instagram tracking stopped: no apify token"
            body = ("the worker has no usable APIFY_API_TOKEN, so instagram checks, view counts and follower counts have "
                    f"stopped for {closed_h:.0f}h. tiktok is unaffected. fly secrets list -a lynxr-worker")
        elif why == "ledger_unknown":
            title = "instagram tracking stopped: apify not answering"
            body = (f"apify's account ledger has not answered for {closed_h:.0f}h (a revoked token, or apify is down), so "
                    "instagram checks, view counts and follower counts have stopped. tiktok is unaffected.")
        else:
            title = "instagram tracking paused: apify budget"
            body = ("the Apify spend guard has been closed for over 3 hours, so instagram checks, view counts "
                    "and follower counts are paused. tiktok is unaffected. it reopens on the 1st or with a bigger plan.")
        page = why in ("no_token", "ledger_unknown") and TRACK_PAGE_AFTER_H is not None and closed_h >= TRACK_PAGE_AFTER_H
        alarms.append({"key": "tracking-budget", "title": title, "body": body,
                       "priority": 3 if page else 2, "tags": "warning", "page": page})
    lanes = th.get("lanes") if isinstance(th.get("lanes"), dict) else {}
    for name in sorted(k for k in lanes if isinstance(k, str)):
        ln = lanes[name]
        lane, _, plat = name.partition(":")
        if not isinstance(ln, dict) or lane not in TRACK_LANE_WORDS or plat not in ("tiktok", "instagram"):
            continue
        streak, keys = ln.get("fail_streak"), ln.get("fail_keys")
        since, last = _parse_iso(ln.get("fail_since")), _parse_iso(ln.get("fail_last"))
        if not isinstance(streak, int) or isinstance(streak, bool) or since is None or last is None:
            continue
        distinct = len({k for k in keys if isinstance(k, str)}) if isinstance(keys, list) else 0
        if (streak < TRACK_DOWN_STREAK or distinct < TRACK_DOWN_DISTINCT
                or (now - last).total_seconds() > TRACK_DOWN_FRESH_H * 3600):
            continue
        lasted_h = max(0.0, (now - since).total_seconds() / 3600)
        ok_at = _parse_iso(ln.get("ok_at"))
        ok_txt = "never" if ok_at is None else f"{max(0.0, (now - ok_at).total_seconds() / 3600):.0f}h ago"
        hint = ("likely a yt-dlp or tiktok change, or tiktok refusing the worker: run actions > refresh worker image to pull "
                "the newest yt-dlp. " if plat == "tiktok" else
                "likely apify or instagram: check the apify console and the worker's apify token. ")
        page = TRACK_PAGE_AFTER_H is not None and lasted_h >= TRACK_PAGE_AFTER_H
        words = TRACK_LANE_WORDS[lane]
        alarms.append({
            "key": f"tracking-down:{lane}:{plat}",
            "title": f"post tracking down: {plat} {words}",
            "body": (f"the last {streak} {plat} {words} all failed, across {distinct} different profiles, for "
                     f"{lasted_h:.0f}h (last success {ok_txt}). one creator's private or deleted account never counts "
                     f"here. {hint}fly logs | grep track_posts"),
            "priority": 3 if page else 2, "tags": "warning", "page": page,
        })
    prof = th.get("profiles") if isinstance(th.get("profiles"), dict) else {}
    stuck = {}
    for plat in ("tiktok", "instagram"):
        s_ = prof.get(plat)
        v = s_.get("stuck") if isinstance(s_, dict) else None
        if isinstance(v, int) and not isinstance(v, bool) and v > 0:
            stuck[plat] = v
    if stuck:
        alarms.append({
            "key": "tracking-stuck",
            "title": "some profiles have not scanned for 48h",
            "body": (", ".join(f"{n} {p}" for p, n in stuck.items()) + " profile(s) have not scanned for over 48h for "
                     "no stated reason (private and deleted accounts are not counted). tools/tracking_health.py lists "
                     "them; fly logs | grep track_posts"),
            "priority": 2, "tags": "warning", "page": False,
        })

    # ---- canary / canary-paused / canary-stale / canary-soft / canary-video ----
    # pipeline/canary.py (Fly, idle only) writes lynxr_ops 'canary.health' after every pass; this turns it into alarms
    # the same way track.health is read above. The canary never raises an alarm itself: run_once() clears every latch
    # that is not in a tick's paging list, so it would read "resolved" within two minutes.
    #   canary          PAGES when the same check has failed CANARY_PAGE_AFTER passes in a row (a first failure
    #                   re-runs 3 minutes later, so a real break pages in about 6-10 minutes). Soft stages never page.
    #   canary-paused   digest only: lynxr_ops 'canary.pause' is set.
    #   canary-stale    digest only: no report for CANARY_STALE_H hours although the worker is up (so it is not just
    #                   "Fly is down", which worker-down already covers).
    #   canary-soft     digest only: a soft stage failed in the last 24h; scripts still deliver.
    #   canary-video    digest only: a test video no longer downloads (its backup does).
    # No body here carries an http URL, an email or an id over 8 characters; an image ref is a registry reference with
    # no scheme, which is allowed.
    cv = canary if isinstance(canary, dict) else {}
    if cv.get("paused"):
        alarms.append({
            "key": "canary-paused",
            "title": "pipeline canary paused",
            "body": ("the pipeline canary is paused (lynxr_ops canary.pause). "
                     "nothing checks the script path between real pastes."),
            "priority": 2, "tags": "warning", "page": False,
        })
    else:
        streaks = cv.get("streak") if isinstance(cv.get("streak"), dict) else {}
        worst, worst_n = None, 0
        for name, n in streaks.items():
            if isinstance(n, int) and not isinstance(n, bool) and n > worst_n:
                worst, worst_n = name, n
        if worst is not None and worst_n >= CANARY_PAGE_AFTER:
            f = (cv.get("fails") or {}).get(worst) if isinstance(cv.get("fails"), dict) else None
            f = f if isinstance(f, dict) else {}
            stage = f.get("stage") or "?"
            what = {"tiktok": "tiktok video", "instagram": "instagram video", "ping": "model ping",
                    "script": "model script run", "pipeline": "pipeline import"}.get(worst, worst)
            f_at = _parse_iso(f.get("at"))
            ago_txt = f"{max(0, (now - f_at).total_seconds()) // 60:.0f}m ago" if f_at else "?"
            good = str(cv.get("last_good_image") or "")
            img = str(f.get("image") or "")
            if good and img and img != good:
                hint = f"it last passed on an older image. to roll back: fly deploy --image {good} -a lynxr-worker. "
            elif worst in ("tiktok", "instagram") and stage == "download":
                hint = ("nothing was deployed since it last passed, so this is likely a platform change: "
                        "run actions > refresh worker image to pull the newest yt-dlp. ")
            else:
                hint = ""
            alarms.append({
                "key": "canary",
                "title": f"script pipeline broken at {stage} ({f.get('platform') or worst})",
                "body": (f"the canary's known-good {what} failed at {stage} {worst_n} times in a row, last {ago_txt}: "
                         f"{f.get('reason') or '?'}. {hint}no creator data was touched; the next real paste will "
                         "likely fail the same way. fly logs | grep canary"),
                "priority": 4, "tags": "rotating_light", "page": True,
            })
    cv_at = _parse_iso(cv.get("at"))
    if (cv_at is not None and worker_seen_at is not None
            and (now - worker_seen_at).total_seconds() <= 10 * 60
            and (now - cv_at).total_seconds() > CANARY_STALE_H * 3600):
        alarms.append({
            "key": "canary-stale",
            "title": f"pipeline canary silent for {CANARY_STALE_H:g}h",
            "body": (f"the pipeline canary has not reported for {(now - cv_at).total_seconds() / 3600:.0f}h "
                     "although the worker is up. fly logs | grep canary"),
            "priority": 2, "tags": "warning", "page": False,
        })
    soft_seen = cv.get("soft_seen") if isinstance(cv.get("soft_seen"), dict) else {}
    soft_names = sorted(k for k, v in soft_seen.items()
                        if (_parse_iso(v) is not None and (now - _parse_iso(v)).total_seconds() < 24 * 3600))
    if soft_names:
        alarms.append({
            "key": "canary-soft",
            "title": "soft canary checks failing",
            "body": (f"soft canary checks failed in the last 24h: {', '.join(soft_names)}. "
                     "scripts still deliver; worth a look. fly logs | grep canary"),
            "priority": 2, "tags": "warning", "page": False,
        })
    gone = cv.get("video_gone") if isinstance(cv.get("video_gone"), dict) else {}
    gone_platforms = sorted(k for k, v in gone.items() if v)
    if gone_platforms:
        alarms.append({
            "key": "canary-video",
            "title": "a canary test video is gone",
            "body": ("a test video in pipeline/canary.json no longer downloads (its backup does): "
                     f"{', '.join(gone_platforms)}. replace it."),
            "priority": 2, "tags": "warning", "page": False,
        })

    # ---- worker-down --------------------------------------------------------
    # Evaluated only when role != "fly". The Fly-side caller writes
    # worker.heartbeat immediately before checking (run_once(beat=True)), so
    # it can never observe its own heartbeat as stale — that property is the
    # whole dead-man's switch, and this now enforces it with `role` instead of
    # relying on the ordering to make it accidental.
    #
    # ONE KEY for all three variants below, deliberately: the latch is one
    # episode and self-resolves the moment Fly comes back, rather than three
    # keys that could each be independently open. raise_alarm's escalation
    # branch (Step 9) is what keeps a worsening state audible even though the
    # key never changes.
    if role != "fly":
        stale = worker_seen_at is None or (now - worker_seen_at).total_seconds() > WORKER_DOWN_MINUTES * 60
        if stale:
            age = "never seen" if worker_seen_at is None else \
                f"{(now - worker_seen_at).total_seconds():.0f}s ago"
            if fallback_alive is True:
                # Degraded, not down: scripts are still written, just slower
                # (cold Whisper, ~3h best-effort scheduling, a 180s hand-off) —
                # and there is no second worker left, so the next failure is a
                # total outage. That is "would need my attention", but a
                # priority-3 page still makes a sound rather than the full
                # rotating_light treatment.
                alarms.append({
                    "key": "worker-down",
                    "title": "fly worker down — github fallback covering",
                    "body": (f"worker.heartbeat last seen {age} (budget {WORKER_DOWN_MINUTES}min). "
                             "scripts still get written, but slower — cold whisper, "
                             "best-effort scheduling measured at ~3h gaps, and a 180s "
                             "hand-off. no second worker left. flyctl status"),
                    "priority": 3, "tags": "warning", "page": True,
                })
            elif fallback_alive is False:
                alarms.append({
                    "key": "worker-down",
                    "title": "NOTHING is writing scripts",
                    "body": (f"worker.heartbeat last seen {age} (budget {WORKER_DOWN_MINUTES}min), "
                             "and the github fallback has not checked in either. every "
                             "pasted link is stuck. flyctl status + github actions"),
                    "priority": 5, "tags": "rotating_light", "page": True,
                })
            else:
                # fallback_alive is None — cannot tell. Today's wording,
                # extended to say so, rather than guessing either direction.
                alarms.append({
                    "key": "worker-down",
                    "title": "worker heartbeat missing",
                    "body": (f"worker.heartbeat last seen {age} (budget {WORKER_DOWN_MINUTES}min). "
                             "fallback status unknown. flyctl status"),
                    "priority": 4, "tags": "rotating_light", "page": True,
                })

    return alarms


# =============================================================================
# 3d. digest()
# =============================================================================

def _fmt_s(val):
    return f"{val:.0f}s" if val is not None else "—"


def _tracking_line(th):
    """The digest's tracking line from lynxr_ops 'track.health''s value: None -> "" (no line); a non-dict or {} -> "no report yet"."""
    if th is None:
        return ""
    if not isinstance(th, dict) or not th:
        return "tracking: no report yet"

    def num(d, k):
        v = d.get(k)
        return v if isinstance(v, int) and not isinstance(v, bool) else 0

    parts = []
    prof = th.get("profiles") if isinstance(th.get("profiles"), dict) else {}
    for plat in ("tiktok", "instagram"):
        s = prof.get(plat)
        if not isinstance(s, dict):
            continue
        bits = [f"{num(s, 'verified')} verified", f"{num(s, 'ok')} ok"]
        for k, word in (("private", "private"), ("gone", "gone"), ("failing", "failing"), ("unknown", "no state yet")):
            if num(s, k):
                bits.append(f"{num(s, k)} {word}")
        if num(s, "stuck"):
            bits.append(f"{num(s, 'stuck')} stuck over 48h")
        parts.append(f"{plat} " + ", ".join(bits))
    room = th.get("apify_room")
    if (isinstance(room, list) and len(room) == 2
            and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in room)):
        spent, ceiling = float(room[0]), float(room[1])
        txt = f"apify ${spent:.2f} of ${ceiling:.2f}"
        stops = th.get("ig_stops") if isinstance(th.get("ig_stops"), dict) else {}
        for tier in ("free", "pro"):
            s = stops.get(tier)
            if isinstance(s, (int, float)) and not isinstance(s, bool) and ceiling > 0 and spent >= s * ceiling:
                txt += f", {tier} instagram paused"
        parts.append(txt)
    off = th.get("switches_off")
    if isinstance(off, list) and off:
        parts.append("OFF: " + ", ".join(str(x) for x in off[:5]))
    return "tracking: " + (" · ".join(parts) if parts else "no profiles yet")


def digest(rows, sources_total, worker_seen_at, now, open_alarms=None, fallback_seen_at=None, canary=None, track=None):
    """One daily message, priority 2 (arrives without a sound). THE DIGEST IS
    WHAT MAKES SILENCE MEAN SOMETHING — without a daily "all good" the owner
    cannot tell a healthy system from a dead alarm.

    `open_alarms`, when given, is the FULL list check_all() returned this
    tick — paging AND digest-only. Line 4 narrows to paging alarms (what the
    owner already knows about, since those already paged); the new line 5 is
    the ONLY place a digest-only alarm (rerun:*, sources-stalled, softfail:*)
    is ever reported, so it must not be dropped.

    `fallback_seen_at`, when given, extends the sources line with the
    GitHub-fallback heartbeat alongside the Fly one.

    `canary` is lynxr_ops 'canary.health''s value. None (the default) adds no
    line at all, so every existing digest expectation is unchanged; {} reads
    "canary: no report yet".

    `track` is lynxr_ops 'track.health''s value; None (the default) adds no line.
    """
    report = LR.build_report(rows, "24h", 60, now=now)
    if report["n"]:
        line1 = (f"24h: {report['n']} scripts · p50 {_fmt_s(report['p50'])} "
                 f"p90 {_fmt_s(report['p90'])} p95 {_fmt_s(report['p95'])} · "
                 f"{report['under_sla']}/{report['n']} under 60s")
        line2 = (f"queue {_fmt_s(report.get('queue_median'))} / "
                 f"source+format {_fmt_s(report.get('source_median'))} / "
                 f"adapt {_fmt_s(report.get('adapt_median'))}")
    else:
        line1, line2 = "24h: 0 scripts", ""
    worker_txt = "never seen" if worker_seen_at is None else \
        f"{(now - worker_seen_at).total_seconds():.0f}s ago"
    fallback_txt = "fallback never seen" if fallback_seen_at is None else \
        f"fallback {(now - fallback_seen_at).total_seconds():.0f}s ago"
    line3 = f"sources {sources_total} total · worker seen {worker_txt} · {fallback_txt}"
    # ---- quality: thin scripts and give-ups, quiet — a signal, not an outage.
    # Same "fails loud" rule the alarms above use: a missing timestamp counts
    # as inside the window rather than being silently excluded.
    thin_hits = sum(
        1 for row in rows
        for a in (row.get("data") or {}).get("adaptations") or []
        if (a.get("thin") or {}).get("at")
        and (now - (LR.parse_iso(a["thin"]["at"]) or now)).total_seconds() <= 24 * 3600)
    given_up_hits = sum(
        1 for row in rows
        for a in (row.get("data") or {}).get("adaptations") or []
        if a.get("finalWhy") == "gave_up"
        and (now - (LR.parse_iso(a.get("attemptedAt") or a.get("claimedAt")) or now))
            .total_seconds() <= 24 * 3600)
    # The two ways a creator's paste ends without a script that are NOT paged:
    # "unreachable" (the platform never said why after ~30 min of trying) and a
    # refused bad link. The stamp is claimedAt, falling back to addedAt, because
    # link refusals are never claimed. Missing stamp counts as inside.
    def _in_24h(a):
        return (now - (LR.parse_iso(a.get("claimedAt") or a.get("addedAt")) or now)
                ).total_seconds() <= 24 * 3600
    unreachable = sum(
        1 for row in rows
        for a in (row.get("data") or {}).get("adaptations") or []
        if a.get("finalWhy") == "unreachable" and _in_24h(a))
    bad_links = sum(
        1 for row in rows
        for a in (row.get("data") or {}).get("adaptations") or []
        if a.get("finalWhy") == "wall" and a.get("noteKind") in ("link", "fetch")
        and a.get("fetchClass") == "input" and _in_24h(a))
    line_quality = (f"quality: {thin_hits} thin · {given_up_hits} given up · "
                    f"{unreachable} unreachable · {bad_links} bad links (24h)")
    hits = raw_notes(rows)
    line3_notes = "notes: clean" if not hits else \
        f"notes: {len(hits)} with raw text ({', '.join(hits[:5])})"
    if open_alarms:
        paging = sorted(a["key"] for a in open_alarms if a.get("page", True))
        line4 = "open alarms: " + ", ".join(paging) if paging else "open alarms: none"
        quiet = sorted(a["key"] for a in open_alarms if not a.get("page", True))
        line5 = "quiet: " + ", ".join(quiet) if quiet else ""
    else:
        line4 = "open alarms: none"
        line5 = ""
    line_canary = ""
    if canary is not None:
        cdict = canary if isinstance(canary, dict) else {}
        if not cdict:
            line_canary = "canary: no report yet"
        else:
            hist = [h for h in (cdict.get("history") if isinstance(cdict.get("history"), list) else [])
                    if isinstance(h, dict)]
            # Same rule as given_up_hits above: a missing stamp counts as inside the window.
            inside = [h for h in hist
                      if (now - (LR.parse_iso(h.get("at")) or now)).total_seconds() <= 24 * 3600]
            n_ok = sum(1 for h in inside if h.get("ok"))
            last_full = _parse_iso(cdict.get("last_full_at"))
            full_ago = "never" if last_full is None else f"{(now - last_full).total_seconds() / 3600:.0f}h ago"
            script_streak = cdict.get("streak", {}).get("script", 0) if isinstance(cdict.get("streak"), dict) else 0
            ver = (cdict.get("versions") or {}).get("yt_dlp") if isinstance(cdict.get("versions"), dict) else None
            line_canary = (f"canary: {n_ok}/{len(inside)} passes ok (24h) · model run {full_ago} "
                           f"{'ok' if not script_streak else 'FAILING'} · yt-dlp {ver or '?'}")
    line_track = _tracking_line(track)
    return "\n".join(x for x in (line1, line2, line3, line_quality, line3_notes, line4, line5, line_canary, line_track) if x)


# =============================================================================
# 3e. run_once()
# =============================================================================

def _write_heartbeat(key):
    ops_put(key, "worker.heartbeat", {"note": "alive"})


def beat(key):
    """Write worker.heartbeat directly. Called by worker.py's Fly-side loop
    every tick (60s). run_once(beat=True) does the same thing every SECOND
    tick (120s), immediately before it checks anything — that ordering is
    what guarantees the Fly-side caller can never observe its own heartbeat
    as stale (see check_all's worker-down comment)."""
    _write_heartbeat(key)


def _worker_seen_at(key):
    latch = ops_get(key, "worker.heartbeat")
    if not latch:
        return None
    return LR.parse_iso(latch.get("updated_at"))


def _fallback_seen_at(key):
    """Mirrors _worker_seen_at, against the second lynxr_ops key the
    fallback loop (--as-fallback) writes every ~60s."""
    latch = ops_get(key, "fallback.heartbeat")
    return LR.parse_iso(latch.get("updated_at")) if latch else None


def _fallback_alive(seen_at, now, role):
    """Tri-state, and the third state matters. True: covering. False:
    measured quiet. None: cannot tell — no row, or lynxr_ops unreadable.
    None must never escalate to the both-down page, because "I have not
    looked" and "it is dead" are opposite claims."""
    if role == "fallback":
        return True     # THIS process is the fallback loop's own check.
                        # Directly observable, not self-certifying: it
                        # asserts its own presence and Fly's absence, never
                        # its own health.
    if seen_at is None:
        return None
    return (now - seen_at).total_seconds() <= FALLBACK_COVER_MINUTES * 60


def _sources_count(key, since=None):
    """Row count of lynxr_sources, optionally filtered to last_seen_at >=
    `since`. Uses Prefer: count=exact + Range: 0-0 so the response body is
    empty and the total comes off Content-Range (verified working: returns
    "0-0/25")."""
    try:
        path = "/rest/v1/lynxr_sources?select=canonical_url"
        if since is not None:
            iso = since.isoformat().replace("+00:00", "Z")
            path += f"&last_seen_at=gte.{urllib.parse.quote(iso, safe='')}"
        req = urllib.request.Request(f"{LR.SB_URL}{path}")
        req.add_header("apikey", key)
        req.add_header("Authorization", f"Bearer {key}")
        req.add_header("Prefer", "count=exact")
        req.add_header("Range", "0-0")
        with urllib.request.urlopen(req, timeout=15, context=SSL_CTX) as r:
            content_range = r.headers.get("Content-Range", "")
            r.read()
        total = content_range.split("/")[-1]
        return int(total) if total.isdigit() else 0
    except Exception as e:  # noqa: BLE001
        log.warning("lynxr_sources count failed: %s", str(e)[:90])
        return 0


def _charges_count(key, since):
    """Row count of lynxr_script_charges charged_at >= `since`. Same
    Prefer: count=exact + Range: 0-0 pattern as _sources_count above, against
    supabase/allowance_ledger.sql's ledger table instead of lynxr_sources.
    Returns 0 (never raises) if that table doesn't exist yet — an owner action
    this module must keep degrading gracefully in front of, same as every
    other table here that isn't applied yet."""
    try:
        iso = since.isoformat().replace("+00:00", "Z")
        path = "/rest/v1/lynxr_script_charges?select=adaptation_id"
        path += f"&charged_at=gte.{urllib.parse.quote(iso, safe='')}"
        req = urllib.request.Request(f"{LR.SB_URL}{path}")
        req.add_header("apikey", key)
        req.add_header("Authorization", f"Bearer {key}")
        req.add_header("Prefer", "count=exact")
        req.add_header("Range", "0-0")
        with urllib.request.urlopen(req, timeout=15, context=SSL_CTX) as r:
            content_range = r.headers.get("Content-Range", "")
            r.read()
        total = content_range.split("/")[-1]
        return int(total) if total.isdigit() else 0
    except Exception as e:  # noqa: BLE001
        log.warning("lynxr_script_charges count failed: %s", str(e)[:90])
        return 0


def _usage_alerts(key):
    """usage_alerts() from supabase/account_limits.sql, or None when it could not answer (not
    applied yet, or the database is unreachable). Never raises."""
    try:
        req = urllib.request.Request(f"{LR.SB_URL}/rest/v1/rpc/usage_alerts", method="POST", data=b"{}")
        for h, v in (("apikey", key), ("Authorization", f"Bearer {key}"), ("Content-Type", "application/json")):
            req.add_header(h, v)
        with urllib.request.urlopen(req, timeout=15, context=SSL_CTX) as r:
            out = json.load(r)
        return out if isinstance(out, dict) else None
    except Exception as e:  # noqa: BLE001
        log.warning("usage_alerts failed: %s", str(e)[:90])
        return None


_APIFY_METER = {"at": 0.0, "value": None}


def _apify_spend():
    """This month's Apify spend, off Apify's OWN ledger — or None.

    DUPLICATED from process_adaptations.apify_budget_ok(). This module may not
    import that one (its import runs logging.basicConfig and mkdir("output/")).
    Same endpoint, same two fields. Change one, change both — the same house
    rule RAW_NOTE_NEEDLES above already follows.

    READS APIFY_METER_TOKEN FIRST, APIFY_API_TOKEN ONLY AS A FALLBACK, AND THAT
    ORDER IS THE POINT. process_adaptations.apify_token() reads
    APIFY_API_TOKEN and nothing else, and having it set is what ENABLES paid
    Instagram view lookups. A machine holding only APIFY_METER_TOKEN therefore
    meters and never spends. A dashboard must not switch on spending as a side
    effect of being installed.

    Returns None on anything at all — no token, a failed call, a malformed
    body. None means the caller writes nothing, which leaves the previous
    reading and its own updated_at in place rather than clobbering a good
    number with a null from a caller that has no token (the GitHub loop)."""
    now = time.time()
    if _APIFY_METER["value"] is not None and now - _APIFY_METER["at"] < COST_APIFY_TTL_S:
        return _APIFY_METER["value"]
    env = LR.load_env(LR.ROOT / ".env")
    token = envcfg.first(os.environ.get("APIFY_METER_TOKEN"), env.get("APIFY_METER_TOKEN"),
                         os.environ.get("APIFY_API_TOKEN"), env.get("APIFY_API_TOKEN"))
    if not token:
        return None
    try:
        req = urllib.request.Request("https://api.apify.com/v2/users/me/limits")
        req.add_header("Authorization", f"Bearer {token}")
        with urllib.request.urlopen(req, timeout=15, context=SSL_CTX) as r:
            d = json.loads(r.read()).get("data") or {}
        account_limit = (d.get("limits") or {}).get("maxMonthlyUsageUsd")
        value = {"spent_usd": float((d.get("current") or {}).get("monthlyUsageUsd") or 0),
                 "account_ceiling_usd": (float(account_limit) if account_limit is not None else None),
                 "breaker_usd": APIFY_BREAKER_USD}
    except Exception as e:  # noqa: BLE001
        log.warning("_apify_spend: limits check failed (%s)", str(e)[:90])
        return None
    _APIFY_METER["at"] = now
    _APIFY_METER["value"] = value
    return value


_THUMB_PRUNE = {"at": 0.0}


def _prune_thumb_meter(key):
    """Delete expired rows from lynxr_thumb_meter (supabase/ig_thumb.sql), at most once an hour.

    privacy/index.html promises the hashed IP addresses the sign-up cover lookup
    counts with are gone within two days. ig_thumb_take() prunes too, but only
    when a paid lookup happens, so a quiet week would keep them; this makes the
    promise true on the clock. Never raises: before the SQL is applied the table
    does not exist, and that is a logged no-op."""
    now = time.time()
    if now - _THUMB_PRUNE["at"] < 3600:
        return
    _THUMB_PRUNE["at"] = now
    try:
        iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        req = urllib.request.Request(
            f"{LR.SB_URL}/rest/v1/lynxr_thumb_meter?expires_at=lt.{urllib.parse.quote(iso, safe='')}",
            method="DELETE")
        req.add_header("apikey", key)
        req.add_header("Authorization", f"Bearer {key}")
        urllib.request.urlopen(req, timeout=10, context=SSL_CTX).read()
    except Exception as e:  # noqa: BLE001
        log.info("_prune_thumb_meter skipped: %s", str(e)[:90])


def _maybe_digest(key, rows, now, open_alarms=None, force=False):
    if not force:
        if now.hour < DIGEST_HOUR_UTC:
            return False
        latch = ops_get(key, "digest.last")
        if latch and (latch.get("value") or {}).get("date") == now.date().isoformat():
            return False
    worker_seen_at = _worker_seen_at(key)
    fallback_seen_at = _fallback_seen_at(key)
    sources_total = _sources_count(key)
    body = digest(rows, sources_total, worker_seen_at, now, open_alarms=open_alarms,
                  fallback_seen_at=fallback_seen_at,
                  canary=(ops_get(key, "canary.health") or {}).get("value") or {},
                  track=(ops_get(key, "track.health") or {}).get("value") or {})
    notify("daily digest", body, priority=2, tags="chart_with_upwards_trend")
    ops_put(key, "digest.last", {"date": now.date().isoformat()})
    return True


def _fixer_hook(key, alarm_keys, now):
    """Hand every newly opened PAGING alarm to the fixer agent (pipeline/fixer_dispatch.py ->
    .github/workflows/fixer.yml). Inert unless FIXER_DISPATCH_TOKEN and FIXER_ENABLED=1 are in the
    environment, which only the GitHub callers set (adaptations.yml's fallback loop, latency-watch.yml);
    on Fly it returns "disabled" without a network call. Imported lazily, so this module stays
    side-effect-free at import. May never raise into a tick."""
    try:
        import fixer_dispatch
        r = fixer_dispatch.maybe_dispatch(key, sorted(alarm_keys), ops_get, ops_put, now, ssl_ctx=SSL_CTX)
        if r.startswith(("sent", "error")):
            log.info("fixer dispatch: %s", r)
        return r
    except Exception as e:  # noqa: BLE001
        log.warning("fixer dispatch failed: %s", str(e)[:120])
        return "error"


def run_once(key, dry_run=False, beat=False, force_digest=False, role="external"):
    """Fetch, check, latch, notify, and send the daily digest when due.
    Wraps the whole body in try/except — run_once may not raise, ever, no
    matter what the database or the network are doing.

    `role`: "fly" (the Fly-side worker's own loop, via worker.py), "fallback"
    (the GitHub `adaptations.yml` polling loop, via --as-fallback), or the
    default "external" (any other caller, e.g. latency-watch.yml's plain
    --once — an observer, not a worker, so it never claims to be covering
    anything)."""
    try:
        if beat:
            _write_heartbeat(key)
        if role == "fallback":
            # Written before anything else — same ordering `beat=True` uses
            # for Fly's own heartbeat, and for the same reason: this loop
            # must never observe its own presence as stale.
            ops_put(key, "fallback.heartbeat", {"note": "alive"})

        now = datetime.now(timezone.utc)
        rows = LR.fetch_rows(key)
        sources_recent = _sources_count(key, since=now - timedelta(hours=SOURCES_STALL_WINDOW_H))
        worker_seen_at = _worker_seen_at(key)
        charges_24h = _charges_count(key, since=now - timedelta(hours=24))
        fallback_seen_at = _fallback_seen_at(key)
        fallback_alive = _fallback_alive(fallback_seen_at, now, role)
        thumb_ceiling = (ops_get(key, "thumb.ceiling") or {}).get("value")
        track_health = (ops_get(key, "track.health") or {}).get("value")
        usage = _usage_alerts(key)
        canary_health = (ops_get(key, "canary.health") or {}).get("value")
        alarms = check_all(rows, sources_recent, worker_seen_at, now, charges_24h=charges_24h,
                            role=role, fallback_alive=fallback_alive, thumb_ceiling=thumb_ceiling,
                            track_health=track_health, canary=canary_health, usage=usage)

        if dry_run:
            return alarms

        # Only paging alarms latch/notify/clear here — a digest-only alarm
        # (rerun:*, sources-stalled, softfail:*) is reported exclusively by
        # _maybe_digest's "quiet:" line below, never by raise_alarm/notify.
        paging = [a for a in alarms if a.get("page", True)]
        alarm_keys = {a["key"] for a in paging}
        for a in paging:
            raise_alarm(key, a["key"], a["title"], a["body"],
                        a.get("priority", 4), a.get("tags", "rotating_light"))

        # Anything latched open that ISN'T in this tick's PAGING list has
        # cleared — including a key that was latched open under the old rules
        # and is now demoted: it gets one quiet "resolved" here, correctly.
        # "selftest" is excluded — it is only ever opened/closed by --self-test
        # itself, never by check_all, so a --self-test interrupted mid-way
        # must stay open until deliberately cleared (see verification step 5).
        for ak in _list_open_alarms(key):
            if usage is None and ak.startswith("usage-"):
                continue    # not asked this time, so not known to be over
            if ak != "selftest" and ak not in alarm_keys:
                clear_alarm(key, ak, f"{ak} resolved")

        # After the latches are written above, so every newly opened alarm already has its `opened_at`.
        _fixer_hook(key, alarm_keys, now)

        # The Ops tab's whole feed, written once per completed check. AFTER the
        # dry-run return on purpose. It carries no new decision — it is this
        # tick's findings, verbatim.
        #
        # NOTE FOR THE READER OF A STALE ONE: beat() writes worker.heartbeat
        # BEFORE anything is checked and this row is written only by a pass that
        # got all the way here, so a fresh heartbeat beside a stale snapshot
        # means the worker is alive and the CHECKER is blind — which is exactly
        # the false all-clear run #168 produced. Deliberately not written on the
        # blind path: the write needs the same database the check just failed on,
        # and staleness is the more honest signal than a marker that may not
        # land.
        ops_put(key, "ops.snapshot",
                ops_snapshot_value(alarms, charges_24h, sources_recent, role, now))
        spend = _apify_spend()
        if spend is not None:
            ops_put(key, "cost.apify", spend)
        _prune_thumb_meter(key)

        _maybe_digest(key, rows, now, open_alarms=alarms, force=force_digest)
        return alarms
    except Exception as e:  # noqa: BLE001
        log.warning("run_once() failed: %s", str(e)[:160])
        # NOT `return []` — that read as "checked, nothing wrong" to main(),
        # which is exactly the false all-clear that let this module go quiet
        # on run #168's header ValueError while it had not read a single row.
        # A blind run and a healthy run must never look the same.
        return [{"key": "watchdog-blind", "page": False, "priority": 2,
                "tags": "warning",
                "title": "watchdog could not read the database",
                "body": str(e)[:160]}]


def _self_test(key):
    """Raise then clear one alarm under the reserved key "selftest", so the
    ntfy channel and the lynxr_ops latch can both be proven working WITHOUT
    hand-editing production data. Two notifications: a priority-4 alarm, then
    a priority-2 resolve. Running this twice in a row must produce two
    alarms, not one — that is the proof the latch is actually being cleared
    rather than merely never opening."""
    raise_alarm(key, "selftest", "self-test alarm",
                "pipeline/watchdog.py --self-test — ignore if you did not run this",
                priority=4, tags="rotating_light")
    time.sleep(3)
    clear_alarm(key, "selftest", "self-test resolved")


# =============================================================================
# 3f. ci_failure_verdict() — the workflow's page decision, moved into Python
# =============================================================================
#
# A shell-level `if: failure()` curl cannot make this judgement: deciding
# whether a creator is affected requires reading worker.heartbeat out of
# lynxr_ops, and distinguishing "the table answered and there is no
# heartbeat" from "I could not read the table at all" — which ops_get()
# cannot express, since it returns None for both and they mean opposite
# things. Hence _ops_probe() below, instead of ops_get().

def _ops_probe(key):
    """(readable, worker_seen_at). One direct GET of
    lynxr_ops?key=eq.worker.heartbeat&select=updated_at&limit=1, so a
    successful read with no rows is distinguishable from a failed read.
    Returns (False, None) on any exception, and logs it."""
    try:
        req = urllib.request.Request(
            f"{LR.SB_URL}/rest/v1/lynxr_ops?key=eq.worker.heartbeat&select=updated_at&limit=1")
        req.add_header("apikey", key)
        req.add_header("Authorization", f"Bearer {key}")
        with urllib.request.urlopen(req, timeout=10, context=SSL_CTX) as r:
            rows = json.load(r)
        seen_at = LR.parse_iso(rows[0].get("updated_at")) if rows else None
        return True, seen_at
    except Exception as e:  # noqa: BLE001
        log.warning("_ops_probe failed: %s", str(e)[:120])
        return False, None


def ci_failure_verdict(worker_seen_at, ops_readable, now):
    """Pure. What to do when a GitHub job that keeps lynxr running has just
    failed. Returns {"page", "priority", "alarm_key", "title", "body", "why"}.

    Both-down reuses the "worker-down" latch key deliberately, so a later
    --once from latency-watch.yml that still sees Fly stale keeps the SAME
    episode open rather than sending a "resolved" into a live outage, and
    clears it the moment Fly returns. "ci-unverified" is its own key and
    clears on the first healthy run_once."""
    if not ops_readable:
        return {"page": True, "priority": 4, "alarm_key": "ci-unverified",
                "title": "could not verify whether a creator is affected",
                "body": "lynxr_ops was not readable — cannot tell whether Fly is covering.",
                "why": "unknown"}

    stale = worker_seen_at is None or (now - worker_seen_at).total_seconds() > FALLBACK_COVER_MINUTES * 60
    if not stale:
        return {"page": False, "priority": 0, "alarm_key": None,
                "title": None, "body": None, "why": "fly-covering"}

    age = "never seen" if worker_seen_at is None else \
        f"{(now - worker_seen_at).total_seconds():.0f}s ago"
    return {"page": True, "priority": 5, "alarm_key": "worker-down",
            "title": "NOTHING is writing scripts",
            "body": f"worker.heartbeat last seen {age} — and this fallback job just failed too.",
            "why": "both-down"}


def ops_snapshot_value(alarms, charges_24h, sources_recent, role, now):
    """The lynxr_ops `ops.snapshot` row — everything one tick found, for the
    agency app's Ops tab to read. PURE, for the same reason check_all() is:
    the shape a dashboard depends on has to be testable without a network.

    WHY IT CARRIES THE FULL LIST, PAGING AND QUIET ALIKE. A digest-only alarm
    (rerun:, sources-stalled, softfail:) never latches and never pages, so
    until now it existed only in memory between this tick and the 15:00 UTC
    digest. This row is the only place it is visible in between, and that is
    the whole reason the Ops tab beats the digest.

    THIS IS NOT A SECOND ALERTING CHANNEL. Nothing here notifies. The row is
    written and sits there; something has to come and look.

    Alarm bodies are safe to expose here by construction — watchdog.py's own
    invariant is that no body carries an email, a source URL, a brand name or
    an id longer than 8 characters, because the ntfy topic is a bearer secret
    on a public server. Staff are strictly more trusted than that. Bodies are
    still capped at 300 characters so one long exception string cannot bloat
    the row."""
    return {
        "at": now.isoformat().replace("+00:00", "Z"),
        "role": role,
        "inflight_sla_s": INFLIGHT_SLA,
        "daily_script_cap": DAILY_SCRIPT_CAP,
        "charges_24h": int(charges_24h or 0),
        "sources_recent": int(sources_recent or 0),
        "sources_stall_window_h": SOURCES_STALL_WINDOW_H,
        "alarms": [{
            "key": a.get("key") or "",
            "title": str(a.get("title") or "")[:200],
            "body": str(a.get("body") or "")[:300],
            "priority": int(a.get("priority") or 0),
            "tags": a.get("tags") or "",
            "page": bool(a.get("page", True)),
        } for a in (alarms or [])],
    }


# =============================================================================
# 3g. CLI
# =============================================================================

def main():
    envcfg.sanitize_environ()
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--once", action="store_true", help="run one check (the default)")
    ap.add_argument("--dry-run", action="store_true",
                    help="print what would be sent; touch no latch, send nothing")
    ap.add_argument("--digest", action="store_true", help="force the daily digest now")
    ap.add_argument("--json", action="store_true", help="machine-readable output")
    ap.add_argument("--self-test", action="store_true",
                    help="raise then clear one alarm under the reserved key 'selftest'")
    ap.add_argument("--as-fallback", action="store_true",
                    help="this IS the GitHub fallback loop (adaptations.yml's polling "
                         "step) — writes fallback.heartbeat every call, which is the "
                         "signal every other caller reads to decide whether the "
                         "fallback is covering for Fly")
    ap.add_argument("--ci-failed", action="store_true",
                    help="a GitHub job that keeps lynxr running just went red. Decide "
                         "whether a creator is actually affected (reading "
                         "worker.heartbeat out of lynxr_ops) before paging — always "
                         "exits 0, since the job is already red")
    args = ap.parse_args()

    env = LR.load_env(LR.ROOT / ".env")
    try:
        key = envcfg.secret("SUPABASE_SERVICE_ROLE_KEY",
                            env.get("SUPABASE_SERVICE_ROLE_KEY"),
                            os.environ.get("SUPABASE_SERVICE_ROLE_KEY"))
    except ValueError as e:
        sys.exit(str(e))
    if not key:
        sys.exit("SUPABASE_SERVICE_ROLE_KEY not set (.env or environment)")

    if args.self_test:
        _self_test(key)
        print("self-test: alarm raised, then cleared — check the phone for two messages")
        return

    if args.ci_failed:
        ops_readable, worker_seen_at = _ops_probe(key)
        now = datetime.now(timezone.utc)
        v = ci_failure_verdict(worker_seen_at, ops_readable, now)
        print(f"why: {v['why']}")
        if v["page"]:
            repo = os.environ.get("GITHUB_REPOSITORY", "")
            run_id = os.environ.get("GITHUB_RUN_ID", "")
            run_no = os.environ.get("GITHUB_RUN_NUMBER", "")
            ref = f"{repo}#{run_no} ({run_id})" if repo else f"run {run_id}"
            body = f"{v['body']} {ref}"
            raise_alarm(key, v["alarm_key"], v["title"], body, v["priority"], "rotating_light")
            print(f"paged: {v['alarm_key']} (priority {v['priority']})")
        else:
            print("no page — fly is covering")
        # ALWAYS exit 0: the job is already red, and a second failure mode
        # here would only obscure it.
        return

    role = "fallback" if args.as_fallback else "external"
    alarms = run_once(key, dry_run=args.dry_run, force_digest=args.digest, role=role)

    blind = any(a["key"] == "watchdog-blind" for a in alarms)

    if args.json:
        print(json.dumps(alarms, indent=2))
    else:
        if not alarms:
            print("no breaches")
        for a in alarms:
            print(f"{a['key']}: {a['title']}")
            print(f"  {a['body']}")
        if blind:
            print("CHECK FAILED — could not read the database, so this is NOT an all-clear")

    # Never exit non-zero ON A BREACH — that is what pinned latency-watch.yml
    # permanently red off one 1548s sample. This module's whole point is a
    # notification the owner sees on their phone, not a red X nobody watches.
    #
    # Exit 2 is different: it means "I could not check", not "something is
    # broken". A green run must never be allowed to mean "I looked and it was
    # fine" when it actually means "I never looked" — that is the false
    # all-clear that let run #168 onward look healthy while dying on the
    # first Supabase call of every pass.
    if blind:
        sys.exit(2)


if __name__ == "__main__":
    main()
