# Verification — 2026-12-10

## Reproducible local evidence

- Actual authorized inputs: 237 permitted human-annotated posts, 63 reserved payloads excluded, 983 separate Bright Data Reels, 17 non-Reel Bright Data rows excluded from video ranking.
- Fixed permitted corpus: 178 posts meet coarse-age leave-one-out creator-reference requirements; 22 multi-handle exploratory format candidates meet the declared three-post/two-reference-handle threshold. These counts are local research results, not synthetic harness accuracy or predictive performance.
- Example contrast in the permitted subset: Question / Mixed / Slow has seven posts, two reference handles and six reference posts, creator-balanced median ratio ~3.94×. Problem / Talking head / Medium has six posts, three reference handles and three reference posts, ~0.39×. Both lack a stability range because fewer than five reference handles are available. Extremes are selected retrospectively for inspection; no claim of a future winner or treatment effect.
- Bright Data: four zero-view Reels retained; zero creator-relative references; no visual structure invented. Sources are not pooled.
- Research suite: 21 tests passed with the opt-in real-input test enabled. The offline CI form runs 20 and skips the one authorized-file check. No provider calls, media downloads or production credentials are needed. Tests include missing/null/zero/unavailable/deleted rows, changed counter definitions, reserved IDs, deterministic input reordering, filter-independent leave-one-out references, insufficient uncertainty, permission withdrawal, HTTP session/logout, CSRF/Host controls, forged owner/brand and malformed authoring requests.
- Existing repository offline gate: **31/31 programs passed** in an isolated environment installed from `requirements-ci.txt`. Initial use of the bare system Python failed due to missing dependencies; the reported pass is the dependency-complete run.
- Stamp gate: **174 pages, `20261209g`, consistent, no missing stamps**. Private research JS has the required matching stamp; public website files were not edited.
- Python Ruff and browser JavaScript syntax checks passed.
- Mobile unit tests: **67 passed**, including four new bridge tests for fixed read-only origin, disabled production path, account-switch races, forged ownership/rights and reuse of the Studio project contract. TypeScript typecheck passed.

## Browser walkthrough

Used the real loopback server with isolated Supabase Auth, synthetic account A and its existing owned brand. Actual source records were read from the authorized private catalog. Verified populated evidence cards, seven original Reel links in a selected candidate, date-level observed metadata, rights/unknowns, original user-authored hook/three beats/CTA, private save and prepared-script listing. No source media was fetched and no model was called.

Browser testing found and fixed a missing explicit submit-button type and target-duration defaults being lost by form reset. The native walkthrough also exposed a test-selector mismatch caused by the existing lowercase visual style; stable accessibility IDs are used for the new heading.

Private artifacts remain outside the public repository in the authorized `Lynxr-Format-Intelligence-Data/screenshots/` directory:

- `01-populated-catalog.jpg`
- `02-real-supporting-evidence.jpg`
- `03-authored-preparation-saved.jpg`
- `04-private-script-library.jpg`

These screenshots and private JSON exports must not be uploaded automatically as PR assets. Inspect them locally. Source code and reproducible procedures, not licensed catalog rows, are committed.

## Native simulator walkthrough

Xcode Release build and `InterfaceReviewTests/testHistoricalPreparationToStudio` passed on the existing iOS simulator with the unchanged internal bundle ID. Result: `FormatIntelligence04.xcresult`. Verified existing-account sign-in, owner-scoped preparation retrieval, editable authored script, creation through the existing Studio project service, and visible recorder/teleprompter controls. Four native screenshots (`native-01.png` through `native-04.png`) are retained beside the browser captures. No recording was started during this test.

Earlier attempts failed due to XCTest entering email/password too quickly for controlled inputs and matching a title's source casing instead of its lowercase accessibility label. The final successful run uses the established per-character sign-in helper and a stable heading test ID. Failures remain in the private result bundles; only the passing result is claimed as acceptance.

## Remaining acceptance gates

No physical iPhone capture or installation is claimed for this increment. The native bridge is intentionally simulator/loopback-only. It does not prove camera hardware, microphone capture, export playback or social posting. Existing recordings are preserved; tests never uninstall the app or reset native media storage.

Public serving is blocked by commercial source clearance and an approved staging/production design, not by a lack of a populated local demonstration. Provider generation requires separately approved processing permission, source/brand contract validation and bounded inference approval. Native production/backend deployment, store distribution and paid enrollment remain deferred. The historical sample has no qualifying exact point-in-time snapshots, so predictive or causal validation is unavailable.
