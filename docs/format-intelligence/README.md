# Historical Format Intelligence v1

A private, populated research experience: browse real historical evidence, inspect source links and limitations, select an owned brand, author an original script, and open that preparation in the internal app's existing Creator Studio. No production generation, provider requests, media download or copied source dialogue.

## Run

Python 3.12+ standard library. The existing local mobile Supabase stack provides **only synthetic-account Auth and owner-scoped reads**; private preparations live in SQLite outside Git. Never substitute production credentials or a remote Supabase origin. This server is not a deployable customer service.

```sh
python3 -m research.format_intelligence.server \
  --data-dir /absolute/private/quant-terminal-data \
  --split /absolute/private/creator-split-v1.json \
  --workspace /absolute/private/format-workspace/preparations.sqlite \
  --mobile-backend /absolute/checkout/mobile/backend
```

Open `http://127.0.0.1:8768`. Sign in using an already provisioned isolated `@example.invalid` account. Account A and B fixtures and local setup are documented in the mobile branch; do not reset an existing stack. The Auth origin is fixed to `http://127.0.0.1:54421`. The CLI reads local status into memory without printing or saving keys. Owned brands combine legacy brand data and the existing STABLE `mobile_snapshot` read. The server does not call brand creation, job submission, allowance consumption or any creator update endpoint.

The catalog must already contain the authorized, checksummed Bright Data and educational inputs plus the unchanged Mission 007 creator-grouped split. Raw files and databases are deliberately absent from Git. There is no background downloader or provider integration. This increment selectively reuses the existing Quant Lab parsers, reference calculation and frozen-split loader; it does not replace them or launch the old all-record server.

## Use

1. Select one source. Educational records support global human-label grouping; Bright Data remains a separately browsable metadata sample.
2. Choose your owned brand. Filter by known topic/hook/delivery/pacing, creator or publication date. Publication filters are **not historical availability cutoffs**.
3. Inspect supporting original Reel links and observed counters. Exact clocks, unknown structures and insufficient evidence remain visible.
4. Write your own hook, spoken beats, visual directions, target timings and CTA. Confirm the research-only preparation. Nothing is automatically generated.
5. Save privately. Prepared scripts are visible only to that authenticated account. Export the deterministic evidence report separately as JSON.
6. In the matching **local simulator** build, open Menu → Prepared Formats → Review your script → Continue to Creator Studio. Edit before first creation. Reopening an existing project preserves its edits, takes and exports instead of resetting it.

The native bridge is present only when `EXPO_PUBLIC_LOCAL_TEST=1` **and** the Supabase origin exactly matches the approved loopback stack. It reads a fixed loopback endpoint with a current account token; it cannot submit generation jobs. A physical iPhone cannot use the Mac's loopback address. Remote/internal device distribution requires a separately approved authenticated staging service and data-serving permissions.

## Evidence and ranking

237 permitted annotated Reels from 16 handles; 63 reserved annotation payloads remain sealed. 983 Bright Data Reels from 983 handles are separate (17 additional sample rows are not Reels). There are 178 eligible coarse-age creator-reference posts and 22 exploratory label-combination candidates in the permitted annotated subset.

A post reference requires at least four **other** same-source, same-handle, same-counter-definition posts in the same coarse calendar-age band and a positive reference median. It is leave-one-out, based on the fixed permitted corpus, and does not change with UI filters. These are contemporaneous descriptive references, not prior creator baselines. Rounded counters, age bands and selected feed sampling limit comparability.

Candidates group the observed hook × delivery × pacing labels. Hooks overlap. CTA categories and topic labels are retained as supporting facets; no ordered beats, transcript, cuts, product timing or reveal are invented. Eligibility requires three posts, two reference handles and all three grouping fields. Two handles do not prove independent creators or replicated success. Each handle contributes its median post ratio; the displayed candidate value is the median of those creator medians. Eligibility and ranking do not imply the ratio exceeds one.

Sort modes keep performance, handle breadth and literal brand-topic overlap separate. Tie breakers are documented in the JSON report; IDs and bootstrap seeds are deterministic. At least five reference handles are needed for the fixed-seed creator bootstrap stability range. It is not a population confidence interval or significance test. Fewer handles show an unavailable range. Brand overlap is literal text matching, not semantic suitability or an efficacy claim.

No predictions, causal claims, prospective alpha, commercial serving approval or source-media-processing permission are returned. Nulls, zero views, unavailable and deleted records are retained. The public samples cannot establish counts or inclusion probabilities for posts never collected.

## Checks

```sh
python3 -m unittest discover -s research/format_intelligence -t . -v
node --check research/format_intelligence/web/app.js
python3 tools/check_stamp.py
# Explicitly opt in only on the authorized research machine:
LYNXR_REAL_CATALOG=1 python3 -m unittest discover -s research/format_intelligence -t . -v
# With requirements-ci.txt installed in an isolated Python environment:
python3 tools/fixer/run_tests.py
```

Real-input test paths currently match the authorized workstation; moving the private files requires updating the opt-in test's root. CI has no private data, credentials or networked inference. It skips only the opt-in real-catalog check. Tests exercise actual HTTP authentication/CSRF/Host boundaries, account separation, revoked permissions, malformed input, deterministic ordering, fixed creator references, counter-definition separation, missingness and reserved-set exclusion. See [verification](VERIFICATION.md), [data rights](DATA-RIGHTS.md) and [branch audit](DEPENDENCIES.md).
