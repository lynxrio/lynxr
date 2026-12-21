# Private insights: atomic consent and source provenance

Source candidate only. Nothing here is a production migration or deployment.
The older worker checked an active token, then separately wrote figures and
process metadata. A disconnect between those requests could be followed by a
late private write. A derived brain computed earlier could also restore its
watching subsection after the deletion trigger had removed it.

## Implemented behavior

record_platform_insights locks Auth, the verified owner profile and exact grant
revision before writing the private observation and its process metadata together.
Missing/replaced grants return false. A missing RPC never falls back to direct
writes. Direct legacy private inserts/updates are refused, and late metadata
cannot restore platform IDs or an okay-insights state. Display counts cannot
enter this watch-time lane. Tagged Instagram service requests declare their API
family and receive a revision; neither is exposed as an owner token receipt.

Each durable observation has a new evidence_revision UUID, rotated on update.
The existing numerical derivation carries only the IDs of counted observations
in how_people_watch.source_revisions. store_creator_brain locks Auth before the
brain row and checks all source IDs against current owner observations. Invalid
proof removes the private subsection and records unavailability while retaining
other sections and unknown fields. Direct old writers cannot restore an unproven
subsection. Source IDs never enter the model prompt; its rendered text is unchanged.

Disconnect, removal and new authorization purge the previous connection's private
figures, platform media IDs, duration metadata and watching summary. Duration is
cleared conservatively because legacy rows did not distinguish public metadata
from connected-provider metadata. Independent public views/likes remain. Refresh
preserves continuing-consent history; a new authorization replaces that boundary.
Reusing an old source UUID after reconnect cannot validate the old summary.

The proposed migration removes pre-guard orphan figures and revalidates existing
watching summaries. Existing rows without provenance are not relabelled proven.
RLS and client entitlements are unchanged. This is database provenance, not proof
of provider approval, meme quality, causal effects or model-training permission.

## Validation and activation

Eight real local PostgreSQL cases cover atomic values/metadata, zero versus null,
stale revisions, direct legacy writes, changed source revisions, independent
public observations, replacement authorization, concurrent observation/disconnect,
concurrent brain/disconnect and owner/service permissions. The original 13
provider-vault cases remain. Existing numerical/worker/prompt regressions pass;
the added provenance produces the same numerical conclusions and prompt text.
Official and legacy provider response fixtures establish no live API approval.

Production activation requires separate owner authorization, operational backup
and compatibility review. No production commands or secret values are provided
as if already approved:

1. Stop the old private insights/brain lanes with INSIGHTS=0 and BRAIN=0 through
   the authorized operator workflow. Preserve other creator processing.
2. Review/apply creator_brain.sql, platform_insights.sql, social_display.sql and
   social_insight_writes.sql in dependency order with an approved rollback plan.
   The new observation UUID backfill and orphan repair need production-size
   lock/runtime review; local timings do not establish production migration time.
3. Deploy the reviewed function and matching workers while private lanes stay
   off. Verify API families, namespaces, RPC permissions, real owner isolation,
   exact provider units/scopes and deletion before any activation.
4. Obtain genuine provider app-role/sandbox acceptance and enable only approved
   reads. Display synchronization remains user initiated, not a watch-time worker.

Rollback retains the consent guards, rows and patched token lifecycle. Keep the
private lanes off if restoring an old worker; never disable guards to make its
direct writes succeed. Native Studio/recordings/exports and Build22 are unaffected.
