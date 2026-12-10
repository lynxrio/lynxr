/* lynxr — the public pages. One script, two of them:

     /            the marketing page. No form. All this file does there is
                  carry a ?ref= / ?utm_ campaign tag onto the "try it" link so
                  attribution survives the hop.
     /waitlist/   the form. Takes an email, writes it to Supabase, mirrors it
                  to a Google Sheet.

   Every wiring below is guarded on its element existing, which is what lets
   one file serve both pages — and what stops a missing element on one of them
   throwing before the other page's wiring has run.

   Neither app is mentioned on either page. Both live on unlisted paths handed
   out by invitation, and a link on a public page would undo that. A returning
   creator has the URL already; these pages do not need to help them. */

/* THE WHOLE FILE IS AN IIFE, AND THAT IS LOAD-BEARING — NOT STYLE.
   The merged landing page (Stage A, 2026-08-26) loads home.js AND creator.js
   as classic scripts on ONE document for the first time. Both declared
   top-level `const SB_URL` / `const SB_KEY`; the second declaration is an
   early SyntaxError that aborted ALL of creator.js before one statement ran —
   the hero composer and the gate simply never wired. Both also declare
   `say()`, which would not even error: the later declaration silently rebinds
   the earlier one's calls. Wrapping THIS file (248 lines, nothing outside it
   references any of its names — verified) rather than creator.js (7,600
   lines whose globals the verification harness uses) makes every top-level
   name here private and retires both collisions at once. Do not unwrap; do
   not add a new top-level declaration below outside the IIFE. */
(function () {


const SB_URL = "https://esakjfogplfszievvabi.supabase.co";
// Public by design — the repo is public. Nothing in this file sends it any more: the waitlist moved
// behind the waitlist Edge Function (supabase/functions/waitlist), which needs no key from the page, and
// lynxr_waitlist itself is locked to the server (supabase/waitlist_queue.sql). Left in place, unused,
// so this file's constants stay as they were.
const SB_KEY = "sb_publishable_pTFNX2B94PE_DFLL799w4A_4VcH2xTN";

/* NO GOOGLE SHEET COPY (owner, 2026-11-20: "turn it off"). Waitlist emails used to be mirrored into a Google
   Sheet through a public Apps Script URL. Removed: Supabase (lynxr_waitlist, written only by the waitlist Edge
   Function) is the one place they are stored. supabase/waitlist-sheet.gs is the retired script's source. */

const $ = (id) => document.getElementById(id);

/* WHERE THE SIGNUP CAME FROM.

   `source` is a column the schema always had ("which page/campaign") that this
   page never filled in — every row said "landing", so the list could tell you
   how many people joined and never which link they came from.

   Order matters, most trustworthy first:

     1. ?ref=... — a tag YOU put on a link before sharing it. The only one that
        survives everywhere, because it's part of the URL rather than something
        the platform decides to pass along.
     2. ?utm_source=... — same idea, for links that already carry UTMs.
     3. The referring site's HOSTNAME, recorded as "ref:tiktok.com".
        Weak: TikTok and the Instagram in-app browser usually strip the
        referrer entirely, so treat a bare "landing" as "unknown", not "typed
        it in directly".

   Only the hostname is ever stored, never the full referring URL — that can
   carry search terms or private path segments, and none of it is our business.

   Read at load rather than at submit, so it reflects how the visitor actually
   arrived. */
const SOURCE_MAX = 40;

/** Keep it to a small, boring charset. Nothing renders this column, but it
    lands in a database and a spreadsheet, and neither wants surprises. */
function cleanSource(raw) {
  const s = String(raw || "").trim().toLowerCase().replace(/[^a-z0-9._:-]/g, "");
  return s.slice(0, SOURCE_MAX);
}

function signupSource() {
  try {
    const q = new URLSearchParams(location.search);
    const tagged = cleanSource(q.get("ref") || q.get("utm_source"));
    if (tagged) return tagged;

    if (document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, "");
      // Ignore our own pages — arriving from lynxr.io isn't a traffic source.
      if (host && host !== location.hostname) {
        const tag = cleanSource("ref:" + host);
        if (tag) return tag;
      }
    }
  } catch { /* a malformed URL or referrer is not worth failing a signup over */ }
  return "landing";
}

const SOURCE = signupSource();

/* WHAT THEY AGREED TO.
   Stored per signup, because the promise on the page has already been reworded
   more than once and "what did this person actually consent to" is answerable
   only if each row carries its own answer.

   A version TAG, not the sentence: the sentence is in index.html (.wait-sub)
   and in git history. Bump this whenever that promise changes MEANING — going
   from "we'll email you at launch" to anything broader is a new tag, and the
   old rows keep the narrower one they were given.

   The tag rides along on the join call (wlSubmit below); the waitlist function
   writes it to lynxr_waitlist.consent (supabase/waitlist_queue.sql). */
/* v2 (2026-08-17) widened the promise from "we'll notify you when we launch" to
   launch news PLUS occasional product updates. The tag changed with it, which
   is the whole point of having one: rows carrying launch-notify-v1 agreed to a
   single launch email and NOTHING else, so a product update may not be sent to
   them without asking first. Do not retro-fit v2 onto old rows.
   v3 (2026-11-20) is the referral queue: the same launch news and occasional updates, PLUS the emails the queue
   itself needs: confirm your spot, your spot (on a re-send), and your turn. A leave link is in every one, and
   leaving stops all of it. v2 and v1 rows keep what they agreed to; the release email is the only one a v1 row
   is sent (privacy/index.html says what v3 promises).
   Still v3 since 2026-11-23 (no confirmation, plan ~/.claude/plans/waitlist-no-confirm.md): the WELCOME email on
   joining replaced the confirm email one for one, so the promise is not broader (one email on joining, one when it's
   your turn, occasional updates) and the tag does not change.
   v4 (2026-12-08) NARROWS the promise: the line under the landing's field is gone (owner: "cant we just get rid of it
   and the privacy policy is in the footer", then "do the privacy policy thing"), and with it the occasional update.
   A v4 row gets the waitlist's own emails only (your place on joining, your turn, invites; the leave link stops
   them), never a product update unless that person asks for one. v3 and older rows keep what they agreed to.
   privacy/index.html ("the waitlist") says what v4 promises. */
const CONSENT = "waitlist-queue-v4";

/* Deliberately loose. A regex that "properly" validates an address rejects
   real ones, and the cost of a typo here is one dead row — while the cost of
   turning away a real creator is the whole point of the page. */
const looksLikeEmail = (s) => /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(s);

/* CARRYING A CAMPAIGN TAG ONTO EVERY LINK THAT NEEDS IT, on / only.

   The wait list is a separate page now, so a campaign tag put on the link that
   was shared — lynxr.io/?ref=tiktokbio — sits in the URL of the page BEFORE the
   form and would be dropped at the hop. Every signup would then read "landing",
   which is the exact blindness the source column was added to fix.

   Used to be one hard-coded element (#try-it, the old CTA). The merged home
   dropped that element and added a second link that needs the same treatment
   — the gate's seats-full fallback (#gate-full-link) — so this is now a loop
   over every element carrying data-carry-utm rather than a single lookup.

   Only the two keys signupSource() actually reads are carried (`ref`, and
   anything utm_*): forwarding the whole query string would drag arbitrary
   visitor-supplied junk onto our own URL for no gain. An existing key on the
   href always wins, so a hand-written link cannot be overridden by a query
   param. Failure on any one link must never break the others or the page —
   each is wrapped separately, and every plain href is a working navigation on
   its own with JS off entirely. */
for (const el of document.querySelectorAll("[data-carry-utm]")) {
  try {
    const from = new URLSearchParams(location.search);
    const to = new URL(el.getAttribute("href"), location.href);
    for (const [k, v] of from) {
      if ((k === "ref" || k.startsWith("utm_")) && !to.searchParams.has(k)) {
        to.searchParams.set(k, v);
      }
    }
    if (to.search) el.setAttribute("href", to.pathname + to.search);
  } catch { /* a malformed query is not worth breaking the only button on */ }
}

/* THE INTRO VIDEO (owner, 2026-11-13; plan ~/.claude/plans/landing-intro-video.md). index.html section#lp-intro,
   app.css .lp-intro-card. It plays ONCE, with sound where the browser allows it (SOUND FIRST, MUTED IF REFUSED, below), when
   half of it is on screen, then rests on its last frame; there
   is no loop, so it stops moving. An autoplay pauses when less than half is on screen and picks up again when it
   comes back. Once the visitor has played, paused or scrubbed it, it is theirs: it only pauses when the card is
   fully off screen (or hidden behind the sign-in card: #lp-main is display:none then) and never restarts by
   itself. Under reduced motion, Save-Data, or with no IntersectionObserver it never starts on its own; the poster
   waits with the big play button (preload="none", so nothing downloads until a press).
   Since 2026-11-13 the card is the FIRST screen (plan ~/.claude/plans/landing-video-first.md), so "half on screen" is
   the moment the page loads; a stored session skips autoplay too, and the one primary button (#lp-first-cta)
   shimmers only while the video is not playing. With no element (the
   waitlist page, or a signed-in visit, where enterApp() has removed #lp-main) nothing runs.
   LYNXR'S OWN LIGHT CONTROLS (owner, 2026-11-13: "Yes, light controls"). The browser's bar painted a near-black
   fade over the bottom of this tinted-white card (~40% of it on a phone), and Chromium ignored a click on the
   poster under reduced motion. `controls` stays in the HTML so the video still works if this script never runs;
   it comes off here, and the replacement is built in the same breath, so there is never a moment with neither.
   THE VIDEO DRIVES EVERY PAINTED STATE, NOT THE CLICK (the creator app's wireRefControls rule): play/pause/ended/
   timeupdate/volumechange write the classes and labels, because autoplay below also plays and pauses it.
   A press on any of these controls is the visitor's: it reaches the element as a play/pause/seeking event that
   autoplay did not cause (ours is false), so `theirs` flips exactly as it does for a native control. */
(function introVideo() {
  const v = document.getElementById("lp-intro-video");
  const card = v && v.closest(".lp-intro-card");
  if (!v || !card || !document.body.classList.contains("home")) return;
  v.muted = false;                                  // sound by default; the property (not the HTML attribute) is what plays
  const cta = document.getElementById("lp-first-cta");          // the page's one primary button (index.html)
  let ours = false;     // the next play/pause event is one this code caused
  let theirs = false;   // the visitor has touched it: autoplay keeps its hands off from here on
  let autoMuted = false;    // muted only because the browser refused sound before any press (SOUND FIRST, MUTED IF REFUSED)
  v.addEventListener("play", () => { if (ours) ours = false; else theirs = true; });
  v.addEventListener("pause", () => { if (ours) ours = false; else if (!v.ended) theirs = true; });
  v.addEventListener("seeking", () => { if (!ours) theirs = true; });
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  /* ---- the controls. Built with DOM calls; the only markup strings are SVG paths (no style attributes: CSP). ---- */
  const svg = (cls, body, filled) => `<svg class="lpv-ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" ${filled
    ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${body}</svg>`;
  const PLAY = svg("i-play", '<path d="M8 5.5v13l10.5-6.5z"/>', true);
  const PAUSE = svg("i-pause", '<path d="M7 5h3.4v14H7zm6.6 0H17v14h-3.4z"/>', true);
  const AGAIN = svg("i-again", '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>', false);
  const button = (cls, html) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = `lpv-btn ${cls}`; b.innerHTML = html;
    return b;
  };
  const big = button("lpv-big", PLAY);                            // the poster's one obvious target (Fitts)
  big.setAttribute("aria-label", "Play the video");
  const bar = document.createElement("div");
  bar.className = "lpv-bar";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Video controls");
  const toggle = button("lpv-toggle", PLAY + PAUSE + AGAIN);
  const time = document.createElement("span");
  time.className = "lpv-time";
  const scrub = document.createElement("div");
  scrub.className = "lpv-scrub";
  /* The fill and the thumb move by TRANSFORM, not width/left: a moving box is a layout shift in Chromium's CLS
     (it logged one per frame) and a layout per frame; a transform is neither. */
  scrub.innerHTML = '<div class="lpv-rail" aria-hidden="true"><i class="lpv-fill"></i></div><i class="lpv-knob" aria-hidden="true"></i>';
  const fill = scrub.querySelector(".lpv-fill"), knob = scrub.querySelector(".lpv-knob");
  const place = (p) => {                                          // CSSOM, never a style="" attribute (CSP)
    p = Math.max(0, Math.min(1, p || 0));
    fill.style.transform = `scaleX(${p})`;
    knob.style.transform = `translateX(${p * 100}%)`;
  };
  const seek = document.createElement("input");
  seek.className = "lpv-seek"; seek.type = "range"; seek.min = "0"; seek.max = "1"; seek.step = "0.01"; seek.value = "0";
  seek.setAttribute("aria-label", "Seek through the video");
  scrub.append(seek);
  const sound = button("lpv-sound", svg("i-quiet", '<path d="M4 9v6h4l5 4V5L8 9H4zM17 10l4 4m0-4l-4 4"/>', false)
    + svg("i-loud", '<path d="M4 9v6h4l5 4V5L8 9H4zM16.5 9.5a3.5 3.5 0 0 1 0 5M19 7a7 7 0 0 1 0 10"/>', false));
  sound.hidden = true;                                            // until the file proves it has an audio track
  const full = button("lpv-full", svg("i-in", '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', false)
    + svg("i-out", '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>', false));
  bar.append(toggle, time, scrub, sound, full);
  card.append(big, bar);
  v.controls = false;
  v.tabIndex = -1;            // focusable by click/script (so Space/K work after a click on the frame), not a tab stop
  card.classList.add("lpv", "is-fresh", "is-shown");

  const dur = () => (Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0);
  const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  /* THE READOUT NEVER CHANGES WIDTH. This font's digits are not all one width, so "0:01" and "0:00" differ by a
     few px, which resized the slider beside it (another layout shift). Once the duration and the web font are
     known, the readout gets a min-width for its widest possible text: every digit as the font's widest digit.
     Measured with a canvas, so no layout is forced. */
  let timeFit = false;
  const fitTime = () => {
    if (timeFit || !dur() || (document.fonts && document.fonts.status !== "loaded")) return;
    const cs = getComputedStyle(time), ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if ("letterSpacing" in ctx && cs.letterSpacing !== "normal") ctx.letterSpacing = cs.letterSpacing;
    const wide = Math.max(...[..."0123456789"].map((n) => ctx.measureText(n).width));
    const tpl = `${clock(dur())} / ${clock(dur())}`;
    let w = 0;
    for (const ch of tpl) w += /\d/.test(ch) ? wide : ctx.measureText(ch).width;
    time.style.minWidth = `${Math.ceil(w) + 1}px`;
    timeFit = true;
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => sync());
  let dragging = false;
  const sync = () => {                                            // the one writer of position: fill, readout, slider
    const d = dur(), t = Math.min(v.currentTime || 0, d || Infinity);
    card.classList.toggle("is-idle", !d);
    seek.disabled = !d;
    if (d && Number(seek.max) !== d) seek.max = String(d);
    place(d ? t / d : 0);
    fitTime();
    const label = d ? `${clock(t)} / ${clock(d)}` : clock(t);     // no duration yet: say only what is known
    if (time.textContent !== label) time.textContent = label;
    if (dragging || document.activeElement === seek) return;      // a focused slider is not re-announced 4x a second
    if (d) seek.value = String(t);
    const vt = d ? `${clock(t)} of ${clock(d)}` : `${clock(t)}`;
    if (seek.getAttribute("aria-valuetext") !== vt) seek.setAttribute("aria-valuetext", vt);
  };
  const keyFocus = () => !!card.querySelector(":focus-visible");  // keyboard focus holds the bar; a mouse click does not
  const paint = () => {                                           // play/pause/ended state, from the element itself
    const playing = !v.paused && !v.ended;
    const wasFresh = card.classList.contains("is-fresh");
    if (playing || v.currentTime > 0) card.classList.remove("is-fresh");
    card.classList.toggle("is-playing", playing);
    card.classList.toggle("is-ended", v.ended);
    if (cta) cta.classList.toggle("onb-shim", !playing);          // it moves only while the video does not (one thing moves at a time)
    const [lab, tip] = playing ? ["Pause the video", "Pause"] : v.ended ? ["Play the video again", "Play again"] : ["Play the video", "Play"];
    toggle.setAttribute("aria-label", lab); toggle.title = tip;
    if (!playing) show(false);                                    // paused or ended: the bar stays up
    else if (wasFresh && !card.matches(":hover") && !keyFocus()) card.classList.remove("is-shown");   // autoplay: no flash
    else hideSoon();
    tick();
  };
  let raf = 0;                                                    // a smooth fill while it plays and the bar is up
  const tick = () => {
    cancelAnimationFrame(raf);
    if (!v.paused && !v.ended && card.classList.contains("is-shown")) raf = requestAnimationFrame(() => { sync(); tick(); });
  };

  /* SHOW / HIDE. Up while paused, ended, focused inside or dragged; during playback it goes ~2 s after the
     pointer last moved over the card (or at once when the pointer leaves). Autoplay starting does not raise it:
     nothing should appear on the page because of a scroll. The fade is CSS, and off under reduced motion. */
  let hideTimer = 0;
  const show = (thenHide) => {
    clearTimeout(hideTimer);
    card.classList.add("is-shown");
    tick();
    if (thenHide) hideSoon();
  };
  const hideSoon = (ms = 2000) => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (v.paused || v.ended || dragging || keyFocus()) return;
      card.classList.remove("is-shown");
    }, ms);
  };
  const playing = () => !v.paused && !v.ended;
  card.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") show(playing()); });
  card.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && playing()) hideSoon(0); });
  card.addEventListener("focusin", () => show(false));
  card.addEventListener("focusout", () => { if (playing()) hideSoon(); });

  /* SOUND ON, FROM THE START: the one way out of the browser's muted autoplay (SOUND below). Unmuted, back to 0:00 so
     the visitor hears it from the beginning, playing. Must run inside the visitor's press (the browser allows sound
     only then). Setting currentTime is a seek the visitor caused, so `theirs` flips and autoplay keeps its hands off. */
  const soundFromStart = () => {
    setAuto(false);
    v.muted = false;
    v.currentTime = 0;
    if (v.paused || v.ended) v.play().catch(() => {});
    show(playing());
  };
  const flip = () => {                                            // the visitor's play / pause / replay
    if (v.paused || v.ended) {
      if (autoMuted) { soundFromStart(); return; }                // a press to play a muted-by-the-browser video means "with sound"
      v.play().catch(() => {});                                   // refused: the poster and the play button stay
    } else v.pause();
  };
  big.addEventListener("click", () => { flip(); v.focus({ preventScroll: true }); });
  toggle.addEventListener("click", flip);
  /* A CLICK OR TAP ANYWHERE ON THE FRAME TOGGLES PLAY / PAUSE, like YouTube, on a desktop AND a phone (owner,
     2026-11-14: "when i tap it pauses like youtube"). It also brings the bar up so the new state shows (paused: the
     big play button and the bar stay; playing: the bar fades ~2 s later). ONE EXCEPTION: while it plays muted only
     because the browser refused sound, the first tap turns the sound on and starts it again from 0:00 instead of
     pausing (owner, 2026-11-14: "the launch video doesnt start with the audio, fix that so it plays with audio as
     default"), as YouTube and Instagram do with a muted autoplay. Every tap after that pauses / plays. */
  v.addEventListener("click", () => {
    if (autoMuted && playing()) { soundFromStart(); return; }
    flip(); show(playing());
  });
  seek.addEventListener("pointerdown", () => { dragging = true; show(false); });
  const endDrag = () => { if (!dragging) return; dragging = false; sync(); if (playing()) hideSoon(); };
  seek.addEventListener("pointerup", endDrag);
  seek.addEventListener("pointercancel", endDrag);
  seek.addEventListener("input", () => {
    const d = dur(); if (!d) return;
    v.currentTime = Math.min(Number(seek.value), d);
    place(Number(seek.value) / d);
    time.textContent = `${clock(Number(seek.value))} / ${clock(d)}`;
    seek.setAttribute("aria-valuetext", `${clock(Number(seek.value))} of ${clock(d)}`);
  });
  seek.addEventListener("blur", sync);
  /* Arrows move by a step a person can use (step="0.01" is for dragging): a tenth of the video, 1 s to 5 s.
     Home/End stay native. */
  seek.addEventListener("keydown", (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    const d = dur();
    if (!dir || !d || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const t = Math.max(0, Math.min(d, v.currentTime + dir * Math.max(1, Math.min(5, d / 10))));
    v.currentTime = t; seek.value = String(t);
    seek.setAttribute("aria-valuetext", `${clock(t)} of ${clock(d)}`);
    show(playing());
  });
  /* KEYBOARD: Space and K toggle anywhere in the card, except that Space on a button presses that button
     (on the play button that is the same toggle; on full screen it must stay full screen). The slider keeps
     its native arrows / Home / End. */
  card.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k !== "k" && !(k === " " && !(e.target instanceof HTMLButtonElement))) return;
    e.preventDefault();
    flip();
    show(playing());
  });

  /* SOUND. The owner's launch video has its music track (2026-11-14) and index.html says so with data-audio="on",
     so the sound button is there from the first play. Without data-audio a silent file gets no volume button: the
     button appears by itself once the FILE says it has an audio track; it starts with sound on where the
     browser allows it (SOUND FIRST, MUTED IF REFUSED, below). data-audio="on"/"off" on the <video> overrides the sniffing if a browser ever guesses
     wrong. The sniff: Firefox mozHasAudio, Safari audioTracks.length (both known at loadedmetadata), Chromium
     webkitAudioDecodedByteCount > 0 (only known once some audio has decoded, so it is re-asked while playing and
     settled "silent" after a second of playback with nothing decoded). */
  let audio = v.dataset.audio === "on" ? true : v.dataset.audio === "off" ? false : null;
  const sniff = () => {
    if (audio !== null || v.readyState < 1) return;
    if (typeof v.mozHasAudio === "boolean") audio = v.mozHasAudio;
    else if (v.audioTracks && typeof v.audioTracks.length === "number") audio = v.audioTracks.length > 0;
    else if (typeof v.webkitAudioDecodedByteCount === "number") {
      if (v.webkitAudioDecodedByteCount > 0) audio = true;
      else if (v.currentTime > 1) audio = false;
    } else audio = false;
    if (audio !== null) { sound.hidden = !audio; card.classList.toggle("has-audio", audio); }
  };
  if (audio !== null) { sound.hidden = !audio; card.classList.toggle("has-audio", audio); }
  /* SOUND FIRST, MUTED IF REFUSED (owner, 2026-11-14: "autoplay with the audio and everything"). Autoplay asks for
     sound first (v.muted = false at the top). Browsers refuse sound before the visitor has pressed something
     (Chromium allows it for a site the visitor already watches a lot; Safari never), so on a refusal it plays
     MUTED instead (autoplay, below): the video never sits stopped because sound was refused. NOTHING ON THE VIDEO
     SAYS SO (owner, 2026-11-14: the "turn sound on" pill: "get rid of that"; removed). The visitor's first tap on the
     frame (above), or FIRST PRESS ANYWHERE ELSE ON THE PAGE (wake, below), turns the sound on AND starts the video
     again from 0:00, so they hear it from the beginning: the earliest moment any browser allows sound. The bar's
     sound button works as normal throughout, and the visitor's choice sticks. */
  const setAuto = (on) => { autoMuted = on; card.classList.toggle("is-automuted", on); };
  const paintSound = () => {
    card.classList.toggle("is-muted", v.muted);
    sound.setAttribute("aria-label", v.muted ? "Turn the sound on" : "Turn the sound off");
    sound.title = v.muted ? "Sound on" : "Sound off";
    if (!v.muted && autoMuted) setAuto(false);                    // sound is on, however it got there
  };
  sound.addEventListener("click", () => { setAuto(false); v.muted = !v.muted; });   // the visitor's choice sticks
  /* THE FIRST PRESS ANYWHERE TURNS THE SOUND ON (owner, 2026-11-14: "fix that so it plays with audio as default").
     No page can start sound before the visitor has pressed something on it; that is the browser's rule, not ours. So
     while it plays muted for that reason, the visitor's first click, tap or key ANYWHERE on the page turns the sound
     on and starts it again from 0:00. pointerup / touchend because a touch only counts once the finger lifts; a
     scroll swipe never counts, and navigator.userActivation.isActive (where it exists) confirms the browser agrees,
     so a press it would refuse never unmutes (Chromium PAUSES a video unmuted without one). Left alone: presses
     inside the video card (its own handlers, above), presses that do something else (a link or button such as "get
     started" and "sign in", a form field, the sign-up card: no sound arriving under it), and Tab / Escape /
     shortcuts. Paused or ended (it played out muted, or it is off screen): the sound is simply on for the next play. */
  const wake = (e) => {
    if (!autoMuted) return;
    if (navigator.userActivation ? !navigator.userActivation.isActive : e.type === "touchend") return;
    if (e.type === "keydown" && (e.key === "Tab" || e.key === "Escape" || e.ctrlKey || e.metaKey || e.altKey)) return;
    const t = e.target instanceof Element ? e.target : null;
    if (t && (card.contains(t) || t.closest("a, button, input, select, textarea, label, summary, [contenteditable], [role='button'], [data-gate], #gate"))) return;
    if (playing()) soundFromStart();
    else { setAuto(false); v.muted = false; }
  };
  for (const ev of ["pointerup", "touchend", "keydown"]) document.addEventListener(ev, wake, { capture: true, passive: true });

  /* FULL SCREEN: THE CARD, not the <video>, so these controls come along. iPhone Safari has no element
     full screen, only webkitEnterFullscreen() on the video, which hands over to the system player and its own
     controls; it needs metadata, which exists by the time the bar (hidden until the first play) is reachable. */
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const elFS = !!(card.requestFullscreen || card.webkitRequestFullscreen) && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const vidFS = typeof v.webkitEnterFullscreen === "function";
  full.hidden = !(elFS || vidFS);
  full.addEventListener("click", () => {
    if (fsEl() === card) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    if (elFS) {
      const r = (card.requestFullscreen || card.webkitRequestFullscreen).call(card);
      if (r && r.catch) r.catch(() => {});
    } else if (v.readyState >= 1) v.webkitEnterFullscreen();
  });
  const paintFull = () => {
    const on = fsEl() === card;
    card.classList.toggle("is-full", on);
    full.setAttribute("aria-label", on ? "Exit full screen" : "Full screen");
    full.title = on ? "Exit full screen" : "Full screen";
  };
  document.addEventListener("fullscreenchange", paintFull);
  document.addEventListener("webkitfullscreenchange", paintFull);

  /* SLOW: a stall longer than half a second shows a quiet ring where the big button sits. */
  let waitTimer = 0;
  v.addEventListener("waiting", () => { clearTimeout(waitTimer); waitTimer = setTimeout(() => card.classList.add("is-waiting"), 500); });
  const unwait = () => { clearTimeout(waitTimer); card.classList.remove("is-waiting"); };
  for (const ev of ["playing", "pause", "ended", "seeked", "canplay"]) v.addEventListener(ev, unwait);

  for (const ev of ["play", "pause", "ended", "playing"]) v.addEventListener(ev, paint);
  for (const ev of ["timeupdate", "durationchange", "loadedmetadata", "seeked", "emptied"]) v.addEventListener(ev, sync);
  for (const ev of ["loadedmetadata", "loadeddata", "timeupdate", "playing"]) v.addEventListener(ev, sniff);
  v.addEventListener("volumechange", paintSound);
  paintSound(); paintFull(); sync(); paint();

  /* ---- autoplay: unchanged from the first build ---- */
  const thrifty = !!(navigator.connection && navigator.connection.saveData);
  let signedIn = false;                                          // a stored session: creator.js is taking the page into the app
  try { signedIn = !!localStorage.getItem("lynxr_creator_session"); } catch { /* storage blocked: treat as signed out */ }
  /* A waitlisted visitor is about to land on their queue page (wlBoot below: a ?spot= link, or this device keeps their
     spot link and no friend's invite came with the visit), so the video would only play, unseen, under it. */
  let toQueue = false;
  try {
    const q = new URLSearchParams(location.search);
    const kept = JSON.parse(localStorage.getItem("lynxr_wl_spot") || "null");
    toQueue = /^[0-9a-f]{32}$/i.test(q.get("spot") || "")
      || (!q.has("gift") && !!kept && /^[0-9a-f]{32}$/.test(String(kept.token || "")));
  } catch { /* storage blocked: nothing kept, so no queue page to land on */ }
  if (calm.matches || thrifty || signedIn || toQueue || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((list) => {
    const en = list[list.length - 1];
    if (en.isIntersecting && en.intersectionRatio >= 0.5) {
      if (!theirs && v.paused && !v.ended && !document.hidden) {
        ours = true;
        v.play().catch((err) => {
          ours = false;
          /* Sound refused (NotAllowedError, no press on the page yet): the same play, muted, with the sound waiting
             for the first press. Anything else (an AbortError from a pause, or a refusal that was already muted:
             iOS Low Power Mode, a strict browser) leaves the poster and the play button. */
          if (!err || err.name !== "NotAllowedError" || v.muted || theirs || !v.paused || document.hidden) return;
          v.muted = true;
          setAuto(true);
          ours = true;
          v.play().catch(() => { ours = false; });
        });
      }
    } else if (!v.paused && (!theirs || !en.isIntersecting)) {
      ours = true;
      v.pause();
    }
  }, { threshold: [0, 0.5, 1] });
  io.observe(v);
  calm.addEventListener("change", () => {
    if (!calm.matches) return;
    io.disconnect();
    if (!v.paused && !theirs) { ours = true; v.pause(); }
  });
})();


