# Physical-only Creator Studio acceptance

**Camera/microphone prerequisite (Mission 015):** stop Device Hub screen sharing
before testing either sensor on a physical iPhone (**More → Stop Screen Sharing**;
confirm the canvas returns to **View Screen**). Apple documents that remote
interaction can record empty video and silence. A valid MOV/audio track alone is
not acceptance. Record directly on the phone or run XCTest without Device Hub
interaction, then inspect the retained originals. Do not re-enable screen sharing
until recording has stopped. See [Mission 015](../../launch/mission015/ACCEPTANCE.md).


These are acceptance tests, not new app features. `DeviceStudioTests.swift`
requires a physical iPhone and deliberately skips a simulator. It uses the
existing synthetic **script** but creates actual camera takes. It does not inject
video fixtures or call an extraction/model provider. Real camera screenshots and
media must stay private in ignored local output; do not commit them to a public PR.

The signed app/runner execute on the physical iPhone after founder profile trust.
**Physical Auth/cold recovery, camera/retake/export/in-app preview and A→B→A
account-isolation cases have passed, as has saved-edit/interrupted-take recovery
with a new export.** First-run local-network permission required
a sign-in retry. Serial test entry is checked before keyboard submit; ambiguous
iOS permission elements use a restricted first-match query. Actual device tests
found and corrected an unreachable recorder exit and incorrect Projects back
navigation. See the acceptance report for individual outcomes; one passed case
does not make a mixed-result suite pass. Xcode pauses whenever the phone locks. The current
Personal Team profiles omit App Groups; the installed app is the existing
paste-only development variant, so this suite cannot establish incoming-share
acceptance. Do not weaken entitlement validation to install the full variant.

Use the isolated backend/accounts in `mobile/launch/INTERNAL_TESTING.md` and the
source/build scope in `mobile/launch/mission012/ACCEPTANCE.md`. Keep production
credentials and real creators out of this environment. The optional
`python3 mobile/tools/studio_seed.py` seeds only the existing labelled script in
the named disposable database; do not pass a simulator ID or inject test clips.

From `mobile/`, after a fresh native prebuild with temporary bundle ID
`io.lynxr.mobile.dev.mission012` and the existing paste-only Personal Team flag:

```sh
node tools/add_device_ui_tests.js
```

In Xcode, select the same free Personal Team for app and test runner. Build
scheme `DeviceAcceptance`, configuration Release, against the connected iPhone,
using the local environment wrapper with `--device-host <Mac-private-LAN-IPv4>`.
CLI equivalent uses `xcodebuild build-for-testing` with `-allowProvisioningUpdates`,
the concrete device destination and `DEVELOPMENT_TEAM=<your-Personal-Team-ID>`.
Use `-hideShellScriptEnvironment`; never paste keys into logs or shell arguments.
The wrapper supplies only local public app configuration, not worker credentials.

After the founder trusts the development profile and confirms a nonprivate scene,
run `test-without-building` with a fresh result bundle. Run only
`DeviceAcceptanceTests/DeviceStudioTests/test01PhysicalAuthenticationAndColdRecovery`
first. The second test will actually record four takes (three beats plus
one retake), adjust prompter controls, cold-reopen and export. Keep the phone
unlocked, with front/rear views suitable for a local camera test; permission
handling is restricted to the requested camera/mic/network prompts. No Apple
agreements, password prompts or unrelated permissions are automatically accepted.

The third case switches A→B→A and checks library/project isolation with retained
media. The fourth continues from the camera case: trim a clip, add a manual
caption, reorder, background during real recording, reopen and export again.
Do not run the fourth case against unrelated local projects or before the camera
case establishes three selected playable takes. All cases use only the two
dedicated disposable accounts and the labelled Studio project.
The fourth case expects the initial Beat 1→Beat 2→Beat 3 ordering and original
labelled caption. It is a phase of a retained-media acceptance protocol, not an
idempotent CI test. Do not reset or erase footage to make it rerun. The fifth case
continues from its saved trim/caption/order and interrupted take, checking cold
recovery and another export without any additional recording. The actual fourth
attempt failed an overly specific status-message assertion; its saved media and
edits were inspected, and the fifth case passed. Its corrected message guard has
compiled but the entire fourth case has not been rerun from initial conditions.

For a fresh password-Auth claim, start case 01 signed out. If already signed in,
its helper tests restored-session/cold recovery only; `PhysicalAuth04` did
actually enter the password and complete sign-in.

Passing UI cases still require inspection of retained originals, export recipes,
actual audio and external playback. Lock/forced-termination recovery, long-text
prompter scrolling, real storage pressure and account switching during active
capture/export remain separate protocol steps. Do not convert build success or
a pending test into a physical-behavior claim.
