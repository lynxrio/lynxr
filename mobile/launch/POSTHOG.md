# Optional mobile usage analytics

Prepared on `codex/mobile-posthog`, stacked on Mission 016 TikTok handoff PR #8.
**Disabled: no project, token, account or ingestion host has been configured.**
No PostHog account was created, no real ingestion was attempted, and no service
spending, production writes, deployment or phone installation occurred.

## Enable later

1. The founders create a Lynxr-owned PostHog project and choose US or EU hosting.
   Review retention, access, privacy-policy disclosure and distribution privacy
   declarations before enabling it for users. This PR does not change the website
   privacy policy or App Store declarations.
2. Configure the following public build variables outside Git:

   ```text
   EXPO_PUBLIC_POSTHOG_ENABLED=1
   EXPO_PUBLIC_POSTHOG_PROJECT_KEY=<public project ingestion token>
   EXPO_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
   ```

   EU: `https://eu.i.posthog.com`. Only these exact HTTPS ingestion origins are
   accepted. Self-hosted/proxy origins require a reviewed allowlist change. Never
   use personal/admin API keys, passwords or signing credentials. Expo embeds
   public variables in the bundle; these values are not server secrets.
3. Rebuild a configured release app. Development and `EXPO_PUBLIC_LOCAL_TEST=1`
   builds remain hard-disabled even if a project token is present. Missing/invalid
   configuration is disabled, not an automatic fallback to another host/project.
4. Sign in, then opt in under **Account → Usage analytics**. Each local account
   starts off. Verify event payloads in the new project using an approved test
   account; no real project delivery or dashboard has been verified here.

