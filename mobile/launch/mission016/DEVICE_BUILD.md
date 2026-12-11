# Local iPhone build and signing

No App Store, TestFlight, paid enrollment or production backend is required for
this acceptance path. Preserve `io.lynxr.mobile.dev.mission012` and the existing
free Personal Team. The canonical future distribution identifier remains a
separate release decision; do not change this installed app's identity to make
signing succeed.

## Actual signing result, 2026-12-08

The same-bundle automatic development build failed with Xcode exit 65:
`No Accounts: Add a new account in Accounts settings.` and no matching valid iOS
App Development profile. The prior embedded profile expires December 8 at
17:24:13 UTC. No account credentials were read, entered or modified. No paid team
was selected. The device is unavailable and the owner cannot connect it now.

The separate **unsigned** arm64 compile passed (build 7, bundle unchanged,
Photos-add usage description present). It is a compiler check only; it cannot be
installed as a working iPhone build. Do not label it signed or device-tested.
Simulator signing is ad-hoc and the simulator app remains runnable.

## Resume safely

1. Founder signs into Xcode → Settings → Accounts with their own free Apple
   Account, privately. Select the same original Personal Team. If Xcode asks for
   agreements, founder must review and accept them personally. Do not enroll in a
   paid program or use a different team/bundle as a workaround.
2. Connect and unlock the existing phone; confirm trust/Developer Mode directly.
   Stop Device Hub screen sharing before any camera/microphone test.
3. Copy **only** `Library/Application Support/LynxrStudio` from this bundle to an
   ignored private backup; never copy the auth/session container. Hash every
   existing file, confirm no active recording, and retain the prior protected
   baselines. New takes may exist since the last backup; preserve them too.
4. Open `mobile/ios/Lynxr.xcworkspace`, choose Lynxr, development signing,
   automatic provisioning and the existing Personal Team. Keep the bundle ID.
   Use the existing `mobile/tools/local_env.py --device-host <Mac-private-LAN-IP>`
   wrapper when rebuilding to target the isolated local backend; never production.
   Re-run prebuild only according to INTERNAL_TESTING.md so Personal Team paste
   fallback and bundle overrides are preserved.
5. Build Release for the connected phone (build 7). Verify the app's signature,
   profile validity, bundle ID, Photos-add usage string and local-only endpoint.
   Install **over** the current app. Never uninstall. Hash all Studio files again
   and require byte-for-byte preservation before a new recording or edit.
6. Execute HANDOFF_TESTING.md using approved nonprivate footage and disposable
   social accounts. No publication is authorized by a share-sheet success.

Apple's [account overview](https://developer.apple.com/help/account/basics/about-your-developer-account)
explains free Personal Team on-device testing versus program distribution. Signing
setup and an actual device remain dependencies; documentation is not installation
evidence.
