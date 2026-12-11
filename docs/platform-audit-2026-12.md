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

## 2. Acceptance status (supersedes preview-only classifications)

See [the final control matrix and evidence](platform-audit-pr24-acceptance.md).
The original pass used development previews for several creator controls; those
observations did not verify backend services, live generation or OAuth. The
follow-up uses actual app files with isolated local Auth/persistence and full
Xcode simulator execution. Physical and provider-dependent controls remain
explicitly BLOCKED. External URL handoff does not establish platform integration.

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

## 4. Candidate Revamp Information Architecture & Design System (proposal only; excluded from functional work)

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

## 5. Release readiness and control counts

[The acceptance follow-up](platform-audit-pr24-acceptance.md) supersedes the old
62-unexercised-web/24+-native count table. It inventories every remaining control,
resolves duplicate Sign out and the pricing-link undercount, records exact runtime
scope and includes explicit blocker dependencies. Full Xcode is available on the
verification host; the earlier CommandLineTools-only limitation is stale. No new
physical-device pass is claimed. Retain draft; do not merge or deploy.
