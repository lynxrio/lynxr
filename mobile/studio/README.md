# Creator Studio contract — Mission 011

PR A extends PR #17 only. No backend, creator JSON, research schema, web or agency
write is introduced. PR B will extract the stable manual-format-v1 vocabulary
without merging research branches or treating research-only rights as commercial
clearance. Staging real generation remains gated by separate environment, source
permission and spending approvals; none has been supplied.

## Local project v1 (proposed before implementation)

Each account owns a private Application Support/LynxrStudio/<owner>/<project>
folder, excluded from backup and protected by iOS file protection. A versioned,
revision-checked atomic manifest preserves the source script snapshot, source
field references, editable shots, takes, selected takes, trims/order, recording
journal and export recipes/results. Unknown timing/delivery stays unknown. UI
suggestions are user-editable defaults, never inferred visual evidence.

AVFoundation records directly into durable project media, not a temporary cache.
A journal is saved before capture starts. Unfinished files are inspected on next
open; playable takes can be recovered, damaged/missing files remain accounted for.
Retakes never replace the old file. Removing a take archives it locally; no
implicit media deletion or upload occurs. Low storage stops new capture/export
and offers recovery guidance. Local account separation is enforced by the native
module as well as routes; sign-out hides projects and cancels active operations.
It is not protection against the device owner or an unlocked-device compromise.

The native editor composes selected trims in manifest order, normalizes portrait
9:16 output, preserves audio and burns manually corrected script captions across
each clip window. These captions are not speech-aligned transcription. Export
recipes retain script/shot/take identity and trims. Each attempt has a new file;
interruption never overwrites a prior finished export or deletes source media.

Maintained dependencies: existing Expo Modules + Apple's AVFoundation capture /
composition and expo-video playback. No FFmpeg binary is shipped in the app, no
commercial editor SDK or inference service is added. Synthetic media is permitted
only for labelled local verification; simulator results do not establish physical
camera or microphone behavior. Device recording is a separate acceptance gate.
