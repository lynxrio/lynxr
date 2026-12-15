# Native launch polish — design decision

Baseline: accepted build 15, source `f615aaec`, retained development archive at
`~/.lynxr-builds/20261214/Lynxr-build15-development.xcarchive`. No phone install,
restore, data deletion or production change is part of visual implementation.

The actual local web creator preview was reviewed on December 15, 2026. It uses
Albert Sans, a dark canvas, neutral gray surfaces, an understated Lynxr mark,
compact navigation and orange actions. Preview data is authored fixture data,
not evidence of deployed authenticated behavior or successful generation.

## Direction and native exceptions

Keep `shared/design-tokens.json` as the palette source. Add native layout and
hierarchy constants in `mobile/src/theme.ts`, consuming those colors unchanged.
Native touch controls use 12-point corners, content sections 18-point corners,
4/8/12/16/24/32 spacing and minimum 44-point targets. Web's 28-point panel radius
and pill controls remain appropriate for its larger canvas; smaller native
controls avoid the stacked oversized pills visible in the initial rendering.
No shared contract or stored schema changes are proposed or required.

Use 28/22/17/15/13-point title, section, body, supporting and metadata hierarchy;
respect system text scaling and saved text casing. The lowercase wordmark is
intentional. Orange identifies a primary action or focused field; native action
text stays dark for contrast. Neutral selected controls use the existing light
fill. No decorative gradients, purple panels or invented footage.

Shared primitives: buttons with busy/disabled/pressed states, labeled fields,
section headers, native symbol navigation rows, labeled switches, progress and
reusable disclosure sections. Use inline errors near the operation, preserve
missing-condition and unavailable-service explanations, and keep destructive
confirmation explicit. Existing safe-area and keyboard avoidance stay active.

## Journey changes

- Library: branded header, clear creation action, direct Projects access, compact
  script rows with a script-type symbol/numbered cover fallback and an inline
  Record action. A fallback is labeled as an illustration, never a frame from
  unavailable footage. Preserve brand/original filters, search and URL composer.
- Generation: source → review progression, grouped brand choices and explicit
  consent. Queue acknowledgement remains distinct from a generated script.
- Campaigns: brief → review → concept progression; paste is the primary intake,
  alternate import choices and unavailable integrations use disclosures. Keep
  provenance, conflicts, unknown conditions and authored-template labeling.
- Projects: selected playable-shot progress, continuation hint and distinct
  recorded/imported/pending states using existing take metadata.
- Studio: keep capture and prompter behavior; reduce viewfinder chrome, use
  native symbols and move optional configuration behind existing controls.
- Editor: keep the video preview near the top, horizontal clip overview and
  focused trim controls. Put captions and optional text in a disclosure, using
  the existing durable draft journal and native processing operations.
- Export: show final playback first when available, one output format summary,
  labeled text opt-in (off by default), retained export history and sharing.
- Settings: grouped navigation rows and account sections; retain privacy,
  support, subscription and explicit deletion-request semantics.

## Acceptance

Capture baseline and changed rendering using the local native Release app,
with actual XCTest screenshots and explicitly synthetic media. Inspect both a
small and large iPhone layout, keyboard, scrolling and safe areas. Compilation,
unit checks and UI tests do not establish physical camera/audio/voice-follow,
App Store signing, production generation or enrollment readiness. Record exact
observed results and gaps in `VERIFICATION.md` before updating draft PR #37.
