# Build 26 — onboarding and Google remediation

Continues Operation Release 25 / PR #52 from
`b0a5634f5b563ec3b326c61f21ce18fdb8a35897`, preserving PR #51, Antigravity's
integration and Builds 22, 24 and 25. App Store Connect's build and upload history
showed 25 as latest, with no pending 26, on December 21, 2026. This uses the
explicitly reserved remediation number; no expansion backend rollout is included.

Google is visible on the real welcome and email sign-in screens and invokes the
existing system-browser OAuth implementation. The production provider is enabled
and the existing native callback is present in a read-only configuration preview.
Provider visibility/configuration checks do not establish a successful live login.
No credentials or provider settings were changed.

The preview's light mesh, mascot, large typography, pink landing, name/hello,
niches, weekly goal, brand, reference/beat tutorial, camera entry and Day 1 designs
now form the functional onboarding. Incomplete profiles open it automatically;
completed profiles retain their workspace and can replay it from Creator setup.
Name, age confirmation, niches and goal use the existing profile contract; a new
brand and the advancing step are saved atomically with owner CAS. Relaunch resumes
saved steps. Failed saves retain drafts; conflicts require explicit reload.

Tutorial cards are identified as illustrations/authored examples. Optional practice
opens an actual empty local Studio project, without charging generation or claiming
capture/posting. Completion can instead open the existing paste-link creation flow
or workspace. Unsupported social, avatar, account analysis and calibration setup
remain disabled. No cloud schema or production migration is needed.

## Validation

174 mobile tests, TypeScript, 109 shared/parity tests, web source/showcase/feedback,
privacy/Edge regressions and existing local backend/Auth/RLS/CAS checks passed.
Native Studio and OAuth runtime files are byte-identical to Build 25, whose native
suite passed 19 tests with one optional real-media fixture skipped. Current native compilation, onboarding UI and distribution evidence are recorded below. Apple accepted the standard upload and internal QA access is verified below. Artifacts: `~/.lynxr-builds/release26/`.

## Physical acceptance and public-submission gates

Use the full media, permission, interruption, owner-switching, offline/CAS,
generation and export checklist in [RELEASE25.md](RELEASE25.md), selecting Build 26.
Additionally:

- [ ] Back up/hash existing physical-device Studio files; install in place with the same bundle/team/Keychain identity. Never uninstall to repair signing.
- [ ] At sign-out, Google is immediately visible. Sign in with the originally linked Google account (including `kevin@lynxr.io` when authorized); browser return restores the correct owner. Cancellation and offline failure retain a retry.
- [ ] A new/incomplete account enters the designed onboarding; saved accounts can replay it through Profile → Creator setup. Check small/large iPhone, keyboard, larger text, VoiceOver and Reduce Motion.
- [ ] Relaunch resumes saved setup. Profile, niches, goal and real brand persist. Existing workspace fields and media survive.
- [ ] Tutorial examples are clearly illustrative. Native practice opens an empty real project; permissions, camera imagery and recording are tested on a physical iPhone.
- [ ] Complete one authorized production generation through Library, recording and full MP4 export/playback. Record actual output and failures.

Public submission/release remains unauthorized and gated on physical acceptance,
live Google login, actual production generation-to-export and product approval.
Google primary-account login also needs an equivalent privacy-preserving login service or a documented applicable exception under [Apple Guideline 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services). Apple login is currently disabled in shared/auth.js; email/password alone does not establish the private-email option. Treat this as an unresolved public-submission gate, not an internal QA upload blocker.

Use standard App Store Connect export with `testFlightInternalTestingOnly=false`,
no automatic build-number management, and only the existing internal QA groups.


## Measured candidate and distribution status

Runtime source: `32d122337f8454789c7f86bc2a3ba7d64cdd133a`; all six CI checks passed
at that source. Later QA-test/documentation changes do not change the archived app.
The standard signed export passes strict signature verification, non-debug Store
provisioning, original bundle/team/Keychain/App Group comparison, all seven privacy
declarations, permission strings, production network restrictions and app/dSYM UUID
matching. The actual production backend is embedded; the local QA backend and QA
account are absent. The runtime file manifest still matches the archived source.
IPA SHA-256: `2f2c3aa8675e63bc9b5a66bfc9d40658c5fc4df828f5c0736e5bd6acd4782672`
(18,026,108 bytes). Xcode can re-export during upload; this is the local export hash.

The Release-configuration iPhone 17e simulator test passed in 66.137 seconds with
App Store UI gates enabled and the named disposable local backend/session. It
entered a name and age confirmation, saved niches and weekly goal, resumed after
termination, saved a real brand, advanced the reference/beat/camera-entry/Day 1
screens, completed setup, opened Home and found the saved brand in Brands. An
independent local database read confirmed name `Preview Creator`, niche `tech`,
weekly goal 4, completed step and brand `Preview Brand`. This is actual local
persistence evidence, not a production write or physical-device capture claim.

Earlier clean-simulator runs verified Google visibility on both entry screens and
successful local password authentication. iOS's Save Password sheet then blocked
further automation; a captured screenshot identified it. An attempted route guard
also selected the wrong fallback and was removed before the final archive. An
intro-animation locator race was corrected in the QA test. The passing setup test
uses the existing local QA session after cold launch; it does not claim fresh live
Google authentication or successful camera capture. Optional practice is verified
at the owner/project model boundary; the UI run used Skip practice. Native Studio
implementation is byte-identical to the prior tested source. Failed diagnostic
runs and earlier packages remain separately retained; no failed run is relabeled
as a pass.

The first upload attempt returned exit 70 with `Failed to Use Accounts`. The
owner completed Apple sign-in privately; no credential was entered into chat.
The same archive was then uploaded successfully through standard App Store Connect
distribution on December 22, 2026 at 03:05:37 UTC (December 21, 9:05 PM local).
Apple processing completed. Build `85d670c3-7f73-4711-9c3d-09c385e0245f` is assigned
to the existing internal groups Crash — Release QA (one tester) and The Admins
(two testers). Crash's Builds page explicitly shows 1.0.1 (26) Testing, expiring
in 90 days. What to Test is saved and retained on a fresh page load. No new binary or build number was needed for
the credential refresh.

Apple reported missing React, ReactNativeDependencies and Hermes framework dSYMs,
as in prior builds. The Lynxr app/dSYM UUID matches; these warnings limit third-party
crash symbolication and did not reject the upload. No public or external submission,
backend deployment or hosted migration occurred. Builds 22, 24 and 25 remain
byte-for-byte intact.


[Open Build 26](https://appstoreconnect.apple.com/teams/b2b5548f-2b71-4702-bd6e-1a148fa234a0/apps/6848457723/testflight/ios/85d670c3-7f73-4711-9c3d-09c385e0245f). Standard distribution has no Internal-only marker;
Ready to Submit is the normal external status and does not mean review was
submitted. No external group or individual tester was added. Existing builds
remain available. No compilation, signing, upload or internal-group blocker
remains. Physical-device acceptance, current-build live Google sign-in, actual
production generation-to-export and the Login Services requirement above remain
public-submission gates. Public submission/release still requires explicit owner
authorization.
