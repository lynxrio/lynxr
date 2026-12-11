# Mission 013 — desktop/native audit and bounded fixes

Audit date: 2026-12-03. Desktop references are the actual `creator.js` on fetched
main `f675b2b`; native starts at UI polish `4d61a1d`, preserving Studio and format
dependencies. Only main's existing updates were incorporated locally; no PR was
merged into main and no landing/branding source was edited for this mission.

**This is not merely CSS or a stale cache.** Desktop and native share Supabase Auth
and the legacy creator-row read, but have different write contracts, navigation,
record storage and capabilities. The latest simulator and installed physical app
are version **1.0.1, build 2**; physical installation and version metadata were
verified separately from UI acceptance. The approved free MVP has no purchases.

| Workflow | Desktop actual behavior | Native actual behavior / cause / decision |
|---|---|---|
| Login | Email/password plus web confirmation/reset/Google paths | Existing-account password + encrypted device-only session; different frontends; no claim of native signup/OAuth/reset parity |
| Onboarding | Editable creator profile, niches/goals and linked accounts stored in legacy document | Existing-account companion; reads same row, does not repeat or write web onboarding. Profile editing needs safe field-level contract |
| Brands | Rich legacy brand fields, lookup/edit/delete; saved through document writer | Read legacy + mobile brands; create via owner RPC into separate table. **Fixed** validated ID union and mobile-first collision precedence matching server lookup. Rich editing/cross-surface mobile-brand visibility still blocked by contract differences |
| Input/share | Paste composer; supported web social URL handling | TikTok/Instagram URL validation, review, durable owner-aware inbox/outbox. Personal Team paste-only variant lacks App Group, so native incoming share is not physically verified |
| Generation | `queueAdaptation()` appends legacy JSON work; legacy pipeline processes it | Separate `mobile_submit_job`, idempotency/dedup, allowance serialization, leases. Production migration/queue not deployed by this work. Isolated Release generation deliberately disconnected; real calls require nonproduction/source/budget approval |
| Status/retry | Legacy statuses, worker notes and retry logic | Canonical queued/processing/completed/failed projection + mobile error codes/retry. **Fixed** partial capability failure no longer hides legacy scripts; stale mobile jobs remain visible with warning and generation disabled |
| Library | Legacy adaptations/library/trash, grouping and search | Owner-scoped legacy scripts + mobile snapshot, foreground refresh/poll. No new search/grouping features. **Fixed** missing snapshot RPC no longer makes valid web library look empty |
| Detail/editing | Source/adaptation comparison, saved adaptation edits, original/revert, timing, copy | Same existing `adaptation` values (including web saved edits), source sections and copy. **Fixed** supplied beat timing and explicit silent opening/final cards. Studio edits are local project snapshots, not synced script edits; no second JSON writer |
| Format Library | Legacy source-derived `format` descriptions/agency brief formats; no deployed research recommendation service | **Fixed** navigation and descriptive internal Release browsing of two existing authored designs. No performance ranking; details retain provenance/unknowns. Debug-only synthetic demo remains separately labeled. Licensed research records are not bundled or commercially cleared |
| Creator Studio | Script/source review; no equivalent AVFoundation workflow in `creator.js` | Native prompter/camera, shots, takes, trims/captions/order and MP4 export on device. Intentional native capability; no cloud/web recording sync promised |
| Settings | Profile, links, account controls/billing and web options | Privacy/support/sign-out/deletion request. **Added** optional App information for native version/build and isolated/configured runtime, no persistent debug banner or secrets |
| Errors | Browser cache/draft reconciliation, legacy server contracts | Per-account provider/store epochs, preserved prior state, encrypted outbox and explicit retry; no success fabricated for unavailable generator. New unit tests cover missing RPC, cache recovery and account fencing |
| Deletion | Legacy account-deletion flow | Owner-scoped idempotent request, pending generation fence, disclosed manual fulfillment; no fulfilled deletion claim. Requires deployed RPC/operator process before real use |
| Branding/tokens | Global web CSS, lowercased presentation, repository art | Polished neutral surfaces/ink actions and approved existing art preserved; actual text casing retained. Display identity centralized. No website/global CSS/mascot redesign |