/* ===========================================================================================================
   THE WAITLIST — client logic (owner, 2026-11-20; plan ~/.claude/plans/waitlist-referral-queue.md, step 7).

   Public sign-up is a referral queue released in batches. Everything the browser may do goes through ONE door, the
   waitlist Edge Function (supabase/functions/waitlist): join, "your spot", send-it-again, leave. The table behind it
   is locked to the server (supabase/waitlist_queue.sql), so there is no direct write to fall back on. Nothing in a
   browser is ever answered an email address or an invite code: those travel by email to the person they belong to.
   The one thing the page holds is the person's own spot token: from the link in an email (?spot=), or (since
   2026-11-23) from the answer to a BRAND-NEW join, which carries the new entry's token to the browser that created it
   and never for an address that was already on the list (plan ~/.claude/plans/waitlist-no-confirm.md, D2).
   NO CONFIRMATION (owner, 2026-11-21): everyone is in line from the moment they join, the one email is a welcome, and
   a friend's join counts for whoever's link brought them as soon as they join.

   This block is LOGIC. It does not paint the cards: the markup is in index.html (#gate-wait, #gate-spot) and the
   painters are assigned to WL_UI below by the interface step (plan step 10). Until they are, a call still runs and
   nothing is drawn. Every lookup of an element is guarded, so a page without the markup does nothing at all.

   THE URL. A link carries ?join=<share code> (a friend's link; the share link itself is /join/?c=<code>, a static page
   with its own link preview that forwards here as ?join=: join/forward.js), ?spot=<private token> (+ &stop=1 to
   leave; + &confirm=<token> only on the confirm links still in inboxes from before 2026-11-23: COMPATIBILITY, passed
   on to the function and never shown), or ?gift=<invite code> (a friend's personal invite link: "you're invited", plan
   ~/.claude/plans/waitlist-beli-referrals.md). They are read ONCE at load, then removed from the address bar with replaceState,
   keeping every other parameter and the fragment (creator.js reads signup, e, c, lynx, paste, obtest after this).
   They are QUERY parameters, never a #fragment: site.js strips fragments 120 ms after load.

   WHAT IS KEPT ON THE DEVICE (localStorage, always in try/catch; the page works with it empty)
     lynxr_wl_spot  {token, at}   the private link to the person's own spot, written after a brand-new join (the
                                  answer's token) or once the server has recognised it (a spot answer of waiting /
                                  released, or "unconfirmed" from a database not yet re-run), dropped on none / left
     lynxr_wl_join  {code, at}    a friend's share code, kept 30 days, so a person who opens the link now and joins
                                  tomorrow still credits the friend
     lynxr_wl_gift  {code, at}    a friend's invite code (?gift=), kept 30 days, so "join the waitlist" later reopens the
                                  invite instead; dropped once it is claimed, used up, dead, or invites are off

   THE FLOW (owner, 2026-11-21: "the most streamlined" flow, the invite goes through Messages): join card -> THE QUEUE
   PAGE, whose first view after a join says "lynxr sent you an email" over the place in line, with one button, INVITE A
   FRIEND -> the REFER screen (+10 a friend, their first name asked once, just in time and optional, then Invite a
   friend = Messages on a phone, the share sheet on a computer; copy link; back). Four taps from the landing to
   Messages. A visitor whose device keeps their spot link lands straight on the queue page (wlBoot); a friend's ?join=
   link puts a sticky note on the landing ("psst. a friend invited you", never a name) and a ?gift= link shows the
   invite card (WL_UI.banner), and a ?gift= invite beats a kept spot.

   ?wltest=<scenario> (localhost / 127.0.0.1 and Cloudflare Pages previews, *.pages.dev, ONLY) swaps the network for canned answers so every card can be looked at
   without sending anything: wait, wait-ref (the join card), new, new-guess (the queue page a join opens, joined as
   you@ / maya.lee@example.invalid), new-next, new-nomail, exists, account, limited, error; waiting, unconfirmed (an old
   database's word: paints exactly as waiting), released, left, none, stop (the queue page from a link); crew, founding,
   released-discord (its crew line, title and Discord link); refer (new-guess, then its Invite a friend pressed: the
   name field prefilled "Maya"), refer-named (a spot whose invite name is already "Maya", then the same press); invite,
   invite-named and gift-invite (the landing with a friend's sticky note for a ?join=, the same note for both since it
   never names anyone, and the invite card for a ?gift= link); gift, gift-used, gift-none, gift-off, gift-open (the invite card as a friend's link opens it), gift-claimed,
   gift-nomail, gift-again, gift-account, gift-busy (the same, then claimed with friend@example.invalid). It never
   touches localStorage, and every body it is handed is kept in window.__wlCalls so a check can read what would have
   been sent. (story is parked with the story image: see the painter.)
   =========================================================================================================== */
const WL_FN = `${SB_URL}/functions/v1/waitlist`;
// the landing's live count has its own function, named as the owner deployed it (2026-12-08: "just rename whatever you
// told me to make right now as waitlist_count to match whats in supabse"); supabase/functions/waitlist_count/index.ts
const WL_COUNT_FN = `${SB_URL}/functions/v1/waitlist_count`;
const WL_SPOT_KEY = "lynxr_wl_spot";
const WL_JOIN_KEY = "lynxr_wl_join";
const WL_JOIN_TTL = 30 * 24 * 3600 * 1000;
const WL_CODE = /^[A-HJ-NP-Z2-9]{8}$/;         // the invite-code alphabet: no I, O, 0 or 1
const WL_TOKEN = /^[0-9a-f]{32}$/;
const WL_TEST_TOKEN = "f".repeat(32);
const WL_GIFT_KEY = "lynxr_wl_gift";
/* The only Discord links the page will ever show (the same rule as the database CHECK and the function's DISCORD_RE). */
const WL_DISCORD = /^https:\/\/(discord\.gg\/[A-Za-z0-9-]{2,32}|discord\.com\/invite\/[A-Za-z0-9-]{2,32})$/;
/* The prewritten text message (C135), followed by a space and the share link. Sentence case on purpose: it is the
   creator's own message in their own Messages app, where no CSS lowercases it. */
const WL_SHARE_MSG = "I just joined the lynxr waitlist and I want you on it with me! lynxr helps you make better videos, faster. Join with my link:";
/** The share link (owner, 2026-11-21): /join/ has its own link preview ("you're invited to lynxr") and forwards to
    /?join=CODE. The name is never in it (it is looked up for the code, so a link cannot claim to be from anyone). */
const wlShareUrl = (code) => `${location.origin}/join/?c=${code}`;
/* THE INVITE NAME (plan waitlist-no-confirm, Assumption 3). The page, the function and the database agree: the first
   word only, 1 to 20 characters, letters of any script plus ' ’ and -. */
