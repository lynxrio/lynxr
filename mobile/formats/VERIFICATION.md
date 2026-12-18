# Format integration observed results — 2026-12-01

Internal-only increment stacked on Creator Studio. No real annotations, footage,
creator outcomes, inference, production connection or public release is claimed.

| Check | Observed result |
|---|---|
| TypeScript | Passed |
| Node mobile suite | 28/28 passed, including three format/provenance/fixture tests |
| Isolated backend suite | 17/17 passed: 12 existing real local Postgres/injected-worker tests plus five offline format adapter tests |
| Existing repository gate | 30/30 scripts passed |
| Python lint, JS syntax, diff whitespace | Passed |
| Actual format XCUITest | Passed: inspect design, select disposable owned brand, acknowledge synthetic output, create demo, open saved Studio project and verify spoken hook |

The simulator used Xcode 27.2 / iOS 27.2. Its native Debug binary was built from
PR A's identical native sources; Metro served this branch's JS bundle. Result:
`FormatUIFinal.xcresult`, 1 test, 0 failures. This verifies the real React Native
flow through the actual local project store, not provider generation. No native
module or dependency differs from PR A. PR A's standalone Release build was
separately installed/launched without Metro; a standalone **PR B** build is not
claimed. [Actual simulator screenshot](screenshots/format-demo-studio.png).

The model adapter tests inject a stub and parse existing ADAPT_SYSTEM/ADAPT_SCHEMA
constants without importing side-effectful provider code. Existing pure script
checks run; real model quality, actual thin-script detection, fit calibration,
rights clearance and source-relative structure agreement are not established.
The adapter remains unconnected. No jobs, allowance or creator JSON are written
by this feature; the optional local seed uses the existing owner-scoped brand RPC
against the fixed disposable database container.

## Reproduce

Start the local stack/accounts described in `mobile/launch/INTERNAL_TESTING.md`.
Stop the optional test processor while running DB tests so it cannot claim test
jobs. No hosted credentials are needed.

```sh
npm ci --prefix mobile
npm --prefix mobile run typecheck
npm --prefix mobile test
python3 -m unittest discover -s mobile/backend/tests -p 'test_*.py' -v
uv run --with anthropic --with certifi python tools/fixer/run_tests.py
python3 mobile/tools/seed_local.py
python3 mobile/tools/format_seed.py
node mobile/tools/add_ui_tests.js
node mobile/tools/add_format_ui_tests.js
```

Run Metro through `tools/local_env.py` from mobile and build the Debug simulator
app. Run scheme `LynxrLocalTests` with
`-only-testing:LynxrUITests/FormatUITests`, a concrete simulator destination,
local ad-hoc signing and a fresh xcresult path, as in the launch guide. Freeze app
source during the run. The seed and demo are explicitly synthetic. Do not enable
this path in a shipping build or turn the fixture into a claimed model result.

## Decision

Ready for bounded code review; **not approved to merge, deploy or ship**. Real
format-to-script generation requires approved nonproduction infrastructure,
server ownership/charging/idempotency integration and a separately bounded
inference budget. Physical capture and free-account provisioning remain PR A's
unverified device gates. No current-trend, performance or predictive claim is
supported by these authored formats.