The SDK is required/constructed only after valid configuration, a signed-in owner
and saved opt-in. The installed dependency is pinned to `posthog-react-native`
5.1.0; no native replay plugin or PostHog provider wraps the app. Source references:
[React Native SDK](https://posthog.com/docs/libraries/react-native) and
[SDK 5 migration](https://posthog.com/docs/libraries/react-native/migration).
SDK upgrades must rerun the real-SDK/mocked-transport contract test: capture
protocols and event-hook behavior can change.

## Scope and event semantics

| Manual event | Fixed properties | Meaning / limit |
| --- | --- | --- |
| `mobile_screen_viewed` | `screen`: library/create/formats/projects/script/studio/settings | Static route category; no path, route parameters, title or account ID. Sign-in is not tracked. |
| `mobile_generation_acknowledged` | `kind`: original/brand | Existing queue submit RPC acknowledged, including recovery/replay; not unique jobs or successful generation. |
| `mobile_studio_stage_viewed` | `stage`: shots/edit/export | A loaded Studio stage became visible; revisits can repeat. |
| `mobile_recording_saved` | none | Native camera emitted saved; not camera/audio-quality acceptance. |
| `mobile_export_completed` | none | Native export operation returned successfully; not publication. |
| `mobile_handoff_result` | `destination`: instagram/tiktok/other; `method`: system_share/photos; `outcome`: saved/shared/cancelled/failed | Intended destination and actual OS handoff result. `shared` does not prove posting or even that the selected app received it. |

No email, auth UUID, creator/post/project/export IDs, scripts, brand names, captions,
URLs, clipboard contents, file paths, recordings or raw error details are event
properties. Events are rebuilt from fixed allowlists at the app boundary and again
in the SDK hook. SDK-added device/screen metadata and person traits are removed.
The SDK supplies random in-memory anonymous identity/session IDs and timestamps in
its protocol envelope; these are distinct from app-account identifiers. There is
no `identify`, alias, groups or person profile. IDs/queues are not retained across
app launches. This supports session funnels, **not cross-launch retention or
unique-creator counts**. Analytics delivery is best effort and can lose events;
do not use it for billing, allowances or authoritative generation/publication counts.

Automatic touch/screen/content capture, lifecycle/deep-link capture, error capture,
session replay, surveys, remote flags and geolocation enrichment are off. A
transport allowlist permits only POST to the selected region's
`/i/v1/analytics/events`; remote-config/replay/log/AI/flag endpoints are blocked
locally. Redirects and credentials are disabled. GeoIP is disabled in event
properties, but a future ingestion server still receives ordinary network metadata
such as the connecting IP; this is not a claim of anonymity from the processor.

## Consent and account lifecycle

Consent is a versioned, per-owner local AsyncStorage preference; the local owner
key never enters an analytics payload. It does not write `lynxr_creators.data` or
change the Supabase request allowlist. There is no cross-device consent sync.
Session owner changes synchronously close the old sink before async preference
loading. Late old-account callbacks are discarded even when the next account
has opted in. Preferences load only after pending writes settle. Concurrent
changes are serialized so late opt-in cannot overwrite a newer opt-out.

Opt-out immediately closes transport and aborts in-flight requests before SDK
shutdown. Pending queues are memory-only and cannot flush on sign-out or under
another owner. Requests already received by the server cannot be withdrawn by
aborting; opt-out is not deletion of previously ingested events. Project-side
deletion/retention is a separate owner process. No stable creator-to-analytics
identity mapping is retained in this implementation.

Unreadable consent stays off. A failed preference write leaves analytics off for
that session and shows a retry message; an earlier saved preference may remain
on disk if the device cannot persist the change. SDK failure is isolated from
recording, sharing, generation and authentication.

## Verification

- `npm ci && npm run typecheck && npm test` in `mobile/`.
- Tests use fabricated events and mocked preferences/native environment/fetch.
  The installed SDK itself runs against a process-local fake transport. No live
  analytics, Supabase creator records or paid providers are used by these tests.
- Controller tests cover configuration, consent persistence/failures/races,
  sign-out/account switching and stale callbacks; payload and transport tests
  cover content stripping, static routes, prohibited endpoints, SDK defaults and
  shutdown behavior.
- Simulator UI acceptance checks disabled/off settings and cold session recovery;
  account A → B → A regression uses existing artificial local accounts without
  changing local media. Detailed results are recorded below after execution.
- Android native builds/device analytics have not been verified in this increment.
- Physical analytics verification, actual region ingestion and PostHog dashboard
  verification remain pending. Existing physical recordings are untouched.

## Results — 2026-12-08

- TypeScript: pass. Offline mobile suite: **63/63**, including the installed SDK
  against mocked React Native/fetch; no live analytics delivery.
- Release iOS simulator build: pass. `PostHog01.xcresult` account A → B → A
  isolation: **1/1**; `PostHog02.xcresult` disabled/off switch and authenticated
  cold restart: **1/1**. An initial UI run caught missing explicit disabled
  accessibility state on the switch; corrected and the affected test rerun.
- Existing offline repository tests: **30/30**. Stamp check: **157 pages pass**;
  no web assets changed. Condensed React review: unconditional hooks, primitive
  effect dependencies, SDK deferred until consent, labelled native switch with
  explicit disabled/checked state, no additional rendering/data dependencies.
- `npm audit`: inherited **1 moderate / 3 high / 1 critical** findings remain;
  no PostHog advisory reported. Expo/fingerprint/minimatch/cross-spawn/terser
  remediation remains a separate distribution dependency task.
- Main was fetched; the preserved mobile stack remains nine upstream web/UGC
  commits behind it. This focused branch is based on PR #8, without rebasing or
  touching concurrent branding/landing work. Keep the PR draft.

Simulator artifact (ignored):
`mobile/.build/visual-device/Build/Products/Release-iphonesimulator/Lynxr.app`.
Private logs/results: `mobile/.build/posthog-private`, `PostHog01.xcresult`,
`PostHog02.xcresult`. No physical phone installation or physical acceptance was
attempted. No PostHog project or account credentials exist in this change.