const WL_NAME = /^\p{L}[\p{L}\p{M}'’-]{0,19}$/u;
/* The create card's one line when a gift link routes someone there (C50 / C51 / C52; creator.js paints it). */
const WL_GIFT_ACCOUNT_SAYS = "You don't need an invite. Create your account below, or sign in if you already have one.";
const WL_GIFT_OPEN_SAYS = "lynxr is open right now. Create your account below.";
const WL_GIFT_READY_SAYS = "Your invite is ready. Continue with Google with this email, or choose a password and enter the code from your email.";
/* The create card's line when "create your account" on a released queue page opens it (C103). The spot answer never
   carries the email or the code (both went by email), so it asks for the address they joined with and shows the code box. */
const WL_RELEASED_SAYS = "You're in. Use the email you joined with: continue with Google, or choose a password and enter the code from your email.";

/** The painters. The interface step assigns these; the logic below calls them with the answer and never draws. */
const WL_UI = {
  loading: null,   // (what: "spot" | "join")            a call is in flight
  wait: null,      // (email)                            the wait card was opened (email prefill, or "")
  joined: null,    // (answer, email)                    the answer to a join: {status: new|exists|account|bad_email|limited|off|error, ...}
  joinedSays: null, // (answer) -> the join card's line for an answer that is not "new" (the landing's email field shows it too)
  spot: null,      // (answer, {token, confirm, stop})   the answer to a spot load: {state: waiting|released|left|none|limited|off|error, name?, ...}
                   //                                    ("unconfirmed" from a database not yet re-run is painted exactly as waiting)
  gift: null,      // (answer, {code, phase: "peek"|"claim", email})   a gift link: peek {state: ok|used_up|none|off|limited|error},
                   //                                    claim {status: claimed|again|bad_email|used_up|none|off|busy|limited|error, mailed}
  banner: null,    // (kind: "join" | "gift" | "used" | "none" | "off")   "join": the sticky note on the landing; the
                   //                                    others: the invite card in place of the email field
};

/** The five keys read at load: valid values only (anything else is ignored, never stored, never sent). */
const WL_ARRIVAL = (() => {
  const out = { join: "", spot: "", confirm: "", stop: false, gift: "" };
  try {
    const q = new URLSearchParams(location.search);
    const j = (q.get("join") || "").trim().toUpperCase();
    if (WL_CODE.test(j)) out.join = j;
    const s = (q.get("spot") || "").trim().toLowerCase();
    if (WL_TOKEN.test(s)) out.spot = s;
    // COMPATIBILITY: confirm links mailed before 2026-11-23 still carry &confirm=. It is passed on to the function
    // (which ignores it once the database is re-run) and never changes what the page shows.
    const c = (q.get("confirm") || "").trim().toLowerCase();
    if (WL_TOKEN.test(c)) out.confirm = c;
    out.stop = q.get("stop") === "1";
    const g = (q.get("gift") || "").trim().toUpperCase();
    if (WL_CODE.test(g)) out.gift = g;
    let had = false;
    for (const k of ["join", "spot", "confirm", "stop", "gift"]) if (q.has(k)) { q.delete(k); had = true; }
    if (had) {
      const qs = q.toString();
      history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
    }
  } catch { /* a malformed URL is not worth failing the page over */ }
  return out;
})();

const WLTEST = (() => {
  // here and on Cloudflare Pages preview links (*.pages.dev, owner 2026-12-08: preview a phone session's branch with fake
  // answers); never on lynxr.io. It only swaps the network for canned answers, so a public preview link risks nothing.
  if (!/^(localhost|127\.0\.0\.1)$|\.pages\.dev$/.test(location.hostname)) return null;
  let name;
  try { name = new URLSearchParams(location.search).get("wltest"); } catch { return null; }
  if (name === null) return null;
  name = name.trim().toLowerCase() || "wait";
  const NEW = { status: "new", position: 7, ref_code: "ABCDEFGH", mailed: true, batch_size: 100, places: 10, token: WL_TEST_TOKEN };
  const JOIN = {
    wait: NEW, "wait-ref": NEW, new: NEW, "new-guess": NEW, refer: NEW,
    "new-next": { ...NEW, position: 42, batch_size: 30 },     // behind the next batch: "invite k friends to reach it"
    "new-nomail": { ...NEW, mailed: false },
    exists: { status: "exists", mailed: true },
    account: { status: "account" }, limited: { status: "limited" }, error: { status: "error" },
  };
  /* who the join scenarios join as: maya.lee@ has an obvious first name (the refer screen prefills "Maya"), you@ has none */
  const AS = { "new-guess": "maya.lee@example.invalid", refer: "maya.lee@example.invalid" };
  const SPOT_BASE = { ref_code: "ABCDEFGH", referrals: 0, crew: 0, title_crew: 3, batch_size: 100, places: 10 };
  const DISCORD = "https://discord.gg/lynxrtest";              // a fixture value: the real link lives only in the database
  const FOUNDING = { ...SPOT_BASE, state: "waiting", position: 31, crew: 3, referrals: 3, title: "founding", discord: DISCORD };
  const SPOT = {
    unconfirmed: { ...SPOT_BASE, state: "unconfirmed", position: 142, crew: 2, referrals: 2 },   // = waiting, an old database's word
    waiting: { ...SPOT_BASE, state: "waiting", position: 142, crew: 2, referrals: 2 },
    "refer-named": { ...SPOT_BASE, state: "waiting", position: 142, crew: 2, referrals: 2, name: "Maya" },
    released: { ...SPOT_BASE, state: "released", crew: 2, referrals: 2 },
    left: { ...SPOT_BASE, state: "left" },
    none: { state: "none" },
    stop: { ...SPOT_BASE, state: "waiting", position: 142, referrals: 3 },     // opened with the leave link
    crew: { ...SPOT_BASE, state: "waiting", position: 142, crew: 1, referrals: 1, discord: DISCORD },
    founding: FOUNDING,
    story: FOUNDING,                                                         // the painter also draws the story image
    "released-discord": { ...SPOT_BASE, state: "released", crew: 2, referrals: 2, discord: DISCORD },
  };
  /* A friend's invite link: what gift_peek answers, and (for the claim scenarios) what the claim with
     friend@example.invalid answers. A second claim (send it again) answers "again". */
  const PEEK = { gift: "ok", "gift-used": "used_up", "gift-none": "none", "gift-off": "off", "gift-open": "open",
    "gift-claimed": "ok", "gift-nomail": "ok", "gift-again": "ok", "gift-account": "ok", "gift-busy": "ok", "gift-invite": "ok" };
  const BANNER = { invite: "join", "invite-named": "join", "gift-invite": "gift" };   // the landing with a friend's banner, nothing opened
  const CLAIM = {
    gift: { status: "claimed", mailed: true },
    "gift-claimed": { status: "claimed", mailed: true }, "gift-nomail": { status: "claimed", mailed: false },
    "gift-again": { status: "again", mailed: true }, "gift-account": { status: "account" }, "gift-busy": { status: "busy" },
  };
  if (!(name in JOIN) && !(name in SPOT) && !(name in PEEK) && !(name in BANNER)) return null;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  let claims = 0;
  const calls = (window.__wlCalls = []);                      // every body, as it would have been sent
  return {
    name,
    kind: name in BANNER ? "banner" : name in SPOT ? "spot" : name in PEEK ? "gift" : "wait",
    banner: BANNER[name] || "",
    as: AS[name] || "you@example.invalid",
    pressInvite: name === "refer" || name === "refer-named",     // then press the queue page's Invite a friend
    claimNow: name in CLAIM && name !== "gift",                   // the claim scenarios claim at once; "gift" waits for a person
    async call(body) {
      calls.push(JSON.parse(JSON.stringify(body)));
      await pause(250);                                      // a visible network moment
      if (body.action === "join") return { ...(JOIN[name] || NEW) };
      if (body.action === "spot") return { ...(SPOT[name] || SPOT.waiting) };
      if (body.action === "name") {
        const n = typeof body.name === "string" ? body.name : "";
        return n === "" ? { ok: true } : WL_NAME.test(n) ? { ok: true, name: n } : { ok: false, reason: "bad_name" };
      }
      if (body.action === "resend") return { ok: true, mailed: true };
      if (body.action === "stop") return { ok: true };
      if (body.action === "gift_peek") return { state: PEEK[name] || "ok" };
      if (body.action === "gift") {
        claims += 1;
        if (claims > 1 && ["claimed", "again"].includes((CLAIM[name] || {}).status)) return { status: "again", mailed: true };
        return { ...(CLAIM[name] || CLAIM.gift) };
      }
      return { status: "error" };
    },
  };
})();

const wlStore = (key, val) => { if (WLTEST) return; try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* private window */ } };
const wlDrop = (key) => { if (WLTEST) return; try { localStorage.removeItem(key); } catch { /* private window */ } };
const wlRead = (key) => {
  if (WLTEST) return null;
  try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; }
};

/** The stored private link to the person's own spot, or "". */
function wlStoredSpot() {
  const v = wlRead(WL_SPOT_KEY);
  return v && WL_TOKEN.test(String(v.token || "")) ? v.token : "";
}

/** A friend's share code. A fresh ?join= replaces an older one; one older than 30 days is dropped. Returns "" for none. */
function wlRef() {
  if (WLTEST) return ["wait-ref", "invite", "invite-named"].includes(WLTEST.name) ? "ABCDEFGH" : "";
  if (WL_ARRIVAL.join) { wlStore(WL_JOIN_KEY, { code: WL_ARRIVAL.join, at: Date.now() }); return WL_ARRIVAL.join; }
  const v = wlRead(WL_JOIN_KEY);
  if (v && WL_CODE.test(String(v.code || "")) && Date.now() - Number(v.at) < WL_JOIN_TTL) return v.code;
  if (v) wlDrop(WL_JOIN_KEY);
  return "";
}
if (WL_ARRIVAL.join) wlRef();    // keep the share code the moment the link is opened, even if they never touch the card

/** A friend's invite code (?gift=), the same way: a fresh arrival replaces a stored one; older than 30 days is dropped. */
function wlGift() {
  if (WLTEST) return WLTEST.kind === "gift" || WLTEST.banner === "gift" ? "ABCDEFGH" : "";
  if (WL_ARRIVAL.gift) { wlStore(WL_GIFT_KEY, { code: WL_ARRIVAL.gift, at: Date.now() }); return WL_ARRIVAL.gift; }
  const v = wlRead(WL_GIFT_KEY);
  if (v && WL_CODE.test(String(v.code || "")) && Date.now() - Number(v.at) < WL_JOIN_TTL) return v.code;
  if (v) wlGiftForget();
  return "";
}
if (WL_ARRIVAL.gift) wlGift();

/** Forget a friend's invite: the kept code AND this visit's ?gift= (wlGift() would otherwise hand the arrival back and
    store it again, so a dead invite reopened its dead card instead of the join card). */
function wlGiftForget() { WL_ARRIVAL.gift = ""; wlDrop(WL_GIFT_KEY); }

/** "Use a different email": forget the private link, the friend's code and the friend's invite on this device. */
function wlForget() { wlDrop(WL_SPOT_KEY); wlDrop(WL_JOIN_KEY); wlGiftForget(); }

/** One call to the function. A CORS "simple request": a string body and NO headers, so the browser sends text/plain
    and never a preflight (the function reads req.text()). Always resolves: an object, or {status:"error"}.
    `opts.keepalive`: the request outlives the page (the invite name is saved on the same tap that opens Messages,
    which can take the page away). */
async function wlCall(body, opts) {
  if (WLTEST) return WLTEST.call(body);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch((opts && opts.url) || WL_FN, { method: "POST", body: JSON.stringify(body), signal: ctl.signal, keepalive: !!(opts && opts.keepalive) });
    const js = await res.json();
    return js && typeof js === "object" ? js : { status: "error" };
  } catch {
    return { status: "error" };
  } finally {
    clearTimeout(timer);
  }
}

/** JOIN. `raw` is what was typed. Resolves the answer after handing it to the painter. A malformed address is refused
    here without a request (status "bad_email"). A "new" row is mirrored to the sheet, as every new row always was;
    "account" (invited, on the roster, or already signed up) gets a line saying the email already has access and to sign
    in; no password box opens from the waitlist (owner, 2026-11-20). */
async function wlSubmit(raw) {
  const email = String(raw || "").trim().toLowerCase();
  if (!looksLikeEmail(email)) {
    const bad = { status: "bad_email" };
    if (WL_UI.joined) WL_UI.joined(bad, email);
    return bad;
  }
  if (WL_UI.loading) WL_UI.loading("join");
  const res = await wlCall({ action: "join", email, ref: wlRef(), source: SOURCE, consent: CONSENT });
  const out = res && typeof res.status === "string" ? res : { status: "error" };
  // a brand-new entry's own private link, handed to the browser that made it (never for "exists"): this device comes
  // back to its live queue page, "send it again" needs no retyping, and the invite name can be set at once
  if (out.status === "new" && WL_TOKEN.test(String(out.token || ""))) wlStore(WL_SPOT_KEY, { token: out.token, at: Date.now() });
  if (out.status === "account" && typeof gateAccessFromWaitlist === "function") gateAccessFromWaitlist(email);   // no create card: see creator.js
  if (WL_UI.joined) WL_UI.joined(out, email);
  return out;
}

/** SPOT: the answer to a private link. {state: ...}; anything unrecognised becomes {state:"error"}. A state the server
    recognises as the person's own (waiting / released, or an old database's unconfirmed) keeps the token on this
    device; none / left drop it. `ctx.confirm` (an old confirm link) is passed on unchanged: compatibility only. */
async function wlSpot(token, ctx) {
  const c = ctx || {};
  const body = { action: "spot", token };
  if (c.confirm && WL_TOKEN.test(c.confirm)) body.confirm = c.confirm;
  const res = await wlCall(body);
  const out = res && typeof res.state === "string" ? res : { state: "error" };
  if (out.state === "unconfirmed" || out.state === "waiting" || out.state === "released") wlStore(WL_SPOT_KEY, { token, at: Date.now() });
  else if (out.state === "none" || out.state === "left") wlDrop(WL_SPOT_KEY);
  return out;
}

/** Open the spot card for `token` ({confirm, stop} from the link), load it, hand the answer to the painter. */
async function wlOpenSpot(token, ctx) {
  const c = ctx || {};
  if (typeof showGate === "function") showGate("spot");
  if (WL_UI.loading) WL_UI.loading("spot");
  const out = await wlSpot(token, c);
  if (WL_UI.spot) WL_UI.spot(out, { token, confirm: !!c.confirm, stop: !!c.stop });
  return out;
}

/** "Send it again" from a spot card. {ok, mailed, wait_s?}. */
async function wlResend(token) {
  const res = await wlCall({ action: "resend", token });
  return { ok: res.ok === true, mailed: res.mailed === true, wait_s: Number(res.wait_s) || 0 };
}

/** GIFT, step one: open the "you're invited" card for a friend's invite code and ask whether it still works. The answer
    never names the giver. Dead, used-up or paused invites forget the stored code; while sign-up is open the invite means
    nothing, so the create card opens instead. */
let wlPeeked = null;          // {code, out}: the banner's peek, so "claim your invite" opens the card without asking twice
async function wlGiftOpen(code) {
  if (typeof showGate === "function") showGate("gift");
  if (wlPeeked && wlPeeked.code === code && wlPeeked.out.state === "ok") {
    WL_UI.gift?.(wlPeeked.out, { code, phase: "peek" });
    return wlPeeked.out;
  }
  WL_UI.loading?.("gift");
  const res = await wlCall({ action: "gift_peek", code });
  const out = res && typeof res.state === "string" ? res : { state: "error" };
  if (out.state === "none" || out.state === "used_up" || out.state === "off") wlGiftForget();
  if (out.state === "open") {
    wlGiftForget();
    if (typeof gateUpFromWaitlist === "function") gateUpFromWaitlist("", WL_GIFT_OPEN_SAYS);
    return out;
  }
  WL_UI.gift?.(out, { code, phase: "peek" });
  return out;
}

/** THE GIFT BANNER: a friend's ?gift= link (or one kept on this device) lands on the landing with the friend's banner and
    "claim your invite" as its one button (owner, 2026-11-20: the banner the other person sees; the gift card stays one
    press away). Asked once, here: a dead, used-up or paused invite says so on the banner and the button goes back to
    "join the waitlist"; while sign-up is open the create card opens, as before. Trouble keeps the invite banner (the
    card retries). */
async function wlGiftBanner(code) {
  WL_UI.banner?.("gift");
  const res = await wlCall({ action: "gift_peek", code });
  const out = res && typeof res.state === "string" ? res : { state: "error" };
  wlPeeked = { code, out };
  if (out.state === "none" || out.state === "used_up" || out.state === "off") {
    wlGiftForget();
    WL_UI.banner?.(out.state === "used_up" ? "used" : out.state);
  } else if (out.state === "open") {
    wlGiftForget();
    if (typeof showGate === "function") showGate("up");
    if (typeof gateUpFromWaitlist === "function") gateUpFromWaitlist("", WL_GIFT_OPEN_SAYS);
  }
  return out;
}

/** GIFT, step two: claim it with an email. The invite (and its code) goes to that inbox by email; the answer carries
    neither. No source and no consent: a gift claim joins no mailing list. */
async function wlGiftClaim(code, raw) {
  const email = String(raw || "").trim().toLowerCase();
  if (!looksLikeEmail(email)) {
    const bad = { status: "bad_email" };
    WL_UI.gift?.(bad, { code, phase: "claim", email });
    return bad;
  }
  WL_UI.loading?.("giftclaim");
  const res = await wlCall({ action: "gift", code, email });
  const out = res && typeof res.status === "string" ? res : { status: "error" };
  if (["claimed", "again", "account", "used_up", "none", "open"].includes(out.status)) wlGiftForget();
  if (out.status === "account" && typeof gateUpFromWaitlist === "function") gateUpFromWaitlist(email, WL_GIFT_ACCOUNT_SAYS);
  if (out.status === "open" && typeof gateUpFromWaitlist === "function") gateUpFromWaitlist(email, WL_GIFT_OPEN_SAYS);
  WL_UI.gift?.(out, { code, phase: "claim", email });
  return out;
}

/** THE INVITE NAME. What a person types: trimmed, the first word only, at most 20 characters ("" for nothing). */
function wlCleanName(s) {
  return String(s || "").trim().split(/\s+/)[0].slice(0, 20);
}
/** A first name to suggest from the address, only when it is obvious: "maya.lee@..." -> "Maya". The local part must hold
    a . _ or - and its first piece be 2 to 12 plain letters; anything else ("you@", "mlee93@") suggests nothing. */
function wlNameGuess(email) {
  const local = String(email || "").split("@")[0] || "";
  if (!/[._-]/.test(local)) return "";
  const first = local.split(/[._+-]/)[0];
  return /^[a-z]{2,12}$/i.test(first) ? first[0].toUpperCase() + first.slice(1).toLowerCase() : "";
}
/** Save (or clear, with "") the invite name on the person's own entry. A keepalive request: it is made on the same tap
    that opens Messages. Resolves {ok, name} (name only when the function confirms one). */
async function wlSetName(token, name) {
  const res = await wlCall({ action: "name", token, name }, { keepalive: true });
  const n = res && typeof res.name === "string" && WL_NAME.test(res.name) ? res.name : "";
  return { ok: !!(res && res.ok === true), name: n };
}

/** "Leave the waitlist". Resolves {ok}; on success the stored private link is dropped. */
async function wlLeave(token) {
  const res = await wlCall({ action: "stop", token });
  if (res.ok === true) { wlDrop(WL_SPOT_KEY); return { ok: true }; }
  return { ok: false };
}

/* HAPTICS: A SMALL REWARD FOR MOVING FORWARD (owner, 2026-12-09: "add some tasteful haptics on phone for clicks that
   push them to the next step. almost like they are getting a haptic feedback as a reward for getting on the waitlist").
   Touch screens only, never under prefers-reduced-motion (CLAUDE.md "Motion with a job"), and only on steps forward:
   joining (the email's arrow or the keyboard's Go, once the address looks like one), invite a friend, copy link, claim
   your invite, a dead end's join the waitlist (HAPTIC_FORWARD). Never back, close, an error, sign in or leave.
   - Android (navigator.vibrate): a crisp 12ms tick on a forward press. Joining waits for the spot to be real, then gets
     the reward instead of the tick: a short double, 14ms, a 70ms rest, 28ms.
   - iPhone: Safari has no vibration API. Since iOS 18, a switch control (<input type="checkbox" switch>) ticks the
     Taptic Engine when it flips, and clicking its label flips it, but only inside the tap itself. So an iPhone gets the
     one tick at the press (the join's included) and never the later double. The switch is made here, never displayed
     and hidden from assistive tech; older iPhones and other browsers feel nothing. */
