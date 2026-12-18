# Lynxr engineering rules

The web application is Lynxr's product source of truth. Changes to supported web functionality must be reflected in native iOS, or carry an explicit, reviewed mobile gap with an owner, release gate, and follow-up. This applies to routes, behavior, APIs, authorization, entitlements, feature flags, and design tokens.

- Read docs/parity/ARCHITECTURE.md and docs/parity/MATRIX.md before product work.
- Every relevant web PR needs docs/parity/assessments/<name>.json and the Mobile impact section in the PR template. Run node tools/parity/check.cjs --base <base-sha> and its regression tests.
- Distinguish deployed behavior, checked-in code, unmerged PRs, fixtures, and measured runtime evidence. A flag or visible button does not prove its service works.
- Reuse shared/product.js and its declarations; propose shared-contract changes in docs/parity/ARCHITECTURE.md before implementing them.
- Authorization remains server enforced. Use owner-scoped contracts, check account identity before and after async work, and reject conflicts rather than overwrite cloud edits.
- Recording, camera, teleprompter, media editing, and export stay native. Never substitute a WebView for native parity. Studio files are local-only unless a separately approved sync contract is implemented.
- Preserve source provenance, missing conditions, and conflicting findings. Never label simulated, inferred, or predicted evidence as measured.
- Never log or persist credentials. Do not copy auth/session containers into diagnostics.
- Preserve an installed iPhone's bundle ID, signing team, Keychain namespace, and local Studio files. Back up and hash Studio files before an update. Never uninstall to repair signing; stop on an identity conflict.
- No production database changes, merges, deployment, TestFlight, or store submissions without explicit approval. Web commits never automatically ship native binaries.
- Before committing, run the shared/web regression tests, mobile typecheck/tests, parity checker, and applicable backend compatibility tests. Report native compiler/device evidence separately.
