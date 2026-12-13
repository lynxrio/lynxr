# Creator revision convergence — unmerged verification

This increment uses the existing owner table, RLS and timestamp trigger. It contains no migration, production database action, paid inference, deployment, signing or physical installation. Native's existing explicit stale-form rejection remains in place; shared text, brand and profile mutations remain the same.

## Writer inventory

| Writer | Revision behavior in this draft |
|---|---|
| `creator.js` save / pull | Acknowledged base in the owner-scoped mirror, serialized conditional saves, bounded fresh-read retries, in-flight keystroke rebase, account fences; no upsert |
| `mobile/src/product-api.ts` | Existing session-fenced commands, conditional update or insert, explicit stale-form conflict; unchanged |
| `pipeline/process_adaptations.py` | Baseline captured before entry mutation, delta graft onto a fresh row, timestamp CAS; independent creator fields/provenance retained; competing claims fail before inference; deleted/trashed jobs are not claimed |
| Worker heartbeat / views | Narrow intent recomputed after each lost CAS; terminal jobs never renewed |
| `pipeline/fixer.py` | Captures the fresh entry baseline before requeue; uses the same graft |
| `pipeline/backfill_views_null.py` | Recomputes only the reviewed correction on each CAS retry; dry-run remains read-only |

Other inventoried references (`brain`, `track_posts`, `post_shape`, `worker`, `cohort`, backup, evaluation, view coverage) read this table or write other tables. Account deletion removes the owner through its existing RPC; it is not a JSON writer. Isolated fixture seed/bootstrap writes are test-only. No production script was executed.

## Executed evidence

- Common JSON cases run through actual shared browser/native JS and Python: independent fields, unknown provenance, identical retries, scalar conflicts, missing/null, remote deletion, edit-versus-delete, same-ID creation collision, concurrent additions, per-entry fields, reorder conflict, non-ID arrays, boolean/number distinction, informational clock, prototype keys and duplicate IDs.
- Actual web persistence functions against local Auth/PostgREST/RLS: a native SDK edit is injected after the web read and before its PATCH. The first write affects zero rows; the retry retains both the web name and native brand change. No server response or credentials are printed.
- Async web regressions retain keystrokes typed in flight, reject account changes, preserve conflicting local drafts, avoid resurrecting acknowledged deletions, and stop legacy dirty mirrors with no merge baseline. Saved autosave drafts cannot overwrite a newer native script.
- Worker writer functions are executed without inference imports against controlled row interleavings: narrow CAS retry, missing owner, unknown fields, heartbeat versus completion, competing claim, deleted job, and moved-to-trash job.
- Browser `http://127.0.0.1:8832` used the actual app and isolated backend with production requests blocked. Signed in as the disposable fixture, edited a hook, left the view, reloaded, and reopened the script: the edit persisted. Restored the original hook and confirmed it in local Postgres. No generation was submitted.
- Existing worker retry, views, fixer, shared/web and native regressions are run separately from those protocol tests. Local backend checks verify owner RLS, timestamp revision behavior and entitlement RPC compatibility.

## Remaining gates

All old unversioned web/worker writers must be replaced together in a reviewed release. This draft cannot make already deployed writers safe. Main's later publication content must survive integration. A conflicting/legacy unbased web draft is preserved and blocks automatic retries; a guided field-by-field conflict resolver remains a UX gap. Users can inspect and copy their retained local text, and this draft never chooses a conflicting winner for them. Native similarly retains stale forms for explicit review.

The separate `mobile_*` generation queue is still not the web worker contract. This increment does not enable generation, infer provider availability, modify entitlements, or prove production worker readiness. Physical build 11 remains installed with its original identity; this contract draft has not been installed on the phone.
