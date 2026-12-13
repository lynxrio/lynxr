# Verification and remaining release gates — 2026-12-12

## Implemented changes

The foundation draft (#27, stacked on #26) establishes the web-authoritative engineering rule, deployed/main/native parity matrix, shared product contracts/types/flags/design tokens, PR assessment requirement, and CI gates. A second native draft implements owner-scoped cloud brand create/edit, completed script editing, account display-name editing, and server-reported plan/usage. Cloud edits preserve unknown fields, original script/provenance/timing, and local recording snapshots. Revision conflicts retain the draft. Reload does not rebase a stale draft silently.

No WebView, production deployment, database migration, TestFlight submission or PR merge was performed. The native draft is stacked on the foundation; neither is deployed web behavior.

## Executed evidence

| Layer | Result | Limits |
|---|---|---|
| Shared contracts and parity checks | 14 passing Node tests; negative checks reject route/state/flag/token/RPC/assessment drift | Source inventory and review receipts do not prove semantic or visual completeness |
| Existing web regressions | Showcase and link-shape suites pass; creator.js syntax and cache-bust stamp checks pass | No authenticated production mutation or payment/provider execution |
| Native TypeScript | Typecheck and 69 tests pass, including SDK transport, owner switching, stale/concurrent saves, duplicate insertion and malformed entitlements | Unit fixtures are synthetic |
| Real isolated backend | Read-only catalog/RLS/RPC probe passes; real SDK → local Auth → owner RLS → brand/script/profile CAS → entitlement flow passes; foreign reads/writes and stale writes rejected | Disposable fixture accounts on the named localhost backend only; no production database changed |
| Native Swift | 5 Studio tests pass on an iOS simulator: trim/reorder/caption/export/restart, owner/storage/path conflicts, interrupted/damaged capture, cancellation/retained output and handoff | Synthetic media fixtures; no claim of a new physical camera take or external publication |
| Native compiler | Signed Release build succeeds with original application identifier and Personal Team; signature verifies strictly | No store release validation |
| Physical installation | Final build 9 installed in place after build 8 and launched successfully; all 25 original Studio files remain byte-for-byte identical after launch | Device Hub visibly showed the library and retained Studio project. User confirmed both existing projects/recordings appear and play, and Settings → Brands/Plan work |
| Physical UI automation | A read-only cloud/Studio smoke test and target setup helper are included | Test runner could not be provisioned: Xcode CLI reported no accounts/profile for its separate runner identity. It did not run; this is not a passing UI-test result |

## Physical signing diagnosis

The old development provisioning profile had expired on December 8. The original signing certificate remains valid through December 1, 2027. The app uses `io.lynxr.mobile.dev.mission012` with team `W5K3ANY4MW`; both were preserved. The fresh original-team profile was created December 12 and expires December 19, 2026 at 3:10:54 p.m. Eastern. It contains the physical device and original certificate. The app's application identifier and signing entitlements are unchanged.

The newly signed-in Apple Account initially exposed a different Personal Team. After Xcode profile refresh and explicit physical-device registration, Apple issued the original-team profile. No expired agreement or incomplete-authentication prompt was returned during that successful issuance. This proves original-team provisioning worked at that point; it does not prove which account owns the historical team. Later, CLI account metadata again contained zero active account records while cached team records remained. A cached team is not evidence of active authentication. That limits renewal of the separate UI runner but does not invalidate the freshly signed main app.

The first launch of the replacement app was rejected for developer signature/trust. After the user trusted the original signer on the phone, devicectl successfully launched it and Device Hub visibly showed the library with the saved session. This failure happened before backend use. The restored development app points to the existing isolated LAN test backend, preserving its development setup; no production backend outage was established. LAN backend access still depends on this Mac and network.

The original protected backup was never modified. Separate before/after copies were written under a new private diagnostics directory. No auth/session container, credentials, recording contents, device identifiers or private signing material are committed. The installed data-container identity was preserved after the first over-install.

## Exact remaining gaps

- **P0:** Deployed web still uses unversioned full-row upserts. Native CAS prevents its own stale overwrites, but a later stale web save may overwrite native changes. All writers need a reviewed atomic update protocol before global concurrency safety can be claimed.
- **P0:** Web generation queues and the undeployed mobile RPC queue differ. Generation remains disabled in this internal build; worker/rights/allowance/billing convergence needs a separately verified shared submission contract.
- **P0:** Web immediate account deletion and the native manual deletion request are different. No destructive deletion contract was silently switched on.
- **P1:** Native signup/invitation/confirmation, OAuth/recovery, goal/social onboarding, brand deletion, script trash/recovery, autosave/offline cloud drafts and revert remain missing or partial.
- **P1:** Native commerce/billing management, social profile verification/post tracking and connected-account insights need policy/provider/service verification. Flags are not evidence of working services.
- **P2/service gated:** Historical research (#21), private bridge (#22), Live Trend V2 (#23) and trend prompt integration (#25) remain unmerged. No stable authorized serving API exists in deployed main; authored examples are disclosed, not live results.
- **Native media acceptance:** Existing recordings are preserved. New physical capture/retake/teleprompter/trim/reorder/export, denied permissions, Photos/share handoff and external playback still require a physical acceptance pass. Personal Team build remains paste-only; it does not add the App Group share extension.
- **Governance:** A repository administrator must merge the reviewed drafts and make parity CI/reviews required. Current token lacks admin permission. CI will never automatically deploy mobile from a web commit.
- **Production compatibility:** Checked against deployed source bytes and an isolated backend built from repository SQL. No authenticated production end-to-end service, provider, billing or remote-schema compatibility claim is made.

See MATRIX.md for per-feature status, source references and priorities.

## Final physical receipt

Lynxr 1.0.3/build 9 successfully installed in place and launched on the physical iPhone with the same bundle ID, original team and fresh profile. All 25 original Studio files match byte-for-byte after launch, with no missing, extra or changed files. The original backup remains untouched. The user confirmed that both existing projects and recordings appear and play, and Settings → Brands and Plan work. Device Hub also visibly showed a retained Studio project with 3/3 shots ready. No passing physical UI automation or new camera recording is claimed.

## Subsequent Google and recovery parity draft

Draft #30 adds shared Google/recovery policy to both web and native. Native build 11 compiled, passed strict same-team signature verification, installed in place and launched on the physical iPhone; all 25 Studio files remain byte-identical. The absolute container path rotated normally during the update, so preservation is established by current-container file hashes rather than a stable path. No absolute container references exist in stored Studio JSON. Typecheck, 82 native tests, 20 shared/parity tests, web regressions and real isolated SMTP recovery all pass; source commit 4b9a5fee has green CI. The missing production native callback was subsequently approved and saved; the user confirmed a fresh Google attempt returned to Lynxr and signed in. The user reported local recovery could not complete and accepted leaving that gap unresolved; the exact error is unknown. Original local files remain retained. Cloud-table and new-account playback acceptance are unverified. See AUTH.md for the exact configuration gate and evidence limits. Earlier missing OAuth/recovery statements describe the earlier baseline.

## Creator platform revamp continuation (December 12–13, 2026)

The physical device remains on the previously verified build 11; Google returned to Lynxr and signed in, as confirmed by the user. Original Studio files remain preserved; attempted old-owner recovery was unsuccessful and the user accepted leaving it unresolved. The new creator P0 UI/recording work is isolated and has not been installed on the phone. Its browser, Simulator, media and remaining release evidence are tracked separately in [creator revamp verification](../revamp/VERIFICATION.md).
