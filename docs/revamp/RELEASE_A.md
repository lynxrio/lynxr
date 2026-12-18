# Release A readiness — review branch, not a release

The coherent creator path is implemented across draft #31–#36: web script creation/library → native owner-scoped recording handoff → local shot recording/retakes → draft recovery, trim/order/manual captions/overlays/framing → playable MP4 export → explicit OS handoff. Reviewed campaign intake/concepts are paired across web/native. Optional Gmail, current trend feeds and official posting APIs are unavailable and do not block local editing/export. This is not a claim that every production feature or physical camera path has been verified.

## December 14 text-export repair

The owner confirmed camera/export on build 14 and reported purple-box script text in both views. Build 15 removes automatic script captions, defaults export text off without modifying saved edits, renders opted-in text without opaque panels and adds a padded reading guide. It installed in place with all 50 current Studio files unchanged. Typecheck, 127 mobile / 73 shared tests and native rendered-pixel/source-retention acceptance pass. The owner accepted the new phone export/prompter flow (“looks good”). All 10 CI checks passed at `6ff7ec54`; distribution signing and the remaining release gates below remain unresolved.

## December 14 physical repair status

Build 14 compiled, installed in place and launched on Crash with the original bundle/team and all 36 existing Studio files unchanged. Production sign-in/library remained available. Preview layer ownership, initial prop timing and the unconditional screen-mirroring capture refusal were corrected; speech-follow source is included. Actual physical frames, speech, recording/playback/export remain pending, rather than inferred from a successful build. Device Hub input fails and the separate XCTest runner lacks account/profile access. Current source checks pass (126 mobile, 73 shared, typecheck, parity, isolated backend and web link/showcase).

The original Personal Team development profile expires December 19, 2026 at 20:10:54 UTC. The build-14 development archive completed and passed structural/signature/configuration/dSYM checks. No Apple Distribution certificate/profile is installed; this does not satisfy App Store distribution validation. Do not change the installed identity or claim submission readiness. The table below retains historical evidence and the outstanding policy/operations gates.

## Current verification and exact release gates

| Area | Measured evidence | Remaining gate |
|---|---|---|
| Shared product and parity | #36: 69 shared/auth/revision/generation/campaign/mock/parity tests; 102 native tests/typecheck; changed-route/screen-state/flag/token/contract/impact CI | All PRs remain drafts; coordinated writer rollout requires review/approval. Web commits cannot automatically install iOS. |
| Backend and account ownership | Actual isolated Supabase Auth/RLS/CAS, foreign-owner refusal, entitlement RPCs, queue/revision and auth recovery flows | Current production schema/service availability has not been newly certified. Existing production connector access was denied; no bypass or production mutation. |
| Email and recovery | Local SMTP recovery link → recovery session → password update → new-password login; old password refused | Production email delivery/rate limits and a fresh nonprivate release acceptance remain unverified. |
| Google sign-in | Earlier build11: user confirmed fresh Google flow returned to Lynxr and signed in, after the approved callback allowlist fix | New revamp artifact not installed. Public distribution needs the Guideline 4.8 login review below. No Gmail grant added. |
| Brands/settings/entitlements | Owner CAS/read tests and server allowance/plan parsing; native and web business validation shared | Real production paid-plan transaction/cancellation not exercised; native purchase/upgrade flow not added. Billing/store policy and account deletion operations require review. |
| Generation | Shared canonical source/rights/brand submission and durable local queue, real isolated save/readback; worker source/refusal/retry tests use stubs | No paid inference/live extraction authorized. Production generation writes remain gated until the web/native/worker revision rollout is approved; no working production generation claim. |
| Local media/editor | Native Swift persistence/recovery/media tests; actual Release Simulator recovery/trim/framing/rendered-text/export acceptance; independently inspected H.264/AAC export | Simulator tests use explicitly artificial media. Physical front/rear camera, audio, interruptions, countdown/retake/prompter/export and receiving-app playback need the real phone. |
| Campaign briefs | Actual local web text upload/review/save/templates; native extraction/hash and same web campaign → template → Studio acceptance | Production writes gated. No PDF/Word/OCR/model extraction, semantic/legal compliance guarantee, real mailbox or permitted live-feed integration. |
| Social handoff | Actual Release Simulator MP4 and Instagram/TikTok destination controls; export retained after relaunch; OS outcomes never become publication receipts | Real receiving-app acceptance remains physical. Official provider/server apps/scopes/credential vault/durable uploads/privacy are unapproved; mocks are not live access. |
| Account deletion | Native presents a clear manual request; local backend request/cascade contracts exist. Web has a different immediate `delete_own_account` path | Explicit parity gap: native manual request ≠ web deletion. Assign operator and verify request RPC, whole-account/associated-data removal, billing, retention and completion notice in approved staging. No real account was deleted. |
| Physical installation | Earlier same-team build11 launch and Google login; protected original Studio backup and preservation receipt retained privately | Phone currently unavailable to Xcode. No new fresh installed metadata/Studio hash, revamp install or physical acceptance. Reconnect/unlock; compare exact bundle/team/Keychain, take Studio-only snapshot/hashes, then install in place only if compatible. Never uninstall or retry unresolved old-owner recovery. |
| Privacy/reviewer access | Data flow boundaries documented below; actual native UI screenshots are retained | Final SDK manifests/network audit, shipping policy/retention text, store disclosures, reviewer access, moderation/reporting operations, age/export/billing and organization distribution signing remain unresolved. No TestFlight/store submission. |

