# Native Studio imported-media QA

The local source and rendered output belong under the ignored
`source_media/` and `output/` directories. They are intentionally not tracked.

The source is `scott_kelly_dialogue_trimmed.mp4` from the separate real-media
acceptance branch, commit `539526a76a4c0f556ac2fc8c4c6ab3a752dbefaf`.
Its source, public-domain status, SHA-256, usage limits, and provenance are
recorded in that branch's
`test_artifacts/real_media_acceptance/LICENSE_MANIFEST.json` and `README.md`.
Keep this NASA-created footage internal to QA; do not imply NASA endorsement or
use the astronaut's likeness for promotion or advertising.

To include the local clip in the disposable native XCTest bundle, set
`LYNXR_REAL_MEDIA_FIXTURE` to the local MP4 path before running
`node mobile/tools/add_studio_tests.js`. The test imports a copy into its
temporary app-store root and exports through the native AVFoundation
composition. It does not modify the source. This is imported footage, not
physical camera capture. Caption text is manually entered and spans the shot;
it is not speech-aligned transcription.
