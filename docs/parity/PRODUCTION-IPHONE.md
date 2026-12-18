# Production iPhone transition

This development binary uses the same production Supabase project configuration published by lynxr.io. The public client configuration is obtained at build time, validated against Auth health, and checked inside the final Hermes bundle. No service-role credential is bundled. Build configuration remains explicit; the code repository contains no personal recovery identity or credentials.

Build 10 was signed with the existing Personal Team, preserving application identity, Keychain access and all app data. Its signature verifies strictly, the production endpoint is present, and the prior LAN endpoint is absent. It was installed in place and launched successfully. A fresh Studio-only copy after installation matches all 25 pre-switch files exactly. The protected original backup was not modified.

## Separate Auth and local ownership

Supabase's default auth storage key is project-host scoped. The production client leaves the encrypted development session under its original key; it does not send a development token to production or clear the old session. The user enters their production password privately on the phone with screen sharing off.

Existing recordings belong to a development fixture ID. Production sign-in uses a different account. Recovery is available only when explicitly configured for an intended email and previous owner. Before and after the native copy, getUser verifies the current identity with production Auth, including confirmed email and the expected active user ID. A cached session email alone never authorizes recovery.

The native operation requires the active owner, no active capture/export, valid source manifests, sufficient free space, and no symbolic links. It refuses an existing target owner folder unless it contains this operation's completed receipt. It copies the entire old owner folder to staging, checks every source/copy byte, updates only owner metadata in copied JSON, writes a local recovery receipt, then atomically renames into the absent destination. The original tree is never modified. Repeated recovery is idempotent. No recording, project, recovery metadata or media is uploaded.

## Verification

- TypeScript check and 72 tests pass, including intended/confirmed identity, account changes, and refusal before native copy.
- Eight native Studio tests pass, including byte preservation, idempotence, destination conflict, account mismatch, links/damaged manifests, existing trim/export/restart behavior and handoff.
- Shared/parity tests, existing web showcase/link regressions and real isolated backend compatibility/Auth/RLS/CAS flow pass.
- Signed physical build 10 and pre/post installation Studio hashes verified. Private production sign-in and in-app recovery acceptance are pending user completion; do not infer them from installation.

No production migration, direct database write, web deployment, merge or store submission was performed. Auth sign-in uses its normal service behavior. This does not add the undeployed mobile generation backend or resolve the other gaps listed in MATRIX.md.
