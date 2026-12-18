# TikTok handoff increment

Depends on the native Instagram/system-sharing foundation. Adds TikTok as a
separate destination with its own primary action, caption copy, explicit consent,
account/eligibility explanation and Open TikTok fallback. Reuses the owner-checked
native MP4 handoff and Photos save; no duplicate uploader or private URL scheme.
The universal link may open the website; it never transfers a video by itself.

TikTok Share Kit is not configured: it needs a registered client key, product,
universal-link callback and Photos access. This increment chooses credential-free
iOS system sharing, with Save Video as the fallback when no extension is offered.
Official requirements and future API gates are in SOCIAL_REQUIREMENTS.md.

No OAuth identity, TikTok draft, direct post, privacy setting or publication result
is fabricated. Connected Accounts reports no grant. The app never chooses public
visibility or sends a provider request. Caption edits are limited to this sheet
and are copied only on request; API eligibility is not inferred from local MP4
playability.

## Observed tests

TypeScript and 50 offline mobile tests pass. The final simulator build passed
both Instagram/Photos and TikTok native-activity workflows (2/2). Real iOS MP4
sharing was opened and cancelled; Photos save was confirmed independently.
The simulator has no Instagram/TikTok extensions installed, so these results
verify the available-app fallback, not social-app compatibility or publication.
All demonstration footage is labeled artificial, created by existing local test
code. No camera footage or real creator records were used.

Screenshots 21–25 show actual final simulator UI, native activity and saved state.
Before: ../mission014/screenshots/native/17-export-view.png (generic sharing
before a destination sheet). Current native project/media tests pass 5/5,
including cross-owner, unfinished/unknown exports and missing/invalid paths.
Physical capture, target-app handoff, real account connection and API publishing
remain blocked by absent phone/test accounts/developer-app configuration.
