# Official social contracts and independent handoff — unmerged increment

Based on draft #35. Existing native share/Photos and completed exports remain independent of provider permissions. Core creation no longer opens the shared blocking roster/profile-link wall. Optional handle/bio tracking remains available in web Settings and is not an official publishing grant.

The web Posts view and native export share sheet consume shared unavailable capability definitions. They distinguish TikTok inbox upload, TikTok direct publishing and Instagram professional API publishing. Native export preparation and OS work have visible loading states. A share result or opening an app never claims a public post.

`integrations/social/adapters.cjs` models server contracts with fixture transport only. It refuses live mode. Ten focused adapter tests cover separate OAuth consent/state, owner/expiry/scopes/professional account checks, whole-file TikTok initialization and hash/range/byte progress, status meanings, URL restrictions, Instagram container readiness and distinct publish confirmation, uncertain outcomes, duplicate-operation refusal and disconnect while transferring. No actual provider request, video upload, account permission expansion or production database change was made.

The existing insights adapter is not a posting adapter: Instagram insights grants lack content publishing; TikTok Business API defaults explicitly remain unverified. Existing credentials were neither read nor reused. Official documentation, limited prototype coverage and production prerequisites are recorded in `integrations/social/README.md`.

## Evidence and remaining gaps

See `social-evidence.json` for actual local browser/native evidence. Mock requests establish request/state contracts only; they do not establish approved provider access, remote playback or publication. Live use still requires reviewed server auth/credential storage, provider clients/scopes/redirects, durable upload and ambiguous-response recovery, rate limits/webhooks, media-hosting rights/privacy/retention and real device/provider acceptance. TikTok direct publish, >64 MB/chunked uploads and other upload regions are unsupported. Instagram has no draft API in this implementation. Physical iPhone is currently unavailable; no revamp install or data mutation occurred.
