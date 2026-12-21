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
suite passed 19 tests with one optional real-media fixture skipped. New native
compilation, onboarding UI and distribution evidence must be recorded below before
calling this candidate delivered. Artifacts: `~/.lynxr-builds/release26/`.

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