const HAPTIC = (() => {
  const touch = matchMedia("(pointer: coarse)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
  const buzz = typeof navigator.vibrate === "function";
  let sw = null, lastAt = -1e9;
  const on = () => touch.matches && !calm.matches;
  const tick = () => {
    const now = performance.now();
    if (now - lastAt < 250) return;                                // one press, one tick (a click that also submits)
    lastAt = now;
    try {
      if (buzz) { navigator.vibrate(12); return; }
      if (!sw) {
        sw = document.createElement("label");
        sw.setAttribute("aria-hidden", "true");
        sw.style.display = "none";                                 // CSSOM, so the CSP keeps it
        const box = document.createElement("input");
        box.type = "checkbox"; box.tabIndex = -1; box.setAttribute("switch", "");
        sw.append(box);
        document.body.append(sw);
      }
      sw.click();
    } catch { /* no haptics here: fine */ }
  };
  return {
    tap() { if (on()) tick(); },                                   // a forward press, from inside the click itself
    joinPress() { if (on() && !buzz) tick(); },                    // the join's press: iPhones tick now (they can't later)
    win() { if (on() && buzz) { try { navigator.vibrate([14, 70, 28]); } catch { /* fine */ } } },   // the spot is real
  };
})();
const HAPTIC_FORWARD = ".wl-act-go, #wlr-text, #wlr-share, #wlr-copy, #lp-first-cta, #wlg-go";
document.addEventListener("click", (e) => {
  const b = e.target instanceof Element ? e.target.closest(HAPTIC_FORWARD) : null;
  if (b && !b.disabled && b.getAttribute("aria-disabled") !== "true") HAPTIC.tap();
}, true);

/** THE LANDING IS THE ONLY JOIN SCREEN (owner, 2026-12-08, of the "Hi lynxr, save my spot" join card: "i dont want this
    screen to even be an option", and of the join pop-up: "this is the only other page for the waitlist"). Every way that
    used to open that card (a "join the waitlist" link, the sign-in card's switch, "use a different email", the join
    button of a dead invite or a left entry, ?signup=1) closes whatever card is up, the way Back does, and puts the person
    in the landing's own email field, with `email` in it when one came along. The card's markup stays (creator.js still
    names its mode) but nothing shows it. */
function wlToLanding(email) {
  const field = $("lp-email");
  if (!field) return;
  const ready = () => {
    $("lp-join")?.classList.remove("is-done");
    if ($("lp-join-done")) $("lp-join-done").hidden = true;
    if (email) { field.value = email; field.dispatchEvent(new Event("input", { bubbles: true })); }
    $("lp-one")?.scrollIntoView({ block: "start" });
    try { field.focus({ preventScroll: true }); } catch { /* fine */ }
  };
  if (!document.body.classList.contains("gate-on")) { ready(); return; }
  $("gate-back")?.click();                                        // ONE click: a second Back would leave the site
  let n = 0;
  const wait = () => (!document.body.classList.contains("gate-on") || ++n > 90 ? ready() : requestAnimationFrame(wait));
  requestAnimationFrame(wait);
}
/** THE BRIDGE creator.js calls (window.lynxrWaitlist.open). With no email: a friend's invite kept on this device opens
    that invite first (it skips the line, so it beats a place in line), else a stored private link opens the queue page;
    otherwise the landing's email field (wlToLanding), with `email` in it (so a person who typed it on the sign-in card
    does not retype it). A dead invite was dropped when its banner asked, so it never comes back here. */
function wlOpen(email) {
  const addr = typeof email === "string" ? email.trim() : "";
  const gift = addr || (WLTEST && WLTEST.banner !== "gift") ? "" : wlGift();
  if (gift) { wlGiftOpen(gift); return; }
  const stored = addr ? "" : wlStoredSpot();
  if (stored) { wlOpenSpot(stored, {}); return; }
  wlToLanding(addr);
}
/** THE LANDING'S EMAIL FIELD (owner, 2026-12-08, landing mockup main-21: "change this to just the email input"). It joins
    through wlSubmit, the join card's own path: the same address check (a bad one sends nothing), the same request with
    the same consent tag, source and friend's code, the same private link kept on this device and the same "account"
    handling. Then the person lands where the card would have taken them:
    - a brand-new entry: THE QUEUE PAGE (wlSubmit's painter has already drawn it; this shows it, and Back returns);
    - this email already has an account: the landing says so, with a Sign in link that opens the sign-in card with the
      email in it (no join card since 2026-12-08; the bar's own sign in is hidden in this look);
    - anything else (already on the list, limited, paused, offline, trouble): the landing says the card's own line in
      place (WL_UI.joinedSays). Nothing else moves.
    Resolves {out, say}: the join answer, and the line for the landing to show ("" when a card took over or the address
    was refused, which the landing words itself). */
async function wlJoinInline(raw) {
  const email = String(raw || "").trim().toLowerCase();
  const out = await wlSubmit(email);
  if (out.status === "new") { if (typeof showGate === "function") showGate("spot"); return { out, say: "" }; }
  if (out.status === "bad_email") return { out, say: "" };
  return { out, say: WL_UI.joinedSays ? WL_UI.joinedSays(out) : "" };
}
window.lynxrWaitlist = { open: wlOpen, joinInline: wlJoinInline, count: () => wlCall({ action: "count" }, { url: WL_COUNT_FN }),   // count: the landing's live pill (landingFirst 3c), from waitlist_count
  // landingFirst lives outside this wrapper: it gets the join's words and the haptics through here, never by name
  says: (out) => (WL_UI.joinedSays ? WL_UI.joinedSays(out) : ""), haptic: HAPTIC };

/* ===========================================================================================================
   THE WAITLIST SCREENS — the painters (plan ~/.claude/plans/waitlist-referral-queue.md, step 10; the crew line, title,
   Discord link and the invite card from ~/.claude/plans/waitlist-beli-referrals.md, steps B9-B11; the refer screen, the
   queue page and the friend's banner from the owner's simplification, 2026-11-20: "the most simple and easy to follow
   thing ever ... no need for fluff"). The logic above calls WL_UI; these draw. index.html holds the fixed markup
   (#gate-wait, #gate-refer, #gate-spot, #gate-gift, and #lp-invite on the landing); creator.js setGateMode decides which
   block shows. Every server value goes in with textContent; the only nodes made here are plain elements built with DOM
   calls (no markup strings, no style attributes: CSP).
   THE SCREENS
     join card   one field, one button, the legal line.
     queue page  their home while they wait (a page, no card, no app chrome): the small line ("lynxr sent you an email"
                 right after joining, else "coming soon"), the place in line huge, one short line, ONE button, INVITE A
                 FRIEND, then at most two quiet links ("didn't get it? send it again" after a join; "use a different
                 email").
     refer       "+10" huge, its label small, the optional first-name field the first time (plan waitlist-no-confirm B4),
                 INVITE A FRIEND (an sms: link that opens the phone's Messages with the prewritten message and their
                 /join/ link; a computer's share sheet, or "copy your invite link" where there is none), copy link, and
                 "back to my place in line".
     banner      a friend's ?join= / ?gift= link: the landing's one button wrapped in a card with the happy x saying who
                 is inviting them.
   ONE THING MOVES PER SCREEN: #wl-go (join card, only once an email is typed: disabled stops .onb-shim); #wlr-text on a
   phone's refer screen, #wlr-share on a computer's with a share sheet, #wlr-copy without; the queue page's one button;
   #wlg-go on the invite card (once an email is typed) or its one "join the waitlist" dead end; the banner's
   #lp-first-cta (plus the x's single wave as it appears, the bounded exception). "Leave the waitlist?" moves nothing on
   purpose: a destructive choice is never pushed. app.css switches the shimmer off under reduced motion, and the wave
   is never started under it. No confetti: joining is not the first win.
   STATES: join (empty, typing, bad address, joining, limited, paused, offline, trouble, already on the list, account ->
   sign in); queue page (loading, just joined and mailed / not mailed, waiting from a link, an old database's
   unconfirmed = waiting, founding creator, crew, released -> create your account, leave?, left, dead link, limited /
   paused / trouble with "try again"); refer (phone / computer with a share sheet / without, a name to ask (guessed or
   empty), typed invalid, already named -> "change", no token -> no field, copied, copy refused -> the link shown to
   press and hold); banner (named, unnamed, name slow or failing -> "a friend", gift kinds). The C-numbers are the
   plan's copy list (~/.claude/plans/waitlist-copy-review.md).
   =========================================================================================================== */
(function wlPaint() {
  const wait = $("gate-wait"), spotCard = $("gate-spot");
  if (!wait || !spotCard) return;
  const field = $("wl-email"), go = $("wl-go"), form = $("wl-form");
  const num = $("wl-num"), lbl = $("wl-num-lbl"), line = $("wl-line"), batchLine = $("wl-batch");
  const friends = $("wl-friends"), acts = $("wl-acts");
  if (!field || !go || !form || !num || !lbl || !line || !acts) return;
  // optional (the HTML is not cache-stamped, so an old page simply lacks them)
  const titleEl = $("wl-title"), discordRow = $("wl-discord-row"), discordA = $("wl-discord");
  const storyGo = $("wl-story-go"), storyPrev = $("wl-story-prev");        // parked with the story image: absent from the page
  const rBig = $("wlr-big"), rLink = $("wlr-link"), rText = $("wlr-text"), rCopy = $("wlr-copy"), rShare = $("wlr-share"), rSkip = $("wlr-skip");
  const referOk = !!($("gate-refer") && rBig && rLink && rText && rCopy && rSkip);
  line.tabIndex = -1;                                             // focus lands on it when a page has no number

  const SAYS = {
    bad: "Check your email address — it should look like name@example.com.",                          // C12
    access: "This email already has an account.",                                                     // + the landing's Sign in                                  // C120
    limited: "Too many tries from this connection. Wait a few minutes and try again.",
    off: "The waitlist is paused for a moment. Try again later.",
    offline: "That didn't send. Check your connection and try again.",
    trouble: "The waitlist is having trouble right now. Try again in a minute.",
    joining: "Joining…",
    loading: "Loading your place in line…",
    label: "your place in line",                                                                       // C14
    sent: "lynxr sent you an email", onList: "you're on the list",                                     // C126 / C127
    nextBatch: (n) => `You're in the next batch of ${n}.`,                                              // C17
    invite: (k) => `Invite ${k} ${k === 1 ? "friend" : "friends"} to reach the next batch.`,
    inviteFriend: "Invite a friend",                                                                   // C129 / C132
    soon: "coming soon", yourTurn: "it's your turn",                                                   // C105
    moveUpTag: "move up the line",                                                                     // C131
    copyLink: "Copy link", copyInvite: "Copy your invite link",                                        // C132
    copied: "Copied", hold: "Press and hold the link to copy it.",
    nudge: ["+10", " spots per friend who joins"],                                                   // the pop-up's line (owner, 2026-12-08)
    linkCopied: "Link copied. Paste it to a friend.",
    back: "Back to my place in line",                                                                  // C131
    didntGet: "Didn't get it? ",                                                                       // C130
    // the invite name, asked once, just in time (C133 / C134)
    nameSees: (n) => `Friends will see “${n} is inviting you to lynxr”.`,
    nameNone: "Friends will see “A friend is inviting you to lynxr”.",
    nameBad: "Just your first name, using letters.",
    nameSet: (n) => `Friends see “${n} is inviting you”.`,
    crew: "Your crew: ",                                                                               // C42
    crewMore: (k) => ` · ${k} more to become a founding creator`,
    exists: "You're already on the list! We just emailed you the link to your place in line.",          // C125
    existsQuiet: "You're already on the list! The link to your place in line is in your inbox.",
    noMail: "We couldn't send your email just now. Press send it again in a few minutes.",              // C20
    inWord: "You're in",                                                                               // C21
    released: "Your batch is open. Create your account with the email you joined with.",              // C109
    create: "Create your account", needCode: "Need the code? ",
    made: "Already made your account?", signIn: "Sign in",
    left: "You've left the waitlist.", joinAgain: "Join again",                                        // C22
    leaveQ: "Leave the waitlist? You'll lose your place in line.",                                      // C23
    leave: "Leave the waitlist", keep: "Keep my spot",
    dead: "This link doesn't work anymore.", join: "Join the waitlist",                                // C24
    again: "Send it again", againIn: (s) => `Send it again in ${s}s`, other: "Use a different email",
    sentAgain: "Sent again. Check your inbox and spam folder.",
    soonS: (s) => `We sent one moments ago. You can ask for another in ${s} seconds.`,
    retry: "Try again",
    // story image (parked, C44)
    storyShare: "Share to your story", storySave: "Save story image",
    storySaved: "Saved. Post it to your story from your phone.", storyFail: "Couldn't make the image. Try again.",
  };
  const errEl = () => $("err");
  const say = (text) => { const e = errEl(); if (e) e.textContent = text; };
  const busy = (text) => {                                        // the gate's own "working" mark (creator.js gateBusy)
    const e = errEl(); if (!e) return;
    if (typeof gateBusy === "function") gateBusy(e, text); else e.textContent = text;
  };
  const flag = (on) => {                                          // creator.js markInvalid / clearInvalid, when present
    if (on) { if (typeof markInvalid === "function") markInvalid(field, "err"); }
    else if (typeof clearInvalid === "function") clearInvalid(field);
  };
  const mode = (m) => { if (typeof setGateMode === "function") setGateMode(m); };
  const failSays = (status) => (status === "limited" ? SAYS.limited : status === "off" ? SAYS.off
    : navigator.onLine === false ? SAYS.offline : SAYS.trouble);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const linkBtn = (text, onClick) => { const b = el("button", "linkish", text); b.type = "button"; b.addEventListener("click", onClick); return b; };
  const row = (...kids) => { const p = el("p", "gate-other"); p.append(...kids); return p; };
  const primary = (text, onClick) => {                            // a screen's one moving button
    const b = el("button", "btn onb-shim wl-act-go", text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  };
  /* The small line over the big number on the two pages ("coming soon", "you're on the list"). Built once, first in
     each page's .wl-main, so the markup needs nothing new for it. */
  const eyebrow = (block, text) => {
    const main = block?.querySelector(".wl-main");
    if (!main) return;
    let e = main.querySelector(".wl-eyebrow");
    if (!e) { e = el("p", "wl-eyebrow"); main.prepend(e); }
    e.textContent = text;
  };

  /* ---------------- the join card ---------------- */
  let joining = false;
  const ready = () => { go.disabled = joining || !looksLikeEmail(field.value.trim()); };
  const paintWait = () => {
    joining = false;
    go.removeAttribute("aria-busy");
    flag(false);
    ready();
  };
  field.addEventListener("input", () => {
    ready();
    if (field.getAttribute("aria-invalid") === "true" && looksLikeEmail(field.value.trim())) {
      flag(false);
      const e = errEl();
      if (e && e.textContent === SAYS.bad) e.textContent = "";
    }
  });
  /* Enter with the button still disabled does nothing in a browser (no implicit submit), so say why here. */
  field.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !go.disabled || joining) return;
    e.preventDefault();
    say(SAYS.bad);
    flag(true);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (joining) return;
    wlSubmit(field.value);
  });

  /* ---------------- "send it again", with a cooldown on the button ---------------- */
  const cooled = (btn, seconds) => {
    clearInterval(btn._wlT);
    let left = Math.max(0, Math.ceil(Number(seconds) || 0));
    const paint = () => { btn.disabled = left > 0; btn.textContent = left > 0 ? SAYS.againIn(left) : SAYS.again; };
    paint();
    if (left > 0) btn._wlT = setInterval(() => { left -= 1; paint(); if (left <= 0) clearInterval(btn._wlT); }, 1000);
  };

  /* ---------------- the queue page ---------------- */
  let shown = null;                                               // {a, c}: the queue page on screen, for the refer screen's way back
  const clearSpot = () => {
    num.replaceChildren(); num.hidden = true; num.classList.remove("is-word", "is-long", "is-longer");
    lbl.textContent = ""; lbl.hidden = true;
    line.textContent = ""; line.hidden = true;
    if (batchLine) { batchLine.textContent = ""; batchLine.hidden = true; }
    if (friends) { friends.replaceChildren(); friends.hidden = true; }
    if (titleEl) titleEl.hidden = true;
    if (discordRow) discordRow.hidden = true;
    if (discordA) discordA.removeAttribute("href");
    storyFor = null;
    for (const b of acts.querySelectorAll("button")) clearInterval(b._wlT);
    acts.replaceChildren();
  };
  const setNum = (pos) => {
    const sr = el("span", "sr-only", "Your place in line: ");
    const text = "#" + Number(pos).toLocaleString("en-US");
    num.replaceChildren(sr, document.createTextNode(text));
    num.classList.toggle("is-long", text.length >= 5 && text.length < 7);    // "#1,234": a size down (app.css)
    num.classList.toggle("is-longer", text.length >= 7);                    // "#12,345" and up: two sizes down
    num.hidden = false;
    lbl.textContent = SAYS.label;
    lbl.setAttribute("aria-hidden", "true");                      // the number already carries it for a screen reader
    lbl.hidden = false;
  };
  const setLine = (text) => { line.textContent = text; line.hidden = !text; };
  const setBatch = (a) => {
    if (!batchLine) return;
    const pos = Number(a.position), size = Number(a.batch_size), places = Number(a.places);
    let text = "";
    if (pos > 0 && size > 0) {
      if (pos <= size) text = "";                                // no "You're in the next batch of 100." (owner, 2026-12-08: "remove this")
      else if (places > 0) {
        const k = Math.ceil((pos - size) / places);
        if (k <= 20) text = SAYS.invite(k);                       // far back, "invite 12,336 friends" helps nobody: the button says it
      }
    }
    batchLine.textContent = text;
    batchLine.hidden = !text;
  };
  /* "Your crew: N · K more to become a founding creator" (C42): ONE short line, and only once someone has joined with
     their link (no "bring 3 friends" pitch at zero: the button already says it). Every waiting page (since 2026-11-23 there is no unconfirmed one). */
  const setCrew = (a) => {
    if (!friends) return;
    const n = Math.max(0, Number(a.crew ?? a.referrals) || 0), t = Math.max(0, Number(a.title_crew) || 0);
    if (n === 0) { friends.replaceChildren(); friends.hidden = true; return; }
    const tail = a.title === "founding" || t <= 0 || n >= t ? "" : SAYS.crewMore(t - n);
    friends.replaceChildren(document.createTextNode(SAYS.crew), el("strong", "wl-crew-n", n.toLocaleString("en-US")),
      ...(tail ? [document.createTextNode(tail)] : []));
    friends.hidden = false;
  };
  const setTitle = (a) => { if (titleEl) titleEl.hidden = a.title !== "founding"; };
  /* The Discord link: only a link the page itself recognises as a Discord invite (WL_DISCORD), never from the markup. */
  const setDiscord = (a) => {
    if (!discordRow || !discordA) return;
    const ok = typeof a.discord === "string" && WL_DISCORD.test(a.discord);
    if (ok) discordA.href = a.discord; else discordA.removeAttribute("href");
    discordRow.hidden = !ok;
  };
  const codeOf = (a) => { const code = String(a.ref_code || "").toUpperCase(); return WL_CODE.test(code) ? code : ""; };
  const focusOn = (t) => { try { t.focus({ preventScroll: true }); } catch { /* fine */ } };
  const focusCard = () => focusOn(!num.hidden ? num : line);

  /* "Use a different email": forget this device's link and friend's code, back to the join card, the address selected. */
  const otherEmail = () => {
    wlForget();
    // the pop-up just closes and the landing's own field takes the new address (owner, 2026-12-08: "have it just go back
    // to the main landing, no need for this" join card); landingFirst empties the field and focuses it once it is closed
    document.dispatchEvent(new CustomEvent("lynxr:rejoin"));
    wlToLanding("");
  };
  /* In-page moves: no second history entry (showGate pushes one each time it opens the card, and it is open). */
  const toWait = () => wlToLanding("");                           // the landing is the only join screen (wlToLanding)
  const reload = async (token, ctx) => {
    WL_UI.loading("spot");
    const out = await wlSpot(token, ctx);
    paintSpot(out, { token, confirm: !!ctx.confirm, stop: !!ctx.stop });
  };
  /* "Didn't get it? Send it again", right after a join. With the new entry's token (every new join since 2026-11-23)
     it asks for a resend; an answer without one (an older function) asks the join again. The first email's 60 s
     cooldown counts from when it went, not from this paint, so coming Back from the refer screen does not reset it. */
  const againBtn = (c) => {
    const again = linkBtn(SAYS.again, async () => {
      again.disabled = true;
      busy("Sending…");
      if (!c.token) {
        const r = await wlCall({ action: "join", email: c.email, ref: wlRef(), source: SOURCE, consent: CONSENT });
        const sent = (r.status === "new" || r.status === "exists") && r.mailed === true;
        say(sent ? SAYS.sentAgain : r.status === "new" || r.status === "exists" ? SAYS.noMail : failSays(r.status));
        if (sent) c.sentAt = Date.now();
        cooled(again, sent ? 60 : 0);
      } else {
        const r = await wlResend(c.token);
        say(r.ok && r.mailed ? SAYS.sentAgain : r.wait_s ? SAYS.soonS(r.wait_s) : SAYS.noMail);
        if (r.ok && r.mailed) c.sentAt = Date.now();
        cooled(again, r.ok && r.mailed ? 60 : r.wait_s);
      }
    });
    if (c.sentAt) cooled(again, 60 - (Date.now() - c.sentAt) / 1000);
    return again;
  };

  /** Paint an answer on the queue page. `a` is a spot answer ({state, position, ref_code, referrals, crew, title,
      batch_size, places, discord, name}); `c` says where it came from: {token, confirm, stop} for a link,
      {join: true, token, email, mailed, sentAt} for a fresh join ("lynxr sent you an email": the first view). */
  const paintSpot = (a, c) => {
    mode("spot");                                                 // also clears the gate's status line
    clearSpot();
    eyebrow(spotCard, SAYS.soon);
    shown = { a, c };
    const st = a.state;
    if ((st === "waiting" || st === "unconfirmed") && c.stop) {   // opened with the leave link (C23)
      setNum(a.position);
      setTitle(a);
      setLine(SAYS.leaveQ);
      const leave = el("button", "ghost wl-leave", SAYS.leave);
      leave.type = "button";
      leave.addEventListener("click", async () => {
        leave.disabled = true;
        busy("Leaving…");
        const r = await wlLeave(c.token);
        if (r.ok) paintSpot({ state: "left" }, { token: c.token });
        else { leave.disabled = false; say(SAYS.trouble); }
      });
      acts.append(leave, row(linkBtn(SAYS.keep, () => reload(c.token, {}))));
    } else if (st === "waiting" || st === "unconfirmed") {         // "unconfirmed": an old database's word, the same page
      if (c.join) eyebrow(spotCard, c.mailed ? SAYS.sent : SAYS.onList);
      setNum(a.position);
      // no "it's on its way to <address>" line under the number (owner, 2026-12-08: "remove this"); the eyebrow over it
      // still says the email went. A join whose email did not go still says so.
      if (c.join && !c.mailed) setLine(SAYS.noMail);
      setTitle(a);
      setBatch(a);
      setCrew(a);
      setDiscord(a);
      const code = codeOf(a);
      if (code && referOk) acts.append(nudge(), inviteNow(code));
      if (c.join) acts.append(row(document.createTextNode(SAYS.didntGet), againBtn(c)));
      acts.append(row(linkBtn(SAYS.other, otherEmail)));
    } else if (st === "released") {
      eyebrow(spotCard, SAYS.yourTurn);
      num.textContent = SAYS.inWord;
      num.classList.add("is-word");
      num.hidden = false;
      setLine(SAYS.released);
      acts.append(primary(SAYS.create, () => {
        if (typeof gateUpFromWaitlist === "function") gateUpFromWaitlist("", WL_RELEASED_SAYS, { askCode: true });   // C103
      }));
      const again = linkBtn(SAYS.again, async () => {
        again.disabled = true;
        busy("Sending…");
        const r = await wlResend(c.token);
        say(r.ok && r.mailed ? SAYS.sentAgain : r.wait_s ? SAYS.soonS(r.wait_s) : SAYS.noMail);
        cooled(again, r.ok && r.mailed ? 60 : r.wait_s);
      });
      const signIn = linkBtn(SAYS.signIn, () => { mode("in"); $("email")?.focus(); });
      acts.append(row(document.createTextNode(SAYS.needCode), again), row(document.createTextNode(SAYS.made + " "), signIn));
      setDiscord(a);
    } else if (st === "left") {
      setLine(SAYS.left);
      acts.append(primary(SAYS.joinAgain, toWait));
    } else if (st === "none") {
      setLine(SAYS.dead);
      acts.append(primary(SAYS.join, toWait));
    } else {                                                      // limited / off / error: say so, offer a retry
      setLine(failSays(st));
      acts.append(row(linkBtn(SAYS.retry, () => reload(c.token, { confirm: c.confirm ? WL_ARRIVAL.confirm : "", stop: c.stop }))));
    }
    focusCard();
  };

  /* ---------------- the refer screen ----------------
     INVITE A FRIEND (owner, 2026-11-21: the referral goes through Messages). On a phone it is a real link to the
     Messages app with the message already written: iOS reads `sms:&body=…`, Android `sms:?body=…` (both URL-encoded).
     A link, not a script, so the tap itself opens Messages and no in-app browser can swallow it as a popup. On a
     computer with a share sheet (Messages on a Mac) the same words open it; with none, "copy your invite link" is the
     button. The message is WL_SHARE_MSG + the /join/ link, in the creator's own casing (CSS lowercases only what is
     drawn here, never what is sent). Exactly one of #wlr-text / #wlr-share / #wlr-copy wears .onb-shim at a time.
     THE NAME, JUST IN TIME: the first time (an entry this device holds the token of, no name saved yet) one optional
     field, "your first name", prefilled when the address makes it obvious; the same tap on Invite a friend saves it
     (keepalive) and opens Messages. Empty = "a friend". Invalid = a hint, nothing saved, the invite still works. Once
     a name is saved the next visit shows one line and "change" instead. Without a token there is nothing to save it
     on, so no field. */
  const PLATFORM = (() => {
    const ua = navigator.userAgent || "";
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";   // iPadOS asks as a Mac
    if (/Android/i.test(ua)) return "android";
    return "";
  })();
  let shareUrl = "";
  let rCtx = { token: "", name: "", email: "" };                  // whose refer screen this is (paintRefer)
  const shareText = () => `${WL_SHARE_MSG} ${shareUrl}`;
  const smsHref = (body) => (PLATFORM === "ios" ? "sms:&body=" : "sms:?body=") + encodeURIComponent(body);
  const copyLink = async (btn, label) => {
    let ok = false;
    try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(shareUrl); ok = true; } } catch { /* refused */ }
    if (ok) {
      btn.textContent = SAYS.copied;
      clearTimeout(btn._wlC);
      btn._wlC = setTimeout(() => { btn.textContent = label; }, 1500);
      return;
    }
    rLink.hidden = false;                                         // copy refused: show the link to press and hold
    try { getSelection().selectAllChildren(rLink); } catch { /* nothing to select */ }
    say(SAYS.hold);
  };
  /* ONE POP-UP, ONE TAP TO INVITE (owner, 2026-12-08: "how can we combine both the immediate thank you page and the refer
     a friend nudge in one popup", then mockup A, "this good"). The queue card carries the refer screen's promise as one
     line under the number (+10 in the orange) and its button invites straight away, with no second screen: Messages on
     a phone (the sms: link itself, never preventDefault), the share sheet on a computer that has one, and on one that
     does not, the link copied (or shown to press and hold where copying is refused). The tap also tells the landing
     (lynxr:invited) so the guy's reaction changes (landingFirst, THE JOIN POP-UP). */
  const nudge = () => {
    const p = el("p", "wl-nudge");
    p.append(el("b", "", SAYS.nudge[0]), document.createTextNode(SAYS.nudge[1]));
    return p;
  };
  const inviteNow = (code) => {
    shareUrl = wlShareUrl(code);
    const told = () => document.dispatchEvent(new CustomEvent("lynxr:invited"));
    if (PLATFORM) {
      const a = el("a", "btn onb-shim wl-act-go", SAYS.inviteFriend);
      a.href = smsHref(shareText());
      a.addEventListener("click", told);
      return a;
    }
    const b = primary(SAYS.inviteFriend, async () => {
      told();
      if (typeof navigator.share === "function") {
        try { await navigator.share({ title: "lynxr", text: WL_SHARE_MSG, url: shareUrl }); return; }
        catch (e) { if (e && e.name === "AbortError") return; }   // closed the sheet: nothing to do; any other failure copies
      }
      let ok = false;
      try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(shareUrl); ok = true; } } catch { /* refused */ }
      if (ok) {
        b.textContent = SAYS.copied;
        say(SAYS.linkCopied);
        clearTimeout(b._wlC);
        b._wlC = setTimeout(() => { b.textContent = SAYS.inviteFriend; }, 1500);
        return;
      }
      line.textContent = shareUrl;                                // copy refused: the link itself, to press and hold
      line.hidden = false;
      try { getSelection().selectAllChildren(line); } catch { /* nothing to select */ }
      say(SAYS.hold);
    });
    return b;
  };
  /* ...and it closes like a pop-up: its x, Escape, or a click outside the card all do what gate-back does (creator.js:
     Back when the gate pushed a history entry, else hideGate). */
  const popUp = () => document.body.classList.contains("home") && document.body.classList.contains("gate-on")
    && document.body.classList.contains("wl-page");
  const popClose = () => $("gate-back")?.click();
  $("wl-pop-x")?.addEventListener("click", popClose);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && popUp()) { e.preventDefault(); popClose(); } });
  $("gate")?.addEventListener("click", (e) => { if (popUp() && e.target === e.currentTarget) popClose(); });
  const nForm = $("wlr-name-form"), nField = $("wlr-name"), nHint = $("wlr-name-hint");
  const nSet = $("wlr-name-set"), nSays = $("wlr-name-says"), nChange = $("wlr-name-change");
  const nameOk = !!(nForm && nField && nHint && nSet && nSays && nChange);
  const nameHint = () => {
    const v = wlCleanName(nField.value);
    const bad = v !== "" && !WL_NAME.test(v);
    nHint.textContent = v === "" ? SAYS.nameNone : bad ? SAYS.nameBad : SAYS.nameSees(v);
    nHint.classList.toggle("is-bad", bad);
    if (bad) nField.setAttribute("aria-invalid", "true"); else nField.removeAttribute("aria-invalid");
  };
  const paintName = () => {
    if (!nameOk) return;
    const named = WL_NAME.test(rCtx.name);
    nForm.hidden = !rCtx.token || named;
    nSet.hidden = !rCtx.token || !named;
    if (!rCtx.token) return;
    if (named) { nSays.textContent = SAYS.nameSet(rCtx.name); return; }
    nField.value = wlNameGuess(rCtx.email);
    nameHint();
  };
  /* Save what the field says, when it is showing, changed, and either a valid name or empty (clearing). Never awaited
     by the caller: the tap that calls it goes on to open Messages (or the share sheet) at once. */
  const saveName = () => {
    if (!nameOk || nForm.hidden || !rCtx.token) return;
    const ctx = rCtx;
    const v = wlCleanName(nField.value);
    if (v !== "" && !WL_NAME.test(v)) return;
    if (v === (ctx.saving ?? ctx.name)) return;                   // unchanged, or the same value already on its way
    ctx.saving = v;
    wlSetName(ctx.token, v).then((r) => {
      if (ctx.saving === v) delete ctx.saving;
      if (!r.ok) return;
      ctx.name = r.name;
      if (shown && shown.c && shown.c.token === ctx.token) shown.a.name = r.name;   // the next visit shows the named line
    });
  };
  const paintRefer = (code, ctx) => {
    if (!referOk) return;
    const c = ctx || {};
    rCtx = { token: WL_TOKEN.test(String(c.token || "")) ? c.token : "", name: WL_NAME.test(String(c.name || "")) ? c.name : "",
      email: String(c.email || "") };
    shareUrl = wlShareUrl(code);
    mode("refer");
    eyebrow($("gate-refer"), SAYS.moveUpTag);
    rLink.textContent = shareUrl;
    rLink.hidden = true;
    const phone = !!PLATFORM;
    const sheet = !phone && !!rShare && typeof navigator.share === "function";
    if (phone) rText.href = smsHref(shareText()); else rText.removeAttribute("href");
    rText.textContent = SAYS.inviteFriend;
    rText.hidden = !phone;
    if (rShare) { rShare.textContent = SAYS.inviteFriend; rShare.hidden = !sheet; }
    const copyFirst = !phone && !sheet;                           // a computer with no share sheet: copying IS the invite
    rCopy.className = copyFirst ? "btn onb-shim wl-r-go" : "ghost wl-r-alt";
    rCopy.textContent = rCopy.dataset.label = copyFirst ? SAYS.copyInvite : SAYS.copyLink;
    // no second "copy link" button (owner, 2026-12-08: "remove this"): it shows only where copying IS the invite (a
    // computer with no share sheet); a share sheet that fails still falls back to copying, and then it appears
    rCopy.hidden = !copyFirst;
    rSkip.textContent = SAYS.back;
    paintName();
    focusOn(rBig);
  };
  if (referOk) {
    rText.addEventListener("click", () => saveName());           // never preventDefault: the link itself opens Messages
    rCopy.addEventListener("click", () => { saveName(); copyLink(rCopy, rCopy.dataset.label || SAYS.copyLink); });
    rShare?.addEventListener("click", async () => {
      saveName();
      try { await navigator.share({ title: "lynxr", text: WL_SHARE_MSG, url: shareUrl }); }
      catch (e) { if (!e || e.name !== "AbortError") { rCopy.hidden = false; copyLink(rCopy, rCopy.dataset.label || SAYS.copyLink); } }
    });
    rSkip.addEventListener("click", () => { if (shown) paintSpot(shown.a, shown.c); });
  }
  if (nameOk) {
    nField.addEventListener("input", nameHint);
    nForm.addEventListener("submit", (e) => e.preventDefault());   // never a real submit (form-action 'none')
    nField.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      saveName();
      nField.blur();
    });
    nChange.addEventListener("click", () => {
      nSet.hidden = true;
      nForm.hidden = false;
      nField.value = rCtx.name;
      nameHint();
      nField.focus();
      try { nField.select(); } catch { /* fine */ }
    });
  }

  /* ---------------- a friend's link and the invite card on the landing ----------------
     A FRIEND'S LINK (?join=, owner 2026-12-09: "lets go with 13-sticky-note") is the landing as it is, plus a sticky
     note beside him ("psst. a friend invited you", index.html #lp-sticky, app.css) and its line for screen readers.
     The email field stays; the kept share code rides along on the join (wlSubmit), so joining still moves the friend up.
     THE INVITE CARD (?gift=, and a used, broken or paused link; C111, C112): the page's one button (#lp-first-cta) inside
     a card that says what the link is. The video above makes room for it (body.wl-invited in app.css). The x is a live
     glass x in its happy "giggle" face (avatar.js; no looping mood) and waves ONCE for a working invite: never under
     reduced motion, never twice in one page load. The button runs creator.js's [data-gate="wait"] -> wlOpen. */
  const inv = $("lp-invite"), invT = $("lp-invite-t"), invS = $("lp-invite-s"), cta = $("lp-first-cta");
  const BANNER = {
    gift: () => ["A friend gave you an invite", "Skip the waitlist and make your account now.", "Claim your invite"],   // C111
    used: () => ["This invite has been used", "You can still join the waitlist.", SAYS.join],                  // C112
    none: () => ["This invite link doesn't work", "You can still join the waitlist.", SAYS.join],
    off: () => ["Invites are paused right now", "You can still join the waitlist.", SAYS.join],
  };
  const wave = () => {
    if (inv.dataset.waved || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const x = inv.querySelector(".lp-invite-x .lx-guy");
    if (!x || typeof window.lynxrGesture !== "function") return;
    inv.dataset.waved = "1";
    // the gesture is one-shot (0.7 s); taking its class off lets the arm settle back into the giggle pose
    x.addEventListener("animationend", () => window.lynxrGesture(x, null), { once: true });
    window.lynxrGesture(x, "hello");
  };
  WL_UI.banner = (kind) => {
    // a working invite (not a used, broken or paused one): the guy turns into the Office clip once (THE INVITE MORPH)
    document.body.classList.toggle("wl-invite-ok", kind === "join" || kind === "gift");
    if (kind === "join") {
      const note = $("lp-sticky"), sr = $("lp-sticky-sr");
      if (note) note.hidden = false;
      if (sr) sr.hidden = false;
      document.body.classList.add("wl-invite-join");
      return;
    }
    if (!BANNER[kind] || !inv || !invT || !invS || !cta) return;
    const b = BANNER[kind]();
    invT.textContent = b[0];
    invS.textContent = b[1];
    cta.textContent = b[2];
    inv.hidden = false;
    /* the landing's email field steps aside: the invite card keeps its one button */
    cta.hidden = false;
    if ($("lp-join-row")) $("lp-join-row").hidden = true;
    inv.parentElement.classList.add("is-invited");
    document.body.classList.add("wl-invited");
    if (kind === "gift") wave();
  };


  /* ---------------- the story image (B10) — PARKED 2026-11-20 ----------------
     The owner asked for the simplest flow ("no need for fluff"), so the refer screen offers text and copy only and the
     story button is gone from the page. The renderer stays, unreached (storyGo is null without #wl-story-go): add that
     button back to #gate-refer and call setStory(answer) from paintRefer to bring it back.
     A 1080x1920 PNG drawn by the browser on a <canvas> (the canvas API is not governed by the CSP; img-src has no
     blob: or data:, so the image is NEVER put in an <img>: the preview, fixture only, is the canvas itself). The x is
     drawn with paths from /favicon.svg's geometry (no image load); the font is the self-hosted Albert Sans. The copy is
     lowercased at draw time (CSS cannot reach a canvas; the source keeps its case); the link keeps its capitals.
     Rendered ahead of the tap, so navigator.share still has the click's user activation. Nothing is sent anywhere. */
  const STORY = { im: "I'm", line: "in line for lynxr", title: "Founding creator", join: "Join with my link" };   // C45
  const FACE = '"Albert Sans", system-ui, sans-serif';
  let storyFor = null;                                            // {position, code, title} of the card on screen
  const storyCache = { key: "", blob: null };
  const storyKey = (d) => `${d.position}|${d.code}|${d.title || ""}`;
  const rrPath = (x, y, w, h, r) => {
    const p = new Path2D();
    p.moveTo(x + r, y);
    p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r);
    p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r);
    p.closePath();
    return p;
  };
  async function wlStoryRender(d) {
    try { await Promise.all([document.fonts.load(`800 100px "Albert Sans"`), document.fonts.load(`600 100px "Albert Sans"`)]); }
    catch { /* system-ui stands in */ }
    const cv = document.createElement("canvas");
    cv.width = 1080; cv.height = 1920;
    const ctx = cv.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    const low = (c) => String(c).toLowerCase();
    // background: tinted ink, never pure black
    const bg = ctx.createLinearGradient(0, 0, 0, 1920);
    bg.addColorStop(0, "#2a1846"); bg.addColorStop(0.6, "#120c22"); bg.addColorStop(1, "#0c0a18");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1080, 1920);
    const glow = (x, y, r, c) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
    };
    glow(540, 520, 700, "rgba(123,97,255,0.35)");
    glow(160, 1500, 600, "rgba(255,126,184,0.18)");
    // the lynxr guy (the logo since 2026-11-23: the kit v3 circle and ^^, viewBox 0 0 400 400), 1x, centred at (540, 400)
    if (typeof Path2D === "function") {
      ctx.save();
      ctx.translate(540, 400); ctx.translate(-200, -205);
      ctx.fillStyle = "#F2F2F0";   // the logo white (owner 2026-11-25: soft white, every logo)
      ctx.fill(new Path2D("M50,205 A150,150 0 1 1 350,205 A150,150 0 1 1 50,205 Z"));
      ctx.beginPath();
      ctx.moveTo(108.5, 227.5); ctx.lineTo(142.2, 182.5); ctx.lineTo(176, 227.5);
      ctx.moveTo(224, 227.5); ctx.lineTo(257.8, 182.5); ctx.lineTo(291.5, 227.5);
      ctx.strokeStyle = "#141414"; ctx.lineWidth = 22.5; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
      ctx.restore();
    }
    // the glass panel
    const panel = rrPath(96, 640, 888, 760, 64);
    ctx.fillStyle = "rgba(18,16,32,0.62)"; ctx.fill(panel);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(246,244,255,0.14)"; ctx.stroke(panel);
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    const text = (t, y, font, color) => { ctx.font = font; ctx.fillStyle = color; ctx.fillText(t, 540, y); };
    text(low(STORY.im), 760, `600 64px ${FACE}`, "#cdc8e2");
    const big = "#" + Number(d.position).toLocaleString("en-US");
    let size = 360;
    for (; size > 160; size -= 10) { ctx.font = `800 ${size}px ${FACE}`; if (ctx.measureText(big).width <= 760) break; }
    text(big, 1060, `800 ${size}px ${FACE}`, "#f6f4ff");
    text(low(STORY.line), 1180, `600 64px ${FACE}`, "#cdc8e2");
    const pill = (label, cy, h, padX, font, fill, stroke, lw) => {
      ctx.font = font;
      const w = Math.min(1000, ctx.measureText(label).width + padX * 2);
      const p = rrPath(540 - w / 2, cy - h / 2, w, h, h / 2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(p); }
      ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke(p);
      ctx.textBaseline = "middle"; ctx.fillStyle = "#f6f4ff"; ctx.fillText(label, 540, cy + 2);
      ctx.textBaseline = "alphabetic";
    };
    if (d.title === "founding") pill(low(STORY.title), 1290, 84, 36, `600 44px ${FACE}`, null, "rgba(246,244,255,0.5)", 3);
    // below the panel: the link, with its capitals (content). Nothing important above y 250 or below y 1690.
    text(low(STORY.join), 1530, `500 44px ${FACE}`, "#aca6c6");
    const url = `${location.host}/?join=${d.code}`;
    let us = 52;
    for (; us > 30; us -= 2) { ctx.font = `600 ${us}px ${FACE}`; if (ctx.measureText(url).width <= 920) break; }
    pill(url, 1622, 104, 40, `600 ${us}px ${FACE}`, "rgba(246,244,255,0.08)", "rgba(246,244,255,0.18)", 2);
    return cv;
  }
  const storyBlob = async (d) => {
    const key = storyKey(d);
    if (storyCache.key === key && storyCache.blob) return storyCache.blob;
    const cv = await wlStoryRender(d);
    const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    if (!blob) throw new Error("no blob");
    storyCache.key = key; storyCache.blob = blob;
    return blob;
  };
  const canShareFiles = () => {
    try { return !!navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] }); } catch { return false; }
  };
  const setStory = (a) => {
    if (!storyGo) return;
    const code = String(a.ref_code || "").toUpperCase();
    const pos = Number(a.position);
    if (!WL_CODE.test(code) || !(pos > 0)) { storyGo.hidden = true; return; }
    storyFor = { position: pos, code, title: a.title === "founding" ? "founding" : null };
    storyGo.textContent = canShareFiles() ? SAYS.storyShare : SAYS.storySave;
    storyGo.hidden = false;
    const want = storyFor;
    const ahead = () => { if (storyFor === want) storyBlob(want).catch(() => { /* rendered again on the tap */ }); };
    if (typeof requestIdleCallback === "function") requestIdleCallback(ahead, { timeout: 1500 }); else setTimeout(ahead, 200);
    if (WLTEST && WLTEST.name === "story" && storyPrev) {        // fixture only: the image itself, in the card
      wlStoryRender(want).then((cv) => { if (storyFor !== want) return; cv.setAttribute("aria-hidden", "true"); storyPrev.replaceChildren(cv); storyPrev.hidden = false; });
    }
  };
  storyGo?.addEventListener("click", async () => {
    const d = storyFor;
    if (!d) return;
    let blob;
    try { blob = await storyBlob(d); } catch { say(SAYS.storyFail); return; }
    const file = new File([blob], `lynxr-waitlist-${d.position}.png`, { type: "image/png" });
    let shareable = false;
    try { shareable = !!navigator.canShare?.({ files: [file] }); } catch { shareable = false; }
    if (shareable) {
      try { await navigator.share({ files: [file], title: "lynxr" }); return; }     // files only: some targets refuse text + files
      catch (e) { if (e && e.name === "AbortError") return; }                         // anything else: save it instead
    }
    try {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = file.name; link.hidden = true;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      say(SAYS.storySaved);
    } catch { say(SAYS.storyFail); }
  });
  /* ---------------- the invite card (B11): a friend's ?gift= link ----------------
     Peek: ok -> the form (one field, one moving button once an address is typed); used up / dead / paused -> one line and
     one moving "join the waitlist"; limited / trouble -> say so, "try again". Claim: claimed / again -> "check your email"
     and three quiet actions; busy -> the dead end; account / open -> creator.js has already switched to the create card. */
  const gift = $("gate-gift"), gBig = $("wlg-big"), gLbl = $("wlg-lbl"), gLine = $("wlg-line"), gForm = $("wlg-form");
  const gField = $("wlg-email"), gGo = $("wlg-go"), gPromise = $("wlg-promise"), gActs = $("wlg-acts");
  const giftOk = !!(gift && gBig && gLbl && gLine && gForm && gField && gGo && gActs);
  const GIFT = {
    used: "This invite has been used. You can still join the waitlist.",                               // C49
    dead: "This invite link doesn't work.",
    off: "Invites are paused right now. You can still join the waitlist.",
    busy: "Lots of invites are being claimed today. Try again tomorrow, or join the waitlist.",
    opening: "Opening your invite…", claiming: "Claiming…", sending: "Sending…",                        // C47
    check: "Check your email",                                                                         // C48
    sent: (email) => `Your invite is on its way to ${email}. Open it to make your account. It's held for 14 days.`,
    again: "You've already claimed an invite. We've emailed it to you again.",
    againQuiet: "You've already claimed an invite. It's in your inbox.",
    makeNow: "Make my account now",
  };
  let gCode = "", gEmail = "", gClaiming = false;
  const gText = giftOk ? { big: gBig.textContent, lbl: gLbl.textContent, line: gLine.textContent } : null;
  if (giftOk) gLine.tabIndex = -1;
  const gReady = () => { if (giftOk) gGo.disabled = gClaiming || !looksLikeEmail(gField.value.trim()); };
  const gFlag = (on) => {
    if (on) { if (typeof markInvalid === "function") markInvalid(gField, "err"); }
    else if (typeof clearInvalid === "function") clearInvalid(gField);
  };
  const gFocus = () => { const t = gBig && !gBig.hidden ? gBig : gLine; try { t.focus({ preventScroll: true }); } catch { /* fine */ } };
  /* "Join the waitlist" from a dead invite: the person's own spot if this device has one, else the wait card. In-card
     move, so no second history entry; never back to the invite (a "busy" code is still kept for tomorrow). */
  const giftToWait = () => {
    const stored = wlStoredSpot();
    if (stored) { wlOpenSpot(stored, {}); return; }
    toWait();
  };
  const gReset = () => {
    gBig.textContent = gText.big; gBig.hidden = true;
    gLbl.textContent = gText.lbl; gLbl.hidden = true;
    gLine.textContent = ""; gLine.hidden = true;
    gForm.hidden = true;
    if (gPromise) gPromise.hidden = true;
    gActs.replaceChildren();
  };
  const gDeadEnd = (text) => {
    gReset();
    gLine.textContent = text; gLine.hidden = false;
    gActs.append(primary(SAYS.join, giftToWait));
  };
  const gFormState = () => {
    gReset();
    gBig.hidden = false; gLbl.hidden = false;
    gLine.textContent = gText.line; gLine.hidden = false;
    gForm.hidden = false;
    if (gPromise) gPromise.hidden = false;
    gClaiming = false;
    gGo.removeAttribute("aria-busy");
    gReady();
  };
  const paintGift = (a, c) => {
    if (!giftOk) return;
    gCode = c.code || gCode;
    if (c.email) gEmail = c.email;
    const st = c.phase === "peek" ? a.state : a.status;
    if (st === "account" || st === "open") return;                // creator.js has opened the create card (C50 / C51)
    gClaiming = false;
    gGo.removeAttribute("aria-busy");
    if (c.phase === "peek") say("");
    if (st === "ok") { gFormState(); gFocus(); return; }
    if (st === "used_up") { gDeadEnd(GIFT.used); gFocus(); return; }
    if (st === "none") { gDeadEnd(GIFT.dead); gFocus(); return; }
    if (st === "off") { gDeadEnd(GIFT.off); gFocus(); return; }
    if (st === "busy") { say(""); gDeadEnd(GIFT.busy); gFocus(); return; }
    if (st === "bad_email") { gReady(); say(SAYS.bad); gFlag(true); gField.focus(); return; }
    if (st === "claimed" || st === "again") {
      gReset();
      say("");
      const mailed = a.mailed === true;
      gBig.textContent = GIFT.check; gBig.hidden = false;
      gLine.textContent = st === "claimed" ? (mailed ? GIFT.sent(gEmail) : SAYS.noMail) : (mailed ? GIFT.again : GIFT.againQuiet);
      gLine.hidden = false;
      const again = linkBtn(SAYS.again, async () => {
        again.disabled = true;
        await wlGiftClaim(gCode, gEmail);                             // answered "again": this card repaints itself
      });
      const now = linkBtn(GIFT.makeNow, () => {
        if (typeof gateUpFromWaitlist === "function") gateUpFromWaitlist(gEmail, WL_GIFT_READY_SAYS, { askCode: true });   // C52
      });
      const other = linkBtn(SAYS.other, () => { gFormState(); gField.focus(); gField.select(); });
      gActs.append(row(again), row(now), row(other));
      if (mailed) cooled(again, 60);                                  // an email just went
      gFocus();
      return;
    }
    // limited / error: on the claim the form stays as it was; on the peek, a retry
    if (c.phase === "claim") { gReady(); say(failSays(st)); return; }
    gReset();
    gLine.textContent = failSays(st); gLine.hidden = false;
    gActs.append(row(linkBtn(SAYS.retry, () => wlGiftOpen(gCode))));
    gFocus();
  };
  if (giftOk) {
    gField.addEventListener("input", () => {
      gReady();
      if (gField.getAttribute("aria-invalid") === "true" && looksLikeEmail(gField.value.trim())) {
        gFlag(false);
        const e = errEl();
        if (e && e.textContent === SAYS.bad) e.textContent = "";
      }
    });
    gField.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !gGo.disabled || gClaiming) return;
      e.preventDefault();
      say(SAYS.bad);
      gFlag(true);
    });
    gForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (gClaiming) return;
      wlGiftClaim(gCode, gField.value);
    });
  }
  WL_UI.gift = (out, ctx) => paintGift(out || {}, ctx || {});

  WL_UI.loading = (what) => {
    if (what === "gift") {
      if (giftOk) { gReset(); gFlag(false); }
      busy(GIFT.opening);
      return;
    }
    if (what === "giftclaim") {
      if (!giftOk) return;
      gClaiming = true;
      if (!gForm.hidden) { gGo.disabled = true; gGo.setAttribute("aria-busy", "true"); busy(GIFT.claiming); }
      else busy(GIFT.sending);
      return;
    }
    if (what === "join") {
      joining = true;
      go.disabled = true;
      go.setAttribute("aria-busy", "true");
      busy(SAYS.joining);
      return;
    }
    clearSpot();
    eyebrow(spotCard, SAYS.soon);
    busy(SAYS.loading);
  };
  WL_UI.wait = () => paintWait();
  /* THE CARD'S LINE FOR A JOIN ANSWER THAT IS NOT A BRAND-NEW ENTRY. One mapping, used by the card (WL_UI.joined below) and
     by the landing's email field (wlJoinInline), so the two never say different things. */
  const joinedSays = (out) => (out.status === "account" ? SAYS.access : out.status === "bad_email" ? SAYS.bad
    : out.status === "exists" ? (out.mailed ? SAYS.exists : SAYS.existsQuiet) : failSays(out.status));
  WL_UI.joinedSays = joinedSays;
  /* A new join lands on the queue page itself, its first view saying "lynxr sent you an email" (owner, 2026-11-21; D1):
     one screen, one button, Invite a friend. The refer screen no longer opens by itself. */
  WL_UI.joined = (out, email) => {
    joining = false;
    go.removeAttribute("aria-busy");
    ready();
    const s = out.status;
    if (s === "account") { say(joinedSays(out)); return; }        // no password box from the waitlist (owner, 2026-11-20)
    if (s === "bad_email") { say(joinedSays(out)); flag(true); field.focus(); return; }
    if (s === "new") {
      const a = { state: "waiting", position: out.position, ref_code: out.ref_code, referrals: 0,
        batch_size: out.batch_size, places: out.places };
      const c = { join: true, token: WL_TOKEN.test(String(out.token || "")) ? out.token : "", email,
        mailed: out.mailed === true, sentAt: out.mailed === true ? Date.now() : 0 };
      paintSpot(a, c);
      return;
    }
    say(joinedSays(out));                                         // already on the list, limited, paused, offline, trouble
  };
  WL_UI.spot = (out, ctx) => paintSpot(out, ctx || {});
})();

