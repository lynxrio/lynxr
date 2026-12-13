# Reviewed briefs and creator concepts — unmerged increment

This increment is based on draft #34. It is source and isolated runtime evidence, not deployed product behavior. Both platforms execute `shared/campaign.js`; the native camera, editing, media storage and export remain native.

## Product path

Paste an email excerpt or forwarded brief, or import a UTF-8 `.txt`, `.md` or `.eml` document (180 KB / 60,000 UTF-16 units maximum). Explicit labels produce nine editable fields: brand, product, compensation, deliverables, deadline, mandatory messaging, prohibited claims, usage rights and approval requirements. Seven keyword classifications are candidates, not verified offers. Every candidate retains quoted character spans and the source SHA-256. Missing values remain blank; conflicting source values require deliberate choice. A correction is labelled creator supplied.

Field review and workspace storage consent are separate requirements. Confirming a brief does not accept a contract. Cloud records contain reviewed values, relevant quotes and source metadata; the full source remains in form memory and is cleared when leaving the view or signing out. Native document import removes its own temporary cache copy, never the original file or Studio media. This is not a general credential detector: creators must remove private credentials and codes before importing.

A reviewed campaign produces eight distinct authored structures. Ranking discloses brief wording matches, field coverage and permitted evidence counts; it does not predict performance. Live evidence requires provenance, permission, measured evidence type, HTTPS source and a publication time less than 72 hours old. Historical baselines remain separate. Neither UI has a live, music, narrative, visual or meme feed configured. Authored, inferred and simulated records cannot become measured evidence.

Creating a template uses a deterministic campaign/concept ID and the existing owner/brand/CAS contracts. Repeated taps return the prior template without overwriting edits; trash or identity collisions stop. Mandatory wording and exact listed prohibited phrases are checked, but semantic/legal compliance needs creator review. Templates have no fabricated original video, view count, AI result or timing. They appear in the web library and native owner library. A compact reviewed brief snapshot travels with new script templates into immutable native projects for offline reference. Experimental earlier templates without this snapshot remain unchanged and disclose the missing context.

## Authorization and release boundary

No SQL/schema migration, production database write, paid inference, deployment or physical installation was performed. Production campaign writes remain disabled until the coordinated web/native/worker writer release is reviewed. Local fixture flags cannot enable arbitrary production endpoints. Existing local recordings never upload through this flow.

Gmail is visibly unavailable on both platforms. `integrations/gmail/prototype.cjs` exercises separate mock consent, owner-bound single-use state, explicit read consent, disconnect and deletion. It has no live transport, tokens, send/reply/acceptance or mailbox access. Google sign-in grants no Gmail permission. A production server design, encrypted credentials, retention/deletion controls, appropriate Google scope approval and applicable verification/assessment remain separate release work. See its README for official documentation and precise boundaries.

## Verification

Shared/browser conformance, native TypeScript, actual local Auth/RLS/CAS and browser upload/save/library evidence are recorded in `campaign-evidence.json`. The first simultaneous web/native run deliberately encountered the ordinary revision conflict: native refused the stale write and retained its form. The acceptance run reloads the workspace before continuing; this does not weaken CAS.

Both native Release acceptance tests passed (57.799s and 114.064s); screenshots are retained under `screenshots/native-campaign-*.png`. Native Release Simulator evidence is reported independently from physical-device evidence. No simulator acceptance establishes real camera capture or preservation on the user's iPhone. The original phone identity, installed build, protected backup and unresolved old-owner recordings are unchanged.

## Exact remaining gaps

- PDF, Word, image/OCR and semantic/model extraction; no inferred deadlines, rates or legal advice.
- Real Gmail OAuth/read integration and its server/provider/privacy prerequisites.
- Authorized current discovery feeds, historical recommendation integration and wider recommender calibration.
- Official TikTok/Instagram posting adapters and reviewed provider applications; OS sharing does not establish posting.
- Coordinated production writer rollout and integration with main's newer founder/publication content.
- Physical same-team installation with fresh Studio-only pre/post hashes, real camera/retake/export, privacy and Release A review.
