# Durable local publishing rehearsal

`journal.cjs` runs the existing fixture-only TikTok inbox / Instagram Reels adapters
against a private SQLite file using Node24+. It rejects `mode: 'live'`. There is no
HTTP server, provider transport, production credential input or deployed migration.
Every receipt says `mode: 'mock'`; shared/native official capabilities stay off.

## Executable lifecycle

1. Enqueue an immutable operation UUID, provider/account ID, completed-export UUID,
   MP4 digest, size/dimensions/duration and caption digest. Extra keys fail closed.
   Reusing the operation with changed inputs is an identity conflict.
2. A matching current connection and explicit rights/sending consent are required
   to queue. Instagram additionally requires hosted-copy consent. Queueing alone
   does not send anything. Actual media/caption/hosting resolution is injected and
   remains in memory; metadata/digests must match the approved operation.
3. `send` atomically claims the job before any side effect. The existing adapter
   checkpoints its remote ID synchronously before transferring TikTok bytes.
   An Instagram container is merely processing, never a published post.
4. `poll` restores the receipt after reconnection to the same provider account.
   TikTok inbox delivery remains `awaiting_creator`. Instagram `FINISHED` becomes
   `ready_to_publish`. `publish` requires a separate explicit final confirmation.
5. On a lost init response with no receipt, the outcome is `unknown`, requiring
   manual destination review. A persisted remote receipt permits status reads.
   A lost Instagram publication becomes `publish_unknown`; even a subsequent
   `FINISHED` response cannot authorize another publish.

The journal takes a **trusted authenticated owner function**, not a client-supplied
authorization decision. Reads/mutations are owner fenced before and after awaits;
remote receipts must match the original provider account. SQLite transactions and
lease tokens prevent another process from claiming the same job and reject late
worker responses after recovery. Fifteen-minute expired leases require explicit
`recover`; they never silently resend. Successful receipt checkpoints survive a
process exit. Lost HTTP responses are not an exactly-once posting guarantee.

Local scheduling uses a ten-second send/publish interval and sixty-second status
interval per owner/provider/account. Failed status reads back off from sixty
seconds to fifteen minutes. Ten consecutive failures or120 total polls require
manual reconciliation. These are conservative local budgets, not a complete
platform quota implementation. TikTok documents6 init calls/minute/token and30
status calls/minute/token; production needs aggregate per-token/app enforcement.
See [draft init](https://developers.tiktok.com/docs/en/content-posting-api-reference-upload-video)
and [status](https://developers.tiktok.com/docs/en/content-posting-api-reference-get-video-status).
Instagram's separate container/publish/status flow follows the
[official publishing contract](https://developers.facebook.com/documentation/instagram-platform/content-publishing).
No configured API version is inferred from these examples.

## Storage, privacy and retention

Use an absolute **0700** directory outside the checkout. The file must be0600,
regular, with a single hard link; symlink components are rejected. SQLite uses
full synchronous commits, foreign keys and secure-delete. This is local private
storage, not an encrypted hosted credential vault or anonymity guarantee.

Allowlisted records contain owner/account/export/operation IDs, digests, dimensions,
provider receipt IDs, enum states/error codes, counters and timestamps. They never
contain source/hosting/transfer URLs, captions, script/media bytes, credential
references, OAuth grants or raw provider exceptions. Persisted public TikTok IDs
must be exact decimal strings or safe integers; unsafe JSON int64 values are
rejected as publication evidence. Instagram container/publication IDs require
decimal strings and cannot be coerced from rounded JSON numbers. A live transport
still needs lossless JSON IDs.

History is capped at1000 jobs/owner. Unresolved jobs and deduplication records are
not automatically evicted. `cancel` works only before sending and performs no
remote cancellation. `eraseOwnerHistory` requires explicit confirmation and no
claimed workers, erases only that owner's local rows/events/limits, and warns that
remote posts remain and deduplication is forgotten. Backups and provider retention
need separate policies. Account deletion is **not wired** to this rehearsal;
hosted Auth/RLS, revocation/deletion and operator retention are release gates.

## Verification and remaining work

Run `node --test tools/parity/publishing-journal.test.cjs tools/parity/social.test.cjs`.
These are executable synthetic provider contracts. Tests reopen actual SQLite
files and exit child processes after an upload receipt / during Instagram
publication; recovery polls existing IDs and refuses duplicate initialization or
publication. They also cover two independent worker connections, late responses,
consent, tenant/account changes, payload mutations, durable retry budgets,
directory permissions, malformed receipts and secret-free journal bytes.

This is complete local durability/recovery behavior for the existing rehearsal,
not a connected user feature. Remaining: authenticated hosted worker/queue and
provider token integration, distributed quotas, reviewed media probing/hosting,
deletion/retention, webhook verification, manual ambiguous-outcome reconciliation,
current provider app approval and account-specific sandbox/device acceptance.
MP4 metadata bounds are local guardrails, not proof of codec or platform acceptance.
TikTok Direct Post remains unavailable pending creator-info/privacy/disclosure UX
and platform audit. No actual video was published or uploaded, and no production
or App Store change was made.
