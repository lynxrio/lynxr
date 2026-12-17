# Dependency and merge audit — 2026-12-10

Upstream `lynxrio/lynxr`; fork `kevinsrun/lynxr`. Authenticated GitHub permission is now WRITE. Fetched upstream main `24b0dbfd`, subsequently `ce9e4d7d` after the authorized evaluator release. No force push, admin override, ruleset change, database migration or manual production/provider invocation.

## Actual ancestry

```mermaid
flowchart TD
  R13[upstream 13 Quant Lab] --> R15[upstream 15 real terminal]
  R14[upstream 14 ledger] --> R16
  R15 --> R16[upstream 16 script intelligence]
  R16 --> F3[fork 3 evidence audit]
  M17[upstream 17 iOS foundation] --> F1[fork 1 Creator Studio]
  F1 --> F2[fork 2 format preparation]
  F2 --> F4[fork 4 native parity]
  F4 --> F5[fork 5 desktop identity]
  F5 --> F6[fork 6 native UX]
  F6 --> F7[fork 7 Instagram handoff]
  F7 --> F8[fork 8 TikTok handoff]
  F8 --> F9[fork 9 PostHog disabled]
  F9 --> Consolidated[consolidated mobile head 568aef8d]
```

The diagram describes implementation order, not today's moving branch tips: #17's fork head was fast-forwarded to `568aef8d`, so it now contains F1/F2/F4–F9. Fork #1 appears **merged into its feature-branch base**, not upstream main. Git ancestry confirms each mobile head is included in `568aef8d`. Fork #3 is the separate research line; it is not included in the mobile app.

| PR / head | Verified relationship | Action / blocker |
| --- | --- | --- |
| Upstream #10 `85a893be` | Evaluation extension plus current-main reconciliation | Released under prior explicit #10 authorization; receipt below |
| #13 `1db1399c` | Research foundation | Preserve draft; selected pure helpers reused in new integration, no wholesale merge |
| #14 `a0223186` | Ledger ancestor of later research head | Preserve draft; not necessary to ship descriptive ranking |
| #15 `8a1f5608` | Real terminal; depends on #13; ledger is a separate line until #16 | Preserve draft and #13 dependency; do not merge duplicate stack |
| #16 `b2c922f1` | Includes #13–15, export adapter/manual annotations | Preserve draft; no authorized real creator export supplied |
| Fork #3 `b9869793` | Includes #13–16 plus evidence audit | Reuse frozen-split loader and reference functions, not all-record UI or every research subsystem |
| Upstream #17 `568aef8d` | Consolidated mobile app, including fork #1/#2/#4–9 | Internal use authorized; production integration/migrations and store launch deferred |
| Fork #1 `0e2739d7`; #2 `c2ac245b` | Both ancestors of consolidated mobile head | Do not merge them again |
| Fork #4 `7560dab3`; #5 `987041d1`; #6 `6f1202b6` | Ancestors of consolidated mobile head | Included; no separate merge needed |
| Fork #7 `245f13ca`; #8 `f216dc0f`; #9 `568aef8d` | Ancestors / final consolidated head | Included; handoff capability does not establish tested social posting; PostHog remains disabled |
| Upstream #11 `3dbcabe0` | Read-only mobile patch carried as cherry-pick `e48c5c25` | Patch duplication, not literal commit ancestry; do not replay |

Upstream #13–17 reported MERGEABLE on this audit; this is a conflict signal, not approval. No required review decision was present. #13–16 have no current upstream check receipts; absence is not a green run. #17's current upstream stamp and scan checks passed, but its earlier mobile workflow was not equivalent to a completed fresh integration run. Fork CI is not treated as upstream maintainer approval.

The consolidated app was initially 23 commits ahead / 18 behind updated main. A temporary `git merge-tree` of `568aef8d` and `ce9e4d7d` produced a clean tree (`9fb9c6e7…`). The refreshed mobile suite exposed its old full-stylesheet hash guard: main now intentionally uses a December night web theme, while the owner explicitly retained November light for native. The original rendered receipt is kept; native-token tests now check the pinned approved reference instead of claiming current website parity. Refreshing it preserves all founders' current web files; the new research work is based directly on updated main. The bridge is a small branch based on the upstream consolidated mobile branch, not an unrelated repository.

## Completed #10 merge

Normal workflow approvals were issued only for inspected offline PR checks after WRITE access became available:

- [Synthetic evaluation run 48416263365](https://github.com/lynxrio/lynxr/actions/runs/48416263365): success.
- [Stamp run 48416263276](https://github.com/lynxrio/lynxr/actions/runs/48416263276): success.
- [Secret scan run 48416262959](https://github.com/lynxrio/lynxr/actions/runs/48416262959): success.

Merged [PR #10](https://github.com/lynxrio/lynxr/pull/10) with matching-head guard, merge commit [`ce9e4d7ddb21a76642bc1d0dfdca84f67ca15e82`](https://github.com/lynxrio/lynxr/commit/ce9e4d7ddb21a76642bc1d0dfdca84f67ca15e82), 2026-12-10 20:11:35 UTC. Classic branch-protection endpoint returned 404; active default-branch rules prohibit deletion and non-fast-forward updates. No controls were changed or bypassed.

Existing main-push automation subsequently reported Pages success and worker-deploy success. These were repository-triggered consequences of the specifically authorized #10 release, not a claim that the creator website now uses new quality scoring or format intelligence. Creator-script workflow remained pending at the audit; no provider approval or manual execution was supplied.

The **post-merge main push** [secret scan 48637037495](https://github.com/lynxrio/lynxr/actions/runs/48637037495) failed with two historical `generic-api-key` findings outside #10: `home.js` at commit `2da81ea1` (browser GIPHY key declaration) and `tools/waitlist_probe.py` at `ccdf7558` (explicit public Supabase publishable key). This is an actual scanner failure, not workflow-permission or fork-approval blockage. Values were neither copied into reports nor modified. Maintainers should classify the browser GIPHY credential and its restrictions and handle public-key false-positive policy explicitly. No scan suppression or automatic retry was used to mask this result.

## Integration plan

1. Keep the evaluation release receipt separate from new format research.
2. Publish a same-repository `codex/mobile-app` consolidation PR, preserving the original #17 review and all mobile commits. Verify fresh local and upstream tests. Its code includes deployable backend scaffolding but **none is applied**; do not merge it as a shortcut to internal use.
3. Publish the new `codex/historical-format-intelligence` private research UI/ranking PR based on updated main. No dataset, proprietary footage, credential or production hook is included.
4. Publish the small `codex/format-intelligence-mobile` bridge PR against `codex/mobile-app`. It consumes only owned manual preparations in the approved simulator build and reuses Studio storage; it does not introduce another creator-row writer.
5. Retain historical PRs as review references until owners choose to close superseded entries. These new draft PRs are not production release approval. Commercial catalog rights, staging authorization, provider cost approval, physical acceptance and prospective validation remain separate gates.
