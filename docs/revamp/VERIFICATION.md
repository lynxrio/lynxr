# Creator P0 verification and remaining release gates

Review started December 12 and continued December 13, 2026. This increment is unmerged and not deployed. The existing physical iPhone remains on build 11; this Simulator build has a different test bundle configuration and must never be installed on that phone.

## Web and shared behavior

The actual repository web application was exercised through the running browser with isolated local Auth/RLS and authored fixtures. The Original Script action measures 52 pixels high, uses the existing orange with dark text, opens the source transcript, and carries `?version=original` in its native handoff. The brand rewrite carries the same saved cloud ID without that intent. The native destination resolves the authenticated owner's library before opening a project.

At a reduced 390×400 viewport, long conversation content scrolled while the composer input bottom remained at 344.10 pixels. This proves bounded layout in the browser; it is not acceptance of a real iOS software keyboard. A fresh 390×844 browser review reconfirmed the source text, action size and both URLs after the final readiness change. See [browser measurements](p0-browser-evidence.json).

Shared recording readiness rejects incomplete jobs, whitespace-only content and a post caption without recordable cues. Native original-source projection preserves spoken/visual cues and uses a distinct local project identity, leaving brand recording snapshots and takes unchanged. Cloud editing hides the detail footer and disables its own Record action while a draft is unsaved.

Executed checks: 22 shared/Auth/parity regressions, native TypeScript typecheck, 88 native TypeScript tests, web showcase and link-shape regressions, syntax and cache-stamp checks. The parity assessment covers exact product paths/hashes against draft #30, with reviewed loading/error/empty/unavailable states. The global HTML diff is the required mechanical `20261212q` → `20261212r` stamp bump, not rewritten founder/editorial content.

## Native runtime and media

Simulator acceptance uses the real native app and explicitly authored scripts. The first export walkthrough passed, including teleprompter controls, clip-editor entry, MP4 export, social handoff UI and cold-launch persistence. The expanded suite separately verifies direct library recording, original-source words in Studio, and the unsaved cloud-draft guard. Repeat exports wait for a new completed result rather than treating an old export button as a completed new job.

Simulator capture is unsupported. An AVFoundation runtime notification could overwrite that explanation with a generic error; the native Simulator path now avoids unsupported capture configuration and preserves the precise explanation for runtime errors. The targeted repeat after that fix passed. Physical camera acceptance is separate.

Eight Swift native media/storage tests passed, including synthetic retakes, trim/order/caption export, restart recovery, cancellation, damaged/missing files, owner/CAS/path protection and copy-only recovery conflicts. Four distinct Simulator UI acceptance cases passed: recording/detail controls, synthetic edit/export/handoff/relaunch, direct library/original-source recording, and unsaved cloud-draft protection. The final camera fix was verified in a targeted rerun; the other three cases passed in the preceding expanded run. See [test receipt](p0-test-evidence.json).

The independent export probe measured H.264 video, AAC audio, 1080×1920 at 30 fps, nine seconds, with all three synthetic source takes retained. It made no cloud upload. See [export receipt](p0-export-evidence.json). The artificial MP4 is retained in ignored local build output; no creator footage is included in the repository.

Web captures were displayed in the chat; browser policy blocked exporting them through a data URL. Saved repository image artifacts below are native captures.

Selected actual Simulator screenshots, with source test names and hashes in [the screenshot receipt](p0-screenshot-evidence.json):

| Library and Record | Original source in Studio |
|---|---|
| ![Native library](screenshots/native-library.png) | ![Original source](screenshots/original-source.png) |

| Native clip editor | Completed synthetic MP4 |
|---|---|
| ![Native clip editor](screenshots/clip-editor.png) | ![Native export](screenshots/native-export.png) |

## Backend and production boundary

The isolated backend compatibility probe passed creator columns, owner RLS and authenticated entitlement signatures. The real local SDK → Auth → owner RLS → CAS brand/script/profile → entitlement flow passed; foreign reads/writes and stale updates were rejected. These are local measurements, not production database acceptance.

The production Supabase connector refused the project metadata read with “You do not have permission to perform this action.” No production data query or mutation was performed through that connector. This is an access blocker for that inspection, not evidence of a backend outage. The earlier physical Google return/sign-in remains user-confirmed; no new provider flow was inferred from the local fixtures.

## Exact remaining gates

- Shared generation and writer convergence: deployed web queues creator JSON, while native's separate RPC queue is undeployed. Web and worker still have unconditional full-row writers; native CAS cannot prevent their later overwrite. This is the next core-contract increment, not a flag to turn on.
- Physical P0 build: preserve the original bundle/team/Keychain namespace, take fresh Studio-only hashes, install in place and compare them before camera/retake/export acceptance. No P0 phone update has occurred.
- Web mobile keyboard: actual Safari/iPhone keyboard acceptance is still required; reduced viewport evidence is narrower.
- Main integration: two publication/FAQ commits beyond the stack must be retained, with stamps normalized across their added pages before release. No main merge is authorized here.
- Editor P1: faster trim controls, rendered text overlays and a clearer framing preview remain separate improvements. Existing numeric trim, order, manual whole-shot captions and MP4 export are retained. Automatic captions/cuts/silence detection are not claimed.
- Campaigns/intelligence/social: manual provenance-preserving intake, confirmation and multiple concepts still need implementation. Gmail restricted scopes/verification, permitted live feeds and official publishing scopes/credentials are not approved or proven. Existing native sharing remains a handoff, never publication.
- Release A: native signup/onboarding, brand/script trash, complete settings parity, deletion/commerce policy, privacy/App Review access and production service acceptance remain open. The generated Simulator share extension also reports version 1 against host build 11; release metadata must be corrected in the release increment. No Apple submission or production deployment is authorized.

The dependency proposals and provider approval requirements are documented in [CONTRACTS.md](CONTRACTS.md). Old-owner recording recovery remains unresolved by the user's choice; originals and the protected backup must not be deleted, overwritten or silently retried.
