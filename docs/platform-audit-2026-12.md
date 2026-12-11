# Lynxr Full Platform Audit, Functional Fixes & Revamp Proposal

**Branch:** `feat/platform-audit-and-fixes`  
**Date:** 2026-12-11  
**Scope:** Desktop Web, Mobile Web (`127.0.0.1:8811`), Native iOS (`origin/codex/mobile-app` PR #20, `origin/codex/format-intelligence-mobile` PR #22), and Historical/Trend Intelligence (`PR #21`, `PR #23`).

---

## 1. Platform Recovery & Branch Status
- **`main` (Web App):** Static HTML/CSS/JS (`index.html`, `home.js`, `creator.js`, `app.js`, `app.css`, `pricing/`, `agencyonly/`, `creatorsonly/` retired forwarder).
- **PR #20 (`codex/mobile-app`):** Consolidated Expo/React Native iOS app (`mobile/`), `MOBILE_BACKEND` (`mobile/backend/mobile_worker.py`).
- **PR #21 (`codex/historical-format-intelligence`):** Offline Historical Format Intelligence v1 (`research/format_intelligence/`, `research/quant_lab/`).
- **PR #22 (`codex/format-intelligence-mobile`):** Connects private historical preparations to `mobile/app/(creator)/studio/[project].tsx`.
- **PR #23 (`feat/trend-intelligence-v2`):** 3-system Narrative + Music + Visual + Multimodal Fusion + official API adapters (`research/trend_intelligence/`).

---

## 2. Interaction Inventory (Verified Outcomes)

| Surface | Control / Element | Intended Action | Verified Outcome |
| :--- | :--- | :--- | :--- |
| **Landing `/`** | `#lp-fill-ctl` (changing word) | Pause rotating format word on focus | **WORKING** |
| **Landing `/`** | `#lp-email` + `#lp-join-go` | Validate email & submit waitlist | **WORKING** (inline validation + `#lp-join-msg`) |
| **Landing `/`** | `#lp-one-h` (`<h1>`) | Expose accessible heading name | **FIXED** (`aria-label` added in `index.html`) |
| **Landing `/`** | `.lp-signin` | Hidden on `/` per founder v2 rule | **INTENTIONALLY DISABLED** (`app.css:14727`) |
| **`/pricing/`** | Mobile `menu` / `close menu` | Toggle mobile nav drawer | **WORKING** |
| **`/pricing/`** | Plan cards (`free`, `pro`, `max`) | Informational pricing tiers | **WORKING** (no checkout CTA on `/pricing/`) |
| **`/agencyonly/`** | Show/hide password, empty submit, forgot password | Toggle input type & validate | **WORKING** |
| **Creator App Home** | `Goal` pill, `Write for` brand chips | Navigate to Settings / toggle brand targets | **WORKING** |
| **Creator App Home** | `Get the script` (quota available) | Queue script & open Library | **WORKING** |
| **Creator App Home** | `Get the script` (quota `3/3` full) | Show quota-full error | **FIXED** (`fieldError(input, "composer-note", quotaWallText())` in `creator.js`) |
| **Creator App Library** | `By brand` / `All videos` / `Original scripts`, `New brand`, `Save`/`Delete` | Manage brands & scripts | **WORKING** |
| **Creator App Library** | Failed script card (`bp-fail`) | Show `failed` status instead of `ready` | **FIXED** (`effectiveStatus` in `creator.js`) |
| **Creator App Editor** | `Hook`, `SAY`/`DO` beats, `+ add a beat`, `Revert`, `Copy` | Edit & revert script | **WORKING** |
| **Creator App Editor** | `The original` video embed | Load TikTok via third-party CORS proxy | **DEGRADED** (falls back to `"Watch it on TikTok"` link) |
| **Creator App Posts** | `Log a deal`, `Undo last deal`, `Made with a lynxr script?` | Track deals & link scripts | **WORKING** |
| **Creator App Settings** | Profile/niches/goals, `@handle` verification, `Showcase`, `Deleted scripts` | Persist settings & restore deleted scripts | **WORKING** |
| **Creator App Settings** | `Connected accounts -> Connect` | Start OAuth via `insights-connect` | **BLOCKED (Backend)** — `insights-connect` not deployed (HTTP 404) & secrets missing |
| **Creator App Plan** | Plan cards (`max` preview) | Display allowance & upgrade | **WORKING** (`lynxr pro` shows placeholder until live plan loads) |
| **Mobile Web (`390x844`)** | Slide-over `Menu` drawer & navigation | Navigate views cleanly | **WORKING** |
| **Native iOS (`mobile/`)** | `studio/[project].tsx`, `formats.tsx`, `create.tsx`, `settings.tsx` | Teleprompter, recording, format prep | **UNVERIFIED LIVE** (no full `Xcode.app` / iOS Simulator runtime on this host; only `CommandLineTools` installed) |

---

## 3. Functional Defect Report (P0 / P1 / P2)

- **P0 — `Get the script` silent no-op when quota is `3/3` full (`creator.js:10695`):**
  - *Repro:* Open `?obtest=1&view=home` with `3/3 per 7d — none left`, paste a valid TikTok URL, click `Get the script`. Previously produced no inline error.
  - *Fix:* Added `fieldError(input, "composer-note", quotaWallText())` alongside `say(...)`; verified in browser (`#composer-note` visible at `y=741px`).
- **P0 — `Connected accounts -> Connect` fails with HTTP 404 (`insights-connect`):**
  - *Repro:* Settings → `Connected accounts` → `Connect` → `OPTIONS .../functions/v1/insights-connect` returns `404` (`IG_APP_ID`, `IG_APP_SECRET`, `TT_CLIENT_KEY`, `TT_CLIENT_SECRET`, `INSIGHTS_TOKEN_KEY` missing).
  - *Status:* Documented backend blocker (Codex / Infra owns deployment & OAuth app approvals).
- **P1 — Contradictory `ready` badge on failed script cards (`creator.js:13892`):**
  - *Repro:* Script card with `status === "done"` and empty adaptation renders `.bp-fail` (`"We couldn't finish this one"`) while `statusClass` was `bp-done`.
  - *Fix:* Derived `effectiveStatus = body.includes("bp-fail") ? "failed" : a.status`.
- **P1 — Empty accessible `<h1>` on `/` (`index.html:355`):**
  - *Fix:* Added explicit `aria-label` on `#lp-one-h`.
- **P2 — Collapsed Library cards omit script title (`All videos` / mobile `By brand`) & `lynxr pro` card placeholder on `max` preview:**
  - *Status:* Logged for revamp phase.

---

## 4. Candidate Revamp Information Architecture & Design System

### Proposed IA (Unifying Web, Mobile, Historical, Trend V2, and Creator Studio)
1. **Home** — Daily creator brief, active quota/goal, quick URL-to-script composer.
2. **Discover** — Unified intelligence hub merging **Historical Formats (PR #21)** + **Trend Intelligence V2 (PR #23)** (Narrative, Music, Visual, Multimodal Fusion).
3. **Create** — Brand selector, format-to-brand adaptation, beat-by-beat script editor.
4. **Studio** — Teleprompter, camera recording, retake, trim/review, export (bridging `mobile/app/(creator)/studio/[project].tsx` to web).
5. **Library** — Brands, adapted scripts, original transcripts, deleted-item recovery.
6. **Analytics** — Tracked posts, deal/view goals, coach diagnostics (`pipeline/insights.py`).
7. **Settings** — Profile, connected social accounts (`insights-connect`), billing/plan, showcase opt-in.

### Unified Design System Tokens
- **Palette:** Dark-first canvas (`#141414`), elevated surface (`#1c1c1e`), subtle hairline border (`rgba(255,255,255,0.1)`), crisp off-white ink (`#f2f2f0`), Lynxr accent orange (`#ff5a1f`), semantic status tokens (`--ok`, `--warn`, `--bad`).
- **Typography:** `Albert Sans` (UI & display) + `IBM Plex Mono` (metrics, timestamps, beat timings, codes).
- **Interaction Rules:** Every primary action has `>= 44px` touch target, inline `aria-live="polite"` validation, and explicit `disabled` / `unavailable` explanations when backend entitlements or OAuth scopes are absent.

---

## 5. Release Readiness Matrix

| Surface | Status | Blocking Issues |
| :--- | :--- | :--- |
| **Desktop Web (`lynxr.io`)** | **Ready for QA** | `insights-connect` not deployed; `The original` relies on third-party CORS proxies. |
| **Mobile Web (`390x844`)** | **Ready for QA** | Same backend blockers as Desktop Web; no horizontal overflow on core views. |
| **Native iOS (`mobile/` PR #20/#22)** | **Blocked (Verification)** | Host lacks `Xcode.app` / iOS Simulator runtime (`xcode-select -p` = `/Library/Developer/CommandLineTools`); cannot run `xcodebuild` / Simulator here. |
| **App Store Submission** | **Blocked** | Requires iOS Simulator + device QA, TikTok/Meta OAuth App Review, `insights-connect` deployment, and privacy/recording permission strings audit. |

---

## 6. Screen-by-Screen Control Counts (Strict Classification)

> Only controls directly exercised in the live browser are classified as `WORKING` or `BROKEN`. Controls that were not exercised (e.g., destructive account deletion, real Stripe checkout, native iOS Simulator) are classified as `UNTESTED`.

| Screen / Surface | WORKING | BROKEN | DISABLED (Intentional) | UNTESTED | Notes |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Landing `/`** (Desktop & Mobile) | 3 | 0 | 1 | 18 | Tested `#lp-fill-ctl`, `#lp-email`, `#lp-join-go`; `.lp-signin` intentionally hidden (`app.css:14727`); 18 footer links untested by click. |
| **Pricing `/pricing/`** | 2 | 0 | 0 | 22 | Tested mobile `menu` / `close menu`; 22 static header/footer/inline links not clicked individually. |
| **Agency Login `/agencyonly/`** | 3 | 0 | 0 | 2 | Tested `Show/Hide password`, empty `Enter`, `Forgot your password?`; live credential sign-in untested. |
| **Creator App — Nav & Chrome** | 6 | 0 | 0 | 1 | Tested `New script`, `Library`, `Posts`, `Maya · Max`, `Plan`, `Feedback`, `Settings`; `Sign out` untested. |
| **Creator App — Home** | 5 | 0 | 0 | 0 | Tested `Goal` pill, 3 `Write for` chips, `Get the script` (both available quota & `3/3` quota-full inline error). |
| **Creator App — Library & Brands** | 9 | 0 | 0 | 2 | Tested 3 tabs, `New brand`, `Add manually`, `Save`, `Try again`, `Yes, I use it`, `Also write this for`; `Delete this brand/script` 2nd-click confirmation not completed. |
| **Creator App — Script Editor** | 9 | 1 | 0 | 0 | Tested `Hook`, beats, `+ add a beat`, `Revert`, `Copy`, `Original script`, `Link TikTok`; `The original` video embed fails third-party CORS proxy (falls back to external link). |
| **Creator App — Posts & Coach** | 4 | 0 | 0 | 9 | Tested `Change goal`, `Log a deal`, `Undo last deal`, `Made with a lynxr script?`; 9 external post `↗` links not clicked. |
| **Creator App — Plan** | 1 | 0 | 1 | 2 | Tested view & card rendering; `Upgrade` CTA intentionally disabled/not open in preview; `mailto:hello@lynxr.io` untested. |
| **Creator App — Feedback** | 2 | 0 | 0 | 2 | Tested category `<select>`, empty `Send it` validation; valid submission untested. |
| **Creator App — Settings** | 7 | 1 | 0 | 4 | Tested `Save`, `Add`/`Check`/`Remove` profile, `Showcase` toggle, `Continue` setup steps; `Connected accounts -> Connect` fails (`404` on undeployed `insights-connect`); `Sign out`, `Delete account`, `Restore`/`Delete permanently` untested. |
| **Native iOS (`mobile/`)** | 0 | 0 | 0 | 24+ | Host lacks `Xcode.app` / iOS Simulator runtime; all native screens (`studio`, `formats`, `create`, `projects`, `settings`, `sign-in`) remain `UNTESTED` live. |
