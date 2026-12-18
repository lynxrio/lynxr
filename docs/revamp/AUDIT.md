# Creator platform revamp: inventory and dependency map

Audit started 2026-12-12. Deployed web/main: `963ec689`; consolidated native/auth stack: draft #30 `562027dd`. Work proceeds on isolated branches and focused drafts. No main merge, deployment, production schema change, paid inference, provider posting or Apple submission is authorized. The installed physical app is build 11, original bundle/team, with user-confirmed Google sign-in. Its original 25 Studio files remain byte-identical; old-owner recovery failed and the user accepted leaving it unresolved. Do not silently retry, delete or rewrite those recordings.

## Source and runtime distinctions

`deployed-receipt.json` compares public deployed assets with main. Live browser inspection shows a signed-out waitlist entry; that observation does not establish authenticated product behavior. Local UI tests use the actual app with isolated Auth/RLS and explicitly authored fixtures, with external traffic and generation workers blocked. Simulator media fixtures are synthetic. Physical camera, real provider data, real generation and public publishing require separate evidence.

Main has two publication/FAQ commits beyond the consolidated native baseline. Those content changes are preserved on main and excluded from product edits; integrating the draft stack must retain them and normalize the cache stamp across the added pages before release. The founder's landing, brand palette and editorial content are not replaced.

## Existing feature inventory

| Area | Working source / evidence | Hidden, disconnected or incomplete | Dependency and intended increment |
|---|---|---|---|
| Entry/auth | Web password/Google/recovery; native encrypted sessions, Google S256 PKCE and reset-email handoff; physical Google return confirmed | Native signup/invitation/goal onboarding incomplete; old local workspace recovery unresolved | Preserve approved production callback and owner isolation; do not reimplement Auth |
| Brands | Shared validation and owner creator-row reads; draft native CAS create/edit | Website lookup native parity and brand trash absent; deployed web unversioned writer can overwrite newer native edits | Retain shared rules; converge all writers before claiming global conflict safety |
| Home/library | Web library/grouping/original transcript, editable script cards and composer; native owner-scoped cloud library/search | Small Original Script disclosure; composer can fall below long content; recording buried behind Studio label | P0: prominent original action, bounded conversation, persistent raised composer and native recording actions |
| Generation | Deployed web queues creator JSON; worker enforces source rights/allowance/billing | Existing mobile RPC queue is different and undeployed; internal native generation intentionally disabled | P0 core gate: recover a shared submission protocol, test worker compatibility locally; no paid inference test without approval |
| Scripts/editor | Web autosave/pristine original; native explicit CAS cloud editing and local immutable recording snapshot | Native trash/revert/autosave not equivalent | Reuse both editors; record from saved scripts and explain drafts/snapshots |
| Studio/camera | Existing AVFoundation front/rear camera, countdown, manual/automatic prompter scroll, speed/text controls, shot retakes, local save/recovery | Web recording flag OFF; native entry too indirect; simulator cannot establish real capture/audio | P0: direct discoverability and honest web handoff, then separate physical acceptance; never replace with WebView |
| Video editing/export | Native shot trim/order, captions/on-screen text, preview, MP4 composition, original retention, Photos/share handoff; native synthetic-media test suite exists | Timeline/hittability and export progress need review; automatic captions/silence/cuts not shipped | P0 actual export regression; P1 faster deterministic controls; advanced automatic editing stays experimental |
| Social | Official insights schema/adapter references; native OS share/Photos exist | Earlier real service receipt had missing insights-connect; posting permissions/app review not proven; no official Instagram draft API | P1 adapter/status contract plus mocks; unavailable states until credentials/scopes/app approval. Share is a handoff, never API publication |
| Brand deals/Gmail | Existing creator goal/deal counters and agency briefs | No shipped mailbox intake or provenance-preserving extraction | P1 manual/email/document prototype with local deterministic extraction, uncertainty and creator confirmation; Gmail adapter remains consent/scope/verification gated. Never read connected email implicitly |
| Historical/live intelligence | Draft research #21/#23/#25 and native #22 historical preparation bridge | Not main/deployed serving APIs; music/visual/narrative prototypes are not permitted live feeds | Shared evidence/freshness contract, multiple compliant concepts, explicit missing data; 72h live cutoff, historical baseline labels |
| Settings/plans | Server my_plan/my_allowance display; owner profile editing; existing deletion code | Web immediate deletion differs from native manual request; commerce/store policy and provider readiness incomplete | Release gate: approved deletion/commerce contracts and privacy disclosures; no destructive acceptance test on real accounts |
| Async/accessibility | Existing web stage loaders; native loading screen and reduced-motion hook | Many inline waits are text-only; unavailable controls must not appear busy; hit targets vary | P0 content skeletons, honest indeterminate operation indicators, larger targets, reduced-motion fallback; measured percentages only when engine reports them |

## Outstanding drafts #20–#30

| PR | Current head | Disposition |
|---|---|---|
| #20 consolidated native | `773bdee8` | Unmerged; reused through #26–#30 |
| #21 historical research | `477278e8` | Unmerged offline/private research, not deployed trends |
| #22 historical mobile bridge | `4aae8703` | Unmerged; prior runtime host `67d28e62` has equivalent app/source/modules; preserve authored/prepared evidence labels |
| #23 Trend Intelligence V2 | `9b653eca` | Unmerged research prototype; no implied serving permission |
| #24 web functional audit | `4d05890d` | Unmerged; reuse actual local QA harness and the two small quota/failure-state fixes rather than rebuilding its audit |
| #25 trend-informed generation | `0d62494a` | Draft on #23; freshness/A-B gate, not production generation |
| #26 release preparation | `1c2309e0` | Unmerged privacy/EAS/ATS/App Review preparation, reused |
| #27 parity foundation | `493b2205` | Unmerged shared contracts/flags/tokens/CI and engineering rule, reused |
| #28 native cloud parity | `037c0920` | Unmerged cloud brand/script/profile/entitlement changes, reused |
| #29 production connection | `8cda7317` | Unmerged backend configuration/local recovery; preserves original media |
| #30 Google/recovery parity | `562027dd` | Unmerged shared Auth; physical build 11 installed. Approved production callback fixed the website fallback; user confirmed sign-in |

## Dependency-aware delivery

```mermaid
flowchart LR
  A[Existing web product and native stack] --> B[P0 composer, original script, loading and Record entry]
  B --> C[Simulator edit/export and physical capture acceptance]
  A --> D[Shared generation and all-writer concurrency contract]
  D --> E[Release A core journey]
  C --> E
  B --> F[P1 deterministic editor improvements]
  A --> G[P1 campaign intake and evidence-ranked concepts]
  G --> H[Script to existing native Studio]
  F --> I[Official social handoff/status adapters]
  I --> J[Provider approval gates before API posting]
  E --> K[Privacy, deletion, App Review and release assessment]
```

P0 comes first in a focused draft; campaign intelligence, editing, social adapters and backend contract work remain separate increments. Existing CI requires exact path/hash mobile assessments and reviewed native loading/error/empty/unavailable states. Browser and Simulator rendering are mandatory evidence for changed UI. No web commit automatically ships a mobile binary.
