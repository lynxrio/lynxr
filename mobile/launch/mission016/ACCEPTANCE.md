# Mission 016 acceptance — 2026-12-08

**Reviewable implementation; physical/social-provider acceptance remains on hold.**

Draft stack: [UX #6](https://github.com/kevinsrun/lynxr/pull/6) →
[Instagram #7](https://github.com/kevinsrun/lynxr/pull/7) →
[TikTok #8](https://github.com/kevinsrun/lynxr/pull/8), on existing #5 → #4 → #2 →
#1 → upstream #17. Nothing merged or deployed. No production database/provider
writes, paid inference, private account access, real-media ingestion or store actions.

## Implemented

November light palette/typography/logo retained; native action text contrast fixed,
static SF Symbols, reduced-motion drawer, keyboard Next/dismissal, compact format
rows, fixed Studio entry and recording/edit/export progress. Existing captures,
recipes and web/agency behavior are unchanged. Unchanged project edits do not
churn manifest revisions.

Completed exports open a destination sheet with preview, caption edit/copy,
Instagram/TikTok/system sharing, add-only Photos save and open-app/website fallback.
The actual MP4 is re-inspected by native code using owner/project/export IDs.
Native and UI locks reject simultaneous handoffs; account changes invalidate
pending results and dismiss the activity. Originals are retained. The receiving
app and iOS determine available activities; selected destination does not force
an extension. Save, cancellation, failure and completed OS activity remain distinct.
No local result becomes uploaded/submitted/published. Official API paths remain
disabled; no OAuth credentials or social-account tokens exist in the app.

## Test evidence

| Evidence | Result | What it establishes |
| --- | --- | --- |
| TypeScript | Pass | Final source typechecks |
| Offline mobile tests | **50/50** | Owner binding, completed media eligibility, in-flight/retry control, cancellation/unknown results and fail-closed API gate; existing auth/queue tests retained |
| Native project/media tests | **5/5** | Actual AVFoundation assembly, trim/order/caption/audio tracks, recovery/CAS, retained originals; handoff rejects wrong owners, unknown/unfinished exports, invalid/missing paths |
| Simulator full interface + auth recovery | **1/1** | Sign-in/cold session, library/drawer, format/create, script/Studio/edit/export navigation; source UX ca2852ab |
| Final simulator social sheet tests | **2/2** | Actual 9s 1080×1920 MP4 export, caption copy, iOS activity open/cancel, Photos-add save and TikTok fallback; source c09af72f |
| Final simulator recovery/permissions | **3/3** | Account A → B → A isolation, persistent visible recorder controls, denied Photos permission with export retained |
| Existing offline repository tests | **30/30** | Existing Python behavior; no provider inference |
| Stamp check | Pass | 157 pages, existing stamp consistent; no website edits |
| GitHub mobile CI | Pass on all 3 implementation heads | Includes **17** real disposable local Postgres authorization/concurrency tests; no production credentials |
| arm64 iPhone compile | Pass | 1.0.3 / build 7, same io.lynxr.mobile.dev.mission012 bundle, Photos-add usage string; **unsigned**, not installable acceptance |
| Signed iPhone build | **Blocked** | Xcode has no configured Apple Account / valid provisioning profile; exit 65 |
| Physical/social-extension tests | **Not executed** | Phone unavailable; approved disposable social accounts absent |
| Provider OAuth / direct publishing | **Not implemented / blocked** | Developer-app configuration, approved grants, reviewed server/token/hosting controls required |

Local ignored results: `Mission016UX02.xcresult`, `Mission016Social01.xcresult`,
`Mission016Recovery01.xcresult`, `Mission016StudioNative01.xcresult`. Native tests
use an isolated simulator and explicit artificial fixtures, not camera validation
or real creator outcomes. First runs caught an obsolete build-4 assertion,
a multiline-field selector and an iOS-27 activity-popover dismissal assumption;
these were corrected and the affected flows rerun. No failed run is counted as
acceptance. Photos add-only authorization was exercised through the real system
request; the denial case was then isolated with simulator-only privacy setup.
Its previous authorized state was restored after testing.

Current simulator app: `mobile/.build/visual-device/Build/Products/Release-iphonesimulator/Lynxr.app`.
Unsigned device artifact: `mobile/.build/personal-device/Build/Products/Release-iphoneos/Lynxr.app`.
Neither is App Store/TestFlight distribution. A phone installation was not attempted;
all existing phone media/metadata remain untouched. Do not infer physical success
from simulator screens or the prior black/silent December 4 recordings.

## Screenshots

`./screenshots/` contains unaltered XCTest captures with explicit example labels.
09–17 show UX changes; 21–25 show the final integrated publishing UI, native MP4
activity and saved outcome; 26 shows Photos denial. They are simulator evidence.
Before references and screen-by-screen audit: UX_REVIEW.md. No physical walkthrough
was captured because the owner cannot connect the phone; HANDOFF_TESTING.md gives
the exact approved-scene/device sequence still required.

## Remaining gates

- **High:** connect/unlock phone and configure the original free Personal Team in
  Xcode. Renew signing, back up/hash every Studio file, over-install the same bundle
  and recheck all hashes. Never uninstall/change bundle to fix provisioning.
  DEVICE_BUILD.md records the actual signing failure and steps.
- **High:** execute nonprivate camera/audio/recovery/external MP4 acceptance with
  Device Hub sharing stopped. Then verify both real social extensions using
  approved disposable accounts, without public posting. Native sharing alone is
  not proof of Reel/TikTok publication.
- **High:** API account connection, expiration/state/PKCE/revocation, hosted media,
  creator-info/privacy and publishing idempotency remain unavailable until the
  reviewed server and Lynxr-owned developer-app setup exist. SOCIAL_REQUIREMENTS.md
  records current official requirements. Do not simulate a grant or success.
- **Medium:** physical VoiceOver/large-text/autofill/interruptions and actual-app
  unavailable/offline-return cases remain pending. Captions are sheet-local and
  must be copied separately. No automatic caption transfer or API eligibility claim.
- **Medium:** inherited npm audit findings in Expo/fingerprint/minimatch,
  cross-spawn and terser remain for a separate dependency review before distribution;
  installed versions match the pre-mission baseline.
- **Low:** main advanced to f6ba8e0c; nine upstream web/UGC commits are outside this
  preserved mobile stack. No unrelated rebase or landing/branding edits were made.

All fork draft PRs were mergeable with green checks at their implementation heads.
Upstream #17 still has `action_required` runs 46686533658 / 46686533643 /
46686533864 and no executed checks on the PR. This is a maintainer approval gate,
not an executed test failure; no workflow approval/security control was bypassed.
Preserve the stack and keep all PRs draft pending physical and founder review.