## Canonical semantics and remaining integration boundary

`mobile/src/contracts.ts` preserves the legacy adaptation/source representation.
`jobs.ts` owns the six narrow RPCs, derived owner checks, source normalization,
idempotent outbox and safe error vocabulary. The new read projection does not
relax transport allowlists, RLS, owner checks, allowance locks or worker leases.
Legacy read failure always fails closed; a mobile snapshot cannot rescue an
invalid account. Caches exist only inside one authenticated route tree.

There is **no unified writer yet**. Copying mobile jobs/brands into the desktop's
whole-document state would permit accidental legacy requeue, duplicate processing
or deletion by a later document save. It is intentionally not done. Next step:
approve a staging field-level read/edit/submit contract shared by both clients,
with source namespace/version, ownership, deduplication and concurrency semantics;
test web saves versus mobile jobs and allowance collisions before any rollout.
Do not add mobile PATCH/upsert to `lynxr_creators.data` as a shortcut.

Research's `format-recommendation-review-v1` is an offline, permission-aware review
artifact with evidence breadth, definitions, uncertainty and null unsupported
values. Current entries are exploratory and `generation_eligible: false`.
`observed-format-v1` is not the native authored-design schema. No conversion grants
commercial/media rights. A later approved server catalog must resolve permissions,
version, brand owner and evidence before selecting a format for generation.

The existing unconnected `mobile/backend/format_adapter.py` still reuses unchanged
production adaptation constraints and pure checks through dependency injection.
Both staging and bounded-inference approvals are mandatory, server supplied;
client `mode` cannot grant them. Eight worker/adapter tests exercise injected
results, not a real source/model. The intended Explore → Format → Brand → Generate
→ Review → Studio → Export chain is browsable through Brand; real Generate remains
blocked. Existing completed scripts can proceed through Studio independently.

## Verification and physical gate

See [VERIFICATION.md](VERIFICATION.md) for actual results and
[screenshots](screenshots/). The enhanced Release XCUITest verifies sign-in, cold
session recovery, displayed build 2, format navigation and absence of the Debug
demo-generation action, Make a script, example disclosure, script → Studio →
Projects → library. It uses existing isolated synthetic accounts; no paid call or
new synthetic research dataset is involved.

The iPhone reconnected after the owner's confirmation. Installation **over** the
existing temporary bundle succeeded; `devicectl` reports 1.0.1/build 2. All 13
existing Studio media files were copied and hashed beforehand, outside Git. No
uninstall, bundle-ID change or media deletion was performed. All **13/13 original
media hashes matched after installation**. Three physical test
attempts stopped **before executing any case**, timing out while enabling iOS UI
automation. The device is unlocked; Developer Mode alone does not establish UI
automation permission. The third attempt followed the owner's confirmation of
Settings → Developer → Enable UI Automation and prompt approval; it still timed
out before any case. The installed app also launched successfully through
`devicectl`. That launch is not a UI/workflow acceptance pass. No runner console
log was available; no broad device logs or private account records were collected.

Once unblocked, run the interface, A→B→A project-isolation and saved-edit/export
recovery cases; compare original media hashes afterward. External Files playback,
native share, interruption and new capture remain distinct gates. Prior physical
recording evidence stays pinned to Mission 012 and is not silently promoted to
acceptance of this revision. Recording/project schemas are unchanged.

## CI / review

PR #17 is still draft and mergeable at `3070f2e`. Its mobile checks, secret scan
and stamp workflow runs are `action_required`; the mobile run
[46686533658](https://github.com/lynxrio/lynxr/actions/runs/46686533658) has zero jobs,
zero latest check runs and no recorded approval. This is an unexecuted approval
gate, not an actual failing test. No maintainer approval was granted or bypassed.
Local gates do not substitute for that approval. All stacked PRs remain unmerged;
backend deployment, real inference, device acceptance and any public release still
require their explicit gates.
