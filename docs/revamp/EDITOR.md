# Native creator editing and draft recovery

This unmerged increment builds on shared-generation PR #33. It changes native editing only: the web remains the source of business rules and cloud contracts. Studio manifests, journals, clips and exports are local to the signed-in owner on this device. Nothing is uploaded or synchronized as cloud media.

## Behavior

- Each text change is serialized to an atomic, owner/project-scoped journal. The UI distinguishes saving, saved, and failed. Temporarily invalid numeric text survives restart but cannot be applied as a trim.
- A pending draft restores only when its base project revision and shot still match. Stale edits never overwrite the current manifest. The creator can copy the fields or explicitly retain a byte-identical separate draft and keep the current project. Retained edits remain copyable. A damaged journal blocks replacement; the creator can return to projects without erasing it.
- Saving applies valid fields through the existing manifest CAS, then acknowledges that exact draft token. A newer token, changed revision or failed acknowledgement remains visible for review. Merely opening an old full-take project does not normalize null boundaries or add overlay fields.
- The clip overview shows actual selected/trimmed durations and missing takes. Start/end nudges use 0.25-second steps, clamp to the media and preserve at least 0.1 seconds. Full-take reset changes the draft, not the source recording. Reorder and take restoration first apply valid edits through the same save path.
- Source and 9:16 center-crop previews are explicitly framing previews. Selected-take playback respects saved trim bounds; alternative takes play in full. Finished MP4 playback is authoritative for captions and overlays.
- Explicit manual top text (up to 140 UTF-16 code units) renders simultaneously with the bottom manual caption (up to 280). Both span the whole trimmed clip. Existing script on-screen suggestions remain filming notes. There is no automatic transcription, speech alignment, silence detection or invented timing.

## Validation

- Native TypeScript: 98 passing tests, including no-op legacy manifests, unknown/source fields, Unicode limits, invalid trim drafts, duration unknowns, serialized writes, failed write retry and acknowledgement failure.
- Native Swift: 11 passing tests in `mobile/.build/editor-native-evidence.xcresult`. New tests exercise process-independent journal reads, exact token/revision acknowledgement, owner isolation, unchanged manifest bytes, conflicting archive refusal and damaged-journal preservation. Rendered MP4 pixel checks compare the synthetic red source center with both dark text panels and require visible bright text glyphs in each panel. All source clip bytes remain identical; a too-long overlay is refused while prior exports remain present.
- Shared/web parity regressions: 37 passing tests; web link-shape and showcase regressions and 8 Python revision tests pass. Local read-only backend probe passes owner RLS, revision trigger, entitlement and service-only generation contracts. These checks do not establish production/provider availability.
- Simulator Release `test06EditorDraftRecoveryTrimOverlayAndExport` passed in 91.324 seconds: type without saving, terminate, relaunch, recover the same text, nudge both trim edges, apply, show 9:16 framing and create a new completed MP4. Receipt: `mobile/.build/editor-ui-recovery-id.xcresult`. The test uses a stable field identifier because iOS adds the placeholder to its accessibility label.
- Independent probe of the new overlay/caption native export: H.264 video + AAC audio, 1080×1920, 9 seconds, 333,739 bytes. Only labelled synthetic media is used; this does not verify the physical camera.

The existing Simulator Release editing/export/share/relaunch test also passed (48.956 seconds), against the final app source: `mobile/.build/editor-existing-export.xcresult`.

No physical iPhone installation has been performed for this increment. The restored build 11, installed bundle identity, Personal Team, Keychain and protected recording backup remain untouched. Fresh physical capture/playback, safe in-place installation and device export acceptance remain release gates.


## Review images

![Recovered local editor text](screenshots/native-editor-recovered.png)
![9:16 framing preview](screenshots/native-editor-framing.png)
![Actual rendered MP4 frame with simultaneous upper overlay and lower caption](screenshots/native-rendered-overlay-caption.png)
