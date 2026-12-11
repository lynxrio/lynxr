# Mission 014 — November desktop identity on native iPhone

The final target is the **active November light creator theme**, confirmed by the
owner. The obsolete dark root palette is not a native theme option. This mobile-only
change is stacked on Mission 013 native parity (`7560dab`), retaining upstream
#17 → Studio #1 → Format #2 → native parity #4. No website, worker, RPC, production
policy or database is changed.

## Actual source and reproducible evidence

`app.css`'s late `html:not([data-look="v1"])` block supersedes its old dark root.
`theme.js` and `creator.js:applyTheme()` force light. The signed-in creator surface
is `#d9dbe7`; the signed-out landing's night treatment is a different context.
The capture harness uses the current signed-in renderer at 390 × 844, without
`data-look` or theme overrides. See `rendered-desktop-tokens.json`: computed CSS
variables, component geometry, colors, fonts, shadows and a stylesheet SHA-256.
The token test fails if that stylesheet changes without re-capture.

A credential-free read of the public production stylesheet returned HTTP 403;
no authenticated retry, private creator account access or restriction bypass was
attempted. `public-stylesheet-provenance.json` records that boundary. The reference
is the updated repository's actual active November renderer, consistent with the
owner-confirmed production theme; it is not a claim of pixel-verified authenticated
production data. `LOGO-HANDOFF.md` is absent from the checkout/history. Existing
`BRAND.md` and approved repository logo/icon artwork are retained.

| Active source | Native use |
|---|---|
| Page `#d9dbe7`, surface `#fefdff`, secondary surface `#f4f3f7` | App, forms/cards, grouped controls |
| Text `#14122b`, secondary `#4a4566`, muted `#5c5875` | UI/body/status hierarchy |
| Lines `#14122b14` / `#14122b33`, field edge `#8e8c99` | Hairlines, composer, inputs |
| Focus `#5a2fd6` | Focus/selection; no invented accent family |
| Fill `#14122b`, on-fill `#ffffff` | Composer arrow and selected segments |
| Action `#ff9f2e`, on-action `#fefdff` | Primary buttons; inherited contrast exception below |
| Disabled `#ebe9ef` / `#77738a` | Explicit unavailable/busy action state |
| 28px containers, 22px library cards, 18px fields, pill controls | Actual rendered radii with native touch targets |
| Solid surfaces, no backdrop blur, two soft shadow layers | Native flat panels and cards; no glass variant |

Albert Sans UI and IBM Plex Mono data/time readouts are bundled through
`expo-font`, now a pinned direct dependency. TTF containers were decompressed from
the repository's approved WOFF2 files. Outlines/names/license text remain intact;
mobile notice files normalize whitespace/line endings. See the adjacent font
OFL notices and `../../assets/fonts/provenance.json`. No font network requests.
The original Latin subset remains; missing glyphs may use OS fallback.

## Workspace and functional boundaries

- Replaces the generic dashboard with a compact page-name pill, native floating
  drawer, brand-first Library, By brand / All videos / Original scripts, status,
  search and bottom link composer. The actual desktop places brands in Library;
  native drawer shortcuts make them reachable on iPhone.
- Matches desktop's automatic All videos default for owners without brands, so
  saved original scripts are not hidden behind a false empty brand view. Empty
  brands, archived-brand scripts and repeated-source grouping are preserved.
- Group headers sit on the page; source/script rows use white 22px cards with
  hairlines and soft shadows. Library tabs and composer use the desktop's ink
  fill, while ordinary primary actions use orange. Header/drawer use the approved
  mark and typography, with 44pt or larger interactive targets.
- Composer URL validation pre-fills the existing review flow and owned brand.
  No automatic submission or pre-checked rights/provider consent. It retains
  idempotent recovery, allowances and server-owned queue semantics.
- Detail keeps saved casing, silent/spoken sections, source links and supplied
  timing (mono), and opens the existing owner-scoped Studio project. Source
  links are validated and opened only on a user tap; no media prefetch.
- Studio editing changes the local project/shot snapshot. Shared web script or
  brand editing is unavailable until a separately reviewed field-level writer
  handles web concurrency/RLS. There is no second `lynxr_creators.data` writer.
- Settings, sign-out and format browsing keep existing contracts. Build/environment
  detail remains in optional App information. Ordinary navigation has no test
  banners; example content and disconnected generation remain honestly labelled.
- Shot list, prompter, caption/trim fields, retakes, projects and export controls
  use the same light system. Opaque recorder panels keep dark text readable over
  camera imagery; safe-area insets replace fixed top spacing. Native capture,
  storage, ownership and export implementations are unchanged.

Native text rows do not download source media/thumbnails to imitate desktop video
tiles. Desktop and native references use different existing disposable fixtures;
they demonstrate actual renderers, not the same customer account. The desktop
preview has sparse source-only states; its error renderer is shown rather than a
manufactured successful extraction. The native Original scripts tab currently
projects unbranded jobs, not a separate original-source view inside brand rewrites.
These distinctions and safe shared editing remain functional parity limitations.

## Visual and testing procedure

`VISUAL_COMPARISON.md` pairs actual desktop and native screenshots at 390 × 844
logical viewport. Native originals are 1170 × 2532 pixels and retain iOS safe-area
chrome. Prior light-dashboard screenshots remain in `../../design/screenshots/`
and `../mission013/screenshots/`; they are historical before evidence, not the
new source. Only disposable example accounts appear in committed screenshots.
Physical camera/media screenshots and backups remain private.

Serve the repository on loopback **8814** and run `tools/capture_desktop.cjs` with
an isolated Playwright 1.58.2 installation through `NODE_PATH` (optional
`PLAYWRIGHT_EXECUTABLE_PATH`). It blocks every non-loopback request, uses the
built-in `?obtest=1&view=home` fake-server preview and removes only its preview
switcher. The audit records captures, computed tokens and blocked origins.
No theme override or production session is used.

For native setup, follow `../INTERNAL_TESTING.md`; copy the authored target with
`node tools/add_device_ui_tests.js`, use the existing Release/local config wrapper
and ad-hoc simulator signing. Boot the disposable simulator before granting its
camera/microphone TCC permissions with `simctl privacy`; this exposes the honest
unavailable-hardware recorder state, not real capture. The test uses Not Now for
the OS password-save sheet and waits for hittable controls after dismissal. It
never approves XCTest authentication or bypasses passcodes.

## Contrast, rebranding and remaining gates

Normal body/secondary/muted/error text meets 4.5:1 on the active page/cards; composer
and selected ink pills pass. **White on the desktop's orange action is about
2.02:1**, below WCAG AA. The active CSS explicitly records that accepted design
exception. Native matches it per the final design instruction; tests detect the
exception and do not describe it as an accessibility pass. Full VoiceOver, large
text, visible-software-keyboard overlap and physical camera-scene contrast still
require observed device checks. See `VERIFICATION.md` for exact evidence.

Rebranding remains centralized: replace `src/branding.ts`, display name in
`app.json` / `app.config.js`, and approved `assets/` artwork; update this single
active token module if the desktop identity changes. Keep bundle ID, Keychain,
App Group and project-storage identity for a visual-only rebrand. Preserve the
font licenses. No merge, deployment, enrollment or App Store submission is included.