## Current data flow and disclosure review

- Auth uses the configured backend; native session credentials stay in secure storage. Do not capture/copy auth containers for diagnostics.
- Brands, scripts, reviewed brief values and quoted evidence are owner cloud content. Explicit brief storage consent is separate from local analysis. Raw import text is form memory only; native import removes only its own temporary cache copy.
- Studio projects, source takes, editor journals and exports are local-only. Existing recordings do not become cloud-synchronized merely because the app uses a production account. Photos save and OS sharing send a selected export only on creator action; the receiving app controls its copy.
- Gmail/social adapters use fixture transports, never actual account tokens or live messages/posts. Discovery has no permitted current feed. Existing insights/handle grants are separate and do not imply publishing authorization.
- Analytics remains unconfigured/off by default and opt-in. A privacy manifest listing email and required-reason APIs is not a complete review of all SDK/network flows or App Store privacy labels. Review cloud content, provider processing, retention and any future analytics activation before shipping.

The deployed public privacy page was not rewritten or deployed by this review. Draft the precise native recording/brief storage/export/retention disclosures for owner review before enabling those cloud features in production. Do not certify legal or App Review compliance from a manifest alone.

## Current App Review assessment

**Not ready for public submission.** Google authenticates the primary Lynxr account. Apple's [Guideline 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services) requires an equivalent privacy-preserving login option unless an applicable exception is established; email/password by itself does not establish the private-email requirement. Plan and test an eligible equivalent (normally Sign in with Apple) under the approved distribution team, or document the applicable exception before submission. This does not require changing the existing Personal Team build identity now.

Apple permits a disclosed reasonable manual deletion interval with completion confirmation, but requires in-app initiation and deletion of associated data. The current request is therefore not evidence of fulfillment or web/native equivalence. See [Apple account deletion guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion). Actual operations and billing/retention handling remain release gates.

Provide a dedicated approved reviewer account through the private App Store Connect review process, never repository notes. It must reach a functioning backend without private founder recordings or surprise experimental dependencies. No reviewer account, credentials, organization enrollment, agreement acceptance, distribution artifact, App Store Connect app record or submission was created here.

## Review-only integration and next action

This branch brings main's three newer publication commits into the draft stack without deleting founders' articles, FAQ links, sitemap or authored article assets. `main-preservation.json` verifies every main-authored file (HTML may differ only in cache stamps). This is a local review-branch integration; main is unchanged.

The next physical action requires the connected/unlocked phone, then fresh preservation checks. Production changes require a concrete separate release proposal and approval after review; none is implicitly authorized by this document.
