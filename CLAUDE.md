# Lynxr

Format-intelligence platform for Lynx Media Group (a short-form video agency).
A static site on GitHub Pages backed by a Python data pipeline.

**→ Read `HANDOFF.md` first.** It holds the current state of work in progress,
what is blocked and on what, and the exact commands to continue. `README.md`
covers architecture, the pipeline, and the security model.

**Brand:** `BRAND.md` is the brand story: the guy, what the name means, the constellation metaphor, copy lines and guardrails. Read it before writing copy or touching the logo.

## Orientation

Three separate front-ends share one stylesheet. Know which one you are in —
`app.css` is global, so a change made for one page lands on all three.

| Path | What it is |
|---|---|
| `index.html` / `home.js` | **Public landing page, and the creator app's home.** Creators sign in or create an account here and land in the creator app on the same URL (`creator.js`). |
| `creatorsonly/` | **Retired 2026-09-15.** A stub whose `forward.js` sends every visit to `/` with the query and #fragment intact, so old invite, confirmation and reset links still work. |
| `agencyonly/` + `app.js` | **Agency app.** Staff only: database, brief builder, client folders. |
| `privacy/` | The privacy policy. Linked from all three; the creator app fetches it into a modal. |
| `app.css` | **Every page.** One file. |
| `pipeline/` | Scrape → tag → merge → upsert to Supabase, plus transcription and multimodal retagging |
| `.github/workflows/adaptations.yml` | **Writes creator scripts on GitHub's runners** — not on anyone's Mac |
| `supabase/*.sql` | Tables, RLS, and the one-off migrations. `schema.sql` is the whole thing; the others are standalone pieces |
| `output/` `data/` `.env` | Master CSV, raw scrapes, secrets *(all gitignored)* |

Sign-in is **email + password** via Supabase Auth (project
`esakjfogplfszievvabi`). The publishable key is public by design — this repo is
public — and is safe only because row-level security grants access to
signed-in users and nothing to anonymous ones. The video database (**9,028
rows**, verified 2026-08-20) lives in `lynxr_videos`: signed-in staff read it,
only the pipeline (service-role key) writes it. The old encrypted `data.enc`
blob is retired.

**Creators and staff share one auth pool**, so "any authenticated user" would
expose everything. Agency tables are gated on `is_staff()`; a creator owns
exactly one row in `lynxr_creators`, keyed on `auth.uid()`. This is enforced in
the database, not the interface — verified live, see HANDOFF.md.

## Rules that matter

- **Never commit** `data.json`, `output/`, `.env`, or any secret value —
  including seeds in `supabase/schema.sql`; the repo is public. Plaintext
  was committed early in this project and had to be purged from git history.
- **Use `./venv/bin/python -m pip`**, not `./venv/bin/pip` — the shebang is
  stale after a folder rename.
- **Strict CSP**: `style-src 'self'` with no `'unsafe-inline'`. Inline
  `style="..."` attributes are silently discarded; set styles via CSSOM
  (`el.style.x = y`). This once shipped invisible bar charts, so verify
  **painted pixels**, not DOM state.
- **No `confirm()`** — browsers suppress repeat dialogs and it returns false
  instantly. Destructive actions use a two-click armed button.
- **Tag one video per API request.** A batched design once asked for an array
  of N results; the model returned a valid 1-element array and stopped,
  silently tagging ~45% of rows. Coverage is now verified and errors below 95%.
- Clients sync through Supabase (`lynxr_clients`), cached in browser
  localStorage; briefs live inside those client records, not the repo.
- **Bump the `?v=YYYYMMDDx` stamp on every css/js change**, on EVERY
  cache-stamped page — or browsers serve stale files. Do not work from a list
  written here: this file said "all twelve" and named twelve pages until
  2026-08-28, by which point there were seventeen, so a change that obeyed the
  list left five pages serving stale assets. **`./venv/bin/python
  tools/check_stamp.py` is the authority** — it finds every stamped page
  itself, requires one stamp value site-wide, and prints the one-liner that
  bumps them all. Run it after any css/js change; `ok` is the gate.
  The HTML documents are not stamped, so markup changes need a hard reload.
