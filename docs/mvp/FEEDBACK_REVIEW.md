# MVP feedback operations

User-assigned owners: Gawin (CMO) owns feedback intake and triage; Junsa (CEO) owns product prioritization and UX decisions; Kevin (CTO) owns technical remediation, model evaluation and implementation. These assignments do not grant new system access or authorize messages.

Use the existing authenticated `lynxr_feedback` table. Creator INSERT is pinned
to `auth.uid()`; creators cannot SELECT. Existing staff read policy requires
`is_staff()`; otherwise review is dashboard/service-role operator only. Never put
service-role credentials in the app, a browser, logs, a repo or a public Sheet.
No staff accounts or grants were created by this implementation.

An authorized, designated staff reviewer exports JSON through the existing secured
dashboard, keeps it encrypted locally with access limited to the support team,
and runs `python3 tools/feedback/review.py private-export.json --authorized-staff-export`.
The report prints fixed category/stage counts only; it never prints messages,
emails, creator IDs or generation IDs. Legacy rows are counted separately.
The tool accepts the dashboard's metadata-only `{count, items, filters}` JSON
directly, including General/Billing/Account categories; search filters/queries,
notes and arbitrary extra fields are ignored and never echoed. Authorized legacy
raw-row arrays remain supported locally, but text export is unnecessary for
routine recurring-problem counts. Invalid wrapper shapes/counts are rejected.
Explicit technical-context consent is separate from send consent and analytics.
Do not treat manually typed feedback as free of personal data.

Daily during launch: inspect new reports in the secured source; cluster recurring
problems by stage and a redacted issue title. Mark severity (data loss/security or
blocked core journey first), affected-version count, frequency, workaround and
confidence. Deduplicate retries using report IDs. Aggregate report count is not
unique users, prevalence or a causal metric. Link private source IDs only in an
approved restricted tracker. A designated release owner prioritizes P0 before
submission, P1 friction next, feature requests later. No automatic messaging,
issue creation, external forwarding, model analysis or training is performed.

Weekly: choose one measurable change; compare consented core funnel completion,
error reports, correction/rating distribution and retention with sample sizes and
versions. Existing analytics allowlists already cover stage/record/export/handoff;
analytics remain off unless separately configured and opted in. Ratings are
self-selected, not a representative quality benchmark. Never optimize only on
positive ratings. Keep experiments behind existing release flags.

Set and publish a support retention window and access owner before enabling in
production. Source deletion RPC now purges still-linked feedback atomically before
Auth deletion; earlier detached legacy rows need separate review. Resolve the
native manual-deletion / deployed-policy mismatch and rehearse fulfillment. Never
claim that an account request or this source change proves production erasure.
