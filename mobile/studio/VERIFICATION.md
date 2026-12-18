# Studio observed results — 2026-12-01

Internal review increment; public distribution remains paused. No production
changes, private creator media, paid inference, deployment or Apple enrollment.

| Evidence | Observed result |
|---|---|
| Standalone native builds | Debug and Release passed; Release installed/launched with Metro stopped and authenticated local library restored |
| TypeScript and offline mobile integration | Passed; 25 Node tests, including five shot/timing/identity/trim tests |
| Native AVFoundation/store suite | Four tests passed: CAS/owner/path/storage pressure, recording/media/manifest recovery, real MP4 composition and cancellation/file-loss boundaries |
| Actual studio XCUITest | Passed: three explicitly synthetic clips, a retained retake, manual trim/reorder, app termination/relaunch, native export and native playback view |
| Original auth/share/session/account UI regression | All four existing native tests passed with the studio module installed |
| Existing local database/worker suite | 12 tests passed against the disposable local Postgres stack |
| Existing repository offline gate | 30/30 scripts passed |
| Independent native export inspection | 6.00s; 1080×1920; 30 fps; H.264 video; AAC audio; full-file decode passed |
| Actual order/audio/captions | Blue/880Hz → red/440Hz → green/660Hz, two seconds per clip; caption pixels verified in all three windows |
| Playback outside Lynxr | The actual native MP4 played in the in-app browser's HTML video player and visibly reached Ended, 6.00/6.00s, 1080×1920 |

[Machine-readable independent measurements](export-verification.json),
[actual edit screen](screenshots/studio-editor.png),
[standalone Release launch](screenshots/standalone-studio-build.png),
[finished MP4 and native preview](screenshots/studio-playback.png).
The UI specimen is eight seconds because only one clip is trimmed; the native
unit specimen trims all three to two seconds each. These are different exports.
Synthetic colors/tones are not real camera or creator footage. The MP4 and native
xcresult bundles remain in ignored `.build/` output; no video fixture is shipped.

A first export implementation crashed in Apple's Core Animation renderer in the
headless simulator. It was replaced with AVFoundation normalization followed by
Core Image composition of Core Text raster captions. The replacement produced
and independently decoded the observed MP4. It costs a second encoding pass when
captions are enabled; intermediate/partial files are retained on failure.

The first UI run exposed a test-scroll helper that could not reach controls above
the viewport. It now scrolls in the appropriate direction. One later run failed during development source editing/Fast Refresh; it is not
acceptance evidence. The subsequent frozen-source rerun passed. Successful results are recorded above, not inferred from attempts.
Xcode's optional diagnostic collector still warns about global xcode-select using
Command Line Tools; explicitly configured test execution reports TEST SUCCEEDED.

## Remaining gates

- **Critical — physical recording acceptance:** no iPhone/Apple development
  identity is available here. The AVFoundation camera and teleprompter compile,
  but actual front/rear capture, microphone quality, physical interruption,
  orientation and free Personal Team/App Group signing are unverified. The
  minimum demonstration with three *recorded* clips is still pending a device.
- **Critical — real generation:** no approved staging project, permitted source
  and bounded inference budget were supplied. Existing share/queue tests use an
  injected local processor, not actual extraction or model generation.
- **High — device recovery and storage:** native fixtures exercise journals,
  missing/damaged media, stale saves, manifest backup, cancellation and low-space
  guards. Rehearse actual OS termination, media finalization, real low storage,
  app locking and large projects on an iPhone. Recoverable partial recordings are
  retained for review rather than silently selected for export.
- **Medium — editor bounds:** center-crop to 9:16, manual whole-shot captions,
  180s/take and 600s/export. No automatic synchronization, automatic dead-air
  removal, transitions or cloud backup. Unsaved text edits require Save; navigation
  also saves. Removal archives clips, so storage grows until explicitly managed.
- **Medium — unsupported platforms:** native capture/export is iOS-only. Android
  keeps existing paste/library behavior; no Android Studio acceptance is claimed.

Exact next device action: use the free-account install instructions in
`mobile/launch/INTERNAL_TESTING.md`, then execute the physical checklist in
[TESTING.md](TESTING.md). Rebranding remains centralized through `app.config.js`,
`src/branding.ts`, assets and the existing rebrand checklist. Do not merge or
release this draft based solely on simulator evidence.

Fork CI on the studio implementation passed: [mobile checks](https://github.com/kevinsrun/lynxr/actions/runs/46687061476), [stamp](https://github.com/kevinsrun/lynxr/actions/runs/46687061346), [secret scan](https://github.com/kevinsrun/lynxr/actions/runs/46687060835). The review is a focused stacked [draft PR](https://github.com/kevinsrun/lynxr/pull/1) against the unmerged foundation, not main.