- **Lowercase is the house style, and it lives in CSS** (`body, button, select
  { text-transform: lowercase }` plus a content exclusion list near the end of
  app.css). Do NOT lowercase source strings: `text-transform` changes only what
  is drawn, so copy-to-clipboard still yields the creator's real casing. Wrap
  the registered company name in `.entity` to opt it back out.
- **Never put `${...}` in a plain `.html` file.** It is JS template syntax and
  renders as literal text on the page.
- **A waitlist CSV never goes inside the repo.** One `git add -A` would publish
  every address. Export to `~/Desktop` or outside the project.
- **main moves daily.** The UGC answer agent is a Claude Code cloud routine on the owner's
  subscription (no API key; instructions in tools/ugc_agent/ROUTINE.md). It commits to main
  (or claude/ugc-<date> plus a PR) once a day — the one approved exception to manual git.
  Pull before you commit, never edit between UGC AGENT markers, and leave
  tools/ugc_agent/articles/ to the routine (withdraw through the "ugc articles" workflow).

## Two agents: plan on Opus, execute on Sonnet

**SUPERSEDED (owner, 2026-12-08: "get rid of the planner and just work with opus 5.5 now").** Work directly in the
main session on Opus 5.5: no `planner` / `executor` round-trip. Everything else here still binds: say what you
are about to change before live-site work and wait for the owner's go-ahead where the rules ask for one, and keep
plans or notes outside the repo. Use the pair again only if the owner asks for it. The section below is history.

Non-trivial work is split across two subagents defined in `~/.claude/agents/`
(user-level, so they exist in every project, not just this one):

| Agent | Model | Does |
|---|---|---|
| `planner` | opus, xhigh effort | Reads the code, designs the change, writes a numbered plan to `~/.claude/plans/<slug>.md`. Touches no project file. |
| `executor` | sonnet, high effort | Reads that plan file, makes the edits, verifies each step, reports per step. Does not redesign or commit. |

**Start every session with the planner.** This is the default posture, not
something to be asked for each time. Begin substantive work by launching the
`planner` subagent rather than reading and editing files yourself — doing your
own reconnaissance first duplicates its job and burns context. Then relay the
plan, wait for a go-ahead, and hand the path to `executor`.

**Skip the pair for work that does not earn it**: questions and explanations,
reading or summarizing code, a typo, a rename, a one-line fix, a `?v=` bump, or
anything the owner asked you to just do. If you are unsure which route you are
taking, say so in one line and proceed rather than stopping to ask.

**The plan file is the handoff, and it lives outside the repo** — same reason
the waitlist CSV does. `~/.claude/plans/` cannot be caught by a `git add -A`.

**The owner approves the plan between the two.** The planner returns a path and
a summary; a subagent's report is not shown to them, so relay it. That gets
confirmed before the executor is launched. A wrong plan is cheap to fix, wrong
edits across four cache-stamped pages are not.

The executor is told to read this file and obey it — the plan will not restate
the `?v=` stamp rule, the CSP rule, or the `./venv/bin/python -m pip` rule, but
they still bind. If a plan step conflicts with this file, this file wins and
the executor stops rather than following it.

**Local preview opens itself.** A `SessionStart` hook in
`.claude/settings.local.json` serves the repo at **http://localhost:8811/** on
every new session and opens it in the default browser, so changes are visible
without starting anything by hand. Same port as the existing
`.claude/launch.json` config; logs go to `/tmp/lynxr-preview-8811.log`.

- It checks the port before starting and **never spawns a second server**, so
  additional sessions reuse the one already running.
- It **waits for the port to bind before calling `open`** — without that poll
  the browser races the interpreter and lands on connection-refused. Cold start
  measures ~0.4s.
- The browser tab opens on *every* session, including ones that reused an
  existing server. Two sessions in this project means two tabs.

Note the HTML is not cache-stamped, so a markup change still needs a hard
reload — and TikTok oEmbed does not work from `localhost`.

## Working style

Verify with real data or in the browser rather than assuming — several bugs
here looked correct in code and only surfaced when measured. Say plainly when
something is broken, blocked, or worse than hoped. Keep the UI professional and
information-dense; motion stays minimal and functional.

