# Recognized filler timing follow-up

Frozen Build27 remains source `72a1168a`, binary runtime `37fb386a`; the existing
internal TestFlight build and Build26 rollback are unchanged. This is source for
a later candidate, not a patch to the already uploaded binary. No phone install,
Studio update, archive, TestFlight upload or public submission occurred here.

## Confirmed grouping defect

Apple returns timed word segments. Lynxr grouped adjacent words into captions of
up to six words, while its filler recommendation accepted only an isolated
um/uh/erm/hmm cue. A recognized filler near another word could therefore lose its
standalone timing and never be offered for review. This is distinct from the
reported 5.832s camera take: Apple's recognizer omitted that filler altogether.
The follow-up does not recover omitted speech or establish improved recall.

Native grouping now preserves recognized filler segments as standalone cues,
without merging preceding/following words into their cut boundaries. Other
caption grouping limits remain. No words, confidence values, dialogue or timings
are generated. Ambiguous multiword segments do not become filler cuts. Existing
stored caption schemas and old projects remain readable; users must explicitly
reanalyze a take to get new grouping, and previous data is not rewritten on launch.
Cuts still require individual review, acceptance and reversible undo. A visible
limitation tells creators recognition can miss fillers and to listen before cuts.
No audio upload or remote recognition service is added.

## Local verification

An isolated simulator test project copied candidate native sources and synthetic
fixtures; the Build27 QA project and signed artifacts were not modified. The
native suite executed 26 cases: 25 passed, one optional real-media fixture skipped,
zero failures in 11.537s. Three new tests cover exact filler boundaries, adjacent
fillers/case/punctuation, no invented omitted words, substring/multiword refusal,
ordered timing, trim bounds and caption grouping limits. Existing rendered-MP4,
source-byte preservation, owner, recovery and calibration checks also pass.

Two client regressions verify exact explicit cut/undo composition with unchanged
take data and refusal to invent cuts from omitted or ambiguous speech. Wider
client/parity/backend receipts are reported in the follow-up PR. These synthetic
tests are not real speech-accuracy or filler-recall measurements. A later build
must compile the new Swift source through CocoaPods and pass physical acceptance.

## Physical release gate

On an authorized nonprivate recording, label the words and filler start/end times
by listening to the actual audio before comparing recognition. Record recognized,
omitted and falsely proposed fillers separately. Verify individual cut acceptance,
rejection, undo, source retention and exported MP4 speech boundaries/audio sync.
Include ordinary words containing similar substrings and meaningful uses of
multiword phrases; do not treat silence or every hesitation as proven filler.
Report omissions rather than invent missing text. No measured quality improvement
or authorization to train/upload customer audio follows from this source change.