/** A FRIEND'S SHARE CODE: the sticky note on the landing (owner, 2026-12-09: "lets go with 13-sticky-note"). It always
    says "a friend" (owner, 2026-12-08: "have it just be a friend"), so no name is looked up; the code itself is already
    kept (wlRef) and rides along on the join. */
function wlJoinBanner() {
  WL_UI.banner?.("join");
}

/** On DOMContentLoaded, which fires AFTER the deferred creator.js has run (it owns showGate and the session).
    Who lands where, first match wins: a signed-in creator -> the app (creator.js); a ?spot= link -> the queue page; a
    friend's invite (?gift=, or one kept here) -> the landing with the invite banner; a card creator.js already opened
    for a link (release / invite / brief link) or a confirmation / provider return in the #fragment -> left alone; this
    device keeps their spot link -> THE QUEUE PAGE (a returning waitlister never sees the marketing page again); a
    friend's share code (?join=, or kept 30 days) -> the landing with the friend's banner. */
function wlBoot() {
  if (!$("gate-wait")) return;                                  // no waitlist markup on this page: nothing to do
  if (WLTEST) {
    if (WLTEST.kind === "banner") {
      if (WLTEST.banner === "gift") wlGiftBanner("ABCDEFGH"); else wlJoinBanner("ABCDEFGH");
      return;
    }
    const press = () => { if (WLTEST.pressInvite) $("wl-acts")?.querySelector(".wl-act-go")?.click(); };
    if (WLTEST.kind === "spot") {
      wlOpenSpot(WL_TEST_TOKEN, { stop: WLTEST.name === "stop" }).then(press);
      return;
    }
    if (WLTEST.kind === "gift") {
      wlGiftOpen("ABCDEFGH").then((out) => { if (WLTEST.claimNow && out.state === "ok") wlGiftClaim("ABCDEFGH", "friend@example.invalid"); });
      return;
    }
    wlOpen("");                                                   // the landing's field (the only join screen)
    if (WLTEST.name !== "wait" && WLTEST.name !== "wait-ref") {   // the answer, joined through that field
      const f = $("lp-join"), i = $("lp-email");
      if (f && i) { i.value = WLTEST.as; i.dispatchEvent(new Event("input", { bubbles: true })); f.requestSubmit(); }
      let n = 0; const later = () => ($("wl-acts")?.querySelector(".wl-act-go") || ++n > 40 ? press() : setTimeout(later, 100));
      later();
    }
    return;
  }
  let signedIn = false;
  try { signedIn = !!localStorage.getItem("lynxr_creator_session"); } catch { /* treat as signed out */ }
  if (signedIn) return;                                         // a signed-in creator lands in the app, not on the waitlist
  if (WL_ARRIVAL.spot) { wlOpenSpot(WL_ARRIVAL.spot, { confirm: WL_ARRIVAL.confirm, stop: WL_ARRIVAL.stop }); return; }
  const gift = wlGift();
  if (gift) { wlGiftBanner(gift); return; }
  if (document.body.classList.contains("gate-on")) return;      // creator.js opened the card for a link: that wins
  if (/access_token|refresh_token|error/.test(location.hash)) return;
  const kept = wlStoredSpot();
  if (kept) { wlOpenSpot(kept, {}); return; }
  const ref = wlRef();
  if (ref) wlJoinBanner(ref);
}
if (document.readyState === "complete") wlBoot();
else document.addEventListener("DOMContentLoaded", wlBoot);
})();