## Interface principles (owner, 2026-10-07)

These apply to every screen of the creator app, the agency app and the public
pages, not only onboarding. Check new UI against them before calling it done.
They come from three reference posts the owner sent: the laws of UX,
onboarding rules 6–15, and "never a static grey CTA".

**Three design skills, on every change (owner, 2026-12-01: "add all these
skills for all changes i make in the lynxr folder").**
- **The skills:** `.claude/skills/` holds `better-ui` (exact polish values: radii,
  shadows, icons, hover), `impeccable` (critique / audit / polish / distill and
  more) and `ui-ux-pro-max` (UX rules plus a local search tool,
  `scripts/search.py`). All three are installed with `npx skills add … -a
  claude-code --copy` and gitignored with `skills-lock.json`, because they are
  third-party tooling, not site code. Restore them with `npx skills
  experimental_install`.
- **When they apply:** any change to what someone sees, mine or an agent's.
  Load the skills; every UI brief names them alongside this section and
  `~/.claude/ui-ux-principles.md`. For pipeline or data work they don't apply.
- **This file wins** where a skill disagrees: strict CSP, no `#000`/`#fff`
  (better-ui's black/white image outlines become the ink token at 10%), one
  orange, lowercase from CSS, the guy's rules, and the owner's brief over any
  skill's taste (impeccable says the same: "the brief wins").
- **impeccable's launcher** fetches a binary from GitHub on first run. Don't run
  it unless the owner says so; use the skill's own fallback and read the
  project context (this file, BRAND.md) directly.

**Laws of UX**
- **Hick's law:** one decision per screen, about four visible choices at most.
  Cut options instead of adding a menu.
- **Fitts's law:** the main action is the biggest, closest target. On a phone
  it is full-width in the bottom thumb zone. On desktop it sits right under the
  thing just chosen. Touch targets are at least 44px.
- **Jakob's law:** work like the apps people already use. Paste goes in a
  chat-style composer, sign in goes top right, and the account sits at the
  foot of the rail. Be novel in content, never in controls.

**Onboarding and first use**
- Returning users never repeat onboarding.
- Show how many steps remain, and never let the count grow partway through.
  The stepper once went from 3 dots to 4.
- Save each answer as it's given, so closing the tab loses nothing. Going back
  to change an answer keeps the answers after it.
- Say why before asking for anything personal or odd-looking: handles, rates,
  goals.
- Ask for permissions and account links when the feature needs them, not up
  front. Linking TikTok comes after the first script, not at sign-up.
- Everything chosen in onboarding stays editable in settings.
- Show input rules before submit ("works with tiktok videos and instagram
  reels"), not as errors after.
- Teach a feature the first time it's used, with an inline tip. No
  front-loaded tours.
- Success is the first meaningful action (the first script), not finishing
  onboarding. Measure that.

**Motion with a job**
- The main action is never a static grey button. Disabled must look disabled.
  Once it can be pressed, the ONE primary button gets a subtle shimmer or
  pulse, and nothing else on the screen moves.
- Celebrate real wins (the first script, an upgrade) with a short confetti
  burst. Add a haptic tap only where `navigator.vibrate` exists; iOS Safari has
  no vibration API.
- All of it switches off under `prefers-reduced-motion`. This is the bounded
  exception to "motion stays minimal and functional" above.

**Visual rules (owner, 2026-10-09, from "5 design tricks from the most used apps")**
- **One color means "press this".** The primary action has one color across
  the whole site, the way Duolingo is green and Strava is orange. Nothing else
  uses that color, so users learn it.
- **The paywall looks different on purpose.** The upgrade moment breaks the
  app's usual look, so people come off autopilot and read it.
- **No pure black or white.** Never `#000` or `#fff`. Use tinted ink and
  tinted whites (the ink token is already `#14122b`).
- **Mascot: flat colors, thick outline, no gradients, 2–3 colors.**
- **Show before explaining.** The number people care about is huge and its
  label is small: views, goal progress, scripts left, price.

The action color and the flat mascot are being redesigned on the mockup canvas
right now. Until the owner picks, the x stays the glass x and buttons stay ink:
don't restyle either piecemeal.