/* THE LANDING'S FIRST SCREEN AND FOOTER, ALIVE (owner, 2026-12-08: landing mockups 11 and main-21, "lets make this the
   real site now"; plan ~/.claude/plans/lynxr-two-screen-landing.md). It replaces THE HERO PLAYS and the easter eggs, whose
   markup left the landing the same day. Four parts, one loop:
   1. THE TWO GUYS, always the circle with ^^ and never a mouth (BRAND.md); only the ^^ move.
      - THE HOST (index.html #lp-guy): his ^^ follow a mouse. With no mouse in the last 3 s he glances in turn at the email
        field (the friend's button when a banner shows), at you, at the big word and at you, 2.4 s each. While the field
        is hovered or has focus he looks at it and his ^^ lift (BRAND.md: he "comes alive on hover, focus"). When the
        meme appears he looks at it for 0.9 s.
      - THE FOOTER'S GUY (#lp-foot-guy): his ^^ follow a mouse; otherwise he glances at you, at the links, at you and to
        the left, 2.6 s each.
      - Both blink every 1.5-3.5 s, sometimes twice (owner, 2026-11-30: "a bit more frequent").
   2. THE WORD in "Turn ___ into your script" cycles through ten formats, forever, at the owner's request: every 2 s, one
      460ms crossfade (30% travel, a 2px blur that clears), the blank's width gliding on the same curve. Hover or
      keyboard focus on the line holds it (no tap-to-pin: owner, 2026-12-08). It stops
      off screen, in a hidden tab, while the meme shows, while a card covers the page, and under reduced motion (one
      word, "a storytime").
   3. THE MEME. Desktop: app.css shows it at the field's left on hover of the field or its submit, or focus inside it;
      here the word holds and the host glances at it; Escape sends it away until the pointer and focus leave. Touch
      screens: once per page load, after ~2 s of stillness with the field wholly on screen and not being typed in, it
      shows beside him (a wide touch screen: beside the field); any scroll, tap or key sends it away.
   4. THE EMAIL FIELD (owner: "change this to just the email input"). It joins through the join card's own code
      (window.lynxrWaitlist.joinInline). Empty: "Add your email first."; malformed: "That email doesn't look right.
      Check it and try again." (nothing is sent; aria-invalid). Valid: "Joining…" while the answer comes; then a
      brand-new entry is on the queue page (the field shows its success line here, for when they come back), an email
      that already has access is on the join card, and any other answer is said here in the card's own words.
   Only what is on screen does anything; the loop pauses in a hidden tab, idles twice a second while a card covers the
   page, and stops for good once enterApp() (creator.js) has removed #lp-main. Every write is CSSOM, a class, an
   attribute or the Web Animations API (the CSP drops style attributes). */
(function landingFirst() {
  const $ = (id) => document.getElementById(id);
  const first = $("lp-one");
  if (!first) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const body = document.body;
  const MAX_X = 30, MAX_Y = 22, LIFT = 7;   // the ^^ travel, in the svg's own units (its viewBox is 320 wide)
  const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; };
  const wholly = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; };
  const form = $("lp-join"), input = $("lp-email"), go = $("lp-join-go"), done = $("lp-join-done");
  const note = $("lp-join-note"), msg = $("lp-join-msg"), joinRow = $("lp-join-row"), cta = $("lp-first-cta");

  /* ---- 1. the guys */
  const make = (id) => {
    const el = $(id), face = el && el.querySelector(".lp-guy-face");
    if (!face) return null;
    const g = {
      el, ex: 0, ey: 0, tx: 0, ty: 0, lift: 0, up: 0, blinkAt: 0, lookAt: 0, look: 0, holdEl: null, holdTill: 0,
      // aim at a point on screen: full deflection once the point is a couple of his own widths away
      at(x, y) {
        const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const vx = x - cx, vy = y - cy, d = Math.hypot(vx, vy) || 1, k = Math.min(1, d / (r.width * 2.2 + 60));
        g.tx = (vx / d) * k; g.ty = (vy / d) * k;
      },
      aim(dx, dy) { g.tx = dx; g.ty = dy; },   // -1..1 on each axis
      step(dt) {
        if (calm.matches) { g.ex = 0; g.ey = 0; g.up = g.lift; }
        else {
          const k = 1 - Math.pow(0.5, (dt * 1000) / 90);
          g.ex += (g.tx - g.ex) * k; g.ey += (g.ty - g.ey) * k; g.up += (g.lift - g.up) * k;
        }
        face.style.transform = `translate(${(g.ex * MAX_X).toFixed(2)}px, ${(g.ey * MAX_Y - g.up * LIFT).toFixed(2)}px)`;
      },
      blink() { el.classList.add("is-blink"); setTimeout(() => el.classList.remove("is-blink"), 130); },
      hold(target, ms) { g.holdEl = target; g.holdTill = performance.now() + ms; },   // a short look at something
    };
    return g;
  };
  const host = make("lp-guy"), foot = make("lp-foot-guy");
  const word = first.querySelector(".lp-one-word"), cols = document.querySelector("#site-footer .lp-foot-cols");
  const action = () => (joinRow && !joinRow.hidden ? form : cta);   // a friend's banner shows its button instead of the field
  const P = { x: 0, y: 0, t: -1e9, mouse: false, in: false };      // the pointer: only a mouse is followed
  const track = (e) => { P.x = e.clientX; P.y = e.clientY; P.t = performance.now(); P.mouse = e.pointerType === "mouse"; P.in = true; };
  addEventListener("pointermove", track, { passive: true });
  addEventListener("pointerdown", track, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { P.in = false; });
  const mouseLive = (now) => P.in && P.mouse && now - P.t < 3000;
  // On a computer (owner, 2026-12-08: "for the desktop, have the eyes just start in the middle and then follow the
  // cursor"): no glances there. Both guys look straight ahead until the mouse moves, then keep looking at the cursor,
  // even when it stops, and go back to the middle when it leaves the window. Phones keep the glances.
  const deskEyes = matchMedia("(hover: hover) and (pointer: fine)");
  const deskLook = (g) => { if (P.in && P.mouse) g.at(P.x, P.y); else g.aim(0, 0); };
  let actHov = false, actFoc = false;
  for (const el of [form, cta]) {
    if (!el) continue;
    el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") actHov = true; });
    el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") actHov = false; });
    el.addEventListener("focusin", () => { actFoc = true; });
    el.addEventListener("focusout", (e) => { if (!el.contains(e.relatedTarget)) actFoc = false; });
  }
  const blinks = (g, now) => {
    if (calm.matches) return;
    if (!g.blinkAt) g.blinkAt = now + 1500 + Math.random() * 2000;
    else if (now > g.blinkAt) {
      g.blink();
      if (Math.random() < 0.3) setTimeout(g.blink, 260);
      g.blinkAt = now + 1500 + Math.random() * 2000;
    }
  };
  const HOST_LOOKS = ["act", "you", "word", "you"], FOOT_LOOKS = ["you", "cols", "you", "left"];
  const hostLooks = (now) => {
    const act = action(), on = actHov || actFoc;
    host.lift = on ? 1 : 0;
    if (host.holdEl && now < host.holdTill) host.at(...mid(host.holdEl));
    else if (on && act) host.at(...mid(act));
    else if (deskEyes.matches) deskLook(host);
    else if (mouseLive(now)) host.at(P.x, P.y);
    else if (now > host.lookAt) {
      const t = HOST_LOOKS[host.look++ % HOST_LOOKS.length];
      if (t === "act" && act) host.at(...mid(act));
      else if (t === "word" && word) { const [x, y] = mid(word); host.at(x - 60, y + 30); }
      else host.aim(0, 0);
      host.lookAt = now + 2400;
    }
  };
  const footLooks = (now) => {
    if (deskEyes.matches) deskLook(foot);
    else if (mouseLive(now)) foot.at(P.x, P.y);
    else if (now > foot.lookAt) {
      const t = FOOT_LOOKS[foot.look++ % FOOT_LOOKS.length];
      if (t === "cols" && cols) foot.at(...mid(cols));
      else if (t === "left") foot.aim(-0.8, 0.2);
      else foot.aim(0, 0);
      foot.lookAt = now + 2600;
    }
  };

  /* ---- 2. the word */
  const fill = $("lp-fill"), slot = $("lp-slot"), ctl = $("lp-fill-ctl"), tpl = $("lp-fill-words"), art = $("lp-art");
  const ws = slot ? [...slot.querySelectorAll(".lp-w")] : [];
  let wi = 0, tick = 0, started = false, wHov = false, wFoc = false, inView = true, memeHold = false;
  const canRun = () => started && !calm.matches && !wHov && !wFoc && inView && !memeHold && !document.hidden
    && ws.length > 1 && slot.isConnected && slot.offsetWidth > 0;
  const fit = (w) => { slot.style.width = (w.getBoundingClientRect().width + 6).toFixed(1) + "px"; };   // 6 = the slot's side padding
  const swap = () => {
    const cur = ws[wi]; wi = (wi + 1) % ws.length; const nx = ws[wi];
    fit(nx);
    cur.classList.remove("is-on"); nx.classList.add("is-on");
    // the fixed article (index.html #lp-art) reads "an" only while a word marked data-art="an" shows; it changes at the
    // crossfade's midpoint, so it never disagrees with the word on screen for more than a blink
    if (art) { const a = nx.dataset.art || "a"; if (art.textContent !== a) setTimeout(() => { art.textContent = a; }, 170); }
    cur.animate([{ opacity: 1, transform: "none", filter: "blur(0)" }, { opacity: 0, transform: "translateY(-30%)", filter: "blur(2px)" }],
      { duration: 340, easing: "cubic-bezier(.4, 0, .6, 1)" });
    nx.animate([{ opacity: 0, transform: "translateY(30%)", filter: "blur(2px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }],
      { duration: 460, delay: 60, easing: "cubic-bezier(.16, 1, .3, 1)", fill: "backwards" });
  };
  const schedule = () => {
    clearTimeout(tick); tick = 0;
    if (canRun()) tick = setTimeout(() => { tick = 0; if (canRun()) { swap(); schedule(); } }, 2000);
  };
  if (fill && slot && ctl && tpl && ws.length) {
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
      [...tpl.content.children].slice(1).forEach((src) => {
        const w = document.createElement("span");
        w.className = "lp-w";
        if (src.dataset.art) w.dataset.art = src.dataset.art;
        src.childNodes.forEach((n) => w.appendChild(n.cloneNode(true)));
        slot.appendChild(w); ws.push(w);
      });
      fit(ws[0]);
      setTimeout(() => { started = true; schedule(); }, 900);
    });
    ctl.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { wHov = true; schedule(); } });
    ctl.addEventListener("pointerleave", () => { wHov = false; schedule(); });
    ctl.addEventListener("focus", () => { wFoc = ctl.matches(":focus-visible"); schedule(); });
    ctl.addEventListener("blur", () => { wFoc = false; schedule(); });
    // no pinning (owner, 2026-12-08: "dont allow this as an option"): a tap or click no longer pins the word with a dashed
    // blank. Hover and keyboard focus still hold it, which keeps a way to pause it for keyboard and mouse users.
    new IntersectionObserver((es) => { inView = es[es.length - 1].isIntersecting; schedule(); }).observe(fill);
    document.addEventListener("visibilitychange", schedule);
    calm.addEventListener("change", schedule);
  }

  /* ---- 3. the meme */
  const memeF = $("lp-meme"), memeG = $("lp-meme-g"), memeBy = $("lp-meme-by");
  // it plays (owner, 2026-12-08: "have this gif play"). The HTML loads the still frame, so a reduced-motion visitor never
  // downloads the moving one; with motion allowed both copies switch to the moving Luffy (same 480x384 frame, 15 frames,
  // loops). A change of the motion setting swaps it back and forth.
  const MEME_MOVING = "/assets/landing/reaction-luffy-dance.webp", MEME_STILL = "/assets/landing/reaction-luffy.webp";
  /* A DIFFERENT ONE EVERY VISIT (owner, 2026-12-08: "have the meme be a different gif from giphy or seomthing so its
     randomozed but still expresses super happy or thankful the vibe of what we currently have. like yes yes yes yes",
     then "Go with (a) Giphy"). The owner kept these 49 of 100 on a local approval page (~/Lynxr-redesign/memes/approve/,
     picks.json): real peak-joy "YES!" moments, no cute anime, no clip art. Each visit draws one at random and asks
     GIPHY's API for it, because GIPHY's rules forbid caching its URLs or copying its files, so it is a live call each
     time, its URLs used exactly as returned. Rating pg or lower: 4 of the 49 are pg on GIPHY (Kermit, SpongeBob, Nicki
     Minaj, City of Bones), and anything GIPHY later re-rates higher drops out. It is decoded off-screen first and
     swapped in only while he is not memed. Until then, and whenever GIPHY is slow, down, over its rate limit or has
     dropped that GIF, it is our own Luffy. "powered by GIPHY" (#lp-meme-by) shows with a GIPHY pick, as GIPHY's API
     terms require. An empty key means Luffy only. The key ("lynxr web", an API beta key: 100 calls an hour) is public
     by design, like the Supabase publishable key: anyone can copy it from this public repo, and the worst they can do
     is use up its hourly calls (visitors then get Luffy) or misuse it until GIPHY revokes it. It opens nothing private. */
  const GIPHY_KEY = "BNUsBKWZ3KSQoSBEyeqA8f9H8wiAWSgN";
  const GIPHY_IDS = [
    "4PY2P7jVGwJpNb9TLl", "DffShiJ47fPqM", "JE6xHkcUPtYs0", "aZXRIHxo9saPe", "26tOWWypWdxIQCces", "m745dTCAxerHa",
    "MNmyTin5qt5LSXirxd", "ynRrAHj5SWAu8RA002", "gr5y9YMn3xmPuiBGrk", "fkD36jhiqzJ9m", "3o6UB3VhArvomJHtdK",
    "Z6H0qdnXvEBpkSyCoj", "ImbwId9FR3gkg", "9yJFbNYA0NiE6Agh14", "t3sZxY5zS5B0z5zMIz", "DDivDbGelclQjBtQ59",
    "DA8op0omzFuwe14iyj", "KuKnwS7YWCWOdldjDE", "Ly4lBWq3bDydVbGtzH", "lsJCkIKV6AT28", "PklKBQ4bj7XXRHByqs",
    "W6Lwg2xvTr6tJpuSTd", "Na33dsU2umStO", "i17zHLTMt1SmJMv6Aw", "a3IWyhkEC0p32", "3osxYdXvsGw6wT5lIY",
    "HHzBaXsra2MHciRNQr", "zfYpmAfrcVOAE", "3ohzAu2U1tOafteBa0", "inyqrgp9o3NUA", "GS9pfaxQj5hPKFGGp8",
    "uudzUtVcsLAoo", "WoYwgrfZP4yw8", "KSgXDkMrKU3WE", "C3brYLms1bhv2", "UlexC9HXTiNz2", "mw9ps3ltkWnxSsgV1Q",
    "K2l8gFcatHmsE", "J93sVmfYBtsRi", "13G7hmmFr9yuxG", "EiQLm3oGy8Jd6", "Cwf3ewACyn4O2eSt4w", "8vnPoQw4plhlfSnV8Y",
    "BqMe4wpFLkQLWyXqwf", "3o6MbhZORlagRIyHKw", "mFT4P0B17dZvylMet4", "L0O3TQpp0WnSXmxV8p", "Yyk6EkiuHD6zN3JtU9",
    "KINEZBEHHJxzEYQ4Dv"
  ];
  let pick = null;   // { moving, still, id } once a GIPHY pick is decoded; null = Luffy
  /* WHICH WAY IT FACES (owner, 2026-12-08: "depending where they face, have it be on the left or right ... this one the
     meme would be at the right cuz the meme is facing left"). In the join pop-up the meme sits on the side of the card it
     looks toward: one facing left goes to the card's right. Tagged by eye from each GIF's first frame, clear cases only;
     the rest face the camera and keep the left. Our own Speed faces left. */
  // facing = where the nose points on screen (owner, of the cheering baby: "the kid in the gif is facing right")
  const FACE_L = new Set(["J93sVmfYBtsRi", "KINEZBEHHJxzEYQ4Dv"]);                    // Snoopy, Ted Lasso's mower
  const FACE_R = new Set(["DffShiJ47fPqM", "PklKBQ4bj7XXRHByqs", "HHzBaXsra2MHciRNQr",  // the cheering baby, three cuts
    "MNmyTin5qt5LSXirxd", "Z6H0qdnXvEBpkSyCoj", "zfYpmAfrcVOAE", "EiQLm3oGy8Jd6"]);     // Jim, the footballer, Kermit, Wiig
  [memeF, memeG].forEach((m) => { if (m) m.referrerPolicy = "no-referrer"; });
  // decoded ahead of time (owner, 2026-12-08: "it has a hiccup during the morph"): the first frame of the moving meme is
  // ready before the morph ever asks for it, so the first morph does not stall on a decode
  const memeSrc = () => {
    const moving = pick ? pick.moving : MEME_MOVING, still = pick ? pick.still : MEME_STILL;
    [memeF, memeG].forEach((m) => { if (!m) return; m.src = calm.matches ? still : moving; if (m.decode) m.decode().catch(() => {}); });
    if (memeBy) memeBy.hidden = !pick;
  };
  memeSrc(); calm.addEventListener("change", memeSrc);
  // Any width (owner, 2026-12-08: "for mobile, have the lynxr emoji become the meme"): he morphs in place, so the old
  // 900px floor (from when the meme sat beside the field and needed room) is gone. A mouse hovering the field, or the
  // field holding focus, morphs him at every width; on a phone that means tapping into the field to type your email.
  const touchUI = matchMedia("(hover: none)");
  let memeEl = null, fHov = false, fFoc = false, deskT = 0;
  let officeStep = 2;   // THE INVITE MORPH, ONCE (below): 0 waiting for its one go, 1 playing it, 2 done or never
  const popOn = () => body.classList.contains("gate-on") && body.classList.contains("wl-page");   // THE JOIN POP-UP
  const deskOn = () => popOn() || (!!form && !form.classList.contains("is-done") && (fHov || fFoc) && !body.classList.contains("lp-meme-x"));
  const holdWord = () => { memeHold = !!memeEl || deskOn(); schedule(); };
  /* THE MORPH (owner, 2026-12-08: "have the lynxr logo become the meme, like it morphs into it"). The meme no longer
     appears beside the field or beside him: HE turns into it, in place. Luffy is laid over him at his exact spot (his
     height, 5:4 wide); he dissolves into a circle of Luffy (the meme clipped to his circle), and the circle opens out into
     the square-cornered meme (clip-path inset, its round going from his radius to 0) on an exponential ease-out, 560ms.
     Going back plays the same animation in reverse, 1.5x faster (exits faster than enters), from wherever it is, so a
     quick in-and-out never jumps. He is a perfect circle at every moment he is visible; the in-between shapes belong to
     the meme. Reduced motion: no shape change, a 150ms crossfade (app.css .is-memed / .is-on). */
  const guyEl = $("lp-guy"), oneIn = guyEl && guyEl.parentElement;
  let mAnim = null, fAnim = null, gAnim = null, morphD = 0;
  // his spot in .lp-one-in from layout offsets, not his drawn box: the join pop-up moves and scales him (THE JOIN POP-UP)
  // and that must never feed back into where the meme is laid
  const guyBox = () => ({ x: guyEl.offsetLeft, y: guyEl.offsetTop, D: guyEl.offsetWidth });
  const placeMeme = () => {
    const { x, y, D } = guyBox();
    const g = { left: x, top: y }, p = { left: 0, top: 0 };
    memeG.style.width = (D * 1.25).toFixed(1) + "px";
    memeG.style.left = (g.left - p.left + D / 2 - D * 0.625).toFixed(1) + "px";
    memeG.style.top = (g.top - p.top).toFixed(1) + "px";
    // the GIPHY credit, centred just above the meme (below it, the big word leaves only ~8px on short phones)
    if (memeBy) {
      memeBy.style.left = (g.left - p.left + D / 2).toFixed(1) + "px";
      memeBy.style.top = (g.top - p.top - 6).toFixed(1) + "px";
    }
    return D;
  };
  const morph = (on) => {
    if (!guyEl || !memeG || !oneIn) return;
    if (memeBy) memeBy.classList.toggle("is-on", on && !!pick);
    if (calm.matches) {
      if (mAnim) { mAnim.cancel(); fAnim.cancel(); gAnim.cancel(); mAnim = fAnim = gAnim = null; }
      if (on) placeMeme();
      memeG.classList.toggle("is-on", on); guyEl.classList.toggle("is-memed", on); return;
    }
    const idle = !mAnim || mAnim.playState !== "running";
    if (on && idle && (!mAnim || mAnim.currentTime === 0)) {
      const D = placeMeme();
      if (!mAnim || Math.abs(D - morphD) > 0.5) {
        if (mAnim) { mAnim.cancel(); fAnim.cancel(); gAnim.cancel(); }
        morphD = D;
        const h = (D * 0.125).toFixed(1) + "px", r = (D / 2).toFixed(1) + "px";
        const circle = `inset(0px ${h} round ${r})`;
        /* ONE CONTINUOUS MOTION (owner, 2026-12-08: "it has a hiccup during the morph, make it genuinly super smooth").
           The old version held the shape still for the first 30% while he faded, then started the opening at full
           speed: a pause, then a jump. Now the shape and the crossfade are separate animations on one clock:
           - the shape: his circle to the meme's rectangle in ONE ease-in-out (slow start, fast middle, soft landing),
             starting the moment he starts to fade, so its speed never jumps;
           - the crossfade: the meme in and him out over the first 40%, on a matching ease, so while they overlap the
             meme is still almost exactly his circle.
           Both on their own compositor-friendly layer (will-change), 640ms in, ~430ms back (1.5x, from wherever it is). */
        const DUR = 640, EASE = "cubic-bezier(.45, 0, .2, 1)";
        memeG.style.willChange = "opacity, clip-path"; guyEl.style.willChange = "opacity";
        mAnim = memeG.animate([{ clipPath: circle }, { clipPath: "inset(0px 0px round 0px)" }], { duration: DUR, easing: EASE, fill: "both" });
        fAnim = memeG.animate([{ opacity: 0, easing: "cubic-bezier(.33, 0, .2, 1)" }, { opacity: 1, offset: 0.4 }, { opacity: 1 }], { duration: DUR, fill: "both" });
        gAnim = guyEl.animate([{ opacity: 1, easing: "cubic-bezier(.33, 0, .2, 1)" }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], { duration: DUR, fill: "both" });
        [mAnim, fAnim, gAnim].forEach((a) => { a.pause(); a.currentTime = 0; });
      }
    }
    if (!mAnim) return;
    [mAnim, fAnim, gAnim].forEach((a) => { a.updatePlaybackRate(on ? 1 : -1.5); a.play(); });
  };
  addEventListener("resize", () => { if (mAnim && !memeEl && mAnim.playState !== "running") { mAnim.cancel(); fAnim.cancel(); gAnim.cancel(); mAnim = fAnim = gAnim = null; } }, { passive: true });
  const hideMeme = () => { if (!memeEl) return; morph(false); memeEl = null; holdWord(); };
  const showMeme = () => {
    if (memeEl) return;
    // the visitor got to the invite clip before its one go (a hover, a tap, the pop-up): theirs, moving, and no go after
    if (officeStep === 0 && pick && memeG) { officeStep = 2; memeG.src = pick.moving; }
    memeEl = memeG; morph(true); holdWord();
  };
  /* THE JOIN POP-UP (owner, 2026-12-08: "once i enter my email for the waitlist have it be a pop up instead of a new
     page", "have the lynxr that is the main one ... move the left or right so that the reation is there but below the
     popup", then mockup A, "this good"). While the queue card is up over the landing (body.gate-on.wl-page; app.css THE
     JOIN POP-UP), he stays the meme (popOn() in deskOn) and moves out from under the card, on the page, beneath its
     layer: beside it on a computer, on the side the meme faces (WHICH WAY IT FACES, above; facing the camera, the left),
     scaled up to as much as the room allows (up to 260px wide); above it, where he stood, on a phone, where the card is
     a full-width sheet from the bottom with no room beside it; above it too on a window too narrow for the side.
     Tapping invite a friend (home.js inviteNow sends lynxr:invited) turns him into IShowSpeed's "wow". Closing plays it
     all back: he moves home, turns back into himself, and the meme returns to this visit's pick. The move is its own
     animation (translate and scale), separate from the morph's (opacity and clip-path); reduced motion jumps there. */
  const SPEED_MOVING = "/assets/landing/reaction-speed-wow.webp", SPEED_STILL = "/assets/landing/reaction-speed.webp";
  let popWas = false, moveA = [], speedOn = false, rejoin = false;
  const card = () => document.querySelector("#gate > .gate-card");
  const moveTo = (dx, dy, sc, byDy, dur = 560) => {
    const old = moveA;
    moveA = [[guyEl, dx, dy, sc], [memeG, dx, dy, sc], [memeBy, dx, byDy, 1]].filter(([e]) => e).map(([e, x, y, k]) => {
      const cs = getComputedStyle(e);
      return e.animate([{ translate: cs.translate === "none" ? "0px 0px" : cs.translate, scale: cs.scale === "none" ? "1" : cs.scale },
        { translate: `${x.toFixed(1)}px ${y.toFixed(1)}px`, scale: String(k) }],
        { duration: calm.matches ? 0 : dur, easing: "cubic-bezier(.16, 1, .3, 1)", fill: "forwards" });
    });
    old.forEach((a) => a.cancel());
    return moveA;
  };
  const facing = () => (speedOn ? "left" : pick && FACE_L.has(pick.id) ? "left" : pick && FACE_R.has(pick.id) ? "right" : "");
  let placedRight = false;
  const popPlace = (dur) => {
    const c = card();
    if (!popOn() || !c || !guyEl || !memeG || !oneIn) return;
    const { x, y, D } = guyBox(), o = oneIn.getBoundingClientRect();
    const gx = o.left + x + D / 2, gy = o.top + y + D / 2;          // his centre at home
    const W = innerWidth, H = innerHeight, cw = c.offsetWidth, ch = c.offsetHeight;
    const sheet = W <= 640;
    const cl = (W - cw) / 2, ct = sheet ? H - ch : Math.max(24, (H - ch) / 2);   // the card's box once it has settled
    const room = cl - 24;                                           // beside it, less the page edge
    const gap = Math.min(64, Math.max(20, room * 0.2)), mw = Math.min(260, room - gap);
    let tx, ty, sc;
    placedRight = false;
    if (!sheet && mw >= 90) {                                       // beside it, on the side it faces
      sc = mw / (D * 1.25);
      placedRight = facing() === "left";
      tx = placedRight ? cl + cw + gap + mw / 2 : cl - gap - mw / 2;
      ty = ct + ch / 2;
    } else {
      const room = ct - 28 - 72;                                    // above the card, under the bar and the live pill
      sc = Math.max(0.6, Math.min(1.5, room / D));
      tx = W / 2;
      ty = ct - 28 - (D * sc) / 2;
    }
    moveTo(tx - gx, ty - gy, sc, ty - (D * sc) / 2 - (o.top + y), dur);
  };
  const speedSwap = () => {
    if (!popOn() || speedOn || !memeG) return;
    speedOn = true;
    const src = calm.matches ? SPEED_STILL : SPEED_MOVING, pre = new Image();
    pre.src = src;
    const swap = () => {
      if (!popOn()) return;
      const was = placedRight;
      memeG.src = src;
      if (memeBy) memeBy.hidden = true;                             // our own file, not a GIPHY pick: no credit
      popPlace(0);                                                  // Speed faces left: over to the card's right if not there
      if (!calm.matches) memeG.animate([{ opacity: was === placedRight ? 0.25 : 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    };
    (pre.decode ? pre.decode() : Promise.resolve()).then(swap, swap);
  };
  const popSync = () => {
    const up = popOn();
    if (up === popWas) return;
    popWas = up;
    // a pop-up: the page behind it takes no focus or clicks while it is up (its words are hidden, its bar faded)
    for (const n of [document.querySelector(".lp-bar"), $("lp-main")]) n?.toggleAttribute("inert", up);
    if (up) {
      showMeme();
      requestAnimationFrame(() => popPlace());
      return;
    }
    const back = moveTo(0, 0, 1, 0);
    hideMeme();
    if (rejoin) {                                                   // "use a different email": the field, empty and ready
      rejoin = false;
      const f = $("lp-join"), i = $("lp-email"), d = $("lp-join-done");
      f?.classList.remove("is-done");
      if (d) d.hidden = true;
      if (i) { i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); requestAnimationFrame(() => i.focus()); }
    }
    Promise.all(back.map((a) => a.finished.catch(() => {}))).then(() => { if (!popOn()) { back.forEach((a) => a.cancel()); } });
    if (speedOn) { speedOn = false; setTimeout(() => { if (!popOn()) memeSrc(); }, 480); }
  };
  if (guyEl && memeG && oneIn) {
    new MutationObserver(popSync).observe(body, { attributes: true, attributeFilter: ["class"] });
    addEventListener("resize", () => { if (popOn()) popPlace(); }, { passive: true });
    // the card grows when a line is added (the link to press and hold, a message): he moves with it, never under it
    if (card() && typeof ResizeObserver === "function") new ResizeObserver(() => { if (popOn()) popPlace(); }).observe(card());
    document.addEventListener("lynxr:invited", speedSwap);
    document.addEventListener("lynxr:rejoin", () => { rejoin = true; });
    popSync();                                                      // a kept spot can open the pop-up before this runs
  }
  // the random GIPHY pick (A DIFFERENT ONE EVERY VISIT, above): fetched once the page has loaded, decoded off-screen,
  // then swapped in while he is himself, never mid-morph. Two tries (a GIF can be removed or re-rated), then Luffy.
  const swapIn = () => {
    if (memeEl || (mAnim && mAnim.playState === "running")) { setTimeout(swapIn, 600); return; }
    memeSrc();
  };
  // one GIPHY lookup: { moving, still, id } once decoded, "limit" when over the hourly limit, else null
  const fetchPick = async (id, withStill = false) => {
    try {
      const r = await fetch(`https://api.giphy.com/v1/gifs/${id}?api_key=${encodeURIComponent(GIPHY_KEY)}&rating=pg`,
        { credentials: "omit", referrerPolicy: "no-referrer" });
      if (r.status === 429) return "limit";             // over the rate limit: Luffy for this visit
      if (!r.ok) return null;                          // removed, or re-rated above pg
      const dat = (await r.json()).data || {}, im = dat.images || {};
      // 200px tall is enough at 1x; sharp screens get the original when it is small (Luffy is 230KB)
      const o = im.original || {}, fh = im.fixed_height || {};
      const big = devicePixelRatio > 1.5 && o.webp && +o.webp_size > 0 && +o.webp_size <= 800000;
      const moving = big ? o.webp : (fh.webp || fh.url);
      const still = ((big ? im.original_still : im.fixed_height_still) || {}).url;
      if (!moving || !still) return null;
      const load = (src) => { const im = new Image(); im.referrerPolicy = "no-referrer"; im.src = src; return im.decode(); };
      // withStill: the first frame too, side by side (the invite's one go starts on it, THE INVITE MORPH, ONCE)
      await Promise.all([load(calm.matches ? still : moving), withStill && !calm.matches ? load(still) : null]);
      return { moving, still, id: dat.id || id };   // the id GIPHY sent back (WHICH WAY IT FACES)
    } catch (_) { return null; }                       // network, CSP or decode failure
  };
  /* THE INVITE MORPH, ONCE (owner, 2026-12-08: "the one where the lynxr morphs into the michael scott", "just say its
     powered by giphy somewhere"; then 2026-12-09: "have the michael scott loop once and then from there have it be like
     the main landing page where it comes up when someone hovers or clicks"). A friend arriving on a working invite link
     (body.wl-invite-ok, set by WL_UI.banner) gets The Office's "Happy Season 5" GIF as this visit's pick, live from
     GIPHY like every other pick and never copied. ON LOAD, ONE SEQUENCE (owner, 2026-12-09: "have the one loop happen
     as soon as it loads as in its like a smooth invit sticker pops up and then it morphs into michael scott. and then
     back to normal like the main ladning"): the sticky note pops on (app.css, 0.2 s in, 0.5 s), and the moment it has
     settled the guy morphs into the clip. The clip is asked for as soon as the invite is known (the class change), not
     after the page's load event, with its first frame decoded alongside, so it is normally ready before the note
     settles; if it is late, the morph starts the moment it is ready. The clip PLAYS ONCE (owner, 2026-12-09: "on laod
     have the michael scott loop happen ONCE"; it is 16 frames, 1.12 s,
     and the old 2.6 s hold showed it about three times, starting mid-gesture): until then the element holds GIPHY's
     still (the first frame), because an animated image keeps running while it is on the page, even unseen; he morphs
     into that still (640ms), the moving clip goes in the moment he is fully open, so it starts from its first frame, and
     he turns back as it ends (the 427ms morph back covers its last frames). "powered by GIPHY" shows over it (morph
     above). After that it is the main landing: the clip comes back only when the email field is hovered, clicked or
     tapped into, or the join pop-up is up (deskSync, popSync), moving and looping as long as it is held. At every width,
     so phones see it once too. If the visitor gets there first (showMeme), the clip is theirs and the one go is
     dropped; it waits while the tab is hidden. Off under reduced motion; if GIPHY does not answer, he stays himself. */
  const OFFICE_ID = "cXblnKXr2BQOaYnTni", OFFICE_PLAY = 1120;     // one play of it: 16 frames, measured 2026-12-09
  const MORPH_IN = 640, MORPH_BACK = 427;                         // the morph's own timings (640ms in, back at 1.5x)
  // the clip held at full size, from its first moving frame until he starts turning back (owner, 2026-12-09: "have the
  // totla gif time be 1.3 seconds", then "still too short" of 1.3 s that counted the turn back too). It plays 1.12 s, so
  // its first frames start again just before he turns back.
  const OFFICE_HOLD = 1300;
  const officeWanted = () => body.classList.contains("wl-invite-ok");
  const officeOn = () => officeWanted() && !!pick && pick.id === OFFICE_ID && !calm.matches;
  let officeAsked = false, loopT = 0;
  const loopFlip = () => {
    loopT = 0;
    if (officeStep !== 0 || !officeOn()) return;
    if (document.hidden || !memeG || memeG.src !== pick.still || !memeG.complete) { loopT = setTimeout(loopFlip, 100); return; }
    officeStep = 1;
    showMeme();
    setTimeout(() => { if (officeStep === 1 && memeEl) memeG.src = pick.moving; }, MORPH_IN);   // fully open: from frame one
    setTimeout(() => {
      if (officeStep !== 1) return;
      officeStep = 2;
      if (memeG.src !== pick.moving) memeG.src = pick.moving;       // (a hover that ended early sent him back already)
      if (memeEl && !deskOn()) hideMeme();                           // a visitor on the field keeps it, as on the landing
    }, MORPH_IN + OFFICE_HOLD);
  };
  // the note's pop has settled (or there is no pop: no note, reduced motion, already done)
  const noteSettled = () => {
    const n = $("lp-sticky");
    const a = n && !n.hidden && n.getAnimations ? n.getAnimations().find((x) => x.animationName === "lp-sticky-in") : null;
    return a ? a.finished.then(() => {}, () => {}) : Promise.resolve();
  };
  const loopKick = () => {
    clearTimeout(loopT); loopT = 0;
    if (!officeOn()) return;
    noteSettled().then(() => { if (officeStep === 0) loopT = setTimeout(loopFlip, 80); });   // a breath, then the morph
  };
  const loadOffice = async () => {
    if (officeAsked || !GIPHY_KEY || !memeG) return;
    officeAsked = true;
    const p = await fetchPick(OFFICE_ID, true);
    if (!p || p === "limit") return;
    pick = p;
    // its one go plays from the first frame: the still waits in the element until then (THE INVITE MORPH, ONCE, above).
    // Reduced motion, or a meme already up (the visitor got there first): the usual swap and no go.
    if (calm.matches || memeEl || (mAnim && mAnim.playState === "running")) { swapIn(); return; }
    memeG.src = pick.still;
    if (memeG.decode) memeG.decode().catch(() => {});
    if (memeBy) memeBy.hidden = false;
    officeStep = 0;
    loopKick();
  };
  // the random GIPHY pick (A DIFFERENT ONE EVERY VISIT, above): two tries (a GIF can be removed or re-rated), then Luffy
  const loadPick = async () => {
    if (!GIPHY_KEY || !memeG || !GIPHY_IDS.length) return;
    if (officeWanted()) { loadOffice(); return; }
    const ids = GIPHY_IDS.slice();
    for (let tries = 0; tries < 2 && ids.length; tries++) {
      const p = await fetchPick(ids.splice(Math.floor(Math.random() * ids.length), 1)[0]);
      if (p === "limit") return;
      if (!p) continue;
      if (officeWanted()) { loadOffice(); return; }  // the invite banner arrived meanwhile: the Office clip wins
      pick = p; swapIn(); return;
    }
  };
  // the invite is known (WL_UI.banner sets the class, at DOMContentLoaded): ask for the clip right then, not at load
  new MutationObserver(() => { if (officeWanted() && !officeAsked) loadOffice(); })
    .observe(body, { attributes: true, attributeFilter: ["class"] });
  if (document.readyState === "complete") setTimeout(loadPick, 0);
  else addEventListener("load", () => setTimeout(loadPick, 0), { once: true });
  if (form && memeF) {
    const deskSync = () => {
      if (!fHov && !fFoc) body.classList.remove("lp-meme-x");
      if (deskOn()) showMeme(); else hideMeme();
      holdWord();
    };
    form.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { const w = deskOn(); fHov = true; deskSync(w); } });
    form.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { fHov = false; deskSync(true); } });
    form.addEventListener("focusin", () => { const w = deskOn(); fFoc = true; deskSync(w); });
    form.addEventListener("focusout", (e) => { if (!form.contains(e.relatedTarget)) { fFoc = false; deskSync(true); } });
    addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || popOn()) return;                   // with the pop-up up, Escape closes it (home.js popClose)
      if (fHov || fFoc) body.classList.add("lp-meme-x");          // app.css hides the hover / focus meme until both leave
      hideMeme(); holdWord();
    });
  }
  /* Phones: no meme on its own any more (owner, 2026-12-08: "on mobile, dont show the meme morph untl i cliick on the
     email input"). The once-after-2s-still morph and its touch/scroll watcher are gone; on a touch screen he turns into
     the meme only when the email field takes focus (focusin above), and back when it loses it. */

  /* ---- 3b. the growing blank (owner, 2026-12-08, on the fill-in-the-blank mockups: "There's too much dead space in
     between the email and the right arrow ... When I type it in normally, that's how it should be for even autofill").
     CSS `field-sizing: content` sized the blank to the browser's autofill PREVIEW and did not always shrink back, and
     centred text then showed the extra on both sides. This sizes it exactly to what is in it (the address, or the
     placeholder while empty), on every input, change, focus, blur, autofill and resize. INERT unless the page's CSS
     opts in with `--lp-grow: 1` on #lp-email (the live pill field never does). */
  if (input) {
    const cv = document.createElement("canvas").getContext("2d");
    const sizeBlank = () => {
      const cs = getComputedStyle(input);
      if (cs.getPropertyValue("--lp-grow").trim() !== "1") { if (input.style.width) input.style.width = ""; return; }
      const empty = !input.value;
      const pcs = empty ? getComputedStyle(input, "::placeholder") : cs;
      let t = empty ? (input.placeholder || "") : input.value;
      if (empty && pcs.textTransform === "lowercase") t = t.toLowerCase();
      cv.font = `${pcs.fontStyle} ${pcs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const ls = parseFloat(cs.letterSpacing) || 0;
      const box = ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce((n, k) => n + (parseFloat(cs[k]) || 0), 0);
      input.style.width = Math.ceil(cv.measureText(t).width + ls * t.length + box + 2) + "px";
    };
    ["input", "change", "focus", "blur", "animationstart"].forEach((ev) => input.addEventListener(ev, sizeBlank));
    addEventListener("resize", sizeBlank, { passive: true });
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(sizeBlank);
    sizeBlank();
  }

  /* ---- 3c. the live count (owner, 2026-12-08: "a pill with a red dot blinking and it saying waitlist: x people" ->
     "creators", and "have these numbers load up like start from 1 and cout up to 214. this animation should be done in
     1.2 seconds"). The REAL number, from the waitlist function's "count" action (everyone who joined and has not left,
     cached there for a minute). Until that answers with a number (an older function says "unknown_action"), the pill
     stays hidden: it never shows a made-up count. Its width is set for the final number first, so it never grows while
     it counts; 1 -> n over 1.2s on an ease-out. Reduced motion: the number, no count. LIVE_MIN hides it below a floor
     (1 = show any real count; raise it to hide a small early number). */
  const live = $("lp-live"), liveN = $("lp-live-n"), liveW = $("lp-live-w"), liveSr = $("lp-live-sr");
  const LIVE_MIN = 1;
  const WLB = window.lynxrWaitlist;
  if (live && liveN && WLB && typeof WLB.count === "function") {
    WLB.count().then((r) => {
      const n = r && typeof r.count === "number" && Number.isFinite(r.count) ? Math.floor(r.count) : NaN;
      if (!(n >= LIVE_MIN)) return;
      const word = n === 1 ? "creator" : "creators";
      if (liveW) liveW.textContent = word;
      if (liveSr) liveSr.textContent = `${n} ${word} on the waitlist`;
      liveN.textContent = String(n);
      live.hidden = false;
      live.style.width = Math.ceil(live.getBoundingClientRect().width) + "px";
      if (calm.matches || n < 2) return;
      const t0 = performance.now(), DUR = 1200;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / DUR), e = 1 - (1 - p) * (1 - p);   // ease-out (quad): lands on n near the end
        liveN.textContent = String(Math.max(1, Math.round(1 + (n - 1) * e)));
        if (p < 1) requestAnimationFrame(step);
      };
      liveN.textContent = "1";
      requestAnimationFrame(step);
    });
  }

  /* ---- 4. the email field */
  if (form && input && go && done && note && msg) {
    let busy = false;
    const say = (text, bad) => { msg.textContent = text; note.classList.toggle("has-msg", !!text); note.classList.toggle("is-bad", !!bad); };
    const setBad = (on) => { form.classList.toggle("is-bad", on); if (on) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); };
    const setBusy = (on) => {
      busy = on; form.classList.toggle("is-busy", on); input.readOnly = on;
      if (on) { form.setAttribute("aria-busy", "true"); go.setAttribute("aria-disabled", "true"); }
      else { form.removeAttribute("aria-busy"); go.removeAttribute("aria-disabled"); }
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();                                          // never a native submit (the CSP's form-action 'none' blocks one too)
      if (busy || form.classList.contains("is-done")) return;
      const v = input.value.trim();
      if (!v) { setBad(true); say("Add your email first.", true); input.focus(); return; }
      const W = window.lynxrWaitlist;
      // the waitlist's words come through the bridge (this code is outside its wrapper); the literal is for no bridge at all
      const trouble = () => say((W && W.says && W.says({ status: "trouble" })) || "The waitlist is having trouble right now. Try again in a minute.", true);
      if (!W || typeof W.joinInline !== "function") { trouble(); return; }
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) W.haptic?.joinPress();   // looks like an address: an iPhone's one tick (home.js HAPTICS)
      setBad(false); setBusy(true); say("Joining…");
      let r = null;
      try { r = await W.joinInline(v); } catch { r = null; } finally { setBusy(false); }
      if (!r || !r.out) { trouble(); return; }                  // the unexpected
      const s = r.out.status;
      if (s === "bad_email") { setBad(true); say("That email doesn't look right. Check it and try again.", true); input.focus(); return; }
      // the queue page is open; this is what Back shows. With the join pop-up up he stays the meme beside it (THE JOIN POP-UP
      // puts him back when it closes); calling hideMeme() here turned him back into himself the moment it opened.
      if (s === "new") { W.haptic?.win(); if (!popOn()) hideMeme(); input.value = ""; say(""); form.classList.add("is-done"); done.hidden = false; return; }
      say(r.say || "");                                            // the card's own line
      if (s === "account" && typeof showGate === "function") {     // ...and its way in: the sign-in card, this email in it
        const signIn = document.createElement("button");
        signIn.type = "button"; signIn.className = "linkish lp-join-signin"; signIn.textContent = "Sign in";
        signIn.addEventListener("click", () => {
          showGate("in");
          const em = $("email"), pw = $("pw");
          if (em) { em.value = v; em.dispatchEvent(new Event("input", { bubbles: true })); }
          if (pw) requestAnimationFrame(() => pw.focus());
        });
        msg.append(" ", signIn);
      }
    });
    input.addEventListener("input", () => { if (form.classList.contains("is-bad")) { setBad(false); say(""); } });
    if (window.visualViewport) visualViewport.addEventListener("resize", () => {   // a phone's keyboard: keep the field in view
      if (document.activeElement !== input) return;
      const r = form.getBoundingClientRect();
      if (r.bottom + 48 > visualViewport.height || r.top < 0) form.scrollIntoView({ block: "center" });
    });
  }

  /* ---- the loop: one requestAnimationFrame for both guys */
  let raf = 0, idle = 0, last = 0;
  const run = () => { if (!raf && !idle) raf = requestAnimationFrame(frame); };
  function frame(now) {
    raf = 0;
    const live = [host, foot].filter((g) => g && g.el.isConnected);
    if (!live.length) return;                                   // signed in: enterApp() removed #lp-main, so stop for good
    if (document.hidden) { last = 0; return; }                  // visibilitychange starts it again
    if (!live.some((g) => g.el.offsetWidth)) {                  // the sign-in or waitlist card covers the page
      last = 0; idle = setTimeout(() => { idle = 0; run(); }, 500); return;
    }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    for (const g of live) {
      if (!onScreen(g.el)) continue;
      if (g === host) hostLooks(now); else footLooks(now);
      blinks(g, now);
      g.step(dt);
    }
    raf = requestAnimationFrame(frame);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { last = 0; run(); } });
  if (host || foot) run();
})();

/* THE BLANK GROWS WITH WHAT'S TYPED (owner, 2026-11-26): 10ch empty, one ch per character after that, capped by CSS at
   30ch or the line's width. CSSOM width, so the CSP allows it; works in every browser (field-sizing does not, yet). */
(function wlBlank() {
  const f = document.getElementById("wl-email");
  if (!f || !f.closest(".wl-mad")) return;
  const fit = () => { f.style.width = Math.min(30, Math.max(10, (f.value || "").length + 1)) + "ch"; };
  f.addEventListener("input", fit); fit();
})();
