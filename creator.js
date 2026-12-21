/* lynxr — creator side.

   A RAIL AND A PANE, not a tabbed page. Brands live in the rail the way
   conversations do in a chat app: pick one and the pane fills with its scripts,
   with a composer pinned at the foot to send the next link. Above them sits
   LIBRARY — every original video the creator has ever sent, kept exactly once
   for the whole account, listing which brands each one turned into a script
   for. A video belongs to the creator, not to a brand, which is why the same
   link scripted for three brands is still one row there.

   Theme is the agency app's, deliberately: same palette, same Share Tech Mono,
   same dot grid, same chip / bp-item / client-editor vocabulary out of the
   shared app.css. Only the furniture is rearranged.

   Deliberately a SEPARATE app from the agency side. Spec §1.1 and §20 require
   that a creator never sees another creator's numbers, the agency dashboard, or
   client business data — so this file never touches lynxr_clients or
   lynxr_videos, and its own table (lynxr_creators) is owner-only at the
   database level, not merely hidden in the UI.

   Naming note: the UI says "brand", the stored key is `brands[]` — the same
   thing the worker reads (brand_digest in process_adaptations.py).

   Scoping note (spec §6.3): the randomized CONTROL arm is an agency-campaign
   mechanic. A self-serve creator came here for a script, so withholding one on
   30% of posts would be a hostile product. Lift for creators is measured the
   §11 fallback way — against their own non-Lynxr posts — and the control arm
   stays on the agency side where Lynx owns the brief slots. */

// ---------- shared helpers (kept in sync with app.js on purpose) ----------
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function safeUrl(u) {
  try {
    const p = new URL(String(u), location.origin);
    return (p.protocol === "http:" || p.protocol === "https:") ? p.href : "";
  } catch { return ""; }
}
/** THE LOADING MARK: the lynxr guy (avatar.js), awake while the mood is "reading" or "writing".
 *  by default, "writing" while a script is being written. Every long wait in
 *  both apps goes through here. A mood change after render goes through
 *  lynxrMood(), never a re-render (see paintEta in creator.js).
 */
function loaderMark(mood = "reading") {
  return typeof lynxrAvatar === "function" ? lynxrAvatar(mood, "loader-mark", true) : "";
}
/** Put a status line into a working state: the mark at text size, plus what it
 *  is doing. `text` is ours, never server-supplied — failures use textContent. */
function gateBusy(el, text) {
  el.innerHTML = `<span class="loader inline">${loaderMark()}<span>${escapeHtml(text)}</span></span>`;
}

/* THE PRIVACY POLICY, WITHOUT LEAVING THE PAGE.
   Agreeing to something you have to navigate away to read is a poor bargain —
   and this link sits inside a half-filled signup form, where a new tab means
   losing your place and the back button means losing the form.

   The text is FETCHED from /privacy/ rather than copied in here, so there is
   one policy to keep accurate instead of two that drift apart. Same-origin, and
   connect-src 'self' is already in this page's CSP.

   The <a> keeps its real href throughout: if the fetch fails, or JS never runs,
   the link still works the ordinary way. A modal is an enhancement here, never
   the only route to the text. */
let POLICY_HTML = null;              // fetched once, reused

async function openPolicy() {
  const modal = document.getElementById("policy-modal");
  const body = document.getElementById("policy-body");
  if (!modal || !body) return false;

  modal.hidden = false;
  document.body.classList.add("modal-open");
  if (POLICY_HTML === null) {
    body.innerHTML = `<div class="loader">${loaderMark()}
      <div class="loader-text"><div class="loader-stage">loading the policy…</div></div></div>`;
    try {
      const res = await fetch("/privacy/", { credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      // DOMParser does not run scripts, and /privacy/ ships none — but parsing
      // rather than assigning the whole document also means only the prose is
      // taken, not its <head>, favicons or stylesheet link.
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      const main = doc.querySelector(".legal");
      if (!main) throw new Error("no .legal");
      // The in-page copy has its own heading and back-links; the modal supplies
      // both, so strip them rather than showing two of each.
      main.querySelectorAll(".legal-back, .legal-foot, h1").forEach((el) => el.remove());
      POLICY_HTML = main.innerHTML;
    } catch {
      POLICY_HTML = null;
      body.innerHTML = `<p class="bp-hint">couldn't load it here —
        <a href="/privacy/" target="_blank" rel="noopener">open the privacy policy</a> instead.</p>`;
      return true;
    }
  }
  body.innerHTML = POLICY_HTML;
  body.scrollTop = 0;
  document.getElementById("policy-close")?.focus();
  return true;
}

function closePolicy() {
  const modal = document.getElementById("policy-modal");
  if (!modal) return;
  modal.hidden = true;
  document.body.classList.remove("modal-open");
}

/** Every /privacy/ link in the app opens the modal instead of navigating.
    Delegated from the document so it covers links that are rendered later —
    the one in Settings is built by renderYou long after this runs. */
document.addEventListener("click", (e) => {
  const a = e.target.closest?.('a[href="/privacy/"]');
  if (!a) return;
  // Let a deliberate new-tab click (cmd/ctrl/middle) behave normally.
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  if (openPolicy()) e.preventDefault();
});
document.addEventListener("click", (e) => {
  // Backdrop or close button. The card itself stops here via .modal-card.
  if (e.target.id === "policy-modal" || e.target.closest?.("#policy-close")) closePolicy();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.getElementById("policy-modal")?.hidden) closePolicy();
});

/** The empty-state demo: a link lands, a script draws itself underneath, on a
 *  loop. Shown where someone has nothing yet and a sentence alone leaves them
 *  guessing what "send a link" actually produces. Decorative — aria-hidden, so
 *  a screen reader gets the wording beside it and not a pile of empty spans. */
function emptyDemo() {
  return `<div class="demo" aria-hidden="true">
      <span class="demo-link"><i class="demo-dot"></i>instagram.com/reel/…</span>
      <span class="demo-arrow">↓</span>
      <span class="demo-card">
        <i class="demo-row r1"></i><i class="demo-row r2"></i><i class="demo-row r3"></i>
      </span>
    </div>`;
}
/** Fit a `.grow` textarea to its text, the way a message composer does.
 *
 *  Height is reset to "auto" before measuring, because scrollHeight can never
 *  report less than the height already set — without the reset the box grows
 *  as you type and then never shrinks back when you delete. A hidden element
 *  measures 0, so leave it alone and re-fit when it is shown.
 */
function autoGrow(el) {
  if (!el || !el.offsetParent) return;
  el.style.height = "auto";
  // An EMPTY field measures its PLACEHOLDER, not its value — and a placeholder
  // wraps to three lines in a narrow pane, so an untouched field opened as a
  // big blank box among one-line inputs. Empty means one row: clearing the
  // inline height hands it back to rows="1".
  if (!el.value) { el.style.height = ""; return; }
  // scrollHeight covers content + padding but NOT the border, while
  // box-sizing: border-box makes the height we set include it. Assigning
  // scrollHeight straight across therefore comes up two pixels short and
  // shaves the bottom off the last line — invisible until a descender lands.
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
}
/** Fit now, and on every edit. Blur too: a trim on blur can drop a line. */
function wireGrow(el) {
  if (!el) return;
  autoGrow(el);
  el.addEventListener("input", () => autoGrow(el));
  el.addEventListener("blur", () => autoGrow(el));
}

/** A frame from the source video, for telling one row from another.
 *
 *  The worker uploads it, so it hangs off the adaptation rather than the
 *  library entry — a library row finds it through whichever script was written
 *  from that video. The trash is searched too: a deleted script still knows
 *  what its video looked like, and the library keeps the video regardless.
 *  Returns "" when there is none, and the row renders exactly as it did before.
 */
function coverUrl({ libraryId, canon } = {}) {
  const all = [...(ME.adaptations || []), ...(ME.trash || [])];
  const hit = all.find((x) => (x.source || {}).cover
    && (x.libraryId === libraryId
        || (canon && x.sourceUrl && canonUrl(x.sourceUrl) === canon)));
  return hit ? hit.source.cover : "";
}

/** The thumbnail cell, or nothing at all.
 *  Given `href`, the frame becomes a link to the original video. The ↗ at the
 *  end of the row already goes there, but the thumbnail is the far bigger
 *  target and is the thing that LOOKS like the video, so it is what people
 *  reach for. Inside a <summary> the anchor would also flip the card open
 *  behind the new tab — stopSummaryLinks() is what prevents that, and it
 *  already covers every `summary a`, so this needs no wiring of its own. */
/*  `tile` is the grid card (see .script-grid in app.css) and changes two
 *  things deliberately:
 *    - the cover is NOT wrapped in a link. On a tile the cover is most of the
 *      card, and a 300px-tall anchor to TikTok sitting exactly where the
 *      card's own click target belongs sends people off-site when they meant
 *      to open their own script. The ↗ in the meta row stays, and is given a
 *      real touch target there.
 *    - a missing cover renders a PLACEHOLDER rather than nothing. In a list a
 *      missing thumbnail just closes the gap; in a grid it makes one card a
 *      different height from every other, and Instagram never resolves a
 *      thumbnail at all (no keyless endpoint, and its CDN is not in img-src),
 *      so that is the common case there rather than the rare one. It borrows
 *      .vthumb-none, the same placeholder the agency shelf uses. */
/*  `dur` is the video's length, already formatted ("0:17"), and on a TILE it is
 *  drawn bottom-right ON the cover rather than in the meta row — the place
 *  every video app puts a duration, and the only way the meta row fits on one
 *  line at 320px (see .bp-dur in app.css for the measurement that forced it).
 *  It is still emitted in the meta row too; CSS shows exactly one of the two,
 *  so an opened card reads as it always has and nothing is announced twice.
 *
 *  A tile's frame is therefore a WRAPPER span with the image inside it as
 *  .vthumb — the shape app.js already uses, which is why `.bp-thumb .vthumb`
 *  was already in app.css — instead of .bp-thumb on the <img> itself. The
 *  badge needs a box to be positioned in; an <img> cannot hold one.
 *
 *  `stamp` is the same bottom-right badge slot, but for a trash tile, which
 *  has no duration worth showing and every use for "when did I delete this" —
 *  pass one or the other, never both, or the two badges would sit on top of
 *  each other. */
function thumbHtml(url, label, href, opts = {}) {
  const { tile = false, kind = "", dur = "", stamp = "" } = opts;
  const durBadge = tile && dur
    ? `<span class="bp-dur"><span class="sr-only">Length </span>${escapeHtml(dur)}</span>` : "";
  /* THE SAME BADGE, A DIFFERENT FACT. A trash tile has no use for a duration
     and every use for "when did I delete this", so it passes `stamp` INSTEAD
     of `dur` and the bottom-right badge says that instead. `bp-dur` is kept on
     the class list on purpose: it is the entire visual definition (position,
     ground, mono, and the `[open]` rule that hides it once the card becomes a
     row), and `bp-stamp` is only a semantic hook. Pass one or the other, never
     both — they would sit on top of each other. */
  const stampBadge = tile && stamp
    ? `<span class="bp-dur bp-stamp"><span class="sr-only">Deleted </span>${escapeHtml(stamp)}</span>` : "";
  if (!url) {
    return tile
      ? `<span class="bp-thumb" title="${escapeHtml(label || "")}"
           ><span class="vthumb-none">${escapeHtml(kind || "no cover")}</span>${durBadge}${stampBadge}</span>`
      : "";
  }
  if (tile) {
    return `<span class="bp-thumb" title="${escapeHtml(label || "")}"
      ><img class="vthumb" src="${escapeHtml(url)}" alt="" loading="lazy" decoding="async">${durBadge}${stampBadge}</span>`;
  }
  const img = `<img class="bp-thumb" src="${escapeHtml(url)}" alt="" loading="lazy" decoding="async"
         title="${escapeHtml(label || "")}">`;
  // safeUrl("") is NOT empty — it resolves against location.origin and hands
  // back the current page, so an entry with no sourceUrl would render a
  // thumbnail linking to the app itself. Ask whether there is a url first.
  const safe = href ? safeUrl(href) : "";
  return safe
    ? `<a class="bp-thumb-link" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer"
         aria-label="Open the original video">${img}</a>`
    : img;
}

/** A STATUS CHIP WITH TWO FACES.
 *
 *  A tile is 138px wide at 320px and its meta row has 116px to hold a status
 *  and the facts beside it, so a twelve-to-nineteen character status wrapped
 *  the row onto a second line — which the owner looked at and rejected
 *  (2026-08-19: "the script status and the other details arent in line with
 *  each other"). Every other lever was measured first: the card is wider now
 *  (180px floor), the chip's padding and the facts' gaps are tighter, and the
 *  duration moved onto the cover. Wording was the last of them, not the first.
 *
 *  BOTH strings are always in the DOM. `.st-full` is the real one — it is what
 *  a list row and an opened card draw, and on a tile it is still there,
 *  visually hidden, so it remains the chip's accessible name. `.st-tile` is
 *  the short face, aria-hidden, drawn only on a closed tile. So the accessible
 *  name never shortens, and nowhere with room for the full wording loses it.
 *
 *    couldn't fetch       -> no video     writing your script -> writing
 *    couldn't write       -> no script    original script     -> original
 *    script ready         -> ready        not scripted        -> not made
 *    writing N scripts    -> writing + N  N scripts ready     -> ready + N
 *    poor fit / no script / writing / ready -> unchanged, they already fit
 *
 *  `no script` is the tile face of BOTH "couldn't write" and the legacy
 *  branded-but-scriptless row, deliberately: to a creator they are the same
 *  sentence, both are red, and the two full wordings are one Tab away in the
 *  accessible name and one click away in the opened card. */
function statusChip(cls, full, short, dot = false, count = 0) {
  const mark = dot ? `<i class="bp-dot"></i>` : "";
  const klass = cls ? `chip ${cls}` : "chip";
  /* THE COUNT RIDES INSIDE THE SHORT FACE, and only there — .st-n is styled in
     the .script-grid block next to .st-tile.
     `full` already states the number in words ("3 scripts ready"), which is
     what the accessible name and an opened card carry. A second copy of it
     alongside that sentence would paint "3 scripts ready · 3" in the list
     layout. Putting the figure INSIDE .st-tile makes that impossible by
     construction rather than by a second visibility rule that can drift from
     the one .st-tile already has.
     Nothing is emitted at 1: one script has no count worth drawing, and the
     tile face is the whole word. */
  const n = count > 1 ? `<i class="st-n">${escapeHtml(String(count))}</i>` : "";
  if (!short || short === full) return `<span class="${klass}">${mark}${escapeHtml(full)}</span>`;
  return `<span class="${klass}">${mark}<span class="st-tile" aria-hidden="true">${escapeHtml(short)}${n}</span>`
    + `<span class="st-full">${escapeHtml(full)}</span></span>`;
}

/** Keep a click on a link inside a <summary> from also toggling the card.
 *  The browser's disclosure toggle is the summary's activation behaviour, so
 *  stopping the event at the anchor is what prevents it — the anchor's own
 *  navigation is a default action and still happens. Covers the ↗ too, which
 *  until now opened the video AND flipped the card open behind it. */
function stopSummaryLinks(root) {
  root.querySelectorAll("summary a").forEach((el) =>
    el.addEventListener("click", (e) => e.stopPropagation()));
}

/** Animate a <details> SHUT as well as open.
 *
 *  A <details> destroys its content the instant `open` is unset, so a closing
 *  animation has nothing left to run on. This holds the card open, plays
 *  `bp-close`, and only then closes it — so the body visibly lifts back up into
 *  the summary it belongs to instead of vanishing.
 *
 *  Under reduced motion it does NOTHING and lets the browser close natively.
 *  That is not politeness: the blanket `animation: none !important` means
 *  `animationend` would never fire, and the card could never be shut again.
 *  The timeout below is the same guard for a dropped event mid-transition.
 */
function wireDisclosureMotion(root) {
  if (!root) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  root.querySelectorAll("details.bp-item > summary").forEach((sum) => {
    if (sum.dataset.motion) return;                 // a repaint must not stack handlers
    sum.dataset.motion = "1";
    sum.addEventListener("click", (e) => {
      const card = sum.parentElement;
      if (!card.open) return;                       // opening: CSS bp-open has it
      const body = card.querySelector(":scope > .bp-body");
      if (!body) return;
      e.preventDefault();                           // stop the instant native close
      body.classList.add("bp-closing");
      let closed = false;
      const finish = () => {
        if (closed) return;
        closed = true;
        body.classList.remove("bp-closing");
        card.open = false;
      };
      body.addEventListener("animationend", finish, { once: true });
      setTimeout(finish, 260);
    });
  });
}
/* LINK-SHAPE:BEGIN — pure, URL-only; sliced out by tools/test_link_shape.mjs */
function normalizeUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  try {
    const u = new URL(s.includes("://") ? s : "https://" + s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.href;
  } catch { return null; }
}
function canonUrl(raw) {
  try {
    const s = String(raw || "").trim();
    const u = new URL(s.includes("://") ? s : "https://" + s);
    let host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    let path = u.pathname.replace(/\/+$/, "");
    let key = "";
    if (host === "youtu.be") { key = "?v=" + path.slice(1); host = "youtube.com"; path = "/watch"; }
    else if (host === "youtube.com" && u.searchParams.get("v")) key = "?v=" + u.searchParams.get("v");
    else if (host === "youtube.com") {
      /* /shorts/ID, /live/ID and /embed/ID ARE /watch?v=ID. YouTube redirects
         between them and yt-dlp reports webpage_url as the /watch form
         whichever you hand it, so leaving them unfolded made a Short a
         different video from itself: a second library entry for a link already
         saved, a miss on the lynxr_sources cache that paid for a second
         download + Whisper + tag pass, and a saturation count split across two
         rows. Shorts is the form creators actually paste. */
      const m = path.match(/^\/(?:shorts|live|embed)\/([^/]+)/);
      if (m) { key = "?v=" + m[1]; path = "/watch"; }
    }
    return host + path + key;
  } catch { return String(raw || "").trim().replace(/\/$/, ""); }
}
/* THE FOUR PLATFORMS, and nothing else. yt-dlp will happily fetch a great deal
   more than this, but the rest is not remakeable short-form video — a Netflix
   title, a news article, a Drive file, a podcast page. Every one of those still
   costs a download, a transcription and four model calls before it fails
   somewhere deep in the pipeline, and the creator watches "writing your script"
   for a minute to be told nothing useful. Refusing at the paste box is cheaper
   and is the only place that can say WHY.
   Matched on the HOSTNAME, never as a substring of the whole URL. The old
   /instagram\.com/ test also passed `instagram.com.example.net/x` and
   `evil.com/?from=tiktok.com` — both a plain lookalike and a query string. */
const PLATFORMS = [
  ["TikTok",    ["tiktok.com"]],
  ["Instagram", ["instagram.com"]],
  /* FACEBOOK AND YOUTUBE ARE OFF, NOT GONE (owner, 2026-08-26: "for now
     lets just do instagram and tiktok"). YouTube is dead from the worker's IP
     — YouTube bot-checks Fly's datacenter range, verified live against every
     yt-dlp player client — and a paste that is guaranteed a dead card is
     worse than a refusal that names the platform. The Apify route is proven
     (see HANDOFF 2026-08-26) and turning either platform back on is
     re-adding its row here and in app.js, SUPPORTED_HOSTS in
     process_adaptations.py, SUPPORTED in process_blueprints.py, and the
     public copy (JSON-LD sentence, landing lede, FAQ). Old youtube/facebook
     records keep rendering — labels, covers and hydration are all still
     wired — this list gates NEW pastes only. */
];
const SUPPORTED_LIST = "TikTok or Instagram";
const hostOf = (raw) => {
  try {
    const s = String(raw || "").trim();
    return new URL(s.includes("://") ? s : "https://" + s).hostname
      .toLowerCase().replace(/^www\./, "");
  } catch { return ""; }
};
/** The platform's display name, or null if the link is not one we accept.
    Subdomains count — vm.tiktok.com, m.facebook.com, music.youtube.com are all
    the platform — but a domain that merely ENDS in one of these words is not. */
function platformOf(raw) {
  const host = hostOf(raw);
  if (!host) return null;
  for (const [label, domains] of PLATFORMS) {
    if (domains.some((d) => host === d || host.endsWith("." + d))) return label;
  }
  return null;
}
// Unsupported links are now refused before anything stores them, so "Link" is
// only ever seen on rows saved before this gate existed.
const platformLabel = (u) => platformOf(u) || "Link";

/* IS THIS A LINK TO ONE VIDEO, or just a page on the right site? The hostname
   gate accepted instagram.com/explore/ and painted the loading beat for a
   FEED (owner: "dont allow the explore page to be read come on"). The
   platform decides the shape a single video's path must have:
     instagram: /reel/<code>, /reels/<code>, /p/<code>, /tv/<code>, optionally
                behind a /<username> prefix; the code is at least 10 characters
     tiktok:    /@user/video/<19-20 digits>, /t/<code>, and the vm./vt. short
                hosts (code at least 9 characters)
   Everything else on an accepted host is not a video: a profile, a photo post,
   /explore/, /foryou, or a link cut off mid-paste. Refusing it here costs
   nothing instead of a download. linkShape() says WHICH of those it is, so the
   sentence can be specific; videoLikePath() is its yes/no. */
/* linkShape(raw) -> "ok" | "cut_off" | "profile" | "photo" | "page".
   A RULE-FOR-RULE MIRROR of link_shape() in pipeline/process_adaptations.py,
   which refuses the same links at claim time (the console can walk around this
   one). pipeline/link_shapes.json is the shared truth, tested in Python
   (test_link_checks.py) and here (tools/test_link_shape.mjs): change one, change
   both. The caller has already checked platformOf(raw). */
function linkShape(raw) { return LynxrProduct.generationLinkShape(raw); }

function videoLikePath(raw) {
  return !!platformOf(raw) && linkShape(raw) === "ok";
}
/** THE PASTE BOX'S ONE VERDICT: null for a link lynxr will read, otherwise the
    sentence saying why not and what to paste instead. Both composers (the app's
    and the home page's two) used to carry this ladder inline, word for word;
    it lives here once so the submit check and the clear-when-fixed check below
    can never disagree. Nothing new is decided — normalizeUrl(), platformOf()
    and videoLikePath() are the gate, in the order they always ran. */
function linkProblem(raw) {
  const s = String(raw || "").trim();
  if (!s) return `Paste a ${SUPPORTED_LIST} video link first.`;
  const url = normalizeUrl(s);
  if (!url) return `That isn't a link — paste the address of a ${SUPPORTED_LIST} video, like tiktok.com/@name/video/…`;
  const plat = platformOf(url);
  if (plat) {
    const shape = linkShape(url);
    if (shape === "cut_off") return "That link looks cut off — copy the full link from the share button and paste it again.";
    if (shape === "profile") return "That's a profile, not a video — open the video itself and copy its link from the share button.";
    if (shape === "photo") return "That's a photo post — lynxr works from videos. Paste a video link instead.";
    if (shape !== "ok") return "That's a page, not a video — paste the link to one specific video.";
  }
  if (!plat) {
    const h = hostOf(url);
    return `lynxr only reads ${SUPPORTED_LIST} links` + (h ? ` — that one is from ${h}.` : ".");
  }
  return null;
}
/* LINK-SHAPE:END */
/** Wire a paste box's clear-when-fixed: once flagged, each edit re-asks
    linkProblem(), and a link that now passes — or a box emptied to start over —
    drops the error at once rather than on the next send. A still-wrong edit
    leaves the message alone, so a screen reader is not re-read a sentence on
    every keystroke; the live badge in the box is already tracking it. */
function clearLinkErrorOnFix(input, msgId) {
  input.addEventListener("input", () => {
    if (input.getAttribute("aria-invalid") !== "true") return;
    if (!input.value.trim() || !linkProblem(input.value)) clearFieldError(input, msgId);
  });
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const listOf = (xs) => xs.length < 2 ? (xs[0] || "")
  : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function agoLabel(iso) {
  const t = new Date(iso || 0).getTime();
  if (!t) return "";
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  return String(iso).slice(0, 10);
}

/** Two-click delete. `confirm()` is unusable here — browsers suppress repeated
    dialogs and then return false instantly, so a "confirmation" silently stops
    confirming. Copied from app.js so both apps disarm identically. */
function armDelete(btn, label, onConfirm) {
  let timer = null;
  // Remember the button's FACE, not just its label: some of these are a trash
  // icon, and restoring them with textContent would replace the svg with a
  // word and leave the button permanently wrong after the first disarm.
  const face = btn.innerHTML;
  const disarm = () => {
    clearTimeout(timer);
    btn.classList.remove("armed");
    btn.innerHTML = face;
  };
  /* A double-click used to delete: the first click armed the button and the
     second landed on the armed one milliseconds later, so the safeguard was
     defeated by an ordinary slip of the finger — and this button now sits
     beside Save, which people press often. The armed button therefore ignores
     anything that arrives too quickly to be a considered second press. */
  let armedAt = 0;
  const SETTLE_MS = 450;
  btn.addEventListener("click", (e) => {
    /* BOTH, and stopPropagation alone was not enough — measured 2026-08-23.
       Since the Trash became a .script-grid, the bin lives INSIDE a <summary>,
       and a <details> opens on the click's DEFAULT ACTION, not on a bubbling
       listener. stopPropagation stops listeners; only preventDefault stops the
       disclosure. So arming the bin also flipped the tile open into a
       full-width row and threw "Are you sure?" to the far right of the screen,
       out from under the finger that had just pressed it — on the one control
       in the app that deletes something permanently.
       Safe on every other call site: these are all `type="button"`, which has
       no default action of its own to cancel. */
    e.stopPropagation();
    e.preventDefault();
    if (!btn.classList.contains("armed")) {
      btn.classList.add("armed");
      btn.innerHTML = "Are you sure?";
      btn.title = "This cannot be undone";
      armedAt = performance.now();
      timer = setTimeout(disarm, 5000);
      return;
    }
    if (performance.now() - armedAt < SETTLE_MS) return;   // that was a double-click
    clearTimeout(timer);
    onConfirm();
  });
  btn.addEventListener("blur", disarm);
}

/** Short, speakable, unambiguous code for the creator to say on camera —
    spec §6.2. This is the one attribution path that works today with no
    router and no platform cooperation: the viewer types it, the brand reports
    the redemption, and that conversion is exactly attributed to this video.
    No I/O/0/1 — they get misheard and mistyped. */
function trackCode(brandName) { return LynxrProduct.attributionCode(brandName); }

// ---------- Supabase ----------
const SB_URL = "https://esakjfogplfszievvabi.supabase.co";
const SB_KEY = "sb_publishable_pTFNX2B94PE_DFLL799w4A_4VcH2xTN";

/* THE CLIP CDN — OFF UNTIL THIS STRING IS SET, and while it is empty every URL
   below comes back untouched, so the app behaves exactly as it did.
   Set it to the proxied Cloudflare hostname (cdn.lynxr.io) once that DNS record
   and its cache rule exist. Both hosts are already allowed by the CSP's
   media-src and img-src, so turning it on is this one string and nothing else.

   WHY IT EXISTS: on 2026-09-07 the whole Supabase project went to HTTP 402,
   `exceed_egress_quota`, and took sign-in, the database, storage and the worker
   with it. Clips have been served straight out of storage since 2026-08-24,
   when the original stopped playing in a TikTok iframe (where TikTok paid for
   the bytes) and became a self-hosted proxy. Every play, and every metadata
   fetch, has come out of the egress allowance since.

   REWRITTEN AT RENDER TIME, ON PURPOSE, rather than at upload time. Every
   existing adaptation row already stores a Supabase URL and
   pipeline/process_adaptations.py builds more of them the same way, so
   rewriting here means no database migration — which also means it can ship
   while the project is restricted and those rows cannot even be read. It is
   also one string to clear if the CDN ever has to come back out.

   NARROW BY DESIGN: only public storage objects are rewritten. The REST and
   auth endpoints must keep going straight to Supabase. */
const CLIP_CDN = "";                       // e.g. "https://cdn.lynxr.io"
const SB_PUBLIC_PREFIX = `${SB_URL}/storage/v1/object/public/`;

function cdnUrl(u) {
  const s = String(u || "");
  if (!CLIP_CDN || !s.startsWith(SB_PUBLIC_PREFIX)) return s;
  return CLIP_CDN + s.slice(SB_URL.length);
}

// Where this app lives, for the links Supabase mails back — confirmation and
// password reset. It moved off /creator.html to an unlisted directory so the
// homepage can be a public marketing page; a stale value here does not fail
// loudly, it just mails people a 404, so it is defined once and used for both.
// Supabase must also allow it: Authentication -> URL Configuration -> Redirect
// URLs needs https://lynxr.io/** or the link is rejected as an open redirect.
/* Where confirmation and password-reset emails send people back to. The home
   page since /creatorsonly/ was retired (2026-09-15); that path is now a stub
   that forwards here, so links already sitting in inboxes still work. */
const CREATOR_PATH = "/";
const SB_SESSION_KEY = "lynxr_creator_session";

let SB_TOKEN = null, SB_EMAIL = null, SB_UID = null, SB_REFRESHING = null;
let SYNC_OK = false;
// library[] is every video the creator has sent, ONE entry per video for the
// whole account — a video belongs to them, not to a brand, so the same link
// scripted for three brands is still one row here.
// adaptations[] are the scripts — kept as a flat top-level array because that
// is exactly what the worker iterates; nesting them inside brands would break
// pipeline/process_adaptations.py.
// `about` / `never` are the creator's own words about themselves, and the only
// biography ADAPT_SYSTEM rule 8 lets a script use. `askDone` records which of
// those questions have been put to them — answered or skipped alike, so the
// card asks once and then stops. See ASK_QS.
const BLANK_ME = { name: "", niches: [], brands: [], adaptations: [], library: [],
                   trash: [], contactEmail: "", emailOptIn: false,
                   about: "", never: "", askDone: [], theme: "", noticesSeen: [],
                   // priority "deals" | "rate" | "perform" | "grow" (what the creator cares about most; an older build stored
                   // views | followers | engagement, which migrateUgc() maps on read);
                   // goal {metric: that priority, target, at}; setup {v, steps:{<id>:"done"|"skipped"|"later"}, at}:
                   // the setup stepper's answers. tour {at, how:"done"|"skipped"}: the sidebar walkthrough was seen, so it
                   // does not repeat on another device.
                   // deals [{at, brand}]: brand deals the creator logged by hand (the "deals" goal counts this month's).
                   // rate {usd, at}: the creator's own current rate per video, self-reported (the "rate" goal's progress).
                   // firstWin {at, adid, doneAt, tip}: the first-script screen was shown (once per account, synced); tip = when
                   // "got it" or a line copy dismissed the copy tip. postsSeenAt: when Posts was last opened with new numbers
                   // waiting (it clears the new-numbers callout). Both are onboarding v2 (ONBOARD_V2_LIVE).
                   // briefsSeen [briefId]: Lynx briefs this creator has opened (the unread dot under Library). null = not seeded yet.
                   priority: null, goal: null, setup: null, tour: null, deals: [], rate: null, firstWin: null, postsSeenAt: null, briefsSeen: null };

/** Delete a script the recoverable way: it moves to the trash with a stamp and
 *  the name of the company it was written for, so Settings can offer it back.
 *  Nothing here is free to remake — a delete used to be the one action in the
 *  app that destroyed something you had paid for, behind a single arm. */
function trashAdaptations(pred) {
  const goes = (ME.adaptations || []).filter(pred);
  if (!goes.length) return 0;
  ME.trash = ME.trash || [];
  for (const a of goes) {
    SEEN.delete(a.id);
    ME.trash.unshift({ ...a, deletedAt: new Date().toISOString() });
  }
  ME.adaptations = ME.adaptations.filter((a) => !pred(a));
  return goes.length;
}
let ME = { ...BLANK_ME };

const saveSession = (s) => { try { localStorage.setItem(SB_SESSION_KEY, JSON.stringify(s)); } catch {} };
const loadSession = () => { try { return JSON.parse(localStorage.getItem(SB_SESSION_KEY)); } catch { return null; } };
const clearSession = () => { try { localStorage.removeItem(SB_SESSION_KEY); } catch {} if(typeof clearCampaignForm === "function")clearCampaignForm(); };

function adoptSession(sess, fallbackEmail) {
  SB_TOKEN = sess.access_token;
  SB_EMAIL = sess.user?.email || fallbackEmail || SB_EMAIL;
  SB_UID = sess.user?.id || SB_UID;
  saveSession(sess);
}

async function sbSignIn(email, password) {
  const res = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error_description || body.msg || "Sign-in failed");
  }
  adoptSession(await res.json(), email);
}

/** Self-serve account creation. Returns "in" when Supabase handed back a
    session (email confirmation is off — go straight into the app) or "confirm"
    when it didn't.

    "confirm" covers two cases on purpose. The honest one is a genuinely new
    address awaiting its confirmation link. The other is an address that already
    has an account: Supabase answers that with a decoy user carrying no
    identities, deliberately, so this endpoint can't be used to find out who has
    an account here. Telling the two apart would undo that, so both get the same
    "check your email" answer. */
async function sbSignUp(email, password, invite) {
  // Tell Supabase where the confirmation link should land, per signup, instead
  // of relying on the project's single Site URL. That setting pointed at
  // localhost, so every confirmation email sent a real user to a page only the
  // developer's laptop could serve. location.origin is whatever host actually
  // served this page, so the link always comes back to the same deployment.
  // …and, when a pasted video is waiting, that video rides along on it (confirmRedirect).
  const back = encodeURIComponent(confirmRedirect());
  const res = await fetch(`${SB_URL}/auth/v1/signup?redirect_to=${back}`, {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    // The invite code rides along as signup metadata. GoTrue writes `data` into
    // raw_user_meta_data BEFORE the gate trigger runs, which is the only way the
    // trigger can see a value that isn't the email or the password.
    // The agreement rides in the same metadata, so the account carries what it agreed to (consentStamp).
    body: JSON.stringify({ email, password,
      data: invite ? { invite, consent: consentStamp("password") } : { consent: consentStamp("password") } }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error_description || body.msg || body.message || "Sign-up failed");
  if (body.access_token) { adoptSession(body, email); return "in"; }
  return "confirm";
}

/* What the agreement line was agreeing to, stamped onto a NEW account's user metadata (GoTrue writes
   `data` into raw_user_meta_data on signup and ignores it for an existing account). */
const consentStamp = (via) => ({ privacy: PRIVACY_VERSION, terms: TERMS_VERSION, at: new Date().toISOString(), via });

/* Where the confirmation link lands: this app, plus the pasted video when one is waiting (?paste=).
   The paste rides INSIDE the link because a confirmation link opens in a new tab — often a different
   browser — where this tab's sessionStorage does not exist; before this, that is exactly where the
   paste was lost. Same two-hour window as the stash. */
function confirmRedirect() {
  const u = new URL(CREATOR_PATH, location.origin);
  let p = null;
  try { p = JSON.parse(sessionStorage.getItem(PASTE_KEY) || "null"); } catch {}
  if (p && p.url && Date.now() - (p.at || 0) <= PASTE_TTL_MS && !linkProblem(p.url)) u.searchParams.set("paste", p.url);
  lynxLinkStash();                 // a confirmation opened in this browser finds it even if the mail's link loses the query
  return withLynxLink(u.href);
}

/* The confirmation mail again — from "check your email" and from a sign-in refused with "Email not
   confirmed". Throws "<status> <error_code> <message>" for resendError(). */
async function sbResendSignup(email) {
  const back = encodeURIComponent(confirmRedirect());
  const res = await fetch(`${SB_URL}/auth/v1/resend?redirect_to=${back}`, {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "signup", email }),
  });
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    throw new Error(`${res.status} ${b.error_code || ""} ${b.error_description || b.msg || b.message || "failed"}`.replace(/\s+/g, " ").trim());
  }
}

/* SEATS. The invited group is finite and the front door closes by itself —
   see the signup gate in supabase/schema.sql. THE DATABASE IS THE LOCK; this
   is only so a full gate can say so in words.

   WHICH WAY IT FAILS, AND WHY THE TWO HALVES FAIL DIFFERENT WAYS.

   `open` fails OPEN. If the RPC is missing (a database without the migration)
   or the network is down, the page behaves exactly as it did before and the
   trigger still refuses the account — an unreachable check must not lock out a
   creator who is entitled to sign up.

   `invite_required` fails CLOSED, i.e. toward showing the field. Once invites
   are the gate, hiding #invite-wrap on a failed RPC guarantees a refusal the
   creator cannot fix from the screen they are looking at: they submit with no
   code and are told "that email isn't on the invite list", with nowhere to put
   the code sitting in their inbox. Showing an invite field to someone who does
   not need one costs an ignorable input; hiding it from someone who does costs
   the signup. It used to default to false, which meant a single failed fetch
   silently removed the only control that makes signup possible.

   `reached` says which of the two situations produced the answer — `true` is
   "the server told us this", `false` is "we never heard back and these are
   defaults". Nothing renders differently on it today; it exists so a caller
   can never mistake a default for a fact. */
// Reworded for the merged home (owner, 2026-08-26 merge): the old sentence
// ended "join the waitlist at lynxr.io", which pointed at the page the reader
// is already ON once / and /creatorsonly/ are the same document. The link
// itself — #gate-full, HOME only — carries the action now.
const FULL_MSG = "lynxr is invite-only and full right now — "
  + "we'll come to you as we open up.";
let SEATS_OPEN = null;                       // null = not asked yet
let INVITE_REQUIRED = false;
/* THE WAITLIST'S CLOSED GATE (owner, 2026-11-20; plan ~/.claude/plans/waitlist-referral-queue.md). With invites required,
   most people who reach "create your account" are let in WITHOUT typing a code (a Lynx roster invite, a release link
   whose code rides silently from ?c=, or Google with the same address), so the code box stays hidden until the
   server has actually refused a code (signupError sets CODE_ASKED). GATE_UP_NOTE is the line home.js asks for when
   the waitlist routes someone straight to "create your account" (gateUpFromWaitlist). */
let CODE_ASKED = false;
let GATE_UP_NOTE = "";

/* The invite that brought them here. An invite link is
   /?signup=1&e=<email>&c=<code> (older invites say /creatorsonly/, whose stub
   forwards here with the query intact), so the common path is one click
   and nothing to type; the code field exists for someone who has the mail open
   on their phone and the app on a laptop. */
const INVITE = new URLSearchParams(location.search).get("c") || "";
const INVITED_EMAIL = new URLSearchParams(location.search).get("e") || "";
/* THE PASTE THAT RODE THE CONFIRMATION EMAIL (see confirmRedirect). Read once and wiped off the
   address bar at load — the #fragment is kept, sessionFromLink() still needs it. Acted on ONLY in
   resume(), and only when a fresh session arrived in this same load: a bare lynxr.io/?paste=… does
   nothing. */
const LINK_PASTE = (() => {
  const u = new URL(location.href);
  if (!u.searchParams.has("paste")) return "";
  const v = (u.searchParams.get("paste") || "").slice(0, 500);
  u.searchParams.delete("paste");
  try { history.replaceState(history.state, "", u.pathname + u.search + u.hash); } catch {}
  return v;
})();

// What we assume when the RPC does not answer: sign-in stays possible, and the
// invite field is shown. See the block above for why those two go opposite ways.
const GATE_UNKNOWN = { open: true, invite_required: true, reached: false };

async function signupState() {
  try {
    const res = await fetch(`${SB_URL}/rest/v1/rpc/signup_state`, {
      method: "POST",
      headers: { apikey: SB_KEY, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!res.ok) return { ...GATE_UNKNOWN };
    const s = await res.json();
    // A database with no gate row answers null. That is not an answer either —
    // it is the same "we do not know" as a 500, so it takes the same defaults.
    return s && typeof s === "object" ? { ...s, reached: true } : { ...GATE_UNKNOWN };
  } catch { return { ...GATE_UNKNOWN }; }
}

/* Only ever speaks up in create mode: a closed door is no reason to stop
   someone signing in, and saying "we're full" over the sign-in form would read
   as "your account is gone". */
function applySeatState() {
  if (GATE_MODE !== "up") return;
  // The invite field is shown only when the database says invites are the gate,
  // so the same build serves an open signup, a seat-capped one and an
  // invite-only one without a redeploy.
  const wrap = document.getElementById("invite-wrap");
  if (wrap) wrap.hidden = !(INVITE_REQUIRED && CODE_ASKED);
  if (SEATS_OPEN === false) {
    document.getElementById("gate-go").disabled = true;
    document.getElementById("err").textContent = FULL_MSG;
    // The merged home's own seats-full line, with the wait-list link on it —
    // see FULL_MSG's own comment for why the wording differs on this page.
    if (HOME) document.getElementById("gate-full").hidden = false;
  } else {
    document.getElementById("gate-full")?.setAttribute("hidden", "");
  }
}

function refreshSeats() {
  signupState().then((s) => {
    SEATS_OPEN = s.open !== false;
    INVITE_REQUIRED = s.invite_required === true;
    applySeatState();
    applyOauthState();
  });
}

/* THE AUTH MAILER FAILING. GoTrue answers 500 / `unexpected_failure` with
   "Error sending confirmation email" (signup), "Error sending recovery email"
   (password reset), and the same shape for its other mails. MEASURED
   2026-09-12 against the live project: /auth/v1/recover returned exactly
   `{"code":500,"error_code":"unexpected_failure","msg":"Error sending recovery
   email"}` while the SMTP credentials were broken.

   Signup ROLLS BACK when this happens — no row in auth.users — so it looks
   like nothing happened at all. Nothing matched it before, so it fell through
   to "check your connection", and for eleven days (no signup succeeded after
   2026-08-31) creators were told their internet was the problem while their
   internet was fine. Owner, 2026-09-12: "people couldnt sign up".
   Say whose fault it is. */
const MAILER_FAILURE = /error sending .*e-?mail|email_send|smtp/i;

function signupError(raw) {
  const s = String(raw || "");
  // First, ahead of the `unexpected_failure` seat branch below: a mailer fault
  // carries that same error_code, and must never read as "we're full".
  if (MAILER_FAILURE.test(s))
    return "We couldn't send your confirmation email — that's a problem on our end, "
      + "not your connection. No account was made, so try again later.";
  /* The seat gate refusing an account. MEASURED against the live project on
     2026-08-12, because the wording here is not obvious: GoTrue passes the
     trigger's own `raise exception` text straight through as `message`, so what
     arrives is "lynxr: signups are closed — all 4 seats are taken" with a 500,
     NOT the generic "Database error saving new user" that a raise inside
     auth.users is usually said to produce. Both are matched — the second as a
     fallback, since which one you get depends on the GoTrue version and it
     costs nothing to cover.

     Only reachable by a page that was already open when the last seat went;
     signup_open() disables the button before this in the normal case. Re-ask
     on the way out so a genuine database fault doesn't leave the gate claiming
     to be full forever. */
  // Invite refusals, same delivery route as the seat message below: the
  // trigger's own text arrives as `message` with a 500. Named separately
  // because "you're not on the list" and "that code is wrong" are different
  // problems and the second one is fixable by the person reading it.
  /* THE WAITLIST'S REFUSALS (plan waitlist-referral-queue step 9). On the home page with the waitlist markup, "not
     invited" (and a bare database refusal, which is how a Google return can arrive) says the doors open in batches
     and offers the waitlist card with the typed email (#gate-wl-offer). A code that does not match asks for the
     one in their lynxr email and shows the code box. Without the waitlist markup the old sentences stand. */
  if (WAITLIST_ON) {
    if (/no invite for this address/i.test(s) || /database error saving new user|unexpected_failure/i.test(s)) {
      document.getElementById("gate-wl-offer")?.removeAttribute("hidden");
      return WL_REFUSED_SAYS;
    }
    if (/invite code does not match/i.test(s)) {
      CODE_ASKED = true;
      document.getElementById("invite-wrap")?.removeAttribute("hidden");
      return WL_BAD_CODE_SAYS;
    }
  }
  if (/no invite for this address/i.test(s))
    return "That email isn't on the invite list. Use the address your invite was sent to, "
      + "or join the waitlist at lynxr.io.";
  if (/invite code does not match/i.test(s))
    return "That invite code isn't right — check the link in your invite email.";

  if (/signups are closed|seats are taken/i.test(s)
      || /database error saving new user|unexpected_failure/i.test(s)) {
    refreshSeats();
    return FULL_MSG;
  }
  if (/already registered|already been registered|user already/i.test(s))
    return "That email already has an account — sign in instead.";
  if (/password/i.test(s) && /short|least|weak|characters/i.test(s))
    return "That password is too short — use at least 8 characters.";
  if (/valid email|invalid.*email|email.*invalid|unable to validate/i.test(s))
    return "That doesn't look like a valid email address.";
  if (/rate|too many|429|for security purposes/i.test(s))
    return "Too many attempts — wait a minute and try again.";
  if (/signups? not allowed|signup.*disabled|not allowed for this instance/i.test(s))
    return "Sign-ups are closed right now — ask Lynx for an invite.";
  return "Couldn't create the account — check your connection and try again.";
}

/* WHAT A FAILED RESEND SAYS, plus how long the button should wait. GoTrue (2026) refuses a second mail
   to one address within 60 s with 429 "For security purposes, you can only request this after N
   seconds." — that number becomes the cooldown. The rate check runs before MAILER_FAILURE because its
   error_code (over_email_send_rate_limit) would match that pattern's /email_send/. */
function resendError(raw) {
  const s = String(raw || "");
  const wait = s.match(/after (\d+) seconds?/i);
  if (wait) return { text: `We sent one moments ago — you can ask for another in ${wait[1]} seconds.`, cooldown: Number(wait[1]) };
  if (/rate|too many|\b429\b/i.test(s)) return { text: "Too many emails just now — wait a few minutes, then try again.", cooldown: 0 };
  if (MAILER_FAILURE.test(s))
    return { text: "We couldn't send the email — that's a problem on our end, not your connection. Try again later.", cooldown: 0 };
  return { text: "Couldn't send it — check your connection and try again.", cooldown: 0 };
}

async function sbRefresh(refresh_token) {
  const res = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token }),
  });
  if (!res.ok) throw new Error("refresh failed");
  adoptSession(await res.json());
}

/** Access tokens expire hourly; refresh once and retry rather than dumping the
    creator back to the login screen mid-session. */
async function sbFetch(path, opts = {}) {
  const { ownerId, ...requestOpts } = opts;
  const attempt = () => {
    if (ownerId && (SB_UID !== ownerId || loadSession()?.user?.id !== ownerId)) throw new Error("Your account changed. Sign in again.");
    return fetch(SB_URL + path, {
      ...requestOpts,
      headers: {
        apikey: SB_KEY,
        Authorization: `Bearer ${SB_TOKEN || SB_KEY}`,
        "Content-Type": "application/json",
        ...(opts.headers || {}),
      },
    });
  };
  let res = await attempt();
  if (res.status === 401 && loadSession()?.refresh_token) {
    try {
      SB_REFRESHING = SB_REFRESHING
        || sbRefresh(loadSession().refresh_token).finally(() => { SB_REFRESHING = null; });
      await SB_REFRESHING;
      res = await attempt();
    } catch { /* fall through to the normal error */ }
  }
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
  const text = await res.text();          // writes come back 200 with an empty body
  return text ? JSON.parse(text) : null;
}

// ---------- persistence ----------
// One row per creator, keyed on auth.uid(); RLS makes it unreachable by anyone
// else. Saves are debounced because typing in a company form fires constantly.
let SAVE_T = null;
// True from the moment an edit is made until it is safely on the server. The
// sync loop refuses to pull while this is set: a pull mid-debounce replaces ME
// with the server's copy, and the pending write then posts that back over the
// edit that triggered it.
let SAVE_PENDING = false;

/* ---------- A SEND MUST SURVIVE THE NETWORK ----------

   MEASURED 2026-08-17. A creator pasted a reel at 23:46:01Z. The Fly worker ran
   a full sweep at 23:55, 23:58, 00:01, 00:05 and 00:08 and logged "nothing
   queued" every time; it finally saw the row at 00:11:05 and had the script
   written 45 seconds later. The worker was never down. The send had simply
   never reached Supabase — and for those 25 minutes the card on the creator's
   screen told them it was queued and would be picked up.

   Three things made a single failed POST unrecoverable:

     1. save() caught the failure, set a badge, and NEVER TRIED AGAIN.
     2. ME lived only in a variable, so locking the phone or discarding the tab
        took the send with it.
     3. pull() replaced ME wholesale, so the next successful read DELETED the
        unsent send from local state — the creator's slot spent, nothing to show.

   The three matching guarantees are below and in pull(): the row is mirrored to
   the device before the network is touched, a failed write retries until it
   lands, and a pull merges rather than overwrites.

   This is the half of the wait the poll cannot help with. The adaptive poll
   below closes the gap between a script being FINISHED and being SEEN; nothing
   down there can help a send that never left the building. */

let CLOUD_BASE = null;
let CLOUD_OWNER = null;
let SYNC_CONFLICT = false;
let SAVE_FLYING = null;
let SAVE_AGAIN = false;
const revisionCopy = value => JSON.parse(JSON.stringify(value));
let DIRTY = false;      // an edit the server has not acknowledged
let RETRY_T = null;
let RETRY_N = 0;
// Backoff, then a steady minute. It never gives up while the tab is open: the
// creator has already spent a script slot, so "we stopped trying" is not an
// outcome worth having. The reconnect handlers below jump the queue.
const RETRY_MS = [2000, 5000, 10000, 20000, 30000, 60000];

/* The device mirror. Keyed per account: a phone gets shared, and one creator's
   library is not another's to find. Cleared on sign-out for the same reason. */
const meKey = () => `lynxr_creator_row_${SB_UID || "anon"}`;
function saveLocalMe() {
  // Private mode and quota both throw. Losing the mirror is survivable — the
  // network path still runs — so this must never take the send down with it.
  try { localStorage.setItem(meKey(), JSON.stringify({ data: ME, dirty: DIRTY, base: CLOUD_OWNER === SB_UID ? CLOUD_BASE : null })); } catch {}
}
function clearLocalMe() { try { localStorage.removeItem(meKey()); } catch {} }

/* APPEARANCE. Two stores on purpose, and they answer different questions.

   localStorage is authoritative for THIS BROWSER: it is readable by theme.js
   before the first paint, before Supabase has been asked anything and before
   anyone has signed in, which is what stops the sign-in gate flashing dark on
   its way to light. It is also the key the twelve public pages and the agency
   app read, so one choice covers the whole origin.

   ME.theme is the copy that TRAVELS. A creator who signs in on a new laptop
   has no localStorage there, so pull() adopts ME.theme once the row lands.
   The device copy wins where both exist — it is the more recent deliberate
   act, and it is the only one that could have been set while signed out. */
const THEME_KEY = "lynxr_theme";
const THEMES = ["dark", "light"];

function storedTheme() {
  try { const t = localStorage.getItem(THEME_KEY); return THEMES.includes(t) ? t : ""; }
  catch { return ""; }
}
/** What is on screen right now. */
function currentTheme() {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}
/** Paint it, and remember it on this device. Dark is the absence of the
    attribute rather than data-theme="dark", so the default state of the
    document and the default state of the stylesheet are the same thing. */
function applyTheme() {
  // LIGHT ONLY since 2026-09-15 (owner: "get rid of the dark mode"). Whatever a
  // creator's synced row or an old device setting says, paint light. The
  // Appearance select and every toggle are hidden in app.css; see theme.js.
  document.documentElement.setAttribute("data-theme", "light");
  try { localStorage.setItem(THEME_KEY, "light"); } catch {}
  return "light";
}

/** Adopt the device mirror into ME. Returns whether there was one to adopt. */
function restoreLocalMe() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(meKey())); } catch { return false; }
  if (!saved?.data) return false;
  ME = { ...BLANK_ME, ...saved.data };
  CLOUD_OWNER = SB_UID;
  CLOUD_BASE = saved.base && typeof saved.base === "object" && !Array.isArray(saved.base) ? saved.base : null;
  if (saved.dirty) DIRTY = true;
  if (applyEditDrafts()) DIRTY = true;   // autosave drafts (AUTOSAVE): the mirror may predate the last keystrokes
  if (migrateUgc()) DIRTY = true;
  return true;
}

/* ---------- AUTOSAVE: A SCRIPT EDIT IS SAVED AS IT IS TYPED (owner, 2026-11-02: "get rid of the check line, and just when
   they edit it, it saves automatically"; plan ~/.claude/plans/autosave-edits.md) ----------
   wireAdaptationCards applies every keystroke to ME and editDraftPut copies the whole edited script to this device
   (EDIT_DRAFTS, keyed per account) BEFORE anything touches the network. The device mirror (saveLocalMe) is not enough
   on its own. Drafts retain their acknowledged script base so a newer cloud edit cannot be silently overwritten.
   SAVING: EDIT_SAVE_MS after the last keystroke (at least every EDIT_SAVE_MAX_MS), at once when the line is left, on a
   view change and when the tab is hidden. Conditional saves rebase independent changes and stop on a real conflict.
   Saved drafts are held briefly for local feedback, never replayed over a newer cloud version. */
const EDIT_SAVE_MS = 1500;
const EDIT_SAVE_MAX_MS = 10000;
const EDIT_HOLD_MS = 60000;
const editDraftKey = () => `lynxr_edit_drafts_${SB_UID || "anon"}`;
let EDIT_DRAFTS = null;        // { [adid]: { rev, adaptation, orig, editedAt, at, savedAt } }, read from localStorage on first use
let EDIT_DRAFTS_KEY = "";      // whose drafts EDIT_DRAFTS holds
let EDIT_REV = Date.now();     // never reused across page loads, so a stored draft's rev cannot collide with a new one
let EDIT_T = null, EDIT_FIRST = 0, EDIT_FLYING = null, EDIT_AGAIN = false, EDIT_FAILING = false;
const EDIT_STATE = new Map();  // adid -> "saving" | "saved" | "failed" | "stopped": a repaint draws the same status
const EDIT_WORDS = { saving: "Saving…", saved: "Saved", failed: "Couldn't save · retrying", stopped: "Couldn't save" };

function editDrafts() {
  const k = editDraftKey();
  if (!EDIT_DRAFTS || EDIT_DRAFTS_KEY !== k) {
    EDIT_DRAFTS_KEY = k;
    try { EDIT_DRAFTS = JSON.parse(localStorage.getItem(k)) || {}; } catch { EDIT_DRAFTS = {}; }
  }
  return EDIT_DRAFTS;
}
function editDraftsStore() {
  const d = editDrafts();
  try {
    if (Object.keys(d).length) localStorage.setItem(editDraftKey(), JSON.stringify(d));
    else localStorage.removeItem(editDraftKey());
  } catch { /* private mode or full: ME still holds the edit and save() still runs */ }
}
function editDraftPut(a) {
  const previous = editDrafts()[a.id];
  const acknowledged = (CLOUD_OWNER === SB_UID && CLOUD_BASE?.adaptations || []).find(x=>x.id===a.id);
  const base = previous && !previous.savedAt ? previous.base : acknowledged?.adaptation;
  editDrafts()[a.id] = { base: base === undefined ? null : revisionCopy(base), rev: ++EDIT_REV, adaptation: JSON.parse(JSON.stringify(a.adaptation)),
    orig: a.adaptationOrig ? JSON.parse(JSON.stringify(a.adaptationOrig)) : null, editedAt: a.editedAt || null,
    at: new Date().toISOString(), savedAt: 0 };
  editDraftsStore();
}
function editDraftDrop(adid) { delete editDrafts()[adid]; editDraftsStore(); EDIT_STATE.delete(adid); paintEditState(adid); }
function editDraftsClear() { EDIT_DRAFTS = {}; try { localStorage.removeItem(editDraftKey()); } catch { /* private mode */ } }
function editUnsaved() { const d = editDrafts(); return Object.keys(d).filter((k) => !d[k].savedAt); }

/** One script's status line (.ad-save in its card footer); with no `state`, repaint what EDIT_STATE holds. */
function paintEditState(adid, state) {
  if (state !== undefined) { if (state) EDIT_STATE.set(adid, state); else EDIT_STATE.delete(adid); }
  const st = EDIT_STATE.get(adid) || "";
  document.querySelectorAll(`.ad-save[data-save-for="${CSS.escape(adid)}"]`).forEach((el) => {
    el.textContent = EDIT_WORDS[st] || "";
    el.classList.toggle("bad", st === "failed" || st === "stopped");
    el.hidden = !st;
  });
}
function editStateHtml(adid) {
  const st = EDIT_STATE.get(adid) || "";
  return `<span class="ad-save${st === "failed" || st === "stopped" ? " bad" : ""}" data-save-for="${escapeHtml(adid)}" role="status"`
    + ` aria-live="polite"${st ? "" : " hidden"}>${escapeHtml(EDIT_WORDS[st] || "")}</span>`;
}

/** Recover only unsaved deltas against their original acknowledged script.
    A saved draft is never reapplied over a newer native or worker edit. */
function applyEditDrafts() {
  const drafts = editDrafts();
  let dirty = false;
  for (const [id, draft] of Object.entries(drafts)) {
    if (draft.savedAt) {
      if (Date.now() - draft.savedAt > EDIT_HOLD_MS) delete drafts[id];
      continue;
    }
    const job = (ME.adaptations || []).find(a=>a.id===id);
    try {
      if (!job || !draft.base) throw new LynxrProduct.CreatorRevisionConflict();
      const merged = LynxrProduct.mergeCreatorRevision({adaptation:draft.base}, {adaptation:draft.adaptation}, {adaptation:job.adaptation});
      job.adaptation = merged.adaptation;
      if (!job.adaptationOrig && draft.orig) job.adaptationOrig = revisionCopy(draft.orig);
      if (draft.editedAt) job.editedAt = draft.editedAt;
      dirty = true;
    } catch (ex) {
      if (!(ex instanceof LynxrProduct.CreatorRevisionConflict)) throw ex;
      markSyncConflict();
    }
  }
  editDraftsStore();
  return dirty;
}
/** save()'s run() calls these three. revs = { adid: rev } of the unsaved drafts a write carries. */
function editRevsNow() {
  const d = editDrafts();
  return Object.fromEntries(Object.entries(d).filter(([, x]) => !x.savedAt).map(([k, x]) => [k, x.rev]));
}
function editSaveLanded(revs) {
  const d = editDrafts();
  const now = Date.now();
  for (const [adid, rev] of Object.entries(revs || {})) {
    if (d[adid] && d[adid].rev === rev) { d[adid].savedAt = now; paintEditState(adid, "saved"); }
  }
  editDraftsStore();
  EDIT_FAILING = false;
  if (editUnsaved().length) scheduleEditFlush(EDIT_SAVE_MS);     // typed again while it flew
}
function editSaveFailed(final) {
  const first = !EDIT_FAILING;
  EDIT_FAILING = true;
  const open = editUnsaved();
  for (const adid of open) paintEditState(adid, final ? "stopped" : "failed");
  if (first && !final && open.length) say("Couldn't save your edit yet. lynxr keeps trying, and keeps a copy on this device.", "bad");
}
function scheduleEditFlush(wait = EDIT_SAVE_MS) {
  if (!EDIT_FIRST) EDIT_FIRST = Date.now();
  clearTimeout(EDIT_T);
  EDIT_T = setTimeout(flushEdits, Math.max(0, Math.min(wait, EDIT_FIRST + EDIT_SAVE_MAX_MS - Date.now())));
}
async function flushEdits() {
  clearTimeout(EDIT_T); EDIT_T = null; EDIT_FIRST = 0;
  if (!editUnsaved().length) return;
  if (EDIT_FLYING) { EDIT_AGAIN = true; return EDIT_FLYING; }
  for (const adid of editUnsaved()) paintEditState(adid, "saving");
  EDIT_FLYING = (async () => {
    try {
      // Re-read first, so this write carries what the worker grafted since the last pull. pull() lays the drafts back
      // over the row and saves it itself when they are not on the server yet (SAVE_PENDING is set while it does).
      // Skipped while another write is pending or failed (DIRTY): a pull then would drop that local change.
      if (!SAVE_PENDING && !DIRTY && SB_TOKEN) { try { await pull(); } catch { /* offline: the save below queues the retry */ } }
      if (!SAVE_PENDING && editUnsaved().length) await save({ now: true });
    } finally {
      EDIT_FLYING = null;
      if (EDIT_AGAIN) { EDIT_AGAIN = false; flushEdits(); }
    }
  })();
  return EDIT_FLYING;
}

function scheduleRetry() {
  clearTimeout(RETRY_T);
  if (SYNC_CONFLICT) return;
  const wait = RETRY_MS[Math.min(RETRY_N, RETRY_MS.length - 1)];
  RETRY_N += 1;
  RETRY_T = setTimeout(() => { if (DIRTY) save({ now: true }); }, wait);
}

async function creatorRow(ownerId) {
  const rows = await sbFetch(`/rest/v1/lynxr_creators?id=eq.${encodeURIComponent(ownerId)}&select=id,data,updated_at`, {ownerId});
  assertCreatorOwner(ownerId);
  if (!Array.isArray(rows) || rows.length > 1 || rows[0] &&
      (rows[0].id !== ownerId || !rows[0].updated_at || !rows[0].data || Array.isArray(rows[0].data)))
    throw new Error("Incompatible cloud workspace response.");
  return rows[0] || null;
}
function assertCreatorOwner(ownerId) {
  if (!ownerId || ownerId !== SB_UID || loadSession()?.user?.id !== ownerId)
    throw new Error("Your account changed. Sign in again.");
}
function markSyncConflict() {
  SYNC_CONFLICT = true;
  SYNC_OK = false;
  clearTimeout(RETRY_T);
  RETRY_T = null;
  say("Cloud edits conflict with this device. Your local changes remain here; review and copy them before changing this workspace.", "bad");
}
function save({ now = false } = {}) {
  SAVE_PENDING = true;
  DIRTY = true;
  saveLocalMe();
  renderSyncBadge("saving");
  clearTimeout(SAVE_T);
  const run = () => {
    if (SAVE_FLYING) { SAVE_AGAIN = true; return SAVE_FLYING; }
    const ownerId = SB_UID;
    SAVE_FLYING = (async () => {
      do {
        SAVE_AGAIN = false;
        const revs = editRevsNow();
        try {
          assertCreatorOwner(ownerId);
          if (SYNC_CONFLICT || CLOUD_OWNER !== ownerId || CLOUD_BASE === null)
            throw new LynxrProduct.CreatorRevisionConflict();
          // Freeze this attempt, while later keystrokes remain in ME and its mirror.
          const before = revisionCopy(ME), base = revisionCopy(CLOUD_BASE);
          let landedRow = null;
          for (let attempt=0; attempt<4; attempt++) {
            const remote = await creatorRow(ownerId);
            const merged = LynxrProduct.mergeCreatorRevision(base,before,{...BLANK_ME,...(remote?.data || {})});
            assertCreatorOwner(ownerId);
            let rows;
            try {
              rows = await sbFetch(remote
                ? `/rest/v1/lynxr_creators?id=eq.${encodeURIComponent(ownerId)}&updated_at=eq.${encodeURIComponent(remote.updated_at)}&select=id,data,updated_at`
                : "/rest/v1/lynxr_creators?select=id,data,updated_at", {
                  ownerId, method:remote ? "PATCH" : "POST", headers:{Prefer:"return=representation"},
                  body:JSON.stringify(remote ? {data:merged} : {id:ownerId,data:merged})
                });
            } catch (ex) {
              if (/"code"\s*:\s*"23505"/.test(String(ex.message))) continue;
              throw ex;
            }
            assertCreatorOwner(ownerId);
            if (Array.isArray(rows) && rows.length === 0) continue;
            if (!Array.isArray(rows) || rows.length !== 1 || rows[0].id !== ownerId || !rows[0].updated_at || !rows[0].data)
              throw new Error("Couldn’t confirm this save. Your local changes remain on this device.");
            landedRow = rows[0];
            break;
          }
          if (!landedRow) throw new LynxrProduct.CreatorRevisionConflict();
          // Rebase edits made during I/O. Never mark those newer keystrokes saved.
          CLOUD_BASE = {...BLANK_ME,...landedRow.data};
          ME = LynxrProduct.mergeCreatorRevision(before,ME,CLOUD_BASE);
          DIRTY = JSON.stringify(ME) !== JSON.stringify(CLOUD_BASE);
          SAVE_AGAIN = DIRTY;
          SYNC_OK = true;
          RETRY_N = 0;
          clearTimeout(RETRY_T);
          RETRY_T = null;
          SERVER_IDS = new Set((CLOUD_BASE.adaptations || []).map(a=>a.id));
          SERVER_SEEN = true;
          saveLocalMe();
          editSaveLanded(revs);
        } catch (ex) {
          if (ownerId !== SB_UID || loadSession()?.user?.id !== ownerId) break;
          SYNC_OK = false;
          SAVE_AGAIN = false;
          if (ex instanceof LynxrProduct.CreatorRevisionConflict) markSyncConflict();
          else if (/lynxr_creators_data_size|"code"\s*:\s*"23514"/.test(String(ex?.message || ""))) {
            clearTimeout(RETRY_T);
            RETRY_T = null;
            SYNC_CONFLICT = true;
            say("Your library is too large to save — your local changes remain on this device.", "bad");
          } else scheduleRetry();
          saveLocalMe();
          editSaveFailed(SYNC_CONFLICT);
        }
      } while (SAVE_AGAIN && !SYNC_CONFLICT);
    })().finally(() => {
      SAVE_FLYING = null;
      SAVE_PENDING = false;
      renderSyncBadge();
    });
    return SAVE_FLYING;
  };
  if (now) return run();
  SAVE_T = setTimeout(run, 800);
  return Promise.resolve();
}

/* The two moments a dead connection actually comes back. Waiting out the rest
   of a backoff after the phone is already on wifi again is dead time on the one
   number that matters — how long the creator waits for their script. */
addEventListener("online", () => { if (DIRTY) save({ now: true }); });
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && DIRTY) save({ now: true });
});
/* AUTOSAVE: the tab going away saves what was typed. The write may not finish before the page does; the drafts are on
   this device either way and come back with the next pull. The browser's leave-page prompt appears only while a save is
   known to be failing (not a confirm dialog: nothing is decided in it, it only delays the close). */
document.addEventListener("visibilitychange", () => { if (document.hidden && editUnsaved().length) flushEdits(); });
addEventListener("pagehide", () => { if (editUnsaved().length) flushEdits(); });
addEventListener("beforeunload", (e) => {
  if (EDIT_FAILING && editUnsaved().length) { e.preventDefault(); e.returnValue = ""; }
});

/** Fill in anything a stored row predates, and return whether it changed —
    the caller saves only when it did, so a clean row costs no write. The
    library shipped after scripts did, so every existing adaptation needs a
    library entry retrofitted or a creator's earlier pastes would be missing
    from the company folder they now browse. */
function normalizeMe() {
  ME = { ...BLANK_ME, ...ME };
  let changed = false;
  for (const k of ["niches", "brands", "adaptations", "library", "trash", "askDone", "noticesSeen", "deals"]) {
    if (!Array.isArray(ME[k])) { ME[k] = []; changed = true; }
  }
  if (migrateUgc()) changed = true;

  // The Library holds one entry per VIDEO, account-wide. An earlier build kept
  // a separate copy per brand, so the same link sent to three brands showed up
  // three times — collapse those onto the oldest entry and repoint its scripts.
  const byCanon = new Map();
  const merged = [];
  for (const l of ME.library) {
    const keep = byCanon.get(l.canon);
    if (!keep) { byCanon.set(l.canon, l); merged.push(l); continue; }
    keep.title = keep.title || l.title;
    keep.creator = keep.creator || l.creator;
    keep.caption = keep.caption || l.caption;
    if (l.addedAt && (!keep.addedAt || l.addedAt < keep.addedAt)) keep.addedAt = l.addedAt;
    for (const a of ME.adaptations) if (a.libraryId === l.id) a.libraryId = keep.id;
    changed = true;
  }
  ME.library = merged;
  for (const l of ME.library) {
    if ("brandId" in l) { delete l.brandId; changed = true; }   // a video is not a brand's
    if ("note" in l && !l.note) { delete l.note; changed = true; }
  }

  // Every script needs a Library entry behind it, including ones written before
  // the Library existed.
  for (const a of ME.adaptations) {
    if (!a.sourceUrl) continue;
    const key = canonUrl(a.sourceUrl);
    let item = byCanon.get(key);
    if (!item) {
      item = {
        id: newId(), url: a.sourceUrl, canon: key, platform: platformLabel(a.sourceUrl),
        // realTitle, so a URL stored by the old sourceLabel fallback does not
        // ride into the rebuilt entry and then block it from ever hydrating.
        title: realTitle(a.title), creator: "", caption: "",
        addedAt: a.addedAt || new Date().toISOString(),
      };
      byCanon.set(key, item);
      ME.library.push(item);
      changed = true;
    }
    if (a.libraryId !== item.id) { a.libraryId = item.id; changed = true; }
  }

  // THE WORKER ALREADY KNOWS THE CAPTION. It rides in on the adaptation as
  // source.meta.title (yt-dlp, server side) and nothing here ever read it.
  // Copied onto the entry rather than derived every paint, because a stored
  // caption is what makes hydrateStale() skip this row and what the card
  // body shows under the name. Only a REAL caption is adopted — never a
  // derived label, never source.meta.creator (a numeric uploader id).
  for (const item of ME.library) {
    if (realTitle(item.title)) continue;
    const found = recordsForVideo({ item }).map(metaTitle).find(Boolean);
    if (!found) continue;
    item.title = found;
    item.caption = item.caption || found;
    changed = true;
  }
  return changed;
}

// Which adaptation ids the server was last seen holding, and whether it has
// ever answered at all. A card can then tell "queued, the worker will get to
// it" apart from "this never left your phone" — two waits that look identical
// on screen and need completely different things from the creator.
let SERVER_IDS = new Set();
let SERVER_SEEN = false;

/** Has the server acknowledged this send? False only before the first
    successful pull, or for something still sitting in the outbox. */
function landed(a) { return !SERVER_SEEN || SERVER_IDS.has(a.id); }

async function pull() {
  const ownerId = SB_UID;
  if (SAVE_FLYING) return SAVE_FLYING;
  const row = await creatorRow(ownerId);
  assertCreatorOwner(ownerId);
  const server = {...BLANK_ME,...(row?.data || {})};
  try {
    if (DIRTY) {
      if (CLOUD_OWNER !== ownerId || CLOUD_BASE === null) throw new LynxrProduct.CreatorRevisionConflict();
      ME = LynxrProduct.mergeCreatorRevision(CLOUD_BASE,ME,server);
    } else ME = revisionCopy(server);
    CLOUD_OWNER = ownerId;
    CLOUD_BASE = revisionCopy(server);
    SERVER_IDS = new Set((server.adaptations || []).map(a=>a.id));
    SERVER_SEEN = true;
    if (applyEditDrafts({prune:true})) DIRTY = true;
    if (!storedTheme() && ME.theme) applyTheme(ME.theme);
    SYNC_OK = true;
  } catch (ex) {
    if (!(ex instanceof LynxrProduct.CreatorRevisionConflict)) throw ex;
    markSyncConflict();
  }
  saveLocalMe();
  if (!SYNC_CONFLICT && (normalizeMe() || DIRTY)) save({now:true});
}

function renderSyncBadge(state) {
  const el = document.getElementById("sync-state");
  if (!el) return;
  // The rail already prints the address underneath, so the badge is just the
  // state — repeating the email there read as a second account.
  el.className = "sync-state " + (state === "saving" ? "" : SYNC_OK ? "ok" : "bad");
  // "not syncing" read as a dead end. There is an outbox behind this now, so
  // say which of the two states it actually is — still trying, or nothing to do.
  el.textContent = state === "saving" ? "● saving"
    : SYNC_CONFLICT ? "● conflict — local changes retained"
    : SYNC_OK ? "● synced"
    : DIRTY ? "● offline — retrying"
    : "● not syncing";
  paintAcctDots();   // the account row wears a red dot while sync is failing
}

// ---------- transient messages ----------
const MSG_T = new Map();
// Elements that render as the always-visible composer-note style rather than
// the bp-msg fade widget — keyed by id because #lib-flash and #brand-flash
// carry that class in markup (1508, 1195) even though they aren't literally
// #composer-note. Anything not listed here defaults to bp-msg, same as today.
const FLASH_STYLE = { "composer-note": "composer-note", "lib-flash": "composer-note", "brand-flash": "composer-note" };
function flashMsg(elId, text, tone) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = text;
  el.className = `${FLASH_STYLE[elId] || "bp-msg"} show${tone ? " " + tone : ""}`;
  clearTimeout(MSG_T.get(elId));
  MSG_T.set(elId, setTimeout(() => {
    const e2 = document.getElementById(elId);
    if (e2) e2.className = FLASH_STYLE[elId] || "bp-msg";
  }, 5000));
}
// #composer-note only exists on the New script view; the rest are the same
// flash element on every other view. Picking the target inside a microtask —
// rather than at the moment say() is called — means it doesn't matter whether
// a go() elsewhere in the same handler runs before or after this line: by the
// time the lookup runs, any synchronous view change in the same call stack
// (including go()) has already happened, so the message lands on whichever of
// these is actually on screen.
// "lp-composer-note" is LAST: this function returns on the first id it finds,
// and once the app exists on the merged home its own targets (composer-note
// etc.) must always win over the hero's.
const SAY_TARGETS = ["composer-note", "lib-flash", "brand-flash", "me-msg", "fb-out", "lp-composer-note"];
function say(text, tone) {
  queueMicrotask(() => {
    for (const id of SAY_TARGETS) {
      if (document.getElementById(id)) { flashMsg(id, text, tone); return; }
    }
  });
}

/* FIELD ERRORS — lynxr's own, in place of the browser's validation bubble
   (owner, 2026-09-12: "i dont like how it looks so elementary, and change that
   for any other error message like that").

   EVERY <form> in the app carries `novalidate`, so the browser never draws a
   bubble and never blocks the submit event; each submit handler already did
   its own checking and now does all of it. That route rather than catching
   `invalid` and calling preventDefault(): the invalid-event route hides the
   bubble but still CANCELS the submit, and the bubble most often seen was the
   browser refusing a correct link — `type="url"` rejects
   `tiktok.com/@name/video/…` for having no scheme, before normalizeUrl() could
   add one. The `type` attributes stay: they pick the URL / email keyboard on a
   phone, feed autofill, and several app.css selectors key on them.

   What the bubble gave for free is put back by hand: `aria-invalid` on the
   field, the message tied to it with `aria-describedby` (so focusing the field
   reads the reason), the message itself in the element's existing live region,
   focus moved to the field, and the whole state lifted the moment the field is
   fixed. The describedby link is added only while the field is invalid, so a
   later "reading the video…" in the same region is not read as a description
   of the field. Styling is the `[aria-invalid]` block at the end of app.css. */
function markInvalid(input, msgId) {
  if (!input) return;
  input.setAttribute("aria-invalid", "true");
  const ids = (input.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
  if (msgId && !ids.includes(msgId)) {
    ids.push(msgId);
    input.setAttribute("aria-describedby", ids.join(" "));
    input.dataset.errFor = msgId;
  }
}
function clearInvalid(input) {
  if (!input || input.getAttribute("aria-invalid") !== "true") return false;
  input.removeAttribute("aria-invalid");
  const mine = input.dataset.errFor;
  if (mine) {
    const ids = (input.getAttribute("aria-describedby") || "").split(/\s+/)
      .filter((id) => id && id !== mine);
    if (ids.length) input.setAttribute("aria-describedby", ids.join(" "));
    else input.removeAttribute("aria-describedby");
    delete input.dataset.errFor;
  }
  return true;
}
/** A composer-style error: the message in the note under the field, red, and —
    unlike every other flashMsg — it does NOT fade after five seconds. An error
    that disappears while the field is still wrong leaves `aria-invalid` saying
    one thing and the screen another. It goes when the field is fixed. */
function fieldError(input, msgId, text) {
  flashMsg(msgId, text, "bad");
  clearTimeout(MSG_T.get(msgId));
  markInvalid(input, msgId);
}
function clearFieldError(input, msgId) {
  if (!clearInvalid(input)) return;
  const el = document.getElementById(msgId);
  if (el) { el.textContent = ""; el.className = FLASH_STYLE[msgId] || "bp-msg"; }
}

// ---------- slices ----------
const brandScripts = (b) => ME.adaptations.filter((a) => a.brandId === b.id);

/** Does this script carry TAGS? They are an OBJECT the pipeline writes onto
 *  `source` (format_type, hook_pattern, ...), not an array, so "has tags" is
 *  "has at least one key" — `Object.keys` answers that correctly for either
 *  shape, and for a record that has no `source` at all (a queued send). */
function hasTags(a) {
  const t = (a && a.source || {}).tags;
  return !!t && typeof t === "object" && Object.keys(t).length > 0;
}

/** THE RAIL'S COUNTER — TAGGED VIDEOS, not scripts. Changed 2026-08-19 on the
 *  owner's instruction: "count videos and their tags for the real library not
 *  the archive one", then, asked what the tags clause meant, "only count videos
 *  that have tags". So: library rows — one per video, account-wide — that have
 *  at least one script carrying `source.tags`.
 *
 *  WHY THIS IS A JOIN AND NOT A FIELD READ. Nothing writes tags onto a library
 *  row. Measured against the live database: all 20 library rows across every
 *  creator carry exactly [addedAt, canon, caption, creator, id, platform,
 *  title, url] and not one has tags, while 23 of 23 adaptations have
 *  `source.tags` populated. A video is therefore tagged when its FIRST SCRIPT
 *  is written, never when it is saved. Reuse libScripts() for the join rather
 *  than writing a second one — it already handles rows from before the library
 *  existed, which match on canonical URL instead of libraryId. If the pipeline
 *  is ever changed to tag on save, this number simply rises to include those
 *  videos and nothing here has to change.
 *
 *  WHAT "ARCHIVED OR DELETED" MEANS HERE — CONCRETELY, NOTHING EXTRA TO FILTER.
 *  A library row has no archived flag and no hidden state; there is no way to
 *  keep a video and take it off the list. Removing a video splices the row out
 *  of ME.library outright and sends its scripts to the trash (the `.l-del`
 *  handler in paintLibraryList), and ME.trash holds deleted ADAPTATIONS, never
 *  library rows. So "in ME.library" already means "not deleted, not archived",
 *  and libScripts() reads ME.adaptations only — a video whose every script was
 *  deleted correctly stops being tagged and stops being counted.
 *
 *  THE TRADEOFF, ACCEPTED KNOWINGLY. The brand rows below this in the rail
 *  still count SCRIPTS (brandScripts), so the rail now mixes two units: `4` and
 *  `4` under two brands can sit under a library count of `5` and 4+4 will not
 *  reconcile with it. That arithmetic is exactly why this counter used to be
 *  scripts. It lost to a stronger complaint — the rail's number and the number
 *  of rows the Library shows disagreed, and the badge is named after the
 *  Library. The original reasoning is kept verbatim below rather than deleted,
 *  because it is real and someone will re-propose it.
 *
 *  IT IS STILL NOT THE ROW COUNT, AND THE LIBRARY SAYS SO. A saved-but-never
 *  scripted video has no script, so no tags, so it is not counted — that is
 *  precisely the `orphans` set the Library draws in its own "Not scripted yet"
 *  block, whose heading now reads "N saved, not tagged yet" so the shortfall is
 *  named on screen instead of being a silent mismatch. The Library's own
 *  heading pill was moved onto this same count, so the two numbers a creator
 *  can see at once always agree.
 *
 *  ORIGINAL REASONING, SUPERSEDED — do not restore it without the owner:
 *    "THE RAIL'S COUNTER — scripts, not videos. A video scripted for five
 *     brands counts five. Each script is its own piece of work, and the rail
 *     only reads as one scale if the Library's number and the brands' numbers
 *     are the same unit: `library 6` sitting above `4` and `4` invites the
 *     arithmetic 4+4=8 and then looks broken when it does not land. Brand-less
 *     'original' scripts are counted here too, which is why this is the
 *     adaptation count rather than a sum over brands."
 *
 *  STILL ON ME.library.length, ON PURPOSE — do not swap these: the search
 *  threshold, the empty state, and the "n of m" filter tally. All three size
 *  the LIST, which is every saved video including the untagged ones. Pointing
 *  them here would hide the search box at the wrong moment and make the tally
 *  compare a tagged count against a row count.
 *
 *  ONE DELIBERATE EXCEPTION, ADDED 2026-08-20: with no search running, All
 *  videos and Original scripts print `N tagged of M saved` on that same tally
 *  line. That is not the filter tally comparing two units by accident — it is
 *  the shortfall stated in words, in the two modes that draw no "Not scripted
 *  yet" block to state it. The moment a query narrows the list the line goes
 *  back to `n of m`, rows both sides. See paintLibraryList. */
const taggedVideoCount = () => ME.library.filter((it) => libScripts(it).some(hasTags)).length;

/** Every script written from one saved video, across all brands. Matched on
    libraryId, falling back to canonical URL for rows backfilled from before
    the library existed. */
function libScripts(item) {
  return ME.adaptations.filter((a) => a.libraryId === item.id
    || (!a.libraryId && a.sourceUrl && canonUrl(a.sourceUrl) === item.canon));
}

/** Does this record carry the VIDEO'S OWN script — the verbatim transcript or
    the shot list?
    EVERY finished adaptation does, brand-tied or not. The pipeline extracts the
    source first and rewrites second, storing both on the same record: verified
    on the live data, where all 13 adaptations are brand-tied and all 13 carry
    segments, shots, tags and format alongside their rewritten beats.
    That is what lets "Original scripts" show the video's own words for a video
    you scripted FOR A BRAND, at no extra cost — nothing is queued, nothing is
    re-read, no allowance is spent. The words were already in the record.
    A silent video has no segments but still has shots, so either one counts. */
function hasSourceScript(a) { return LynxrProduct.hasOriginalScript(a); }

const brandById = (id) => ME.brands.find((b) => b.id === id);

/* Brands a script can actually be written FOR. A brand with no name gives the
   model "Brand: ?" with everything else "(not given)", so four calls — three of
   them Opus — would go into a script adapted to nothing.

   Filtering here rather than refusing at send time is what stops an unnamed
   brand becoming a dead end. It used to be one: a lone unnamed brand was
   auto-ticked by composeTargets(), then refused for having no name, with no
   prompt to name it because that prompt was gated on having no brands at all.
   Now it simply is not a target, and the send falls through to the video's
   original script.

   Defined up here with the other slices because renderNewScript() calls it —
   as a `const` it would sit in the temporal dead zone for anything that ran
   during initial evaluation. */
const namedBrands = () => ME.brands.filter((b) => (b.name || "").trim());

// ---------- view routing ----------
// One rail, one pane. VIEW says what the pane is showing; nothing else does.
let VIEW = { kind: "new" };      // opening the app starts a fresh script

/* THE SEND CONFIRMATION, AND WHY IT OUTLIVES THE SCRIPT.
   Owner, 2026-08-17: "when i paste a link have it open so the lynxr loading
   logo is there and dont close it unless the user presses to close it."
   So there is no timer, no auto-close on arrival, and no backdrop close —
   the X, Escape and "Read it" are the only three exits, and all three are a
   press. In memory only: a reload drops it, which is right, because the
   library card underneath carries the same state durably. */
let SEND_WATCH = null;   // { lid, adIds: [...], settled: false }

/* THE LIBRARY ENTRY A SEND IS ABOUT. An id, not a node: the poll re-renders
   the whole list every 2.5s while a script is being written, so any node
   captured here is detached within seconds. */
let FOCUS_LID = null;

function focusLibraryEntry({ scroll = false } = {}) {
  if (!FOCUS_LID || VIEW.kind !== "library") return;
  const el = document.querySelector(`.lib-item[data-lid="${CSS.escape(FOCUS_LID)}"]`);
  if (!el) return;
  el.open = true;                       // idempotent: safe on every repaint
  if (!scroll) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
}

/* WHERE A SEND LANDS. Owner, 2026-08-18: "when i paste a video bring me to the
   all videos tab with it expanded so i can see the loading logo."

   The overlay below satisfied the earlier half of the same ask — a persistent
   view of the loading mark that only a press dismisses — but it is a modal, so
   it covered the very thing this one asks to see, and locked the page behind
   it. The expanded library entry is persistent by the same standard: nothing
   closes it but the creator, it survives every repaint now (restoreDisclosures),
   and it already renders the same mark, the same phase and the same rail through
   adaptationHtml's writing branch.

   So the overlay is OFF, not deleted. Flip this to true and the send behaves
   exactly as it did on 2026-08-17 — markup, CSS and all three exits intact. */
const SEND_OVERLAY = false;

/** What a successful send does with the Library it has just navigated to.
    One entry point so all three send paths stay identical, and so the choice
    above is made in one place rather than three. */
function landOnSend(lid, adIds) {
  if (!SEND_OVERLAY) { focusLibraryEntry({ scroll: true }); return; }
  openSendOverlay(lid, adIds);
}

/** Open the send overlay for one or more just-queued adaptations from the
    same paste. Never closes on its own — see the comment on SEND_WATCH. */
function openSendOverlay(lid, adIds) {
  SEND_WATCH = { lid, adIds, settled: false, html: "" };
  const modal = document.getElementById("send-modal");
  if (!modal) return;
  modal.hidden = false;
  document.body.classList.add("modal-open");
  renderSendOverlay();
  document.getElementById("send-close")?.focus();
}

/** Repaint #send-body from the current state of SEND_WATCH.adIds — called on
    open and on every live-sync tick while anything is writing. Rewrites
    #send-body ONLY, never #send-head, so the close button never loses focus
    mid-poll. A no-op once settled, so a finished state can't be repainted out
    from under someone reading it. */
function renderSendOverlay() {
  const modal = document.getElementById("send-modal");
  if (!SEND_WATCH || !modal || modal.hidden || SEND_WATCH.settled) return;
  const body = document.getElementById("send-body");
  if (!body) return;

  const entries = SEND_WATCH.adIds
    .map((id) => ME.adaptations.find((a) => a.id === id))
    .filter(Boolean);
  const writing = entries.filter(isWriting);

  let html;
  if (writing.length) {
    // Oldest still-writing entry, so a two-brand send shows one honest clock
    // rather than two racing ones.
    const oldest = writing.slice()
      .sort((a, b) => String(a.addedAt || "").localeCompare(String(b.addedAt || "")))[0];
    const names = entries.filter((a) => a.brandId)
      .map((a) => (brandById(a.brandId) || {}).name || a.brandName || "this brand");
    const stage = names.length
      ? `Writing it for ${escapeHtml(listOf(names))}`
      : "Reading the video for its original script";
    html = etaBlockHtml(oldest, stage);
  } else if (entries.length && entries.every((a) => a.status === "done")) {
    SEND_WATCH.settled = true;
    html = `<p class="bp-hint good">Your script is ready.</p>
      <div class="sendbox-actions"><button type="button" class="btn" id="send-read">Read it</button></div>`;
  } else {
    // At least one status === "error" — a failure must not spin forever.
    SEND_WATCH.settled = true;
    html = `<p class="bp-hint bad">Something went wrong writing this one.</p>
      <div class="sendbox-actions"><button type="button" class="btn" id="send-read">Read it</button></div>`;
  }
  /* Only rewrite when the BRANCH or the stage text changed. The estimate and
     the rail move on their own through paintEta(), and reassigning innerHTML
     for them restarted the loading mark's 1.9s animation on every 2.5s poll. */
  if (SEND_WATCH.html !== html) {
    SEND_WATCH.html = html;
    body.innerHTML = html;
    document.getElementById("send-read")?.addEventListener("click", closeSendOverlay);
  }
  paintEta(body);
}

/** The only way the overlay closes: the X, Escape, or "Read it" — never the
    backdrop, never a timer, never the script arriving on its own. Closing is
    what scrolls to the library entry: landing underneath a still-open overlay
    would be invisible. */
function closeSendOverlay() {
  const modal = document.getElementById("send-modal");
  if (modal) modal.hidden = true;
  document.body.classList.remove("modal-open");
  SEND_WATCH = null;
  focusLibraryEntry({ scroll: true });
}

/* A BRAND PAGE WRITES ITS ADDRESS (plan creator-library-campaign-sections.md, contract C4): /?lynx=<lynxKey> for its
   newest brief, /?lynx=<key>&brief=<uuid> for one brief. ONLY WRITTEN HERE, NEVER READ: the brief-link plan's
   lynxLinkInit() is the one reader of ?lynx= / ?brief=. Only those two parameters are ever set or removed; everything
   else on the URL (obtest, utm, the #fragment) is kept. A history entry is PUSHED only when the URL changes (into, out
   of, or between brand pages), so Back walks those; moving between other views REPLACES the current entry's state as
   before. Back/Forward restore from history.state alone. */
function routeUrlFor(view) {
  const u = new URL(location.href);
  u.searchParams.delete("lynx");
  u.searchParams.delete("brief");
  if (view.kind === "lynxcamp") {
    if (view.key) u.searchParams.set("lynx", view.key);
    if (view.briefId && !view.auto) u.searchParams.set("brief", view.briefId);   // auto = the page picked the newest itself
  }
  return u.pathname + u.search + u.hash;
}
/** mode "push" pushes only when the URL changes, else replaces; "replace" always replaces; "state" stores the view on
    the current entry without touching the URL. Called only by go(), openLynxCamp (through go) and unlock(): never from
    inside a render, which would rewrite the PREVIOUS entry before a push. */
function writeRoute(view, mode) {
  try {
    const state = { lynxrView: { kind: view.kind, key: view.key || null, briefId: view.auto ? null : (view.briefId || null), id: view.id || null } };
    if (mode === "state") { history.replaceState(state, ""); return; }
    const url = routeUrlFor(view);
    if (mode === "push" && url !== location.pathname + location.search + location.hash) history.pushState(state, "", url);
    else history.replaceState(state, "", url);
  } catch { /* a browser throttling history calls: the view still changed */ }
}

function go(view, { nav = "push" } = {}) {
  if(VIEW.kind === "discover" && view.kind !== "discover")clearCampaignForm();
  if (EDIT_T) flushEdits();   // leaving a view: a pending autosave goes now (AUTOSAVE)
  closeAcctMenu(false);    // a route change closes the account menu; focus goes to the pane below, not back to the row
  releaseCardLanding();
  // Leaving the Library abandons whatever entry a send was pointed at —
  // switching views by hand is a deliberate move elsewhere.
  if (view.kind !== "library") FOCUS_LID = null;
  VIEW = view;
  document.body.classList.remove("side-open");
  renderSide();
  renderPane();
  /* THE BOX THAT ACTUALLY SCROLLS. Measured 2026-08-28 at 1440px against the
     real stylesheet: #pane-scroll has overflow-y:auto but no height cap, so
     scrollHeight === clientHeight and the DOCUMENT is what moves — at every
     width, not just on a phone. The #pane-scroll line is kept because it is
     free and becomes right the day that box is capped; the document line is the
     one that works today. This runs AFTER renderPane(), which now restores the
     offset it was given, so this is what makes a view change different from a
     repaint. */
  const s = document.getElementById("pane-scroll");
  if (s) s.scrollTop = 0;
  const sd = document.scrollingElement || document.documentElement;
  if (sd) sd.scrollTop = 0;
  // go() replaces #pane-head/#pane-body wholesale, so focus falls to <body>
  // and a keyboard user restarts from the top of the document on every
  // navigation. #pane-head carries tabindex="-1" in index.html so it can take
  // focus programmatically without joining the tab order itself.
  document.getElementById("pane-head")?.focus({ preventScroll: true });
  if (nav !== "none") writeRoute(VIEW, nav);
}

/** The phone top bar: the menu button and the current page's name (small, muted), in the pill that carries the x. It is navigation,
    not a page header, so it stays a bar of its own (hidden on desktop, where the rail is always there and already says where you
    are). Owner, 2026-10-03: no visible page titles; each view's head holds this bar and a screen-reader-only <h1> (pageH1). */
function paneBarHtml(name) {
  return `<div class="pane-bar"><button type="button" class="side-toggle" id="side-open" aria-label="Menu" title="Menu" aria-expanded="${document.body.classList.contains("side-open")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><span class="pane-bar-name" id="pane-bar-name">${escapeHtml(name || "")}</span></div>`;
}

/** The page's name for screen readers only. */
const pageH1 = (name) => `<h1 class="sr-only">${escapeHtml(name)}</h1>`;

// ---------- New script ----------
// Modelled on a chat app's new-chat screen: opening lynxr lands here with an
// empty composer, and pressing "New script" from anywhere returns here empty.
// One job on the page, so there is nothing to read before you can start.
function renderNewScript(head, body) {
  // No page title — the greeting below is the title, and repeating it twice
  // above a one-field form is exactly the clutter this view is avoiding.
  head.innerHTML = `
    ${paneBarHtml("New script")}`;
  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });

  // A brand-new account used to hit a wall here — "Add a company first", with
  // no composer on the page at all. Someone who signs up, pastes the link they
  // came to paste and is told to go and do something else first mostly just
  // leaves: one live account got exactly this far and stopped, with zero
  // companies and nothing in its library. A script does still have to be
  // written FOR something, so the composer now asks for that inline and makes
  // the company as part of the send, instead of sending you away to a form.
  // "No brand yet" means no brand we could WRITE for. A brand that exists but
  // has never been named is the same situation from the creator's side, and
  // gating this on ME.brands.length left them with no prompt and no send.
  const firstRun = !namedBrands().length;

  // Centred greeting over the app's EXISTING composer component. The markup of
  // the composer is deliberately untouched — the `composer-inline` /
  // `composer-row` pair is what all its styling hangs off, and rebuilding it
  // with a different structure dropped those classes and made the input and
  // send button vanish entirely.
  /* THIS IS HOME (owner, 2026-10-03: "this dashboard looks messy and cluttered, make it simpler"; "put the goals somewhere else").
     The x and the headline, centred above; the paste box at the bottom like a chat composer, with one quiet line of brands
     attached above it. No cards and no nudge: goals live at the top of Posts, linked accounts in Settings, recent scripts in
     Library. */
  const mascot = typeof lynxrAvatar === "function" ? lynxrAvatar("done", "home-lx") : "";
  const v2 = ONBOARD_V2_LIVE;     // onboarding v2 Home (plan lynxr-onboarding-v2.md): goal chip, a sub line, a labelled composer, a callout and a quota line
  body.innerHTML = `
    <div class="newscript home${v2 ? " onb2" : ""}">
      <div class="home-content" role="region" aria-label="Script conversation" tabindex="0">
      ${v2 ? `<div id="home-goal"></div>` : ""}
      <div id="home-writing"></div>
      <div id="home-verify"></div>
      <div class="newscript-greet home-greet">
        <div class="home-av">${mascot}</div>
        <h1 class="newscript-h" id="home-h"></h1>
        ${v2 ? `<p class="onb-home-sub">Paste a video you'd love to remake.</p>` : ""}
      </div>
      ${/* Keep the paste box outside the bounded conversation scroller, above the visible viewport's safe area and keyboard.
            The brands (or "add a brand") stay directly above the box. */""}
      </div>
      <div class="home-dock">
      ${firstRun ? `<p class="nobrand">
        <button type="button" class="linkish" id="nobrand-add">Add a brand</button>
        to get scripts written for them</p>` : ""}
      ${v2 ? `<div id="home-news"></div>` : ""}
      <div class="composer composer-inline" id="composer">
        <div class="composer-for" id="composer-for"></div>
        ${v2 ? `<label class="onb-composer-rule" for="composer-url">Works with TikTok videos and Instagram reels</label>` : ""}
        <form class="composer-row" id="composer-form" novalidate>
          <input type="url" id="composer-url" placeholder="Paste a TikTok or Instagram link"
            autocomplete="off" spellcheck="false"${v2 ? "" : ` aria-label="Paste a video link"`}>
          <span class="bp-plat" id="composer-plat"></span>
          <button type="submit" class="composer-send" id="composer-send" aria-label="Get the script">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
          </button>
        </form>
        <p class="composer-note" id="composer-note" role="status" aria-live="polite"></p>
        ${v2 ? `<p class="onb-quota" id="home-quota" hidden></p>` : ""}
      </div>
      </div>
    </div>`;
  // The name is the user's own data: text, never markup.
  paintHomeHeadline();

  renderComposeFor();
  wireComposer();
  consumePendingPaste();
  paintHomeWriting();
  paintHome();
  maybeStartTour();                      // waits for its own conditions and starts after the page has painted
  document.getElementById("nobrand-add")?.addEventListener("click", addBrand);
  // Focus on desktop only — on a phone the keyboard would spring up and cover
  // the company picker before you've chosen who the script is for.
  if (window.matchMedia("(min-width: 761px)").matches) {
    focusComposer();
  }
}

/** Move focus into the composer AND leave a visible mark that we did.

    :focus-visible is a heuristic about how focus ARRIVED, and a script moving
    it onto a freshly rendered view is neither a keypress nor a click — so the
    field matches :focus-within and nothing else, and app.css's
    `.composer-row:focus-within:not(:has(input:focus-visible))` correctly took
    the ring away. What was left was the border swap alone, --line-2 to
    --text-3, measured 2.34:1 as a state change: under the 3:1 floor, on the
    first thing a creator sees on this screen.

    The class is the missing signal — "focus is here because we put it here" —
    and app.css draws the ordinary 2px ring for it. Dropped on the first blur
    so it can never outlive the state it describes; the node itself is thrown
    away on the next render, which takes the listener with it. */
function focusComposer() {
  const input = document.getElementById("composer-url");
  const row = input?.closest(".composer-row");
  if (!input) return;
  if (row) {
    row.classList.add("autofocused");
    input.addEventListener("blur", () => row.classList.remove("autofocused"), { once: true });
  }
  input.focus();
}

/* RESTORE THE PASTE AFTER SIGN-IN. The hero composer (wireHeroComposer, below)
   stashes a link that was typed before an account existed; this hands it back
   to the app's own composer once sign-in lands here. ONE SHOT: the key is
   removed the moment it is read, whatever the outcome, so a stale link can
   never resurface on a later visit. TWO-HOUR TTL: sessionStorage already dies
   with the tab, and a confirmation link opens a NEW tab, so the link carries the paste itself
   (?paste=, see confirmRedirect) and resume() puts it back here (stashLinkPaste).
   DOES NOT AUTO-SEND — see the Do-not list; a send spends one of this week's
   free scripts and a brand-new account has no brands yet to write for. */
function consumePendingPaste() {
  let p = null;
  try { p = JSON.parse(sessionStorage.getItem(PASTE_KEY) || "null"); } catch {}
  try { sessionStorage.removeItem(PASTE_KEY); } catch {}   // one shot, always
  if (!p || !p.url) return;
  if (Date.now() - (p.at || 0) > PASTE_TTL_MS) return;  // two hours
  const input = document.getElementById("composer-url");
  if (!input) return;
  input.value = p.url;
  input.dispatchEvent(new Event("input"));   // paints the platform badge
  /* AUTO-SEND, not "press send when you are": the press on the landing hero
     WAS the send gesture, and the signup gate promised the script starts
     writing the second they are in — this is what makes that sentence true.
     The composer's own submit path runs in full, so the allowance courtesy
     check, the platform gate and every failure message behave exactly as a
     hand-pressed send. */
  const form = document.getElementById("composer-form");
  if (form) {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  } else {
    focusComposer();
    say("your link is ready — press send when you are.", "good");
  }
}

/** A paste that rode the confirmation link back into this tab's stash, where consumePendingPaste()
    finds it. The same checks as a hand-typed paste: an unsupported or malformed address is dropped. */
function stashLinkPaste(raw) {
  if (linkProblem(raw)) return;
  const url = normalizeUrl(raw);
  try { sessionStorage.setItem(PASTE_KEY, JSON.stringify({ url, at: Date.now(), plat: platformOf(url) })); } catch {}
}

/* KEYBOARD-AWARE HEIGHT ------------------------------------------------------
   The composer sits at the foot of the page, which is exactly where a phone
   puts its keyboard. `interactive-widget=resizes-content` in the viewport meta
   handles Chrome and most Android browsers; iOS Safari ignores it and does NOT
   shrink dvh for the keyboard either, so the composer would end up behind it.

   visualViewport is the one measurement that is correct everywhere: it reports
   the area actually visible to the user. Publishing it as --vvh lets the layout
   follow the keyboard up and back down on every device that has one.

   Throttled through rAF because iOS fires resize continuously through the
   keyboard animation, and writing a custom property on every one of those
   events re-runs layout for the whole page mid-animation. */
function trackVisibleHeight() {
  const vv = window.visualViewport;
  if (!vv) return;                       // older browser: the dvh fallback stands
  let queued = false;
  const publish = () => {
    queued = false;
    document.documentElement.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    document.documentElement.style.setProperty("--vv-top", `${Math.round(vv.offsetTop)}px`);
  };
  const onChange = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(publish);
  };
  publish();
  vv.addEventListener("resize", onChange);
  vv.addEventListener("scroll", onChange);
}
trackVisibleHeight();

/* THE RAIL HAS ONE FOLD: the account row at the bottom opens a menu upward (see openAcctMenu). Brands used to be a fold of
   their own here; since 2026-10-03 (plan lynxr-rail-simplify.md) they live in Library, which groups scripts by brand. */
const ACCT = { open: false };     // the account menu
(function dropOldBrandsFold() { try { localStorage.removeItem("lynxr.side.brands"); } catch {} })();

/** The account row's name, initial and plan, from what the rail already knows. The plan is the one the Plan view reads
    (my_plan()): staff and comped accounts show what they are entitled to. Blank until the plan has answered. */
function paintAcct() {
  const name = setupName() || String(SB_EMAIL || "").split("@")[0] || "Account";
  const ch = (name.match(/[\p{L}\p{N}]/u) || ["•"])[0];
  const plan = PLAN && PLAN_STATE === "ok" ? capFirst(planIsPaid() && PLAN.plan_code ? PLAN.plan_code : "free") : "";
  document.getElementById("acct-av").textContent = ch.toUpperCase();
  document.getElementById("acct-name").textContent = name;
  document.getElementById("acct-plan").textContent = plan ? ` · ${plan}` : "";
  document.getElementById("nav-account")?.classList.toggle("on",
    !ACCT.open && ["plan", "invite", "feedback", "you"].includes(VIEW.kind));
}

/** At most one dot on the account row: a failing sync wins over unfinished setup. */
function paintAcctDots() {
  const bad = !!document.getElementById("sync-state")?.classList.contains("bad");
  const due = setupUnfinished();
  const sync = document.getElementById("acct-sync-dot");
  const setup = document.getElementById("nav-you-dot");
  if (sync) sync.hidden = !bad;
  if (setup) setup.hidden = bad || !due;
}

/* THE ACCOUNT MENU. The row at the bottom of the rail opens it UPWARD (app.css anchors it to the row). Closes on an outside
   click, Escape, choosing an item or any route change (go()). Focus moves into the menu on open and back to the row on a
   close the creator caused; a route change leaves focus to go(), which sends it to the pane. Arrow keys, Home and End move
   between the items; Tab leaves the menu and closes it. The items are the rail rows this menu replaced and keep their ids
   and click handlers (nav-plan, nav-feedback, nav-you, and nav-agency for staff). */
const acctItems = () => [...document.querySelectorAll('#acct-menu [role="menuitem"]')].filter((e) => !e.hidden);
function openAcctMenu() {
  const menu = document.getElementById("acct-menu");
  const row = document.getElementById("nav-account");
  if (!menu || !row || ACCT.open) return;
  ACCT.open = true;
  menu.hidden = false;
  row.setAttribute("aria-expanded", "true");
  document.getElementById("acct")?.classList.add("open");
  row.classList.remove("on");
  acctItems()[0]?.focus({ preventScroll: true });
}
function closeAcctMenu(refocus) {
  if (!ACCT.open) return;
  ACCT.open = false;
  const menu = document.getElementById("acct-menu");
  const row = document.getElementById("nav-account");
  if (menu) menu.hidden = true;
  row?.setAttribute("aria-expanded", "false");
  document.getElementById("acct")?.classList.remove("open");
  if (refocus) row?.focus({ preventScroll: true });
  paintAcct();
}
function wireAcctMenu() {
  const acct = document.getElementById("acct");
  const row = document.getElementById("nav-account");
  if (!acct || !row) return;
  row.addEventListener("click", () => (ACCT.open ? closeAcctMenu(true) : openAcctMenu()));
  acct.addEventListener("click", (e) => { if (e.target.closest('[role="menuitem"]')) closeAcctMenu(false); });
  acct.addEventListener("keydown", (e) => {
    const items = acctItems();
    const at = items.indexOf(document.activeElement);
    if (e.key === "Escape" && ACCT.open) { e.preventDefault(); e.stopPropagation(); closeAcctMenu(true); return; }
    if (!ACCT.open) {
      if (e.target === row && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); openAcctMenu(); }
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); items[(at + 1) % items.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(at <= 0 ? items.length : at) - 1]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); items[items.length - 1]?.focus(); }
    else if (e.key === "Tab") closeAcctMenu(false);
  });
  document.addEventListener("click", (e) => { if (ACCT.open && !e.target.closest("#acct")) closeAcctMenu(false); });
}

/* THE BRANDS UNDER LIBRARY (owner, 2026-10-31: "a subsection of the library … kind of like how Claude does with its
   separate chat sessions"). Built here, not in index.html, which is not cache-stamped. One plain row per brand a Lynx
   brief came from, newest activity first, with a pink dot while it has a brief the creator has not opened. Nothing at
   all for a creator with no briefs. */
function activeCampKey() {
  if (VIEW.kind === "lynxcamp") return VIEW.key || null;
  if (VIEW.kind === "brand") return campaignForBrand(brandById(VIEW.id))?.key || null;   // D2 = A: its folder sits under its row
  return null;
}
function paintSideCampaigns() {
  const lib = document.getElementById("nav-library");
  if (!lib) return;
  let box = document.getElementById("side-camps");
  if (!box) {
    box = document.createElement("div");
    box.id = "side-camps";
    box.className = "side-camps";
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Campaigns");
    box.hidden = true;
    box.addEventListener("click", (e) => {
      const row = e.target.closest("[data-camp]");
      if (row) openLynxCamp(row.dataset.camp, null);
    });
    lib.after(box);
  }
  seedBriefsSeen();
  const camps = lynxCampaigns();
  const on = activeCampKey();
  const html = camps.map((c) => {
    const unread = c.briefs.some((b) => briefUnseen(b.id));
    const here = c.key === on;
    return `<button type="button" class="side-link side-camp${here ? " on" : ""}${unread ? " unread" : ""}" data-camp="${escapeHtml(c.key)}"${here ? ' aria-current="page"' : ""}>`
      + `<span class="side-label camp-name">${escapeHtml(c.name)}</span>`
      + (unread ? `<span class="side-camp-dot" aria-hidden="true"></span><span class="sr-only">new brief</span>` : "")
      + `</button>`;
  }).join("");
  if (box._sig !== html) { box._sig = html; box.innerHTML = html; }
  box.hidden = !camps.length;
}

function renderSide() {
  document.getElementById("side-who").textContent = SB_EMAIL || "";
  paintAcct();
  /* THE SERVER'S NUMBER WHEN THERE IS ONE. `granted` is per-account
     (lynxr_allowance.granted), so it is not always free's 3 — raising one creator's
     limit is one UPDATE and this rail has to say the new number, not the
     constant. ALLOWANCE null means my_allowance() has not answered: fall back
     to the local count, which is what this rail showed before the ledger
     existed. Wording is unchanged either way. */
  const grant = scriptGrant();
  const used = Math.min(ALLOWANCE ? ALLOWANCE.used : scriptsUsedWindow(), grant);
  // A rolling grant (period_days > 0) reads "N per D days" instead of the
  // lifetime phrasing — see quotaWallText() for why the two must not share
  // a sentence. `used` is already window-scoped by my_allowance() in that case.
  const period = scriptPeriod();
  const rolling = period > 0;
  const quota = document.getElementById("side-quota");
  document.getElementById("side-quota-text").textContent =
    used >= grant
      ? (rolling ? `${grant}/${grant} per ${period}d — ${ALLOWANCE?.nextRoomAt ? `next ${unlockWhen(ALLOWANCE.nextRoomAt)}` : "none left"}` : `${grant}/${grant} — none left`)
      : (rolling ? `${used}/${grant} per ${period}d · ${grant - used} left`
                 : `${used}/${grant} scripts · ${grant - used} left`);
  // Width via CSSOM, not a style attribute: the CSP drops inline styles, and
  // this exact mistake once shipped bar charts that rendered as nothing.
  // `grant` is guarded because a granted of 0 is a legal row — a suspended
  // account — and 0/0 would paint the bar as NaN%, i.e. as nothing at all.
  document.getElementById("side-quota-fill").style.width =
    `${grant > 0 ? (used / grant) * 100 : 100}%`;
  quota.classList.toggle("spent", used >= grant);
  document.getElementById("nav-new").classList.toggle("on", VIEW.kind === "new");
  // A brand's page is a place inside the Library, so the Library row stays lit while one is open.
  document.getElementById("nav-library").classList.toggle("on", VIEW.kind === "library" || (VIEW.kind === "brand" && !activeCampKey()));
  document.getElementById("nav-discover")?.classList.toggle("on",VIEW.kind === "discover");
  paintSideCampaigns();
  const navPosts = document.getElementById("nav-posts");
  if (navPosts) {
    navPosts.hidden = !showPostsNav();
    navPosts.classList.toggle("on", VIEW.kind === "posts");
  }
  if (ONBOARD_V2_LIVE) { paintSideNews(); paintHomeQuota(); }      // the allowance refreshes repaint the rail, not Home
  paintSideInvite();                                                // after paintSideNews: that callout wins
  document.getElementById("nav-you").classList.toggle("on", VIEW.kind === "you");
  document.getElementById("nav-plan").classList.toggle("on", VIEW.kind === "plan");
  paintInviteNav();
  document.getElementById("nav-feedback").classList.toggle("on", VIEW.kind === "feedback");
  // Lynx Media Group: hidden for the ~99% of creators not on the roster.
  // AGENCY is null until refreshAgency() answers — nothing paints until then,
  // rather than flashing the rail in and out on every sign-in.
  const navLynx = document.getElementById("nav-lynx");
  if (navLynx) {
    navLynx.hidden = !hasAgency() || lynxCampaigns().length > 0;   // its briefs live under Library once there are any (the view stays: C5)
    navLynx.classList.toggle("on", VIEW.kind === "lynx");
    const n = document.getElementById("nav-lynx-n");
    if (n) n.textContent = AGENCY?.state === "invited" ? "1" : "";
  }

  paintSetupDue();
}

/* renderOriginals() lived here: a standalone page listing every script that
   belonged to no brand. It is gone, and so is its `originals` view. The
   Library's "Original scripts" tab shows the same set, and the scripts
   themselves now render inline inside each Library entry — so the page was
   both unreachable (nothing linked to it once the loose group went) and a
   second place with the same name, which is what made the two easy to
   confuse in the first place. */

/* KEEP WHAT IS OPEN, OPEN ACROSS A REPAINT.
   renderPane() replaces #pane-head and #pane-body wholesale, so every <details>
   in the pane is destroyed and rebuilt closed. focusLibraryEntry() used to
   rescue one entry — the one a send was pointed at — and nothing else, so a
   video the creator expanded by hand, or a script card inside it, shut on any
   repaint that happened to land.
   Ids, never nodes: the nodes read here are detached by the time they are asked
   for back. */
function openDisclosures(root = document) {
  return {
    lids: [...root.querySelectorAll("details.lib-item[open]")]
      .map((d) => d.dataset.lid).filter(Boolean),
    adids: [...root.querySelectorAll("details.bp-item[open][data-adid]")]
      .map((d) => d.dataset.adid).filter(Boolean),
    /* THE ORIGINAL-SCRIPT ROW inside a card. Keyed on the LIBRARY ENTRY, not
       on the record it borrows: there is one row per card, and "By brand"
       renders the same video under every company that has a script from it,
       so every copy reopens together exactly as the entry itself does.
       Deliberately not data-adid — that id is already on the brand script's
       own <details> in the same card, and restoring it would spring the
       original open every time the brand script was open. */
    oids: [...root.querySelectorAll("details.lib-orig[open]")]
      .map((d) => d.dataset.oid).filter(Boolean),
    /* BRAND GROUPS INVERT THE RULE: they ship open, so the signal worth
       keeping is which ones the creator CLOSED. Recording open ones instead
       would silently re-open every closed group the first time a new group
       appeared. */
    closedGids: [...root.querySelectorAll("details.lib-group[data-gid]:not([open])")]
      .map((d) => d.dataset.gid).filter(Boolean),
    /* THE REFERENCE PANEL, keyed on the ADAPTATION it belongs to — one per
       script card, and unlike `oids` it is genuinely per-record, because two
       brand scripts from one video each carry their own. Deliberately
       data-refid rather than data-adid: that attribute is already on the
       script's own <details> in the same card, and reusing it would spring the
       panel open every time the script was open. */
    refs: [...root.querySelectorAll("details.ref-panel[open]")]
      .map((d) => d.dataset.refid).filter(Boolean),
    /* THE PLAYHEAD OF EVERY ORIGINAL STILL PLAYING (or paused mid-way).
       renderPane() replaces #pane-body wholesale, so the <video> element is
       destroyed either way — but unlike the iframe this replaced, a <video>
       reports where it was, so playback survives a repaint instead of
       restarting at 0:00. A repaint is not on a clock: it only runs when
       paneSig() actually changed (see startLiveSync), i.e. a script finished
       or a sync landed, which is a moment the pane is expected to move
       anyway. */
    plays: [...root.querySelectorAll("video.ref-video[data-refvid]")]
      .filter((v) => v.currentTime > 0 || !v.paused)
      /* `muted` rides along for the same reason `t` does: it is a state the
         creator set by hand, and a repaint that discards it turns the sound
         back on under them. */
      .map((v) => ({ id: v.dataset.refvid, t: v.currentTime, playing: !v.paused,
                     muted: v.muted })),
    /* THE SCRIPT COLUMN'S OWN SCROLL OFFSET. Beside a playing clip at >=1180px
       .ref-main is a scroller in its own right (see followScriptBeat), and a
       repaint rebuilding it at 0 throws the reader back to the hook mid-video.
       Keyed on the panel's data-refid — the adaptation — for the same reason
       `refs` is. Only non-zero offsets are worth carrying. */
    cols: [...root.querySelectorAll(".ref-split > details.ref-panel[data-refid]")]
      .map((p) => ({ id: p.dataset.refid,
                     top: (p.parentElement.querySelector(":scope > .ref-main") || {}).scrollTop || 0 }))
      .filter((c) => c.top > 0),
  };
}
function restoreDisclosures(state, root = document) {
  if (!state) return;
  /* Videos first, then the scripts inside them — a script re-opened inside a
     still-shut entry is invisible, which is the exact failure keepOpen() already
     documents. Every copy of an id, not the first match: "By brand" renders the
     same video under every company that has a script from it. */
  for (const lid of new Set(state.lids)) {
    root.querySelectorAll(`details.lib-item[data-lid="${CSS.escape(lid)}"]`)
      .forEach((d) => { d.open = true; });
  }
  for (const adid of new Set(state.adids)) {
    root.querySelectorAll(`details.bp-item[data-adid="${CSS.escape(adid)}"]`)
      .forEach((d) => { d.open = true; });
  }
  for (const oid of new Set(state.oids || [])) {
    root.querySelectorAll(`details.lib-orig[data-oid="${CSS.escape(oid)}"]`)
      .forEach((d) => { d.open = true; });
  }
  for (const gid of new Set(state.closedGids || [])) {
    root.querySelectorAll(`details.lib-group[data-gid="${CSS.escape(gid)}"]`)
      .forEach((d) => { d.open = false; });
  }
  /* The panel ships `open` by default, so unlike the loops above this one must
     also be able to CLOSE it — but only for a panel that existed in the
     captured state. A card opened for the first time after a repaint has no
     entry in state.refs and would otherwise be shut by this loop despite
     never having been on screen. */
  const wantRef = new Set(state.refs || []);
  const known = new Set([...(state.refs || []), ...(state.adids || [])]);
  root.querySelectorAll("details.ref-panel[data-refid]").forEach((d) => {
    if (known.has(d.dataset.refid)) d.open = wantRef.has(d.dataset.refid);
  });
  /* After the panels, because whether .ref-main scrolls at all depends on its
     panel being open; and never into a card that is shut, whose subtree has no
     layout to scroll. */
  for (const c of state.cols || []) {
    root.querySelectorAll(`.ref-split > details.ref-panel[data-refid="${CSS.escape(c.id)}"]`).forEach((p) => {
      const col = p.parentElement.querySelector(":scope > .ref-main");
      if (col && !col.closest("details:not([open])")) col.scrollTop = c.top;
    });
  }
  /* LAST, so it runs against the open/closed state the loops above just set.
     A video inside a <details> that ended up shut is skipped rather than
     started invisibly. Navigating to another view goes through renderPane()
     too, but the state is captured from the OLD pane and none of these ids
     exist in the new one — so this restores a video, it never starts one. */
  for (const p of state.plays || []) {
    root.querySelectorAll(`video.ref-video[data-refvid="${CSS.escape(p.id)}"]`).forEach((v) => {
      if (v.closest("details:not([open])")) return;   // never start one invisibly
      const put = () => {
        v.muted = !!p.muted;
        try { v.currentTime = p.t; } catch { /* ignore */ }
        /* play() without a fresh gesture may be refused. It usually is not —
           the creator pressed play in this document already — but a refusal
           leaves it paused at the right frame, which is the acceptable
           outcome and better than the 0:00 restart this replaces. */
        if (p.playing) v.play().catch(() => {});
      };
      if (v.readyState >= 1) put();
      else v.addEventListener("loadedmetadata", put, { once: true });
    });
  }
}

function renderPane() {
  const open = openDisclosures();
  /* KEEP THE READER'S PLACE. renderPaneInner() replaces #pane-body wholesale
     and everything comes back CLOSED, and wireRefMini()'s stickyH() reads
     getBoundingClientRect() BEFORE restoreDisclosures() re-opens anything —
     a forced layout taken while the document is at its shortest, so the
     browser clamps the offset to that collapsed maximum. Measured 2026-08-28
     at 1440px against the real stylesheet: scrollTop 585 -> 0 on a repaint
     nobody asked for; with the forced layout removed it held at 585.
     This is a repaint of the SAME view, so the offset is restored; go()
     clears it deliberately when the view actually changes. Both boxes are
     remembered because #pane-scroll is not a scroller today (see
     followScriptBeat) but is the one that would be if it were ever capped —
     writing 0 to a box with nothing to scroll costs nothing. */
  const doc = document.scrollingElement || document.documentElement;
  const pane = document.getElementById("pane-scroll");
  const keepDoc = doc ? doc.scrollTop : 0;
  const keepPane = pane ? pane.scrollTop : 0;
  /* Let anything holding a document-level listener on behalf of a node that is
     about to be destroyed take it off again — see wireRefControls' fullscreen
     block. renderPaneInner() replaces #pane-body wholesale. */
  document.querySelectorAll(".ref-media").forEach((m) =>
    m.dispatchEvent(new Event("ref-teardown")));
  renderPaneInner();
  /* Which view is painted, for CSS. The in-pane footer card shows on Settings
     only (owner, 2026-09-15: "remove this and have this only in the settings
     page"). Read AFTER renderPaneInner, which can fall back to "new". */
  if (pane) pane.dataset.view = VIEW.kind;
  restoreDisclosures(open);
  paintEta(document);      // every view's progress blocks, filled in one place
  if (doc && doc.scrollTop !== keepDoc) doc.scrollTop = keepDoc;
  if (pane && pane.scrollTop !== keepPane) pane.scrollTop = keepPane;
}

function renderPaneInner() {
  const head = document.getElementById("pane-head");
  const body = document.getElementById("pane-body");
  if (VIEW.kind === "discover") return renderDiscover(head, body);
  if (VIEW.kind === "new") return renderNewScript(head, body);
  if (VIEW.kind === "plan") return renderPlan(head, body);
  if (VIEW.kind === "invite") return renderInvite(head, body);
  if (VIEW.kind === "you") return renderYou(head, body);
  if (VIEW.kind === "posts") return renderPosts(head, body);
  if (VIEW.kind === "feedback") return renderFeedback(head, body);
  if (VIEW.kind === "lynx") return renderLynx(head, body);
  if (VIEW.kind === "lynxcamp") return renderLynxCamp(head, body);
  if (VIEW.kind === "brand") {
    const b = brandById(VIEW.id);
    if (b) return renderBrand(head, body, b);
    VIEW = { kind: "new" };                // deleted on another device
  }
  return renderLibrary(head, body);
}

function addBrand() {
  // Pressing this twice used to mint a second blank company, and again, and
  // again — a rail full of "Untitled company" rows that all look identical and
  // none of which can be scripted for (a nameless company is refused at send).
  // If a blank one is already waiting, go finish that instead of adding to the
  // pile.
  const blank = ME.brands.find((b) => !(b.name || "").trim());
  if (blank) {
    go({ kind: "brand", id: blank.id });
    // Land on the field that finishes it — the website box when the lookup
    // panel is up, the name field when they chose to type it in.
    const field = document.querySelector("#pane-body .b-lookup")
      || document.querySelector("#pane-body .b-name");
    if (field) field.focus();
    flashMsg("brand-flash", "Add this brand here first.", "bad");
    return;
  }
  const b = { id: newId(), name: "", site: "", description: "", objective: "",
              niche: "", code: trackCode("LYNX") };
  ME.brands.push(b);
  save();
  go({ kind: "brand", id: b.id });
  const first = document.querySelector("#pane-body .b-name");
  if (first) { first.focus(); }
}

/* Brands whose owner chose to type the details rather than give a website.
   Kept in memory only: it exists to stop the lookup panel reappearing while
   they are still on the page, and a brand with a name never shows it again
   anyway, so there is nothing worth persisting. */
const BRAND_MANUAL = new Set();

/* Brands asking for the website panel back after leaving it — either by
   choosing "Add manually", or after a read that failed. Needed because the
   panel normally only shows for a brand with NO site, and a failed read
   deliberately keeps the URL that was typed. */
const RETRY_LOOKUP = new Set();

/** The one question a new brand asks. Fills name, what-it-is and niche from the
    company's own homepage, then hands over to the normal editor. */
/* Set while a lookup panel is on screen, so the header's tick can run it. The
   panel used to carry its own "Get the details" button beside the tick, making
   confirmation a two-button decision — press one to fetch, the other to keep —
   when it is really one action: take this website and set the brand up from it. */
let BRAND_LOOKUP_RUN = null;

/* Set by a successful lookup, consumed by the render that follows it. The old
   confirmation was a paragraph of green text explaining where the details went,
   which is a lot of reading for "they are behind that button" — a small arrow
   pointing at Details says it without a sentence. */
let POINT_AT_DETAILS = false;

/** Point at Details for a few seconds. Used after a website read AND after the
    details are typed in by hand — either way the brand is now set up and the
    fields have gone behind a button, which is worth saying once. */
function showDetailPoint() {
  const point = document.getElementById("detail-point");
  if (!point) return;
  point.hidden = false;
  setTimeout(() => {
    const again = document.getElementById("detail-point");
    if (again) again.hidden = true;
  }, 6000);
}

function wireBrandLookup(b) {
  const panel = document.getElementById("brand-lookup");
  const input = panel.querySelector(".b-lookup");
  const msg = document.getElementById("lookup-msg");

  const openEditor = () => {
    BRAND_MANUAL.add(b.id);
    /* Clearing RETRY_LOOKUP is not optional. `fresh` is
         RETRY_LOOKUP.has(id) || (!b.site && !BRAND_MANUAL.has(id))
       and the first clause SHORT-CIRCUITS — so once "use their website
       instead" had put the id in RETRY_LOOKUP, adding to BRAND_MANUAL was never
       even read and the lookup panel rendered again. "Add manually" looked
       dead: it fired, re-rendered, and landed on the same screen.
       The two successful-lookup paths already clear it; this one did not. */
    RETRY_LOOKUP.delete(b.id);
    go({ kind: "brand", id: b.id });     // re-render without the lookup panel
  };

  document.getElementById("lookup-skip").addEventListener("click", openEditor);

  let running = false;
  const run = async () => {
    if (running) return;                 // Enter, the go button and the tick all call this
    const tick = document.getElementById("brand-details");
    const url = asUrl(input.value.trim());
    if (!url) {
      msg.textContent = input.value.trim()
        ? "That's not a website — try lynxr.io, or add the details manually."
        : "Paste their website, or add the details manually.";
      msg.className = "lookup-hint";
      input.focus();
      return;
    }
    /* Rotating status while the read is in flight. These describe what the
       read ACTUALLY does — fetch the page, then pull out the name, what they
       sell, the niche and the audience — rather than claiming a numbered step
       is happening at a given moment. The fetch is most of the wall clock and
       the analysis is near-instant, so per-stage claims would be theatre; this
       is ambient and truthful about the job as a whole. */
    running = true;
    // Both outcomes below re-render the brand view, which replaces this button,
    // so it is only ever disabled, never restored.
    const goBtn = document.getElementById("lookup-go");
    if (goBtn) { goBtn.disabled = true; goBtn.setAttribute("aria-label", "Reading their site"); }
    let phase = 0, phaseTimer = null;
    const PHASES = ["Reading their site", "Looking for what they sell",
                    "Working out their niche", "Finding who it's for"];
    const stopPhases = () => {
      clearInterval(phaseTimer); phaseTimer = null;
      document.getElementById("lookup-loader")?.setAttribute("hidden", "");
      const live = document.getElementById("lookup-msg");
      if (live) live.className = "lookup-hint";
    };
    if (tick) {
      // Swap the tick for a spinner and keep the button's own markup so the
      // tick comes back if the read fails. A dimmed, pulsing tick was not
      // legible as "working" — loader-glow animates opacity, which overrode
      // the static dim and left it flickering between full and near-full.
      tick.disabled = true;
      tick.dataset.face = tick.innerHTML;
      tick.innerHTML = `<svg class="ico spin" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2.4" stroke-linecap="round" aria-hidden="true"
        ><path d="M12 3a9 9 0 1 0 9 9"/></svg>`;
      tick.setAttribute("aria-label", "Reading their site");
    }
    msg.textContent = PHASES[0];
    msg.className = "lookup-hint working";   // .working supplies the moving dots
    document.getElementById("lookup-loader")?.removeAttribute("hidden");
    // 2.6s, not 1.1s: at the old pace the words changed faster than they could
    // be read, which reads as flicker rather than progress.
    phaseTimer = setInterval(() => {
      phase = (phase + 1) % PHASES.length;
      const live = document.getElementById("lookup-msg");
      if (!live) return stopPhases();      // panel gone: nothing to write to
      live.textContent = PHASES[phase];
    }, 2600);
    try {
      const got = analyzeCompanySite(await readCompanySite(url), url);
      b.name = got.name || b.name;
      b.site = url;
      b.description = got.description || "";
      b.niche = got.niche || "";
      if (b.name) b.code = trackCode(b.name);
      save();
      // Straight into the normal view: the panel is gone, the fields are
      // filled, and Details is there to correct anything that came back wrong.
      stopPhases();
      RETRY_LOOKUP.delete(b.id);
      POINT_AT_DETAILS = true;
      go({ kind: "brand", id: b.id });
    } catch {
      /* The read failed — plenty of sites block automated readers. Don't leave
         them sitting on a panel that just failed with nothing to do but press
         the same button again: move them to the manual form, which is the
         thing that still works.

         The URL is KEPT. It is probably correct — the reader is what failed —
         and it goes to the model with every script, so throwing it away would
         cost them something for a failure that was ours. Keeping it also means
         the Website field shows on the manual form, so they can see and fix it.

         No need to restore the tick here: go() re-renders the header. */
      stopPhases();
      RETRY_LOOKUP.delete(b.id);
      b.site = url;
      save();
      BRAND_MANUAL.add(b.id);
      go({ kind: "brand", id: b.id });
      flashMsg("brand-flash", "Couldn't read that site — add the details here.", "bad");
    }
  };

  BRAND_LOOKUP_RUN = run;
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); run(); }
  });
  document.getElementById("lookup-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    run();
  });
  if (window.matchMedia("(min-width: 761px)").matches) input.focus();
}

// ---------- brand view ----------
function renderBrand(head, body, b) {
  const camp = campaignForBrand(b);   // D2 = A: a brand with a row under Library goes back to it
  const scripts = brandScripts(b);
  const ready = scripts.filter((a) => a.status === "done" && a.adaptation).length;
  const writing = scripts.filter(isWriting).length;

  head.innerHTML = `
    ${paneBarHtml("Library")}
    <p class="pane-crumb"><button type="button" class="linkish" id="brand-back">${camp ? `<span class="camp-name">${escapeHtml(camp.name)}</span>` : "Library"} <span aria-hidden="true">\u203a</span></button></p>
    <div class="pane-title">
      <div class="bcard-title" id="brand-heading" role="heading" aria-level="1">${escapeHtml(b.name || "Untitled brand")}</div>
      ${/* No standing script COUNT here any more — the list of scripts is
            directly below and counts itself, and on a phone that chip pushed
            Details and the bin onto a second line.
            The "writing" chip stays, because it is not a count: it is the only
            sign that something is in progress on a page that would otherwise
            look finished while a script is still being written. */""}
      ${writing ? `<span class="chip bp-wait"><i class="bp-dot"></i>${writing} writing</span>` : ""}
      <div class="spacer"></div>
      <button type="button" class="ghost" id="brand-details">Details</button>
      <button type="button" class="ghost danger icon-only b-del" title="Delete this brand"
        aria-label="Delete this brand"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button>
    </div>
    ${/* Arrow LAST so it lands under Details. Leading with it put the arrow at
          the start of the row, ~170px to the left of the button it means. */""}
    <p class="detail-point" id="detail-point" hidden>Brand details are in here<svg
      class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      ><path d="M12 19V5M5 12l7-7 7 7"/></svg></p>
    <p class="pane-sub" id="brand-sub">${escapeHtml(b.niche || "No niche set")}${
      b.objective ? " · " + escapeHtml(b.objective) : ""} · ${plural(scripts.length, "script")}</p>`;

  // A brand nobody has filled in yet asks for ONE thing: the website. Every
  // other field is something the company already says about itself on its own
  // homepage, and a creator typing it from memory produces a worse answer than
  // the source does. The full editor is one click away behind Details, and
  // opens automatically the moment the lookup finishes or is skipped.
  // Once the brand has a name it is SET UP, and the website panel is never
  // shown again — editing a live brand happens in Details, by hand. Re-reading
  // a site would silently overwrite a name, description and niche the creator
  // may have corrected themselves, which is not a thing a "back" button should
  // be able to do.
  const named = !!(b.name || "").trim();
  const fresh = !named
    && (RETRY_LOOKUP.has(b.id) || (!b.site && !BRAND_MANUAL.has(b.id)));
  // Offered while the brand is still unnamed — naming it is what the panel is
  // for. After a failed read the site IS set (we keep what was typed), so the
  // old `!b.site` condition hid the way back exactly when it was most wanted.
  const backToLookup = !fresh && !named;
  const readFailed = backToLookup && !!b.site;

  body.innerHTML = `
    <p class="composer-note" id="brand-flash" role="status" aria-live="polite"></p>
    ${fresh ? `
    <div class="section lookup" id="brand-lookup">
      <p class="lookup-label">Brand website</p>
      ${/* A visible go button (owner, 2026-09-16: "there should be some kind of go
            button for lynxr to start reading the website"). Enter and the header
            tick still work; this is the same round arrow the paste box uses, in the
            same .composer-row capsule, so the two read as one control. */""}
      <form class="composer-row lookup-row" id="lookup-form" novalidate>
        <input type="text" class="b-lookup" autocomplete="off" spellcheck="false"
          value="${escapeHtml(b.site || "")}" placeholder="lynxr.io" aria-label="Brand website">
        <button type="submit" class="composer-send" id="lookup-go" aria-label="Read this website">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </button>
      </form>
      <p class="lookup-hint" id="lookup-msg" role="status" aria-live="polite"></p>
      ${/* The app's established loading mark, not a second invention: the X
            split into four arms that scale out of the centre in clockwise
            turn. Same markup and animation the agency app uses while it reads
            a client site — the identical job, so the identical signal. */""}
      <div class="lookup-loader" id="lookup-loader" hidden>${loaderMark()}</div>
    </div>
    ${/* Outside the box, mirroring "use their website instead" on the manual
          form. The two panels are one choice seen from either side, so the way
          across sits in the same place on both — under the card, not inside it.
          Leaving the panel is not one of the panel's own fields. */""}
    <button type="button" class="linkish b-back-link" id="lookup-skip">Add manually</button>` : ""}
    <div class="section client-editor${fresh ? " collapsed" : " collapsed"}" id="brand-editor">
      <div class="ce-body">
        <div class="ce-grid">
          <label class="ce-field"><span class="lbl">Brand name</span>
            <input type="text" class="b-name" value="${escapeHtml(b.name || "")}" placeholder="e.g. lynxr"></label>
          ${/* Only shown once there IS one — i.e. the lookup found it. Asking for
                a website on the manual form is asking the question the lookup
                already exists to answer, and anyone on this form got here by
                saying they did not have one. */""}
          ${b.site ? `<label class="ce-field"><span class="lbl">Website</span>
            <input type="url" class="b-site" value="${escapeHtml(b.site)}" placeholder="https://…"></label>` : ""}
          <label class="ce-field ce-wide"><span class="lbl">What is it?</span>
            <textarea class="b-desc grow" rows="1"
              placeholder="e.g. scripts for UGC creators">${escapeHtml(b.description || "")}</textarea></label>
          <label class="ce-field"><span class="lbl">Campaign objective</span>
            <input type="text" class="b-obj" value="${escapeHtml(b.objective || "")}" placeholder="e.g. creator sign-ups"></label>
          <label class="ce-field"><span class="lbl">Niche</span>
            <input type="text" class="b-niche" value="${escapeHtml(b.niche || "")}" placeholder="e.g. Creator tools"></label>
        </div>
        <p class="bp-msg" id="brand-msg" role="status" aria-live="polite"></p>
      </div>
    </div>
    ${/* BELOW the box, not inside it. Leaving the form is not one of the form's
          fields, and sitting above "Brand name" it read as a heading for the
          panel it takes you out of. The arrow says which direction you are
          going — this returns to the website panel you came from. */""}
    ${backToLookup ? `<button type="button" class="linkish b-back-link" id="b-back-lookup"
      >&larr; ${readFailed ? "Try again" : "Use their website instead"}</button>` : ""}
    ${/* Hidden until the brand has a name. A script is written FOR a company,
          so offering "add a script" before there is one to write for is an
          invitation to a refusal — better not to offer it at all than to shake
          the form at someone who took us up on it. */""}
    ${(b.name || "").trim() ? `
    <div class="lib-head">
      <h2>Scripts <span class="pill">${scripts.length}</span></h2>
    </div>
    <div id="ad-list"></div>` : ""}`;

  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });

  const editor = document.getElementById("brand-editor");
  const toggle = document.getElementById("brand-details");
  // Open the full editor for a half-set-up brand — unless the lookup panel is
  // showing, which is the one question we want answered first.
  if (!b.name && !fresh) editor.classList.remove("collapsed");
  BRAND_LOOKUP_RUN = null;          // cleared first: a stale handle from the
  if (fresh) wireBrandLookup(b);    // previous brand would run against it

  if (POINT_AT_DETAILS) { POINT_AT_DETAILS = false; showDetailPoint(); }
  document.getElementById("b-back-lookup")?.addEventListener("click", () => {
    BRAND_MANUAL.delete(b.id);
    RETRY_LOOKUP.add(b.id);          // brings the panel back even with a site set
    go({ kind: "brand", id: b.id });
  });

  // "What is it?" wraps instead of scrolling sideways. A collapsed editor is
  // display:none, where every measurement is 0, so re-fit when it opens.
  const fitDesc = () => autoGrow(editor.querySelector(".b-desc"));

  // A brand is set up once, and the toggle above the empty fields used to read
  // "Done" — which names a state, not an action, so it reads as a label on
  // finished work rather than the button you press to keep what you typed.
  // People filled the form in and navigated away past it. Until the brand has
  // been through setup once it says "Save" and carries the solid fill, so it
  // is the most obvious thing in the row. (Every keystroke is already saved;
  // this is the confirmation people look for, and its absence read as loss.)
  let firstRun = !b.name;
  const syncToggle = () => {
    const open = !editor.classList.contains("collapsed");
    // Save is a green tick, matching the red trash below it. "Done" and
    // "Details" stay words — they name a place to go, which an icon cannot.
    if (firstRun) {
      toggle.innerHTML = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        ><path d="M4 12.5l5.5 5.5L20 7"/></svg>`;
      toggle.title = "Save this brand";
      toggle.setAttribute("aria-label", "Save this brand");
    } else {
      toggle.textContent = open ? "Done" : "Details";
      toggle.removeAttribute("title");
      toggle.removeAttribute("aria-label");
    }
    toggle.classList.toggle("icon-only", firstRun);
    toggle.classList.toggle("good", firstRun);
    toggle.classList.toggle("pane-save", false);
  };
  syncToggle();
  fitDesc();

  /* SETTING A BRAND UP MEANS FILLING IT IN.
     Every field on this form is rendered only when it applies — Website, for
     instance, appears only when the lookup found one — so "all the inputs" is
     literally every input and textarea still standing in the editor. No list of
     field names to keep in step with the markup.

     Enforced on the SAVE press only, not on "Done" for a brand that already
     exists. That is not squeamishness: 2 of the 4 brands on live accounts are
     missing `objective` and `niche` (they predate those fields). Gating "Done"
     on completeness would open the editor on one of those brands and refuse to
     let the creator back out of it — a trap, on their own data. They still get
     the fields marked, so it is fixable; it just isn't compulsory. */
  const editorFields = () =>
    [...editor.querySelectorAll(".ce-field input, .ce-field textarea")];

  /** Marks every empty field and returns the first, or null when all are set. */
  const markEmpty = () => {
    let first = null;
    editorFields().forEach((el) => {
      const empty = !el.value.trim();
      el.classList.toggle("ce-missing", empty);
      if (empty && !first) first = el;
    });
    return first;
  };
  // Clear a field's flag the moment it stops being empty, so the form stops
  // shouting while you are still fixing it.
  editor.addEventListener("input", (e) => {
    if (e.target.value.trim()) e.target.classList.remove("ce-missing");
  });

  toggle.addEventListener("click", () => {
    // With the lookup panel up, the tick IS "read this website and set the
    // brand up". It re-renders on success, so nothing below this runs.
    if (BRAND_LOOKUP_RUN) { BRAND_LOOKUP_RUN(); return; }
    const open = !editor.classList.contains("collapsed");
    if (firstRun && open) {
      const missing = markEmpty();
      if (missing) {
        // The label goes in verbatim and in quotes. Lower-casing it read as
        // "Fill in what is it? — …", because one of these labels is a question.
        const label = missing.closest(".ce-field")?.querySelector(".lbl")?.textContent || "every field";
        const left = editorFields().filter((el) => !el.value.trim()).length;
        flashMsg("brand-msg", `Fill in “${label}”${left > 1 ? ` and ${left - 1} more` : ""} — every field feeds the script.`, "bad");
        missing.focus();
        return;                                // refuse: the editor stays open
      }
    }
    const wasSetup = firstRun;                 // this press was "Save"
    editor.classList.toggle("collapsed");
    if (firstRun && editor.classList.contains("collapsed")) firstRun = false;
    /* Saving a brand for the first time RE-RENDERS, rather than just collapsing
       the editor. The Scripts heading and its + button are emitted only once the
       brand has a name — and when this page was built it had none, so pressing
       Save left a brand with no way to add a script to it until you navigated
       away and came back. (It showed "Brand details are in here ↑" above an
       empty page, which read as the save having failed.)

       This is the same move the successful website read makes below: set
       POINT_AT_DETAILS, then go(). Both routes now end in the same place. */
    if (wasSetup && editor.classList.contains("collapsed")) {
      POINT_AT_DETAILS = true;
      go({ kind: "brand", id: b.id });
      return;                                  // the DOM below is gone
    }
    syncToggle();
    fitDesc();
  });

  // Bind, don't re-render — the creator is mid-word in these fields.
  //
  // Resolve the brand by ID on every keystroke rather than closing over the
  // object. pull() rebuilds ME from the server response, so every brand object
  // is REPLACED on each sync; a handler holding the old one then writes into a
  // detached copy that save() never sends. That is why company details silently
  // failed to stick — and the `editing` guard below made it permanent, because
  // it skips the re-render (and therefore the rebind) precisely while you type.
  const bind = (sel, key) => {
    const el = editor.querySelector(sel);
    // Not every field is always rendered — Website only appears once there is
    // one. Without this guard a missing field throws here and takes the whole
    // editor down with it.
    if (!el) return;
    el.addEventListener("input", (e) => {
      const live = brandById(b.id);
      if (!live) return;               // deleted on another device mid-edit
      live[key] = e.target.value;
      if (key === "name") {
        document.getElementById("brand-heading").textContent = live.name || "Untitled brand";
        renderSide();
      }
      save();
    });
    // Trim on BLUR, never on input: trimming mid-keystroke makes it impossible
    // to type a space between two words, because the space is eaten the moment
    // it is typed. Without this pass a pasted name keeps its padding — one live
    // account carries a brand called "Medceptor " with a trailing space, which
    // then reads as a different company everywhere the name is compared.
    el.addEventListener("blur", () => {
      const live = brandById(b.id);
      if (!live) return;
      const trimmed = (live[key] || "").trim();
      if (trimmed === live[key]) return;
      live[key] = trimmed;
      el.value = trimmed;
      if (key === "name") {
        document.getElementById("brand-heading").textContent = live.name || "Untitled brand";
        renderSide();
      }
      save();
    });
  };
  bind(".b-name", "name"); bind(".b-site", "site"); bind(".b-desc", "description");
  bind(".b-obj", "objective"); bind(".b-niche", "niche");
  wireGrow(editor.querySelector(".b-desc"));

  // Deleting a brand takes its scripts — to the trash, not to nothing, so a
  // mistyped company name deleted in a hurry doesn't cost a dozen scripts.
  // The videos stay in the Library: they were yours before any brand existed.
  // Two buttons, one action. The editor's Delete is unreachable while the
  // lookup panel is up (the editor is collapsed behind Details), so a brand
  // made by mistake had no way out of this screen — and the "name your other
  // brand first" guard meant it also blocked making another one.
  const removeBrand = () => {
    ME.brands = ME.brands.filter((x) => x.id !== b.id);
    trashAdaptations((a) => a.brandId === b.id);
    save({ now: true });
    // Deleting the last brand used to land on the Library, which is a list of
    // what you have saved — the least useful answer to "I just cleared this
    // out." The new-script page is where the next thing starts, so go there.
    // With the rail no longer listing brands, the Library (grouped by brand) is the place the rest of them are.
    go(ME.brands.length ? { kind: "library" } : { kind: "new" });
  };
  armDelete(head.querySelector(".b-del"), "Delete this brand", removeBrand);
  document.getElementById("brand-back")?.addEventListener("click", () => (camp ? openLynxCamp(camp.key, null) : go({ kind: "library" })));


  renderScripts(b);
}

// ---------- New script ----------
// One place to send a link, and the record of everything ever sent. A video
// belongs to the creator, not to a brand: the same link scripted for three
// companies is still one entry here, listing where each script went.
let LIB_Q = "";
// "brand" answers "what does this client have?"; "all" answers "what have I
// saved?". Both are real questions, so the Library offers both rather than
// picking one. Not persisted. Until the viewer picks one (or a send lands on All videos) it follows the account: By brand
// once there is at least one named brand, All videos before that. Read it through libMode().
let LIB_MODE = null;
const libMode = () => LIB_MODE || (namedBrands().some((b) => !libHidesBrand(b)) ? "brand" : "all");
const LIB_SEARCH_AT = 4;      // searching three items is noise; the box stays hidden

/* ================= FINDING A SCRIPT =================
   One system, used by the brand pages and by the Library: a grid to scan, a
   box to narrow it, a sort to order it. All three run over the JSONB blob the
   app already holds — there is no network call in any of it, and there must
   not be: the whole corpus is one row this creator owns and it is already in
   memory.

   The controls only appear once there are LIB_SEARCH_AT items. Searching three
   things is noise, and on a phone the bar would cost a row of tiles to say so. */

const SORT_LABELS = {
  new:  "Newest first",
  old:  "Oldest first",
  az:   "Title A\u2013Z",
  most: "Most scripts",
};
/* THE SAME RUNG THE PLACEHOLDER ALREADY HAS. The trigger is a <button> now, so
   it sizes to its CURRENT label, not its longest one — but at the default
   ("Newest first" / "Newest") that is at or near the longest label on both
   rungs, so on a phone this is still the width the search field wanted. The
   short face drops the word that the control's own presence already implies:
   you are looking at a SORT control, so "first" is redundant.
   Only the drawn text of the trigger's face changes. Its `aria-label` always
   carries the FULL label plus the control's purpose ("Sort your scripts:
   Newest first"), and the menu rows are always full — see `applyFindSortLabels`
   and `commit()` in `wireFindBar`. */
const SORT_LABELS_SHORT = {
  new:  "Newest",
  old:  "Oldest",
  az:   "A\u2013Z",
  most: "Most",
};
/* Newest first is the default, which IS a change: both lists used to render in
   insertion order, i.e. oldest first. The thing you are looking for in a list
   that has grown too long is almost always recent, and the control says which
   order you are in, so the old order is one click away rather than gone. */
let AD_Q = "";        // brand-page script search
let AD_SORT = "new";
let LIB_SORT = "new";

/* A PHONE GETS A SHORTER PLACEHOLDER. "search titles, brands, captions" is a
   useful hint at 380px of field and truncates to "search titles, h\u2026" at
   163px, which makes the box look both oversized and broken. The full string
   stays on anything wide enough to hold it; the accessible name (aria-label)
   is unchanged at every width, so nothing is lost to a screen reader.

   A MEDIA QUERY OBJECT, NOT A ONE-OFF READ, because a phone rotates. The list
   is only rebuilt on a render, so without the change listener a turn to
   landscape would keep the short string and a turn to portrait would keep the
   truncating one. The handler re-reads the DOM each time rather than closing
   over an element — every repaint replaces these nodes. */
const FIND_NARROW = window.matchMedia("(max-width: 520px)");
/* AND A THIRD RUNG FOR THE SMALLEST PHONES. Measured at 320px: the field is
   127px wide, 103px of it usable, and even "search videos" renders 125px — so
   the short string truncated too. One word always fits, and next to a sort
   control reading "newest first" it is unambiguous. 360px is where
   "search videos" (125px) starts to fit again. */
const FIND_TINY = window.matchMedia("(max-width: 360px)");
const findPlaceholder = (full, brief) =>
  FIND_TINY.matches ? "search" : FIND_NARROW.matches ? brief : full;
function applyFindPlaceholders() {
  document.querySelectorAll("input.find-q").forEach((el) => {
    const full = el.dataset.ph, brief = el.dataset.phShort;
    if (full && brief) el.placeholder = findPlaceholder(full, brief);
  });
}
/* Same width rung, same reason, same re-application on rotate. Rewrites only
   the CLOSED control's face — the menu rows keep the full label at every
   width, and this never touches the value or the accessible name: `data-sort`
   and `aria-label` are owned by `commit()` in `wireFindBar`. */
function applyFindSortLabels() {
  const short = FIND_NARROW.matches;
  document.querySelectorAll("button.find-sort").forEach((btn) => {
    const k = btn.dataset.sort;
    const label = (short ? SORT_LABELS_SHORT[k] : SORT_LABELS[k]) || SORT_LABELS[k];
    const val = btn.querySelector(".find-sort-val");
    if (label && val && val.textContent !== label) val.textContent = label;
  });
}
function applyFindWidthRungs() { applyFindPlaceholders(); applyFindSortLabels(); }
FIND_NARROW.addEventListener("change", applyFindWidthRungs);
FIND_TINY.addEventListener("change", applyFindPlaceholders);

/* ---------- THE SORT MENU ----------
   A button plus a listbox, not a <select>. macOS draws a native select's popup
   at the SELECT'S OWN font-size, and the find bar came off the 16px pin on
   2026-08-19 (see the long note at the .find-bar block in app.css) — so the
   popup inherited 12.5px type and was unreadable. A <select> cannot size its
   popup independently of its closed control; this can. The closed control keeps
   --fs-135 exactly; only the open menu is bigger.

   FOCUS MOVES INTO THE MENU. role="listbox" supports aria-activedescendant and
   a plain button does not, so the <ul> takes focus and the highlighted row is
   named by aria-activedescendant. Escape and a pick both hand focus back to the
   button; tabbing away just closes it (see focusout).

   ONE document-level pointerdown listener, at module scope, not one per bar:
   go() replaces #pane-body wholesale on every navigation, so a per-instance
   document listener would leak one closure per view change. It also gives
   "opening one closes the other" for free. */
function sortMenuParts(wrap) {
  return {
    btn:  wrap.querySelector(".find-sort"),
    menu: wrap.querySelector(".find-sort-menu"),
    opts: [...wrap.querySelectorAll(".find-sort-opt")],
  };
}
function setSortActive(wrap, k) {
  const { menu, opts } = sortMenuParts(wrap);
  opts.forEach((li) => li.classList.toggle("active", li.dataset.k === k));
  const on = opts.find((li) => li.dataset.k === k) || opts[0];
  if (!on) return;
  menu.setAttribute("aria-activedescendant", on.id);
  /* block:"nearest" scrolls the minimum and does nothing at all when the row is
     already visible, so this cannot jog the page. It only earns its keep if the
     option list ever outgrows the menu's max-height. */
  on.scrollIntoView({ block: "nearest" });
}
function closeSortMenu(wrap, refocus) {
  const { btn, menu, opts } = sortMenuParts(wrap);
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  menu.removeAttribute("aria-activedescendant");
  btn.setAttribute("aria-expanded", "false");
  opts.forEach((li) => li.classList.remove("active"));
  if (refocus) btn.focus();
}
function closeSortMenus(except) {
  document.querySelectorAll(".find-sort-wrap").forEach((w) => {
    if (w !== except) closeSortMenu(w, false);
  });
}
function openSortMenu(wrap) {
  closeSortMenus(wrap);
  const { btn, menu } = sortMenuParts(wrap);
  btn.setAttribute("aria-expanded", "true");
  menu.hidden = false;
  setSortActive(wrap, btn.dataset.sort);
  /* focus() scrolls the menu into view by itself; no second scroll call. */
  menu.focus();
}
document.addEventListener("pointerdown", (e) => {
  const t = e.target;
  closeSortMenus(t && t.closest ? t.closest(".find-sort-wrap") : null);
});

/* ---------- THE LIBRARY MODE SWITCHER'S TRAVELLING FILL ----------

   syncLibModes() moves it; placeLibModes() is what you call after the strip is
   (re)built. The split matters:

   NOTHING ANIMATES ON FIRST PAINT. placeLibModes() positions the indicator with
   the transition still disabled, then turns it on one frame later by adding
   .ind-live. Without that split the pill would slide in from x=0 every time the
   Library is rendered — on load, on every navigation back to it, and after
   every save — which is the same class of bug as an entrance animation that
   fires on a grid repaint. A MODE CLICK does not go through here; it calls
   syncLibModes() directly, on a strip that is already live, so that one moves.

   IT IS RE-MEASURED AFTER THE FONTS LOAD. The tabs are text, so their widths
   change the moment the real face swaps in for the fallback — an indicator
   sized against the fallback silently ends up a few pixels wrong and stays that
   way. document.fonts.ready is the hook. Resize is the other one.

   The listeners are attached ONCE, at module scope, and re-read the DOM each
   time rather than closing over an element: every render replaces these nodes.
   Both handlers no-op when the strip is not on screen. */
function syncLibModes() {
  const wrap = document.querySelector(".lib-modes");
  if (!wrap) return;
  const ind = wrap.querySelector(".lib-modes-ind");
  const on = wrap.querySelector(".lib-mode.on");
  if (!ind || !on) return;
  const wr = wrap.getBoundingClientRect(), ar = on.getBoundingClientRect();
  if (!ar.width) return;                       // not laid out yet; nothing to measure
  ind.hidden = false;
  /* + scrollLeft, and it is not optional: under 560px .lib-modes is
     overflow-x:auto so the strip scrolls sideways, and two client rects
     subtracted give a VIEWPORT offset that is wrong by however far it has been
     scrolled. The indicator lives in the scrolled content, so it has to be
     placed in content coordinates. Rects rather than offsetLeft/offsetWidth
     because those round to integers and the tabs are sub-pixel. */
  /* CSSOM, never a style attribute — style-src is 'self' with no
     'unsafe-inline', so an inline style="" is dropped on the floor silently. */
  ind.style.width = ar.width + "px";
  ind.style.transform = `translateX(${ar.left - wr.left + wrap.scrollLeft}px)`;
}
function placeLibModes() {
  const wrap = document.querySelector(".lib-modes");
  if (!wrap) return;
  wrap.classList.remove("ind-live");           // park it, do not slide it
  syncLibModes();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const w = document.querySelector(".lib-modes");
      if (w) w.classList.add("ind-live");
    });
  });
}
window.addEventListener("resize", syncLibModes);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncLibModes);

/** The search + sort row. `id` prefixes the three element ids so a brand page
 *  and the Library can never collide. */
function findBarHtml({ id, q, sort, sorts, placeholder, brief, what }) {
  return `<div class="lib-tools find-bar">
    <input type="search" id="${id}-q" class="find-q" value="${escapeHtml(q)}"
      placeholder="${escapeHtml(findPlaceholder(placeholder, brief))}"
      data-ph="${escapeHtml(placeholder)}" data-ph-short="${escapeHtml(brief)}"
      aria-label="Search ${escapeHtml(what)}"
      autocomplete="off" spellcheck="false">
    <div class="find-sort-wrap">
      <button type="button" id="${id}-sort" class="find-sort"
        aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-sort-menu"
        aria-label="Sort ${escapeHtml(what)}: ${escapeHtml(SORT_LABELS[sort] || SORT_LABELS.new)}"
        data-sort="${escapeHtml(sort)}" data-what="${escapeHtml(what)}">
        <span class="find-sort-val">${escapeHtml(SORT_LABELS[sort] || SORT_LABELS.new)}</span>
        <svg class="find-sort-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
          aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </button>
      <ul class="find-sort-menu" id="${id}-sort-menu" role="listbox" tabindex="-1"
        aria-label="Sort ${escapeHtml(what)}" hidden>
        ${sorts.map((k) => `<li role="option" class="find-sort-opt" id="${id}-sort-opt-${k}"
          data-k="${k}" aria-selected="${k === sort}">${escapeHtml(SORT_LABELS[k])}</li>`).join("")}
      </ul>
    </div>
    ${/* The live region. It is the ONLY thing that tells a screen reader the
          grid underneath just changed shape — the grid itself is rewritten
          without any announcement. Empty when nothing is filtered, and
          .find-count:empty is display:none, so it says something or nothing. */""}
    <span class="find-count" id="${id}-count" role="status" aria-live="polite"></span>
  </div>`;
}

/** Wire one find bar. `repaint` re-renders ONLY the grid, never the bar — a
 *  rebuilt <input> loses focus and the caret, which makes typing impossible. */
function wireFindBar(id, repaint, setQ, setSort) {
  applyFindWidthRungs();            // the bar was just rebuilt; re-apply the width rules
  const qEl = document.getElementById(`${id}-q`);
  if (qEl) qEl.addEventListener("input", (e) => { setQ(e.target.value); repaint(); });
  const btn = document.getElementById(`${id}-sort`);
  const wrap = btn && btn.closest(".find-sort-wrap");
  if (!wrap) return;
  const { menu, opts } = sortMenuParts(wrap);
  const keys = opts.map((li) => li.dataset.k);
  const activeKey = () => (wrap.querySelector(".find-sort-opt.active") || {}).dataset?.k
    || btn.dataset.sort;

  const commit = (k) => {
    if (!k) return;
    btn.dataset.sort = k;
    btn.setAttribute("aria-label", `Sort ${btn.dataset.what}: ${SORT_LABELS[k]}`);
    opts.forEach((li) => li.setAttribute("aria-selected", String(li.dataset.k === k)));
    applyFindWidthRungs();          // redraws the trigger's face at the right rung
    closeSortMenu(wrap, true);
    setSort(k); repaint();
  };

  /* Enter and Space on a <button> already dispatch click, so opening by
     keyboard needs no extra branch — only the arrow/Home/End keys do. */
  btn.addEventListener("click", () => {
    if (btn.getAttribute("aria-expanded") === "true") closeSortMenu(wrap, true);
    else openSortMenu(wrap);
  });
  btn.addEventListener("keydown", (e) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    openSortMenu(wrap);
    if (e.key === "Home") setSortActive(wrap, keys[0]);
    else if (e.key === "End") setSortActive(wrap, keys[keys.length - 1]);
  });
  menu.addEventListener("keydown", (e) => {
    const i = keys.indexOf(activeKey());
    if (e.key === "ArrowDown")      { e.preventDefault(); setSortActive(wrap, keys[Math.min(i + 1, keys.length - 1)]); }
    else if (e.key === "ArrowUp")   { e.preventDefault(); setSortActive(wrap, keys[Math.max(i - 1, 0)]); }
    else if (e.key === "Home")      { e.preventDefault(); setSortActive(wrap, keys[0]); }
    else if (e.key === "End")       { e.preventDefault(); setSortActive(wrap, keys[keys.length - 1]); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); commit(activeKey()); }
    else if (e.key === "Escape")    { e.preventDefault(); closeSortMenu(wrap, true); }
  });
  menu.addEventListener("click", (e) => {
    const li = e.target.closest(".find-sort-opt");
    if (li) commit(li.dataset.k);
  });
  /* Tab out. focusout fires with relatedTarget outside the wrapper (or null),
     which covers Tab, Shift-Tab and a click that lands on another control —
     so there is no separate Tab branch above. Deliberately does NOT commit:
     changing the sort as a side effect of navigating away is worse than losing
     an uncommitted highlight. */
  wrap.addEventListener("focusout", (e) => {
    if (!wrap.contains(e.relatedTarget)) closeSortMenu(wrap, false);
  });
}

/** Every term has to appear somewhere in the haystack — "cloey hook" finds the
 *  Cloey script whose hook you half-remember, which a plain substring cannot. */
function findMatch(hay, q) {
  const terms = String(q || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return terms.every((t) => hay.includes(t));
}
const findNorm = (s) => String(s || "").toLowerCase();

/** WHAT A SCRIPT IS SEARCHABLE BY. Everything here is either drawn on the card
 *  or is the thing a creator would say out loud about it — the video's title
 *  or caption, whose it was, the company it was written for, and the line it
 *  opens on. The BEATS are deliberately NOT indexed: a hit inside the body of
 *  a collapsed script shows a card with no visible reason to be there. */
function scriptHay(a) {
  const lib = ME.library.find((l) => l.id === a.libraryId)
    || (a.sourceUrl ? ME.library.find((l) => l.canon === canonUrl(a.sourceUrl)) : null);
  const ad = a.adaptation || {};
  const tags = (a.source || {}).tags || {};
  return [
    entryLabel(a), lib && lib.title, lib && lib.caption, lib && lib.creator,
    lib && lib.platform, (brandById(a.brandId) || {}).name, a.brandName,
    ad.hook, ad.cta, ad.caption, (a.format || {}).name,
    tags.format_type, tags.hook_pattern,
  ].map(findNorm).join(" \u0001 ");
}

/** A saved VIDEO, plus everything written from it — the brands it was scripted
 *  for are the second thing anyone remembers about a video. */
function libHay(item) {
  const made = libScripts(item);
  return [
    sourceLabel(item), item.title, item.caption, item.creator, item.url, item.platform,
    ...made.flatMap((a) => [
      (brandById(a.brandId) || {}).name, a.brandName,
      (a.adaptation || {}).hook, (a.format || {}).name,
    ]),
  ].map(findNorm).join(" \u0001 ");
}

const findTime = (o) => Date.parse((o && o.addedAt) || "") || 0;

/** Sort a copy, never the live array — ME.adaptations and ME.library are what
 *  save() sends, and reordering them would rewrite the creator's own row to
 *  change what a <select> shows. */
function findSort(list, key, titleOf, countOf) {
  const out = [...list];
  if (key === "old") out.sort((x, y) => findTime(x) - findTime(y));
  else if (key === "az") out.sort((x, y) =>
    titleOf(x).localeCompare(titleOf(y), undefined, { sensitivity: "base" })
    || findTime(y) - findTime(x));
  else if (key === "most" && countOf) out.sort((x, y) =>
    countOf(y) - countOf(x) || findTime(y) - findTime(x));
  else out.sort((x, y) => findTime(y) - findTime(x));
  return out;
}

/** Nothing matched. Says so, names what was typed, and hands back a way out —
 *  an empty grid on its own reads as "my scripts are gone". */
function findEmptyHtml(q, id) {
  return `<div class="empty find-empty">
    <p>Nothing matches <strong>${escapeHtml(String(q).trim())}</strong>.</p>
    <div class="bp-actions"><button type="button" class="ghost" id="${id}-clear">Clear search</button></div>
  </div>`;
}
/* ================= end finding ================= */

/** Scope sentinel for libraryItemHtml: show only the scripts that belong to NO
 *  company. A Symbol rather than a magic string — it cannot collide with a real
 *  brand id no matter how ids are generated later, and it stays truthy, which
 *  matters because a falsy scope already means "show every script on this
 *  video". */
const SCOPE_ORIGINAL = Symbol("original scripts only");

function renderLibrary(head, body) {
  head.innerHTML = `
    ${paneBarHtml("Library")}
    ${pageH1("Library")}`;

  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });

  body.innerHTML = `
    <div class="section">
      <div class="lib-head">
        <div class="lib-modes" role="tablist" aria-label="How to group the library">
          ${/* The travelling fill. aria-hidden and hidden-until-measured: it
                carries no meaning a screen reader needs (aria-selected on the
                tabs already does), and a 0-width pill parked at the left edge
                would be a stray dot if this script never ran. */""}
          <span class="lib-modes-ind" id="lib-modes-ind" aria-hidden="true" hidden></span>
          <button type="button" class="lib-mode${libMode() === "brand" ? " on" : ""}"
            id="lib-mode-brand" role="tab" aria-selected="${libMode() === "brand"}">By brand</button>
          <button type="button" class="lib-mode${libMode() === "all" ? " on" : ""}"
            id="lib-mode-all" role="tab" aria-selected="${libMode() === "all"}">All videos</button>
          ${/* The third question this list answers: "what did the video itself
                say?" — the scripts that belong to no company. They are otherwise
                only visible as a loose block at the bottom of By company, which
                is where they go to be missed. */""}
          <button type="button" class="lib-mode${libMode() === "original" ? " on" : ""}"
            id="lib-mode-original" role="tab" aria-selected="${libMode() === "original"}">Original scripts</button>
        </div>
        ${/* Brands live in Library (the rail lists none): the old rail's "new brand" row, same flow, quiet, top right. */""}
        <button type="button" class="ghost lib-newbrand" id="lib-new-brand">New brand</button>
      </div>
      <p class="composer-note" id="lib-flash" role="status" aria-live="polite"></p>
      ${ME.library.filter(libShowsItem).length >= LIB_SEARCH_AT ? findBarHtml({
        id: "lib", q: LIB_Q, sort: LIB_SORT, sorts: ["new", "old", "az", "most"],
        placeholder: "search titles, brands, captions", brief: "search videos",
        what: "your library",
      }) : ""}
      <div id="lib-list"></div>
    </div>`;

  document.getElementById("lib-new-brand").addEventListener("click", addBrand);
  /* SWITCHING MODE NO LONGER REBUILDS THIS VIEW. It used to call
     renderLibrary(), which rewrites body.innerHTML — so the tab strip, the
     indicator and the search field were all destroyed and recreated on every
     click, and an indicator cannot travel between two different elements.
     Nothing in the markup above depends on LIB_MODE except the three tabs'
     own `on` / aria-selected, so the mode change updates those in place and
     repaints only the list. Side effect worth having: typing a filter, then
     switching mode, no longer throws away the caret. */
  const setMode = (m) => {
    if (LIB_MODE === m) return;       // (null, the account's default, is not a pick: pressing the tab already showing still picks it)
    LIB_MODE = m; FOCUS_LID = null;
    document.querySelectorAll(".lib-modes .lib-mode").forEach((b) => {
      const on = b.id === `lib-mode-${m}`;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
    syncLibModes();
    paintLibraryList();
  };
  document.getElementById("lib-mode-brand").addEventListener("click", () => setMode("brand"));
  document.getElementById("lib-mode-all").addEventListener("click", () => setMode("all"));
  document.getElementById("lib-mode-original").addEventListener("click", () => setMode("original"));
  placeLibModes();

  /* No re-focus dance any more: paintLibraryList() only ever rewrites
     #lib-list, and the find bar is a sibling of it, so the caret never moves. */
  wireFindBar("lib", paintLibraryList, (v) => { LIB_Q = v; }, (v) => { LIB_SORT = v; });

  paintLibraryList();
}

/** A brand with no scripts yet is still a place the creator has to be able to open (the rail no longer lists brands), so
    Library shows it as a group of its own with nothing in it. */
function bareBrandGroupHtml(b) {
  const templates=ME.adaptations.filter(a=>a.brandId===b.id&&a.noteKind==="campaign_template").length;
  return `<details class="lib-group lib-group-bare" data-gid="${escapeHtml(b.id)}">
    <summary class="lib-group-head">
      <button type="button" class="lib-group-name linkish" data-bid="${escapeHtml(b.id)}">${escapeHtml(b.name || "Untitled company")}</button>
      <span class="lib-group-meta">${templates?`${templates} authored template${templates===1?"":"s"}`:"no scripts yet"}</span>
    </summary>
  </details>`;
}
/** A brand's name opens that brand's page. */
function wireBrandNames(host) {
  host.querySelectorAll(".lib-group-name[data-bid]").forEach((el) =>
    el.addEventListener("click", () => go({ kind: "brand", id: el.dataset.bid })));
}

/** Just the list — so a keystroke in the search box does not rebuild the
    composer underneath the cursor. */
function paintLibraryList() {
  const host = document.getElementById("lib-list");
  if (!host) return;
  const libAll = ME.library.filter(libShowsItem);

  if (!libAll.length) {
    host.innerHTML = `<div class="empty lib-empty">
      ${emptyDemo()}
      <p><strong>Nothing in your library yet.</strong></p>
      <p>Find a video worth remaking, paste the link, and pick who it's for. We write the script
      and it shows up here — one entry per video, however many companies you script it for.</p>
      <div class="bp-actions"><button type="button" class="btn" id="lib-empty-cta">Add your first script</button></div>
    </div>${ME.brands.filter((b) => !libHidesBrand(b)).map((b) => bareBrandGroupHtml(b)).join("")}`;
    host.querySelector("#lib-empty-cta").addEventListener("click", () => go({ kind: "new" }));
    wireBrandNames(host);
    return;
  }

  // Backfills captions for entries that never got one. Deliberately not
  // awaited: the list paints now and each name drops in as it arrives.
  hydrateStale();

  /* The haystack is wider than it was: it used to be title/caption/creator/url,
     which cannot answer "the one I wrote for Cloey" or "the one that opens with
     stop scrolling" — the two things a creator actually remembers. See libHay. */
  const q = LIB_Q.trim();
  const templates=libMode()!=="original" ? ME.adaptations.filter(a=>a.noteKind==="campaign_template"&&(!q||findMatch([a.title,a.brandName,a.adaptation?.hook,...(a.adaptation?.beats||[]).map(b=>b.say)].filter(Boolean).join(" "),q))) : [];
  const shown = findSort(
    q ? libAll.filter((it) => findMatch(libHay(it), q)) : libAll,
    LIB_SORT, (it) => sourceLabel(it), (it) => libScripts(it).length);

  /* Two different questions, one line, and never both at once.

     WHILE A SEARCH IS NARROWING THE LIST the only useful number is how much of
     the library the query matched — unchanged, `3 of 5`, sized on rows both
     sides as it always has been.

     UNFILTERED, IN ALL VIDEOS AND ORIGINAL SCRIPTS, it answers the other
     question: why the rail's `library` badge reads lower than the rows on
     screen. It reads lower because it counts TAGGED videos and a saved-but-
     never-scripted one has no script, so no tags (see taggedVideoCount). By
     company mode already names that shortfall next to the rows causing it, in
     the "Not scripted yet" block's own `N saved, not tagged yet` heading; these
     two modes draw no such block, so the tally is the only place the two units
     can be reconciled. Same two words, deliberately, so the three readings are
     recognisably one sentence.

     Silent when the two agree — there is nothing to explain then. */
  const tally = document.getElementById("lib-count");
  if (tally) {
    const saved = libAll.length;
    const tagged = taggedVideoCount();
    tally.textContent =
      shown.length !== saved ? `${shown.length} of ${saved}`
      : (libMode() === "all" || libMode() === "original") && tagged !== saved
        ? `${tagged} tagged of ${saved} saved`
        : "";
  }

  if (!shown.length&&!templates.length) {
    host.innerHTML = findEmptyHtml(q, "lib");
    const clear = document.getElementById("lib-clear");
    if (clear) clear.addEventListener("click", () => {
      LIB_Q = "";
      const box = document.getElementById("lib-q");
      if (box) { box.value = ""; box.focus(); }
      paintLibraryList();
    });
    return;
  }

  if (libMode() === "brand") {
    // One block per company, so "what does Cloey actually have?" is answerable
    // at a glance. A video reused across three companies appears under each —
    // that repetition IS the answer to the question this view asks.
    const blocks = ME.brands.filter((b) => !libHidesBrand(b)).map((b) => {
      const items = shown.filter((it) => libVisibleScripts(it).some((a) => a.brandId === b.id));
      if (!items.length) return q ? "" : bareBrandGroupHtml(b);     // not while searching: a brand with nothing to match is noise
      const ready = ME.adaptations.filter((a) => a.brandId === b.id && !inCampaignRow(a) && a.status === "done").length;
      const busy = ME.adaptations.filter((a) => a.brandId === b.id && !inCampaignRow(a) && isWriting(a)).length;
      /* A DETAILS, OPEN BY DEFAULT (owner, 2026-08-26: "add a box around the
         entire brand section that can collapse"). data-gid is what lets
         restoreDisclosures keep a closed one closed across the 2.5s repaint —
         and because groups DEFAULT open, persistence records the closed ones,
         not the open ones. The brand-name button keeps its second job (open
         the brand view); its click also toggles the disclosure, which does not
         matter because it navigates the whole pane away. */
      return `<details class="lib-group" data-gid="${escapeHtml(b.id)}" open>
        <summary class="lib-group-head">
          <button type="button" class="lib-group-name linkish" data-bid="${escapeHtml(b.id)}">${
            escapeHtml(b.name || "Untitled company")}</button>
          <span class="lib-group-meta">${ready} ready${busy ? ` · ${busy} writing` : ""}</span>
        </summary>
        <div class="bp-list script-grid">${items.map((it) => libraryItemHtml(it, b.id)).join("")}</div>
      </details>`;
    }).filter(Boolean).join("");

    // Videos saved but never scripted for anyone still need a home here, or
    // they are invisible in this view.
    //
    // Scripts that belong to NO brand deliberately do NOT get a block here any
    // more — this view is brands, and they have their own tab now. They used to
    // appear as a loose "Original scripts" group, which put the same name in two
    // places on one screen.
    const orphans = shown.filter((it) => !libScripts(it).length);

    const loose = (title, items, meta) => items.length ? `<details class="lib-group" data-gid="loose:${escapeHtml(title)}" open>
      <summary class="lib-group-head">
        <span class="lib-group-name">${title}</span>
        <span class="lib-group-meta">${items.length} ${meta}</span>
      </summary>
      <div class="bp-list script-grid">${items.map((it) => libraryItemHtml(it)).join("")}</div>
    </details>` : "";

    /* "not tagged yet" is not decoration: these are exactly the videos the
       rail's count leaves out (no script, so no tags), and this is the one
       place on screen where that shortfall can be named next to the rows
       causing it. */
    host.innerHTML = (blocks + loose("Not scripted yet", orphans, "saved, not tagged yet"))
      || `<div class="empty"><p>No scripts yet. Send a link and they'll group by brand here.</p></div>`;
    wireBrandNames(host);
  } else if (libMode() === "original") {
    /* Every video that has an original script — NOT just the ones whose only
       script is original. A video can be scripted for a company AND have the
       video's own words kept; asking for original scripts should show that one
       too. (The loose block in By company mode is deliberately narrower: there
       its job is to catch what no company block would show.)
       SCOPE_ORIGINAL then hides the brand scripts inside the card, so the tab
       shows what it says it shows. */
    /* WIDENED 2026-08-17. This used to read `.some((a) => !a.brandId)`, which
       matched only videos sent with NO company — so the intent described above
       was written but never true, and picking a company meant the video's own
       words were never shown anywhere. Every finished adaptation stores the
       source transcript and shot list next to its rewrite (hasSourceScript), so
       a video scripted for a company belongs here too, at no extra cost. */
    const items = shown.filter((it) =>
      libVisibleScripts(it).some((a) => !a.brandId || hasSourceScript(a)));
    host.innerHTML = items.length
      ? `<div class="bp-list script-grid">${items.map((it) => libraryItemHtml(it, SCOPE_ORIGINAL)).join("")}</div>`
      : `<div class="empty"><p><strong>No original scripts yet.</strong></p>
          <p>Every video you send keeps its own words, shots and structure — send one
          for a company or for none, and the untouched version shows up here.</p></div>`;
  } else {
    host.innerHTML = `<div class="bp-list script-grid">${shown.map((it) => libraryItemHtml(it)).join("")}</div>`;
  }
  if(libMode()==="all"&&templates.length)host.insertAdjacentHTML("beforeend",`<section class="section"><h2>Authored campaign templates</h2><p>Brief-based scripts · not source videos or AI output.</p><div class="ad-grid">${templates.map(a=>adaptationHtml(a,brandById(a.brandId)?.name)).join("")}</div></section>`);
  stopSummaryLinks(host);
  // The Library now renders real script cards inside its entries, so they need
  // the same Copy / Rewrite / Delete wiring the brand pages give them. Without
  // this every button inside a nested script is inert.
  wireAdaptationCards(host);
  wireDisclosureMotion(host);

  /* ONE VIDEO OPEN AT A TIME, for the same reason as one script: an open entry
     runs to a screen or more, so two at once means scrolling past the first to
     find out what the second even is.
     Matched on data-lid, not on identity: "By brand" renders the SAME video
     once under every brand that has a script from it, and those copies are one
     thing. Closing a video's own twin would fight alsoWriteFor(), which
     deliberately reopens every copy after writing a new script. */
  const entries = [...host.querySelectorAll("details.lib-item")];
  entries.forEach((d) => d.addEventListener("toggle", () => {
    if (!d.open) return;
    entries.forEach((other) => {
      if (other.dataset.lid !== d.dataset.lid) other.open = false;
    });
  }));

  host.querySelectorAll(".lib-item").forEach((card) => {
    const item = ME.library.find((l) => l.id === card.dataset.lid);
    if (!item) return;

    // One tap = one more script from a video already saved. Keeping the card
    // open across the repaint matters: the creator is usually adding two or
    // three companies in a row and a collapsing card loses their place.
    card.querySelectorAll(".lib-also-b").forEach((btn) => btn.addEventListener("click", async () => {
      btn.disabled = true;
      const co = brandById(btn.dataset.bid);
      const { queued, skipped } = await alsoWriteFor(item, [btn.dataset.bid], () => {
        paintLibraryList();
        // By company mode renders the same video under every company that has a
        // script from it, so there can be several copies of this card. Reopen
        // all of them — querySelector would pick an arbitrary one and collapse
        // the card the creator was actually working in.
        document.querySelectorAll(`.lib-item[data-lid="${CSS.escape(item.id)}"]`)
          .forEach((el) => { el.open = true; });
      });
      if (queued.length) {
        flashMsg("lib-flash", `Writing it for ${co ? co.name : "that company"} — it'll appear here.`, "good");
        return;
      }
      // Nothing queued — paintLibraryList() above never ran, so this button is
      // still the one on screen. Re-enable it rather than leaving it stuck
      // disabled, and only add a message of our own for the dupe case: a cap
      // refusal already flashed its own explanation inside alsoWriteFor.
      btn.disabled = false;
      if (skipped.length) {
        flashMsg("lib-flash", `You've already got a ${co ? co.name : "that company"} script from that video.`, "bad");
      }
    }));
    /* Delete the video and everything written from it. Scoped to `card`, not
       the document: in "by brand" mode one video renders under every company
       that has a script from it, so there are several .l-del buttons for the
       same entry and a document-wide query would wire the wrong one.

       The scripts go to Trash rather than vanishing — same as deleting them
       one by one — so this is recoverable. The library row itself is dropped,
       because an entry whose video you removed has nothing left to point at. */
    const del = card.querySelector(".l-del");
    if (del) armDelete(del, "Delete video", () => {
      trashAdaptations((a) => a.libraryId === item.id
        || (!a.libraryId && a.sourceUrl && canonUrl(a.sourceUrl) === item.canon));
      ME.library = ME.library.filter((l) => l.id !== item.id);
      save(); renderSide(); renderPane();
    });
  });

  /* focusLibraryEntry() was called here on every repaint, to rescue the one
     entry a send was pointed at from a rebuild that shut everything. Both halves
     of that are gone: repaints are now rare (paneSig) and preserve every open
     disclosure (restoreDisclosures), so the only place a send's entry has to be
     opened is once, at the send itself — see landOnSend(). */
  paintEta(host);
}

/** One saved video as a card.
 *
 *  `scopeBrandId` is set when the card is rendered inside a company's group:
 *  the status chip and the script list then describe THAT company only.
 *  Without it a video scripted for two companies showed the same "writing 1"
 *  chip under both, so a finished Cloey script read as still being written
 *  because Medceptor's copy was — the exact question this view exists to
 *  answer, answered wrongly. */
function libraryItemHtml(item, scopeBrandId) {
  const all = libVisibleScripts(item);
  const asOriginal = scopeBrandId === SCOPE_ORIGINAL;
  /* THE ORIGINAL SCRIPT BELONGS TO THE VIDEO, NOT TO A BRAND. One video
     scripted for three companies is three records carrying the SAME transcript
     and shot list, so this tab shows ONE card per video rather than three
     identical ones.
     Prefer a record genuinely sent with no company — it may still be writing,
     and it owns its own delete button. Failing that, borrow the source off
     whichever brand record has one. */
  const originals = () => {
    const own = all.filter((a) => !a.brandId);
    if (own.length) return own;
    const carrier = all.find(hasSourceScript);
    return carrier ? [carrier] : [];
  };
  const made = asOriginal ? originals()
    : scopeBrandId ? all.filter((a) => a.brandId === scopeBrandId)
    : all;
  const spare = brandsWithout(item);
  const href = safeUrl(item.url || "");
  const waiting = made.filter(isWriting).length;
  const done = made.filter((a) => a.status === "done").length;
  /* THE ORIGINAL, REACHABLE FROM A BRAND SCRIPT. Owner, 2026-08-23: "even in
     the branded scripts, add an option to see the original within the same
     expanded card."
     ONE PER CARD, not one per nested script: the transcript belongs to the
     VIDEO. A video scripted for three companies is three records carrying the
     same source.script.segments and source.shots, so three toggles would all
     reveal the same words.
     It costs nothing — the source is already on the record (hasSourceScript),
     so nothing is queued, nothing is re-read and no allowance is spent.
     NOT OFFERED WHEN THE CARD IS ALREADY SHOWING IT. Two ways that happens:
     the Original scripts tab (asOriginal), where the whole card IS the
     original; and All videos mode on a video that was also sent with no
     company, where that no-brand record is inside `made` and adaptationHtml
     renders it in full. Either way a second copy would be a duplicate.
     THE CARRIER MUST HOLD A FINISHED REWRITE (`a.adaptation`). That is what
     keeps the borrowed card on the one branch of adaptationHtml that draws no
     delete button of its own — see `deleteBtn`, which is `ad ? "" : …`. Two
     armed trash cans for one record inside one card is exactly the confusion
     the entry-level delete was removed for.
     Prefer a record already on this card, then borrow off any record for this
     video — the same fallback originals() uses, and the words are identical
     either way. */
  const origCarrier = (a) => a.brandId && a.status === "done" && a.adaptation && hasSourceScript(a);
  const orig = (!asOriginal && made.length && !made.some((a) => !a.brandId))
    ? (made.find(origCarrier) || all.find(origCarrier) || null)
    : null;
  // The second argument is the full wording, the third the short face a TILE
  // draws — see statusChip. The full string is what the accessible name and an
  // opened card still carry, so nothing here changes meaning.
  const chip = !made.length ? statusChip("", "not scripted", "not made")
    /* WRITING, THE SAME SHAPE AS `ready`. Owner, 2026-08-23: "fix the writing
       one too." It was the one arm still putting a bare quantity in the full
       wording (`writing 2`, which is not a sentence) and then dropping it
       entirely on the tile, so a video with three scripts in flight looked
       exactly like a video with one.
       THE PARALLEL WITH THE DONE ARM IS BROKEN ON PURPOSE, and it is grammar,
       not taste. "2 scripts ready" works because `ready` is an adjective sitting
       on the subject. "2 scripts writing" puts a present participle there
       instead, which reads as the scripts doing the writing. The full string is
       the ONLY face that is ever spoken — it is the accessible name, and the
       opened card — so it is written to be heard: "writing 2 scripts".
       Same mechanism as the done arm and deliberately no second one: the count
       goes to statusChip's 5th argument and comes out as .st-n inside the tile
       face, so it is drawn on a closed tile and never beside the sentence.
       The `asOriginal` guard is gone for the same reason it went from the done
       arm — Original scope resolves to at most one record per video, so it can
       only reach the singular branch anyway, and if it ever does hold two the
       count is a true fact about that video rather than a "1" worth hiding. */
    : waiting ? statusChip("bp-wait", waiting > 1 ? `writing ${waiting} scripts` : "writing",
        "writing", true, waiting)
    /* THE STATUS IS `ready`; THE COUNT IS A FOOTNOTE ON IT. Owner, 2026-08-23:
       "for all scripts have them all just say ready and then if there's
       multiple have it just say ready with some tastefully indicator that
       there are N number of scripts for this one format."
       This deliberately OVERRULES the earlier, narrower decision that only the
       Original scope would drop its count (`creator-original-inside-branded-
       card.md`): a chip whose job is to say what state the video is in was
       reporting a quantity instead, and "2 scripts" never actually said
       "finished" out loud — the green did. It applies in all three views.
       The wording stays a SENTENCE — "3 scripts ready", never "ready 3" — so
       the accessible name and the opened card read as English. Only the tile's
       short face swaps the words for the figure; see statusChip and .st-n. */
    : done ? statusChip("good", done > 1 ? `${plural(done, "script")} ready` : "ready",
        "ready", false, done)
    // The worker is still working on a failed entry by itself (`retrying`):
    // quiet "still trying", the same as the card, not a red failure.
    : made.some((a) => a.status === "error" && a.retrying)
      ? statusChip("bp-wait", "still trying", "trying", true)
    // Same two buckets as the card chip, plus `length` (too long) and `link`
    // (check the link), each its own chip.
    // Only a source failure is a fetch failure. `noteKind` is absent on rows
    // written before the worker stamped it, and those keep the old wording.
    : made.some((a) => a.noteKind === "length")
      ? statusChip("bad", "too long", "too long")
    : made.some((a) => a.noteKind === "link")
      ? statusChip("bad", "check the link", "check link")
    : made.some((a) => a.noteKind && a.noteKind !== "fetch")
      ? statusChip("bad", "couldn't write", "no script")
      : statusChip("bad", "couldn't fetch", "no video");

  return `<details class="bp-item lib-item" data-lid="${escapeHtml(item.id)}">
    <summary>
      <span class="bp-caret" aria-hidden="true">▸</span>
      ${thumbHtml(coverUrl({ libraryId: item.id, canon: item.canon }), sourceLabel(item), item.url,
        // The duration rides on the cover on a tile (see thumbHtml/.bp-dur).
        { tile: true, kind: item.platform || "link", dur: lengthLabel(videoSeconds({ item })) })}
      <span class="bp-name">${escapeHtml(sourceLabel(item))}</span>
      ${/* APP GLASS PASS (owner, 2026-09-15: "this needs a revamp too"). The
            @handle moved up from the body into the head, so the opened card
            reads title, then handle underneath. Hidden on a closed tile by CSS
            (display: none, so the tile's accessible name is unchanged). */""}
      ${item.creator ? `<span class="bp-handle">@${escapeHtml(item.creator)}</span>` : ""}
      ${/* THE PLATFORM CHIP IS GONE, by decision, from both card kinds. It was
            the only thing on a tile that said TikTok from Instagram; the ↗'s
            accessible name carries that now instead, which costs no pixels.
            See the ↗ below. */""}
      ${/* THE STATUS CHIP. On a tile it LEADS THE META ROW under the title,
            with the facts pushed to the right of it — see .script-grid in
            app.css. (It spent a revision as a badge on the cover; the two
            comments here and in adaptationHtml still said so until 2026-08-23,
            long after the CSS had moved it. The cover carries the duration and
            nothing else.) It is here in the markup, in reading order, so a
            screen reader meets it with the rest of the card's facts. */""}
      ${chip}
      ${metaFactsHtml({ item })}
      ${/* Still rendered, hidden on the TILE only (the sort control names the
            order the grid is in, so the date was restating it on every card);
            an opened card runs the row layout and shows it as it always has. */""}
      <span class="bp-when">${escapeHtml(agoLabel(item.addedAt))}</span>
      ${href ? openOriginalHtml(href, item.platform || platformLabel(item.url || "")) : ""}
    </summary>
    <div class="bp-body">
      ${/* APP GLASS PASS, 2026-09-15: the @handle now sits in the head (see
            .bp-handle above), and the caption is only drawn when it says
            something the title does not. The title IS the caption on most
            entries (normalizeMe copies one into the other), so it printed the
            same sentence twice. The opened head wraps the title in full, so
            hiding the identical copy loses nothing. */""}
      ${item.caption && item.caption.replace(/\s+/g, " ").trim() !== sourceLabel(item).replace(/\s+/g, " ").trim()
        ? `<p class="bp-hint lib-cap">${escapeHtml(item.caption)}</p>` : ""}
      ${/* THE SCRIPT ITSELF, right here. This used to be a list of links, each
            one navigating away — to a brand page, or to a standalone originals
            page that has since been deleted — so reading a script you were
            already looking at cost two clicks and a change of scene. The card
            is the same one the brand pages render, so nothing about a script
            looks or behaves differently for being inline.

            A single script opens expanded: you opened the video to read it.
            Several stay collapsed, because then the list IS the choice. */""}
      ${/* No "N scripts from this" heading: the entry's own summary already
            carries a "1 script" chip, so the heading restated the count
            directly under it. The scripts are self-evidently the scripts. */""}
      ${/* THE ORIGINAL SITS INSIDE .lib-scripts, as its last row — a peer of
            the brand scripts, because that is what it is: another version of
            this one video. Three rules already in app.css then do all the
            styling for free: .lib-scripts .bp-item strips the frame so it
            does not read as a card inside a card, its > summary rule flushes
            it with the caption above, and .bp-item + .bp-item draws the rule
            between it and the last script.
            A NATIVE <details>, not a custom toggle: keyboard operation and
            the expanded state come from the element, it inherits the caret
            rotation and the bp-open/bp-close reveal every other card in this
            app uses, and wireDisclosureMotion() picks it up unchanged.
            NO data-adid ON IT, deliberately. That attribute is what enrols a
            card in wireAdaptationCards' one-script-open-at-a-time rule, and
            the whole point here is that the original opens ALONGSIDE the
            brand script rather than instead of it. It would also collide in
            restoreDisclosures with the brand card's own id. It is keyed on
            the library entry instead — see openDisclosures.
            ORDER MATTERS: adaptationHtml() consumes the SEEN/FLASH
            just-finished bookkeeping for a record on its first call, so the
            brand card must be built before the borrowed one or the green
            arrival flash lands on the wrong card. made.map() is to the left
            of this expression, so it already is. */""}
      ${made.length ? `<div class="bp-list lib-scripts">${made.map((a) => adaptationHtml(
            a, a.brandId ? (brandById(a.brandId) || {}).name : null,
            { nested: true, bare: made.length === 1, asOriginal }
          )).join("")}${orig ? `<details class="bp-item lib-orig" data-oid="${escapeHtml(item.id)}">
            <summary class="original-script-action" aria-label="Original script — the words and shots from the video itself">
              <span class="bp-caret" aria-hidden="true">▸</span>
              <span class="bp-name">Original script</span>
            </summary>
            <div class="bp-body">${adaptationHtml(orig, null,
              { nested: true, bare: true, asOriginal: true })}</div>
          </details>` : ""}</div>`
        : `<p class="bp-hint">No script from this one yet.</p>`}

      ${spare.length ? `<div class="bp-heading">Also write this for</div>
        <div class="chips lib-also">${spare.map((b) => `
          <button type="button" class="chip pick lib-also-b" data-bid="${escapeHtml(b.id)}"
            >+ ${escapeHtml(b.name)}</button>`).join("")}</div>`
        : ""}
      ${/* "All your brands already have this one." used to sit here when there
            was nobody left to offer. It stated the absence of an option nobody
            was looking for — the chips simply not being there says it, and
            says it without a line of text. */""}
      ${/* The entry's own delete, back after a spell without one. Removing it
            left videos with NO script — the "not scripted" rows — with no way
            out of the Library at all, since the only delete lived inside a
            script card that those entries do not have.

            "Delete video" against a script card's plain "Delete": the noun is
            the whole difference, and it is enough. That was the real problem
            the first time round — two buttons both saying "delete" inside a
            box-in-a-box, where it was genuinely unclear which one took what.
            The nesting is flat now and the labels name their own scope. */""}
      ${/* Deleting is PER SCRIPT: each card carries its own trash, and an entry
            that has scripts shows no entry-level delete at all. A second trash
            underneath them removed the whole video, and nothing about the two
            icons said which was which.

            The one exception is an entry with NO scripts — the "not scripted"
            rows. Their only delete would live inside a script card they do not
            have, so without this they could never leave the Library. It is also
            the only case where the two cannot be confused: there is nothing
            else to delete. */""}
      ${!made.length ? `<div class="bp-actions">
        <button type="button" class="ghost danger icon-only l-del"
          aria-label="Delete this video" title="Delete this video">
          <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
            ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
        </button>
      </div>` : ""}
    </div>
  </details>`;
}

// ---------- you ----------
/* THE PAYWALL, AND THE ONE SWITCH THAT DECIDES WHETHER IT CAN TAKE MONEY.

   LIVE since 2026-09-21. `billing-checkout` is deployed on Supabase with the
   Stripe secret key, and `billing-webhook` receives the events that grant the
   entitlement. The provider is Stripe with Managed Payments — Stripe is the
   merchant of record, so tax and disputes are theirs, not lynxr LLC's.

   The kill switch stays: flip this to false and the Upgrade button becomes a
   sentence again, with no other edit here. That is the fastest way to stop
   taking money if something is wrong. */
const BILLING_LIVE = LynxrProduct.flags.BILLING_LIVE;

/* SELF-SERVE BILLING — THE STRIPE CUSTOMER PORTAL, AND ITS OWN SWITCH.
   The Manage billing button on the Plan view posts { action: "portal" } to
   billing-checkout, which mints a portal URL for the caller's OWN Stripe
   customer. It needs two things this file cannot see: that version of the
   function deployed, and the portal saved in Stripe's live mode.
   LIVE since 2026-09-21: both are done, and Cancel subscription was proved
   end to end from the localhost preview against the live function. Set this
   back to false to hide Manage billing and Cancel subscription and restore
   the hello@lynxr.io sentence with no other edit.

   THE ONE EXCEPTION IS THE LOCAL PREVIEW. On http://localhost:8811 — the
   SessionStart preview, and the only non-production origin billing-checkout
   will return to — the button shows regardless, so the real button can be
   clicked end to end against the live function before any creator sees it.
   http://127.0.0.1:8811 is deliberately NOT the exception: it renders what
   lynxr.io renders, which is how production is checked locally.

   BILLING_LIVE = false still hides it: that switch stops everything. */
const PORTAL_LIVE = LynxrProduct.flags.PORTAL_LIVE;
const portalOn = () => BILLING_LIVE && (PORTAL_LIVE || location.origin === "http://localhost:8811");

/* SETUP STEPPER, PROFILES AND THE GOAL (plan lynxr-onboarding-and-post-tracking.md, 2026-10), reshaped for UGC creators on
   2026-10-03 (plan lynxr-ugc-pivot.md): lynxr is the ugc creator tool, so the priority, the goal and the numbers that
   follow are about brand deals, rates and the videos on the creator's linked accounts. */
const ONBOARD_LIVE = LynxrProduct.flags.ONBOARD_LIVE;                    // kill switch: the setup stepper (both hosts), the Settings marker, the profile UI
const PROFILES_MAX = 4;                       // mirrors supabase/profiles.sql
const TRACKING_LIVE = LynxrProduct.flags.TRACKING_LIVE;                   // kill switch: the Posts view and its link in the rail (the data comes from the pipeline)
const SHOWCASE_APP_LIVE = LynxrProduct.flags.SHOWCASE_APP_LIVE;               // kill switch: the Settings "Showcase" card and the "made with" control on Posts (plan lynxr-showcase.md)
const INSIGHTS_APP_LIVE = LynxrProduct.flags.INSIGHTS_APP_LIVE;               // kill switch: the Settings "Connected accounts" card (plan lynxr-social-insights.md). Which platforms are OFFERED comes from my_insights(), never from here.
const COACH_APP_LIVE = LynxrProduct.flags.COACH_APP_LIVE;                 // kill switch: the coach card and each video's read, its numbers and its moments on Posts (plan lynxr-coach-v1.md). OFF until the owner has read real notes; the dev preview (?obtest=1&metric=coachready) paints it regardless.
const HOOK_CHECK_APP_LIVE = LynxrProduct.flags.HOOK_CHECK_APP_LIVE;           // kill switch: the "lynxr hook rules" line under a script's hook (plan lynxr-hook-scorer.md). OFF until rework mode has run; ?obtest=1&hookcheck=pass|below paints it regardless.
const GOAL_WEEK_DAY = 7, GOAL_LAST_N = 5;     // perform goal: the average views at day 7 over the latest 5 tracked videos
/* What a creator can name as their main priority, and the goal chips that go with it. The stored target is the number:
   "10+" brand deals stores 10 and "$1k+" stores 1000 (goalChipLabel / goalLabel say it back). Progress per priority:
     deals    the deals the creator logged this calendar month (ME.deals), no tracking involved
     rate     the creator's own current rate (ME.rate), self-reported
     perform  the average views at day 7 over the latest 5 videos lynxr tracks on the creator's linked accounts (lynxr_posts)
     grow     the followers of the creator's own verified profiles */
const GOAL_KINDS = {
  deals:   { steps: [1, 3, 5, 10] },
  rate:    { steps: [100, 250, 500, 1000] },
  perform: { steps: [1000, 10000, 100000, 1000000] },
  grow:    { steps: [1000, 10000, 100000, 1000000] },
};
const PRIORITIES = Object.keys(GOAL_KINDS);
const PRIORITY_LABEL = { deals: "Land more brand deals", rate: "Raise my rates", perform: "Make videos that perform for brands", grow: "Grow my own account" };
/* What an older build stored, mapped on read (migrateUgc). Engagement was likes per video: no UGC priority fits it. */
const LEGACY_PRIORITY = { views: "perform", followers: "grow", engagement: "grow" };
const DEALS_KEEP = 300;                       // logged deals kept on the row (the row is bounded at 1 MB)
const SETUP_SEEN_KEY = "lynxr_setup_seen";    // sessionStorage: the overlay already opened by itself in this tab
const SETUP_ALL_MANDATORY = ["tiktok_code", "instagram_code"];   // profiles are optional again (owner 2026-10-03), but once a username is entered its bio code must be found
const SETUP_ALL = ["priority", "goal", "tiktok", "tiktok_code", "instagram", "instagram_code"];  // the full stepper, in order

/* ONBOARDING V2 (plan lynxr-onboarding-v2.md, approved 2026-10-08, built 2026-10-09). Three fixed steps that end in a real
   first paste, a one-time "your first script is ready" screen (confetti, a copy tip instead of the tour, one Link TikTok card),
   TikTok linking AFTER the win, and a calmer Home (goal chip, labelled composer, new-numbers callout). Everything new sits
   behind the one switch below; false brings back today's stepper, Home and tour exactly as they were. The old code paths are
   kept on purpose, not dead: they are what the switch restores. Every new class is `onb-*` and every new rule is at the end
   of app.css. These constants stay ABOVE the `if (OBTEST) {` block: it runs at load, and a let/const declared below it
   would still be in its temporal dead zone. */
const ONBOARD_V2_LIVE = LynxrProduct.flags.ONBOARD_V2_LIVE;              // kill switch: v2 stepper (3 fixed steps + first paste), first-script screen, link-after-win, v2 Home. false = today's stepper, Home and tour.
const ONB_STEPS = ["priority", "goal", "paste"];   // the 3 counted screens; the count never changes
/* Step 3's "No link handy? Try one" chips. THE OWNER SUPPLIES THESE (real public TikTok/Instagram videos).
   Shape: { label: "Product demo", url: "https://www.tiktok.com/@…/video/…" }. Empty = the chips are not drawn.
   An entry whose url fails linkProblem() is dropped, never shown. */
const ONB_SAMPLES = [];
let ONB_SAMPLES_PREVIEW = null;            // set only by the localhost ?obtest=1 block (&samples=1)
const PRIORITY_HINT = { deals: "lynxr counts the deals you log each month", rate: "Track your rate as it climbs",
  perform: "Your average views, 7 days after posting", grow: "Followers on the accounts you link" };
const GOAL_UNIT = { deals: (n) => (n === 1 ? "deal a month" : "deals a month"), rate: () => "a video",
  perform: () => "views a video", grow: () => "followers" };
let SETUP_MODE = "onboard";   // v2 only: "onboard" (steps 1-3) | "win" (first script) | "link" (username, bio code, done)
let SETUP_NEW = false;        // v2 only: opened as a brand-new account's first run (decides where closing lands)
let ONB_LAND = null;          // v2 only: where closing the host should land: { kind: "library", lid } | { kind: "posts" } | null
let ONB_SEND = null;          // v2 only: a link step 3 handed to the Home composer, sent once Home is drawn
let ONB_WIN_CHEERED = false;  // the confetti + haptic played this page load
let ONB_VIA_WIN = false;      // v2 only: this opening reached the link flow FROM the first-script screen (Back and closing return there)
let ONB_LINES = [];           // the first-script screen's copyable lines, original casing, by index

/** "TikTok video", "Instagram reel" or "Instagram video" for a link that passed linkProblem(); "" for anything else. */
function onbKind(url) {
  const plat = platformOf(url);
  if (plat === "TikTok") return "TikTok video";
  if (plat !== "Instagram") return "";
  try { return /\/reels?\//i.test(new URL(normalizeUrl(url) || "").pathname) ? "Instagram reel" : "Instagram video"; } catch { return "Instagram video"; }
}
/** Is this a free-tier account? The server's ledger when it has answered, else the plan row. (The plan_code test matters: the
    OBTEST fake plan is status "active" with plan_code "free".) */
const onbFreeTier = () => (ALLOWANCE ? (ALLOWANCE.plan || "free") === "free"
  : !(planIsPaid() && PLAN?.plan_code && PLAN.plan_code !== "free"));
/** The mono line under step 3's button: what the send will cost. "" on a paid plan. */
function onbAllowanceLine() {
  if (!onbFreeTier()) return "";
  if (scriptRoom() <= 0) return quotaWallText();
  return scriptPeriod() === 7 ? `Uses 1 of your ${scriptGrant()} free scripts this week` : `Uses 1 of your ${scriptGrant()} free scripts`;
}
/** The mono line under Home's composer on a phone (the rail's meter says it on a desktop). "" on a paid plan. */
function onbHomeQuotaLine() {
  if (!onbFreeTier()) return "";
  const room = scriptRoom();
  if (room > 0) return scriptPeriod() === 7 ? `${room} free script${room === 1 ? "" : "s"} left this week` : `${room} of ${scriptGrant()} free scripts left`;
  return ALLOWANCE?.nextRoomAt ? `Next free script ${unlockWhen(ALLOWANCE.nextRoomAt)}` : "No free scripts left this week";
}
/** The sample videos step 3 may offer: only real, valid links. */
const onbSamples = () => (ONB_SAMPLES_PREVIEW || ONB_SAMPLES).filter((s) => s && s.label && s.url && !linkProblem(s.url));

/* PRO'S NUMBERS COME FROM THE LEDGER. lynxr_billing_plans is the one enforcing
   place for the fair-use cap, and hardcoding it here meant this page said 300
   while the database granted 150 — the kind of drift that turns into a support
   argument the creator is right about. my_plan() returns the row; until it
   answers, the page says nothing about the cap rather than guessing.

   THE ONE NUMBER THAT IS NOT IN THE LEDGER IS THE PRICE. billing.sql says so
   in as many words: "the PRICE of a plan -> the provider's dashboard, never
   here". So $24.99 and $74.99 are typed here and on /pricing/, and those two
   are the only places to change them. Everything else on this page — the cap,
   the window, the 24h ceiling, whether a plan can be bought at all — is read
   back from my_plan() and cannot drift from what the database enforces. */
let PLAN = null;
/* idle -> loading -> ok | error. Needed because `PLAN === null` cannot tell
   "not asked yet" from "asked and the RPC failed", and those two want
   different sentences: one is a blank moment, the other is a broken page. */
let PLAN_STATE = "idle";
async function refreshPlan() {
  if (PLAN_STATE !== "ok") PLAN_STATE = "loading";
  try {
    PLAN = await sbFetch("/rest/v1/rpc/my_plan", { method: "POST", body: "{}" });
    PLAN_STATE = "ok";
  } catch {
    /* leave PLAN as it was; the page copes with null */
    PLAN_STATE = PLAN ? "ok" : "error";
  }
}

/* INVITE FRIENDS (owner, 2026-11-20; plan ~/.claude/plans/waitlist-beli-referrals.md, B12-B13). Every account has a few
   invites (my_gifts(): {on, gate_open, code, total, left, waiting, joined, crew, title}; counts only, never a friend's
   address), shared as ONE personal link, /?gift=<code>. They are shown only while public sign-up is closed: with it open
   anyone can sign up, so an invite means nothing (giftsOn). The view is the account menu's "Invite friends": the number
   left, huge, its label small, the link, and one moving "Share an invite". A rail callout teaches it once, after the
   first script, and never returns (ME.noticesSeen "invites", synced on the creator's row). crew and title are stored
   and returned but not painted here yet (owner: "and later the app"). Declared above the OBTEST block, which runs at
   load. */
let GIFTS = null;                 // the last my_gifts() answer, or null
let GIFTS_STATE = "idle";         // idle | loading | ok | error
const GIFT_CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;
/* The prewritten share message (C54). Sentence case on purpose: the creator's own message in another app, where no CSS
   lowercases it. */
const GIFT_SHARE_MSG = "I've got a lynxr invite for you, so you can skip the waitlist. Paste a video you love and lynxr writes you a script to remake it.";
const INVITE_SAYS = {                                                                                   // C53, C55
  why: "Each invite lets a friend skip the waitlist and make their account now.",
  zero: "You've given all your invites. Friends can still join the waitlist at lynxr.io.",
  one: "invite left", many: "invites left",
  share: "Share an invite", copy: "Copy invite link", copied: "Copied.", hold: "Press and hold the link to copy it.",
  joined: (j) => `${j} joined with your invites`,
  waiting: (w) => `${w} claimed, waiting for them to make their account`,
  loading: "Loading your invites…", error: "Couldn't load your invites.", retry: "Try again",
  off: "Invites aren't available right now.",
  rail: (n) => `You have ${n} ${n === 1 ? "invite" : "invites"}. Friends you invite skip the waitlist.`,
  railGo: "Invite friends", railX: "Not now",
};
const giftsOn = () => !!(GIFTS && GIFTS.on && !GIFTS.gate_open);
/** The link to share, or "" when the answer has no usable code. */
const giftLink = () => (giftsOn() && GIFT_CODE_RE.test(String(GIFTS.code || "")) ? `${location.origin}/?gift=${GIFTS.code}` : "");
/** Ask my_gifts(). A re-read keeps the last good answer on screen while it runs; a failure keeps it too, if there is one. */
async function refreshGifts() {
  if (GIFTS_STATE !== "ok") { GIFTS_STATE = "loading"; if (VIEW.kind === "invite") paintInvite(); }
  try {
    const g = await sbFetch("/rest/v1/rpc/my_gifts", { method: "POST", body: "{}" });
    GIFTS = g && typeof g === "object" ? g : null;
    GIFTS_STATE = "ok";
  } catch {
    if (GIFTS_STATE !== "ok") { GIFTS = null; GIFTS_STATE = "error"; }
  }
  paintInviteNav();
  paintSideInvite();
  if (VIEW.kind === "invite") paintInvite();          // in place: the view's nodes stay (focus, a press in flight)
}
/** The account menu's item and its count chip. */
function paintInviteNav() {
  const nav = document.getElementById("nav-invite");
  if (!nav) return;
  nav.hidden = !giftsOn();
  const n = document.getElementById("nav-invite-n");
  if (n) n.textContent = giftsOn() && Number(GIFTS.left) > 0 ? String(Number(GIFTS.left)) : "";
  nav.classList.toggle("on", VIEW.kind === "invite");
}
/** "Not now", or opening the view: the callout never comes back. */
function markInvitesSeen() {
  if (!ME || !Array.isArray(ME.noticesSeen)) return;
  if (ME.noticesSeen.includes("invites")) return;
  ME.noticesSeen.push("invites");
  save();
}
function renderInvite(head, body) {
  head.innerHTML = `
    ${paneBarHtml("Invite friends")}
    ${pageH1("Invite friends")}`;
  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });
  // A fixed structure; every value goes in with textContent (paintInvite).
  body.innerHTML = `<div class="inv">
    <p class="inv-num" id="inv-num"></p>
    <p class="inv-lbl" id="inv-lbl"></p>
    <p class="inv-why" id="inv-why"></p>
    <p class="inv-link" id="inv-link"></p>
    <div class="inv-act" id="inv-act"><button type="button" class="btn onb-shim" id="inv-go"></button></div>
    <p class="inv-status" id="inv-status" role="status" aria-live="polite"></p>
    <p class="inv-note" id="inv-joined" hidden></p>
    <p class="inv-note" id="inv-waiting" hidden></p>
  </div>`;
  document.getElementById("inv-go").addEventListener("click", inviteGo);
  if (GIFTS_STATE === "idle") refreshGifts();
  paintInvite();
  markInvitesSeen();
  paintSideInvite();
}
/** Fill the invite view from GIFTS / GIFTS_STATE. Safe to call any time: it only touches the view's own nodes. */
function paintInvite() {
  const $i = (id) => document.getElementById(id);
  const num = $i("inv-num"), lbl = $i("inv-lbl"), why = $i("inv-why"), link = $i("inv-link"), act = $i("inv-act");
  const go = $i("inv-go"), status = $i("inv-status"), joined = $i("inv-joined"), waiting = $i("inv-waiting");
  if (!num || !lbl || !why || !link || !act || !go || !status || !joined || !waiting) return;
  const url = giftLink();
  const ok = GIFTS_STATE === "ok" && giftsOn() && !!url;
  for (const el of [num, lbl, why, link, act, joined, waiting]) el.hidden = !ok;
  if (!ok) {
    status.replaceChildren();
    if (GIFTS_STATE === "idle" || GIFTS_STATE === "loading") status.textContent = INVITE_SAYS.loading;
    else if (GIFTS_STATE === "error") {
      const b = document.createElement("button");
      b.type = "button"; b.className = "linkish"; b.textContent = INVITE_SAYS.retry;
      b.addEventListener("click", () => refreshGifts());
      status.append(document.createTextNode(INVITE_SAYS.error + " "), b);
    } else status.textContent = INVITE_SAYS.off;
    return;
  }
  const left = Math.max(0, Number(GIFTS.left) || 0);
  num.textContent = String(left);
  lbl.textContent = left === 1 ? INVITE_SAYS.one : INVITE_SAYS.many;
  why.textContent = left > 0 ? INVITE_SAYS.why : INVITE_SAYS.zero;
  link.textContent = url;
  link.hidden = left <= 0;                            // an exhausted link only leads a friend to "this invite has been used"
  act.hidden = left <= 0;                             // nothing to share: nothing moves
  if (go.textContent !== INVITE_SAYS.copied) go.textContent = typeof navigator.share === "function" ? INVITE_SAYS.share : INVITE_SAYS.copy;
  if (status.textContent === INVITE_SAYS.loading || status.querySelector("button")) status.textContent = "";
  const j = Math.max(0, Number(GIFTS.joined) || 0), w = Math.max(0, Number(GIFTS.waiting) || 0);
  joined.textContent = j > 0 ? INVITE_SAYS.joined(j) : ""; joined.hidden = !(j > 0);
  waiting.textContent = w > 0 ? INVITE_SAYS.waiting(w) : ""; waiting.hidden = !(w > 0);
}
async function inviteGo() {
  const url = giftLink();
  const go = document.getElementById("inv-go");
  const status = document.getElementById("inv-status");
  if (!url || !go) return;
  if (typeof navigator.share === "function") {
    try { await navigator.share({ title: "lynxr", text: GIFT_SHARE_MSG, url }); return; }
    catch (e) { if (e && e.name === "AbortError") return; }        // anything else: copy instead
  }
  let ok = false;
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); ok = true; } } catch {}
  if (ok) {
    go.textContent = INVITE_SAYS.copied;
    setTimeout(() => { if (go.textContent === INVITE_SAYS.copied) go.textContent = typeof navigator.share === "function" ? INVITE_SAYS.share : INVITE_SAYS.copy; }, 1200);
  } else {
    try { getSelection().selectAllChildren(document.getElementById("inv-link")); } catch {}
    if (status) status.textContent = INVITE_SAYS.hold;
  }
}
/** The rail's one-time callout (the paintSideNews pattern): after the first script, while invites are left, until it is
    dismissed or the view is opened. Never together with the new-numbers callout, which wins. Built here, not in
    index.html, which is not cache-stamped. */
function paintSideInvite() {
  const foot = document.querySelector("#side .side-foot");
  if (!foot) return;
  let card = document.getElementById("side-invite");
  if (!card) {
    card = document.createElement("div");
    card.id = "side-invite";
    card.className = "onb-news onb-news-rail";
    card.hidden = true;
    card.innerHTML = `<p class="onb-news-t"></p><p class="onb-news-acts"><button type="button" class="linkish onb-news-go"></button> <button type="button" class="linkish onb-news-x"></button></p>`;
    card.querySelector(".onb-news-go").textContent = INVITE_SAYS.railGo;
    card.querySelector(".onb-news-x").textContent = INVITE_SAYS.railX;
    card.querySelector(".onb-news-go").addEventListener("click", () => go({ kind: "invite" }));
    card.querySelector(".onb-news-x").addEventListener("click", () => { markInvitesSeen(); card.hidden = true; });
    foot.before(card);
  }
  const seen = !ME || !Array.isArray(ME.noticesSeen) || ME.noticesSeen.includes("invites");
  const left = giftsOn() ? Math.max(0, Number(GIFTS.left) || 0) : 0;
  const show = left > 0 && !!ME?.firstWin && !seen && document.getElementById("side-news")?.hidden !== false;
  card.hidden = !show;
  if (show) card.querySelector(".onb-news-t").textContent = INVITE_SAYS.rail(left);
}

/* AGENCY: Lynx Media Group's roster (plan:
   ~/.claude/plans/agency-send-brief-to-creators.md). Same shape as PLAN
   above — one object, one state, no polling. AGENCY_NAME is hardcoded
   (A5): there is exactly one agency, and a roster row carries no agency
   name to read one back from. */
const AGENCY_NAME = "Lynx Media Group";
/* The agency's own mark (owner, 2026-09-22: "make this logo our lynx media logo"), traced from
   the logo they sent into one path on the same 24 box the sidebar icons use. `currentColor`, so
   it follows the theme like every other icon; the file lynx-media-mark.svg holds the same path. */
const AGENCY_MARK = `<svg class="lynx-mark" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.69 22.36L22.46 22.33 22.11 22.18 21.71 21.94 21.16 21.51 20.06 20.86 18.88 20.31 17.84 19.91 16.64 19.56 15.34 19.28 14.08 19.11 12.67 19.01 11.33 19.01 9.89 19.11 8.51 19.31 6.89 19.68 5.67 20.08 4.49 20.59 3.19 21.29 2.69 21.61 2.31 21.91 1.79 22.23 1.62 22.31 1.29 22.36 1.16 22.31 1.08 22.22 1.0 22.05 1.0 21.57 1.18 20.78 3.05 14.9 5.92 5.68 6.11 5.17 6.25 4.88 6.49 4.57 6.84 4.34 7.27 4.32 7.71 4.54 8.0 4.83 8.35 5.37 9.53 7.7 10.17 8.9 10.37 9.2 10.61 9.46 10.84 9.59 11.01 9.59 11.19 9.49 11.35 9.3 11.7 8.65 14.12 2.73 14.42 2.18 14.69 1.89 14.86 1.77 15.23 1.64 15.51 1.67 15.74 1.77 16.07 2.07 16.33 2.53 16.45 2.85 22.82 20.79 22.97 21.45 23.0 21.99 22.9 22.25 22.84 22.31 22.69 22.36Z"/></svg>`;
let AGENCY = null;                              // { state, briefs: [...], campaign } or null = not asked
let AGENCY_STATE = "idle";                      // idle | loading | ready | missing | error
let AGENCY_AT = 0;                              // when my_agency() last answered (the tab-return re-read, Step 6)
async function refreshAgency() {
  if (AGENCY_STATE !== "ready") AGENCY_STATE = "loading";
  try {
    AGENCY = await sbFetch("/rest/v1/rpc/my_agency", { method: "POST", body: "{}" });
    AGENCY_STATE = "ready";
    AGENCY_AT = Date.now();
  } catch (ex) {
    // A re-read that fails after a good one keeps the good one: the brand rows under Library must not vanish on a blip.
    if (AGENCY_STATE === "ready" && AGENCY) return;
    // Not installed yet (supabase/agency_roster.sql hasn't been applied) —
    // silent, per the plan: the section simply never appears. Any other
    // failure (offline, a real error) is "error", which the section DOES
    // say something about once someone has opened it.
    AGENCY_STATE = /^404\b/.test(String(ex?.message || "")) || /PGRST20[25]/.test(String(ex?.message || ""))
      ? "missing" : "error";
  }
}
const hasAgency = () => AGENCY?.state === "accepted" || AGENCY?.state === "invited";
/* BRANDS UNDER LIBRARY (owner, 2026-10-31; plan ~/.claude/plans/creator-library-campaign-sections.md). One rail row per
   brand a Lynx brief came from. lynxKey() = rostBrandKey() in app.js, letter for letter: change them together. The
   brief-link plan (agency-brief-share-link.md) builds ?lynx= with rostBrandKey and calls lynxKey during script load,
   so it is a hoisted function that uses nothing declared after it. */
function lynxKey(s) {
  return String(s ?? "").trim().replace(/\s+/g, " ").replace(/\s+campaign$/i, "")
    .normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}
let CAMPS_MEMO = { src: undefined, state: "", list: [] };
/** [{ key, name, briefs: [{ id, title, client_name, sent_at, formats }] }]: newest activity first, briefs newest
    first. [] unless the roster has answered "accepted". Recomputed only when AGENCY is a new object. */
function lynxCampaigns() {
  if (CAMPS_MEMO.src === AGENCY && CAMPS_MEMO.state === AGENCY_STATE) return CAMPS_MEMO.list;
  const list = [];
  if (AGENCY_STATE === "ready" && AGENCY?.state === "accepted") {
    const byKey = new Map();
    const briefs = (Array.isArray(AGENCY.briefs) ? AGENCY.briefs : []).filter((b) => b && b.id)
      .map((b) => ({ ...b, id: String(b.id) }))
      .sort((x, y) => (Date.parse(y.sent_at || "") || 0) - (Date.parse(x.sent_at || "") || 0));
    for (const b of briefs) {
      const name = String(b.client_name ?? "").trim().replace(/\s+/g, " ") || AGENCY_NAME;   // no client name: files under the agency
      const key = lynxKey(name) || "lynx";
      if (!byKey.has(key)) { const c = { key, name, briefs: [] }; byKey.set(key, c); list.push(c); }
      byKey.get(key).briefs.push(b);
    }
  }
  CAMPS_MEMO = { src: AGENCY, state: AGENCY_STATE, list };
  return list;
}
/** First sight of the brand rows: briefs sent more than 7 days ago count as read; newer ones show the dot until opened. */
function seedBriefsSeen() {
  if (Array.isArray(ME.briefsSeen) || !lynxCampaigns().length) return;
  const cut = Date.now() - 7 * 864e5;
  ME.briefsSeen = lynxCampaigns().flatMap((c) => c.briefs)
    .filter((b) => (Date.parse(b.sent_at || "") || 0) < cut).map((b) => b.id);
  save();
}
function briefUnseen(id) { return Array.isArray(ME.briefsSeen) && !ME.briefsSeen.includes(String(id)); }
/** Opening a brief reads it. Kept to the briefs still delivered, so the list never outgrows the roster's own. */
function markBriefSeen(id) {
  seedBriefsSeen();
  if (!id || !Array.isArray(ME.briefsSeen) || ME.briefsSeen.includes(String(id))) return;
  const live = new Set(lynxCampaigns().flatMap((c) => c.briefs.map((b) => b.id)));
  ME.briefsSeen = [...ME.briefsSeen.filter((x) => live.has(x)), String(id)];
  save();
  renderSide();
}
/** Contract C3 (agency-brief-share-link.md): open a brand's page. briefId null = its newest brief; key null = the brand
    that briefId files under. A brief link landing from the link plan's waiting loader (VIEW._lynxWait) REPLACES that
    entry, so Back never returns to a loader. */
function openLynxCamp(key, briefId) {
  const view = { kind: "lynxcamp", key: key || null };
  if (briefId) view.briefId = String(briefId);
  go(view, { nav: VIEW && VIEW._lynxWait ? "replace" : "push" });
}
/* D2 = A (plan creator-library-campaign-sections.md): a script saved from a Lynx brief whose brand has its own row under
   Library lives under that row, so the Library page leaves it out. FAILS OPEN: until the roster has answered (or when it
   cannot), no brand has a row and nothing is hidden. */
function campaignForBrand(b) {
  if (!b) return null;
  const k = lynxKey(b.name || "");
  return lynxCampaigns().find((c) => c.key === k) || null;
}
function inCampaignRow(a) {
  if (!a || !a.fromAgency) return false;
  const k = lynxKey(a.fromAgency.client || a.brandName || "");
  return lynxCampaigns().some((c) => c.key === k);
}
function libVisibleScripts(item) { return libScripts(item).filter((a) => !inCampaignRow(a)); }
function libShowsItem(item) { const all = libScripts(item); return !all.length || all.some((a) => !inCampaignRow(a)); }
/** A brand Library does not show: it has a row and nothing in it but saved brief scripts. A brand that also holds the
    creator's own scripts stays, showing only those. */
function libHidesBrand(b) {
  return !!campaignForBrand(b) && !ME.adaptations.some((x) => x.brandId === b.id && !inCampaignRow(x));
}
/* WHO THIS ACCOUNT IS (CM portal, plan ~/.claude/plans/lynxr-cm-portal.md): { staff, cm } from my_roles()
   (supabase/cm_portal.sql), or from is_staff() alone before that SQL is run. Asked once per page load (sign-out
   reloads). The account menu's "Agency app" / "CM view" and the link wall's CM exemption both read it. null = no
   answer at all (offline): no link, no exemption, exactly as before. */
let MY_ROLES = null;
let MY_ROLES_P = null;
function myRolesOnce() {
  if (MY_ROLES_P) return MY_ROLES_P;
  MY_ROLES_P = (async () => {
    let roles = null;
    try {
      const r = await sbFetch("/rest/v1/rpc/my_roles", { method: "POST", body: "{}" });
      if (r && typeof r === "object") roles = { staff: r.staff === true, cm: r.cm === true, manager: r.manager === true };
    } catch { /* not installed yet, or offline: ask is_staff() as before */ }
    if (!roles) {
      try { roles = { staff: (await sbFetch("/rest/v1/rpc/is_staff", { method: "POST", body: "{}" })) === true, cm: false, manager: false }; }
      catch { roles = null; }
    }
    MY_ROLES = roles;
    return roles;
  })();
  return MY_ROLES_P;
}
/* THE LINK WALL (plan ~/.claude/plans/lynxr-link-gate.md, 2026-10-07). ROSTER ONLY, and it FAILS OPEN: every path out of
   linkWallDue() that is not a confident "accepted roster member with zero profiles" returns false, so a roster read that 404s,
   errors, hangs or is still loading lets the creator straight through. A lookup failure must never lock a roster creator out.
   WHO IT HITS (measured the day it was built, 2026-10-07): 11 accepted roster members, 9 with no profile at all, 1 with an
   unverified profile, 1 verified. So the wall has a real audience. Of 6 profiles then on file, 2 were verified: verification
   fails for real (Instagram caps at 10 checks, private and unavailable profiles never resolve), which is why a username ADDED
   releases the wall and a username VERIFIED never does. */
const LINKWALL_LIVE = LynxrProduct.flags.LINKWALL_LIVE;        // kill switch for the whole wall, and for the "put the code in your bio" card on Home
function linkWallDue() {
  if (!LINKWALL_LIVE || !ONBOARD_LIVE) return false;
  if (MY_ROLES?.cm || MY_ROLES?.manager) return false;   // a CM or manager on the roster (to see briefs as creators do) is not a posting creator
  if (AGENCY_STATE !== "ready") return false;         // idle | loading | missing | error -> no wall
  if (AGENCY?.state !== "accepted") return false;     // invited | left | none -> no wall
  if (!Array.isArray(PROFILES)) return false;         // the profiles read failed -> no wall
  // Due until BOTH platforms are added, the same test the release uses (linkWallStep). It used to be "zero profiles",
  // so a creator who added one username and reloaded never saw the wall again (found 2026-10-11).
  return linkWallStep() !== null;                     // decision (a) still holds: ADDED, not verified, is what counts
}

async function agencyBriefDoc(id) {
  return sbFetch("/rest/v1/rpc/my_agency_brief", { method: "POST", body: JSON.stringify({ p_id: id }) });
}
/* No argument, no code (2026-09-23): accept_agency_invite() finds the invite by the
   signed-in account's own confirmed email (supabase/roster_invite_by_email.sql). */
async function acceptAgency() {
  return sbFetch("/rest/v1/rpc/accept_agency_invite", { method: "POST", body: "{}" });
}

/** The invite sentence, shared by the popup and the section. Names the campaign only when
    staff typed one on the invite. A label that already ends in "campaign" isn't doubled.
    Several brands, comma-separated on the agency side (app.js rostBrandParts), read as a
    list: "the Cloey and OncourseAI campaigns". */
function agencyInviteLine() {
  const names = String(AGENCY?.campaign || "").split(/[,;]/)
    .map((s) => s.trim().replace(/\s+/g, " ").replace(/\s+campaign$/i, "")).filter(Boolean);
  if (!names.length) return `${escapeHtml(AGENCY_NAME)} invited you to their creator roster.`;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${escapeHtml(AGENCY_NAME)} invited you to the ${escapeHtml(list)} campaign${names.length > 1 ? "s" : ""}.`;
}

/** One accept path for the popup and the section. It re-reads the roster either way, so the
    answer is what the database now says, not what this tab assumed:
    "accepted" | "gone" (the invite was withdrawn) | "refused" | "offline". */
async function runAgencyAccept() {
  let r;
  try { r = await acceptAgency(); } catch { return "offline"; }
  await refreshAgency();
  if (r?.ok || AGENCY?.state === "accepted") return "accepted";
  return AGENCY?.state === "invited" ? "refused" : "gone";
}
const AGENCY_ACCEPT_SAYS = {
  offline: "Couldn't reach the server — try again.",
  refused: "Couldn't accept this invite. Reload lynxr and try again.",
  gone: "This invite was withdrawn.",
};

/* LYNX LINKS (owner, 2026-10-31: "a direct link I can give to all the creators. It goes to their respective accounts for
   the right brief for that week"; plan ~/.claude/plans/agency-brief-share-link.md). The agency app's "Copy link" (app.js
   agCreatorLink) gives https://lynxr.io/?lynx=<client key>, optionally &brief=<id>. A signed-in creator lands on their
   NEWEST brief from that client, in that client's section (openLynxCamp, plan creator-library-campaign-sections.md), or
   on the one brief named. THE LINK CARRIES NO ACCESS: what it opens comes from my_agency(), which lists only briefs
   delivered to this account and not unsent. A brief missing from that list is never asked for, and no sentence says
   whether it exists. It only opens a view (never writes, never spends), so unlike ?paste= it is honoured on any load.
   Signed out, it opens the sign-in card and survives the trip: a localStorage note (2 hours) covers Google and a
   confirmation opened in this browser; confirmRedirect() and the reset mail carry it to another browser. A QUERY, never
   a #fragment: Supabase hands the session back in the fragment. */
const LYNX_LINK_KEY = "lynxr_lynx_link";
const LYNX_LINK_TTL_MS = 2 * 60 * 60 * 1000;
const LYNX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let LYNX_LINK = null;        // { key, brief } while a link waits to be opened, else null
const LYNX_LINK_SAYS = {
  notYet: (name) => `${AGENCY_NAME} hasn't sent you a ${name} brief yet. It shows up here when they do.`,
  none: `This link opens briefs from ${AGENCY_NAME}. If they invited you, sign in with the email they invited.`,
  staff: "This link opens a brief in a creator's own account. To see it, open the agency side from your account menu.",
};
const LYNX_GATE_SAYS = {
  in: `Sign in to open your brief from ${AGENCY_NAME}.`,
  up: `Use the email ${AGENCY_NAME} invited. Your brief opens once you're in.`,
  sent: "Open the link in that email and your brief opens.",
  reset: "Set a new password and your brief opens.",
};

/** The link on this address, else the note a signed-out visit left (2 hours). Called once at load. */
function lynxLinkInit() {
  const q = new URLSearchParams(location.search);
  const key = lynxKey(String(q.get("lynx") || "").slice(0, 200));
  const raw = String(q.get("brief") || "");
  if (key && key.length <= 80) {
    LYNX_LINK = { key, brief: LYNX_UUID.test(raw) ? raw.toLowerCase() : "" };
    if (!loadSession()?.refresh_token) lynxLinkStash();
    return;
  }
  try {
    const s = JSON.parse(localStorage.getItem(LYNX_LINK_KEY) || "null");
    if (s && typeof s.key === "string" && s.key && lynxKey(s.key) === s.key && Date.now() - (s.at || 0) <= LYNX_LINK_TTL_MS) {
      LYNX_LINK = { key: s.key, brief: LYNX_UUID.test(String(s.brief || "")) ? String(s.brief).toLowerCase() : "" };
    } else if (s) localStorage.removeItem(LYNX_LINK_KEY);
  } catch { /* storage blocked: the address bar is all there is */ }
}
/** Keep the waiting link for the trip through Google or a confirmation mail opened in this browser. */
function lynxLinkStash() {
  if (!LYNX_LINK) return;
  try { localStorage.setItem(LYNX_LINK_KEY, JSON.stringify({ key: LYNX_LINK.key, brief: LYNX_LINK.brief, at: Date.now() })); } catch {}
}
/** Done with it: forget the note and take lynx= / brief= off the address bar (everything else, #fragment too, stays). */
function lynxLinkDone() {
  LYNX_LINK = null;
  try { localStorage.removeItem(LYNX_LINK_KEY); } catch {}
  const u = new URL(location.href);
  if (!u.searchParams.has("lynx") && !u.searchParams.has("brief")) return;
  u.searchParams.delete("lynx");
  u.searchParams.delete("brief");
  try { history.replaceState(history.state, "", u.pathname + u.search + u.hash); } catch {}
}
/** `href` with the waiting link on it: the confirmation and reset mails. */
function withLynxLink(href) {
  if (!LYNX_LINK) return href;
  const u = new URL(href);
  u.searchParams.set("lynx", LYNX_LINK.key);
  if (LYNX_LINK.brief) u.searchParams.set("brief", LYNX_LINK.brief);
  return u.href;
}
/** The client's name as this creator's invite spells it ("Cloey"), else as a brief of theirs does, else the key. */
function lynxLinkName(key) {
  const label = String(AGENCY?.campaign || "").split(/[,;]/)
    .map((s) => s.trim().replace(/\s+/g, " ").replace(/\s+campaign$/i, "")).find((s) => s && lynxKey(s) === key);
  if (label) return label;
  return (AGENCY?.briefs || []).find((b) => lynxKey(b.client_name) === key)?.client_name || key;
}
/** Where a link lands: that client's section, on that brief (creator-library-campaign-sections.md, contract C3).
    Without that plan's function this falls back to the brief page that exists today. */
function lynxLinkOpen(key, briefId) {
  if (typeof openLynxCamp === "function") openLynxCamp(key, briefId);
  else go({ kind: "lynxbrief", id: briefId });
}
/** Open the waiting link, once my_agency() and my_roles() have answered. Returns true when it navigated. An open invite
    keeps the link waiting for the Accept, which calls this again. Offline or not installed: kept for a reload. */
function lynxLinkLand() {
  const link = LYNX_LINK;
  if (!link) return false;
  if (AGENCY_STATE !== "ready" || !AGENCY) { lynxLinkStash(); return false; }
  const st = AGENCY.state;
  if (st === "invited") { go({ kind: "lynx" }); return true; }
  lynxLinkDone();                 // before any go(): a view that writes its own address wins
  if (st === "left") { go({ kind: "lynx" }); return true; }
  if (st !== "accepted") {
    go({ kind: "new" });
    say(MY_ROLES?.staff || MY_ROLES?.cm || MY_ROLES?.manager ? LYNX_LINK_SAYS.staff : LYNX_LINK_SAYS.none);
    return true;
  }
  const briefs = AGENCY.briefs || [];          // newest delivery first: my_agency() orders by sent_at desc
  const asked = (link.brief && briefs.find((b) => b.id === link.brief)) || null;
  const pick = asked || briefs.find((b) => lynxKey(b.client_name) === link.key) || null;
  if (!pick) { go({ kind: "lynx", note: LYNX_LINK_SAYS.notYet(lynxLinkName(link.key)) }); return true; }
  // No brief named (or not theirs): the client's newest, chosen by the section itself, so the address names only the client.
  lynxLinkOpen(lynxKey(pick.client_name), asked ? pick.id : null);
  return true;
}
/** From unlock(): land only if they are still on the waiting view; a press elsewhere meanwhile cancels the link. */
function lynxLinkLandOnUnlock() {
  if (!LYNX_LINK) return false;
  if (!VIEW._lynxWait) { lynxLinkDone(); return false; }
  return lynxLinkLand();
}
/** The sign-in card says why it opened. Built on first use, under #gate-tagline, because the HTML is not cache-stamped
    and could lag this file. Hidden in any mode without a line, or when no link waits. */
function paintGateLynxNote(mode) {
  /* The same line serves the waitlist (plan waitlist-referral-queue): "you don't need the waitlist" when it routed
     someone here, or "you're in" on a release link's create card. */
  const text = LYNX_LINK ? LYNX_GATE_SAYS[mode] || ""
    : mode === "up" && WAITLIST_ON ? GATE_UP_NOTE || (INVITED_EMAIL ? WL_INVITED_SAYS : "") : "";
  let el = document.getElementById("gate-lynx-note");
  if (!text) { if (el) el.hidden = true; return; }
  if (!el) {
    const tag = document.getElementById("gate-tagline");
    if (!tag) return;
    el = document.createElement("p");
    el.id = "gate-lynx-note";
    el.className = "gate-lynx-note";
    tag.insertAdjacentElement("afterend", el);
  }
  el.textContent = text;
  el.hidden = false;
}

/* WHO COUNTS AS PAYING. The same three the database calls entitled in
   entitlement_for() — including past_due, deliberately: the card failed, the
   provider is retrying, and taking the product away on day one of a failed
   renewal turns a card problem into a cancellation. If this list and that one
   ever disagree, the page lies about what the creator actually has. */
const PAID_STATUS = new Set(["active", "trialing", "past_due"]);
const planIsPaid = () => !!PLAN && PAID_STATUS.has(PLAN.status);
/** The plan row the creator is actually on, or null while they are on free. */
const planMine = () => (planIsPaid() && PLAN.plan_code ? PLAN.plans?.[PLAN.plan_code] || null : null);
/** A plan may be offered only when the ledger holds a price id for it.
    NEVER a hardcoded "coming soon": the day the owner sets max's price id in
    the SQL editor, this card grows a button with no edit here — and until
    then billing-checkout refuses the plan anyway, so the two agree. */
const planForSale = (code) => !!(BILLING_LIVE && PLAN?.plans?.[code]?.for_sale);

/** "21 october 2026". Never a bare ISO string: a renewal date is a promise. */
function planDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** The fair-use sentence for a plan row, from the row itself. */
function planFairUse(p) {
  if (!p || !p.granted) return "";
  const per = p.period_days > 0 ? ` in any rolling ${p.period_days} days` : " for the life of the account";
  return `${p.granted} scripts${per}${p.daily_max ? `, ${p.daily_max} in any 24 hours` : ""}`;
}

/** POST to the checkout function and follow the URL it returns. Deliberately
    `fetch`, not `sbFetch`: the path is /functions/v1/…, not /rest/v1/…, so
    sbFetch's REST base and PostgREST error handling do not apply. */
async function billingAction(action, plan, flow) {
  /* NO `apikey` HEADER — THAT WAS THE LIVE UPGRADE BUG (2026-09-21). This is a
     cross-origin call, so the browser preflights it, and the deployed function
     allowed only `authorization, content-type`. An extra `apikey` header made
     the preflight fail: the browser blocked the POST before it left the page,
     fetch threw, and every Upgrade click said "couldn't open checkout". The
     function runs with Verify JWT off and does its own auth from the bearer
     token, so the gateway needs no apikey. Keep this header list inside what
     the function's cors() allows. */
  const attempt = () => fetch(`${SB_URL}/functions/v1/billing-checkout`, {
    method: "POST",
    headers: { "content-type": "application/json",
               Authorization: `Bearer ${SB_TOKEN || SB_KEY}` },
    body: JSON.stringify({ action, plan, flow }),
  });
  let res = await attempt();
  // A Plan view left open past the token's hour gets a 401 on the first click.
  // Refresh once and retry, the same way sbFetch does.
  if (res.status === 401 && loadSession()?.refresh_token) {
    try {
      SB_REFRESHING = SB_REFRESHING
        || sbRefresh(loadSession().refresh_token).finally(() => { SB_REFRESHING = null; });
      await SB_REFRESHING;
      res = await attempt();
    } catch { /* fall through to the normal error */ }
  }
  if (!res.ok) throw new Error(`${res.status}`);
  const { url } = await res.json();
  if (!url) throw new Error("no url");
  location.href = url;
}

/* ---------- coming back from Stripe ----------
   billing-checkout sends a finished checkout to /?billing=done, an abandoned
   one to /?billing=cancelled, and the customer portal's "return" link to
   /?billing=portal. unlock() reads the flag once, wipes it
   off the address bar and opens this view; nothing else in the app looks at
   it, so a reload or a pasted link can never replay "payment received". */
let BILLING_RETURN = null;        // 'done' | 'cancelled' | 'portal' | null

/* THE ENTITLEMENT IS NOT INSTANT AND THE PAGE MUST NOT PRETEND IT IS. Stripe
   redirects the browser back the moment the payment succeeds; the plan becomes
   ours only when billing-webhook receives the event and writes the row. That
   is usually a second or two. So this asks again rather than telling a creator
   they are on pro before the ledger agrees — and it is BOUNDED, because an
   unbounded poll against a webhook that never arrives is a spinner with no
   end and no honest thing to say. */
const BILLING_POLL_MAX = 10;      // × 2s ≈ 20 seconds
let BILLING_POLLS = 0;
let BILLING_POLLING = false;
async function awaitEntitlement() {
  if (BILLING_POLLING) return;
  BILLING_POLLING = true;
  try {
    while (BILLING_POLLS < BILLING_POLL_MAX && !planIsPaid()) {
      BILLING_POLLS += 1;
      // Read BEFORE the wait: this is the state the page last painted, so any
      // change that lands during the wait — from here or anywhere — repaints.
      const was = planIsPaid();
      await new Promise((r) => setTimeout(r, 2000));
      await refreshPlan();
      await refreshAllowance();
      if (VIEW.kind !== "plan") continue;
      /* A REPAINT ONLY WHEN SOMETHING REALLY CHANGED. renderPane() replaces
         #pane-body wholesale, which drops focus and any in-flight transition;
         doing that every two seconds to change one sentence would be the
         repaint-on-a-timer mistake. The sentence updates in place, and both
         paths read billingReturnText() so they cannot drift apart. */
      if (planIsPaid() !== was) renderPane();
      else paintBillingReturn();
    }
    if (VIEW.kind === "plan") paintBillingReturn();
  } finally {
    BILLING_POLLING = false;
  }
}

/* BACK FROM THE BILLING PORTAL. A cancellation made there reaches us the
   same way a purchase does — Stripe sends customer.subscription.updated to
   billing-webhook, which writes cancel_at — so the page asks the ledger again
   rather than assuming nothing changed. Bounded like awaitEntitlement, but it
   cannot stop early: "nothing changed" and "the webhook hasn't landed yet"
   look identical from here. So it runs its few polls and repaints only when a
   fact the page shows actually moved. */
const PORTAL_POLL_MAX = 5;        // × 2s ≈ 10 seconds
let PORTAL_POLLS = 0;
let PORTAL_POLLING = false;
const planSig = () => (PLAN ? [PLAN.status, PLAN.plan_code, PLAN.cancel_at, PLAN.current_period_end].join("|") : "");
async function awaitPortalChanges() {
  if (PORTAL_POLLING || PORTAL_POLLS >= PORTAL_POLL_MAX) return;
  PORTAL_POLLING = true;
  try {
    while (PORTAL_POLLS < PORTAL_POLL_MAX) {
      PORTAL_POLLS += 1;
      const was = planSig();
      await new Promise((r) => setTimeout(r, 2000));
      await refreshPlan();
      await refreshAllowance();
      if (VIEW.kind !== "plan") continue;
      if (planSig() !== was) renderPane();
      else paintBillingReturn();
    }
    if (VIEW.kind === "plan") paintBillingReturn();
  } finally {
    PORTAL_POLLING = false;
  }
}

/** The one source of the banner's words — used by the render AND by the
    in-place update above, so the two can never say different things. */
function billingReturnText() {
  if (BILLING_RETURN === "cancelled") {
    return "Checkout cancelled. Nothing was charged and nothing about your account changed.";
  }
  if (BILLING_RETURN === "portal") {
    if (planIsPaid() && PLAN.cancel_at) {
      const lbl = PLAN.plans?.[PLAN.plan_code]?.label || PLAN.plan_code;
      return `Back from billing. ${lbl} is set to end on ${planDate(PLAN.cancel_at)} — you keep it until then.`;
    }
    if (PLAN_STATE === "ok" && !planIsPaid()) {
      return "Back from billing. Your plan has ended. If your cancel qualified for the 48-hour refund, that payment is being refunded to the card you paid with — Stripe's email confirms it.";
    }
    if (PORTAL_POLLS >= PORTAL_POLL_MAX) {
      return "Back from billing. This is your plan as Stripe last reported it — if a cancellation you just made isn't showing, reload in a minute.";
    }
    return "Back from billing. If you cancelled there, it can take a few seconds to show here — this page checks by itself.";
  }
  if (BILLING_RETURN !== "done") return "";
  if (planIsPaid()) {
    return `Payment went through — you're on ${PLAN.plans?.[PLAN.plan_code]?.label || PLAN.plan_code}. Thank you.`;
  }
  if (BILLING_POLLS >= BILLING_POLL_MAX) {
    return "Payment went through, but it hasn't reached your account yet. Reload in a minute; if it's still not here, email hello@lynxr.io and we'll fix it by hand.";
  }
  return "Payment went through. We're waiting for Stripe to confirm it — this page updates itself the moment it lands.";
}
function paintBillingReturn() {
  const el = document.getElementById("plan-return");
  if (el) el.textContent = billingReturnText();
}

/* THE BILLING SENTENCES, shared by the Plan view and the Subscription card in
   Settings so the refund wording exists once. It restates the terms' #refunds
   section: change both together. */
function billingLines(label) {
  return {
    manageLine: `To change your card or cancel, email <a href="mailto:hello@lynxr.io">hello@lynxr.io</a> — there's no self-serve billing page yet, so we make the change for you. Cancelling stops the next renewal and you keep your plan to the end of the period you've already paid for. From 23 October 2026, if you cancel within 48 hours of a payment, and you've written fewer than 10 scripts since, that payment is refunded and pro ends straight away. That refund is once per account.`,
    portalLine: PLAN?.cancel_at
      ? `Changed your mind? Renew from Manage billing any time before <strong>${planDate(PLAN.cancel_at)}</strong>. Your receipts and card are there too.`
      : `Cancelling stops the next renewal &mdash; you keep ${escapeHtml(label)} to the end of the period you've already paid for, and nothing you've written is deleted. From 23 October 2026, if you cancel within 48 hours of a payment, and you've written fewer than 10 scripts since, that payment is refunded and pro ends straight away. That refund is once per account. Your card and receipts are under Manage billing.`,
    mocLine: `Stripe is the merchant of record: it takes the payment, adds any tax at checkout, and processes any refund.`,
  };
}

/* WHAT A CREATOR SEES ABOUT THEIR PLAN — a three-option picker, not a wall.
   Follows renderYou's shape (burger + .pane-title + .pane-sub in the head,
   islands in the body) and reuses .quota-bar from the rail so the meter here
   and the meter there can never drift.

   THE ORDER IS DELIBERATE: where you stand first, what you could move to
   second. A creator opens this page to answer "why won't it send" at least as
   often as "what does it cost", and the answer to the first is the band at the
   top. */
function renderPlan(head, body) {
  head.innerHTML = `
    ${paneBarHtml("Plan")}
    ${pageH1("Plan")}`;
  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });

  /* THE NUMBERS COME FROM THE LEDGER, NEVER FROM THE CONSTANT. scriptGrant()
     is my_allowance()'s `granted` once it has answered and SCRIPT_CAP only
     before that — so an account whose limit was raised by hand reads its own
     number here rather than 3, and a subscriber reads their plan's. */
  const grant = scriptGrant();
  const room = Math.max(0, scriptRoom());
  // The window's count, not grant - room: room also answers to the 24-hour
  // ceiling, and a pro creator stopped for the day has not used all 150.
  const used = ALLOWANCE ? Math.min(ALLOWANCE.used, grant) : Math.max(0, grant - room);
  const left = Math.max(0, grant - used);   // the window's; `room` also answers to the day
  const spent = room <= 0;
  const period = scriptPeriod();
  const rolling = period > 0;
  const dailyHit = !!ALLOWANCE && ALLOWANCE.dailyMax > 0 && ALLOWANCE.used24h >= ALLOWANCE.dailyMax;
  const when = unlockWhen(ALLOWANCE?.nextRoomAt);

  // First visit: ask the ledger for the plan rows, then repaint if the creator
  // is still on this view. Never block the render on it — the state band above
  // is already correct and comes from my_allowance().
  if (PLAN_STATE === "idle") refreshPlan().then(() => { if (VIEW.kind === "plan") renderPane(); });
  if (BILLING_RETURN === "done" && !planIsPaid()) awaitEntitlement();
  if (BILLING_RETURN === "portal") awaitPortalChanges();

  const paid = planIsPaid();
  const mine = planMine();
  const code = paid ? PLAN.plan_code : "free";
  const label = paid ? (mine?.label || PLAN.plan_code) : "free";
  const pro = PLAN?.plans?.pro || null;
  const max = PLAN?.plans?.max || null;
  /* "coming soon" is a claim about the ledger, so it is only made once the
     ledger has answered: max's row is present AND says it is not for sale.
     With my_plan() unanswered or failing, the card makes no claim either way —
     and has no button either, because planForSale() is false without a row. */
  const maxSoon = !!max && !max.for_sale;
  /* Manage billing needs a paid state, the portal switch, and a Stripe
     customer on the row — the function refuses an account without one. */
  const canManage = paid && portalOn() && !!PLAN.has_customer;
  /* Cancel sits beside Manage billing while the plan still renews. Once it's
     ending there is nothing to cancel — Manage billing is where to renew. */
  const canCancel = canManage && !PLAN.cancel_at;

  /* THE STATUS WORD IS OURS, THE STATUS IS THEIRS. Stripe's vocabulary
     ('past_due') is not a sentence a person should be shown. */
  const statusWord = { active: "active", trialing: "on trial", past_due: "payment failed" };
  // Stripe keeps a cancelled subscription 'active' until cancel_at. A pill
  // saying "active" beside a line saying "Cancelled" reads as a contradiction.
  const statusShown = paid && PLAN.cancel_at ? "ending" : (paid ? statusWord[PLAN.status] || PLAN.status : "");
  /* What the paid band adds under the meter. Each line is a fact from
     lynxr_billing, and each is omitted when the field behind it is null —
     there is no "renews soon" for a date we do not have. */
  const paidNotes = [];
  if (paid) {
    if (PLAN.cancel_at) {
      paidNotes.push(`Cancelled. ${escapeHtml(label)} runs to <strong>${planDate(PLAN.cancel_at)}</strong>, then this account goes back to free. Nothing you've written is deleted.`);
    } else if (PLAN.status === "trialing" && PLAN.current_period_end) {
      paidNotes.push(`Your trial runs to <strong>${planDate(PLAN.current_period_end)}</strong>. The first payment is taken then.`);
    } else if (PLAN.status === "active" && PLAN.current_period_end) {
      // Active only: a past_due period end is the date a renewal already
      // FAILED on, and calling that "renews" would be a promise we can't keep.
      paidNotes.push(`Renews <strong>${planDate(PLAN.current_period_end)}</strong>.`);
    }
    if (PLAN.status === "past_due") {
      paidNotes.push(`Your last payment didn't go through. Stripe is retrying it, and nothing here changes while it does.${canManage ? " To use a different card, open Manage billing below." : ""}`);
    }
  }

  /* WHERE BILLING IS MANAGED. With canManage, the band gets a Manage billing
     button: billing-checkout's `portal` action mints a Stripe customer-portal
     URL for the caller's OWN customer (the id comes from lynxr_billing, never
     from this page), and the creator cancels, changes card or downloads
     receipts there. Otherwise — PORTAL_LIVE off, or a paid row with no customer
     id, which only a hand-edited row can produce — it stays a sentence pointing
     at hello@lynxr.io. Flipping PORTAL_LIVE back to false restores that
     sentence with no other edit. */
  const { manageLine, portalLine, mocLine } = billingLines(label);

  /* THE THREE OPTIONS ARE THE LANDING'S #pricing CARDS (owner, 2026-09-21:
     "make the options way better" — pointing at those). Same markup shape and
     the same .lp-plan* classes, so ONE block of rules in app.css draws both
     and the two cannot drift apart; only the surface (the app's --gl-* island)
     and the grid breakpoint are the app's own.

     The CTA slot adapts to someone signed in: the plan you are on says so in
     that slot (not a button — there is nothing to do), a plan you can buy gets
     the real button, and anything else is the landing's dashed "not on sale"
     pill or a plain line. Every number is still from my_plan(). */
  const tick = `<svg class="lp-plan-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  const off = (text, plain) => `<p class="lp-plan-off${plain ? " plain" : ""}">${text}</p>`;
  const cardCta = (planCode, buyLabel, notForSale) => {
    if (code === planCode) return `<p class="lp-plan-cta lp-plan-here">${tick}Your plan</p>`;
    // Already paying: checkout refuses a second subscription (already_subscribed),
    // so a paid account never sees a buy button for another plan.
    if (planCode === "free") return off("Where you land if you cancel", true);
    if (paid && planCode === "pro") return off("Included in max", true);
    if (paid && planCode === "max" && !maxSoon) return off("To move up, email hello@lynxr.io", true);
    if (planForSale(planCode)) return `<button type="button" class="btn lp-plan-cta plan-buy" data-plan="${planCode}">${buyLabel}</button>`;
    if (PLAN_STATE === "loading" || PLAN_STATE === "idle") return off("Checking what's available…");
    if (PLAN_STATE === "error") return off("Couldn't load plans. Reload to try again.");
    return off(notForSale);
  };
  // Static poses: free = idle, pro = done, max = hyped (HANDOFF item 7). The
  // hop loops are switched off in app.css — three bouncing faces on a price
  // page is decoration, not information.
  const face = (mood) => (typeof lynxrAvatar === "function" ? lynxrAvatar(mood, "lp-plan-av") : "");
  const cardClass = (planCode, extra) => `lp-plan${extra}${code === planCode ? " lp-plan-mine" : ""}`;

  /* WHAT PRO WOULD CHANGE FOR THIS ACCOUNT. The one line the landing cannot
     say: your number now against pro's, both read from the ledger. Free only,
     and only once pro's row has answered. */
  const gain = code === "free" && pro && pro.granted && pro.period_days > 0
    ? `<p class="lp-plan-gain">${spent
        ? `You've used all ${grant}.`
        : rolling
          ? `You get <strong>${grant}</strong> every ${period} days now.`
          : `You have <strong>${left}</strong> left, and they don't refill.`}
        Pro gives you <strong>${pro.granted}</strong> every ${pro.period_days} days.</p>`
    : "";
  // my_plan() does not return the free row, so a paid account reads free's
  // numbers from the constants below, which match lynxr_billing_plans 'free'.
  const freeGrant = code === "free" ? grant : (PLAN?.plans?.free?.granted || SCRIPT_CAP);
  const freePeriod = code === "free" ? period : (PLAN?.plans?.free?.period_days ?? SCRIPT_PERIOD_DAYS);

  body.innerHTML = `
    ${BILLING_RETURN ? `<div class="section plan-return-wrap"><p class="plan-return${BILLING_RETURN !== "done" ? " quiet" : ""}" id="plan-return" role="status" aria-live="polite">${escapeHtml(billingReturnText())}</p></div>` : ""}

    ${/* WHERE YOU STAND. The same .plan-now box and the same .quota-bar the
          rail draws, on free and on pro alike — one meter, one truth. */""}
    <div class="section">
      <div class="plan-now${spent ? " spent" : ""}">
        <div class="plan-now-head">
          <span class="plan-badge">${escapeHtml(label)}</span>
          ${paid ? `<span class="plan-status s-${PLAN.status}">${statusShown}</span>` : ""}
          <span class="plan-count">${used}/${grant} scripts used</span>
        </div>
        <span class="quota-bar" aria-hidden="true"><i id="plan-fill"></i></span>
        <p class="plan-line">${spent
          ? (dailyHit
              ? `That's ${ALLOWANCE.dailyMax} in the last 24 hours — the most your plan writes in a day. There's room again ${when ? `on ${escapeHtml(when)}` : "within 24 hours"}. Nothing you've written is gone.`
              : rolling
              ? (when
                  ? `${code === "free" ? "Your next free script unlocks" : "There's room again"} on ${escapeHtml(when)}. Nothing you've written is gone.`
                  : "Nothing you've written is gone — the window rolls, so room reopens as older scripts age out.")
              : "You've used all of them. Nothing you've written is gone — your scripts and companies stay exactly as they are.")
          : (rolling
              ? `${left} left. It's ${grant} per ${period} days — the window rolls, so room comes back as older scripts age out.`
              : `${left} left. They don't refill — it's ${grant} for the life of the account.`)}</p>
        ${paidNotes.length ? `<ul class="plan-meta">${paidNotes.map((n) => `<li>${n}</li>`).join("")}</ul>` : ""}
        ${paid ? (canManage
          ? `<div class="plan-manage">
               <div class="plan-manage-btns">
                 <button type="button" class="ghost plan-portal" id="plan-portal">Manage billing</button>
                 ${canCancel ? `<button type="button" class="ghost plan-cancel" id="plan-cancel">Cancel subscription</button>` : ""}
               </div>
               <p class="bp-msg" id="plan-portal-msg" role="status" aria-live="polite"></p>
               <p class="plan-manage-line">${portalLine}</p>
               <p class="plan-manage-line">${mocLine}</p>
             </div>`
          : `<p class="plan-manage">${manageLine}<br>${mocLine}</p>`) : ""}
      </div>
    </div>

    ${/* Not .section elements: the pane's island rule would box the row as one
          card, and the point of the row is that the three are comparable at a
          glance. A list, like the landing's, because it is one. */""}
    <ul class="lp-plans" aria-label="Plans">
      <li class="${cardClass("free", "")}">
        <div class="lp-plan-head">${face("idle")}<h2 class="lp-plan-name">free</h2></div>
        <p class="lp-plan-price"><strong>$0</strong></p>
        <p class="lp-plan-tax">No card needed</p>
        <ul class="lp-plan-list">
          ${freePeriod > 0
            ? `<li>${freeGrant} scripts in any ${freePeriod} days</li>`
            : `<li>${freeGrant} scripts for the life of the account</li>`}
          <li>Post tracking &mdash; lynxr follows every video on the TikTok and Instagram accounts you link</li>
          <li>Basic coaching tips <span class="plan-dim">Coming soon</span></li>
        </ul>
        ${cardCta("free", "", "")}
      </li>

      ${/* $24.99 must PAINT as $24.99. The tax line is not a disclaimer, it is
            the difference between the number here and the number charged. */""}
      <li class="${cardClass("pro", " lp-plan-pro")}">
        <div class="lp-plan-head">${face("done")}<h2 class="lp-plan-name">lynxr pro</h2></div>
        <p class="lp-plan-price"><strong>$24.99</strong> <span class="lp-plan-per">a month</span></p>
        <p class="lp-plan-tax">Plus tax where applicable</p>
        <ul class="lp-plan-list">
          ${pro && pro.granted
            ? `<li>${planFairUse(pro)}
                 <span class="plan-dim">The ${pro.period_days} days roll continuously; they don't reset on your billing date</span></li>`
            : `<li>A set number of scripts in any rolling 30 days
                 <span class="plan-dim">The number shows here once your plan loads</span></li>`}
          <li>Stop renewing any time; you keep pro to the end of the period you've paid for</li>
          <li>Post tracking of the TikTok and Instagram accounts you link</li>
          <li>Advanced coaching tips <span class="plan-dim">Coming soon</span></li>
        </ul>
        ${gain}
        ${cardCta("pro", "Upgrade to pro", "Not open for checkout right now")}
      </li>

      ${/* MAX: ANNOUNCED, NOT SOLD. The coach it is sold on does not exist yet (post tracking is live on every plan),
            and lynxr_billing_plans holds no price id for it — so asking to buy
            it is refused by the edge function itself, not merely hidden in
            this markup. planForSale('max') flips the day the owner sets that
            price id, and the button appears with no edit here. */""}
      <li class="${cardClass("max", maxSoon ? " lp-plan-soon" : "")}">
        <div class="lp-plan-head">${face("hyped")}<h2 class="lp-plan-name">lynxr max ${maxSoon && code !== "max" ? `<span class="lp-plan-chip">coming soon</span>` : ""}</h2></div>
        <p class="lp-plan-price"><strong>$74.99</strong> <span class="lp-plan-per">a month</span></p>
        <p class="lp-plan-tax">Plus tax where applicable</p>
        <ul class="lp-plan-list">
          <li>Everything in pro, with a higher ceiling${max && max.granted ? `: ${planFairUse(max)}` : ""}</li>
          <li>Full coaching and advice &mdash; a coach that reads your tracked numbers back and says what to make next
            <span class="plan-dim">Coming soon</span></li>
        </ul>
        ${cardCta("max", "Upgrade to max", "Not on sale yet")}
      </li>
    </ul>

    <div class="section plan-foot">
      <p class="plan-msg" id="plan-msg" role="status" aria-live="polite"></p>
      ${paid ? "" : `<p class="plan-foot-line">${mocLine}</p>`}
      ${BILLING_LIVE ? "" : `<p class="plan-soon">Checkout isn't open yet &mdash; lynxr is still in early access.
             When it opens you'll be able to upgrade from this page.</p>`}
      ${/* Separated by .x-sep, the same middot Settings' own .me-links row
             uses — without it the three run together as one string. All three
             open in a new tab: the delegated modal handler at the top of this
             file is scoped to /privacy/ only and does not cover these. */""}
      <span class="me-links">
        <a href="/pricing/" target="_blank" rel="noopener">pricing</a>
        <span class="x-sep">&middot;</span>
        <a href="/terms/#refunds" target="_blank" rel="noopener">refunds</a>
        <span class="x-sep">&middot;</span>
        <a href="/terms/" target="_blank" rel="noopener">terms</a>
      </span>
    </div>`;

  // CSSOM, never a style attribute: style-src 'self' drops inline styles and
  // this exact mistake once shipped bar charts that painted as nothing.
  const fill = document.getElementById("plan-fill");
  if (fill) fill.style.width = `${grant > 0 ? (used / grant) * 100 : 100}%`;

  body.querySelectorAll(".plan-buy").forEach((up) => {
    up.addEventListener("click", async () => {
      // Disabled for the whole round trip: a double-click must never open two
      // Stripe Checkout sessions.
      up.disabled = true;
      const was = up.textContent;
      up.textContent = "Opening checkout…";
      try {
        await billingAction("checkout", up.dataset.plan);
      } catch {
        flashMsg("plan-msg", "Couldn't open checkout. Try again, or use Feedback.", "bad");
        up.disabled = false;
        up.textContent = was;
      }
    });
  });

  wireBillingButtons("plan-portal", "plan-cancel", "plan-portal-msg");
}

/* Manage billing and Cancel subscription, wired the same way wherever they
   appear: the Plan view and the Subscription card in Settings. */
function wireBillingButtons(portalId, cancelId, msgId) {
  const portalBtn = document.getElementById(portalId);
  if (portalBtn) portalBtn.addEventListener("click", async () => {
    // Disabled for the round trip, like the buy buttons: a double-click must
    // never mint two portal sessions.
    portalBtn.disabled = true;
    const was = portalBtn.textContent;
    portalBtn.textContent = "Opening billing…";
    try {
      await billingAction("portal");
    } catch {
      flashMsg(msgId, "Couldn't open billing. Try again, or email hello@lynxr.io and we'll make the change for you.", "bad");
      portalBtn.disabled = false;
      portalBtn.textContent = was;
    }
  });

  /* THE CANCEL BUTTON opens Stripe's own "confirm cancellation" page for this
     subscription (billing-checkout: action portal, flow cancel), and Stripe
     sends the browser back to /?billing=portal when it's done — where the
     portal return banner and ledger re-poll already take over. No armed second
     click here: nothing is cancelled until the creator confirms on Stripe. */
  const cancelBtn = document.getElementById(cancelId);
  if (cancelBtn) cancelBtn.addEventListener("click", async () => {
    cancelBtn.disabled = true;
    const was = cancelBtn.textContent;
    cancelBtn.textContent = "Opening…";
    try {
      await billingAction("portal", undefined, "cancel");
    } catch (ex) {
      // 409 nothing_to_cancel: the ledger already says it's ending (a cancel
      // made elsewhere that this page hasn't re-read yet).
      flashMsg(msgId, String(ex?.message) === "409"
        ? "Your plan is already set to end. Reload to see the date."
        : "Couldn't open the cancel page. Try again, or email hello@lynxr.io and we'll cancel it for you.", "bad");
      cancelBtn.disabled = false;
      cancelBtn.textContent = was;
    }
  });
}

/* SUBSCRIPTION IN SETTINGS (owner, 2026-10-11: "allow people to go in the
   settings and then cancel the subscription"). The Plan view's billing band cut
   down to what someone opens Settings for: what they're on, when it renews or
   ends, and the same Manage billing / Cancel subscription buttons, which open
   Stripe's own pages. Hidden on free: there is nothing to cancel. Painted
   rather than rendered with the form, because my_plan() can answer after
   Settings is up, and re-rendering the pane then would wipe what's been typed. */
function paintSubCard() {
  const card = document.getElementById("sub-card");
  if (!card) return;
  if (PLAN_STATE === "idle" || PLAN_STATE === "loading") { refreshPlan().then(paintSubCard); return; }
  if (!planIsPaid()) { card.hidden = true; card.innerHTML = ""; return; }
  const label = planMine()?.label || PLAN.plan_code;
  const canManage = portalOn() && !!PLAN.has_customer;
  const canCancel = canManage && !PLAN.cancel_at;
  const { manageLine, portalLine } = billingLines(label);
  const status = PLAN.cancel_at
    ? `Cancelled. ${escapeHtml(label)} runs to <strong>${planDate(PLAN.cancel_at)}</strong>, then this account goes back to free. Nothing you've written is deleted.`
    : PLAN.status === "past_due"
      ? `Your last payment didn't go through. Stripe is retrying it.${canManage ? " To use a different card, open Manage billing." : ""}`
      : PLAN.status === "trialing" && PLAN.current_period_end
        ? `Your ${escapeHtml(label)} trial runs to <strong>${planDate(PLAN.current_period_end)}</strong>. The first payment is taken then.`
        : PLAN.current_period_end
          ? `You're on ${escapeHtml(label)}. It renews <strong>${planDate(PLAN.current_period_end)}</strong>.`
          : `You're on ${escapeHtml(label)}.`;
  card.innerHTML = `
    <h2 class="me-card-h">Subscription</h2>
    <p class="note">${status}</p>
    ${canManage
      ? `<div class="plan-manage">
           <div class="plan-manage-btns">
             <button type="button" class="ghost plan-portal" id="me-portal">Manage billing</button>
             ${canCancel ? `<button type="button" class="ghost plan-cancel" id="me-cancel">Cancel subscription</button>` : ""}
           </div>
           <p class="bp-msg" id="me-portal-msg" role="status" aria-live="polite"></p>
           <p class="plan-manage-line">${portalLine}</p>
         </div>`
      : `<p class="plan-manage">${manageLine}</p>`}`;
  card.hidden = false;
  wireBillingButtons("me-portal", "me-cancel", "me-portal-msg");
}

function renderYou(head, body) {
  head.innerHTML = `
    ${paneBarHtml("Settings")}
    ${pageH1("Settings")}`;
  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });

  /* APP GLASS PASS, 2026-09-15. The one long form became a few glass cards
     with friendly titles (you / your content / notifications / deleted
     scripts / account). Markup only: every id, and so every handler below,
     is unchanged, and the one Save still reads all of the fields. */
  body.innerHTML = `
    ${/* "Finish setup": filled by paintSetupDue() while any applicable setup step is unanswered. First, so it is seen. */""}
    <div class="section me-card setup-due-card" id="setup-due-card" hidden></div>
    <div class="section me-card">
      <h2 class="me-card-h">You</h2>
      <div class="ce-grid">
        <label class="ce-field"><span class="lbl">Your name</span>
          <input type="text" id="me-name" value="${escapeHtml(ME.name || "")}" placeholder="e.g. Sarah"></label>
        <label class="ce-field"><span class="lbl">Your niches (comma-separated)</span>
          <input type="text" id="me-niches" value="${escapeHtml((ME.niches || []).join(", "))}"
            placeholder="e.g. EMT education, study, fitness"></label>
      </div>
    </div>
    <div class="section me-card">
      <h2 class="me-card-h">Your content</h2>
      <div class="ce-grid">
        ${/* THE ANSWER TO "the ai made things up about me". A script may only
              claim a job, a qualification or a timespan that it was given, and
              this pair is where it is given — the questions asked during the
              wait write to these same two fields, so whichever way a creator
              fills them in they end up in one place they can edit. */""}
        <label class="ce-field ce-wide"><span class="lbl">True about you</span>
          <input type="text" id="me-about" value="${escapeHtml(ME.about || "")}"
            placeholder="e.g. esthetician, three years behind the chair">
          <span class="ce-hint">A script can only claim what you put here. Left
            empty, it leaves you a blank to fill in rather than inventing one.</span></label>
        <label class="ce-field ce-wide"><span class="lbl">Never say</span>
          <input type="text" id="me-never" value="${escapeHtml(ME.never || "")}"
            placeholder="e.g. never call myself an expert">
          <span class="ce-hint">Claims you won't make, words that aren't yours.</span></label>
      </div>
    </div>
    <div class="section me-card">
      <h2 class="me-card-h">Notifications</h2>
      <div class="ce-grid">
        ${/* The one setting that takes effect before you press Save — see the
              change listener below for why that is deliberate rather than an
              inconsistency. */""}
        <label class="ce-field"><span class="lbl">Appearance</span>
          <select id="me-theme">
            <option value="dark"${currentTheme() === "light" ? "" : " selected"}>Dark — the default</option>
            <option value="light"${currentTheme() === "light" ? " selected" : ""}>Light</option>
          </select></label>
        ${/* No "best email" field: the address is already collected at sign-in,
              and asking again produced a second address to keep in step with
              the first for no benefit. `contactEmail` stays in the record —
              anyone who set one keeps it, and the feedback form still prefers
              it — there is just no longer a way to set a new one. */""}
        <label class="ce-field"><span class="lbl">Can we email you about lynxr?</span>
          <select id="me-optin">
            <option value="no"${ME.emailOptIn ? "" : " selected"}>No — account emails only</option>
            <option value="yes"${ME.emailOptIn ? " selected" : ""}>Yes — updates and questions are fine</option>
          </select></label>
      </div>
    </div>
    <div class="me-save-row">
      <button type="button" class="btn" id="me-save">Save</button>
      <p class="bp-msg" id="me-msg" role="status" aria-live="polite"></p>
    </div>

    ${/* Goal, the profiles lynxr verifies, and the creators you look up to. Filled by paintProfiles(). */""}
    <div class="section me-card" id="prof-card" hidden></div>

    ${/* Connected accounts (plan lynxr-social-insights.md): connect an Instagram or TikTok account so lynxr can read how long people watch. The wording is a promise: privacy/ and data-deletion/ both say "settings → connected accounts → disconnect". A card of its own, not a row in the one above. Filled by paintInsightsCard(). */""}
    <div class="section me-card" id="insights-card" hidden></div>

    ${/* The showcase switch (plan lynxr-showcase.md). Filled by paintShowcaseCard(). */""}
    <div class="section me-card" id="showcase-card" hidden></div>

    <div class="section me-card">
      <h2 class="me-card-h">Deleted scripts <span class="pill">${(ME.trash || []).length}</span></h2>
      <div id="trash-list"></div>
    </div>

    ${/* Subscription: what the paid plan is, and Manage billing / Cancel subscription. Hidden on free. Filled by paintSubCard(). */""}
    <div class="section me-card" id="sub-card" hidden></div>

    <div class="section me-card">
      <h2 class="me-card-h">Account</h2>
      ${/* Which account you are signed into, ABOVE the buttons that act on it.
            It sat below them, which meant "sign out" and "delete account"
            appeared before the thing they would sign out of or delete — you
            read the action, then found out whose account it was. */""}
      ${SB_EMAIL ? `<p class="note me-who">${escapeHtml(SB_EMAIL)}</p>` : ""}
      ${TOUR_LIVE && !ONBOARD_V2_LIVE ? `<p class="note me-tour"><button type="button" class="linkish" id="replay-tour">Replay tour</button></p>` : ""}
      ${/* .me-actions opts this row out of the phone rule that makes action
            buttons grow to fill the row. That rule is right on a script card,
            where the buttons are the point and want big tap targets — here it
            stretched "delete account" to several times the width of "sign out",
            making the irreversible one the largest thing on the page. */""}
      <div class="bp-actions me-actions">
        ${/* Plain ghost, not .danger. Signing out is reversible — you log back
              in — so red was overstating it, and with a genuinely destructive
              Delete account sitting beside it, two red buttons made the one
              that cannot be undone no louder than the one that can. */""}
        <button type="button" class="ghost" id="signout">Sign out</button>
        <button type="button" class="ghost danger" id="account-del">Delete account</button>
        ${/* IN the button row, not on a line of its own below it — pushed to the
              far right and bottom-aligned, so it sits level with the buttons
              instead of floating in the gap underneath them.

              The gate links the policy too, but a creator who signed up months
              ago never sees the gate again, and this is the page they come to
              when they want to know what happens to their data.

              NOT .gate-fine — that class sets `border-bottom` on its links, and
              the phone rule adds padding plus a text underline for the tap
              target. Both drew, so every link had two lines under it: the
              underline against the text and the border at the bottom of the
              padding box. .me-links owns its style so only one can win.

              rel="noopener noreferrer" on the socials: they open in a new tab,
              and noreferrer keeps this app's unlisted URL out of the Referer
              header sent to tiktok and instagram. */""}
        <span class="me-links">
          <a href="https://www.instagram.com/lynxr.io/" target="_blank" rel="noopener noreferrer">instagram</a>
          <span class="x-sep">&middot;</span>
          <a href="https://www.tiktok.com/@lynxr.io" target="_blank" rel="noopener noreferrer">tiktok</a>
          <span class="x-sep">&middot;</span>
          <a href="/privacy/" target="_blank" rel="noopener">privacy policy</a>
        </span>
      </div>
      <p class="note" id="del-msg" role="status" aria-live="polite"></p>
      ${/* (.me-disclose lived here — the two-sentence inline notice about the
            shared format library surviving account deletion, and about the
            public relay that reads a title before the worker has. Removed at
            the owner's direction on 2026-08-19.

            IT WAS REDUNDANT, NOT UNDISCLOSED, and that is why removing it was
            safe: both facts are in privacy/index.html — the surviving library
            under "one thing survives, and we want to be straight about it",
            and the relay by name (allorigins.win, codetabs.com) including that
            it sees the pasted link and the IP. The "privacy policy" link in
            the .me-links row directly above opens that policy IN A MODAL via
            the delegated handler at the top of this file, so both facts are
            one click away from this exact screen. Do not weaken either passage
            in the policy: they are now the only place either is stated. */""}
    </div>

    <p class="you-foot">&copy;
      <span class="entity">lynxr LLC</span>
      2026</p>`;

  renderTrash();

  // Single click: signing out is reversible, so the two-click arm the repo
  // uses for real deletes would just be friction. It already sits behind a
  // page rather than in the rail, which is the protection that matters.
  document.getElementById("replay-tour")?.addEventListener("click", () => startTour(true));
  document.getElementById("signout").addEventListener("click", () => {
    clearSession();
    // The mirror goes with the session. A phone gets handed around, and the
    // next person to open this app should not find someone else's library
    // sitting in it before the gate has even been answered.
    clearLocalMe();
    editDraftsClear();
    location.reload();
  });

  /* Deleting the account. Two-click armed, like every other destructive action
     here — and unlike Sign out beside it, because this one cannot be undone.
     (No confirm(): browsers suppress a repeated dialog and it returns false
     instantly, which would silently turn "delete" into "do nothing".)

     The work happens in Postgres. delete_own_account() is SECURITY DEFINER and
     takes no arguments, so it can only ever delete auth.uid() — the caller. The
     account row goes, and lynxr_creators follows it via ON DELETE CASCADE, so
     the brands, library, scripts and trash go with it. Nothing is left behind
     for us to clean up by hand, which is what the privacy page promises. */
  armDelete(document.getElementById("account-del"), "Delete account", async () => {
    const btn = document.getElementById("account-del");
    btn.disabled = true;
    flashMsg("del-msg", "Deleting your account…");
    try {
      // sbFetch does not return a Response — it throws on !res.ok and otherwise
      // returns the parsed body, or null for the empty body PostgREST sends back
      // for a `returns void` function. A resolved await here IS the success
      // path; there is no .ok to read off it.
      await sbFetch("/rest/v1/rpc/delete_own_account", { method: "POST" });
      // The account is gone, so the session it belongs to is meaningless. Clear
      // it locally before reloading, or the app boots holding a token for a
      // user that no longer exists. The device mirror is the same story — a
      // deleted account must not leave its library cached on the phone.
      clearSession();
      clearLocalMe();
      editDraftsClear();
      location.reload();
    } catch (ex) {
      // PGRST202 is "function not found" — supabase/delete_account.sql has not
      // been run in this project. Name it precisely: everything else here looks
      // identical to a network failure from the browser, and "try again" would
      // be wrong advice for a deployment step that will never fix itself. Same
      // shape as signupError() / accountLoadError(): read the code off the
      // thrown error's message, which is where sbFetch puts it.
      const why = String(ex?.message || "");
      // active_subscription: deletion waits until Stripe confirms the plan
      // cannot renew or retry payment. Complimentary plans never block deletion.
      flashMsg("del-msg", /active_subscription/.test(why)
        ? "Manage billing to resolve any payment issue or cancel the plan; try again when Stripe shows no payment or renewal is pending."
        : /PGRST202/i.test(why)
        ? "Account deletion isn't switched on yet — email us and we'll do it by hand."
        : "That didn't go through. Try again, or email us.", "bad");
      btn.disabled = false;
    }
  });

  document.getElementById("me-save").addEventListener("click", () => {
    ME.name = document.getElementById("me-name").value.trim();
    ME.niches = document.getElementById("me-niches").value.split(",").map((x) => x.trim()).filter(Boolean);
    ME.emailOptIn = document.getElementById("me-optin").value === "yes";
    ME.about = document.getElementById("me-about").value.trim();
    ME.never = document.getElementById("me-never").value.trim();
    ME.theme = currentTheme();
    // Editing these by hand answers the questions too — otherwise the wait
    // card would go on asking for something already sitting in Settings.
    ME.askDone = [...new Set([...(ME.askDone || []),
      ...(ME.about ? ["about"] : []), ...(ME.never ? ["never"] : [])])];
    save({ now: true });
    flashMsg("me-msg", "Saved.", "good");
  });

  /* APPLIES ON CHANGE, NOT ON SAVE. Every other field in this pane waits for
     the button, and this one deliberately does not: a colour scheme you cannot
     see until you press Save is a preview you have to guess at, and a theme
     that reverts on reload because Save was never pressed is worse than one
     that never changed. The device copy is written here, which is the store
     that actually decides what paints. Save still runs — it is what puts the
     choice in the row so it reaches the creator's other devices. */
  document.getElementById("me-theme").addEventListener("change", (e) => {
    const t = applyTheme(e.currentTarget.value);
    ME.theme = t;
    save();
  });

  paintSetupDue();
  paintProfiles();
  paintShowcaseCard();
  paintInsightsCard();
  paintSubCard();
}

/** The trash list inside Settings. Restore puts a script back on its company;
 *  if that company is gone the script would have nowhere to live, so it is
 *  offered against the companies that still exist instead of failing. */
/** What a SCRIPT is called — in the Trash view and on the script cards alike.
    An adaptation carries its own copy of the title, taken when it was written,
    so one created before its caption loaded stored the old URL fallback — and
    both views rendered that copy directly.

    Resolved the way the Library does it: the live library entry first, because
    it may have hydrated since this script was thrown away; then the entry's own
    copy; then sourceLabel()'s platform wording. Matched on libraryId OR
    canonical URL, since a trash entry can outlive the library row it was made
    from and a sibling entry for the same video may still carry the caption. */
function entryLabel(a) { return videoTitle({ rec: a }); }

/** ONE DELETED SCRIPT AS A TILE — the same `<details class="bp-item">` the
 *  Library and the brand pages render, so every rule in the .script-grid block
 *  applies to it unchanged. It was a `<div class="bp-item trash-row">` toggling
 *  an `.open` CLASS until 2026-08-19; nothing in that block could reach it,
 *  because all forty-odd of those selectors are written against
 *  `<details>`/`<summary>` and `[open]`. Converting the markup was cheaper and
 *  safer than loosening the selectors — see the plan.
 *
 *  NOT built out of libraryItemHtml() or adaptationHtml(). A trash entry is an
 *  ADAPTATION record that can outlive the library row it was made from, and
 *  adaptationHtml's body is wired by wireAdaptationCards() against
 *  ME.adaptations — which a trashed record is not in, so Copy, Edit,
 *  Teleprompter and Try again would all be silently inert. Everything one
 *  level down IS shared: thumbHtml, statusChip, openOriginalHtml, entryLabel,
 *  agoLabel, coverUrl. */
function trashItemHtml(a) {
  const id = escapeHtml(a.id);
  const ad = a.adaptation || {};
  /* The frame, same as everywhere else. Deciding what to restore off eight
     near-identical instagram.com/p/… URLs meant reading permalinks; the
     thumbnail is how you actually recognise which video it was.
     Falls back to coverUrl() because a trash entry keeps its own copy of
     `source` — if that copy predates covers, a sibling of the same video
     still has one (coverUrl already searches the trash as well as the live
     list), and thumbHtml renders a placeholder when neither does. */
  const cover = (a.source || {}).cover
    || coverUrl({ libraryId: a.libraryId, canon: a.sourceUrl ? canonUrl(a.sourceUrl) : "" });
  const href = safeUrl(a.sourceUrl || "");
  const plat = platformLabel(a.sourceUrl || "");
  const when = agoLabel(a.deletedAt);
  const gone = !!a.brandId && !brandById(a.brandId);

  /* WHICH COMPANY, in the chip slot — the card's one prominent field.
     On a tile the cover and the title are the VIDEO, and one video scripted
     for three companies is three identical tiles; the company is the only
     thing that tells them apart, so it gets the chip rather than the status
     (a deleted script has no status worth a colour).

     Three faces. A record with no brandId is the video's own script and says
     so. A company that has since been deleted keeps its name, turns red, and
     carries the explanation in statusChip's `.st-full` — the same two-face
     mechanism that draws "ready" on a tile and "script ready" everywhere
     else, so the accessible name and the opened card both say the whole
     thing. Otherwise: the name. */
  const chip = !a.brandId
    ? statusChip("", "original script", "original")
    : gone
      ? statusChip("bad trash-brand", `${a.brandName || "its company"} — company deleted`,
                   a.brandName || "company deleted")
      : statusChip("trash-brand", a.brandName || "—", "");

  return `<details class="bp-item trash-card" data-adid="${id}">
    <summary>
      <span class="bp-caret" aria-hidden="true">▸</span>
      ${/* `stamp` INSTEAD of `dur`: see thumbHtml. A trash tile's bottom-right
            badge says when it was thrown away, which is the one fact a
            library tile does not have and the one this screen is scanned
            for. */""}
      ${thumbHtml(cover, entryLabel(a), a.sourceUrl, { tile: true, kind: plat, stamp: when })}
      <span class="bp-name">${escapeHtml(entryLabel(a))}</span>
      ${chip}
      ${/* No metaFactsHtml here, unlike a library tile: views is empty on
            nearly every record (see videoViews) and the length would be
            competing with the deleted stamp for a 116px row at 320px. */""}
      ${href ? openOriginalHtml(href, plat) : ""}
      ${/* THE TWO ACTIONS, INSIDE THE SUMMARY. Restore is the whole point of
            this screen, so it must not be behind a disclosure. Both controls
            stop the click reaching the summary — armDelete already does it
            for the bin, and the restore handler does it explicitly — so
            pressing one never also flips the card open. */""}
      <span class="trash-acts">
        <button type="button" class="ghost trash-restore" data-adid="${id}" aria-label="Restore" title="Restore">
          ${/* A bin with an arrow lifting out of it — "take this back out of the
                trash", rather than the generic undo curl, which reads as
                "revert an edit". Same 24-box and 1.8 stroke as the delete icon
                beside it, so the pair looks like a set. */""}
          <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
            ><path d="M12 9V2"/><path d="M9 5l3-3 3 3"/><path d="M4 11h16"/><path
              d="M6 11l1 9a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-9"/></svg>
          ${/* The word survives on the OPEN card, where the row is full width.
                A tile hides it and squares the button off — see .trash-acts in
                app.css. */""}
          <span class="trash-restore-txt">Restore</span>
        </button>
        ${/* Removes the script from YOUR trash only. The pasted video itself
              stays in lynxr_sources — that table is keyed by canonical URL and
              shared across every creator, so one person emptying their bin must
              never take a source row out from under the others. Same rule
              delete_account.sql already follows. */""}
        <button type="button" class="ghost danger icon-only trash-purge" data-adid="${id}"
          aria-label="Delete permanently" title="Delete permanently — the video stays in the shared library">
          <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
            ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
        </button>
      </span>
    </summary>
    ${/* THE BODY CARRIES INFORMATION, NOT A SECOND COPY OF THE BUTTONS. Two
          controls that do the same thing on one card is the trap the Library
          entry's own comment records — there it was two trash icons, and
          nobody could tell which took what. */""}
    <div class="bp-body">
      <p class="bp-hint">${when ? `Deleted ${escapeHtml(when)}` : "Deleted"}${
        a.brandId ? ` · written for ${escapeHtml(a.brandName || "a company")}` : ""}${
        gone ? " · that company has been deleted since, so Restore files this under your first one" : ""}</p>
      ${ad.hook ? `<p class="bp-hint trash-hook">“${escapeHtml(ad.hook)}”</p>` : ""}
    </div>
  </details>`;
}

function renderTrash() {
  const host = document.getElementById("trash-list");
  if (!host) return;
  const items = ME.trash || [];
  if (!items.length) {
    host.innerHTML = `<p class="bp-hint">Nothing deleted.</p>`;
    return;
  }
  // Same backfill the Library runs. Without it, Trash could only ever heal as a
  // side effect of visiting another view, and hydrate() now writes through to
  // ME.trash, so asking here is what makes these rows name themselves.
  hydrateStale();
  /* APP GLASS PASS, 2026-09-15: ROWS, NOT TILES ("the trash list becomes
     simple glass rows with a restore pill"). Dropping .script-grid takes the
     tile rules away and leaves the plain .bp-item row, which .trash-rows in
     the APP GLASS block at the end of app.css styles. The markup of each card,
     and every handler below, is unchanged. */
  host.innerHTML = `<div class="bp-list trash-rows">${items.map(trashItemHtml).join("")}</div>`;

  // The ↗ lives inside the <summary> and would otherwise open the video AND
  // flip the card open behind it.
  stopSummaryLinks(host);
  // Animate the card shut as well as open, same as every other disclosure here.
  wireDisclosureMotion(host);

  /* ONE OPEN AT A TIME. An open card takes `grid-column: 1 / -1`, so three at
     once cut the grid into stripes and everything the creator was comparing
     moves. Same shape as the Library's handler. Safe on `toggle` here — unlike
     an adaptation card, a trash card is never rendered already `open`, so the
     insertion-time toggle that <details open> fires cannot reach this. */
  const cards = [...host.querySelectorAll("details.trash-card")];
  cards.forEach((d) => d.addEventListener("toggle", () => {
    if (!d.open) return;
    cards.forEach((other) => { if (other !== d) other.open = false; });
  }));

  /* Permanent delete drops the entry from ME.trash and nothing else. It does
     NOT touch lynxr_sources: that row describes a public video, is keyed by
     canonical URL and is shared by every creator, so emptying one bin must not
     remove it for anyone else. Two-click armed, like every other destructive
     control here — armDelete already stops the click reaching the summary. */
  host.querySelectorAll(".trash-purge").forEach((btn) => armDelete(btn, "Delete permanently", () => {
    const i = (ME.trash || []).findIndex((x) => x.id === btn.dataset.adid);
    if (i < 0) return;
    ME.trash.splice(i, 1);
    save({ now: true });
    renderSide(); renderPane();
  }));

  host.querySelectorAll(".trash-restore").forEach((btn) => btn.addEventListener("click", (e) => {
    /* The button sits INSIDE the <summary> now, and a click that reaches the
       summary is the disclosure's activation behaviour — so without this,
       restoring would also flip the card open on its way out. The bin beside
       it gets the same treatment from inside armDelete, and the ↗ from
       stopSummaryLinks.
       preventDefault is the half that actually does it: the disclosure toggle
       is the click's DEFAULT ACTION, which stopPropagation does not touch.
       Measured 2026-08-23 — with stopPropagation alone the card flipped every
       time. stopPropagation stays, so the summary's own closing-animation
       handler never runs on a click that was not aimed at it. */
    e.stopPropagation();
    e.preventDefault();
    const i = (ME.trash || []).findIndex((x) => x.id === btn.dataset.adid);
    if (i < 0) return;
    const [a] = ME.trash.splice(i, 1);
    delete a.deletedAt;
    // Its company may have been deleted since. Rather than refuse, put it with
    // the first company that still exists and say so — the script is the
    // expensive part, and which folder it sits in is easy to change.
    if (!brandById(a.brandId) && (ME.brands || []).length) {
      a.brandId = ME.brands[0].id;
      a.brandName = ME.brands[0].name;
    }
    ME.adaptations.unshift(a);
    save({ now: true });
    renderSide(); renderPane();
    say(`Restored to ${a.brandName || "your scripts"}.`, "good");
  }));
}

function renderFeedback(head, body) {
  head.innerHTML = `
    ${paneBarHtml("Feedback")}
    ${pageH1("Feedback")}`;
  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });

  body.innerHTML = `
    <div class="section">
      <p class="lede"><strong>Send anything — especially the small stuff.</strong> Half a sentence
        is fine. The tiny annoyances are the ones we can't see from the inside.</p>
      <div class="ce-grid">
        <label class="ce-field"><span class="lbl">What kind of thing is it?</span>
          <select id="fb-kind">
            <option value="broken">Something is broken</option>
            <option value="rating">Generation rating</option>
            <option value="correction">User correction</option>
            <option value="idea">Something could be better</option>
            <option value="general">General feedback</option>
            <option value="billing">Billing issue</option>
            <option value="account">Account issue</option>
          </select></label>
        <label class="ce-field"><span class="lbl">Reply to you at</span>
          <input type="email" id="fb-email" value="${escapeHtml("")}"
            autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="optional"></label>
        <label class="ce-field ce-wide"><span class="lbl">What happened, or what would you want instead?</span>
          <textarea id="fb-msg" rows="5" maxlength="2000"
            placeholder="e.g. the script for my Reel came back with the wrong hook, or: I want to reorder the beats"></textarea></label>
      </div>
      <label>Generation rating (1–5, ratings only) <input id="fb-rating" type="number" min="1" max="5" value="3"></label>
      <p>Your message and optional reply address are sent to Lynxr support, linked to your signed-in account. Do not include passwords, card numbers, private media or confidential client information. Feedback is not automatically used for training.</p>
      <label><input type="checkbox" id="fb-consent"> I agree to send this feedback to Lynxr support.</label>
      <button type="button" class="btn" id="fb-send">Send it</button>
      <p class="bp-msg" id="fb-out" role="status" aria-live="polite"></p>
    </div>`;

  document.getElementById("fb-send").addEventListener("click", () => sendFeedback());
}

/** Replace the form with a real acknowledgement. Someone who took the time to
    write up a bug deserves more than a line of grey text that fades after five
    seconds — and if they cannot tell whether it sent, they will either send it
    twice or stop bothering. Both are worse than a panel they dismiss. */
function acknowledgeFeedback(row) {
  const body = document.getElementById("pane-body");
  if (!body) return;
  const broken = row.kind === "broken";
  body.innerHTML = `
    <div class="section">
      <div class="fb-thanks">
        <div class="fb-tick" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5.5 5.5L20 7"/></svg>
        </div>
        <h2 class="fb-thanks-h">Got it — thank you.</h2>
        <p class="fb-thanks-p">Your ${broken ? "bug report" : "suggestion"} has been received and
          will be reviewed by the team. We read every one of these, and they genuinely decide what
          gets built next.</p>
        ${row.email ? `<p class="fb-thanks-sub">If we need more detail we'll reply to
          <strong>${escapeHtml(row.email)}</strong>.</p>`
        : `<p class="fb-thanks-sub">You didn't leave an email, so we can't follow up on this one —
          include a reply address with your next report if you would like a response.</p>`}
        <div class="bp-actions">
          <button type="button" class="btn" id="fb-again">Send something else</button>
        </div>
      </div>
    </div>`;
  document.getElementById("fb-again").addEventListener("click", () => renderPane());
}

// Feedback stays in the owner-protected backend; no third-party mirror.
async function sendFeedback() {
  const btn = document.getElementById("fb-send");
  const msg = document.getElementById("fb-msg");
  if (!btn || btn.disabled || !msg) return;
  const ownerId = SB_UID;
  const text = (msg.value || "").trim();
  if (!text) { flashMsg("fb-out", "Write a line or two first.", "bad"); msg.focus(); return; }

  if (!document.getElementById("fb-consent")?.checked) { flashMsg("fb-out", "Confirm sending this feedback first.", "bad"); return; }
  if (document.getElementById("fb-kind").value === "rating" && ![1,2,3,4,5].includes(Number(document.getElementById("fb-rating").value))) { flashMsg("fb-out", "Choose a rating from 1 to 5.", "bad"); return; }
  const row = {
    id: btn.dataset.reportId || (btn.dataset.reportId = crypto.randomUUID()),
    creator_id: ownerId,
    email: (document.getElementById("fb-email")?.value || "").trim() || "",
    kind: document.getElementById("fb-kind").value === "broken" ? "broken" : "idea",
    message: JSON.stringify(LynxrProduct.feedbackEnvelope({consent:true,category:({broken:"bug",idea:"request",rating:"rating",correction:"correction",general:"general",billing:"billing",account:"account"})[document.getElementById("fb-kind").value],message:text.slice(0,2000),rating:Number(document.getElementById("fb-rating").value)})),
    page: "",
  };

  btn.disabled = true;
  try {
    assertCreatorOwner(ownerId);
    await sbFetch("/rest/v1/lynxr_feedback", { ownerId, method: "POST", body: JSON.stringify(row) });
    assertCreatorOwner(ownerId);
    if (document.getElementById("fb-send") !== btn) return;
    msg.value = "";
    acknowledgeFeedback(row);
  } catch (ex) {
    if (SB_UID !== ownerId || document.getElementById("fb-send") !== btn) return;
    flashMsg("fb-out", /PGRST205|schema cache/i.test(ex.message || "")
      ? "Couldn't send — the feedback table isn't set up yet (run supabase/schema.sql)."
      : "Couldn't send that — check your connection and try again.", "bad");
  } finally { btn.disabled = false; }
}

// ---------- Lynx Media Group: the agency roster section (plan:
// ~/.claude/plans/agency-send-brief-to-creators.md, steps 12-13) ----------
// Four states: not on the roster at all (nav-lynx stays hidden, this view is
// unreachable), invited, accepted, left. Follows renderPlan's head pattern
// exactly (creator.js:3657) — the #side-open toggle, a .pane-title with
// .bcard-title, and a .pane-sub.

/* THE INVITE POPUP (owner, 2026-09-23: "when they sign in or load up lynxr they get a popup,
   saying like hey you've been invited to the lynx media group cloey campaign").
   Built on first use, not written into index.html: the HTML isn't cache-stamped, so markup
   there could lag this file by a load. It rides on the send overlay's classes
   (.sendmodal / .sendbox*, which have their own names because .modal-card is declared twice
   in app.css and the agency app's version wins). The few rules of its own are in app.css's
   AGENCY ROSTER block. No style="" anywhere — the CSP drops it. */
let AGENCY_INVITE_SHOWN = false;   // once per page load — see openAgencyInvite()

function ensureAgencyInviteModal() {
  let modal = document.getElementById("lynx-invite-modal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.className = "modal sendmodal";
  modal.id = "lynx-invite-modal";
  modal.hidden = true;
  modal.innerHTML = `
    <div class="sendbox" role="dialog" aria-modal="true" aria-labelledby="lynx-invite-h">
      <div class="sendbox-head">
        <span class="sendbox-title lynx-invite-title">${AGENCY_MARK}${escapeHtml(AGENCY_NAME)}</span>
        <button type="button" class="ghost icon-only" id="lynx-invite-x" aria-label="Close">
          <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="sendbox-body">
        <p class="lynx-invite-h" id="lynx-invite-h"></p>
        <p class="bp-hint">Accept and the briefs they send you show up under Library, one row per brand.
          They never see your own scripts, library or plan, and agency scripts never count against your plan.</p>
        <p class="bp-msg" id="lynx-invite-msg" role="status" aria-live="polite"></p>
        <div class="sendbox-actions lynx-invite-actions">
          <button type="button" class="ghost" id="lynx-invite-later">Not now</button>
          <button type="button" class="btn" id="lynx-invite-accept">Accept</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(modal);
  // The backdrop, the X and "Not now" all dismiss it. A press on the card itself doesn't.
  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest?.("#lynx-invite-x, #lynx-invite-later")) closeAgencyInvite();
  });
  const accept = modal.querySelector("#lynx-invite-accept");
  accept.addEventListener("click", async () => {
    accept.disabled = true;
    const out = await runAgencyAccept();
    if (out === "accepted") {
      closeAgencyInvite();
      if (!lynxLinkLand()) go({ kind: "lynx" });   // a waiting brief link lands on its brief; else the section: their briefs, or "Waiting on briefs."
      return;
    }
    renderSide();
    flashMsg("lynx-invite-msg", AGENCY_ACCEPT_SAYS[out], "bad");
    if (out === "gone") {
      accept.remove();
      modal.querySelector("#lynx-invite-later").textContent = "Close";
      return;
    }
    accept.disabled = false;
  });
  return modal;
}

/** Called once the roster answer is back, from unlock() — so on sign-in AND on every page load
    with a stored session. ONCE PER PAGE LOAD, not per session: the owner asked for it "when they
    sign in or load up lynxr", so a reload shows it again, and "Not now" only closes it for this
    load. It never stacks on another open modal. The invite is never lost: #nav-lynx keeps its
    "1" and the section has its own Accept. */
function openAgencyInvite() {
  if (AGENCY_INVITE_SHOWN || AGENCY?.state !== "invited") return;
  if (document.body.classList.contains("modal-open")) return;
  AGENCY_INVITE_SHOWN = true;
  const modal = ensureAgencyInviteModal();
  modal.querySelector("#lynx-invite-h").innerHTML = agencyInviteLine();
  modal.hidden = false;
  document.body.classList.add("modal-open");
  modal.querySelector("#lynx-invite-accept")?.focus();
}

function closeAgencyInvite() {
  const modal = document.getElementById("lynx-invite-modal");
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.classList.remove("modal-open");
}
// Escape closes it too. The element is null-checked: this modal only exists once built.
document.addEventListener("keydown", (e) => {
  const m = document.getElementById("lynx-invite-modal");
  if (e.key === "Escape" && m && !m.hidden) closeAgencyInvite();
});

/* ---------- THE LINK WALL (plan ~/.claude/plans/lynxr-link-gate.md) ----------
   Roster creators with no profile see this before anything else, until they add a TikTok or Instagram username. ADDED
   releases it, not VERIFIED: a bio check can fail for good (Instagram stops at 10 tries, a private profile never resolves),
   and a wall over a requirement that can fail for good is a lockout. What it hands on to is the bio code, and the code is the
   step that makes lynxr able to see a post (the worker only reads a profile once verified_at is set), so closing the wall
   opens the setup stepper ON the code screen, and Home keeps a "put the code in your bio" card up until it works. Neither of
   those is a wall: the stepper closes, the card sits there, and hello@lynxr.io is a real link on all of it.
   Built on first use, not written into index.html (the HTML isn't cache-stamped, so markup there could lag this file by a
   load, and a creator who is not on the roster never has it in their page at all). Named linkwall, never "gate": #gate and
   friends are the sign-in screen. No style="" anywhere, the CSP drops it. Copy is in sentence case: app.css lowercases it. */
let LINKWALL_PRESSES = 0;      // close attempts since it opened, this page load; each one says a little more
let LINKWALL_RELEASED = false; // a username was added; never goes back to false within a page load (a wall, not a tripwire)
let LINKWALL_ADDED = [];       // what the form saved, in case the profiles re-read that follows it fails
let LINKWALL_TIMER = null;
let LINKWALL_CHEERED = false;  // the release celebration has played; once a page load, never on a repaint
let LINKWALL_CHEER_TIMER = null;
// ONE PLATFORM AT A TIME, Instagram then TikTok. There was a platform dropdown beside the field; the owner rejected it
// 2026-10-07 ("dont do the dropdown on the left, i hate that"). A step knows its own platform, so the select is gone.
// BOTH ARE MANDATORY (owner, 2026-10-07: "dont allow a i dont post on instagram, both are mandatory"). There is no
// skip and no "I don't post here": the wall releases only when both are linked. The cost is deliberate and known — a
// creator who genuinely posts on one platform has to reach hello@lynxr.io, which is why that link is always visible.
const LINKWALL_STEPS = ["instagram", "tiktok"];
const LINKWALL_NOTES = [
  "Link the account you post on and lynxr starts following what your videos do.",
  "You'll need to link both accounts to carry on.",
  `This is how ${AGENCY_NAME} sees what your videos did, and how lynxr learns what works for you. Nothing else reads it.`,
];
const LINKWALL_FOCUSABLE = 'button:not([disabled]), select, input, a[href]';

/** The platform this step is asking for, or null once both have been answered. */
function linkWallStep() {
  const have = new Set((Array.isArray(PROFILES) ? PROFILES : []).concat(LINKWALL_ADDED).map((p) => p.platform));
  return LINKWALL_STEPS.find((pl) => !have.has(pl)) || null;
}

const linkWallEl = () => document.getElementById("linkwall");
const linkWallIsOpen = () => { const m = linkWallEl(); return !!m && !m.hidden; };

/* THE RELEASE BURST (app.css ".lw-burst", keyframes lw-fly / lw-ring). Built once with the card and left hidden until
   both platforms are linked. Hand-rolled: no canvas, no confetti library, and the colours are the logo's own three
   stops rather than a rainbow, so it reads as lynxr and not as a plugin. Twelve shards alternating capsule (the X's
   arm, in miniature) and the four-point star the "hyped" face already wears, one per 30deg, each in its own ray group
   so CSS can hold the angle on the parent and animate a plain translateY on the child. The two rings borrow #lx-glass,
   the gradient avatar.js puts in the page, so the full peach->pink->violet sweep is in the moment somewhere.
   NO style="" anywhere: every angle, delay and distance is a class. */
const LINKWALL_BURST_COLORS = ["#ffb38a", "#ff7eb8", "#7b61ff"];
function linkWallBurstHtml() {
  // Both shapes are centred on (60,35) — 25 units above the burst's middle, i.e. just clear of the x's arms.
  const capsule = (c) => `<rect x="58" y="29" width="4" height="12" rx="2" fill="${c}"/>`;
  const star = (c) => `<path d="M60 30Q61 34 65 35Q61 36 60 40Q59 36 55 35Q59 34 60 30Z" fill="${c}"/>`;
  let rays = "";
  for (let i = 0; i < 12; i++) {
    const cls = ["lw-sh", `lw-d${i % 4}`].concat(i % 3 === 0 ? ["lw-far"] : []).join(" ");
    const shape = (i % 2 ? star : capsule)(LINKWALL_BURST_COLORS[i % 3]);
    rays += `<g class="lw-ray lw-r${i}"><g class="${cls}">${shape}</g></g>`;
  }
  // NOT the hidden attribute: `hidden` is not an IDL property of SVGElement, so `el.hidden = false` sets an expando
  // and leaves the attribute (and display:none) in place. Measured 0x0. The .go class is both the switch and the cue.
  return `<svg class="lw-burst" id="linkwall-burst" viewBox="0 0 120 120" aria-hidden="true" focusable="false">` +
    `<circle class="lw-ring" cx="60" cy="60" r="26" fill="none" stroke="url(#lx-glass)" stroke-width="3"/>` +
    `<circle class="lw-ring lw-ring2" cx="60" cy="60" r="26" fill="none" stroke="url(#lx-glass)" stroke-width="1.6"/>` +
    rays + `</svg>`;
}

/** The tick beside a linked handle. Decorative: the row already says the handle and the platform in words. */
function linkWallTick() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "lw-tick");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M3.5 8.4l3 3 6-6.8");
  svg.appendChild(path);
  return svg;
}

function ensureLinkWall() {
  let modal = linkWallEl();
  if (modal) return modal;
  modal = document.createElement("div");
  modal.className = "modal linkwall";
  modal.id = "linkwall";
  modal.hidden = true;
  modal.innerHTML = `
    <div class="modal-card linkwall-card" role="dialog" aria-modal="true" aria-labelledby="linkwall-q" aria-describedby="linkwall-note">
      <button type="button" class="ghost icon-only linkwall-x" id="linkwall-x" aria-label="Close">
        <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <div class="linkwall-av">${linkWallBurstHtml()}<span class="lw-av-in">${typeof lynxrAvatar === "function" ? lynxrAvatar("hmm", "setup-lx") : ""}</span></div>
      <h2 class="linkwall-q" id="linkwall-q"></h2>
      <div class="linkwall-rows" id="linkwall-rows"></div>
      <form class="linkwall-add" id="linkwall-form" novalidate>
        <input type="text" class="linkwall-in" id="linkwall-in" placeholder="@name or profile link" autocomplete="off"
          autocapitalize="off" spellcheck="false" aria-label="Username" aria-describedby="linkwall-note">
        <button type="submit" class="btn" id="linkwall-add">Add</button>
      </form>
      <p class="linkwall-err" id="linkwall-err" role="alert" hidden></p>
      <p class="linkwall-note" id="linkwall-note" role="status" aria-live="polite"></p>
      <p class="linkwall-sub" id="linkwall-sub" hidden></p>
      <button type="button" class="btn linkwall-go" id="linkwall-go" hidden>Put the code in my bio</button>
      <p class="linkwall-help">Need a hand? <a href="mailto:hello@lynxr.io">hello@lynxr.io</a></p>
    </div>`;
  document.body.appendChild(modal);
  const q = (id) => modal.querySelector(id);
  // Every way of dismissing it is one close attempt: the x, the backdrop and Escape (below). Refused until released.
  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest?.("#linkwall-x")) linkWallAttemptClose();
    else if (e.target.closest?.("#linkwall-go")) closeLinkWall();
  });
  const input = q("#linkwall-in");
  input.addEventListener("input", () => { input.removeAttribute("aria-invalid"); q("#linkwall-err").hidden = true; });
  q("#linkwall-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const want = linkWallStep(), btn = q("#linkwall-add");
    if (btn.disabled || !want) return;
    const p = parseHandle(input.value, want);                                       // creator.js parseHandle()
    if (!p.ok) return linkWallErr(HANDLE_WHY[p.why]);
    if (p.platform && p.platform !== want) return linkWallErr(HANDLE_WHY[`wrong_${want}`]);
    btn.disabled = true;
    const r = await saveProfile(want, p.handle);          // set_my_profile; on success it has already re-read PROFILES and repainted this
    btn.disabled = false;
    if (r && r.ok) {
      // If the re-read after it failed, PROFILES is stale, so what was just saved is kept here too.
      LINKWALL_ADDED.push({ platform: want, handle: p.handle });
      input.value = "";
      paintLinkWall(true);
    } else linkWallErr(HANDLE_WHY[r?.why] || HANDLE_WHY.network);
  });
  return modal;
}

function linkWallErr(text) {
  const el = document.getElementById("linkwall-err");
  if (!el) return;
  el.textContent = text || HANDLE_WHY.network;
  el.hidden = false;
  document.getElementById("linkwall-in")?.setAttribute("aria-invalid", "true");
}

/** Rebuilds the rows, the note and the face from PROFILES and the press count. `moveFocus`: the release has just happened. */
function paintLinkWall(moveFocus = false) {
  const modal = linkWallEl();
  if (!modal) return;
  const have = Array.isArray(PROFILES) && PROFILES.length ? PROFILES : LINKWALL_ADDED;
  const at = linkWallStep();
  // RELEASED only when BOTH platforms are linked: linkWallStep() returns null exactly then.
  if (!at && have.length) LINKWALL_RELEASED = true;
  const rel = LINKWALL_RELEASED;
  const q = (id) => modal.querySelector(id);
  q("#linkwall-q").textContent = rel ? "Almost there"
    : at ? `Link your ${PLAT_NAME[at] || at}`
    : "Link the account you post on";
  const rows = q("#linkwall-rows");
  rows.textContent = "";
  for (const p of have) {
    const row = document.createElement("div");
    row.className = "linkwall-row linked";
    const name = document.createElement("span");
    name.className = "prof-name";
    name.textContent = `@${p.handle}`;
    const plat = document.createElement("span");
    plat.className = "prof-plat";
    plat.textContent = PLAT_NAME[p.platform] || p.platform;
    row.append(linkWallTick(), name, plat);
    rows.appendChild(row);
  }
  q("#linkwall-form").hidden = rel;
  q("#linkwall-go").hidden = !rel;
  const inp = q("#linkwall-in");
  if (at) inp.setAttribute("aria-label", `Your ${PLAT_NAME[at] || at} username`);
  const sub = q("#linkwall-sub");
  if (rel) {
    // Not "lynxr starts tracking tonight" on its own: tracking waits for the bio code to be found, so the promise is conditional.
    q("#linkwall-note").textContent = "Linked — you can close this now.";
    sub.textContent = "Put the code in your bio and lynxr starts tracking tonight.";
    sub.hidden = false;
    q("#linkwall-err").hidden = true;
    LINKWALL_PRESSES = 0;
  } else {
    q("#linkwall-note").textContent = LINKWALL_NOTES[Math.min(LINKWALL_PRESSES, LINKWALL_NOTES.length - 1)];
    sub.hidden = true;
  }
  if (typeof lynxrMood === "function") lynxrMood(q(".linkwall-av .lx-guy"), rel ? "hyped" : "hmm");
  if (rel && moveFocus) q("#linkwall-go").focus();       // the form just left: focus must land on something real
  // `moveFocus` is the add that just happened, so this fires on the one that linked the SECOND platform and never on a
  // repaint, a reopen or the dev preview's state switcher. Last, so the rows and the button it decorates already exist.
  if (rel && moveFocus && !LINKWALL_CHEERED) linkWallCheer();
}

/** THE RELEASE: both platforms are linked. One ~1s pass of the brand's own motion, then the card is back to normal
    (app.css, the block after linkwall-shake, which also owns the reduced-motion version: a held sunburst, no motion).
    Decoration only — it moves nothing, covers nothing and takes no focus, so a creator who presses "put the code in my
    bio" on the first frame gets exactly what they would have got without it. */
function linkWallCheer() {
  const modal = linkWallEl();
  if (!modal) return;
  LINKWALL_CHEERED = true;
  const card = modal.querySelector(".linkwall-card");
  const av = modal.querySelector(".linkwall-av");
  const burst = modal.querySelector("#linkwall-burst");
  if (burst) burst.classList.add("go");   // .go stays on: its animations end invisible, and under reduced motion the
  if (!card || !av) return;               // burst's resting state IS the settled celebration, so it must keep painting
  clearTimeout(LINKWALL_CHEER_TIMER);
  card.classList.add("lw-cheer");
  av.classList.add("lw-pop");
  // ...and the x waves, with the gesture avatar.js already has. The pop is on the .lw-av-in wrapper and the wave's rock
  // is on the svg itself, so the two compose instead of overwriting each other's transform.
  const lx = modal.querySelector(".linkwall-av .lx-guy");
  if (typeof lynxrGesture === "function") lynxrGesture(lx, "hello");
  // Off again once it has played, exactly like .shake: nothing is left holding a final keyframe, and .linkwall-card's
  // `animation: none` comes back so a later repaint cannot replay rise-in.
  // A timer, not animationend: animationend BUBBLES, so the rows and the tick (which finish first) would end it early.
  LINKWALL_CHEER_TIMER = setTimeout(() => {
    card.classList.remove("lw-cheer");
    av.classList.remove("lw-pop");
    if (typeof lynxrGesture === "function") lynxrGesture(lx, null);
  }, 1150);                                             // past the longest of them (the shards', .86s + .18s of delay)
}

/** A close attempt (x, backdrop or Escape) while nothing is linked: shake, say a little more, and keep the creator here. */
function linkWallRefuse() {
  LINKWALL_PRESSES += 1;
  paintLinkWall();
  const card = document.querySelector("#linkwall .linkwall-card");
  if (!card) return;
  clearTimeout(LINKWALL_TIMER);
  card.classList.remove("shake", "refused");
  void card.offsetWidth;                                // restart the animation if it already ran
  card.classList.add("shake", "refused");               // .refused is what reduced motion shows instead of the shake
  const clear = () => card.classList.remove("shake", "refused");
  card.addEventListener("animationend", clear, { once: true });
  LINKWALL_TIMER = setTimeout(clear, 450);              // no animationend when the animation is off
  document.getElementById("linkwall-in")?.focus();      // never leave focus on a control that refuses
}
function linkWallAttemptClose() {
  if (LINKWALL_RELEASED) closeLinkWall(); else linkWallRefuse();
}

function maybeOpenLinkWall() {
  if (!linkWallDue()) return false;
  if (writingQueue().length) return false;                           // never over a script being written
  try { if (sessionStorage.getItem(PASTE_KEY)) return false; } catch {}  // a pasted link is about to be sent
  if (BILLING_RETURN) return false;                                  // never over "payment went through"
  if (document.body.classList.contains("modal-open")) return false;  // the roster invite popup goes first
  openLinkWall();
  return true;
}

/** Opens the wall. Deliberately NOT remembered in sessionStorage (the setup overlay is, a reload does not reopen it):
    this is a gate, so every load asks again until a username exists. */
function openLinkWall() {
  const modal = ensureLinkWall();
  markSetupSeen();                                      // the setup overlay must not stack behind it this tab
  LINKWALL_PRESSES = 0;
  modal.hidden = false;
  document.body.classList.add("modal-open");
  const app = document.getElementById("app");
  if (app) app.inert = true;                            // nothing behind it takes focus or a click (the tour does the same)
  paintLinkWall();
  modal.querySelector(LINKWALL_RELEASED ? "#linkwall-go" : "#linkwall-in")?.focus();
}

/** Hides it without handing on to anything (the close below hands on; the dev preview's state switcher only hides). */
function hideLinkWall() {
  const modal = linkWallEl();
  if (!modal || modal.hidden) return false;
  modal.hidden = true;
  document.body.classList.remove("modal-open");
  const app = document.getElementById("app");
  if (app) app.inert = false;
  return true;
}

/** The only way out, and only once a username has been added. Hands straight to the bio-code screen: that is the step that lets
    lynxr see a post. It is still a closable overlay, not a second wall. */
function closeLinkWall() {
  if (!LINKWALL_RELEASED || !hideLinkWall()) return;
  paintSetupDue();
  const code = ["tiktok_code", "instagram_code"].find((id) => setupApplies(id) && !setupStatus(id));
  if (code) openSetupModal(false, code);
  else if (setupUnfinished()) openSetupModal(false);
  else { paintHome(); maybeStartTour(); }
}

// Escape does exactly what the x does. Capture phase and swallowed, so no other handler acts on it while the wall is up;
// guarded on the wall being open, so it never touches Escape for any other modal.
document.addEventListener("keydown", (e) => {
  if (!linkWallIsOpen()) return;
  if (e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    linkWallAttemptClose();
    return;
  }
  if (e.key !== "Tab") return;
  // A focus trap, scoped to this one modal: Tab off the last control goes to the first, Shift+Tab off the first to the last.
  const els = [...linkWallEl().querySelectorAll(LINKWALL_FOCUSABLE)].filter((x) => !x.hidden && x.getClientRects().length);
  if (!els.length) { e.preventDefault(); return; }
  const first = els[0], last = els[els.length - 1], at = document.activeElement;
  if (e.shiftKey && (at === first || !els.includes(at))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (at === last || !els.includes(at))) { e.preventDefault(); first.focus(); }
}, true);
// Focus that escapes anyway (the browser's own address bar round trip) is pulled back in.
document.addEventListener("focusin", (e) => {
  const m = linkWallEl();
  if (!m || m.hidden || m.contains(e.target)) return;
  if (typeof OBTEST !== "undefined" && OBTEST && e.target.closest?.("#obtest-bar")) return;   // the dev preview's own switcher
  const els = [...m.querySelectorAll(LINKWALL_FOCUSABLE)].filter((x) => !x.hidden && x.getClientRects().length);
  (els[0] || m).focus();
});

function renderLynx(head, body) {
  head.innerHTML = `
    ${paneBarHtml(AGENCY_NAME)}
    ${pageH1(AGENCY_NAME)}`;
  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });

  if (AGENCY_STATE === "idle" || (AGENCY_STATE === "loading" && !AGENCY)) {
    body.innerHTML = `<div class="loader" role="status" aria-live="polite">${loaderMark()}
      <div class="loader-text"><div class="lbl">Loading…</div></div></div>`;
    if (AGENCY_STATE === "idle") refreshAgency().then(() => { if (VIEW.kind === "lynx") renderPane(); });
    return;
  }
  // Not normally reachable — #nav-lynx stays hidden without hasAgency() — but
  // a stale deep link (go({kind:"lynx"}) from somewhere that no longer holds)
  // or a race with sign-out could still land here.
  if (!AGENCY || AGENCY_STATE === "missing" || AGENCY_STATE === "error") {
    body.innerHTML = `<div class="empty"><p>Couldn't load this section.</p></div>`;
    return;
  }

  if (AGENCY.state === "invited") {
    body.innerHTML = `<div class="bcard lynx-card">
      <p><strong>${agencyInviteLine()}</strong></p>
      <p class="bp-hint">Once you accept, the briefs Lynx sends you show up under Library, one row per brand. They never see your own scripts,
        library or plan, and agency scripts never count against your plan.</p>
      <div class="bp-actions"><button type="button" class="btn" id="lynx-accept">Accept</button></div>
      <p class="bp-msg" id="lynx-accept-msg" role="status" aria-live="polite"></p>
    </div>`;
    const btn = document.getElementById("lynx-accept");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const out = await runAgencyAccept();
      if (out === "accepted") { renderSide(); if (!lynxLinkLand()) renderPane(); return; }
      flashMsg("lynx-accept-msg", AGENCY_ACCEPT_SAYS[out], "bad");
      if (out === "gone") { btn.remove(); renderSide(); return; }
      btn.disabled = false;
    });
    return;
  }

  if (AGENCY.state === "left") {
    body.innerHTML = `<div class="bcard lynx-card">
      <p>You're not on ${escapeHtml(AGENCY_NAME)}'s roster any more.</p>
      <p class="bp-hint">If the agency invites you again, the invite shows up here.</p>
    </div>`;
    return;
  }

  // accepted
  const briefs = AGENCY.briefs || [];
  // A brief link for a client with nothing sent yet (lynxLinkLand) says so, once, above the list.
  const linkNote = VIEW.note ? `<p class="note lynx-link-note" role="status">${escapeHtml(VIEW.note)}</p>` : "";
  body.innerHTML = `
    ${linkNote}
    ${briefs.length
      ? `<div class="lynx-briefs">${briefs.map((b) => `
        <article class="bcard opens lynx-brief-card" data-id="${escapeHtml(b.id)}" role="button" tabindex="0"
          aria-label="Open ${escapeHtml(b.title || "brief")}">
          <div class="bcard-title">${escapeHtml(b.title || "Untitled brief")}</div>
          <div class="lbl">${escapeHtml(b.client_name || "")} · ${escapeHtml(String(b.sent_at || "").slice(0, 10))}
            · ${b.formats} format${b.formats === 1 ? "" : "s"}</div>
        </article>`).join("")}</div>`
      : /* Owner, 2026-09-22: "when there are no briefs yet, just have it blank or just say something
           simple like waiting on briefs". The avatar that used to sit here had no size outside the
           agency app (.empty-mark is styled under body.agency only), so it filled the pane. */
        linkNote ? "" : `<p class="note lynx-empty">Waiting on briefs.</p>`}`;
  // No "leave the roster" control here — owner, 2026-09-23: "dont even add this as an
  // option". The leave_agency() RPC still exists in supabase/agency_roster.sql; nothing
  // in the interface calls it.

  body.querySelectorAll(".lynx-brief-card").forEach((card) => {
    const open = () => openLynxCamp(null, card.dataset.id);
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  });
}

/* FILES FROM LYNX (plan: ~/.claude/plans/brief-file-attachments.md; SQL:
   supabase/brief_files.sql). Logos, fonts and brand guides the agency
   attached to a brief. The list comes from my_agency_brief_files(p_id), which
   applies my_agency_brief()'s own gates (delivered to auth.uid(), not unsent,
   accepted roster member). The bytes sit in a PRIVATE bucket, and a download
   is an authenticated GET with this creator's own token that a storage policy
   re-checks against the same gates — so an object path copied off someone
   else's page is refused by the database, not merely hidden here. Unlike the
   brief's text (a snapshot), the list is live: files the agency adds after
   sending show up the next time the brief is opened. */
const LYNX_FILES_BUCKET = "lynxr-brief-files";
/* The only shape of object path the agency app writes (bfSafe in app.js; the
   same pattern is a CHECK on lynxr_brief_files.path). To this page a path is
   staff-typed data, so it is checked before it goes into a URL. */
const LYNX_FILE_PATH = /^(campaign|brief)\/[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** Never rejects. Not installed yet (404), offline, or no files at all come
    back as [], and the brief itself still opens — just without the block. */
async function agencyBriefFiles(id) {
  try {
    const r = await sbFetch("/rest/v1/rpc/my_agency_brief_files", { method: "POST", body: JSON.stringify({ p_id: id }) });
    return Array.isArray(r) ? r : [];
  } catch { return []; }
}

/** STORAGE ANSWERS AN EXPIRED TOKEN WITH HTTP 400, not 401 (storage-api
    1.77.5, probed 2026-09-23), so sbFetch's refresh-on-401 never fires for
    it. Refresh up front when the token has under two minutes left. Same
    single-flight SB_REFRESHING as sbFetch. */
async function sbFreshToken() {
  let exp = 0;
  try {
    exp = JSON.parse(atob(String(SB_TOKEN).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp || 0;
  } catch { /* no token, or not a JWT: exp stays 0 */ }
  if (exp * 1000 - Date.now() > 120000) return;
  const rt = loadSession()?.refresh_token;
  if (!rt) return;
  SB_REFRESHING = SB_REFRESHING || sbRefresh(rt).finally(() => { SB_REFRESHING = null; });
  try { await SB_REFRESHING; } catch { /* the download itself will fail and say so */ }
}

/** Fetch with the creator's own token and hand the bytes to the device.
    A blob and an <a download>, not a navigation: a storage error stays on
    this page as a message instead of replacing the app with a JSON error
    page, and no bearer URL lands in the history. Files are capped at 25 MB,
    so holding one in memory is fine. Checked under this page's real CSP
    (headless Brave, 2026-09-23): connect-src already admits the Supabase
    host, and a blob download is not a CSP-governed load. */
async function lynxFileDownload(path, name) {
  if (!LYNX_FILE_PATH.test(String(path)) || String(path).includes("..")) throw new Error("bad path");
  await sbFreshToken();
  const res = await fetch(`${SB_URL}/storage/v1/object/authenticated/${LYNX_FILES_BUCKET}/${path}`, {
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_TOKEN || SB_KEY}` },
  });
  if (!res.ok) throw new Error(String(res.status));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name || "file";
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function lynxFileSize(n) {
  n = Number(n) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;
}

/** The "files from Lynx" block on a brief page — its own .section, so it is an
    island like the brief header above it. Nothing at all when there are no
    files. Every string is staff-typed: escapeHtml on all of it. One line per
    file: the name (its real casing — it is content), the size, Download. */
function lynxFilesHtml(all) {
  // An image in a note (its key's third segment starts "note-": app.js bfIsNoteImg) shows in that note, not here.
  const files = (Array.isArray(all) ? all : []).filter((f) => f && !lynxIsNoteImg(f.path));
  if (!files.length) return "";
  return `<div class="section lynx-files">
    <h3 class="lynx-files-h">Files from Lynx</h3>
    <ul class="lynx-file-list">${files.map((f) => `<li class="lynx-file">
      <span class="lynx-file-name" title="${escapeHtml(f.name || "")}">${escapeHtml(f.name || "file")}</span>
      <span class="lynx-file-size">${escapeHtml(lynxFileSize(f.size))}</span>
      <button type="button" class="ghost lynx-file-get" data-path="${escapeHtml(f.path || "")}"
        data-name="${escapeHtml(f.name || "file")}">Download</button>
    </li>`).join("")}</ul>
    <p class="bp-msg" id="lynx-files-msg" role="status" aria-live="polite"></p>
  </div>`;
}

function bindLynxFiles() {
  document.querySelectorAll(".lynx-file-get").forEach((btn) => btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Downloading…";
    try {
      await lynxFileDownload(btn.dataset.path, btn.dataset.name);
    } catch {
      flashMsg("lynx-files-msg", "Couldn't download that file — try again.", "bad");
    }
    btn.disabled = false;
    btn.textContent = "Download";
  }));
}

/* FILES ON BEATS (plan: ~/.claude/plans/brief-files-at-beats.md; SQL: supabase/brief_file_beats.sql).
   The agency can put a brief's file on one beat of one format ("the logo on the opening beat"). That
   beat then carries an "add" line naming the file, and pressing it downloads the file exactly as the
   "files from lynx" list does: lynxFileDownload, this creator's own token, the delivery-gated storage
   policy. The placements come from my_agency_brief_file_beats(p_id), which applies
   my_agency_brief()'s gates, and like the files they are LIVE. A placement names its beat by index
   AND by fingerprints of the beat's words, so it lands on the beat that reads the same in THIS
   creator's copy of the brief, which can be older or newer than the agency's (lynxResolveBeat). When
   no beat reads the same it is drawn on no beat; the file is still in the list above. lynxBeatSig and
   lynxResolveBeat are copies of bfBeatSig / bfResolve in app.js: change them together.
   Not carried into "Add to my library": a library copy is the creator's own script, and these files
   download only while the brief is delivered to them. */

/** Never rejects: not installed yet, offline, or none at all come back as [], and the brief opens. */
async function agencyBriefFileBeats(id) {
  try {
    const r = await sbFetch("/rest/v1/rpc/my_agency_brief_file_beats", { method: "POST", body: JSON.stringify({ p_id: id }) });
    return Array.isArray(r) ? r : [];
  } catch { return []; }
}

/** = bfBeatSig in app.js. { say: "Line 1", do: "A move" } is "0d4743b8" in both. */
function lynxBeatSig(b) {
  const n = (v) => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const s = `${n(b?.say)}\n${n(b?.do)}\n${n(b?.show)}`;
  let h = 0x811c9dc5;
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/** = bfResolve in app.js: the placement's own index while that beat reads the same, else the nearest
    beat that does, else -1. */
function lynxResolveBeat(p, sigs) {
  const want = new Set(Array.isArray(p.sigs) ? p.sigs : []);
  const at = Math.max(0, Number(p.beat) || 0);
  if (at < sigs.length && want.has(sigs[at])) return at;
  let best = -1;
  for (let j = 0; j < sigs.length; j++) {
    if (want.has(sigs[j]) && (best < 0 || Math.abs(j - at) < Math.abs(best - at))) best = j;
  }
  return best;
}

/** Beat index -> the files to add on that beat, for one format of this brief. Only files that are in
    the brief's list (so only paths the list RPC returned), each once per beat. */
function lynxBeatFiles(f, files, places) {
  const out = new Map();
  if (!Array.isArray(places) || !places.length || !Array.isArray(files) || !files.length) return out;
  const byPath = new Map(files.map((x) => [x.path, x]));
  const sigs = (f.beats || []).map(lynxBeatSig);
  for (const p of places) {
    if (!p || String(p.format_id) !== String(f.id)) continue;
    const file = byPath.get(p.path);
    if (!file) continue;
    const i = lynxResolveBeat(p, sigs);
    if (i < 0) continue;
    const list = out.get(i) || [];
    if (!list.includes(file)) list.push(file);
    out.set(i, list);
  }
  return out;
}

/* NOTES ON BEATS (owner, 2026-10-11; plan ~/.claude/plans/agency-beat-notes.md). A sent beat can carry `note`: text
   Lynx wrote for that moment of the video, like a prompt to paste or a caption (app.js agencySendDoc adds the key only
   when there is a note). It shows under the beat's lines with a Copy that hands over the note exactly as written:
   lowercase is CSS only, and textContent is the source text. Read-only everywhere. "Add to my library" copies beats
   whole, so a library copy keeps its notes and beatRow draws them there too. The box, classes and words match the
   agency card (app.js cbBeatNoteHtml / cbNoteCopy); app.css styles both. */
const LYNX_NOTE_FOLD = 280;   // = CB_NOTE_FOLD in app.js: a longer note, or one over 5 lines, shows its first lines and Show all
function lynxBeatNoteHtml(note, idx, images = []) {
  const text = typeof note === "string" ? note.trim() : "";
  const imgs = Array.isArray(images) ? images : [];
  if (!text && !imgs.length) return "";
  const long = text.length > LYNX_NOTE_FOLD || text.split("\n").length > 5;
  const where = Number.isInteger(idx) ? ` on beat ${idx + 1}` : "";
  return `<div class="bnote">
      <div class="bnote-head"><span class="bnote-lbl">Note</span>
        ${text ? `<button type="button" class="bnote-copy" aria-label="Copy the note${where}">Copy</button>` : ""}</div>
      ${text ? `<p class="bnote-text${long ? " is-long" : ""}">${escapeHtml(text)}</p>` : ""}
      ${long ? `<button type="button" class="bnote-more" aria-expanded="false">Show all</button>` : ""}
      ${lynxNoteImgsHtml(imgs, idx)}
      <span class="sr-only bnote-said" role="status" aria-live="polite"></span>
    </div>`;
}
async function lynxNoteCopy(btn) {
  const box = btn.closest(".bnote");
  const text = box?.querySelector(".bnote-text");
  const said = box?.querySelector(".bnote-said");
  if (!text || !text.textContent) return;
  let ok = false;
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text.textContent); ok = true; } } catch { /* refused */ }
  clearTimeout(btn._noteT);
  if (ok) {
    btn.textContent = "Copied ✓";
    btn.classList.add("ok");
    if (said) said.textContent = "Copied.";
  } else {
    try { getSelection().selectAllChildren(text); } catch { /* nothing to select with */ }
    btn.textContent = "Selected";
    if (said) said.textContent = "Couldn't copy here. The note is selected, so copy it from your keyboard or menu.";
  }
  btn._noteT = setTimeout(() => { btn.textContent = "Copy"; btn.classList.remove("ok"); if (said) said.textContent = ""; }, ok ? 1600 : 4000);
}
/* Copy and Show all for every note box on the page: one listener, so a repainted pane needs no wiring. */
document.addEventListener("click", (e) => {
  const t = e.target instanceof Element ? e.target : null;
  const img = t?.closest("button.bnote-img");
  if (img) { lynxNoteImgOpen(img); return; }
  const more = t?.closest(".bnote-more");
  if (more) {
    const text = more.closest(".bnote")?.querySelector(".bnote-text");
    if (!text) return;
    const open = text.classList.toggle("open");
    more.setAttribute("aria-expanded", String(open));
    more.textContent = open ? "Show less" : "Show all";
    return;
  }
  const copy = t?.closest(".bnote-copy");
  if (copy) lynxNoteCopy(copy);
});

/* IMAGES IN A NOTE (owner, 2026-10-13; plan ~/.claude/plans/agency-note-images-and-scratch-formats.md). A sent beat can
   carry note_images = [{ path, name }] (app.js agencySendDoc): screenshots Lynx put in that beat's note. They are brief
   files, so a creator reads them through the same delivery-gated storage policy as "files from Lynx"
   (brief_file_readable), and only those still in this brief's list are drawn (lynxFormatCardHtml filters them). Shown
   through one-hour SIGNED URLs: index.html's img-src admits the Supabase origin and not blob:. One image shows large,
   several as a grid of squares; each opens full size in a <dialog> with Download (lynxFileDownload, the list's own). The
   markup and classes are the agency's (app.js cbNoteImgsHtml / cbNoteImgOpen); app.css styles both. */
const LYNX_NOTE_IMG_RE = /^campaign\/[A-Za-z0-9_][A-Za-z0-9_.-]*\/note-[A-Za-z0-9_.-]+\/[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
/** = app.js bfIsNoteImg: a key of the shape campaign/<campaign id>/note-<random>/<file>. */
function lynxIsNoteImg(path) {
  const p = String(path || "");
  return LYNX_NOTE_IMG_RE.test(p) && !p.includes("..");
}
/* A note can hold VIDEOS too (owner, 2026-11-05; app.js CB_NOTE_IMG_TYPES): told apart by the key's extension, the
   same test as app.js bfIsVideo. A video tile shows its first frame and a play mark, and plays in the viewer. */
const LYNX_VIDEO_RE = /\.(mp4|m4v|mov|webm)$/i;
const LYNX_PLAY_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>`;
function lynxNoteImgsHtml(imgs, idx) {
  const list = Array.isArray(imgs) ? imgs : [];
  if (!list.length) return "";
  const where = Number.isInteger(idx) ? ` on beat ${idx + 1}` : "";
  return `<ul class="bnote-imgs${list.length === 1 ? " is-one" : ""}" aria-label="Images and videos in the note${where}">${list.map((m) => {
    const name = escapeHtml(m.name || "image");
    const vid = LYNX_VIDEO_RE.test(String(m.path || ""));
    const media = vid
      ? `<video data-sign-path="${escapeHtml(m.path)}" muted playsinline preload="metadata" tabindex="-1"></video><span class="bnote-play" aria-hidden="true">${LYNX_PLAY_SVG}</span>`
      : `<img data-sign-path="${escapeHtml(m.path)}" alt="${name}" loading="lazy" decoding="async">`;
    return `<li class="bnote-imgs-li"><button type="button" class="bnote-img${vid ? " is-video" : ""}" data-path="${escapeHtml(m.path)}" data-name="${name}"
      aria-label="${vid ? "Play" : "Open"} ${name} full size">${media}</button></li>`;
  }).join("")}</ul>`;
}
const LYNX_SIGNED = new Map();   // object key -> { url, exp }: reused for 55 of its 60 minutes
/** Signed URLs, by key, for note images only. A key Storage refuses is missing from the answer. Never rejects. */
async function lynxNoteImgSign(paths) {
  const out = new Map(), want = [];
  for (const p of new Set(paths)) {
    const hit = LYNX_SIGNED.get(p);
    if (hit && hit.exp > Date.now()) out.set(p, hit.url);
    else if (lynxIsNoteImg(p)) want.push(p);
  }
  if (!want.length) return out;
  let got = [];
  try {
    await sbFreshToken();                      // storage answers an expired token with 400, not 401
    got = await sbFetch(`/storage/v1/object/sign/${LYNX_FILES_BUCKET}`, {
      method: "POST", body: JSON.stringify({ expiresIn: 3600, paths: want }),
    });
  } catch { got = []; }
  const base = `${SB_URL}/storage/v1`;
  for (const g of Array.isArray(got) ? got : []) {
    const rel = typeof g?.signedURL === "string" ? g.signedURL : "";
    const url = /^https?:\/\//.test(rel) ? rel : base + rel;
    if (!rel || !want.includes(g.path) || !url.startsWith(`${base}/object/sign/${LYNX_FILES_BUCKET}/`)) continue;
    LYNX_SIGNED.set(g.path, { url, exp: Date.now() + 55 * 60000 });
    out.set(g.path, url);
  }
  return out;
}
function lynxNoteImgBad(im) {
  im.dataset.bad = "1";
  im.closest(".bnote-imgs-li")?.classList.add("is-bad");
}
async function lynxNoteImgHydrate(root = document) {
  const imgs = [...root.querySelectorAll(":is(img, video)[data-sign-path]:not([src]):not([data-signing]):not([data-bad])")];
  if (!imgs.length) return;
  imgs.forEach((im) => { im.dataset.signing = "1"; });
  const urls = await lynxNoteImgSign(imgs.map((im) => im.dataset.signPath));
  for (const im of imgs) {
    delete im.dataset.signing;
    const url = urls.get(im.dataset.signPath);
    // a video tile asks for its first frame, which iOS Safari otherwise leaves black
    if (url) im.src = im.tagName === "VIDEO" ? `${url}#t=0.1` : url; else lynxNoteImgBad(im);
  }
}
/* One observer signs every note image any repaint draws; one pass per frame at most. */
let LYNX_SIGN_Q = false;
new MutationObserver(() => {
  if (LYNX_SIGN_Q) return;
  LYNX_SIGN_Q = true;
  requestAnimationFrame(() => { LYNX_SIGN_Q = false; lynxNoteImgHydrate(); });
}).observe(document.documentElement, { childList: true, subtree: true });
/* An expired or removed one: sign once more, then show the tile as unavailable. `error` does not bubble. */
document.addEventListener("error", (e) => {
  const im = e.target;
  if (!(im instanceof HTMLImageElement || im instanceof HTMLVideoElement) || !im.dataset.signPath) return;
  if (im.dataset.retried) { lynxNoteImgBad(im); return; }
  im.dataset.retried = "1";
  LYNX_SIGNED.delete(im.dataset.signPath);
  im.removeAttribute("src");
  lynxNoteImgHydrate(im.parentElement || document);
}, true);
const LYNX_X_SVG = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
/** Full size in a <dialog>: the picture (or the video, playing, with its controls), its name, Download and Close. Esc,
    the x or a click outside the picture closes it, a video stops, and focus goes back to the thumbnail. One dialog,
    made on first use. */
function lynxNoteImgOpen(btn) {
  const small = btn.querySelector("img, video");
  if (!small?.src) return;
  let dlg = document.getElementById("bnote-viewer");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "bnote-viewer";
    dlg.className = "bnote-viewer";
    dlg.setAttribute("aria-label", "Image");
    dlg.innerHTML = `<div class="bnote-viewer-bar"><span class="bnote-viewer-name"></span>
        <button type="button" class="ghost bnote-viewer-get">${LYNX_DL_SVG}<span>Download</span></button>
        <button type="button" class="ghost icon-only bnote-viewer-x" aria-label="Close">${LYNX_X_SVG}</button></div>
      <img class="bnote-viewer-img" alt="">
      <video class="bnote-viewer-vid" controls playsinline hidden></video>
      <p class="bp-msg bnote-viewer-msg" role="status" aria-live="polite"></p>`;
    document.body.appendChild(dlg);
    dlg.addEventListener("click", async (e) => {
      if (e.target === dlg || e.target.closest(".bnote-viewer-x")) { dlg.close(); return; }
      const get = e.target.closest(".bnote-viewer-get");
      if (!get || get.disabled) return;
      get.disabled = true;
      const msg = dlg.querySelector(".bnote-viewer-msg");
      try { await lynxFileDownload(dlg.dataset.path, dlg.dataset.name); }
      catch { msg.textContent = "Couldn't download that file — try again."; msg.className = "bp-msg bnote-viewer-msg show bad"; }
      get.disabled = false;
    });
    dlg.addEventListener("close", () => {
      dlg.querySelector(".bnote-viewer-img").removeAttribute("src");
      const vid = dlg.querySelector(".bnote-viewer-vid");
      vid.pause();
      vid.removeAttribute("src");
      vid.load();
      if (dlg._back?.isConnected) dlg._back.focus({ preventScroll: true });
    });
  }
  dlg._back = btn;
  dlg.dataset.path = btn.dataset.path || "";
  dlg.dataset.name = btn.dataset.name || "image";
  dlg.querySelector(".bnote-viewer-name").textContent = btn.dataset.name || "";
  const msg = dlg.querySelector(".bnote-viewer-msg");
  msg.textContent = "";
  msg.className = "bp-msg bnote-viewer-msg";
  const isVid = small.tagName === "VIDEO";
  dlg.setAttribute("aria-label", isVid ? "Video" : "Image");
  const big = dlg.querySelector(".bnote-viewer-img"), vid = dlg.querySelector(".bnote-viewer-vid");
  big.hidden = isVid;
  vid.hidden = !isVid;
  if (isVid) {
    vid.src = small.src.replace(/#.*$/, "");
    vid.play().catch(() => { /* the controls are there to start it */ });
  } else {
    big.alt = btn.dataset.name || "";
    big.src = small.src;
  }
  dlg.showModal();
  dlg.querySelector(".bnote-viewer-x").focus();
}

/* Files on beats, what the creator sees: the "add" line inside a beat. */
const LYNX_DL_SVG = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>`;

/** The "add" line inside a beat: an ADD pill in the beat's label column (beside SAY and DO), then a
    download button per file. The name keeps its real casing (it is content). */
function lynxBeatFilesHtml(list) {
  if (!list || !list.length) return "";
  return `<span class="bp-lbl bp-lbl-add">ADD</span><span class="lynx-bfb">${list.map((file) => {
    const name = escapeHtml(file.name || "file");
    return `<button type="button" class="lynx-bfb-get" data-path="${escapeHtml(file.path || "")}" data-name="${name}"
      title="Download ${name}">${LYNX_DL_SVG}<span class="sr-only">Download </span><span class="lynx-bfb-name">${name}</span></button>`;
  }).join("")}</span>`;
}

/** The beat buttons download like the list's Download. A failure is said under that format's beats. */
function bindLynxBeatFiles() {
  document.querySelectorAll("#pane-body .lynx-bfb-get").forEach((btn) => btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    try {
      await lynxFileDownload(btn.dataset.path, btn.dataset.name);
    } catch {
      const msg = btn.closest("ol.bp-beats")?.nextElementSibling;
      if (msg && msg.id.startsWith("lynx-bfb-msg-")) flashMsg(msg.id, "Couldn't download that file — try again.", "bad");
    }
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
  }));
}

/** A clip being made while the creator is on the page (pipeline/brief_clips.py runs on the Fly
    worker about once a minute). While any format is still pending, re-read the brief every 30s — at
    most 20 times (10 minutes) per visit — and repaint only when a clip actually arrived; a repaint
    keeps the open card open (VIEW._openFid) and a playing video playing (openDisclosures). State
    lives on the VIEW object, so leaving the page ends it. */
const LYNX_CLIP_POLL_MS = 30000;
function lynxWatchClips(id) {
  const myView = VIEW;
  if (myView._clipTimer || (myView._clipPolls || 0) >= 20) return;
  if (!(myView._doc?.formats || []).some(lynxClipPending)) return;
  const sig = (doc) => JSON.stringify((doc?.formats || []).map((f) => [f.id, lynxClipOf(f), f.clip_state || ""]));
  myView._clipTimer = setTimeout(async () => {
    myView._clipPolls = (myView._clipPolls || 0) + 1;
    let doc = null;
    try { doc = await agencyBriefDoc(id); } catch { /* offline: try again next tick */ }
    myView._clipTimer = null;
    if (VIEW !== myView) return;
    if (doc && sig(doc) !== sig(myView._doc)) { myView._doc = doc; renderPane(); return; }
    lynxWatchClips(id);
  }, LYNX_CLIP_POLL_MS);
}

/** A brand's page (contract C2): VIEW = { kind: "lynxcamp", key, briefId }. With no briefId (its row, or ?lynx= alone)
    the newest brief opens and VIEW.auto marks that the page picked it, so the address names only the brand. A briefId
    wins over the key: the brief decides which brand page it is. Delegates the brief itself to renderLynxBrief. */
function renderLynxCamp(head, body) {
  const bare = (html) => {
    head.innerHTML = `${paneBarHtml("Library")}${pageH1("Library")}`;
    document.getElementById("side-open").addEventListener("click", (e) => {
      const open = document.body.classList.toggle("side-open");
      e.currentTarget.setAttribute("aria-expanded", open);
    });
    body.innerHTML = html;
  };
  if (AGENCY_STATE === "idle" || (AGENCY_STATE === "loading" && !AGENCY)) {
    bare(`<div class="loader" role="status" aria-live="polite">${loaderMark()}
      <div class="loader-text"><div class="lbl">Loading…</div></div></div>`);
    if (AGENCY_STATE === "idle") refreshAgency().then(() => { if (VIEW.kind === "lynxcamp") { renderSide(); renderPane(); } });
    return;
  }
  if (!AGENCY || AGENCY_STATE === "missing" || AGENCY_STATE === "error") {
    bare(`<div class="empty"><p>Couldn't load this section.</p></div>`);
    return;
  }
  // Not accepted yet, or left: the Lynx section's own card says what to do.
  if (AGENCY.state === "invited" || AGENCY.state === "left") return renderLynx(head, body);
  const camps = lynxCampaigns();
  const asked = VIEW.briefId ? camps.find((c) => c.briefs.some((b) => b.id === VIEW.briefId)) : null;
  const camp = asked || camps.find((c) => c.key === VIEW.key) || null;
  if (!camp) {
    bare(`<div class="empty"><p>${VIEW.briefId ? "This brief isn't available any more." : "This campaign isn't available any more."}</p>
      <button type="button" class="ghost" id="camp-lib">Go to Library</button></div>`);
    document.getElementById("camp-lib").addEventListener("click", () => go({ kind: "library" }));
    return;
  }
  VIEW.key = camp.key;
  if (!asked) { VIEW.briefId = camp.briefs[0].id; VIEW.auto = true; }   // its newest; a brief no longer delivered falls back here
  renderLynxBrief(head, body, camp);
  paintSideCampaigns();          // a brief-only open learns its brand here: light its row
}

const CAMP_TABS_MAX = 4;         // Hick: four tabs at most; the rest wait in the Older menu
/** "This week" for a newest brief sent in the last 7 days, else its send date ("Oct 21"). */
function briefTabLabel(b, i) {
  const t = Date.parse(b.sent_at || "");
  if (i === 0 && Number.isFinite(t) && Date.now() - t < 7 * 864e5) return "This week";
  return asOfLabel(b.sent_at) || "Brief";
}
function campTabsHtml(camp, sel) {
  if (camp.briefs.length < 2) return "";
  const tabs = camp.briefs.slice(0, CAMP_TABS_MAX).map((b, i) => {
    const on = b.id === sel;
    return `<button type="button" class="camp-tab${on ? " on" : ""}" data-bid="${escapeHtml(b.id)}"${i === 0 ? ' data-newest="1"' : ""} aria-pressed="${on}">`
      + escapeHtml(briefTabLabel(b, i))
      + (!on && briefUnseen(b.id) ? `<span class="camp-dot" aria-hidden="true"></span><span class="sr-only"> new</span>` : "")
      + `</button>`;
  }).join("");
  const older = camp.briefs.slice(CAMP_TABS_MAX);
  const olderOn = older.some((b) => b.id === sel);
  const menu = older.length
    ? `<label class="camp-older${olderOn ? " on" : ""}"><span class="sr-only">Older briefs</span><select class="camp-older-sel">`
      + `<option value=""${olderOn ? "" : " selected"}>Older</option>`
      + older.map((b) => `<option value="${escapeHtml(b.id)}"${b.id === sel ? " selected" : ""}>${escapeHtml(briefTabLabel(b, CAMP_TABS_MAX))}${b.id !== sel && briefUnseen(b.id) ? " · new" : ""}</option>`).join("")
      + `</select></label>`
    : "";
  return `<div class="camp-tabs" role="group" aria-label="Briefs">${tabs}${menu}</div>`;
}
function wireCampTabs(head, camp) {
  head.querySelectorAll(".camp-tab").forEach((t) => t.addEventListener("click", () => {
    if (t.classList.contains("on")) return;
    openLynxCamp(camp.key, t.dataset.newest ? null : t.dataset.bid);
  }));
  head.querySelector(".camp-older-sel")?.addEventListener("change", (e) => {
    if (e.target.value) openLynxCamp(camp.key, e.target.value);
  });
}

/** The brief page: read-only (decision 4), loaded via agencyBriefDoc(VIEW.id).
    The fetch result is kept on the VIEW object itself, not a module cache —
    each go() to a brand page is a NEW VIEW object, so navigating away
    and back always re-fetches rather than showing a stale doc. `VIEW !==
    myView` after the await is how a navigation that happened meanwhile is
    detected, the same pattern liveRec() uses elsewhere in this file. */
function renderLynxBrief(head, body, camp) {
  const id = VIEW.briefId;
  // Reading a brief clears its dot. Done before the head is drawn, so its own tab never shows one.
  if (VIEW._docId === id && VIEW._doc) markBriefSeen(id);
  head.innerHTML = `
    ${paneBarHtml("Library")}
    <div class="pane-title"><div class="bcard-title camp-name" id="camp-heading" role="heading" aria-level="1">${escapeHtml(camp.name)}</div></div>
    <p class="pane-sub lynx-from">${AGENCY_MARK}From ${escapeHtml(AGENCY_NAME)}.</p>
    ${campTabsHtml(camp, id)}`;
  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });
  wireCampTabs(head, camp);

  if (VIEW._docId !== id) {
    body.innerHTML = `<div class="loader" role="status" aria-live="polite">${loaderMark()}
      <div class="loader-text"><div class="lbl">Opening the brief…</div></div></div>`;
    if (!VIEW._fetching) {
      VIEW._fetching = true;
      const myView = VIEW;
      Promise.all([agencyBriefDoc(id), agencyBriefFiles(id), agencyBriefFileBeats(id)])
        .then(([doc, files, beats]) => { if (VIEW === myView) { myView._docId = id; myView._doc = doc || null; myView._files = files; myView._fileBeats = beats; renderPane(); } })
        .catch(() => { if (VIEW === myView) { myView._docId = id; myView._doc = null; renderPane(); } });
    }
    return;
  }

  const doc = VIEW._doc;
  if (!doc) {
    body.innerHTML = `<div class="empty"><p>This brief isn't available any more.</p>
      <button type="button" class="ghost" id="lynx-brief-back">Go to Library</button></div>`;
    document.getElementById("lynx-brief-back").addEventListener("click", () => go({ kind: "library" }));
    return;
  }

  // The four things decision 5 allows, each only when non-empty. Every string
  // here was typed by a staff account and now renders inside a creator's own
  // app — escapeHtml() on all of it, same as every format below.
  const top = [
    doc.client?.name ? `<p class="bp-hint"><strong>Client:</strong> ${escapeHtml(doc.client.name)}</p>` : "",
    doc.client?.sells ? `<p class="bp-hint"><strong>What it sells:</strong> ${escapeHtml(doc.client.sells)}</p>` : "",
    doc.client?.audience ? `<p class="bp-hint"><strong>Audience:</strong> ${escapeHtml(doc.client.audience)}</p>` : "",
    Array.isArray(doc.client?.features) && doc.client.features.length
      ? `<p class="bp-hint"><strong>Features:</strong> ${escapeHtml(doc.client.features.join(" • "))}</p>` : "",
    doc.instructions ? `<p class="bp-hint"><strong>Instructions:</strong> ${escapeHtml(doc.instructions)}</p>` : "",
  ].filter(Boolean).join("");

  /* UPDATED BY THE AGENCY (owner, 2026-09-23: "allow the agency side the edit the scripts and
     briefs"). Staff can now rewrite a brief they already sent (app.js agStampDoc / agSend: Send to creators again), and
     the doc says when in updated_at — set only when something readable changed. Said once, under the
     title. A script this creator already added from this brief lives in their own library, which the
     agency cannot write, so it did NOT change: say that too, only when there is one. */
  const updatedOn = /^\d{4}-\d{2}-\d{2}/.test(String(doc.updated_at || "")) ? String(doc.updated_at).slice(0, 10) : "";
  const hasCopy = (ME.adaptations || []).some((a) => a.fromAgency?.briefId === id);
  const updated = updatedOn
    ? `<p class="bp-hint lynx-updated">Updated ${escapeHtml(updatedOn)}.${hasCopy ? " Copies you saved keep the version you saved." : ""}</p>`
    : "";
  const formats = Array.isArray(doc.formats) ? doc.formats : [];
  /* ONE FORMAT OPENS ITSELF; SEVERAL WAIT AS TILES — the Library's own rule (libraryItemHtml: "A single
     script opens expanded: you opened the video to read it. Several stay collapsed, because then the
     list IS the choice"). VIEW._openFid lives on this VIEW object, so it survives a repaint of the same
     view (Add to my library, a clip arriving) and resets when go() makes a new one. */
  if (VIEW._openFid === undefined) VIEW._openFid = formats.length === 1 ? lynxFid(formats[0], 0) : null;
  const named = doc.title ? `<p class="lynx-brief-name">${escapeHtml(doc.title)}</p>` : "";   // the page title is the brand now
  const facts = named + updated + top;
  const addable = formats.filter((f) => !f.from_scratch).length;   // one written from scratch has no video: no library entry
  body.innerHTML = `
    ${facts ? `<div class="section lynx-brief-head">${facts}</div>` : ""}
    ${lynxFilesHtml(VIEW._files)}
    ${addable > 1
      ? `<div class="bp-actions"><button type="button" class="btn" id="lynx-add-all">Save all ${addable}</button></div>`
      : ""}
    <div class="bp-list script-grid lynx-grid">${formats.map((f, i) => lynxFormatCardHtml(f, i, lynxFid(f, i) === VIEW._openFid, lynxBeatFiles(f, VIEW._files, VIEW._fileBeats), VIEW._files)).join("")}</div>
    <p class="note">Scripts Lynx sends you never count against your plan.</p>`;

  bindLynxBriefButtons(doc, formats, id);
  bindLynxFiles();
  bindLynxBeatFiles();
  lynxWatchClips(id);
}

/* THE BRIEF'S VIDEO, PLAYED THE WAY A CREATOR'S OWN SCRIPT PLAYS IT (owner, 2026-09-24: "make the
   videos the way it is on the actual user side, like native to lynxr"). A sent format carries
   `clip` and `cover`: the same public lynxr-clips / lynxr-covers objects a creator's own paste
   produces, named sha1(canonical url)[:20]. Campaign formats have them from the agency lane's read
   (app.js agencySendDoc copies them); pipeline/brief_clips.py fills them in on the Fly worker for
   any sent format without one. The doc is staff- and worker-written data, so only those two exact
   object shapes are trusted; anything else counts as no clip (and media-src would refuse it). */
const LYNX_CLIP_PREFIX = `${SB_PUBLIC_PREFIX}lynxr-clips/`;
const LYNX_COVER_PREFIX = `${SB_PUBLIC_PREFIX}lynxr-covers/`;
function lynxClipOf(f) {
  const u = String((f && f.clip) || "");
  return u.startsWith(LYNX_CLIP_PREFIX) && /^[0-9a-f]{20}\.mp4$/.test(u.slice(LYNX_CLIP_PREFIX.length)) ? u : "";
}
function lynxCoverOf(f) {
  const u = String((f && f.cover) || "");
  return u.startsWith(LYNX_COVER_PREFIX) && /^[0-9a-f]{20}\.jpg$/.test(u.slice(LYNX_COVER_PREFIX.length)) ? u : "";
}
/** True while the worker may still make this format a clip: a TikTok or Instagram link (the only
    hosts it downloads — SUPPORTED_HOSTS in pipeline/process_adaptations.py), no trusted clip yet,
    and not given up on (clip_state "failed", written by pipeline/brief_clips.py). */
function lynxClipPending(f) {
  const plat = platformOf((f && f.source_url) || "");
  return (plat === "TikTok" || plat === "Instagram") && !lynxClipOf(f) && f.clip_state !== "failed";
}

/** The key a format card is remembered by (VIEW._openFid, data-fid, and the panel's data-refid /
    the video's data-refvid, which openDisclosures uses to keep a playing video playing across a
    repaint). f.id is a uuid on a campaign brief and the video URL on a legacy one (briefSendDoc);
    the index is only a fallback for a doc that carries neither. */
function lynxFid(f, i) {
  return String(f.id || `i${i}`);
}

/** "The original" for one format — the regular card's details.ref-panel (see referenceHtml):
    - a trusted clip: refPlayHtml's own native player, the same function a creator's script uses;
    - no clip yet but one is coming: a line saying so and the link out, in the no-clip panel's shape;
    - no clip possible: refPlayHtml's own no-clip branch ("This one can only be watched on …").
    "" with no link at all, so refSplitHtml leaves the script on its own, as a regular card with no
    source. Never an embed (owner, 2026-09-24: "native to lynxr not like this screenshot"). */
function lynxRefPanelHtml(f, key) {
  const href = f.source_url ? safeUrl(f.source_url) : "";
  if (!href) return "";
  const clip = lynxClipOf(f);
  let play;
  if (clip) {
    play = refPlayHtml({ id: key, sourceUrl: f.source_url, source: { clip, cover: lynxCoverOf(f) } }, key);
  } else if (lynxClipPending(f)) {
    const plat = platformLabel(f.source_url);
    play = `<div class="ref-play ref-play-none lynx-clip-wait">
      <p class="bp-hint">Getting the video ready — it plays here in a few minutes.</p>
      <a class="ref-watch" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"
        >Watch it on ${escapeHtml(plat)} <span aria-hidden="true">↗</span></a>
    </div>`;
  } else {
    play = refPlayHtml({ sourceUrl: f.source_url, source: {} }, key);
  }
  return `<details class="bp-item ref-panel" open data-refid="${escapeHtml(key)}">
    <summary>
      <span class="bp-caret" aria-hidden="true">▸</span>
      <span class="bp-name">The original</span>
    </summary>
    <div class="bp-body">${play}</div>
  </details>`;
}

/** One format, read-only, AS THE CREATOR'S OWN SCRIPT CARD (owner, 2026-09-24: "have it be the
    regular ui pretty much, make the video on the right side"). The same markup as adaptationHtml's
    finished card — a .script-grid tile that opens into a full-width row, the script in .ref-main and
    "The original" beside it via refSplitHtml — so the regular CSS lays it out (video RIGHT at
    >=1180px, ABOVE below that) and wireAdaptationCards gives it the regular player behaviour.
    Read-only by construction: beatRow's `adid === undefined` guard emits no contenteditable, and
    nothing here carries data-adid, data-edit or an .ad-* button, so nothing record-specific in
    wireAdaptationCards can fire on it. Kept from the regular card: the hook card, "Your script",
    the beats, CTA and caption, the copy icon, the cover. Left out: edit in place, + add a beat,
    delete, revert, "Also write this for". Brief-only: the chip, Add to my library, filming notes. */
function lynxFormatCardHtml(f, i, open = false, onBeat = new Map(), files = []) {
  const silent = f.delivery === "silent";
  const carry = { do: "", show: "" };
  const fid = lynxFid(f, i);
  const key = `lynx:${fid}`;
  /* WRITTEN FROM SCRATCH (plan ~/.claude/plans/agency-note-images-and-scratch-formats.md): Lynx wrote it with no video
     (agencySendDoc sets from_scratch). No original to play or open, its SHOW lines print on spoken beats too (every
     line was written on purpose), and it is not offered for "Add to my library", whose entries are one per video. */
  const scratch = !!f.from_scratch;
  const href = f.source_url ? safeUrl(f.source_url) : "";
  const plat = f.source_url ? platformLabel(f.source_url) : scratch ? "script only" : "";
  const name = f.title || f.hook || "Untitled format";
  // No CTA line (owner, 2026-11-05: "completely remove the CTA"): one in a brief sent before that is not drawn,
  // copied or kept. A note's images: only those whose file is still in this brief's list, so a removed one never shows.
  const live = new Set((Array.isArray(files) ? files : []).map((x) => x && x.path).filter(Boolean));
  const noteImgs = (b) => (Array.isArray(b?.note_images) ? b.note_images : [])
    .filter((m) => m && live.has(m.path) && lynxIsNoteImg(m.path));
  const needs = Array.isArray(f.needs) && f.needs.length
    ? `<p class="bp-hint"><strong>Needs:</strong> ${escapeHtml(f.needs.join(" • "))}</p>` : "";
  const setup = [["Setting", f.setting], ["Lighting", f.lighting], ["Framing", f.framing], ["Audio", f.audio]]
    .filter(([, v]) => v)
    .map(([lbl, v]) => `<p class="bp-hint"><strong>${lbl}:</strong> ${escapeHtml(v)}</p>`).join("");
  const already = (ME.adaptations || []).find((a) => a.fromAgency?.formatId === f.id);
  const script = `
      ${needs}${setup}
      ${f.hook ? `<div class="bp-hook"><span class="bp-hook-lbl">${silent ? "Opening card" : "Hook"}</span>“<span class="bp-val bp-hookval">${escapeHtml(f.hook)}</span>”</div>` : ""}
      ${silent ? `<p class="bp-hint">No voiceover — put the SHOW line on screen at each beat.</p>` : `<div class="bp-heading">Your script</div>`}
      <ol class="bp-beats bp-notime">${(f.beats || []).map((b, bi) => beatRow(b, carry, silent, undefined, bi, lynxBeatFilesHtml(onBeat.get(bi)),
        { images: noteImgs(b), show: scratch })).join("")}</ol>
      ${onBeat.size ? `<p class="bp-msg" id="lynx-bfb-msg-${i}" role="status" aria-live="polite"></p>` : ""}
      ${f.caption ? `<p class="bp-hint"><strong>Caption:</strong> <span class="bp-val">${escapeHtml(f.caption)}</span></p>` : ""}
      ${f.note ? `<p class="bp-hint"><strong>Note:</strong> ${escapeHtml(f.note)}</p>` : ""}`;
  const foot = `
      <div class="bp-actions">
        ${scratch
          ? `<span class="bp-hint lynx-scratch-hint">Written by Lynx with no video, so it stays on this brief. Copy it to keep it.</span>`
          : already
          ? `<button type="button" class="btn" disabled>Saved ✓</button>
             <button type="button" class="linkish lynx-open-brand" data-fid="${escapeHtml(f.id)}">edit your copy</button>`
          : `<button type="button" class="btn lx-add" data-fid="${escapeHtml(f.id)}">Save a copy</button>`}
        <span class="bp-icons">
          <button type="button" class="ghost icon-only lx-copy" data-fid="${escapeHtml(f.id)}"
            aria-label="Copy this script" title="Copy this script">
            <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
              ><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
          </button>
        </span>
      </div>
      ${already ? `<p class="bp-hint">Saved to your ${escapeHtml(already.brandName || "")} folder — edit it there.</p>` : ""}`;
  const chip = already ? statusChip("good", "saved a copy", "saved") : statusChip("", "from Lynx", "");
  return `<details class="bp-item lynx-fmt"${open ? " open" : ""} data-fid="${escapeHtml(fid)}">
    <summary>
      <span class="bp-caret" aria-hidden="true">▸</span>
      ${thumbHtml(lynxCoverOf(f), name, f.source_url, { tile: true, kind: plat })}
      <span class="bp-name">${i + 1}. ${escapeHtml(name)}</span>
      ${chip}
      ${href ? openOriginalHtml(href, plat) : ""}
    </summary>
    <div class="bp-body">${refSplitHtml(null, script, foot, key, lynxRefPanelHtml(f, key))}</div>
  </details>`;
}

function bindLynxBriefButtons(doc, formats, briefId) {
  document.querySelectorAll(".lx-add").forEach((btn) => btn.addEventListener("click", () => {
    const f = formats.find((x) => x.id === btn.dataset.fid);
    if (!f) return;
    btn.disabled = true;
    // addAgencyFormat saves and repaints on success on its own; on a (rare,
    // click-raced) dupe it doesn't, so repaint here to show the real state.
    const r = addAgencyFormat(doc, f, briefId);
    if (!r.ok) renderPane();
  }));
  document.getElementById("lynx-add-all")?.addEventListener("click", (e) => {
    e.currentTarget.disabled = true;
    for (const f of formats) if (!f.from_scratch) addAgencyFormat(doc, f, briefId);
  });
  document.querySelectorAll(".lynx-open-brand").forEach((btn) => btn.addEventListener("click", () => {
    const f = formats.find((x) => x.id === btn.dataset.fid);
    const a = f && (ME.adaptations || []).find((x) => x.fromAgency?.formatId === f.id);
    if (a) go({ kind: "brand", id: a.brandId });
  }));

  const grid = document.querySelector("#pane-body .lynx-grid");
  if (!grid) return;
  /* THE REGULAR PLAYER WIRING, from the one function that wires a creator's own cards:
     stopSummaryLinks, lynxr's controls (wireRefControls), one video at a time, the beat that follows
     the playhead, click a beat to seek, closing "The original" stops it, and the floating corner
     player on phones (wireRefMini). Safe here: everything else it wires keys on data-adid,
     data-edit or an .ad-* button, and the brief's markup carries none of them (beatRow is called
     with no adid; the brief's own buttons are .lx-*). Then the Library's close animation. */
  wireAdaptationCards(grid);
  wireDisclosureMotion(grid);

  /* COPY — the regular card's icon and the regular clipboard text. scriptText() reads the same
     { hook, delivery, beats, cta, caption } shape addAgencyFormat saves, so this copies exactly what
     "Add to my library" would give. Casing is the source's: lowercase is CSS only. */
  grid.querySelectorAll(".lx-copy").forEach((btn) => btn.addEventListener("click", async () => {
    const f = formats.find((x) => x.id === btn.dataset.fid);
    if (!f) return;
    try {
      await navigator.clipboard.writeText(scriptText({
        brandName: doc.client?.name || "", sourceUrl: f.source_url || "",
        adaptation: { hook: f.hook, delivery: f.delivery, beats: f.beats, cta: "", caption: f.caption },
      }));
      const face = btn.innerHTML;
      btn.innerHTML = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        ><path d="M20 6L9 17l-5-5"/></svg>`;
      btn.classList.add("ok");
      setTimeout(() => { btn.innerHTML = face; btn.classList.remove("ok"); }, 1400);
    } catch { /* clipboard denied */ }
  }));

  /* ONE FORMAT OPEN AT A TIME — wireAdaptationCards' rule for the creator's own cards, which keys on
     data-adid and so does not reach these. A card closing stops and undocks its video, as a closing
     regular card does. `toggle` does not bubble, so the panel's own toggle never reaches a card's
     listener; setting .open on the others re-fires theirs, and they exit on the !open branch. */
  const cards = [...grid.querySelectorAll(":scope > details.lynx-fmt")];
  cards.forEach((card) => card.addEventListener("toggle", () => {
    if (!card.open) {
      stopRefVideos(card);
      undockRefMini(card);
      if (VIEW._openFid === card.dataset.fid) VIEW._openFid = null;
      return;
    }
    VIEW._openFid = card.dataset.fid;
    cards.forEach((other) => { if (other !== card) other.open = false; });
  }));
}

// ---------- the library record ----------
// One entry per video, keyed on canonical URL across the WHOLE account — not
// per brand. The same link sent for three brands is one row here that lists
// all three scripts.
function ensureLibraryItem(url, extra = {}) {
  const canon = canonUrl(url);
  const found = ME.library.find((l) => l.canon === canon);
  if (found) { Object.assign(found, extra); return { item: found, isNew: false }; }
  const item = {
    id: newId(), url, canon, platform: platformLabel(url),
    title: "", creator: "", caption: "",
    addedAt: new Date().toISOString(), ...extra,
  };
  ME.library.unshift(item);
  return { item, isNew: true };
}

/* == title resolution == */
/* ONE chain, used by every surface: the Library card, a standalone script
   card, and a row in the Trash. They disagreed before — three call sites,
   three orders — which is how one video could read as its caption in the
   Library and "Instagram post" in the bin.

   NOTHING DERIVED IS EVER STORED. A label computed here is computed again
   on the next paint; only a genuine caption is written to a record. Storing
   a derived label is precisely what froze "Instagram reel" onto 8 live
   records — see queueAdaptation. */

/** A stored title that is really a permalink.

    Not a hypothetical: the brief builder sets an adaptation's `title` to
    sourceLabel(item) at the moment it is written, and sourceLabel USED to
    return the URL when the caption had not loaded yet. So the string was
    saved into the record — and because it is a non-empty string, every
    `title || fallback` test in this file was satisfied by it and no fallback
    ever ran. The same value then rode into library entries rebuilt from
    adaptations (`title: a.title || ""`).

    Treating it as absent is what lets those records heal rather than keep the
    URL for good. Matched on the known video hosts only, so a caption that
    merely mentions a link is left alone. */
const URLISH_TITLE = /^(https?:\/\/)?(www\.|m\.)?(instagram\.com|tiktok\.com|youtube\.com|youtu\.be)\//i;

/** The labels this file GENERATES, recognised on the way back in.

    sourceLabel() has always produced "<Platform> <kind>", "Saved <kind>" and
    "@<handle> on <Platform>", and queueAdaptation used to write the result
    into the record. A stored one then satisfied every `title || fallback`
    test in this file and blocked hydrateScript()'s `!realTitle(a.title)`
    guard for good, so the row could never heal — the same shape of bug as
    URLISH_TITLE, one class wider. "Video by <handle>" is here too: it is
    yt-dlp's synthesised Instagram placeholder, and it arrives on
    source.meta.title whenever the post has no description (6 live records).

    Anchored, so a caption that merely CONTAINS "instagram post" is left
    alone. A caption that is exactly "Instagram post" is treated as absent,
    and the chain below then shows the video's own opening line, which is a
    better answer anyway. */
const PLACEHOLDER_TITLE = new RegExp(
  "^(?:(?:TikTok|Instagram|Facebook|YouTube)\\s+(?:reel|post|short|video)"
  + "|Saved\\s+(?:reel|post|short|video)"
  + "|@[A-Za-z0-9._]+\\s+on\\s+(?:TikTok|Instagram|Facebook|YouTube|Link)"
  + "|Video by\\s+\\S+)$", "i");

function realTitle(s) {
  const t = String(s || "").trim();
  return (URLISH_TITLE.test(t) || PLACEHOLDER_TITLE.test(t)) ? "" : t;
}

/** One line, no runs of whitespace, short enough for a card. */
const tidyTitle = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 90);

/** The caption the WORKER fetched, straight off the record — no network.
    yt-dlp prefers `description` over its "Video by <handle>" placeholder,
    but when the post has no description the placeholder survives, so it is
    filtered here too (realTitle covers it). */
function metaTitle(rec) {
  return realTitle(tidyTitle((((rec || {}).source || {}).meta || {}).title));
}

/** The video's OWN first words, when it has no caption at all.
    Costs nothing: the pipeline already stored the transcript and the shot
    list on this record. Spoken hook first, then the first transcript
    segment, then the first frame's on-screen text — which for a silent
    video IS what the video says. Anything under 8 characters is not a
    title, so it falls through rather than showing "Track". */
function ownWordsTitle(rec) {
  const src = (rec || {}).source || {};
  const sc = src.script || {};
  /* A SEGMENT IS A TUPLE, NOT AN OBJECT. pipeline/transcribe.py writes
     `[start, end, text]` (its `segments` list comprehension), and
     process_adaptations.py reads it back as `for st, en, txt in
     script["segments"]` — adaptationHtml destructures it the same way,
     `segs.map(([st, , txt]) => …)`. Reading `.text` off a tuple is undefined
     for every segment, so this rung never fired: a record with a transcript
     but no hook fell straight through to "Instagram reel", the exact string
     this resolver exists to remove. The object form is still accepted so a
     hand-built record does not silently go dark. */
  const segText = (s) => (Array.isArray(s) ? s[2] : (s || {}).text);
  const seg = (sc.segments || []).map(segText)
    .find((x) => String(x || "").trim());
  const shot = (src.shots || []).map((s) => (s || {}).onscreen_text)
    .find((x) => String(x || "").trim());
  const pick = tidyTitle(sc.hook) || tidyTitle(seg) || tidyTitle(shot);
  return pick.length >= 8 ? pick : "";
}

/** Every record made from this video — live and trashed, this account.
    Matched on libraryId OR canonical URL, because a trashed script outlives
    the library row it was made from and a sibling scripted for another
    brand carries the same source. The record we were handed comes first. */
function recordsForVideo({ item, rec }) {
  const canon = (item && item.canon)
    || (rec && rec.sourceUrl ? canonUrl(rec.sourceUrl) : "");
  const lid = (item && item.id) || (rec && rec.libraryId) || "";
  const mine = [...(ME.adaptations || []), ...(ME.trash || [])].filter((a) =>
    (lid && a.libraryId === lid)
    || (canon && a.sourceUrl && canonUrl(a.sourceUrl) === canon));
  return rec ? [rec, ...mine.filter((a) => a !== rec)] : mine;
}

/** "@handle on TikTok" — identity when we have no words.
    The handle comes from the URL or from the LIBRARY entry, which hydrate()
    fills from the page's og tags. NEVER from source.meta.creator: that is
    yt-dlp's `uploader_id`, which on both Instagram and TikTok is a numeric
    account id ("15453872790"), not a handle. Verified on the live rows. */
function handleLabel(url, lib) {
  const handle = (String(url || "")
    .match(/(?:tiktok\.com|instagram\.com)\/@([A-Za-z0-9._]+)/) || [])[1]
    || (lib && lib.creator) || "";
  return handle ? `@${handle} on ${(lib && lib.platform) || platformLabel(url)}` : "";
}

/** The honest floor: what the entry IS. Only reachable for a link the
    pipeline never fetched — a failed or still-queued send. The cover frame,
    the platform chip and the ↗ beside it are what tell two of these apart. */
function platformKindLabel(url, platform) {
  const kind = /\/reels?\//.test(url) ? "reel"
    : /instagram\.com\/p\//.test(url) ? "post"
    : /\/shorts\//.test(url) ? "short" : "video";
  return platform === "Link" ? `Saved ${kind}` : `${platform} ${kind}`;
}

/** THE chain. Give it a library entry, a script record, or both. */
function videoTitle({ item, rec } = {}) {
  const lib = item || (ME.library || []).find((l) =>
    (rec && rec.libraryId && l.id === rec.libraryId)
    || (rec && rec.sourceUrl && l.canon === canonUrl(rec.sourceUrl)));
  const url = (lib && lib.url) || (rec && rec.sourceUrl) || "";
  const recs = recordsForVideo({ item: lib, rec });
  const first = (fn) => {
    for (const r of recs) { const v = fn(r); if (v) return v; }
    return "";
  };
  return realTitle(lib && lib.title)          // a caption hydrate() stored
    || first((r) => realTitle(r.title))        // one a sibling record kept
    || first(metaTitle)                        // the worker's, no network
    || first(ownWordsTitle)                    // the video's own first words
    || handleLabel(url, lib)
    || platformKindLabel(url, (lib && lib.platform) || platformLabel(url));
}

/** THE VIDEO'S OWN LENGTH, in seconds, off whichever record for this video
 *  kept it — same walk as videoTitle, and for the same reason: fetch_meta()
 *  runs ONCE PER VIDEO and its result is written onto the REPRESENTATIVE
 *  record of the group (process_adaptations.py, `rep.setdefault("source",
 *  {})["meta"]`), so a video scripted for three companies has the number on
 *  one of the three records and not the other two.
 *
 *  Three sources, best first. `source.duration` is the one that actually
 *  covers the corpus: the pipeline writes it from the Whisper pass for every
 *  video it transcribes (fresh or cached), so it is present whenever a script
 *  exists at all. `meta.duration` is yt-dlp's and is missing wherever
 *  fetch_meta failed. Measured against the live database 2026-08-18:
 *  19 of 23 distinct videos resolve a length this way.
 *
 *  0 is NOT a length. A video the pipeline never read has no duration, and
 *  "0:00" would state a measurement we do not have. */
function videoSeconds({ item, rec } = {}) {
  for (const r of recordsForVideo({ item, rec })) {
    const src = r.source || {};
    const d = Number(src.duration) || Number((src.meta || {}).duration)
      || Number((src.script || {}).duration);
    if (d > 0) return d;
  }
  return 0;
}

/** THE VIDEO'S PUBLIC VIEW COUNT, and WHEN it was measured — same walk as
 *  videoSeconds and for the same reason: fetch_meta() runs once per video and
 *  writes onto one record of the group, not all of them.
 *
 *  The counts are real now (2026-09-12). `source.meta.views` is None when the
 *  pipeline has no count, never a stored 0 standing in for one. TikTok's comes
 *  free from yt-dlp at paste; Instagram's is a paid Apify lookup made on the
 *  worker's idle sweep a minute or two after the script lands, then refreshed
 *  weekly for a month and monthly after. `source.meta.metricsAt` is when THIS
 *  count was measured, so the card can say how old the number is.
 *
 *  0 is still treated as ABSENT: absent is stored as null, and a genuine
 *  zero-view paste is not worth a badge.
 *
 *  Of several records carrying a count, the most recently measured wins. The
 *  walk also reports whether any record is a finished script and when the
 *  newest finished one was added, which is what decides between "on its way"
 *  and "no public count" when there is no number at all. */
const VIEWS_FRESH_MS = 8 * 24 * 3600 * 1000;   // weekly paid refresh + a day
const VIEWS_PENDING_MS = 24 * 3600 * 1000;     // the pipeline's paid retry window
function videoViewsInfo({ item, rec } = {}) {
  let done = false, addedT = 0;
  let views = 0, at = "", t = -1;
  for (const r of recordsForVideo({ item, rec })) {
    if (r.status === "done") {
      done = true;
      const a = new Date(r.addedAt).getTime();
      if (a > addedT) addedT = a;
    }
    const meta = (r.source || {}).meta || {};
    const v = Number(meta.views);
    if (!(v > 0)) continue;
    const mt = new Date(meta.metricsAt).getTime() || 0;
    if (mt > t) { views = v; at = meta.metricsAt || ""; t = mt; }
  }
  return views > 0 ? { views, at, t, done, addedT } : { views: 0, at: "", t: 0, done, addedT };
}
function videoViews({ item, rec } = {}) { return videoViewsInfo({ item, rec }).views; }

/** "today", "Aug 19", or "Aug 19, 2025" across a year boundary. Empty for a
 *  date we cannot read, so the caller can say "date unknown" instead. */
function asOfLabel(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "today";
  const opts = { month: "short", day: "numeric" };
  if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("en-US", opts);
}

/** THE NUMBER ONLY — "1", "27", "12k", "1.2m". Nothing at all for 0, see
 *  videoViews.
 *
 *  IT BRIEFLY CARRIED ITS OWN UNIT ("27 views"), because a bare small integer
 *  beside a timestamp is unreadable: the owner's card came back as
 *  `script ready  27  0:17` and the honest question was "what does the 27
 *  mean". The unit is still there twice over — an eye icon for the eye, and the
 *  word itself in the accessible name (see metaFactsHtml) — so the visible
 *  string no longer has to repeat it.
 *
 *  Worth remembering that the fixtures which missed the original defect only
 *  ever seeded 191k and 1.2m: magnitudes that self-describe because of the
 *  suffix, while the ONE non-zero value in the real database is 27. A fixture
 *  that exercises only the comfortable case proves nothing about the
 *  uncomfortable one. */
function viewsLabel(n) {
  const v = Number(n) || 0;
  if (v <= 0) return "";
  if (v < 1000) return String(v);
  /* 999500, not 1e6: at 999,999 the `k` branch rounds to 1000 and the label
     came out "1000k". Anything that would round past 999k belongs a unit up. */
  if (v < 999500) return `${(v / 1000).toFixed(v < 10000 ? 1 : 0)}k`.replace(".0k", "k");
  return `${(v / 1e6).toFixed(1)}m`.replace(".0m", "m");
}

/* THE EYE IS THE UNIT, for sighted readers. It is the same lens-and-pupil the
   gate's show-password toggle draws, so it is a shape already in this app
   rather than a new one — two paths, which is all that survives at 13px.
   It is aria-hidden and the WORD goes in the accessible name instead: an icon
   is not a label. Singular matters there and only there, because 0 is never
   drawn as a number and a compacted value is never 1. The no-count dash wears
   the same eye, so "no views" and "views" read as one fact in two states. */
const EYE_SVG = `<svg class="ico-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
    ><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;

/** THE VIEWS FACT, in one of three states.
 *  - A count: eye + number. Measured more than VIEWS_FRESH_MS ago (or with no
 *    date) adds a clock; the tooltip and the accessible name carry "as of
 *    <date>", and the opened card prints it (tiles hide .lib-asof).
 *  - A finished script with no count: a muted eye + dash, so absence reads as
 *    a fact rather than as a rendering gap.
 *  - Anything still queued, writing or failed with no count: nothing. */
function viewsFactHtml({ item, rec } = {}) {
  const info = videoViewsInfo({ item, rec });
  if (info.views > 0) {
    const asOf = asOfLabel(info.at);
    const dated = !info.t || Date.now() - info.t > VIEWS_FRESH_MS;
    const when = asOf ? `as of ${asOf}` : "date unknown";
    return `<span class="lib-stat lib-views${dated ? " lib-views-dated" : ""}" title="${escapeHtml(when)}">`
      + EYE_SVG
      + escapeHtml(viewsLabel(info.views))
      + (dated ? `<svg class="ico-clock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>` : "")
      + (asOf ? `<span class="lib-asof" aria-hidden="true">· as of ${escapeHtml(asOf)}</span>` : "")
      + `<span class="sr-only"> ${info.views === 1 ? "view" : "views"}, ${escapeHtml(when)}</span>`
      + `</span>`;
  }
  if (info.done) {
    const url = (rec && rec.sourceUrl) || (item && item.url) || "";
    const why = (platformOf(url) && info.addedT && Date.now() - info.addedT < VIEWS_PENDING_MS)
      ? "View count on its way" : "No public view count for this video";
    return `<span class="lib-stat lib-views lib-views-none" title="${why}">${EYE_SVG}`
      + `<span aria-hidden="true">—</span><span class="sr-only"> ${why}</span></span>`;
  }
  return "";
}

/** THE TWO FACTS UNDER A CARD'S TITLE — views, then length — as ONE group
 *  pushed to the right of the row, with the status chip left against the other
 *  edge. The gap between the two does the separating: left-packed, the whole
 *  row clumped into the first third of the card and left dead space beside it,
 *  and `27 0:17` read as a single run of characters.
 *
 *  One builder for both card kinds so a library tile and a brand-page tile can
 *  never drift. Each fact is omitted entirely when we do not have it, so the
 *  row is short and true rather than padded with dashes; in practice views is
 *  empty on almost every card (see videoViews) and length is present on most.
 *
 *  NO SEPARATOR CHARACTER between the two. A middot lived here for one
 *  revision, back when the row was left-packed and needed it; with the row
 *  split and the eye anchoring the views, whitespace is enough — and
 *  punctuation the eye does not need is punctuation a screen reader has to
 *  skip. */
function metaFactsHtml({ item, rec } = {}) {
  if(rec?.noteKind === "campaign_template")return "";
  const views = viewsFactHtml({ item, rec });
  const len = lengthLabel(videoSeconds({ item, rec }));
  if (!views && !len) return "";
  return `<span class="meta-facts">`
    + views
    + (len ? `<span class="lib-stat lib-len"><span class="sr-only">Length </span>${escapeHtml(len)}</span>` : "")
    + `</span>`;
}

/** THE WAY OUT TO THE ORIGINAL VIDEO. Off the cover and into the meta row, so
 *  the cover carries exactly one badge.
 *
 *  The accessible name is where the platform went when the chip was removed:
 *  "Open the original video on TikTok" costs no pixels and keeps the one fact
 *  the card no longer states out loud. `title` matches it for a mouse. The ↗
 *  is aria-hidden so the glyph is not read as a character on top of the name.
 *  Its hit area is CSS's problem — see .bp-open in the grid section. */
function openOriginalHtml(href, platform) {
  const where = platform && platform !== "Link" ? ` on ${platform}` : "";
  const label = `Open the original video${where}`;
  return `<a class="bp-open" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"
    title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"><span aria-hidden="true">↗</span></a>`;
}

/** m:ss. Rounded BEFORE the split, or a 59.7-second video reads "0:60". */
function lengthLabel(seconds) {
  const t = Math.round(Number(seconds) || 0);
  if (t <= 0) return "";
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** What a saved VIDEO is called. */
function sourceLabel(item) { return videoTitle({ item }); }
/* == end title resolution == */

// ---------- the composer ----------
// Paste a link at the foot of a brand and it becomes that brand's next script.
// A link is often worth remaking for more than one company, so the brand you
// are standing in is pre-ticked and the rest are one click away — one send,
// one library entry, a separate script per company.
let COMPOSE_FOR = null;      // Set of brand ids; null means "just this brand"

// The free tier — 3 scripts in any rolling 7 days since 21 September 2026 —
// and the numbers this page shows before the server has told it otherwise.
// Four model calls each, three of them Opus, so this is a spend limit before it
// is a product rule. The database's copy (lynxr_billing_plans 'free') is the
// one that counts: the WORKER charges against that ledger before it spends
// anything. Keep the two in step, and remember a single account can
// legitimately be granted more, which is why nothing below prints these
// constants once my_allowance() has answered.
const SCRIPT_CAP = 3;
const SCRIPT_PERIOD_DAYS = 7;
// Counted against the allowance whether or not the creator still has it. Every
// one of these was four model calls that were actually paid for, so deleting a
// script must not hand the money back — otherwise 50 is not a limit, it is a
// limit on how many you keep. Deleted scripts go to the trash rather than
// vanishing, so this is just "everything ever made".
//
// THIS IS THE FALLBACK NOW, NOT THE NUMBER. It counts rows in ME — the blob the
// creator owns and PATCHes whole on every save — so it can be set to anything
// from a console, and it was three separate ways around the trial. The real
// count lives in lynxr_script_charges, a table no creator can write, and
// reaches this page only through my_allowance(). Use scriptRoom()/scriptGrant()
// below rather than either of these two directly.
// A script copied in from a Lynx brief (addAgencyFormat, below) is written
// straight to status:"done" — it never went through the worker and never will
// — so it must not count toward either fallback meter, or copying five agency
// scripts would make a free creator's rail read "5/3" for the first second of
// every page load, before my_allowance() overwrites it with the real (and
// correctly agency-blind) server number.
const isAgencyCopy = (a) => !!(a && a.fromAgency);
const scriptsUsed = () => (ME.adaptations || []).filter((a) => !isAgencyCopy(a)).length
  + (ME.trash || []).filter((a) => !isAgencyCopy(a)).length;
// The same fallback count, scoped to the free tier's rolling window.
const scriptsUsedWindow = () => {
  const since = Date.now() - SCRIPT_PERIOD_DAYS * 864e5;
  return [...(ME.adaptations || []), ...(ME.trash || [])]
    .filter((a) => !isAgencyCopy(a) && Date.parse(a.addedAt || "") > since).length;
};

/* WHAT THE SERVER SAYS THIS ACCOUNT HAS SPENT.
   `null` until my_allowance() has answered once — which is also where it stays
   on a database that has not had supabase/allowance_ledger.sql applied yet (the
   RPC 404s) and on a creator who is offline. Every read falls back to the local
   count in that case, so the rail keeps working exactly as it did before rather
   than showing a blank or a zero.

   Once a real number has landed it is KEPT through a later failure: a stale
   server number is closer to the truth than the local one, which the creator
   can edit. */
let ALLOWANCE = null;  // { used, granted, periodDays, plan, dailyMax, used24h, nextRoomAt } or null
// The profiles table's rows (null = not loaded, or supabase/profiles.sql not applied: the profile steps then do not apply),
// and the in-memory copy of "the setup window already opened in this tab" for when sessionStorage is blocked.
let PROFILES = null; let SETUP_SEEN_MEM = false;
// The tracked videos (each with its lynxr_post_views snapshots) and the daily follower counts: null until first read.
// POSTS_STATE: idle | loading | ok | error. Both tables are written by the pipeline only; a creator can only read them.
let POSTS = null; let FOLLOWERS = null; let POSTS_STATE = "idle";
let COACH = null;           // my_coach(): { tier, state, not_yet, median_views, working_on, posts } trimmed to this creator's depth by the database, or { missing: true } when the SQL is not applied
let COACH_PREVIEW = false;  // set only inside the localhost ?obtest=1 block, so the dev preview can paint the coach while COACH_APP_LIVE is off
let HOOK_CHECK_PREVIEW = false;  // set only inside the localhost ?obtest=1 block (&hookcheck=pass|below), so the dev preview can paint the hook-rules line while HOOK_CHECK_APP_LIVE is off
let SHOWCASE_ME = null;     // { featured, changed_at, approved: [post ids] } from my_showcase(), or { missing: true } when the SQL is not applied
let INSIGHTS_ME = null;     // { platforms: {instagram, tiktok}, connected: [{platform, handle, since, status}] } from my_insights(), or { missing: true } when the SQL is not applied
let INSIGHTS_OWNER = null, CONNECTED_EVIDENCE = null, CONNECTED_EVIDENCE_ERROR = null;
let INSIGHTS_NOTE = null;   // { text, tone } shown inside the Connected accounts card until the creator acts: where they landed, and what happened
// The sidebar walkthrough: TOUR is the live run (null = none), SETUP_DECIDED turns true once the setup stepper has either
// opened or been ruled out for this visit (the tour never starts before that), TOUR_TIMER holds the pending start.
let TOUR = null; let TOUR_TIMER = null; let SETUP_DECIDED = false;

/** How many more scripts this account may write, and out of how many.
    A COURTESY, not the enforcement point — the worker charges against the
    ledger before it spends anything, and refuses there. But a courtesy that
    lies to a paying creator is worse than none, so it reads the server's
    numbers whenever it has them. */
const scriptGrant = () => (ALLOWANCE ? ALLOWANCE.granted : SCRIPT_CAP);
const scriptPeriod = () => (ALLOWANCE ? ALLOWANCE.periodDays : SCRIPT_PERIOD_DAYS);

/* THE WALL SENTENCE, IN ONE PLACE.

   TWO DIFFERENT WALLS EXIST AND THEY MUST NOT SHARE A SENTENCE. A free
   creator at 3 of 3 this week can do something about it, and is pointed at
   Plan. A pro creator at 150 of 150 has hit FAIR USE and cannot buy their way
   out — that wall is about the rolling window reopening, and telling them to
   upgrade would be both wrong and insulting. Both windows roll now, so the
   ledger's `plan` is what tells the two apart, not `period_days`.

   Note it says "rolling 30 days", never "this month": the window does not
   align with the billing date, and /pricing/ and /terms/ both say so. */
function quotaWallText() {
  const grant = scriptGrant();
  const period = scriptPeriod();
  const free = !ALLOWANCE || (ALLOWANCE.plan || "free") === "free";
  const when = unlockWhen(ALLOWANCE?.nextRoomAt);
  // The 24-hour ceiling first: it is the one that binds when both do, and a
  // pro creator at 30 in a day still has room in their 30-day window.
  if (ALLOWANCE && ALLOWANCE.dailyMax > 0 && ALLOWANCE.used24h >= ALLOWANCE.dailyMax)
    return `That's ${ALLOWANCE.dailyMax} scripts in the last 24 hours — the most your plan writes in a day. There's room again ${when ? `on ${when}` : "within 24 hours"}; nothing you've written is gone.`;
  if (free && period > 0)
    return `That's this week's ${grant} free scripts. ${when ? `Your next one unlocks on ${when}` : `Each one frees up ${period} days after you wrote it`} — or see Plan in the menu for pro. Nothing you've written is gone.`;
  return period > 0
    ? `That's all ${grant} scripts for the last ${period} days. ${when ? `There's room again on ${when}` : "The window rolls, so room comes back as older scripts age out"} — nothing you've written is gone.`
    : `That's all ${grant} scripts. See Plan in the menu for what's next.`;
}
/* Room is the smaller of the window's and the 24-hour ceiling's: a pro creator
   with 120 left this month but 30 written today has none right now. */
const scriptRoom = () => (ALLOWANCE
  ? Math.min(Math.max(ALLOWANCE.granted - ALLOWANCE.used, 0),
             ALLOWANCE.dailyMax > 0 ? Math.max(ALLOWANCE.dailyMax - ALLOWANCE.used24h, 0) : Infinity)
  : SCRIPT_CAP - scriptsUsedWindow());
/** allowance_state()'s next_room_at as "Tue 29 Sep, 3:14 pm", or "" when
    nothing binds or the server predates the field. */
function unlockWhen(iso) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short",
                                                  hour: "numeric", minute: "2-digit" });
}

/** Ask the server for the two numbers. Silent on failure by design: this runs
    on sign-in, after every send and on tab focus, and a creator does not need
    to be told that a counter refreshed late. */
async function refreshAllowance() {
  let r;
  try {
    r = await sbFetch("/rest/v1/rpc/my_allowance", { method: "POST", body: "{}" });
  } catch { return; }                        // RPC not applied yet, or offline
  const granted = Number(r?.granted);
  const used = Number(r?.used);
  // A half-answer is worse than no answer: keep whatever we had rather than
  // painting NaN into the rail.
  if (!Number.isFinite(granted) || !Number.isFinite(used)) return;
  /* period_days was already in my_allowance()'s answer and was being thrown
     away here. It is what tells a LIFETIME allowance from a ROLLING one, and
     therefore which of the two walls quotaWallText() should show — 0 means
     "that's all there is", >0 means "room comes back". Defaults to 0 so an
     older RPC that omits it reads as lifetime (free was, until 21 September
     2026; it is 3 per rolling 7 days now). */
  ALLOWANCE = { used, granted, periodDays: Number(r?.period_days) || 0,
                plan: typeof r?.plan === "string" ? r.plan : "free",
                dailyMax: Number(r?.daily_max) || 0, used24h: Number(r?.used_24h) || 0,
                nextRoomAt: typeof r?.next_room_at === "string" ? r.next_room_at : null };
  renderSide();
}

/* ---------- SETUP, PROFILES AND THE GOAL: data layer ----------
   Plan: ~/.claude/plans/lynxr-onboarding-and-post-tracking.md (Phase A, as revised by the owner 2026-10-01: ACCOUNT FIRST).
   The account exists before any question is asked, so every answer is saved straight to its place:
   - the creator's own row (ME.priority, ME.goal, ME.setup), written through save() like everything else;
   - lynxr_profiles (PROFILES), a table the creator can read but never write: verification state must not be
     theirs to set, so every change goes through an RPC (the database also makes the bio code). */

const PLAT_NAME = { tiktok: "TikTok", instagram: "Instagram" };

/** Every profile read asks for these. scan_state / scan_state_at (whether lynxr can read a verified profile's videos; plan
    ~/.claude/plans/tracking-always-works.md) are added while PROFILE_SCAN_COLS is true; a 400 (the column is not there yet)
    turns it off for this page load and the read is repeated without them, so a missing column never empties the list. */
const PROFILE_COLS = "platform,handle,verify_code,verified_at,status,verify_tries,last_checked_at,check_requested_at,last_scan_ok_at";
let PROFILE_SCAN_COLS = true;
const profilesRead = () => sbFetch(`/rest/v1/lynxr_profiles?select=${PROFILE_COLS}${PROFILE_SCAN_COLS ? ",scan_state,scan_state_at" : ""}&order=added_at.asc`);

/** The creator's profiles, from the table. Silent on failure: with the SQL not applied, or offline, the old
    value (null at first) stays and the profile steps simply do not apply. */
async function refreshProfiles() {
  if (!ONBOARD_LIVE) return;
  try {
    let rows;
    try { rows = await profilesRead(); } catch (e) {
      if (!PROFILE_SCAN_COLS || !/^400\b/.test(String(e?.message || ""))) throw e;
      PROFILE_SCAN_COLS = false;       // supabase/profile_scan_state.sql not run yet: read what there is, stop asking
      rows = await profilesRead();
    }
    if (Array.isArray(rows)) PROFILES = rows;
  } catch { /* keep the old value */ }
  if (typeof paintProfiles === "function") paintProfiles();
  if (typeof paintInsightsCard === "function") paintInsightsCard();
  if (typeof paintSetupDue === "function") paintSetupDue();
  if (typeof paintHome === "function") paintHome();
  if (typeof paintLinkWall === "function") paintLinkWall();
  if (typeof paintPosts === "function") paintPosts();
}

/** A username out of what a person typed or pasted: "@Name", "name", a profile link. Pure.
    -> { ok: true, platform: "tiktok" | "instagram" | null, handle } or { ok: false, why }. */
function parseHandle(raw, platform = null) {
  let s = String(raw || "").trim();
  if (!s) return { ok: false, why: "shape" };
  if (/^https?:\/\//i.test(s) || /(^|\.)(tiktok|instagram)\.com\b/i.test(s) || /\.[a-z]{2,}\//i.test(s)) {
    let u;
    try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return { ok: false, why: "shape" }; }
    const host = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
    const segs = u.pathname.split("/").filter(Boolean);
    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
      const at = segs.find((x) => x.startsWith("@"));
      if (!at) return { ok: false, why: "post" };
      platform = "tiktok"; s = at;
    } else if (host === "instagram.com") {
      const first = (segs[0] || "").toLowerCase();
      if (!first || ["p", "reel", "reels", "tv", "stories", "explore", "accounts"].includes(first)) return { ok: false, why: "post" };
      platform = "instagram"; s = first;
    } else return { ok: false, why: "host" };
  }
  const h = s.replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(h)) return { ok: false, why: "shape" };
  return { ok: true, platform, handle: h };
}

const HANDLE_WHY = {
  shape: "That doesn't look like a username.",
  host: "TikTok or Instagram only.",
  post: "That's a video link — use the profile link or @name.",
  bad_handle: "That doesn't look like a username.",
  wrong_tiktok: "That's an Instagram link — this one is for TikTok.",
  wrong_instagram: "That's a TikTok link — this one is for Instagram.",
  taken: "Another lynxr account verified that profile. Email hello@lynxr.io if it's yours.",
  too_many_profiles: "That's 4 profiles — remove one in Settings first.",
  too_many: "That's too many checks for this profile — email hello@lynxr.io.",
  no_profile: "That profile isn't waiting for a check.",
  network: "Couldn't save that — try again.",
};

/** The metric the goal is about: the priority picked, else the goal's own, else null (nothing chosen yet). */
const goalMetric = () => (GOAL_KINDS[ME.priority] ? ME.priority : GOAL_KINDS[ME.goal?.metric] ? ME.goal.metric : null);

/** What an older build stored, in the UGC vocabulary. views -> perform, followers -> grow, engagement -> grow; a goal whose
    metric no longer fits is cleared (engagement was likes per video, which no UGC priority measures), and so is a goal that
    belongs to a different priority than the one picked. A cleared goal's step is asked again. Returns whether anything
    changed, so the caller saves only then. Pure apart from ME. */
function migrateUgc() {
  let changed = false;
  const clearGoal = () => {
    ME.goal = null;
    if (ME.setup?.steps) delete ME.setup.steps.goal;
    changed = true;
  };
  if (ME.priority && LEGACY_PRIORITY[ME.priority]) { ME.priority = LEGACY_PRIORITY[ME.priority]; changed = true; }
  else if (ME.priority && !GOAL_KINDS[ME.priority]) { ME.priority = null; changed = true; }
  const g = ME.goal;
  if (g !== null && g !== undefined) {
    if (!g || typeof g !== "object") clearGoal();
    else if (g.metric === "engagement") clearGoal();
    else {
      const m = LEGACY_PRIORITY[g.metric] || g.metric;
      if (!GOAL_KINDS[m] || !GOAL_KINDS[m].steps.includes(Number(g.target))) clearGoal();
      else {
        if (m !== g.metric) { g.metric = m; changed = true; }
        if (ME.priority && ME.priority !== m) clearGoal();
      }
    }
  }
  return changed;
}

/** The text on a goal chip: "1" "3" "5" "10+" / "$100" ... "$1k+" / "1k" "10k" "100k" "1m". */
function goalChipLabel(n, metric = goalMetric()) {
  if (metric === "deals") return n >= 10 ? "10+" : String(n);
  if (metric === "rate") return n >= 1000 ? "$1k+" : `$${n}`;
  return viewsLabel(n);
}
/** The goal said back as a phrase: "5 brand deals a month", "$500 a video", "10k views on each video", "10k followers". */
function goalLabel(n, metric = goalMetric()) {
  switch (metric) {
    case "deals": return `${goalChipLabel(n, "deals")} brand ${n === 1 ? "deal" : "deals"} a month`;
    case "rate": return `${goalChipLabel(n, "rate")} a video`;
    case "perform": return `${viewsLabel(n)} views on each video`;
    case "grow": return `${viewsLabel(n)} followers`;
    default: return "";
  }
}
/** The question that asks for the goal, and the line under it. */
const GOAL_ASK = {
  deals:   ["How many brand deals a month?", "Your goal. You can change it in Settings."],
  rate:    ["What rate per video are you aiming for?", "In US dollars. You can change it in Settings."],
  perform: ["How many views on each video?", "Your goal. You can change it in Settings."],
  grow:    ["How many followers are you aiming for?", "Across your own accounts. You can change it in Settings."],
};

function setGoal(n) {
  const metric = goalMetric();
  ME.goal = n && metric ? { metric, target: n, at: new Date().toISOString() } : null;
  setupMark("goal", "done");
  save();
}
/** The main priority. A goal under another priority means nothing under a new one, so it is cleared and its step asked again. */
function setPriority(p) {
  if (!GOAL_KINDS[p]) return;
  ME.priority = p;
  if (ME.goal && ME.goal.metric !== p) {
    ME.goal = null;
    if (ME.setup?.steps) delete ME.setup.steps.goal;
  }
  setupMark("priority", "done");
  save();
}

/* ---- brand deals (self-logged) and the current rate (self-reported): both live in the creator's own row, no SQL ---- */

/** The deals logged in the current calendar month (local time). */
function dealsThisMonth(now = new Date()) {
  return (Array.isArray(ME.deals) ? ME.deals : []).filter((d) => {
    const t = new Date(d?.at);
    return !isNaN(t.getTime()) && t.getFullYear() === now.getFullYear() && t.getMonth() === now.getMonth();
  }).length;
}
/** Log one deal; the brand is optional and at most 60 characters. Returns the entry. */
function logDeal(brand) {
  const entry = { at: new Date().toISOString(), brand: String(brand || "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, 60) };
  ME.deals = [...(Array.isArray(ME.deals) ? ME.deals : []), entry].slice(-DEALS_KEEP);
  save();
  return entry;
}
/** Take the last logged deal back. Returns the entry removed, or null. */
function undoDeal() {
  if (!Array.isArray(ME.deals) || !ME.deals.length) return null;
  const gone = ME.deals[ME.deals.length - 1];
  ME.deals = ME.deals.slice(0, -1);
  save();
  return gone;
}
/** The current rate per video in whole US dollars, or null to clear it. Returns whether it was accepted. */
function setRate(raw) {
  const t = String(raw ?? "").trim();
  if (!t) { ME.rate = null; save(); return true; }
  const n = Math.round(Number(t.replace(/[$,\s]/g, "")));
  if (!Number.isFinite(n) || n < 1 || n > 1000000) return false;
  ME.rate = { usd: n, at: new Date().toISOString() };
  save();
  return true;
}
const rateNow = () => (ME.rate && Number(ME.rate.usd) > 0 ? Number(ME.rate.usd) : null);

/** One RPC on the profiles table. A failure is an answer, never a throw. */
async function profileRpc(fn, args, ownerId = SB_UID) {
  try {
    const result=await sbFetch(`/rest/v1/rpc/${fn}`, { ownerId, method: "POST", body: JSON.stringify(args) });
    if(ownerId)assertCreatorOwner(ownerId);
    return result;
  } catch { return { ok: false, why: "network" }; }
}

/** Add a profile (the database makes its bio code). `platform` is the screen's own platform: a link for the
    other one is refused. -> { ok, verify_code, ... } or { ok: false, why }. */
async function saveProfile(platform, raw) {
  const p = parseHandle(raw, platform);
  if (!p.ok) return p;
  if (p.platform && p.platform !== platform) return { ok: false, why: `wrong_${platform}` };
  const r = await profileRpc("set_my_profile", { p_platform: platform, p_handle: p.handle });
  if (r && r.ok) await refreshProfiles();
  return r || { ok: false, why: "network" };
}

async function removeProfile(platform, handle) {
  const r = await profileRpc("remove_my_profile", { p_platform: platform, p_handle: handle });
  await refreshProfiles();
  return r === true;
}

/** Ask the worker to look at a profile's bio now. It answers within minutes (TikTok) — the extra refreshes
    pick the verdict up without the creator reloading. */
async function checkProfile(platform, handle) {
  const r = await profileRpc("request_profile_check", { p_platform: platform, p_handle: handle });
  if (r && r.ok) { refreshProfiles(); setTimeout(refreshProfiles, 90e3); setTimeout(refreshProfiles, 360e3); }
  return r || { ok: false, why: "network" };
}

/* ---- the setup state ---- */

/** Record one step: "done" | "skipped" | "later". The caller save()s. */
function setupMark(id, value) {
  if (!ME.setup || typeof ME.setup !== "object") ME.setup = { v: 1, steps: {}, at: null };
  if (!ME.setup.steps || typeof ME.setup.steps !== "object") ME.setup.steps = {};
  ME.setup.steps[id] = value;
  ME.setup.at = new Date().toISOString();
}

/** A step's state: what was recorded, else what the data already shows, else null (still to ask). */
function setupStatus(id) {
  // A bio code cannot be skipped: only the data answers it. The username screens can (profiles are optional, 2026-10-03),
  // and the goal and priority screens too.
  const rec = SETUP_ALL_MANDATORY.includes(id) ? null : ME.setup?.steps?.[id];
  if (rec) return rec;
  if (id === "priority") return ME.priority ? "done" : null;
  if (id === "goal") return ME.goal ? "done" : null;
  if (id === "tiktok" || id === "instagram") return (PROFILES || []).some((p) => p.platform === id) ? "done" : null;
  if (id === "tiktok_code" || id === "instagram_code") {
    const plat = id.replace("_code", "");
    return (PROFILES || []).some((p) => p.platform === plat && p.verified_at) ? "done" : null;
  }
  if (ONBOARD_V2_LIVE) {
    if (id === "paste") return ME.setup?.steps?.paste || (scriptsUsed() > 0 ? "done" : null);   // scriptsUsed() already leaves agency copies out
    if (id === "link") return (PROFILES || []).some((p) => p.platform === "tiktok") ? "done" : null;
  }
  return null;
}

/** Does this step exist for this account right now? The goal needs a priority; the profile steps need the table; a code screen
    needs a profile. */
function setupApplies(id) {
  if (id === "goal") return !!GOAL_KINDS[ME.priority];          // the goal is asked about the priority picked: no priority, no goal question
  if (id === "tiktok" || id === "instagram") return Array.isArray(PROFILES);
  if (id === "tiktok_code" || id === "instagram_code") {
    const plat = id.replace("_code", "");
    return Array.isArray(PROFILES) && PROFILES.some((p) => p.platform === plat);
  }
  if (ONBOARD_V2_LIVE && id === "link") return Array.isArray(PROFILES);
  return true;                                                  // priority, and v2's paste and win
}
/* What counts as "left to do" (the Settings dot, the Finish setup card, whether the overlay opens by itself): the priority, the goal
   that follows it, and the bio code of a username that was entered. The username screens are asked in the stepper but never counted:
   profiles are optional (owner 2026-10-03). */
const SETUP_COUNTED = ["priority", "goal", "tiktok_code", "instagram_code"];
const setupPending = () => SETUP_COUNTED.filter((id) => setupApplies(id) && !setupStatus(id));
const setupUnfinished = () => ONBOARD_LIVE && setupPending().length > 0;

/* Has the overlay already opened by itself in this tab? (sessionStorage, with an in-memory copy.) */
function setupSeen() {
  try { if (sessionStorage.getItem(SETUP_SEEN_KEY) === "1") return true; } catch {}
  return SETUP_SEEN_MEM;
}
function markSetupSeen() {
  SETUP_SEEN_MEM = true;
  try { sessionStorage.setItem(SETUP_SEEN_KEY, "1"); } catch {}
}

/* ---- the name the stepper greets ---- */
const NAME_GENERIC = new Set(["info", "hello", "contact", "admin", "creator", "team", "mail", "me", "hi", "support", "official", "the", "its", "im"]);
const capFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A first name out of an email address, or "". Drops everything after "+", splits on . _ - and digits, and takes the
    first token only if it looks like a name: 2-15 letters, not a generic word, no letter three times running, and at
    least one vowel. Pure. */
function nameFromEmail(email) {
  const local = String(email || "").split("@")[0].split("+")[0];
  const tok = local.split(/[._\-\d]+/).find(Boolean) || "";
  if (!/^[a-z]{2,15}$/i.test(tok)) return "";
  const t = tok.toLowerCase();
  if (NAME_GENERIC.has(t) || /(.)\1\1/.test(t) || !/[aeiouy]/.test(t)) return "";
  return capFirst(t);
}

/** Google's given_name, else the first word of its full name, else the email's first name, else "". Every caller
    puts the result on screen through textContent or escapeHtml: it is the user's own data. */
function setupName() {
  const md = loadSession()?.user?.user_metadata || LINK_USER?.user_metadata || {};
  const clean = (v) => String(v || "").replace(/[\u0000-\u001f<>]/g, "").trim();
  const g = clean(md.given_name) || clean(md.full_name || md.name).split(/\s+/)[0];
  if (g) return capFirst(g.slice(0, 30));
  return nameFromEmail(SB_EMAIL);
}

/** A brand-new account: made in the last day and never started setup. It gets the full-screen first run; everyone else
    the overlay. A session with no created_at (none known) counts as existing. */
function isNewAccount() {
  if (ME.setup) return false;
  const t = Date.parse(loadSession()?.user?.created_at || LINK_USER?.created_at || "");
  return Number.isFinite(t) && Date.now() - t < 24 * 3600e3;
}

/* ---------- THE SETUP STEPPER: one question per screen ----------
   One renderer, one host (#setup-modal). A NEW account gets it full-screen straight after its first sign-in, opening on a
   welcome screen; an existing account that has not finished gets it as an overlay (once per tab session) plus the
   Settings dot and the "Finish setup" card. Closing is not finishing: nothing is marked done by closing.
   The copy echoes earlier answers (name, first creator, goal). Every value on screen goes through textContent.
   renderSetup never calls renderPane(). */
let SETUP_AT = null;       // the current screen id
let SETUP_FULL = false;    // full-screen first run, with a welcome screen

const setupHost = () => document.getElementById("setup-body-post");
const SETUP_LINK_IDS = ["link", "tiktok_code", "instagram_code"];     // v2: the screens of the link flow, in order
const setupOrder = () => {
  if (ONBOARD_V2_LIVE) {
    if (SETUP_MODE === "win") return ["win"];
    if (SETUP_MODE === "link") return [...SETUP_LINK_IDS.filter(setupApplies), "done"];
    return [...ONB_STEPS.filter(setupApplies), "done"];
  }
  return [...(SETUP_FULL ? ["welcome"] : []), ...SETUP_ALL.filter(setupApplies), "done"];
};
/** Where the stepper opens: the first thing that counts as left to do, else the first unanswered (optional) screen, else the end. */
const setupFirstPending = () => {
  if (ONBOARD_V2_LIVE) {
    return ONB_STEPS.find((id) => setupApplies(id) && !setupStatus(id))
      || ["tiktok_code", "instagram_code"].find((id) => setupApplies(id) && !setupStatus(id)) || "done";
  }
  return SETUP_ALL.filter(setupApplies).find((id) => SETUP_COUNTED.includes(id) && !setupStatus(id))
    || SETUP_ALL.filter(setupApplies).find((id) => !setupStatus(id)) || "done";
};
/** The next pending id after the current one, else the "done" screen. */
function setupNext() {
  const o = setupOrder();
  return o.slice(o.indexOf(SETUP_AT) + 1).find((id) => id !== "done" && id !== "welcome" && !setupStatus(id)) || "done";
}
/** The previous question, whatever its status. null on the first (the welcome screen is not a question). */
function setupBack() {
  if (ONBOARD_V2_LIVE) {
    if (SETUP_MODE === "win") return null;
    if (SETUP_MODE === "link") {
      if (SETUP_AT === "link") return ONB_VIA_WIN && onbWinRecord() ? "win" : null;
      return SETUP_AT === "done" ? null : "link";                     // a code screen goes back to the username
    }
    const o = setupOrder();
    const pv = o[o.indexOf(SETUP_AT) - 1];
    return pv && pv !== "done" ? pv : null;
  }
  const o = setupOrder();
  const pv = o[o.indexOf(SETUP_AT) - 1];
  return pv && pv !== "welcome" ? pv : null;
}

/** [question, one-line why] for a screen, echoing what the creator already said. Plain strings: callers use textContent. */
function setupCopy(id) {
  const name = setupName();
  const goal = ME.goal?.target;
  const metric = goalMetric();
  const plat = id.replace("_code", "");
  const hasTikTok = (PROFILES || []).some((p) => p.platform === "tiktok");
  const optional = "Link the accounts you post on and lynxr tracks every video automatically. Skip if you don't post your own.";
  switch (id) {
    case "welcome":
      return [name ? `Hey ${name}! I'm lynxr, your UGC buddy.` : "Hey! I'm lynxr, your UGC buddy.",
        "Let's land your next brand deal. A few quick questions, and you can skip any of them."];
    case "priority":
      return [name ? `${name}, what's your main priority?` : "What's your main priority?", "Pick one. You can change it later."];
    case "goal":
      return GOAL_ASK[metric] || GOAL_ASK.perform;
    case "tiktok":
      return ["Where do you post your own content?", optional];
    case "instagram":
      return [hasTikTok ? "And on Instagram?" : "Do you post on Instagram?", optional];
    case "tiktok_code":
    case "instagram_code":
      return [`One thing${name ? `, ${name}` : ""}: put this in your ${PLAT_NAME[plat]} bio`,
        "Add it to your bio and save, then press the button. You can take it out once you're verified."];
    default: {
      const bits = [];
      if (goal) bits.push(`Goal: ${goalLabel(goal, ME.goal.metric)}.`);
      else if (ME.priority) bits.push(`Priority: ${PRIORITY_LABEL[ME.priority].toLowerCase()}.`);
      return [name ? `You're set, ${name}!` : "You're set!", bits.join(" ") || "Settings has your goal and profiles."];
    }
  }
}

/** The x's face for a screen, from the moods avatar.js already has: happy to greet, curious for the first two questions,
    its plain blink for usernames, talking (encouraging) for the bio code, starry-eyed when done. */
const setupMood = (id) => ({ welcome: "done", priority: "reading", goal: "reading", tiktok_code: "coaching", instagram_code: "coaching", done: "hyped" }[id] || "idle");
const setupReducedMotion = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
let SETUP_BUSY = false;
/* A chip answer that has been tapped but not confirmed with Next (owner, 2026-10-03: "click an answer and then a next button
   pops up" -- this reverses the 2026-10-02 auto-advance). { id: "priority" | "goal", v } for the screen it was tapped on; it is
   only applied (and saved) by Next, and forgotten on any other screen. */
let SETUP_PICK = null;
/** A chip was tapped: the x does a quick happy hop (under 300ms) and then the next screen comes up. Without motion, at once. */
function setupCelebrate(then) {
  if (SETUP_BUSY) return;
  const av = setupHost()?.querySelector(".setup-av");
  if (!av || setupReducedMotion()) { then(); return; }
  SETUP_BUSY = true;
  lynxrMood(av.querySelector(".lx-guy"), "done");
  av.classList.remove("hop");
  void av.offsetWidth;                       // restart the animation if it already ran
  av.classList.add("hop");
  setTimeout(() => { SETUP_BUSY = false; then(); }, 260);
}

/** The goal chips, shared by the stepper and Settings. */
const goalChipsHtml = (selected, labelId, metric = goalMetric()) => !GOAL_KINDS[metric] ? "" :
  `<div class="setup-chips goal-chips" role="group" aria-labelledby="${escapeHtml(labelId || "setup-q-post")}">`
  + GOAL_KINDS[metric].steps.map((n) => `<button type="button" class="chip pick goal-chip" data-goal="${n}" aria-pressed="${selected === n ? "true" : "false"}">${escapeHtml(goalChipLabel(n, metric))}</button>`).join("")
  + `</div>`;

/** The priority chips, shared by the stepper and Settings. */
const priorityChipsHtml = (selected, labelId) =>
  `<div class="setup-chips prio-chips" role="group" aria-labelledby="${escapeHtml(labelId || "setup-q-post")}">`
  + PRIORITIES.map((p) => `<button type="button" class="chip pick prio-chip" data-priority="${p}" aria-pressed="${selected === p ? "true" : "false"}">${escapeHtml(PRIORITY_LABEL[p])}</button>`).join("")
  + `</div>`;

/** The newest profile of a platform that is still waiting for its code to be seen. */
const setupCodeProfile = (plat) => [...(PROFILES || [])].filter((p) => p.platform === plat && !p.verified_at).pop() || null;

function renderSetup() {
  const host = setupHost();
  if (!host) return;
  if (ONBOARD_V2_LIVE) {
    if (SETUP_MODE === "onboard" && !setupOrder().includes(SETUP_AT)) SETUP_AT = "done";
    if (SETUP_MODE === "onboard" && SETUP_AT === "done") { queueMicrotask(closeSetupModal); return; }   // no "you're set" screen: the last answer lands on Home
    renderSetupV2();
    return;
  }
  const order = setupOrder();
  if (!order.includes(SETUP_AT)) SETUP_AT = setupFirstPending();
  const id = SETUP_AT;
  if (SETUP_PICK && SETUP_PICK.id !== id) SETUP_PICK = null;
  const steps = order.filter((x) => x !== "done" && x !== "welcome");
  const at = steps.indexOf(id);
  const [q, why] = setupCopy(id);
  const plat = id.replace("_code", "");
  let control = "", nav = "", prefill = null, savedLine = null, codeText = null;
  const back = setupBack() ? `<button type="button" class="linkish" data-setup="back">Back</button>` : "";
  const navRow = (inner) => `<div class="setup-nav">${back}<span class="setup-nav-r">${inner}</span></div>`;
  // Profiles are OPTIONAL again (owner 2026-10-03): a username screen has Back, Skip and Next. What stays mandatory is the bio
  // code of a username that was entered (back or "use a different username" takes it out).
  const nextOnly = `<button type="button" class="linkish" data-setup="skip">Skip</button><button type="button" class="btn" data-setup="next">Next</button>`;
  const field = (ph, label) => `<form class="setup-form" novalidate><label class="lbl setup-in-lbl" for="setup-in-post">${label}</label>`
    + `<input type="text" class="setup-in" id="setup-in-post" placeholder="${ph}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="setup-why-post"></form>`;
  if (id === "welcome") {
    nav = `<div class="setup-nav setup-nav-c"><button type="button" class="btn" data-setup="start">Let's go</button></div>`
      + `<p class="setup-notnow"><button type="button" class="linkish" data-setup="notnow">Not now</button></p>`;
  } else if (id === "priority") {
    const sel = SETUP_PICK?.id === "priority" ? SETUP_PICK.v : ME.priority;      // a tapped-but-unconfirmed chip, else the saved answer
    control = priorityChipsHtml(sel, "setup-q-post");
    nav = navRow(`<button type="button" class="linkish" data-setup="skip">Skip</button>${sel ? SETUP_NEXT_BTN : ""}`);
  } else if (id === "goal") {
    const sel = SETUP_PICK?.id === "goal" ? SETUP_PICK.v : ME.goal?.target;
    control = goalChipsHtml(sel, "setup-q-post");
    nav = navRow(`<button type="button" class="linkish" data-setup="skip">Skip</button>${sel ? SETUP_NEXT_BTN : ""}`);
  } else if (id === "tiktok" || id === "instagram") {
    const have = (PROFILES || []).find((p) => p.platform === id);
    if (have) {
      control = `<p class="setup-saved"></p>`
        + (have.verified_at ? "" : `<p class="setup-notnow"><button type="button" class="linkish" data-setup="change">Use a different username</button></p>`);
      savedLine = `@${have.handle} — saved. Manage profiles in Settings.`;
      nav = navRow(`<button type="button" class="btn" data-setup="next">Next</button>`);
    } else {
      control = field("@name", `${PLAT_NAME[id]} username`);
      nav = navRow(nextOnly);
    }
  } else if (id === "tiktok_code" || id === "instagram_code") {
    const p = setupCodeProfile(plat);
    if (p) {
      control = `<p class="setup-code-row"><code class="setup-code" id="setup-code-post"></code> <button type="button" class="ghost" data-setup="copy">Copy</button></p>`
        + `<p class="setup-help">Can't get it to verify? <a href="mailto:hello@lynxr.io">hello@lynxr.io</a></p>`;
      codeText = p.verify_code;
      nav = navRow(`<button type="button" class="btn" data-setup="checkbio">Check my bio</button>`);
    } else {
      control = `<p class="setup-saved"></p>`;
      savedLine = "That profile is verified. You can take the code out of your bio.";
      nav = navRow(`<button type="button" class="btn" data-setup="next">Next</button>`);
    }
  } else {
    control = `<button type="button" class="btn" data-setup="finish">Done</button>`;
  }
  const dots = at < 0 ? "" : `<div class="setup-dots" role="img" aria-label="Step ${at + 1} of ${steps.length}">`
    + steps.map((s, i) => `<i${i === at ? ` class="on"` : setupStatus(s) ? ` class="done"` : ""}></i>`).join("") + `</div>`;
  const av = typeof lynxrAvatar === "function"
    ? `<div class="setup-av${id === "welcome" || id === "done" ? " hop" : ""}">${lynxrAvatar(setupMood(id), "setup-lx")}</div>` : "";
  host.innerHTML = `${dots}${av}<h2 class="setup-q" id="setup-q-post"></h2><p class="setup-why" id="setup-why-post"></p>${control}<p class="setup-err" role="alert" hidden></p>${nav}`;
  // User data (names, handles, codes) goes in as text, never as markup.
  host.querySelector(".setup-q").textContent = q;
  host.querySelector(".setup-why").textContent = why;
  if (prefill !== null) host.querySelector(".setup-in").value = prefill;
  if (savedLine) host.querySelector(".setup-saved").textContent = savedLine;
  if (codeText) host.querySelector(".setup-code").textContent = codeText;
  const f = host.querySelector(".setup-in") || host.querySelector('.goal-chip[aria-pressed="true"], .prio-chip[aria-pressed="true"]') || host.querySelector(".goal-chip, .prio-chip")
    || host.querySelector('[data-setup="checkbio"]') || host.querySelector('[data-setup="start"]')
    || host.querySelector('[data-setup="finish"]') || host.querySelector('[data-setup="next"]');
  if (f) f.focus({ preventScroll: true });
}

function setupErr(text) {
  const host = setupHost();
  const el = host?.querySelector(".setup-err");
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
  host.querySelector(".setup-in")?.setAttribute("aria-invalid", "true");
}

/** Go to the next screen. */
function setupAdvance() {
  paintSetupDue();
  SETUP_AT = setupNext();
  renderSetup();
}

function setupSkip() {
  setupMark(SETUP_AT, "skipped");
  save();
  setupAdvance();
}

async function setupNextPress() {
  const id = SETUP_AT;
  const host = setupHost();
  const input = host?.querySelector(".setup-in");
  const val = input ? input.value : "";
  if (ONBOARD_V2_LIVE && id === "paste") return onbPasteSubmit();
  if (id === "tiktok" || id === "instagram" || (ONBOARD_V2_LIVE && id === "link")) {
    const plat = id === "link" ? "tiktok" : id;                 // v2's "link" is the TikTok username screen
    if (!input) return setupAdvance();                          // a saved-profile screen: Next just advances
    if (!String(val).trim()) return id === "link" ? setupErr(HANDLE_WHY.shape) : setupSkip();   // optional: an empty field is a skip (v2's link screen has no skip)
    const p = parseHandle(val, plat);
    if (!p.ok) return setupErr(HANDLE_WHY[p.why]);
    if (p.platform && p.platform !== plat) return setupErr(HANDLE_WHY[`wrong_${plat}`]);
    const btn = host.querySelector('[data-setup="next"], button[type="submit"]');
    if (btn) btn.disabled = true;
    const r = await saveProfile(plat, p.handle);
    if (r && r.ok) { setupMark(plat, "done"); save(); return setupAdvance(); }   // its code screen comes next
    if (btn) btn.disabled = false;
    return setupErr(HANDLE_WHY[r?.why] || HANDLE_WHY.network);
  }
  return setupAdvance();                                         // a code screen with nothing to code
}

/** The "next" that appears once a chip is selected. Present in the markup on a screen that already has an answer; added with a
    short fade when the first chip is tapped (app.css .setup-next-in; no animation under prefers-reduced-motion). */
const SETUP_NEXT_BTN = `<button type="button" class="btn" data-setup="pick-next">Next</button>`;

/** Tapping a chip SELECTS it and does not advance: the chosen chip shows as pressed, any other is released, and Next appears. */
function setupSelectChip(id, dataKey, value) {
  if (SETUP_BUSY) return;
  SETUP_PICK = { id, v: value };
  const host = setupHost();
  host?.querySelectorAll(".prio-chip, .goal-chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset[dataKey] === String(value))));
  if (ONBOARD_V2_LIVE) {          // v2: the one Next button is already on the screen, greyed; a pick turns it on and starts its sweep
    host?.querySelectorAll('[data-setup="pick-next"]').forEach((b) => { b.disabled = false; b.classList.add("onb-shim"); });
    return;
  }
  const row = host?.querySelector(".setup-nav-r");
  if (row && !row.querySelector('[data-setup="pick-next"]')) {
    row.insertAdjacentHTML("beforeend", SETUP_NEXT_BTN);
    row.lastElementChild.classList.add("setup-next-in");
  }
}
function setupPickPriority(p) {
  if (!GOAL_KINDS[p]) return;
  setupSelectChip("priority", "priority", p);
}
function setupPickGoal(n) {
  const kind = GOAL_KINDS[goalMetric()];
  if (!kind || !kind.steps.includes(n)) return;
  setupSelectChip("goal", "goal", n);
}
/** Next on a chip screen: save the selected answer, then go to the very next screen in order, exactly as the auto-advance did
    (also when the creator came Back to re-answer: an answered screen is not skipped). */
function setupConfirmPick() {
  const id = SETUP_AT;
  const pick = SETUP_PICK?.id === id ? SETUP_PICK.v : (id === "priority" ? ME.priority : ME.goal?.target);
  if (!pick || SETUP_BUSY) return;
  if (id === "priority") { if (!GOAL_KINDS[pick]) return; setPriority(pick); }
  else if (id === "goal") { if (!GOAL_KINDS[goalMetric()]?.steps.includes(pick)) return; setGoal(pick); }
  else return;
  SETUP_PICK = null;
  setupCelebrate(() => {
    const o = setupOrder();
    SETUP_AT = o[o.indexOf(SETUP_AT) + 1] || "done";
    paintSetupDue();
    renderSetup();
  });
}

async function onSetupClick(e) {
  const prio = e.target.closest(".prio-chip");
  if (prio) { setupPickPriority(prio.dataset.priority); return; }
  const chip = e.target.closest(".goal-chip");
  if (chip) { setupPickGoal(Number(chip.dataset.goal)); return; }
  if (ONBOARD_V2_LIVE) {
    const line = e.target.closest(".onb-line");
    if (line) { onbCopyLine(line); return; }
  }
  const b = e.target.closest("[data-setup]");
  if (!b || b.disabled) return;
  const act = b.dataset.setup;
  const id = SETUP_AT;
  const host = setupHost();
  if (ONBOARD_V2_LIVE) {
    if (act === "home") { closeSetupModal(); return; }                // the default landing takes a first-script exit to the script
    if (act === "tip-ok") { onbTipDone(); return; }
    if (act === "link-start") {
      ONB_VIA_WIN = true; SETUP_MODE = "link"; SETUP_AT = setupStatus("link") ? "tiktok_code" : "link"; renderSetup(); return;
    }
    if (act === "link-posts") { ONB_LAND = { kind: "posts" }; closeSetupModal(); return; }
    if (act === "sample") { onbUseSample(Number(b.dataset.i)); return; }
    if (act === "finish" && SETUP_MODE === "link") { ONB_LAND = { kind: "posts" }; closeSetupModal(); return; }
  }
  if (act === "start") { SETUP_AT = setupFirstPending(); renderSetup(); return; }
  if (act === "notnow" || act === "finish") { closeSetupModal(); return; }
  if (act === "next") { await setupNextPress(); return; }
  if (act === "pick-next") { setupConfirmPick(); return; }
  if (act === "skip") { setupSkip(); return; }
  if (act === "back") {
    const pv = setupBack();
    if (pv) {
      if (ONBOARD_V2_LIVE && pv === "win") SETUP_MODE = "win";
      SETUP_AT = pv; renderSetup();
    }
    return;
  }
  if (act === "copy") {
    const codeEl = document.getElementById("setup-code-post");
    if (!codeEl) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(codeEl.textContent);
      b.textContent = "Copied";
    } catch {
      try { getSelection().selectAllChildren(codeEl); } catch {}
      const why = host.querySelector(".setup-why");
      if (why) why.textContent = "Press and hold the code to copy it.";
    }
    return;
  }
  if (act === "change") {
    // Back onto a username that was saved but not verified: remove it so the question can be answered again.
    const plat = ONBOARD_V2_LIVE && id === "link" ? "tiktok" : id;           // v2's "link" screen is the TikTok username
    const prof = (PROFILES || []).find((x) => x.platform === plat);
    b.disabled = true;
    if (prof) await removeProfile(plat, prof.handle);
    if (ME.setup?.steps) { delete ME.setup.steps[plat]; delete ME.setup.steps[`${plat}_code`]; }
    save();
    renderSetup();
    return;
  }
  if (act === "checkbio") { await setupCheckBio(b); }
}

/** What to tell a creator whose bio check came back without a match. */
function setupBioMessage(p) {
  const h = `@${p.handle}`;
  switch (p.status) {
    case "private": return `${h} is private, so lynxr can't read it. Make it public, then try again.`;
    case "not_found": return `lynxr couldn't find ${h}. Go back and check the spelling.`;
    case "unavailable": return `${PLAT_NAME[p.platform] || "The platform"} didn't answer. Try again in a moment.`;
    case "taken": return HANDLE_WHY.taken;
    default: return `Couldn't find ${p.verify_code} in ${h}'s bio yet. Save your bio, then try again.`;
  }
}

let SETUP_CHECK = 0;       // which "check my bio" press is live (a later press or a screen change cancels an earlier poll)
/** The bio code is MANDATORY: there is no way past this screen until the code is found. Requests a check, then watches the
    profile row until the worker has answered (it runs checks within seconds, see worker.py track_fast_due). */
async function setupCheckBio(btn) {
  const id = SETUP_AT;
  const plat = id.replace("_code", "");
  const p = setupCodeProfile(plat);
  const host = setupHost();
  if (!p) { setupAdvance(); return; }
  if (plat === "instagram" && Number(p.verify_tries) >= IG_VERIFY_TRIES) { setupErr(HANDLE_WHY.too_many); return; }
  const mine = ++SETUP_CHECK;
  const lx = host.querySelector(".setup-av .lx-guy");
  const whyEl = host.querySelector(".setup-why");
  const was = { label: btn.textContent, why: whyEl.textContent };
  const rest = (msg) => {          // back to waiting for a press, optionally saying why the last one failed
    if (SETUP_CHECK !== mine || SETUP_AT !== id) return;
    btn.disabled = false; btn.textContent = was.label; whyEl.textContent = was.why;
    lynxrMood(lx, "coaching");
    if (msg) setupErr(msg);
  };
  btn.disabled = true; btn.textContent = "Checking…";
  whyEl.textContent = "Checking your bio…";
  host.querySelector(".setup-err").hidden = true;
  lynxrMood(lx, "reading");         // the x is thinking
  const before = p.last_checked_at || null;
  const r = await checkProfile(plat, p.handle);
  if (!r || !r.ok) { rest(HANDLE_WHY[r?.why] || HANDLE_WHY.network); return; }
  const poll = (typeof OBTEST !== "undefined" && OBTEST) ? 700 : 3000;
  const deadline = Date.now() + 90e3;
  while (Date.now() < deadline) {
    await new Promise((res) => setTimeout(res, poll));
    if (SETUP_CHECK !== mine || SETUP_AT !== id) return;
    await refreshProfiles();
    const cur = (PROFILES || []).find((x) => x.platform === plat && x.handle === p.handle);
    if (!cur) { rest(); return; }
    if (cur.verified_at) {
      setupMark(id, "done"); save();
      lynxrMood(lx, "done");
      whyEl.textContent = "Verified!";
      setupCelebrate(setupAdvance);
      return;
    }
    if (cur.last_checked_at && cur.last_checked_at !== before) {
      rest(plat === "instagram" && Number(cur.verify_tries) >= IG_VERIFY_TRIES ? HANDLE_WHY.too_many : setupBioMessage(cur));
      return;
    }
  }
  rest("Still checking. Give it a minute, then press Check my bio again.");
}

(() => {
  const host = setupHost();
  if (!host) return;
  host.addEventListener("click", (e) => { onSetupClick(e); });
  host.addEventListener("submit", (e) => { e.preventDefault(); setupNextPress(); });
  // Editing the field lifts its error, so aria-invalid never says one thing while the screen says another.
  host.addEventListener("input", (e) => {
    if (!e.target.classList?.contains("setup-in")) return;
    e.target.removeAttribute("aria-invalid");
    const er = host.querySelector(".setup-err");
    if (er) er.hidden = true;
    if (ONBOARD_V2_LIVE) { if (SETUP_AT === "paste") onbPasteState(); else if (SETUP_AT === "link") onbLinkState(); }
  });
})();

/* ---- opening and closing ---- */

/** `full`: the first-run, full-screen version for a new account (its own page, the app hidden behind it). */
function openSetupModal(full = false, at = null) {
  if (!ONBOARD_LIVE) return;
  const m = document.getElementById("setup-modal");
  if (ONBOARD_V2_LIVE) {
    // v2: both hosts (the first run and the overlay for an existing account) draw the same full-page layout. `full` only
    // says where closing lands (SETUP_NEW). The mode is the screen family: the three steps, the first-script screen, or link TikTok.
    SETUP_NEW = !!full;
    SETUP_FULL = true;
    SETUP_MODE = at === "win" ? "win" : SETUP_LINK_IDS.includes(at) ? "link" : "onboard";
    SETUP_AT = at || setupFirstPending();
    if (SETUP_MODE === "onboard" && ["tiktok_code", "instagram_code"].includes(SETUP_AT)) SETUP_MODE = "link";
    ONB_VIA_WIN = SETUP_MODE === "win";
    if (!m) return;
    m.classList.add("setup-full", "onb-v2");
    document.body.classList.add("setup-full-on");
    m.hidden = false;
    document.body.classList.add("modal-open");
    renderSetup();
    return;
  }
  SETUP_FULL = !!full;
  SETUP_AT = SETUP_FULL ? "welcome" : (at || setupFirstPending());      // `at`: the link wall hands on to the bio-code screen, not to whatever question is first
  if (!m) return;
  m.classList.toggle("setup-full", SETUP_FULL);
  document.body.classList.toggle("setup-full-on", SETUP_FULL);
  m.hidden = false;
  document.body.classList.add("modal-open");
  renderSetup();
}
function closeSetupModal() {
  const m = document.getElementById("setup-modal");
  if (!m) return;
  const wasOpen = !m.hidden;
  const wasFull = ONBOARD_V2_LIVE ? SETUP_NEW : m.classList.contains("setup-full");
  // v2: anything that leaves the first-script path (the logo, Escape, closing from the link flow) lands on the script itself.
  if (ONBOARD_V2_LIVE && wasOpen && !ONB_LAND && (SETUP_MODE === "win" || ONB_VIA_WIN)) {
    const a = onbWinRecord();
    if (a) ONB_LAND = { kind: "library", lid: a.libraryId };
  }
  m.hidden = true;
  m.classList.remove("setup-full", "onb-v2");
  document.body.classList.remove("modal-open", "setup-full-on");
  paintSetupDue();                   // closing is never finishing: nothing is marked here
  if (wasOpen) afterSetupClosed(wasFull);
}

/** The questions are over (finished, skipped or closed). A new account lands on Home, now holding its goal and profiles, and
    the tour, which was waiting for this, can start. `SETUP_CLOSED_HOOK` is the dev preview's way in (?obtest=1). */
let SETUP_CLOSED_HOOK = null;
function afterSetupClosed(wasFull) {
  SETUP_DECIDED = true;
  if (typeof SETUP_CLOSED_HOOK === "function") SETUP_CLOSED_HOOK();
  if (!unlocked) return;
  if (ONBOARD_V2_LIVE) {
    const land = ONB_LAND;
    ONB_LAND = null;
    SETUP_MODE = "onboard";
    ONB_VIA_WIN = false;
    if (land?.kind === "library") openLibraryEntry(land.lid);
    else if (land?.kind === "posts") go({ kind: "posts" });
    else if (wasFull) go({ kind: "new" });
    else paintHome();
    if (ONB_SEND) { if (VIEW.kind !== "new") go({ kind: "new" }); onbFlushSend(); }
    maybeStartTour();
    onbMaybeWin();
    return;
  }
  if (wasFull) go({ kind: "new" }); else paintHome();
  maybeStartTour();
}
document.getElementById("setup-close")?.addEventListener("click", closeSetupModal);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.getElementById("setup-modal")?.hidden) closeSetupModal();
});

/* ---- after sign-in: open the stepper when it is polite, and mark Settings ---- */

/** Runs after renderAll(), which is where consumePendingPaste() has already sent a pasted link: setup never delays the
    first script. */
async function setupAfterUnlock(agencyReady) {
  if (!ONBOARD_LIVE) { SETUP_DECIDED = true; maybeStartTour(); return; }
  await refreshProfiles();   // PROFILES known before deciding anything
  paintSetupDue();
  /* The roster answer, or 8 seconds, whichever comes first. A late answer must not drop the link wall over a creator who has
     already started working; it will be there next load. */
  try { await Promise.race([agencyReady, new Promise((r) => setTimeout(r, 8000))]); } catch {}
  if (maybeOpenLinkWall()) { SETUP_DECIDED = true; return; }   // the wall goes first; closing it hands on to the bio code
  maybeOpenSetup();
  SETUP_DECIDED = true;      // opened or ruled out: from here the tour may start (it waits while the stepper is open)
  paintHome();               // the roster answer may have just arrived: the "put the code in your bio" card keys on it
  maybeStartTour();
  onbMaybeWin();             // v2: a first script that finished while the app was closed gets its screen now
}

/** Opens by itself only when all of these hold. A new account gets the full-screen first run, an existing one the overlay.
    Reloading the same tab does not reopen it (sessionStorage); a new tab or a browser restart does. If a script was
    writing at load, it waits for the next load with nothing writing: setup never covers a script being written. */
function maybeOpenSetup() {
  if (ONBOARD_V2_LIVE) {
    /* v2 keeps every guard below but changes WHAT opens it: only an account made in the last 24 hours gets the three steps by
       itself (returning users never repeat onboarding, CLAUDE.md); anything older reaches them from Settings or the Home goal
       chip. A username still waiting for its bio code keeps opening that one screen, once per tab, as it always has. */
    const steps = onbFresh() && ONB_STEPS.some((id) => setupApplies(id) && !setupStatus(id));
    const code = ["tiktok_code", "instagram_code"].find((id) => setupApplies(id) && !setupStatus(id));
    if (!ONBOARD_LIVE || setupSeen() || (!steps && !code)) return;
    if (writingQueue().length) return;
    try { if (sessionStorage.getItem(PASTE_KEY)) return; } catch {}
    if (BILLING_RETURN || AGENCY?.state === "invited") return;
    if (document.body.classList.contains("modal-open")) return;
    markSetupSeen();
    if (steps) openSetupModal(true); else openSetupModal(false, code);
    return;
  }
  if (!setupUnfinished() || setupSeen()) return;
  if (writingQueue().length) return;                       // never over a script being written
  try { if (sessionStorage.getItem(PASTE_KEY)) return; } catch {}   // a pasted link is about to be sent
  if (BILLING_RETURN || AGENCY?.state === "invited") return;       // the roster invite popup goes first
  if (document.body.classList.contains("modal-open")) return;
  markSetupSeen();
  openSetupModal(isNewAccount());
}
/** v2: was this account made in the last 24 hours? (isNewAccount()'s clock, without its "never started setup" test.) */
function onbFresh() {
  const t = Date.parse(loadSession()?.user?.created_at || LINK_USER?.created_at || "");
  return Number.isFinite(t) && Date.now() - t < 24 * 3600e3;
}

/** The Settings dot, the phone burger's dot and the "Finish setup" card. */
function paintSetupDue() {
  const due = setupUnfinished();
  paintAcctDots();
  document.body.classList.toggle("setup-due", due);
  const card = document.getElementById("setup-due-card");
  if (!card) return;
  const n = setupPending().length;
  if (!due) { card.hidden = true; card.innerHTML = ""; card.dataset.n = ""; return; }
  if (!card.hidden && card.dataset.n === String(n)) return;
  card.dataset.n = String(n);
  card.hidden = false;
  card.innerHTML = `<h2 class="me-card-h">Finish setup</h2><p class="ce-hint">${n} ${n === 1 ? "step" : "steps"} left.</p>`
    + `<button type="button" class="btn" id="setup-continue">Continue</button>`;
  card.querySelector("#setup-continue").addEventListener("click", () => openSetupModal(false));   // user-initiated: allowed whenever pressed
}

/* ================================================================================================================
   ONBOARDING V2 SCREENS (ONBOARD_V2_LIVE; plan lynxr-onboarding-v2.md). Everything below only runs when the switch at
   SETUP_ALL is on. The stepper host (#setup-modal, painted by renderSetup -> renderSetupV2) shows one of three families,
   named by SETUP_MODE: "onboard" (steps 1-3 and the first paste), "win" (the first-script screen) and "link" (TikTok after
   the win: username, bio code, done). Every user value goes in through textContent; no inline style="" anywhere (the CSP
   drops it), every size is a class in the last block of app.css. Layout comes from the owner-approved mockups.
   ================================================================================================================ */

const ONB_ICON = {
  back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>`,
};
const onbLogoHtml = () => `${typeof lynxrMark === "function" ? lynxrMark("onb-logo-mark") : ""}<span>lynxr</span>`;

/** [question, one-line why] for steps 1-3. Plain strings: callers use textContent. */
function setupCopyV2(id) {
  const name = setupName();
  if (id === "priority") return [name ? `What do you want from lynxr, ${name}?` : "What do you want from lynxr?", "Pick one. You can change it anytime."];
  if (id === "goal") {
    const metric = goalMetric();
    return [(GOAL_ASK[metric] || GOAL_ASK.perform)[0], metric === "rate" ? "In US dollars. lynxr shows how close you are." : "Your goal. lynxr shows how close you are."];
  }
  const named = namedBrands();
  return ["Paste a video you'd love to remake",
    !named.length ? "lynxr turns it into a script you can film."
      : named.length === 1 ? `lynxr turns it into a script for ${named[0].name}.` : "lynxr turns it into a script for your brands."];
}

function renderSetupV2() {
  const host = setupHost();
  if (!host) return;
  const order = setupOrder();
  if (!order.includes(SETUP_AT)) SETUP_AT = order[0] || "done";
  if (SETUP_PICK && SETUP_PICK.id !== SETUP_AT) SETUP_PICK = null;
  if (SETUP_MODE === "win") renderWinV2(host);
  else if (SETUP_MODE === "link") renderLinkV2(host);
  else renderStepV2(host);
  onbFocusAfterRender(host);
}

/** Where focus lands after a screen is drawn: on a desktop the first control; on a phone the heading, so the keyboard does not
    spring up over the screen. */
function onbFocusAfterRender(host) {
  const desktop = !!(window.matchMedia && matchMedia("(min-width: 761px)").matches);
  let f = null;
  if (desktop && SETUP_MODE !== "win") {
    f = host.querySelector('.onb-opt[aria-pressed="true"], .onb-tile[aria-pressed="true"]') || host.querySelector(".onb-opt, .onb-tile")
      || host.querySelector(".setup-in") || host.querySelector('[data-setup="checkbio"], [data-setup="finish"], [data-setup="next"]');
  }
  (f || host.querySelector(".setup-q"))?.focus({ preventScroll: true });
}

const onbAvatarHtml = (mood) => (typeof lynxrAvatar === "function" ? `<div class="setup-av">${lynxrAvatar(mood, "setup-lx")}</div>` : "");

/* ---- steps 1 to 3 ---- */
function renderStepV2(host) {
  const id = SETUP_AT;
  const at = ONB_STEPS.indexOf(id);
  const [q, why] = setupCopyV2(id);
  const back = setupBack();
  const sel = id === "priority" ? (SETUP_PICK?.id === "priority" ? SETUP_PICK.v : ME.priority)
    : id === "goal" ? (SETUP_PICK?.id === "goal" ? SETUP_PICK.v : ME.goal?.target) : null;
  const err = `<p class="setup-err" role="alert" hidden></p>`;
  let control = "", foot = "";
  if (id === "priority") {
    control = `<div class="onb-opts" role="group" aria-labelledby="setup-q-post">`
      + PRIORITIES.map((p) => `<button type="button" class="onb-opt prio-chip" data-priority="${p}" aria-pressed="${sel === p ? "true" : "false"}">`
        + `<span class="onb-opt-b"><span class="onb-opt-t">${escapeHtml(PRIORITY_LABEL[p])}</span><span class="onb-opt-h">${escapeHtml(PRIORITY_HINT[p])}</span></span>`
        + `<span class="onb-radio" aria-hidden="true"></span></button>`).join("")
      + `</div>${err}`;
  } else if (id === "goal") {
    const metric = goalMetric();
    control = `<div class="onb-tiles" role="group" aria-labelledby="setup-q-post">`
      + GOAL_KINDS[metric].steps.map((n) => `<button type="button" class="onb-tile goal-chip" data-goal="${n}" aria-pressed="${sel === n ? "true" : "false"}">`
        + `<span class="onb-tile-n">${escapeHtml(goalChipLabel(n, metric))}</span><span class="onb-tile-u">${escapeHtml(GOAL_UNIT[metric](n))}</span></button>`).join("")
      + `</div><p class="onb-note">${ONB_ICON.pencil}<span>Change it anytime in Settings</span></p>${err}`;
  }
  if (id === "priority" || id === "goal") {
    foot = `<div class="onb-foot"><button type="button" class="btn onb-cta${sel ? " onb-shim" : ""}" data-setup="pick-next"${sel ? "" : " disabled"}>Next</button></div>`;
  } else {
    const samples = onbSamples();
    control = `<form class="setup-form onb-paste" novalidate>`
      + `<label class="onb-lbl" for="setup-in-post">Video link</label>`
      + `<div class="onb-field"><input type="url" class="setup-in onb-url" id="setup-in-post" inputmode="url" autocomplete="off" spellcheck="false"`
      + ` placeholder="Paste a TikTok or Instagram link" aria-describedby="onb-rule setup-why-post">`
      + `<button type="submit" class="btn onb-cta onb-cta-in" disabled>Write my script</button></div>`
      + `<p class="onb-rule" id="onb-rule" aria-live="polite"></p>`
      + (samples.length ? `<div class="onb-samples"><span>No link handy? Try one</span>`
        + samples.map((s, i) => `<button type="button" class="onb-sample" data-setup="sample" data-i="${i}"></button>`).join("") + `</div>` : "")
      + err
      + `<div class="onb-foot"><button type="submit" class="btn onb-cta onb-cta-foot" disabled>Write my script</button><p class="onb-mono" id="onb-allow"></p></div></form>`;
  }
  const steps = `<div class="onb-steps"><span class="onb-steps-n">Step ${at + 1} of ${ONB_STEPS.length}</span>`
    + `<div class="onb-bars" aria-hidden="true">${ONB_STEPS.map((_, i) => `<i${i <= at ? ` class="on"` : ""}></i>`).join("")}</div></div>`;
  const backR = back ? `<button type="button" class="onb-back-r" data-setup="back" aria-label="Back">${ONB_ICON.back}</button>` : `<span class="onb-back-r onb-sp" aria-hidden="true"></span>`;
  host.innerHTML = `<div class="onb-page onb-at-${id}">`
    + `<div class="onb-top"><div class="onb-logo" aria-hidden="true">${onbLogoHtml()}</div>${backR}${steps}`
    + `<div class="onb-top-r"><button type="button" class="linkish onb-skip" data-setup="skip">Skip</button></div></div>`
    + `<div class="onb-card">`
    + (back ? `<button type="button" class="onb-back" data-setup="back">${ONB_ICON.back}<span>Back</span></button>` : "")
    + onbAvatarHtml(id === "priority" ? "idle" : id === "goal" ? "done" : "reading")
    + `<h2 class="setup-q onb-h" id="setup-q-post" tabindex="-1"></h2><p class="setup-why onb-sub" id="setup-why-post"></p>`
    + (id === "paste" ? control : `${control}${foot}`) + `</div></div>`;
  host.querySelector(".setup-q").textContent = q;
  host.querySelector(".setup-why").textContent = why;
  if (id === "paste") {
    onbSamples().forEach((s, i) => { const b = host.querySelector(`.onb-sample[data-i="${i}"]`); if (b) b.textContent = s.label; });
    const allow = onbAllowanceLine();
    const al = host.querySelector("#onb-allow");
    al.textContent = allow;
    al.hidden = !allow;
    onbPasteState();
  }
}

/** Step 3's live verdict on the field: the rule before anything is typed, a green "ready" for a good link, the plain reason
    for a bad one. Both buttons are the same action at two widths and move together. */
function onbPasteState() {
  const host = setupHost();
  const input = host?.querySelector("#setup-in-post");
  const rule = host?.querySelector("#onb-rule");
  if (!input || !rule || SETUP_AT !== "paste") return;
  const v = input.value.trim();
  const problem = v ? linkProblem(v) : null;
  const ok = !!v && !problem;
  const state = ok ? "ok" : v ? "bad" : "";
  const text = ok ? `${onbKind(v)}, ready` : v ? problem : "Works with TikTok videos and Instagram reels";
  if (rule.dataset.k !== `${state}|${text}`) {          // only when it changed, so a screen reader is not re-read the same sentence per keystroke
    rule.dataset.k = `${state}|${text}`;
    rule.className = `onb-rule${state ? ` ${state}` : ""}`;
    rule.textContent = "";
    if (ok) rule.insertAdjacentHTML("beforeend", ONB_ICON.check);
    const span = document.createElement("span");
    span.textContent = text;
    rule.appendChild(span);
  }
  const can = ok && (!onbFreeTier() || scriptRoom() > 0);
  host.querySelectorAll(".onb-cta").forEach((b) => { b.disabled = !can; b.classList.toggle("onb-shim", can); });
}

/** Step 3's send: the link goes to the Home composer's own submit, so the allowance check, brand targets, the queue and the
    landing in Library are the ones every other send uses. */
function onbPasteSubmit() {
  const input = setupHost()?.querySelector("#setup-in-post");
  const v = String(input?.value || "").trim();
  const problem = linkProblem(v);
  if (problem) { setupErr(problem); return; }
  onbSend(normalizeUrl(v));
}
function onbSend(url) {
  ONB_SEND = url;
  closeSetupModal();
}
/** Runs after the stepper has closed on Home: the exact tail of consumePendingPaste(). */
function onbFlushSend() {
  if (!ONB_SEND) return;
  const input = document.getElementById("composer-url");
  const form = document.getElementById("composer-form");
  if (!input || !form) return;
  input.value = ONB_SEND;
  ONB_SEND = null;
  input.dispatchEvent(new Event("input"));
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}
function onbUseSample(i) {
  const host = setupHost();
  const s = onbSamples()[i];
  const input = host?.querySelector("#setup-in-post");
  if (!s || !input) return;
  input.value = s.url;
  input.removeAttribute("aria-invalid");
  const er = host.querySelector(".setup-err");
  if (er) er.hidden = true;
  onbPasteState();
  [...host.querySelectorAll(".onb-cta")].find((b) => b.offsetParent && !b.disabled)?.focus({ preventScroll: true });
}

/* ---- the first-script screen ---- */

/** The one account-lifetime script worth celebrating: exactly one finished script (agency copies left out), still in the
    library, finished in the last 7 days, and never shown before. An existing creator with 2+ scripts, or one old one, never
    sees it, and nothing is written for them. */
function onbWinCandidate() {
  if (!ONBOARD_V2_LIVE || !ONBOARD_LIVE || ME.firstWin) return null;
  const all = [...(ME.adaptations || []), ...(ME.trash || [])].filter((a) => !isAgencyCopy(a));
  const done = all.filter((a) => a.status === "done");
  if (done.length !== 1) return null;
  const a = done[0];
  if (!(ME.adaptations || []).includes(a)) return null;
  const t = Date.parse(a.processedAt || a.addedAt || "");
  if (!Number.isFinite(t) || Date.now() - t > 7 * 864e5) return null;
  return a;
}
/** The script the first-script screen is about, or null. */
function onbWinRecord() {
  const id = ME.firstWin?.adid;
  return id ? (ME.adaptations || []).find((a) => a.id === id && a.status === "done") || null : null;
}
/** Opens the first-script screen by itself, once per account, when the first script lands on whatever view the creator is on.
    Never over a popup, the tour, the teleprompter, or text being edited; the next live-sync tick asks again. */
function onbMaybeWin() {
  if (!ONBOARD_V2_LIVE || !unlocked || !SETUP_DECIDED) return;
  if (document.body.classList.contains("modal-open") || document.body.classList.contains("tour-on")) return;
  const tp = document.getElementById("tp");
  if (tp && !tp.hidden) return;
  if (editInFlight()) return;
  const a = onbWinCandidate();
  if (!a) return;
  ME.firstWin = { at: new Date().toISOString(), adid: a.id, doneAt: a.processedAt || null, tip: null };
  save();
  ONB_WIN_CHEERED = false;
  openSetupModal(true, "win");
}

/** The script as copyable lines: [{ label, lines: [text] }]. Fills ONB_LINES (original casing, by index): copying reads it,
    never the painted text, which the house style draws in lowercase. */
function onbScriptLines(a) {
  const t = (v) => String(v == null ? "" : v).trim();
  const groups = [];
  const ad = a.adaptation;
  if (ad) {
    const silent = ad.delivery === "silent" || (Array.isArray(ad.beats) && ad.beats.length > 0 && ad.beats.every((b) => !t(b.say)));
    if (t(ad.hook)) groups.push({ label: silent ? "Opening card" : "Hook", lines: [t(ad.hook)] });
    (ad.beats || []).forEach((b, i) => {
      const line = t(b.say) || t(b.do) || t(b.show);
      if (line) groups.push({ label: t(b.t) ? String(b.t) : `Beat ${i + 1}`, lines: [line] });
    });
    if (t(ad.cta)) groups.push({ label: silent ? "Final card" : "CTA", lines: [t(ad.cta)] });
  } else {
    const said = ((a.source?.script || {}).segments || []).map((s) => t(Array.isArray(s) ? s[2] : "")).filter(Boolean);
    if (said.length) groups.push({ label: "What they say", lines: said });
    else {
      const shown = (a.source?.shots || []).map((s) => t(s?.visual) || t(s?.onscreen_text)).filter(Boolean);
      if (shown.length) groups.push({ label: "What's on screen", lines: shown });
    }
  }
  ONB_LINES = groups.flatMap((g) => g.lines);
  return groups;
}

/** The link card's state: no TikTok profile, one waiting for its bio code, or a verified one. */
function onbLinkCardState() {
  if (!Array.isArray(PROFILES)) return null;
  const tt = PROFILES.find((p) => p.platform === "tiktok");
  if (!tt) return { kind: "none" };
  return tt.verified_at ? { kind: "verified", handle: tt.handle } : { kind: "pending", handle: tt.handle };
}

function renderWinV2(host) {
  const a = onbWinRecord();
  const groups = a ? onbScriptLines(a) : [];
  if (!a || !ONB_LINES.length) {                        // nothing to show: leave, onto the script's entry when there is one
    if (a) ONB_LAND = { kind: "library", lid: a.libraryId };
    queueMicrotask(closeSetupModal);
    return;
  }
  const cheer = !ONB_WIN_CHEERED;
  const showTip = !ME.firstWin?.tip;
  const secs = Math.round(videoSeconds({ rec: a }));
  const who = a.brandId ? `For ${(brandById(a.brandId) || {}).name || a.brandName || "this brand"}` : platformLabel(a.sourceUrl);
  const meta = secs > 0 ? `${who} · about ${secs}s` : who;
  const hover = !!(window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches);
  let n = 0;
  const groupsHtml = groups.map((g) => `<div class="onb-grp"><p class="onb-lbl"></p>`
    + g.lines.map(() => {
      const i = n++;
      return `<button type="button" class="onb-line${i === 0 ? " onb-hook" : ""}" data-line="${i}"></button>`
        + (i === 0 && showTip ? `<div class="onb-tip" id="onb-tip"><span class="onb-tip-t"></span><button type="button" class="onb-tip-ok" data-setup="tip-ok">Got it</button></div>` : "");
    }).join("") + `</div>`).join("");
  const lc = onbLinkCardState();
  let card = "";
  if (lc) {
    const primary = `onb-cta${cheer ? "" : " onb-shim"}`;
    card = lc.kind === "none"
      ? `<h3 class="onb-lc-h">Posted it? See how it does.</h3><p class="onb-lc-p">Link your TikTok and lynxr tracks the views on every video, so you can see what works.</p>`
        + `<ul class="onb-lc-b"><li>Views tracked for you, no pasting</li><li>Measured against your own average</li></ul>`
        + `<button type="button" class="btn ${primary}" data-setup="link-start">Link TikTok</button>`
      : lc.kind === "pending"
        ? `<p class="onb-lc-p"></p><button type="button" class="btn ${primary}" data-setup="link-start">Finish linking</button>`
        : `<p class="onb-lc-p"></p><button type="button" class="btn ${primary}" data-setup="link-posts">Open Posts</button>`;
  }
  host.innerHTML = `<div class="onb-page onb-at-win">`
    + (cheer ? `<div class="onb-confetti" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<i class="onb-cf onb-cf-${i + 1}"></i>`).join("")}</div>` : "")
    + `<div class="onb-top onb-top-win"><button type="button" class="onb-logo" data-setup="home" aria-label="Go to lynxr">${onbLogoHtml()}</button></div>`
    + `<div class="onb-win"><div class="onb-win-head">${onbAvatarHtml("hyped")}<div class="onb-win-t">`
    + `<h2 class="setup-q onb-h" id="setup-q-post" tabindex="-1">Your first script is ready</h2><p class="onb-meta"></p></div></div>`
    + `<div class="onb-win-cols"><section class="onb-card onb-script" aria-label="Your script">${groupsHtml}<p class="onb-copied" role="status" aria-live="polite"></p></section>`
    + (card ? `<section class="onb-card onb-linkcard">${card}</section>` : "") + `</div></div></div>`;
  host.querySelector(".onb-meta").textContent = meta;
  host.querySelectorAll(".onb-grp .onb-lbl").forEach((el, i) => { el.textContent = groups[i].label; });
  host.querySelectorAll(".onb-line").forEach((el) => { el.textContent = ONB_LINES[Number(el.dataset.line)]; });
  const tipT = host.querySelector(".onb-tip-t");
  if (tipT) tipT.textContent = hover ? "Click any line to copy it" : "Tap any line to copy it";
  const lcp = host.querySelector(".onb-linkcard .onb-lc-p");
  if (lcp && lc && lc.kind === "pending") lcp.textContent = "Put your code in your TikTok bio and lynxr starts tracking it.";
  else if (lcp && lc && lc.kind === "verified") lcp.textContent = `lynxr is tracking @${lc.handle}. New videos show up on Posts.`;
  if (cheer) onbCheer();
}

/** Confetti and a haptic tap, once per page load, when the first-script screen first paints. The haptic only where the browser
    has a vibration API (iOS Safari does not). Everything here switches off under prefers-reduced-motion in app.css. */
function onbCheer() {
  if (ONB_WIN_CHEERED) return;
  ONB_WIN_CHEERED = true;
  try { if (typeof navigator.vibrate === "function") navigator.vibrate(24); } catch {}
  setTimeout(() => {
    const host = setupHost();
    host?.querySelector(".onb-confetti")?.remove();
    if (SETUP_MODE === "win") host?.querySelector(".onb-linkcard .onb-cta")?.classList.add("onb-shim");   // the one primary starts moving once nothing else does
  }, 1800);
}

/** "Got it", or any line copied: the tip never comes back (synced on the creator's row). */
function onbTipDone(focusFirst = true) {
  if (ME.firstWin && !ME.firstWin.tip) { ME.firstWin.tip = new Date().toISOString(); save(); }
  document.getElementById("onb-tip")?.remove();
  if (focusFirst) setupHost()?.querySelector(".onb-line")?.focus({ preventScroll: true });
}
async function onbCopyLine(btn) {
  const text = ONB_LINES[Number(btn.dataset.line)];
  if (typeof text !== "string" || !text) return;
  const note = setupHost()?.querySelector(".onb-copied");
  let ok = false;
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); ok = true; } } catch {}
  if (ok) {
    btn.classList.add("copied");
    if (note) note.textContent = "Copied.";
    setTimeout(() => {
      btn.classList.remove("copied");
      if (note && note.textContent === "Copied.") note.textContent = "";
    }, 1200);
  } else {
    try { getSelection().selectAllChildren(btn); } catch {}
    if (note) note.textContent = "Press and hold a line to copy it.";
  }
  if (document.getElementById("onb-tip")) onbTipDone(false);
}

/* ---- link TikTok after the win: username, bio code, done ---- */
function renderLinkV2(host) {
  const id = SETUP_AT;
  const back = setupBack();
  const isCode = id === "tiktok_code" || id === "instagram_code";
  const plat = id === "instagram_code" ? "instagram" : "tiktok";
  const title = id === "instagram_code" ? "Link Instagram" : "Link TikTok";
  const backR = back ? `<button type="button" class="onb-back-r" data-setup="back" aria-label="Back">${ONB_ICON.back}</button>` : "";
  const top = `<div class="onb-top onb-top-link"><button type="button" class="onb-logo${back ? " onb-logo-d" : ""}" data-setup="home" aria-label="Go to lynxr">${onbLogoHtml()}</button>`
    + `${backR}<p class="onb-title"></p><span class="onb-top-sp" aria-hidden="true"></span></div>`;
  const backPill = back ? `<button type="button" class="onb-back" data-setup="back">${ONB_ICON.back}<span></span></button>` : "";
  const parts = (n) => `<div class="onb-parts"><div class="onb-part${n === 1 ? " on" : ""}"${n === 1 ? ` aria-current="step"` : ""}><b>1</b><span>Your username</span></div>`
    + `<div class="onb-part${n === 2 ? " on" : ""}"${n === 2 ? ` aria-current="step"` : ""}><b>2</b><span>A code in your bio</span></div></div>`;
  const err = `<p class="setup-err" role="alert" hidden></p>`;
  let body = "", q = "", why = "", saved = null, codeText = null;
  if (id === "link") {
    const have = (PROFILES || []).find((p) => p.platform === "tiktok");
    q = "See how every video you post does";
    const reasons = `<div class="onb-why"><p class="onb-why-h">Why lynxr asks</p><ul>`
      + [`Views on every video you post, tracked for you. No pasting.`, `Each video measured against your own average.`, `Public numbers only. lynxr never posts or messages for you.`]
        .map((t) => `<li>${ONB_ICON.check}<span>${escapeHtml(t)}</span></li>`).join("") + `</ul></div>`;
    const next = `<p class="onb-next">Next: put a short code like <span class="onb-code-eg">lynxr-a1b2c3</span> in your bio so lynxr knows the account is yours. Tracking starts that night.</p>`;
    if (have) {
      saved = `@${have.handle} — saved.`;
      body = `${parts(1)}${onbAvatarHtml("coaching")}<h2 class="setup-q onb-h" id="setup-q-post" tabindex="-1"></h2><p class="setup-why onb-sub" id="setup-why-post" hidden></p>`
        + `<p class="setup-saved"></p>`
        + (have.verified_at ? "" : `<p class="setup-notnow"><button type="button" class="linkish" data-setup="change">Use a different username</button></p>`)
        + `${reasons}${next}${err}<div class="onb-foot"><button type="button" class="btn onb-cta onb-shim" data-setup="next">Next</button></div>`;
    } else {
      body = `${parts(1)}${onbAvatarHtml("coaching")}<h2 class="setup-q onb-h" id="setup-q-post" tabindex="-1"></h2>`
        + `<form class="setup-form onb-linkform" novalidate><label class="onb-lbl" for="setup-in-post">TikTok username</label>`
        + `<div class="onb-handle"><span aria-hidden="true">@</span><input type="text" class="setup-in onb-handle-in" id="setup-in-post" autocomplete="off" autocapitalize="off" spellcheck="false"`
        + ` placeholder="yourname" aria-describedby="onb-handle-hint setup-why-post"></div>`
        + `<p class="onb-hint" id="onb-handle-hint">Your public TikTok handle. A private account can't be tracked.</p>`
        + `<p class="setup-why onb-sub" id="setup-why-post"></p>${reasons}${next}${err}`
        + `<div class="onb-foot"><button type="submit" class="btn onb-cta" disabled>Next</button></div></form>`;
    }
  } else if (isCode) {
    const p = setupCodeProfile(plat);
    q = `Put this code in your ${PLAT_NAME[plat]} bio`;
    why = "Add it to your bio and save, then press the button. You can take it out once you're verified.";
    if (p) {
      codeText = p.verify_code;
      body = `${parts(2)}${onbAvatarHtml("coaching")}<h2 class="setup-q onb-h" id="setup-q-post" tabindex="-1"></h2><p class="setup-why onb-sub" id="setup-why-post"></p>`
        + `<p class="setup-code-row"><code class="setup-code" id="setup-code-post"></code> <button type="button" class="ghost" data-setup="copy">Copy</button></p>`
        + `<p class="setup-help">Can't get it to verify? <a href="mailto:hello@lynxr.io">hello@lynxr.io</a></p>${err}`
        + `<div class="onb-foot"><button type="button" class="btn onb-cta onb-shim" data-setup="checkbio">Check my bio</button></div>`;
    } else {
      saved = "That profile is verified. You can take the code out of your bio.";
      body = `${parts(2)}${onbAvatarHtml("coaching")}<h2 class="setup-q onb-h" id="setup-q-post" tabindex="-1"></h2><p class="setup-why onb-sub" id="setup-why-post" hidden></p>`
        + `<p class="setup-saved"></p>${err}<div class="onb-foot"><button type="button" class="btn onb-cta onb-shim" data-setup="next">Next</button></div>`;
    }
  } else {                                                // done
    const v = [...(PROFILES || [])].filter((p) => p.verified_at).pop();
    q = "You're linked";
    why = v ? `lynxr starts tracking @${v.handle} tonight. New videos show up on Posts.` : "lynxr starts tracking tonight. New videos show up on Posts.";
    body = `${onbAvatarHtml("hyped")}<h2 class="setup-q onb-h" id="setup-q-post" tabindex="-1"></h2><p class="setup-why onb-sub" id="setup-why-post"></p>`
      + `<div class="onb-foot"><button type="button" class="btn onb-cta onb-shim" data-setup="finish">Done</button></div>`;
  }
  host.innerHTML = `<div class="onb-page onb-at-link${id === "done" ? " onb-at-linked" : ""}">${top}<div class="onb-card">${backPill}${body}</div></div>`;
  host.querySelector(".onb-title").textContent = title;
  const pill = host.querySelector(".onb-back span");
  if (pill) pill.textContent = back === "win" ? "Back to my script" : "Back";
  host.querySelector(".setup-q").textContent = q;
  const w = host.querySelector(".setup-why");
  if (w && why) w.textContent = why;
  if (saved) host.querySelector(".setup-saved").textContent = saved;
  if (codeText) host.querySelector(".setup-code").textContent = codeText;
  onbLinkState();
}
/** The username screen's Next is greyed until something is typed, then it is the one moving button. */
function onbLinkState() {
  const host = setupHost();
  const input = host?.querySelector(".onb-handle-in");
  if (!input || SETUP_AT !== "link") return;
  const can = !!input.value.trim();
  host.querySelectorAll(".onb-cta").forEach((b) => { b.disabled = !can; b.classList.toggle("onb-shim", can); });
}

/* ---- Home: the goal chip, the new-numbers callout, the quota line ---- */

/** { text, pct } for the chip at the top of Home. pct is null when there is no bar to draw. */
function onbGoalChip() {
  const goal = ME.goal && ME.goal.target && GOAL_KINDS[ME.goal.metric] ? ME.goal : null;
  if (!goalMetric() || !goal) return { text: "Set your goal", pct: null };
  const gp = goalProgress(goal, POSTS, FOLLOWERS);
  const target = goal.target;
  let text;
  if (goal.metric === "deals") text = `${gp.value} of ${goalChipLabel(target, "deals")} brand ${target === 1 ? "deal" : "deals"} this month`;
  else if (goal.metric === "rate") text = gp.value == null ? goalLabel(target, "rate") : `${moneyLabel(gp.value)} of ${moneyLabel(target)} a video`;
  else if (goal.metric === "perform") text = gp.value == null ? goalLabel(target, "perform") : `${viewsLabel(gp.value) || "0"} of ${viewsLabel(target)} views a video`;
  else text = gp.value == null ? goalLabel(target, "grow") : `${viewsLabel(gp.value) || "0"} of ${viewsLabel(target)} followers`;
  return { text, pct: gp.value == null ? null : gp.pct };
}

/** A tracked video whose FIRST numbers arrived since Posts was last opened and within the last week, or null. -> { post, text } */
function onbNewNumbers() {
  if (!ONBOARD_V2_LIVE || !hasTracking() || !Array.isArray(POSTS)) return null;
  const seen = Date.parse(ME.postsSeenAt || "") || 0;
  const weekAgo = Date.now() - 7 * 864e5;
  let best = null;
  for (const p of POSTS) {
    let first = Infinity;
    for (const s of p.lynxr_post_views || []) {
      const t = Date.parse(s.at || "");
      if (s.views != null && Number.isFinite(t) && t < first) first = t;
    }
    if (first === Infinity || first <= seen || first <= weekAgo) continue;
    if (!best || first > best.first) best = { post: p, first };
  }
  if (!best) return null;
  const posted = Date.parse(best.post.posted_at || "");
  const recent = Number.isFinite(posted) && Date.now() - posted < 6 * 864e5;
  const text = recent ? `Your ${new Date(posted).toLocaleDateString("en-US", { weekday: "long" })} video has its first numbers`
    : Number.isFinite(posted) ? `Your video from ${new Date(posted).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} has its first numbers`
    : "Your latest video has its first numbers";
  return { post: best.post, text };
}

function paintHomeGoal() {
  const host = document.getElementById("home-goal");
  if (!host) return;
  const g = onbGoalChip();
  const key = `${g.text}|${g.pct}`;
  if (host.dataset.k === key) return;                   // unchanged: keep the DOM (and focus) as it is
  host.dataset.k = key;
  host.textContent = "";
  const b = document.createElement("button");
  b.type = "button";
  b.className = "onb-goal";
  b.innerHTML = `<span class="onb-goal-k">Goal</span><span class="onb-goal-v"></span>`
    + (g.pct != null ? `<span class="goal-bar onb-goal-bar" aria-hidden="true"><i></i></span>` : "")
    + `<span class="onb-goal-edit" aria-hidden="true">${ONB_ICON.pencil}</span><span class="sr-only">, change it</span>`;
  b.querySelector(".onb-goal-v").textContent = g.text;
  if (g.pct != null) b.querySelector(".goal-bar > i").dataset.pct = String(g.pct);
  b.addEventListener("click", () => {
    go({ kind: "you" });
    const card = document.getElementById("prof-card");
    card?.scrollIntoView({ block: "start" });
    (card?.querySelector('.prio-chip[aria-pressed="true"]') || card?.querySelector(".prio-chip"))?.focus({ preventScroll: true });
  });
  host.appendChild(b);
  paintPostsBars(host);
}
function paintHomeNews() {
  const host = document.getElementById("home-news");
  if (!host) return;
  const n = onbNewNumbers();
  const key = n ? n.text : "";
  if (host.dataset.k === key) return;
  host.dataset.k = key;
  host.textContent = "";
  if (!n) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "onb-news-card";
  b.innerHTML = `<span class="onb-news-dot" aria-hidden="true"></span><span class="onb-news-t"></span><span class="onb-news-see">See</span>`;
  b.querySelector(".onb-news-t").textContent = n.text;
  b.addEventListener("click", () => go({ kind: "posts" }));
  host.appendChild(b);
}
function paintHomeQuota() {
  const el = document.getElementById("home-quota");
  if (!el) return;
  const line = onbHomeQuotaLine();
  el.textContent = line;
  el.hidden = !line;
}
/** The rail's new-numbers callout and the dot on Posts. Built here on purpose: index.html is not cache-stamped, so a new
    element in it would not reach a browser that has the old page. */
function paintSideNews() {
  const nav = document.getElementById("nav-posts");
  if (!nav) return;
  let card = document.getElementById("side-news");
  if (!card) {
    card = document.createElement("div");
    card.id = "side-news";
    card.className = "onb-news onb-news-rail";
    card.hidden = true;
    card.innerHTML = `<p class="onb-news-t"></p><button type="button" class="linkish onb-news-go">See them</button>`;
    card.querySelector(".onb-news-go").addEventListener("click", () => go({ kind: "posts" }));
    nav.after(card);
  }
  let dot = nav.querySelector(".onb-dot");
  if (!dot) {
    dot = document.createElement("span");
    dot.className = "onb-dot";
    dot.setAttribute("aria-hidden", "true");
    dot.hidden = true;
    nav.appendChild(dot);
  }
  const n = !nav.hidden ? onbNewNumbers() : null;
  card.hidden = !n;
  dot.hidden = !n;
  if (n) card.querySelector(".onb-news-t").textContent = n.text;
}

/* ================================================================================================================
   DEV ONLY — localhost (and Cloudflare Pages preview, *.pages.dev) ?obtest=1 onboarding preview; inert in production.
   Owner, 2026-10-01: see the full-screen onboarding without an account. Hard gate: the hostname is exactly "localhost" or
   "127.0.0.1", or a Cloudflare Pages preview (ends in ".pages.dev"), AND the URL carries ?obtest=1; anywhere else (lynxr.io) nothing below runs and sign-in is untouched. With it:
   typing any email and pressing "continue with email" on the landing card (or submitting the sign-in / create form) skips
   Supabase entirely and opens the first run, greeting by that email. No network call is made: sbFetch and save are
   replaced by logs to the console, and the profile RPCs are answered from memory. DELETE THIS BLOCK BEFORE SHIPPING it
   if the preview is no longer wanted.

   POSTS PREVIEW (Phase B): http://localhost:8811/?obtest=1&view=posts opens the signed-in app on the Posts view with FAKE
   tracked videos and follower counts, and a small switcher at the bottom to flip between the four UGC priorities
   (deals, rate, perform, grow) and the other states (no goal, no priority, nothing measured yet, no verified profile, free plan,
   a failing sync, which shows the red dot on the account row). &metric=<name> picks the starting one. Log a deal and set a rate work against in-memory fakes. Nothing is
   read from or written to any database.

   HOME AND TOUR PREVIEW (2026-10-02):
     ?obtest=1                     the first run as before; when the questions finish (or are skipped) it lands on the welcome
                                   dashboard and the tour runs. The account is a FREE one (add &plan=max for a tracked one).
     ?obtest=1&view=home           straight to the welcome dashboard, signed in, with fake data and the same state switcher as
                                   Posts (plus "free plan" and "script writing"); the tour does not run by itself.
     ?obtest=1&view=home&tour=1    the same, and the tour starts at once. The switcher's "run tour" button starts it any time.

   ONBOARDING V2 PREVIEW (2026-10-09, plan lynxr-onboarding-v2.md):
     ?obtest=1&view=onboard        the first run without the landing card: steps 1-3 and the first paste. A pasted link queues a
                                   fake script that "finishes" ~4s later, and then the first-script screen opens by itself.
     ...&view=onboard&samples=1    the same, with two sample-video chips on step 3 (the real ONB_SAMPLES stays empty until the owner
                                   supplies videos).
     ?obtest=1&view=home&metric=news    Home with the "new numbers" callout (and the dot + card in the rail on a desktop)
     ...&metric=win                the first-script screen for an original script (no brand), shown on load
     ...&metric=winbrand           the first-script screen for a script written for a brand
     ...&metric=link               link TikTok (username, bio code, done) with the first-script screen behind it
     ...&hookcheck=pass|below      paints the "lynxr hook rules" line under a script's hook (94 at/above the bar, or 72 with the rule it misses);
                                   needs a script card on screen, e.g. &metric=winbrand, closed, then Library
     ...&roles=cm|staff|manager    my_roles() answers as a CM / staff / manager: the account menu shows "CM view" / "Manager view" /
                                   "Agency app"; a CM is never shown the link wall (try it with &metric=rosterwall)
     ...&roster=accepted&briefs=demo   an accepted roster creator with 7 Lynx briefs from 3 brands (rows under Library,
                                   brief tabs, an Older menu, one script already saved)
     ...&gifts=3|1|0|off|open|err  what my_gifts() answers (Invite friends: the account menu item, its chip and the rail
                                   callout); ?obtest=1&view=invite&gifts=3 opens the Invite friends view itself
   ================================================================================================================ */
// here and on Cloudflare Pages preview links (*.pages.dev, owner 2026-12-08: preview a phone session's branch with the app's
// sample data); never on lynxr.io. Nothing in it reads or writes a database, so a public preview link risks nothing.
const OBTEST = (location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname.endsWith(".pages.dev"))
  && new URLSearchParams(location.search).get("obtest") === "1";
if (OBTEST) {
  const log = (...a) => console.log("[obtest]", ...a);
  const fakeProfiles = [];
  const pstore = () => OBFAKE.profiles || fakeProfiles;     // the array the profile reads answer from: a state's own list, else the first-run one
  const presses = {};
  const OBFAKE = { insights: { platforms: { instagram: true, tiktok: new URLSearchParams(location.search).get("obins") === "both" }, connected: new URLSearchParams(location.search).get("obins") === "connected" ? [{ platform: "instagram", handle: "maya.makes", since: new Date(Date.now() - 864e5).toISOString(), status: "active" }] : [] }, posts: [], followers: [], profiles: null, showcase: { featured: false, changed_at: null, approved: [] }, plan: { status: "active", plan_code: "max", features: ["post_tracking", "advanced_coaching"], plans: { max: { label: "max" } }, has_customer: false } };
  /* &briefs=demo (plan creator-library-campaign-sections.md): briefs from three brands, uuid-shaped ids like the real ones.
     OncourseAI has five (one spelled "Oncourse AI", still the same row), so it gets four tabs and an Older menu. */
  const OB_B = (n) => `0b000000-0000-4000-8000-00000000000${n}`;
  const obAgo = (days) => new Date(Date.now() - days * 864e5).toISOString();
  const OB_BRIEFS = [
    { id: OB_B(1), client_name: "OncourseAI", title: "OncourseAI Oct 26th - Nov 2nd Content Brief", sent_at: obAgo(0.05), formats: 2 },
    { id: OB_B(2), client_name: "Write-it.us", title: "Write-it Content Brief 10/26/26 - 11/1/26", sent_at: obAgo(2), formats: 1 },
    { id: OB_B(3), client_name: "OncourseAI", title: "OncourseAI 10/21 - 10/28 Content Brief", sent_at: obAgo(8), formats: 2 },
    { id: OB_B(4), client_name: "Oncourse AI", title: "OncourseAI 10/13 - 10/20 Content Brief", sent_at: obAgo(16), formats: 1 },
    { id: OB_B(5), client_name: "OncourseAI", title: "OncourseAI 10/5 - 10/12 Content Brief", sent_at: obAgo(23), formats: 1 },
    { id: OB_B(6), client_name: "Cloey: Style Companion", title: "Cloey: 10/4 - 10/11 Content Brief", sent_at: obAgo(27), formats: 1 },
    { id: OB_B(7), client_name: "OncourseAI", title: "OncourseAI 9/24 1st Brief", sent_at: obAgo(37), formats: 1 },
  ];
  const obFmt = (bid, n, title) => ({ id: `${bid}-f${n}`, title,
    source_url: `https://www.tiktok.com/@demo.brief/video/771000000000000${bid.slice(-1)}${n}00`,
    hook: "Nobody tells you this about nursing school.", delivery: "spoken",
    beats: [{ t: "0-3s", say: "Nobody tells you this about nursing school.", do: "Talk straight to camera" },
            { t: "3-10s", say: "This app quizzes me while I make coffee.", do: "Show the app on your phone" }],
    cta: "Link's in my bio.", caption: "study hack", clip_state: "failed" });
  const OB_BRIEF_DOC = (id) => {
    const b = OB_BRIEFS.find((x) => x.id === id);
    if (!b) return null;
    return { v: 1, title: b.title, client: { name: b.client_name, sells: "A study app", audience: "", features: [] },
      instructions: "", sent_at: b.sent_at,
      formats: Array.from({ length: b.formats }, (_, i) => obFmt(b.id, i + 1, i ? "Day in my life" : "Hook and demo")) };
  };
  sbFetch = async function (path, opts = {}) {      // eslint-disable-line no-func-assign -- preview only
    const body = opts.body ? JSON.parse(opts.body) : null;
    log("no network:", opts.method || "GET", path, body);
    if (path.includes("/rest/v1/lynxr_posts")) return OBFAKE.posts;
    if (path.includes("/rest/v1/lynxr_profile_followers")) return OBFAKE.followers;
    if (path.includes("/rpc/my_plan")) return OBFAKE.plan;
    if (path.includes("/rpc/my_showcase")) return { ...OBFAKE.showcase };
    if (path.includes("/rpc/my_coach")) return OBFAKE.coach ? JSON.parse(JSON.stringify(OBFAKE.coach)) : { tier: "free", state: "none" };     // &metric=coachready|coachpro|performfree|coachlearning|coachnone
    if (path.includes("/rpc/my_insights")) return JSON.parse(JSON.stringify(OBFAKE.insights));     // ?obins=both also offers TikTok; ?obins=connected starts with Instagram connected
    if (path.includes("/rpc/disconnect_my_insights")) {
      OBFAKE.insights.connected = OBFAKE.insights.connected.filter((c) => !(c.platform === body.p_platform && c.handle === body.p_handle));
      return { ok: true, removed: 1 };
    }
    if (path.includes("/rpc/set_my_showcase_consent")) {
      OBFAKE.showcase = { featured: !!body.p_on, changed_at: new Date().toISOString(), approved: body.p_on ? OBFAKE.showcase.approved : [] };
      return { ok: true, featured: !!body.p_on, withdrawn: 0 };
    }
    if (path.includes("/rpc/link_my_post_script")) {
      const post = OBFAKE.posts.find((x) => x.id === body.p_post_id);
      if (!post) return { ok: false, why: "no_post" };
      const aid = body.p_adaptation_id;
      if (aid && ![...(ME.adaptations || []), ...(ME.trash || [])].some((a) => a.id === aid)) return { ok: false, why: "no_record" };
      post.adaptation_id = aid || null;
      return { ok: true };
    }
    if (path.includes("/rpc/set_my_profile")) {
      const h = String(body.p_handle || "").toLowerCase().replace(/^@/, "");
      if (!pstore().some((p) => p.platform === body.p_platform && p.handle === h)) {
        pstore().push({ platform: body.p_platform, handle: h, verify_code: "lynxr-test01", verified_at: null,
          status: "unverified", verify_tries: 0, last_checked_at: null, check_requested_at: null, last_scan_ok_at: null });
      }
      return { ok: true, platform: body.p_platform, handle: h, verify_code: "lynxr-test01", status: "unverified" };
    }
    if (path.includes("/rpc/remove_my_profile")) {
      const i = pstore().findIndex((p) => p.platform === body.p_platform && p.handle === body.p_handle);
      if (i >= 0) pstore().splice(i, 1);
      return i >= 0;
    }
    if (path.includes("/rpc/request_profile_check")) {
      // The first "check my bio" press comes back not-found, the second verified, so both states can be seen.
      const k = `${body.p_platform}|${body.p_handle}`;
      presses[k] = (presses[k] || 0) + 1;
      const n = presses[k];
      const req = pstore().find((p) => `${p.platform}|${p.handle}` === k);
      if (req) req.check_requested_at = new Date().toISOString();   // so the preview can show "Checking now"
      setTimeout(() => {
        const pr = pstore().find((p) => `${p.platform}|${p.handle}` === k);
        if (!pr) return;
        pr.last_checked_at = new Date().toISOString();
        pr.check_requested_at = null;
        pr.verify_tries += 1;
        if (n >= 2) { pr.status = "verified"; pr.verified_at = pr.last_checked_at; } else pr.status = "code_not_found";
      }, 1500);
      return { ok: true };
    }
    if (path.includes("/rest/v1/lynxr_profiles")) return pstore().slice();
    if (path.includes("/rpc/my_roles")) {       // ?roles=cm|staff|manager (CM portal + manager plans): who this fake account is
      const rr = new URLSearchParams(location.search).get("roles");
      return { staff: rr === "staff", cm: rr === "cm", manager: rr === "manager", companies: rr === "cm" ? 1 : 0 };
    }
    if (path.includes("/rpc/my_agency_brief_files") || path.includes("/rpc/my_agency_brief_file_beats")) return [];
    if (path.includes("/rpc/my_agency_brief")) return OB_BRIEF_DOC(body && body.p_id);
    if (path.includes("/rpc/my_agency")) {      // ?roster=accepted|invited|left|none; the link-wall state defaults to accepted, every other state to none
      const rs = new URLSearchParams(location.search).get("roster") || OBFAKE.roster
        || (new URLSearchParams(location.search).get("metric") === "rosterwall" ? "accepted" : "none");
      const st = ["accepted", "invited", "left"].includes(rs) ? rs : "none";
      const demo = st === "accepted" && new URLSearchParams(location.search).get("briefs") === "demo";
      return { state: st, briefs: demo ? OB_BRIEFS.map((b) => ({ ...b })) : [], campaign: "Cloey" };
    }
    if (path.includes("/rpc/my_gifts")) {      // ?gifts=3|1|0|off|open|err (Invite friends, waitlist-beli-referrals B12)
      const gq = new URLSearchParams(location.search).get("gifts");
      const G = { on: true, gate_open: false, code: "ABCDEFGH", total: 3, left: 3, waiting: 0, joined: 0, crew: 0, title: null };
      if (gq === "err") throw new Error("500 obtest: my_gifts");
      if (gq === "3") return { ...G };
      if (gq === "1") return { ...G, left: 1, waiting: 1, joined: 1, crew: 1 };
      if (gq === "0") return { ...G, left: 0, waiting: 1, joined: 2, crew: 2 };
      if (gq === "open") return { ...G, gate_open: true };
      return { on: false };                     // "off", or absent
    }
    return null;
  };
  save = function () { log("save (no-op)", JSON.stringify({ priority: ME.priority, goal: ME.goal, setup: ME.setup })); editSaveLanded(editRevsNow()); };   // eslint-disable-line no-func-assign -- the preview "lands" every autosave so its status reads Saved
  // (the literal, not TOUR_SEEN_KEY: that const is declared further down and is not initialised yet when this block runs)
  try { sessionStorage.removeItem("lynxr_tour_seen"); } catch {}  // a reload of the preview shows the tour again
  const qs = new URLSearchParams(location.search);
  if (qs.get("samples") === "1") ONB_SAMPLES_PREVIEW = [      // both pass linkShape
    { label: "Product demo", url: "https://www.tiktok.com/@lynxr.io/video/7420000000000000001" },
    { label: "Unboxing", url: "https://www.instagram.com/reel/C0bTestReel01/" }];
  if (qs.get("plan") !== "max" && !["posts", "home"].includes(qs.get("view"))) OBFAKE.plan = { ...OBFAKE.plan, plan_code: "free", features: [] };   // a new account is a free one
  /* A script for the fake worker to "write" (v2 first-run preview): a made-up video's own script, and a brand rewrite of it. */
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const OB_SCRIPT = { duration: 22, script: { segments: [[0, 2.6, "I was today years old when I found out this does that."], [2.6, 8.4, "Watch. One take, no filter."], [8.4, 14.8, "That's just how it looks on me."], [14.8, 22, "It's twenty dollars at Target. Link's in my bio."]] },
    shots: [{ t: 0, visual: "Close-up of the product in hand", onscreen_text: "wait for it" }, { t: 8.4, visual: "Face to camera, window light", onscreen_text: "" }] };
  const OB_ADAPT = { hook: "I was today years old when I found out Glow Serum does this.", delivery: "spoken",
    beats: [{ t: "0-3s", say: "I was today years old when I found out Glow Serum does this.", do: "Hold the bottle up to the camera" },
      { t: "3-12s", say: "Watch. One coat, no filter, no edits.", do: "Apply it in one take" },
      { t: "12-20s", say: "That's just how it looks.", do: "Turn to the window light" }],
    cta: "It's $24 at Glow. Link's in my bio.", caption: "no filter needed" };
  /* &hookcheck=pass|below: the worker's small hookCheck record, so the preview can paint the hook-rules line (HOOK_CHECK_PREVIEW). */
  const hcq = qs.get("hookcheck");
  if (hcq === "pass" || hcq === "below") HOOK_CHECK_PREVIEW = true;
  const obHookCheck = () => (hcq === "pass" ? { v: "hook-r1", score: 94, bar: 90, below: false, hook: OB_ADAPT.hook, rules: ["H1", "H2"], at: new Date().toISOString() }
    : hcq === "below" ? { v: "hook-r1", score: 72, bar: 90, below: true, hook: OB_ADAPT.hook, rules: ["H1"], at: new Date().toISOString() } : null);
  /* Every script that has been writing for 4 seconds finishes: the original script always, the brand rewrite when a brand was ticked. */
  let obWorkerOn = false;
  const obFakeWorker = () => {
    let changed = false;
    for (const a of ME.adaptations || []) {
      if (!isWriting(a) || Date.now() - Date.parse(a.addedAt || "") < 4000) continue;
      a.source = clone(OB_SCRIPT);
      if (a.brandId) { a.adaptation = clone(OB_ADAPT); const hc = obHookCheck(); if (hc) a.hookCheck = hc; }
      a.status = "done";
      a.processedAt = new Date().toISOString();
      changed = true;
    }
    if (changed) { renderSide(); renderPane(); onbMaybeWin(); }
  };
  const start = (email) => {
    SB_EMAIL = String(email || "").trim() || "preview@example.com";
    ME = { ...BLANK_ME };
    PROFILES = [];
    TOUR_TAB_SEEN = false;
    if (!obWorkerOn) { obWorkerOn = true; setInterval(obFakeWorker, 1000); }
    // When the questions close, open the app behind them (there is no sign-in here); Home and the tour follow from that.
    SETUP_CLOSED_HOOK = () => { if (!unlocked) { markSetupSeen(); unlock(); } };
    log("first run for", SB_EMAIL);
    openSetupModal(true);
  };
  // Capture phase, so these run before home.js's and the gate's own handlers.
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.("#hxs-go")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    start(document.getElementById("hxs-email")?.value);
  }, true);
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "gate-form") return;
    e.preventDefault(); e.stopImmediatePropagation();
    start(document.getElementById("email")?.value);
  }, true);

  /* ---- the Posts preview: fake tracked videos for each goal ---- */
  const wantView = qs.get("view");
  if (wantView === "onboard") setTimeout(() => start("maya@example.com"), 0);      // opens the first run without the landing card
  const wantPosts = wantView === "posts" || wantView === "home" || wantView === "invite";     // invite: the home preview, on Invite friends
  if (wantPosts) setTimeout(() => {            // after the whole script has run: unlock() and `unlocked` are not ready before
    const DAY = 864e5, NOW0 = Date.now();
    const at = (ms) => new Date(ms).toISOString();
    // [day, views, likes, comments] snapshots, as the pipeline writes them
    const mk = (id, plat, ageDays, cap, views, likes, comments, snaps) => {
      const posted = NOW0 - ageDays * DAY;
      return { id, platform: plat, handle: "maya.makes",
        url: plat === "tiktok" ? `https://www.tiktok.com/@maya.makes/video/${id}` : `https://www.instagram.com/reel/OB${id}/`,
        caption: cap, posted_at: at(posted), views, likes, comments, metrics_at: at(NOW0 - 3600e3), adaptation_id: null,
        lynxr_post_views: snaps.map(([d, v, l, c]) => ({ day: d, views: v, likes: l, comments: c, at: at(posted + d * DAY) })) };
    };
    const ALL_POSTS = [
      mk(1, "tiktok", 0.1, "just posted: 3 things i wish i knew before my first week as an EMT\nmore below", null, null, null, []),
      mk(2, "instagram", 2, "studying with a timer, but make it a game", 1200, 88, 9, [[0, 300, 20, 2], [1, 1200, 88, 9]]),
      mk(3, "tiktok", 3.4, "Nobody talks about the boring part of nursing school", 0, 0, 0, [[0, 0, 0, 0], [1, 0, 0, 0], [3, 0, 0, 0]]),
      mk(4, "tiktok", 9, "My 5am routine as an esthetician, honestly", 12400, 810, 64, [[0, 640, 52, 3], [1, 3100, 210, 18], [3, 8000, 520, 40], [7, 11200, 790, 60]]),
      mk(5, "instagram", 12, "what i charge for a first facial (and why)", 6300, 430, 31, [[0, 400, 30, 2], [1, 2200, 160, 11], [3, 4400, 300, 20], [7, 6100, 410, 28]]),
      mk(6, "tiktok", 16, "day in my life: back to back clients", 9000, 660, 48, [[0, 500, 40, 3], [1, 3000, 240, 17], [3, 6400, 480, 33], [7, 8800, 650, 46]]),
      mk(7, "tiktok", 20, "the one product i would never use again", 4000, 230, 19, [[0, 200, 12, 1], [1, 1400, 80, 6], [3, 2900, 160, 12], [7, 3900, 220, 18]]),
      mk(8, "instagram", 24, "how i book out a month ahead", 9400, 600, 40, [[0, 700, 50, 3], [1, 3500, 260, 14], [3, 6800, 440, 26], [7, 9100, 580, 38]]),
      mk(9, "tiktok", 33, "answering your skincare questions, part 3", 15200, 1100, 90, [[0, 900, 70, 5], [1, 4800, 360, 30], [3, 9800, 720, 58], [7, 13100, 960, 77], [30, 15200, 1100, 90]]),
    ];
    const mkDeals = (n) => [
      ...Array.from({ length: n }, (_, i) => ({ at: at(NOW0 - i * 60e3), brand: i === 0 ? "Glow Skincare" : "" })),
      { at: at(NOW0 - 40 * DAY), brand: "An earlier month" }];
    // Two profiles, 30 days of follower counts each, growing.
    const ALL_FOLLOWERS = [];
    for (let i = 29; i >= 0; i -= 1) {
      const d = new Date(NOW0 - i * DAY).toISOString().slice(0, 10);
      ALL_FOLLOWERS.push({ platform: "tiktok", handle: "maya.makes", day: d, followers: 4800 + (29 - i) * 24 + ((29 - i) % 4) * 6 });
      ALL_FOLLOWERS.push({ platform: "instagram", handle: "maya.makes", day: d, followers: 2900 + (29 - i) * 4 });
    }
    ALL_FOLLOWERS.reverse();                    // newest first, as the query returns them
    const verified = [["tiktok", "maya.makes"], ["instagram", "maya.makes"]].map(([platform, handle]) => ({
      platform, handle, verify_code: "lynxr-test01", verified_at: at(NOW0 - 20 * DAY), status: "verified", verify_tries: 1,
      last_checked_at: at(NOW0 - 20 * DAY), last_scan_ok_at: at(NOW0 - 3600e3) }));
    const DEFAULT_STATE = wantView === "posts" ? "perform" : "deals";
    // A free or pro account offers pro for sale; anything else is a max one. Tracking is the same for all of them.
    const planFor = (st) => (st.plan === "free" || st.plan === "pro")
      ? { ...OBFAKE.plan, plan_code: st.plan, features: [], plans: { pro: { label: "lynxr pro", for_sale: true }, max: { label: "max" } } }
      : { ...OBFAKE.plan, plan_code: "max", features: st.features || ["post_tracking", "advanced_coaching"] };
    /* The coach preview: a made-up note for the fake videos above, trimmed to the depth the state's plan buys exactly as supabase/coach.sql's
       my_coach() trims it (same key lists), so what paints here is what each tier would be sent. */
    const coachFor = (st) => {
      const tier = st.plan === "free" ? "free" : st.plan === "pro" ? "pro" : "max";
      const p = (post_id, over) => ({ post_id, ...over });
      const note = st.coach === "learning"
        ? { v: 1, state: "learning", platform: "tiktok", not_yet: "lynxr needs 4 of your videos that have been up a week and that it has listened to, before it can tell you what is different about one of them. it has 2.",
            posts: [p(4, { curve: "climbing", days: 7, views: 11200, line: "it was still climbing at its last reading, on day 7" }),
                    p(5, { curve: "climbing", days: 7, views: 6100, line: "it was still climbing at its last reading, on day 7" })], working_on: [] }
        : st.coach === "nothing"
          ? { v: 1, state: "nothing", not_yet: "lynxr has not measured one of your videos yet. it checks your linked accounts once a day.", posts: [], working_on: [] }
          : { v: 1, state: "ready", platform: "tiktok", median_views: 8950,
              posts: [
                p(2, { curve: "climbing", days: 1, views: 1200, line: "it was still climbing at its last reading, on day 1" }),
                p(3, { curve: "no_views", days: 3, views: 0, line: "it has no views in the readings lynxr took" }),
                p(4, { curve: "climbing", days: 7, views: 11200, views7: 11200, times_median: 1.3, verdict: "stronger",
                       line: "it was still climbing at its last reading, on day 7; 11,200 views a week in, 1.3× your own usual",
                       prose: "Your views kept climbing through day 7 and reached 11,200, which is 1.3× your own usual. Someone was talking from the first second.",
                       moments: [], shape: { speech_start_s: 0.2, words_first_3s: 13, longest_silence_s: 0.4, longest_silence_at_s: 9.1, duration_s: 14.2 } }),
                p(5, { curve: "climbing", days: 7, views: 6100, views7: 6100, times_median: 0.7, verdict: "weaker",
                       line: "it was still climbing at its last reading, on day 7; 6,100 views a week in, 0.7× your own usual",
                       moments: [{ kind: "quiet_start", at_s: 0, text: "nobody spoke until second 2.9" }, { kind: "repeat", at_s: 6.1, text: "at second 6.1 you say again what you said at second 2.9" }],
                       shape: { speech_start_s: 2.9, words_first_3s: 4, longest_silence_s: 1.2, longest_silence_at_s: 7.4, duration_s: 21 } }),
                p(6, { curve: "climbing", days: 7, views: 8800, views7: 8800, times_median: 1, verdict: "usual",
                       line: "it was still climbing at its last reading, on day 7; 8,800 views a week in, 1× your own usual", moments: [],
                       shape: { speech_start_s: 0.6, words_first_3s: 11, duration_s: 17 } }),
                p(7, { curve: "climbing", days: 7, views: 3900, views7: 3900, times_median: 0.4, verdict: "weaker",
                       line: "it was still climbing at its last reading, on day 7; 3,900 views a week in, 0.4× your own usual",
                       prose: "Your views kept climbing through day 7 but reached only 3,900, which is 0.4× your own usual. Nobody spoke until second 3.1.",
                       moments: [{ kind: "quiet_start", at_s: 0, text: "nobody spoke until second 3.1" }, { kind: "late_line", at_s: 22, text: "the line with the most numbers and names in it starts at second 22" }],
                       shape: { speech_start_s: 3.1, words_first_3s: 3, longest_silence_s: 0.8, longest_silence_at_s: 12, best_line_at_s: 22, duration_s: 26 } }),
                p(9, { curve: "grew", days: 30, views: 15200, views7: 13100, times_median: 1.5, verdict: "stronger",
                       line: "it kept growing through day 30; 13,100 views a week in, 1.5× your own usual",
                       moments: [{ kind: "payoff_late", at_s: 18, text: "the payoff beat of your script (beat 3) starts at second 18, 6 seconds after the script puts it" }],
                       shape: { speech_start_s: 0.3, words_first_3s: 12, longest_silence_s: 0.5, longest_silence_at_s: 4, duration_s: 28,
                                beats: [{ i: 1, of: 3, kind: "beat", start_s: 0.3, end_s: 3.2, planned_s: 0 }, { i: 2, of: 3, kind: "beat", start_s: 4.1, end_s: 9, planned_s: 4 },
                                        { i: 3, of: 3, kind: "beat", payoff: true, start_s: 18, end_s: 24, planned_s: 12 }] } })],
              working_on: [{ said: "start talking inside the first second", because: "your 3 stronger videos typically had someone talking by 0.6s; your 3 quieter ones typically waited 2.9s before anyone spoke",
                             signal: "speech_start_s", direction: "below", was: 2.9, target: 0.6, n_good: 3, n_poor: 3, set_at: at(NOW0 - 12 * DAY),
                             since: { posts: 2, median: 0.8, moved: true, curve_better: true } }] };
      // The depth rule, copied from supabase/coach.sql: free = the tip and the newest video's read; pro = the evidence and every read and its moments; max = all of it.
      const pick = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => keys.includes(k)));
      if (tier === "max") return { ...note, tier, built_at: at(NOW0) };
      const pro = tier === "pro";
      return { ...pick(note, pro ? ["state", "not_yet", "platform", "median_views"] : ["state", "not_yet", "platform"]), tier, built_at: at(NOW0),
        working_on: (note.working_on || []).slice(0, 1).map((w) => pick(w, pro ? ["said", "because", "since", "signal", "was", "target", "n_good", "n_poor"] : ["said", "n_good", "n_poor"])),
        posts: (note.posts || []).slice(0, pro ? 99 : 1).map((e) => pick(e, pro ? ["post_id", "curve", "days", "views", "from_h", "by_h", "views7", "times_median", "verdict", "line", "prose", "moments"]
          : ["post_id", "curve", "days", "from_h", "by_h", "times_median", "verdict", "line"])) };
    };
    const STATES = {
      coachready:   { label: "coach: ready (max)", priority: "perform", goal: 10000, coach: "ready" },
      coachpro:     { label: "coach: ready (pro)", priority: "perform", goal: 10000, plan: "pro", coach: "ready" },
      coachlearning:{ label: "coach: learning", priority: "perform", goal: 10000, coach: "learning" },
      coachnone:    { label: "coach: nothing measured", priority: "perform", goal: 10000, coach: "nothing" },
      deals:        { label: "deals goal", priority: "deals", goal: 5, deals: 2 },
      dealsnone:    { label: "deals, none logged", priority: "deals", goal: 5, deals: 0 },
      rate:         { label: "rate goal", priority: "rate", goal: 500, rate: 250 },
      ratenone:     { label: "rate, not set", priority: "rate", goal: 500, rate: null },
      perform:      { label: "perform goal", priority: "perform", goal: 10000 },
      performempty: { label: "perform, nothing measured", priority: "perform", goal: 10000, posts: [] },
      performnoprof:{ label: "perform, no profile", priority: "perform", goal: 10000, posts: [], followers: [], profiles: [] },
      performfree:  { label: "perform, free plan (+ coach, free depth)", priority: "perform", goal: 10000, plan: "free", coach: "ready", profiles: [{ ...verified[0] }] },
      grow:         { label: "grow goal", priority: "grow", goal: 10000 },
      privateprof:  { label: "tracking: an account went private", priority: "perform", goal: 10000, profiles: [{ ...verified[0], scan_state: "private", scan_state_at: at(NOW0 - 2 * DAY) }, { ...verified[1], scan_state: "ok" }] },
      goneprof:     { label: "tracking: a username is gone", priority: "perform", goal: 10000, profiles: [{ ...verified[0], scan_state: "ok" }, { ...verified[1], scan_state: "gone", scan_state_at: at(NOW0 - 3 * DAY) }] },
      failingprof:  { label: "tracking: unread for 3 days", priority: "perform", goal: 10000, profiles: [{ ...verified[0], scan_state: "failing", scan_state_at: at(NOW0 - 3 * DAY) }, { ...verified[1], scan_state: "ok" }] },
      allprivate:   { label: "tracking: every account private, no videos", priority: "perform", goal: 10000, posts: [], profiles: verified.map((p) => ({ ...p, scan_state: "private", scan_state_at: at(NOW0 - DAY) })) },
      rosterwall:   { label: "roster, no profile (link wall)", priority: "deals", goal: 5, deals: 2, posts: [], followers: [], profiles: [] },
      noprofile:    { label: "grow, no profile", priority: "grow", goal: 10000, posts: [], followers: [], profiles: [] },
      nogoal:       { label: "no goal", priority: "deals", goal: null },
      nobrands:     { label: "no brands", priority: "deals", goal: 5, deals: 2, nobrands: true },
      nopriority:   { label: "no priority (setup dot)", priority: null, goal: null },
      syncfail:     { label: "not syncing (red dot)", priority: "deals", goal: 5, deals: 2, syncfail: true },
      syncsetup:    { label: "not syncing + setup", priority: null, goal: null, syncfail: true },
      free:         { label: "free plan", priority: "deals", goal: 3, deals: 1, plan: "free", profiles: [{ ...verified[0], verified_at: null, status: "unverified" }, { ...verified[1] }] },
    };
    if (wantView === "home") {
      STATES.writing = { label: "script writing", priority: "deals", goal: 5, deals: 2, writing: true };
      // onboarding v2 (plan lynxr-onboarding-v2.md): the new-numbers callout and the three post-win screens
      STATES.news = { label: "new numbers callout", priority: "deals", goal: 5, deals: 2, news: true };
      STATES.win = { label: "first script (original)", priority: "deals", goal: 5, deals: 0, win: "original", profiles: [] };
      STATES.winbrand = { label: "first script (brand)", priority: "deals", goal: 5, deals: 0, win: "brand", profiles: [] };
      STATES.link = { label: "link tiktok", priority: "deals", goal: 5, deals: 0, link: true, profiles: [] };
    }
    // Fake Library: three videos with a script each, so "recent scripts" has something in it.
    let st0 = {};
    const fakeLib = () => {
      const lib = [], ads = [];
      [["EMT", "3 things i wish i knew before my first week as an EMT", "done"], ["nursing", "Nobody talks about the boring part of nursing school", "done"],
        ["esthetician", "My 5am routine as an esthetician, honestly", "error"]].forEach(([k, title, st], i) => {
        const url = `https://www.tiktok.com/@demo.${k}/video/77000000000000000${i}`;
        const at = new Date(NOW0 - (i + 1) * DAY).toISOString();
        lib.push({ id: `ob-l${i}`, url, canon: canonUrl(url), title, platform: "tiktok", addedAt: at });
        // The first two videos are scripted for the fake brands, the third has no brand yet, so Library's By brand view has groups.
        const bid = st0.nobrands ? null : i === 0 ? "ob-b1" : i === 1 ? "ob-b2" : null;
        ads.push({ id: `ob-a${i}`, libraryId: `ob-l${i}`, sourceUrl: url, brandId: bid, brandName: bid ? (bid === "ob-b1" ? "Glow Skincare" : "Northwind Coffee") : "", title, status: st, addedAt: at, processedAt: at });
      });
      return { lib, ads };
    };
    const apply = (key) => {
      const st = STATES[key] || STATES[DEFAULT_STATE];
      st0 = st;
      // A stepper left open by an earlier state is hidden WITHOUT its close hooks (they would navigate and re-decide).
      const sm = document.getElementById("setup-modal");
      if (sm && !sm.hidden) {
        sm.hidden = true;
        sm.classList.remove("setup-full", "onb-v2");
        document.body.classList.remove("modal-open", "setup-full-on");
      }
      ONB_LAND = null; ONB_SEND = null;
      // Fake brands in Library: two named ones with scripts, one named one with none yet. The "no brands" state has none at all.
      ME.brands = st.nobrands ? [] : [
        { id: "ob-b1", name: "Glow Skincare", site: "glowskincare.example", description: "", objective: "", niche: "skincare", code: "LYNX-OB1" },
        { id: "ob-b2", name: "Northwind Coffee", site: "", description: "", objective: "", niche: "coffee", code: "LYNX-OB2" },
        { id: "ob-b3", name: "Daily Greens", site: "", description: "", objective: "", niche: "", code: "LYNX-OB3" }];
      ME.priority = st.priority;
      ME.goal = st.goal ? { metric: st.priority, target: st.goal, at: at(NOW0) } : null;
      if (!st.priority || !st.goal) ME.setup = null;      // setup answers recorded earlier in this tab must not hide the "setup not finished" dot
      ME.deals = mkDeals(st.deals ?? 2);
      ME.rate = st.rate ? { usd: st.rate, at: at(NOW0) } : null;
      ME.postsSeenAt = st.news ? at(NOW0 - 3 * DAY) : at(NOW0);
      ME.firstWin = { at: at(NOW0), adid: null, tip: at(NOW0) };      // the first-script screen has been seen, unless the state is one that shows it
      ME.briefsSeen = null;   // re-seed the unread dots for each state
      OBFAKE.posts = (st.posts || ALL_POSTS).map((x) => ({ ...x }));
      OBFAKE.followers = st.followers || ALL_FOLLOWERS;
      OBFAKE.plan = planFor(st);
      PLAN = OBFAKE.plan;
      PROFILES = st.profiles || verified;
      if (key === "rosterwall" || st.win || st.link) PROFILES.length = 0;      // a username added in an earlier visit to this state must not carry over
      OBFAKE.profiles = PROFILES;
      {
        const f = fakeLib();
        if (st.writing) {
          const url = "https://www.tiktok.com/@demo.new/video/770000000000000009";
          f.lib.unshift({ id: "ob-lw", url, canon: canonUrl(url), title: "", platform: "tiktok", addedAt: at(NOW0) });
          f.ads.unshift({ id: "ob-aw", libraryId: "ob-lw", sourceUrl: url, brandId: null, brandName: "", title: "", status: "running", phase: "transcribing", addedAt: at(NOW0 - 20e3) });
        }
        ME.library = f.lib; ME.adaptations = f.ads;
        if (st.win || st.link) {       // ONE finished script, 60 seconds old: a brand-new account's first
          const url = "https://www.tiktok.com/@demo.win/video/7700000000000000099";
          const brand = st.win === "brand";
          ME.library = [{ id: "ob-lwin", url, canon: canonUrl(url), title: "", platform: "tiktok", addedAt: at(NOW0 - 60e3) }];
          ME.adaptations = [{ id: "ob-awin", libraryId: "ob-lwin", sourceUrl: url, brandId: brand ? "ob-b1" : null, brandName: brand ? "Glow Skincare" : "",
            title: "", status: "done", addedAt: at(NOW0 - 60e3), processedAt: at(NOW0), source: clone(OB_SCRIPT), ...(brand ? { adaptation: clone(OB_ADAPT) } : {}),
            ...(brand && obHookCheck() ? { hookCheck: obHookCheck() } : {}) }];
        }
      }
      if (new URLSearchParams(location.search).get("briefs") === "demo" && !st.win && !st.link) {
        // One OncourseAI script already saved from the 10/21 brief, filed under an OncourseAI brand the way addAgencyFormat files it.
        const f3 = obFmt(OB_B(3), 1, "Hook and demo"), t3 = at(NOW0 - 7 * DAY);
        ME.brands.push({ id: "ob-b4", name: "OncourseAI", site: "", description: "A study app", objective: "", niche: "", code: "LYNX-OB4" });
        ME.library.push({ id: "ob-lcopy", url: f3.source_url, canon: canonUrl(f3.source_url), title: f3.title, platform: "tiktok", addedAt: t3 });
        ME.adaptations.push({ id: "ob-acopy", libraryId: "ob-lcopy", sourceUrl: f3.source_url, brandId: "ob-b4", brandName: "OncourseAI",
          title: f3.title, status: "done", addedAt: t3, code: "LYNX-OB4",
          adaptation: { hook: f3.hook, delivery: f3.delivery, beats: f3.beats, cta: "", caption: f3.caption },
          fromAgency: { briefId: OB_B(3), formatId: f3.id, client: "OncourseAI", at: t3 } });
      }
      POSTS = OBFAKE.posts; FOLLOWERS = OBFAKE.followers; POSTS_STATE = "ok";
      COACH_PREVIEW = !!st.coach;             // the preview paints the coach even while COACH_APP_LIVE is off; this flag exists only inside this localhost-only block
      OBFAKE.coach = st.coach ? coachFor(st) : null;
      COACH = null;
      if (st.coach) setCoach(OBFAKE.coach);
      SHOWCASE_ME = { ...OBFAKE.showcase };
      SYNC_OK = !st.syncfail; renderSyncBadge();
      renderSide();
      go(wantView === "home" ? { kind: "new" } : { kind: "posts" });
      // The link wall goes through its real predicate: roster answer first, so ?roster=none|invited|left shows no wall at all.
      hideLinkWall();
      OBFAKE.roster = key === "rosterwall" ? "accepted" : "none";      // the state just chosen, not the URL (which is rewritten below)
      if (key === "rosterwall") {
        LINKWALL_RELEASED = false; LINKWALL_ADDED = [];
        Promise.all([refreshAgency(), myRolesOnce()]).then(() => { if (linkWallDue()) openLinkWall(); });
      }
      bar.querySelectorAll("button[data-state]").forEach((b) => {
        if (b.dataset.state === "tour") return;
        const on = b.dataset.state === key;
        b.setAttribute("aria-pressed", String(on));
        b.style.background = on ? "#fff" : "rgba(255,255,255,.1)";
        b.style.color = on ? "#14122b" : "#fff";
      });
      const u = new URL(location.href); u.searchParams.set("metric", key); history.replaceState(history.state, "", u);
      if (st.win) { ME.firstWin = null; onbMaybeWin(); }
      if (st.link) { ME.firstWin = { at: at(NOW0), adid: "ob-awin", tip: at(NOW0) }; openSetupModal(true, "link"); }
    };
    // The switcher: a fixed strip at the bottom, styled through CSSOM (the CSP drops inline style attributes).
    const bar = document.createElement("div");
    bar.id = "obtest-bar"; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Preview state (dev only)");
    Object.assign(bar.style, { position: "fixed", left: "50%", bottom: "10px", transform: "translateX(-50%)", zIndex: "99999",
      display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "6px", maxWidth: "calc(100vw - 16px)", padding: "8px",
      background: "rgba(20,18,43,.92)", border: "1px solid rgba(255,255,255,.25)", borderRadius: "14px", font: "12px/1.2 system-ui, sans-serif" });
    const tag = document.createElement("button");     // pressing it folds the strip away (it covers the bottom of a phone screen)
    tag.type = "button";
    Object.assign(tag.style, { color: "#d8d4ee", alignSelf: "center", padding: "4px", textTransform: "none", background: "none", border: "0", cursor: "pointer", font: "inherit" });
    const setOpen = (open) => {
      tag.setAttribute("aria-expanded", String(open));
      tag.textContent = `dev preview, fake data ${open ? "\u25be" : "\u25b4"}`;
      bar.querySelectorAll("button[data-state]").forEach((b) => { b.hidden = !open; });
    };
    tag.addEventListener("click", () => setOpen(tag.getAttribute("aria-expanded") !== "true"));
    bar.appendChild(tag);
    for (const [key, st] of Object.entries(STATES)) {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.state = key; b.textContent = st.label; b.setAttribute("aria-pressed", "false");
      Object.assign(b.style, { minHeight: "32px", padding: "4px 10px", borderRadius: "999px", border: "1px solid rgba(255,255,255,.35)",
        background: "rgba(255,255,255,.1)", color: "#fff", cursor: "pointer", font: "inherit", textTransform: "none" });
      b.addEventListener("click", () => apply(key));
      bar.appendChild(b);
    }
    if (wantView === "home") {
      const tb = document.createElement("button");
      tb.type = "button"; tb.textContent = "run tour";
      Object.assign(tb.style, { minHeight: "32px", padding: "4px 10px", borderRadius: "999px", border: "1px solid rgba(255,255,255,.6)",
        background: "rgba(255,255,255,.1)", color: "#fff", cursor: "pointer", font: "inherit", textTransform: "none" });
      tb.dataset.state = "tour";
      tb.addEventListener("click", () => startTour(true));
      bar.appendChild(tb);
    }
    document.body.appendChild(bar);
    setOpen(innerWidth >= 600);                  // folded on a phone: the strip would cover the page
    SB_EMAIL = "maya@example.com";
    ME = { ...BLANK_ME, name: "Maya", setup: { v: 1, at: at(NOW0), steps: Object.fromEntries(SETUP_ALL.map((k) => [k, "done"])) },
      tour: { at: at(NOW0), how: "done" } };      // the tour runs only when asked for (&tour=1 or the "run tour" button)
    markSetupSeen();                            // never open the setup overlay over the preview
    SETUP_DECIDED = true;
    PLAN_STATE = "ok";
    // What unlock()'s own plan and profile reads will be answered with, set BEFORE it runs: they resolve after apply() and
    // would otherwise overwrite the state it paints.
    const first = STATES[new URLSearchParams(location.search).get("metric")] || STATES[DEFAULT_STATE];
    OBFAKE.plan = planFor(first);
    OBFAKE.profiles = first.profiles || verified;
    unlock();
    apply(new URLSearchParams(location.search).get("metric") || DEFAULT_STATE);
    if (wantView === "invite") go({ kind: "invite" });
    if (wantView === "home" && qs.get("tour") === "1") setTimeout(() => startTour(true), 300);
  }, 0);
}

/* ---------- SETTINGS: goal, profiles, creators you look up to ---------- */
const IG_VERIFY_TRIES = 10;   // mirrors supabase/profiles.sql and pipeline/track_posts.py TRACK_IG_VERIFY_TRIES

/* ---------- SCAN STATE: can lynxr read a verified profile's videos? (plan ~/.claude/plans/tracking-always-works.md) ----------
   pipeline/track_posts.py writes lynxr_profiles.scan_state: ok | private | gone | failing (null = not known yet). It clears
   itself when the account is readable again, so nothing here asks the creator to press anything. Each line is HTML with the
   handle escaped. */
const SCAN_FAILING_SHOW = true;      // owner decision D3: say so when lynxr could not read an account for 48h for no stated reason
const SCAN_FAILING_SHOW_H = 48;
/** When an unexplained failure began, once it has lasted SCAN_FAILING_SHOW_H, else null. */
function scanFailingSince(p) {
  if (!SCAN_FAILING_SHOW || p.scan_state !== "failing") return null;
  const t = Date.parse(p.scan_state_at || "");
  return Number.isFinite(t) && Date.now() - t >= SCAN_FAILING_SHOW_H * 3600e3 ? new Date(t) : null;
}
const scanDay = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
/** Settings: the line for a verified profile lynxr cannot read, or null. */
function profScanLine(p) {
  const h = `@${escapeHtml(p.handle)}`;
  const name = escapeHtml(PLAT_NAME[p.platform] || p.platform);
  if (p.scan_state === "private") return `Verified, but ${h} is private now, so lynxr can't see your videos. Make it public and lynxr picks them up again on its own.`;
  if (p.scan_state === "gone") return `lynxr can't find ${h} on ${name} any more. If you changed your username, remove this one and add the new one.`;
  const since = scanFailingSince(p);
  return since ? `Verified. lynxr hasn't been able to read your videos here since ${scanDay(since)}. It keeps trying, and there's nothing you need to do.` : null;
}
/** The verified profiles (not changed, not taken). */
const verifiedProfiles = () => (PROFILES || []).filter((p) => p.verified_at && p.status !== "changed" && p.status !== "taken");
/** Posts: one line per verified profile lynxr cannot read. */
function postsScanLines() {
  return verifiedProfiles().map((p) => {
    const h = `@${escapeHtml(p.handle)}`;
    const name = escapeHtml(PLAT_NAME[p.platform] || p.platform);
    if (p.scan_state === "private") return `${h} on ${name} is private, so lynxr can't see new videos on it. Make it public and they show up here again.`;
    if (p.scan_state === "gone") return `lynxr can't find ${h} on ${name} any more. If you changed your username, add the new one in Settings.`;
    const since = scanFailingSince(p);
    return since ? `lynxr hasn't been able to read ${h} on ${name} since ${scanDay(since)}. It keeps trying, and there's nothing you need to do.` : null;
  }).filter(Boolean);
}

/** One profile's status sentence and whether Check is offered. */
function profStatus(p) {
  const name = PLAT_NAME[p.platform] || p.platform;
  const code = `<code class="setup-code">${escapeHtml(p.verify_code)}</code>`;
  const out = (line, check) => ({ line, check });
  const spent = p.platform === "instagram" && Number(p.verify_tries) >= IG_VERIFY_TRIES;
  let r;
  // verified_at WINS over status. The scan lane used to write its own outcome into `status`, so a correctly verified
  // creator whose profile simply could not be listed that hour was told "TikTok didn't answer" — or, for an account
  // with nothing posted yet, was shown as broken when nothing was. The pipeline no longer does that, but rows written
  // before 2026-10-07 still carry it, and only `changed`/`taken` legitimately revoke a verification (both clear
  // verified_at in the same write).
  if (p.verified_at && p.status !== "changed" && p.status !== "taken") {
    return out(profScanLine(p) || "Verified. You can take the code out of your bio.", false);
  }
  // SAY WHEN WE LAST LOOKED. Verification runs on a background lane, so a creator pastes the code, the line says
  // exactly what it said before, and nothing visibly happens for minutes. One emailed on 2026-10-08 — "I put the
  // lynxr-605438 on my bio but it just wont verify it" — while that very profile verified seven minutes later.
  // Silence read as breakage. These two clauses are the whole fix: when we last looked, and that we are still trying.
  const looked = agoLabel(p.last_checked_at);
  const queued = !!p.check_requested_at
    && (!p.last_checked_at || new Date(p.check_requested_at) > new Date(p.last_checked_at));
  // agoLabel falls back to a bare date past 24h, and "last looked 2026-09-18" reads wrong without the preposition.
  const lastLook = looked ? ` lynxr last looked ${/^\d{4}-/.test(looked) ? "on " : ""}${looked}` : "";

  switch (p.status) {
    case "verified": return out("Verified. You can take the code out of your bio.", false);
    case "private": return out("This profile is private, so lynxr can't read it.", false);
    case "taken": return out(HANDLE_WHY.taken, false);
    case "not_found": return out("lynxr couldn't find this username. Check the spelling.", false);
    case "code_not_found": r = out(`lynxr couldn't see ${code} in your bio yet.${lastLook}, and it keeps trying.`, true); break;
    case "changed": r = out(`This username now belongs to a different account. Put ${code} in the bio again.`, true); break;
    case "unavailable": r = out(`${name} didn't answer.${lastLook || " lynxr"} will try again.`, p.platform === "instagram"); break;
    default: r = out(`Put ${code} in your ${name} bio.`
      + (looked ? `${lastLook}, and it keeps trying.`
                : p.platform === "tiktok" ? " lynxr checks on its own every few minutes."
                                          : " Then press Check."), true);
  }
  // A requested check that has not run yet outranks everything above: the creator pressed the button and deserves
  // to see that it landed, not the same sentence they pressed it from.
  if (queued && !p.verified_at) return out("Checking now — this takes a few minutes.", false);
  if (spent && r.check) return out(escapeHtml(HANDLE_WHY.too_many), false);
  return r;
}

function profCardHtml() {
  let h = `<h2 class="me-card-h">Your goal and profiles</h2>`;
  const m = goalMetric();
  h += `<p class="lbl" id="prof-prio-lbl">Main priority</p>${priorityChipsHtml(ME.priority, "prof-prio-lbl")}`;
  if (m) h += `<p class="lbl" id="prof-goal-lbl">${escapeHtml(GOAL_ASK[m][0])}</p>${goalChipsHtml(ME.goal?.target, "prof-goal-lbl")}`;
  if (m === "rate") h += rateFormHtml("prof-rate");
  if (Array.isArray(PROFILES)) {
    h += `<p class="lbl">Your own accounts (optional)</p>`;
    for (const p of PROFILES) {
      const st = profStatus(p);
      h += `<div class="prof-row" data-plat="${escapeHtml(p.platform)}" data-handle="${escapeHtml(p.handle)}">`
        + `<span class="prof-name">@${escapeHtml(p.handle)}</span> <span class="prof-plat">${escapeHtml(PLAT_NAME[p.platform] || p.platform)}</span>`
        + `<p class="prof-status">${st.line}</p>`
        + `<div class="prof-actions">${st.check ? `<button type="button" class="ghost prof-check">Check</button>` : ""}`
        + `<button type="button" class="ghost prof-remove">Remove</button></div></div>`;
    }
    if (PROFILES.length < PROFILES_MAX) {
      h += `<form class="prof-add" novalidate><select class="prof-plat-in" aria-label="Platform"><option value="tiktok">TikTok</option><option value="instagram">Instagram</option></select>`
        + `<input type="text" class="prof-in" id="prof-in" placeholder="@name or profile link" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Username">`
        + `<button type="submit" class="btn">Add</button></form>`;
    }
    h += `<p class="bp-msg" id="prof-msg" role="status" aria-live="polite"></p>`;
  }
  if (!Array.isArray(PROFILES)) h += `<p class="bp-msg" id="prof-msg" role="status" aria-live="polite"></p>`;
  h += `<p class="ce-hint">Only if you post your own content. Public usernames only — lynxr never asks for a password. Removing a profile deletes what lynxr found on it. Once a profile is verified, lynxr follows how every video on it does.</p>`;
  return h;
}

/** Repaint the card in place. Never renderPane(), and never while the creator is typing in it. */
function paintProfiles() {
  const card = document.getElementById("prof-card");
  if (!card) return;
  const a = document.activeElement;
  if (a && card.contains(a) && (a.tagName === "INPUT" || a.tagName === "SELECT")) return;
  card.hidden = !ONBOARD_LIVE;
  card.innerHTML = profCardHtml();
  wireProfCard(card);
}

function wireProfCard(card) {
  card.querySelectorAll(".prio-chip").forEach((chip) => chip.addEventListener("click", () => {
    setPriority(chip.dataset.priority);
    paintProfiles();
    paintSetupDue();
  }));
  card.querySelectorAll(".goal-chip").forEach((chip) => chip.addEventListener("click", () => {
    setGoal(Number(chip.dataset.goal));
    paintProfiles();
    paintSetupDue();
  }));
  wireRateForms(card, () => paintProfiles());
  const add = card.querySelector(".prof-add");
  if (add) add.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = add.querySelector(".prof-in");
    const sel = add.querySelector(".prof-plat-in");
    const p = parseHandle(input.value, sel.value);
    if (!p.ok) return fieldError(input, "prof-msg", HANDLE_WHY[p.why]);
    clearFieldError(input, "prof-msg");
    const btn = add.querySelector('button[type="submit"]');
    btn.disabled = true;
    const r = await saveProfile(sel.value, input.value);
    if (!r || !r.ok) {
      btn.disabled = false;
      flashMsg("prof-msg", HANDLE_WHY[r?.why] || HANDLE_WHY.network, "bad");
    }
    // On success saveProfile() refreshed PROFILES, which repainted this card (a focused field holds the repaint
    // until it blurs): bring the new row up now.
    else { input.blur(); paintProfiles(); paintSetupDue(); }
  });
  card.querySelectorAll(".prof-row").forEach((row) => {
    const plat = row.dataset.plat, handle = row.dataset.handle;
    row.querySelector(".prof-check")?.addEventListener("click", async () => {
      const r = await checkProfile(plat, handle);
      flashMsg("prof-msg", r && r.ok ? "Checking — give it a few minutes." : (HANDLE_WHY[r?.why] || HANDLE_WHY.network),
        r && r.ok ? "good" : "bad");
    });
    const rm = row.querySelector(".prof-remove");
    if (rm) armDelete(rm, "Remove", async () => { await removeProfile(plat, handle); paintSetupDue(); });
  });
}

/* ---------- POSTS: the videos tracked on the creator's verified profiles, against the goal ----------
   Plans: ~/.claude/plans/lynxr-onboarding-and-post-tracking.md (Phase B) and lynxr-remove-brand-paste.md (owner 2026-10-03:
   no manual paste; tracking = the linked accounts, automatic).
   pipeline/track_posts.py (Fly) writes lynxr_posts, lynxr_post_views (the counts at day 0, 1, 3, 7 and 30) and
   lynxr_profile_followers (one count per profile per day). A creator can read them and write none of them. Every row is a
   video found on one of the creator's own verified profiles. Tracking is for EVERY tier (owner, 2026-10-03: the tiers sell the
   coaching, which is not built yet); the pipeline no longer asks whether an account holds post_tracking.
   What a goal measures follows its priority:
     deals       the deals the creator logged this calendar month (self-logged, ME.deals)
     rate        the creator's own current rate against the target (self-reported, ME.rate)
     perform     the average views at day 7 over the latest 5 tracked videos
     grow        the latest follower count (every verified profile added up) against the target, and the change since tracking began
   hasTracking() is the ONE place that decides who sees tracking in the interface (the Posts link, the goal empty states, the
   tour). Today it is true for every account while TRACKING_LIVE is on, so TRACKING_LIVE stays the kill switch; if tracking is
   ever limited by tier again, this is the one function to change. */
const hasTracking = () => TRACKING_LIVE;
/** The Posts link in the rail. */
const showPostsNav = () => hasTracking();
/** Does the creator have at least one verified linked profile? (What tracking needs before it can find a video.) */
const hasVerifiedProfile = () => (PROFILES || []).some((x) => x.verified_at);

/** Read the videos and the follower counts. Silent on failure: with the SQL not applied the lists stay as they were (null). */
async function refreshPosts() {
  if (!TRACKING_LIVE) return;
  const ownerId = SB_UID;
  if (!OBTEST) { try { assertCreatorOwner(ownerId); } catch { return; } }
  if (POSTS_STATE !== "ok") POSTS_STATE = "loading";
  const [p, f, sh, ins, coach] = await Promise.allSettled([
    sbFetch("/rest/v1/lynxr_posts?select=id,platform,handle,url,caption,posted_at,views,likes,comments,metrics_at,adaptation_id,lynxr_post_views(day,views,likes,comments,at)&order=posted_at.desc.nullslast&limit=200",{ownerId}),
    sbFetch("/rest/v1/lynxr_profile_followers?select=platform,handle,day,followers&order=day.desc&limit=1000",{ownerId}),
    SHOWCASE_APP_LIVE ? profileRpc("my_showcase", {}) : Promise.resolve(null),
    INSIGHTS_APP_LIVE ? profileRpc("my_insights", {}) : Promise.resolve(null),
    coachLive() ? profileRpc("my_coach", {}) : Promise.resolve(null),
  ]);
  if (!OBTEST && (SB_UID !== ownerId || loadSession()?.user?.id !== ownerId)) return;
  if (p.status === "fulfilled" && Array.isArray(p.value)) { POSTS = p.value; POSTS_STATE = "ok"; }
  else POSTS_STATE = POSTS ? "ok" : "error";
  if (f.status === "fulfilled" && Array.isArray(f.value)) FOLLOWERS = f.value;
  if (SHOWCASE_APP_LIVE && sh.status === "fulfilled" && sh.value) {
    SHOWCASE_ME = sh.value.featured !== undefined ? { featured: !!sh.value.featured, changed_at: sh.value.changed_at || null,
      approved: Array.isArray(sh.value.approved) ? sh.value.approved : [] } : { missing: true };
  }
  if (INSIGHTS_APP_LIVE && ins.status === "fulfilled" && ins.value) setInsightsMe(ins.value, ownerId);
  if (coachLive() && coach.status === "fulfilled" && coach.value) setCoach(coach.value);
  renderSide();
  if (VIEW.kind === "posts") paintPosts(); else paintHome();
  paintShowcaseCard();
  paintInsightsCard();
}

/** The Settings "Showcase" card: one switch, off by default. It acts on change and does NOT wait for the Save button (like the
    theme select): turning it off has to take the videos down at once, and a switch that only took effect after a later Save
    would leave them up. No dialog: turning it on is the opt-in, and turning it off is the safe direction. */
function paintShowcaseCard() {
  const card = document.getElementById("showcase-card");
  if (!card) return;
  const ok = SHOWCASE_APP_LIVE && SHOWCASE_ME && !SHOWCASE_ME.missing;
  card.hidden = !ok;
  if (!ok) { card.innerHTML = ""; return; }
  const n = (SHOWCASE_ME.approved || []).length;
  const say = SHOWCASE_ME.featured ? (n ? `On. ${n} approved for lynxr.io.` : "On.") : "";
  const live = document.getElementById("sc-feature");
  if (live && card.contains(live) && card.contains(document.activeElement)) {      // keep the focused box; only the line changes
    live.checked = !!SHOWCASE_ME.featured;
    const m = document.getElementById("sc-msg");
    if (m) { m.textContent = say; m.className = `bp-msg${say ? " show" : ""}`; }
    return;
  }
  card.innerHTML = `<h2 class="me-card-h">Showcase</h2>`
    + `<label class="cb-check"><input type="checkbox" id="sc-feature"${SHOWCASE_ME.featured ? " checked" : ""}> <span>Feature my videos on lynxr.io</span></label>`
    + `<p class="ce-hint">Only videos you mark as made with a lynxr script on Posts, and only after we approve each one. Shown: the video and its cover, your username and its public numbers. Turn this off and they come down at once. <a href="/terms/#showcase" target="_blank" rel="noopener noreferrer">How it works</a></p>`
    + `<p class="bp-msg${say ? " show" : ""}" id="sc-msg" role="status" aria-live="polite">${escapeHtml(say)}</p>`;
  const box = document.getElementById("sc-feature");
  box.addEventListener("change", async () => {
    const want = box.checked;
    const had = document.activeElement === box;
    box.disabled = true;
    const r = await setShowcaseConsent(want);
    box.disabled = false;
    if (had) box.focus();
    if (r && r.ok) { paintShowcaseCard(); return; }
    box.checked = !want;                      // restore the previous state, and say so
    const msg = document.getElementById("sc-msg");
    if (msg) { msg.textContent = SHOWCASE_WHY.network; msg.className = "bp-msg show bad"; }
  });
}

/** The showcase switch: whether the creator lets lynxr feature their videos on lynxr.io (plan lynxr-showcase.md). Turning it
    off withdraws every approved video at once, in the database. -> { ok, featured, withdrawn } or { ok: false, why }. */
async function setShowcaseConsent(on) {
  const r = await profileRpc("set_my_showcase_consent", { p_on: !!on, p_terms: TERMS_VERSION });
  if (r && r.ok) SHOWCASE_ME = { ...(SHOWCASE_ME || {}), featured: !!on, approved: on ? (SHOWCASE_ME?.approved || []) : [] };
  return r || { ok: false, why: "network" };
}

/* ---------- SETTINGS: CONNECTED ACCOUNTS (plan lynxr-social-insights.md) ----------
   A creator connects their OWN Instagram (and, once TikTok approves lynxr, TikTok) account so lynxr can read how long the average viewer
   watched each video: two points on the curve (average time watched, and one share), never a retention graph, so no copy here promises one.

   THE WORDING IS A PROMISE. privacy/ ("connecting an instagram or tiktok account") and data-deletion/ ("disconnecting an instagram or
   tiktok account") are live and say: settings -> connected accounts -> disconnect; lynxr never asks for a platform password (the platform
   asks, and hands lynxr a token); and disconnecting DELETES the token and the figures read with it. So the card is called "Connected
   accounts", and Disconnect calls disconnect_my_insights(), which deletes, not merely stops.

   WHICH PLATFORMS ARE OFFERED is not decided here. my_insights().platforms comes from the lynxr_ops row 'insights.platforms': the day Meta
   approves, one SQL upsert makes the Connect button appear, with no code edit and no stamp bump. Until then the card is not drawn at all
   (never a hardcoded "coming soon"). Only VERIFIED profiles are listed: the function refuses an unverified one anyway.

   No inline style="" anywhere in this markup (strict CSP drops it). */
const INSIGHTS_WHY = {
  not_offered: "Connecting isn't open for that account yet.",
  not_verified: "Verify that account above first.",
  not_configured: "Connecting isn't switched on yet.",
  not_ready: "Connecting isn't ready yet. Try again later.",
  network: "Couldn't start that. Try again.",
};

/** my_insights() answer -> INSIGHTS_ME. A failed read keeps what was there (a blip must not hide the card); no read at all is "missing". */
function setInsightsMe(r, ownerId = SB_UID) {
  if (ownerId !== SB_UID || !OBTEST && loadSession()?.user?.id !== ownerId) return;
  if (INSIGHTS_OWNER !== ownerId) { CONNECTED_EVIDENCE = null; CONNECTED_EVIDENCE_ERROR = null; }
  INSIGHTS_OWNER = ownerId;
  if (r && r.platforms && typeof r.platforms === "object") {
    INSIGHTS_ME = { platforms: { instagram: r.platforms.instagram === true, tiktok: r.platforms.tiktok === true },
      connected: Array.isArray(r.connected) ? r.connected : [] };
  } else if (!INSIGHTS_ME) INSIGHTS_ME = { missing: true };
}

async function refreshInsights() {
  if (!INSIGHTS_APP_LIVE) return;
  const ownerId = SB_UID;
  try {
    if (!OBTEST) assertCreatorOwner(ownerId);
    const response = await sbFetch("/rest/v1/rpc/my_insights", {ownerId, method:"POST", body:"{}"});
    if (!OBTEST) assertCreatorOwner(ownerId);
    setInsightsMe(response, ownerId);
    if (INSIGHTS_ME?.connected?.some(c=>c.provider_api==="tiktok_display_v2" && c.status==="active")) {
      try {
        const raw = await sbFetch("/rest/v1/rpc/my_connected_account_evidence", {ownerId, method:"POST", body:"{}"});
        if (!OBTEST) assertCreatorOwner(ownerId);
        CONNECTED_EVIDENCE = LynxrSocialEvidence.parseEvidence(raw); CONNECTED_EVIDENCE_ERROR = null;
      } catch {
        if (SB_UID !== ownerId || !OBTEST && loadSession()?.user?.id !== ownerId) return false;
        CONNECTED_EVIDENCE_ERROR = "Connected account observations are unavailable. Retry when services are ready.";
      }
    } else { CONNECTED_EVIDENCE=[]; CONNECTED_EVIDENCE_ERROR=null; }
    paintInsightsCard(); return true;
  } catch { return false; }
}

async function displayInsightsAction(action, platform, handle) {
  const ownerId=SB_UID;
  if (!["sync","disconnect"].includes(action) || platform!=="tiktok" || !/^[a-z0-9._]{1,30}$/.test(handle)) return {ok:false};
  try {
    assertCreatorOwner(ownerId);
    const token=SB_TOKEN;
    const response=await fetch(`${SB_URL}/functions/v1/insights-connect`,{method:"POST",redirect:"error",headers:{"content-type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({action,platform,handle})});
    assertCreatorOwner(ownerId);
    const result=await response.json().catch(()=>null); assertCreatorOwner(ownerId);
    if(!response.ok || result?.ok!==true)return {ok:false};
    if(action==="sync")return typeof result.cached==="boolean"?{ok:true,cached:result.cached}:{ok:false};
    return result.localRemoved===true && ["confirmed","unconfirmed"].includes(result.remoteRevocation)?{ok:true,remoteRevocation:result.remoteRevocation}:{ok:false};
  } catch { return {ok:false}; }
}

function connectedEvidenceHtml(platform, handle) {
  const record=CONNECTED_EVIDENCE?.find(a=>a.platform===platform&&a.handle===handle);
  if(!record)return "";
  const snapshot=record.snapshot,n=v=>v===null?"unavailable":v.toLocaleString();
  let html=`<p class="ce-hint">Official TikTok Display API · observed ${escapeHtml(new Date(snapshot.observedAt).toLocaleString())}. ${snapshot.videos.length} public videos returned, capped at ${snapshot.coverage.limit}.${snapshot.coverage.hasMore?" More videos exist beyond this sample.":""} Account observations, not platform-wide trends. Watch time and retention are unavailable.</p>`;
  html+=`<p class="ins-status">Followers: ${escapeHtml(n(snapshot.account.followers))} · public videos: ${escapeHtml(n(snapshot.account.publicVideos))}</p>`;
  for(const video of snapshot.videos.slice(0,5))html+=`<p class="ins-status">${escapeHtml(video.caption||"TikTok video")} — views: ${escapeHtml(n(video.views))}, likes: ${escapeHtml(n(video.likes))}${video.url?` · <a href="${escapeHtml(video.url)}" target="_blank" rel="noopener noreferrer">View source video</a>`:" · Source link unavailable"}</p>`;
  if(snapshot.videos.length>5)html+=`<p class="ce-hint">Showing 5 of ${snapshot.videos.length} returned observations.</p>`;
  return html;
}

/** Start a connect: POST to the insights-connect function and go where it says (the platform's own sign-in).
    Deliberately `fetch`, not `sbFetch`, exactly as billingAction() is: the path is /functions/v1/…, and NO `apikey` header (the live
    Upgrade bug, 2026-09-21: the function's preflight allows only what its cors() lists, and an extra header kills the POST before it
    leaves the page). One 401 refresh-and-retry through SB_REFRESHING. -> { ok: false, why } on any failure, never a throw. */
async function connectInsights(platform, handle) {
  const ownerId=SB_UID;
  const attempt = () => {assertCreatorOwner(ownerId);return fetch(`${SB_URL}/functions/v1/insights-connect`, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json", Authorization: `Bearer ${SB_TOKEN || SB_KEY}` },
    body: JSON.stringify({ action: "start", platform, handle }),
  });};
  try {
    let res = await attempt();
    assertCreatorOwner(ownerId);
    if (res.status === 401 && loadSession()?.refresh_token) {
      try {
        SB_REFRESHING = SB_REFRESHING
          || sbRefresh(loadSession().refresh_token).finally(() => { SB_REFRESHING = null; });
        await SB_REFRESHING;
        res = await attempt();
      } catch { /* fall through to the normal error */ }
    }
    const j = await res.json().catch(() => ({}));
    assertCreatorOwner(ownerId);
    if (!res.ok || !j.url) return { ok: false, why: INSIGHTS_WHY[j.error] ? j.error : "network" };
    const url=new URL(j.url),host=platform==="instagram"?"www.instagram.com":platform==="tiktok"?"www.tiktok.com":null,path=platform==="instagram"?"/oauth/authorize":"/v2/auth/authorize/";
    if(!host||url.protocol!=="https:"||url.hostname!==host||url.pathname!==path||url.username||url.password||url.port||url.hash||!url.searchParams.get("state")||url.searchParams.get("response_type")!=="code")return {ok:false,why:"network"};
    location.href = url.href;
    return { ok: true };
  } catch { return { ok: false, why: "network" }; }
}

function insightsRowHtml(p, conn) {
  const name = PLAT_NAME[p.platform] || p.platform;
  const lost = conn && conn.status === "needs_reconnect";
  const live = conn && !lost;
  let line;
  if (live) {
    const d = new Date(conn.since || 0);
    const when = Number.isNaN(d.getTime()) ? "" : ` ${d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    line = p.platform === "tiktok" ? `Connected${when}. Read authorized public video counts; watch time and retention are unavailable.` : `Connected${when}. Available professional-account insights depend on granted permissions and supported media.`;
  } else if (lost) line = "lynxr lost access to this account. Connect it again.";
  else line = "Not connected. Authorize your own account to read the metrics its approved API provides.";
  // The TikTok warning goes where the decision is made, before the button, in plain words: not in a tooltip, not after the fact.
  // (Whether a Creator account is enough is settled by plan step 2; until then this is the safe direction.)
  const warn = p.platform === "tiktok" ? `<p class="ins-warn">This connection does not grant publishing, model training or access to your private feed.</p>` : "";
  return `<div class="ins-row" data-plat="${escapeHtml(p.platform)}" data-handle="${escapeHtml(p.handle)}">`
    + `<span class="prof-name">@${escapeHtml(p.handle)}</span> <span class="prof-plat">${escapeHtml(name)}</span>`
    + `<p class="ins-status">${escapeHtml(line)}</p>${warn}`
    + `<div class="ins-actions">${live ? `<button type="button" class="ghost ins-disconnect">Disconnect</button>${conn.provider_api==="tiktok_display_v2"?`<button type="button" class="ghost ins-sync">Sync my public videos and counts</button>`:""}` : `<button type="button" class="btn ins-connect">Connect</button>`}</div>${connectedEvidenceHtml(p.platform,p.handle)}</div>`;
}

/** The Settings "Connected accounts" card. Hidden unless the SQL is applied AND at least one platform is switched on. */
function paintInsightsCard() {
  const card = document.getElementById("insights-card");
  if (!card) return;
  const me = INSIGHTS_OWNER===SB_UID && (OBTEST || loadSession()?.user?.id===SB_UID) && INSIGHTS_ME && !INSIGHTS_ME.missing ? INSIGHTS_ME : null;
  const offered = me ? me.platforms : {};
  const ok = INSIGHTS_APP_LIVE && !!me && (offered.instagram || offered.tiktok);
  card.hidden = !ok;
  if (!ok) { card.innerHTML = ""; return; }
  if (card.querySelector(".armed")) return;          // an armed Disconnect is waiting for its second click: do not repaint it away
  const rows = (PROFILES || []).filter((p) => p.verified_at && offered[p.platform]);
  const names = ["instagram", "tiktok"].filter((k) => offered[k]).map((k) => PLAT_NAME[k]).join(" or ");
  let h = `<h2 class="me-card-h">Connected accounts</h2>`;
  if (rows.length) {
    for (const p of rows) h += insightsRowHtml(p, me.connected.find((c) => c.platform === p.platform && c.handle === p.handle));
  } else {
    h += `<p class="ins-status">Add and verify your ${escapeHtml(names)} account above, then connect it here.</p>`;
  }
  const note = INSIGHTS_NOTE;
  if(CONNECTED_EVIDENCE_ERROR)h+=`<p class="bp-msg show bad" role="status">${escapeHtml(CONNECTED_EVIDENCE_ERROR)}</p>`;
  h += `<p class="bp-msg ins-note${note ? ` show ${note.tone || ""}` : ""}" id="ins-msg" role="status" aria-live="polite">${note ? escapeHtml(note.text) : ""}</p>`;
  // The privacy policy's own sentences, deliberately. Only a verified account is offered, and the hint says why.
  h += `<p class="ce-hint">Only accounts you have verified above can be connected. lynxr never asks for your platform password — the platform asks, and hands lynxr a token. Disconnecting deletes the token and the figures read with it.</p>`;
  card.innerHTML = h;
  card.querySelectorAll(".ins-row").forEach((row) => {
    const plat = row.dataset.plat, handle = row.dataset.handle;
    row.querySelector(".ins-sync")?.addEventListener("click",async(e)=>{
      const ownerId=SB_UID,button=e.currentTarget;button.disabled=true;
      const result=await displayInsightsAction("sync",plat,handle);
      if(SB_UID!==ownerId || loadSession()?.user?.id!==ownerId)return;
      INSIGHTS_NOTE=result.ok?{text:result.cached?"Recent observations retained with their original timestamp.":"Account observations synchronized.",tone:"good"}:{text:"Couldn't synchronize this account. Reconnect or retry later.",tone:"bad"};
      button.disabled=false;await refreshInsights();
    });
    row.querySelector(".ins-connect")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      INSIGHTS_NOTE = null;
      const r = await connectInsights(plat, handle);
      if (r.ok) return;                                // the browser is on its way to the platform
      btn.disabled = false;
      INSIGHTS_NOTE = { text: INSIGHTS_WHY[r.why] || INSIGHTS_WHY.network, tone: "bad" };
      paintInsightsCard();
    });
    const dis = row.querySelector(".ins-disconnect");
    // Two-click armed, never confirm() (browsers suppress a repeated dialog and it returns false instantly).
    if (dis) armDelete(dis, "Disconnect", async () => {
      dis.disabled = true;
      dis.classList.remove("armed");                   // confirmed: the repaint guard above must not hold this card back any more
      const ownerId=SB_UID;
      const r = plat==="tiktok" ? await displayInsightsAction("disconnect",plat,handle) : await profileRpc("disconnect_my_insights", { p_platform: plat, p_handle: handle });
      if(SB_UID!==ownerId || !OBTEST && loadSession()?.user?.id!==ownerId)return;
      INSIGHTS_NOTE = r && r.ok ? { text: plat==="tiktok" && r.remoteRevocation!=="confirmed" ? "Lynxr removed the grant and private observations. Remote revocation was not confirmed; remove Lynxr from TikTok's connected apps if it still appears." : "Disconnected. Lynxr deleted the stored grant and the figures it read.", tone: "good" }
        : { text: "Couldn't disconnect. Try again.", tone: "bad" };
      await refreshInsights();                         // repaints; and a failed disconnect shows the account still connected
    });
  });
}

/** Mark a tracked video as made with one of the creator's lynxr scripts, or (adaptationId null) unmark it. The database
    accepts only a script lynxr charged this account for before the video went up. */
async function linkPostScript(postId, adaptationId) {
  const r = await profileRpc("link_my_post_script", { p_post_id: postId, p_adaptation_id: adaptationId || null });
  if (r && r.ok) await refreshPosts();
  return r || { ok: false, why: "network" };
}

/** The scripts a video could have come from: finished, the creator's own (not a copy from an agency brief), written before
    `postedAt` when that is known, newest first, at most 50. */
function scriptsBefore(postedAt) {
  const cutoff = postedAt ? Date.parse(postedAt) : NaN;
  return (ME.adaptations || [])
    .filter((a) => a.status === "done" && !isAgencyCopy(a) && (Number.isNaN(cutoff) || Date.parse(a.addedAt || "") <= cutoff))
    .sort((a, b) => Date.parse(b.addedAt || "") - Date.parse(a.addedAt || ""))
    .slice(0, 50);
}

const SHOWCASE_WHY = {
  no_record: "lynxr has no record of writing that script for you.",
  after_post: "That script was written after this video went up.",
  no_post: "That video isn't in your list any more.",
  network: "Couldn't save that. Try again.",
};

/** One post's count of `field` ("views" | "likes" | "comments") at `d` days: the earliest snapshot taken at or after day d
    that has the count, else null (absent is not zero). Pure. */
function metricAtDay(p, d, field) {
  let best = null;
  for (const s of p?.lynxr_post_views || []) {
    if (s.day >= d && s[field] != null && (best === null || s.day < best.day)) best = s;
  }
  return best ? Number(best[field]) : null;
}
const viewsAtDay = (p, d) => metricAtDay(p, d, "views");

/** The follower counts added up across profiles: { days, series, value, delta, since, profiles } or null. A profile's
    count is carried forward between its snapshots, and back to its first one before it, so adding a second profile
    part-way through never reads as a jump in followers. Pure. rows: [{ platform, handle, day: "YYYY-MM-DD", followers }]. */
function followerStats(rows) {
  const by = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const n = Number(r?.followers);
    if (!r?.day || !Number.isFinite(n) || n < 0) continue;
    const k = `${r.platform}|${r.handle}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push({ day: String(r.day), n });
  }
  if (!by.size) return null;
  const lists = [...by.values()];
  for (const a of lists) a.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
  const days = [...new Set(lists.flatMap((a) => a.map((x) => x.day)))].sort();
  const series = days.map((day) => lists.reduce((sum, a) => {
    let v = a[0].n;
    for (const x of a) { if (x.day <= day) v = x.n; else break; }
    return sum + v;
  }, 0));
  return { days, series, value: series[series.length - 1], delta: series[series.length - 1] - series[0], since: days[0], profiles: lists.length };
}

/** Where a goal stands. Pure. goal: { metric, target }; posts: the tracked videos (they feed `perform`); followers: the daily
    rows; self: { deals, rate } as the creator logged them (default: read from ME).
    -> { metric, target, value, n, basis, pct, ... }
       deals:    value = the deals logged this calendar month (0 is a real answer), basis "month".
       rate:     value = the creator's own current rate, or null when they have not said (no bar then), basis "self".
       perform:  basis "week" = the mean views at day 7 over the latest GOAL_LAST_N tracked videos that have a day-7 count;
                 else basis "so far" = the mean of what the latest tracked videos have now; else value null.
       grow:     basis "latest" with delta, since and series; value null until the first count. */
function goalProgress(goal, posts, followers, self) {
  const metric = GOAL_KINDS[goal?.metric] ? goal.metric : null;
  const target = Number(goal?.target) || 0;
  const pct = (v) => (target > 0 && v != null ? Math.max(0, Math.min(100, Math.round((v / target) * 100))) : 0);
  if (!metric) return { metric: null, target, value: null, n: 0, basis: null, pct: 0 };
  const mine = self || { deals: dealsThisMonth(), rate: rateNow() };
  if (metric === "deals") return { metric, target, value: mine.deals, n: mine.deals, basis: "month", pct: pct(mine.deals) };
  if (metric === "rate") {
    return mine.rate == null ? { metric, target, value: null, n: 0, basis: null, pct: 0 }
      : { metric, target, value: mine.rate, n: 1, basis: "self", pct: pct(mine.rate) };
  }
  if (metric === "grow") {
    const f = followerStats(followers);
    if (!f) return { metric, target, value: null, n: 0, basis: null, pct: 0 };
    return { metric, target, value: f.value, n: f.profiles, basis: "latest", delta: f.delta, since: f.since, series: f.series, pct: pct(f.value) };
  }
  const when = (p) => Date.parse(p.posted_at || "") || 0;
  const list = [...(Array.isArray(posts) ? posts : [])].sort((a, b) => when(b) - when(a));
  const mean = (a) => Math.round(a.reduce((sum, x) => sum + x, 0) / a.length);
  const week = [];
  for (const p of list) {
    const v = metricAtDay(p, GOAL_WEEK_DAY, "views");
    if (v != null) week.push(v);
    if (week.length >= GOAL_LAST_N) break;
  }
  if (week.length) { const value = mean(week); return { metric, target, value, n: week.length, basis: "week", pct: pct(value) }; }
  const sofar = list.filter((p) => p.views != null).slice(0, GOAL_LAST_N).map((p) => Number(p.views));
  if (sofar.length) { const value = mean(sofar); return { metric, target, value, n: sofar.length, basis: "so far", pct: pct(value) }; }
  return { metric, target, value: null, n: 0, basis: null, pct: 0 };
}

const goalHeading = (g) => `Goal: ${goalLabel(g.target, g.metric)}`;
const moneyLabel = (n) => `$${Number(n).toLocaleString("en-US")}`;
const signedLabel = (n) => (n > 0 ? `+${viewsLabel(n)}` : n < 0 ? `−${viewsLabel(-n)}` : "no change");
const HEART_SVG = `<svg class="ico-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg>`;
const CHAT_SVG = `<svg class="ico-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.8-.8L3 21l1.9-5a8.4 8.4 0 0 1-.8-3.6 8.4 8.4 0 0 1 8.4-8.4h.5a8.4 8.4 0 0 1 8 8Z"/></svg>`;

/** One count with its icon: a number, a muted dash when the platform gave none (absent is not zero), 0 as "0". */
function postStatHtml(icon, n, unit) {
  const none = n == null;
  const txt = none ? "—" : (viewsLabel(n) || "0");
  return `<span class="lib-stat post-stat${none ? " lib-views-none" : ""}">${icon}<span aria-hidden="true">${txt}</span>`
    + `<span class="sr-only">${none ? `No ${unit} count yet` : `${Number(n).toLocaleString("en-US")} ${unit}`}</span></span>`;
}

/** What the goal card says under its heading, for the numbers it has. */
function postsProgressHtml(gp) {
  if (gp.metric === "deals") {
    return `<p class="posts-prog"><strong>${Number(gp.value)}</strong> of ${Number(gp.target)} brand deals this month</p>`;
  }
  if (gp.metric === "rate") {
    return gp.value == null ? `<p class="posts-prog">Add your current rate to see how close you are.</p>`
      : `<p class="posts-prog"><strong>${escapeHtml(moneyLabel(gp.value))}</strong> of ${escapeHtml(moneyLabel(gp.target))} a video</p>`;
  }
  if (gp.value == null) {
    return `<p class="posts-prog">${gp.metric === "grow" ? "No follower count yet. lynxr reads it once a day." : "Progress shows here once lynxr has measured your first video."}</p>`;
  }
  const v = escapeHtml(viewsLabel(gp.value) || "0");
  if (gp.metric === "grow") {
    const trend = gp.series.length > 1
      ? ` <span class="posts-trend">${escapeHtml(signedLabel(gp.delta))} since ${escapeHtml(asOfLabel(`${gp.since}T12:00:00`) || gp.since)}</span>` : "";
    const pts = gp.series.slice(-30);
    const lo = Math.min(...pts), hi = Math.max(...pts);
    const spark = pts.length > 1
      ? `<div class="spark" role="img" aria-label="Followers over the last ${pts.length} days">`
        + pts.map((x) => `<i data-pct="${hi === lo ? 60 : Math.round(15 + ((x - lo) / (hi - lo)) * 85)}"></i>`).join("") + `</div>` : "";
    return `<p class="posts-prog"><strong>${v}</strong> followers${trend}</p>${spark}`;
  }
  const last = `Your last ${gp.n} video${gp.n === 1 ? "" : "s"}`;
  if (gp.basis === "week") return `<p class="posts-prog">${last}: <strong>${v}</strong> views each after a week</p>`;
  return `<p class="posts-prog">${last}: <strong>${v}</strong> views each so far</p><p class="ce-hint">None has a week of numbers yet.</p>`;
}

function postDaysHtml(p) {
  const snaps = [...(p.lynxr_post_views || [])].filter((s) => s.day >= 1).sort((a, b) => a.day - b.day);
  if (!snaps.length) return "";
  return `<p class="post-days">` + snaps.map((s) => {
    const bits = [];
    if (s.views != null) bits.push(`${viewsLabel(s.views) || "0"} views`);
    if (s.likes != null) bits.push(`${viewsLabel(s.likes) || "0"} likes`);
    return `<span class="post-day"><b>day ${Number(s.day)}</b> ${escapeHtml(bits.join(" · ") || "—")}</span>`;
  }).join("") + `</p>`;
}

/** "Made with a lynxr script" under a tracked video (plan lynxr-showcase.md): the proof the showcase needs. Empty when the
    showcase is off or its SQL is not applied. "approved", never "on lynxr.io": the landing page may not be showing yet. */
function postMadeHtml(p) {
  if (!SHOWCASE_APP_LIVE || !SHOWCASE_ME || SHOWCASE_ME.missing) return "";
  const id = Number(p.id);
  if (!p.adaptation_id) return `<div class="post-made" data-post="${id}"><button type="button" class="linkish post-made-ask">Made with a lynxr script?</button></div>`;
  const a = [...(ME.adaptations || []), ...(ME.trash || [])].find((x) => x.id === p.adaptation_id);
  const label = a ? escapeHtml(entryLabel(a)) : "";
  return `<div class="post-made" data-post="${id}"><span class="post-made-is">${label ? `Made with: ${label}` : "Made with a lynxr script"}</span>`
    + ((SHOWCASE_ME.approved || []).includes(p.id) ? `<span class="pill post-made-live">approved for lynxr.io</span>` : "")
    + `<button type="button" class="linkish post-made-undo">Unmark</button></div>`;
}

/** The inline script picker that replaces the "Made with a lynxr script?" link. Only scripts written before the video went up
    are offered; the database checks the same thing against lynxr's own charge record. */
function openPostMadePicker(box, p) {
  const opts = scriptsBefore(p.posted_at);
  box.textContent = "";
  if (!opts.length) {
    const none = document.createElement("span");
    none.textContent = "No scripts written before this video was posted.";
    box.appendChild(none);
  } else {
    const lbl = document.createElement("label");
    lbl.className = "lbl"; lbl.htmlFor = `pm-${p.id}`; lbl.textContent = "Which script?";
    const sel = document.createElement("select");
    sel.id = `pm-${p.id}`;
    for (const a of opts) {
      const o = document.createElement("option");
      o.value = a.id; o.textContent = `${entryLabel(a)} · ${asOfLabel(a.addedAt)}`;
      sel.appendChild(o);
    }
    const ok = document.createElement("button");
    ok.type = "button"; ok.className = "btn"; ok.textContent = "Confirm";
    const msg = document.createElement("p");
    msg.className = "bp-msg"; msg.setAttribute("role", "status"); msg.setAttribute("aria-live", "polite");
    ok.addEventListener("click", async () => {
      ok.disabled = true;
      box.classList.add("pm-closing");        // lets the repaint that follows a save replace this picker
      const r = await linkPostScript(p.id, sel.value);
      if (r && r.ok) return;                  // refreshPosts() has already repainted the row
      box.classList.remove("pm-closing");
      ok.disabled = false;
      msg.textContent = SHOWCASE_WHY[r && r.why] || SHOWCASE_WHY.network;
      msg.className = "bp-msg show bad";
    });
    box.append(lbl, sel, ok);
    box.appendChild(msg);
  }
  const cancel = document.createElement("button");
  cancel.type = "button"; cancel.className = "ghost"; cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => { box.classList.add("pm-closing"); paintPosts(); });
  box.insertBefore(cancel, box.querySelector(".bp-msg"));
}

/** Wire the "made with" controls of the rows just painted. Unmarking withdraws a featured video, so it is a two-click arm. */
function wirePostMade(root) {
  root.querySelectorAll(".post-made").forEach((box) => {
    const p = (POSTS || []).find((x) => x.id === Number(box.dataset.post));
    if (!p) return;
    box.querySelector(".post-made-ask")?.addEventListener("click", () => openPostMadePicker(box, p));
    const undo = box.querySelector(".post-made-undo");
    if (undo) armDelete(undo, "Unmark?", async () => {
      const r = await linkPostScript(p.id, null);
      if (!(r && r.ok)) flashMsg("posts-made-flash", SHOWCASE_WHY[r && r.why] || SHOWCASE_WHY.network, "bad");
    });
  });
}

/* ---- the coach on Posts (plan lynxr-coach-v1.md) ----
   my_coach() hands back only what this creator's depth allows (free: one tip and the newest video's read; pro: the evidence and every
   video's read and moments; max: the measured numbers too), so nothing here decides what a tier may see: a key that is absent is simply not
   drawn. Every sentence comes from the database already worded, and goes through escapeHtml. No viewer, audience or drop-off language is
   written here: the numbers are view counts at the readings lynxr took (about days 0, 1, 3, 7, 30: a few points, never a daily curve) and
   seconds measured from the creator's own audio. */
const COACH_VERDICT = { stronger: "Stronger than your usual", weaker: "Weaker than your usual", usual: "About your usual" };
const COACH_UNIT = { speech_start_s: "s", hook_end_s: "s", payoff_off_s: "s", longest_silence_s: "s", best_line_s: "s", duration_s: "s", words_first_3s: " words", repeat_count: " times" };
const coachLive = () => COACH_APP_LIVE || COACH_PREVIEW;
const coachShown = () => coachLive() && !!COACH && !COACH.missing && ["ready", "learning"].includes(COACH.state);

/** my_coach() answer -> COACH. A failed read keeps what was there; no usable answer at all (the SQL not applied) is "missing". */
function setCoach(r) {
  if (r && typeof r === "object" && typeof r.state === "string") {
    COACH = { tier: r.tier || "free", state: r.state, not_yet: String(r.not_yet || ""), median_views: Number(r.median_views) || null,
      working_on: Array.isArray(r.working_on) ? r.working_on : [], posts: Array.isArray(r.posts) ? r.posts : [] };
  } else if (!COACH) COACH = { missing: true };
}

const coachNum = (n) => String(Math.round(Number(n) * 10) / 10);
const coachEntry = (p) => (COACH && Array.isArray(COACH.posts) ? COACH.posts.find((e) => e && e.post_id === p.id) : null) || null;

/** The score line under the one thing: where the measured number stood when it was set, where the videos since are, and what it aims at. */
function coachScoreHtml(w) {
  const s = w.since;
  if (!s || !(Number(s.posts) >= 2) || s.median == null) return "";
  const u = COACH_UNIT[w.signal] || "";
  const bits = [`Your last ${Number(s.posts)} videos: ${coachNum(s.median)}${u}`];
  if (w.was != null) bits.push(`from ${coachNum(w.was)}${u} when this was set`);
  if (w.target != null) bits.push(`aiming for ${coachNum(w.target)}${u}`);
  return `<p class="coach-score">${escapeHtml(bits.join(", "))}. ${s.moved ? "That is moving the right way." : "It has not moved yet."}`
    + `${s.moved && s.curve_better ? " Their views also kept growing longer." : ""}</p>`;
}

function coachCardHtml() {
  const c = COACH;
  const w = c.state === "ready" ? (c.working_on || [])[0] : null;
  if (!w || !w.said) return `<h2 class="me-card-h">What lynxr is learning</h2><p class="coach-learning">${escapeHtml(c.not_yet)}</p>`;
  return `<h2 class="me-card-h">One thing to work on</h2>`
    + `<p class="coach-said">${escapeHtml(w.said)}</p>`
    + (w.because ? `<p class="coach-because">${escapeHtml(w.because)}</p>`
      : (Number.isInteger(w.n_good) && Number.isInteger(w.n_poor) && w.n_good + w.n_poor > 0
        ? `<p class="coach-because">${escapeHtml(`Worked out from ${w.n_good + w.n_poor} of your own videos.`)}</p>` : ""))
    + coachScoreHtml(w)
    + (w.because ? "" : `<p class="coach-upsell">Pro shows you which of your videos this came from, and the numbers behind it. <button type="button" class="linkish" data-home="plan">See pro</button></p>`);
}

function paintCoachCard() {
  const card = document.getElementById("posts-coach");
  if (!card) return;
  const show = coachShown();
  card.hidden = !show;
  if (!show) { card.innerHTML = ""; return; }
  card.innerHTML = coachCardHtml();
  card.querySelectorAll("[data-home]").forEach((b) => b.addEventListener("click", () => go({ kind: "plan" })));
}

/** One video's measured readings as bars (views at each reading, labelled by day) with the creator's own usual a week in drawn as a line across
    them when the database gave it. Heights come from data-pct and data-bottom through CSSOM (paintPostsBars): the CSP drops inline styles. */
function postCurveHtml(p, e) {
  const pts = [...(p.lynxr_post_views || [])].filter((s) => s.views != null).sort((a, b) => a.day - b.day);
  if (pts.length < 2) return "";
  const usual = e.times_median != null && COACH.median_views ? Number(COACH.median_views) : null;
  const top = Math.max(1, ...pts.map((s) => Number(s.views)), usual || 0);
  const h = (v) => Math.max(3, Math.round((Number(v) / top) * 100));
  const label = `Views at each reading: ${pts.map((s) => `day ${Number(s.day)}, ${Number(s.views).toLocaleString("en-US")}`).join("; ")}.`
    + (usual ? ` Your own usual a week in: ${usual.toLocaleString("en-US")}.` : "");
  return `<div class="post-curve" role="img" aria-label="${escapeHtml(label)}"><div class="post-curve-plot">`
    + pts.map((s) => `<span class="post-curve-col"><i data-pct="${h(s.views)}"><b>${escapeHtml(viewsLabel(s.views) || "0")}</b></i><em>day ${Number(s.day)}</em></span>`).join("")
    + (usual ? `<u class="post-curve-usual" data-bottom="${h(usual)}"></u>` : "") + `</div>`
    + (usual ? `<p class="post-curve-key"><u></u>your own usual a week in: ${escapeHtml(viewsLabel(usual) || "0")}</p>` : "") + `</div>`;
}

/** The moments in the audio, as a list, and (max only, when the length is known) a ruler with a tick where each one happens. */
function postMomentsHtml(e) {
  const ms = Array.isArray(e.moments) ? e.moments.filter((m) => m && m.text) : [];
  if (!ms.length) return "";
  const len = Number(e.shape && e.shape.duration_s) || 0;
  const ruler = len > 0 ? `<div class="post-ruler" role="img" aria-label="${escapeHtml(`A ${coachNum(len)} second video with ${ms.length} marked moment${ms.length === 1 ? "" : "s"}.`)}">`
    + ms.filter((m) => m.at_s != null).map((m) => `<i data-left="${Math.min(100, Math.max(0, Math.round((Number(m.at_s) / len) * 100)))}"></i>`).join("")
    + `<span>0s</span><span>${escapeHtml(coachNum(len))}s</span></div>` : "";
  return ruler + `<ul class="post-moments">${ms.map((m) => `<li>${escapeHtml(m.text)}</li>`).join("")}</ul>`;
}

/** Where each beat of the script this video came from was said, against where the script put it (max only: the numbers arrive only then).
    The beat's own words come from the creator's own script in this browser, never from the database. */
function postBeatsHtml(p, e) {
  const bs = (e.shape && Array.isArray(e.shape.beats) ? e.shape.beats : []).filter((b) => b && b.kind === "beat" && Number.isInteger(b.i));
  if (!bs.length) return "";
  const a = [...(ME.adaptations || [])].find((x) => x.id === p.adaptation_id);
  const script = (a && a.adaptation && Array.isArray(a.adaptation.beats)) ? a.adaptation.beats : [];
  return `<ul class="post-beats">` + bs.map((b) => {
    const beat = script[b.i - 1] || {};
    const words = String(beat.say || beat.do || "").trim();
    const what = words ? `“${words.length > 56 ? `${words.slice(0, 55).trimEnd()}…` : words}”` : "";
    const said = b.found === false ? "not heard" : `said at ${coachNum(b.start_s)}s`;
    const plan = b.found === false || b.planned_s == null ? "" : `, script has ${coachNum(b.planned_s)}s`;
    return `<li><b>Beat ${b.i}${b.payoff ? " (payoff)" : ""}</b> ${what ? `<span class="post-beat-words">${escapeHtml(what)}</span> ` : ""}<span>${escapeHtml(said + plan)}</span></li>`;
  }).join("") + `</ul>`;
}

const SHAPE_CHIPS = [["speech_start_s", "first word", "s"], ["words_first_3s", "words in 3s", ""], ["longest_silence_s", "longest gap with no speech", "s"],
  ["best_line_at_s", "most specific line at", "s"], ["duration_s", "length", "s"]];

/** The measured numbers of one video (max only). A chip is left out when its number is absent: a missing number is never drawn as 0. */
function postShapeHtml(e) {
  const sh = e.shape || {};
  const chips = SHAPE_CHIPS.filter(([k]) => sh[k] != null).map(([k, label, u]) => `<span class="post-shape-bit"><b>${escapeHtml(label)}</b> ${escapeHtml(coachNum(sh[k]) + u)}</span>`);
  return chips.length ? `<p class="post-shape">${chips.join("")}</p>` : "";
}

/** One video's coach block: the verdict against the creator's own usual, the sentence, the readings with the usual drawn over them, the moments
    in its audio, and (max) the beats and the numbers. Empty when the coach is off or has said nothing about this video. */
function postCoachHtml(p) {
  if (!coachShown()) return "";
  const e = coachEntry(p);
  if (!e) return "";
  const read = String(e.prose || e.line || "").trim();
  const verdict = COACH_VERDICT[e.verdict] ? `<span class="coach-verdict is-${e.verdict}">${COACH_VERDICT[e.verdict]}</span>` : "";
  const body = (verdict || read ? `<p class="post-coach-read">${verdict}${read ? escapeHtml(read) : ""}</p>` : "")
    + postCurveHtml(p, e) + postMomentsHtml(e) + postBeatsHtml(p, e) + postShapeHtml(e);
  return body ? `<div class="post-coach">${body}</div>` : "";
}

function postRowHtml(p) {
  const plat = PLAT_NAME[p.platform] || p.platform;
  const when = asOfLabel(p.posted_at);
  const url = safeUrl(p.url);
  const cap = String(p.caption || "").split("\n")[0].trim();
  const capShort = cap.length > 90 ? `${cap.slice(0, 89).trimEnd()}…` : cap;
  return `<li class="post-row">`
    + `<div class="post-top"><span class="post-plat">${escapeHtml(plat)}</span>`
    + `<span class="post-when">${escapeHtml(when || "date unknown")}</span>`
    + `<span class="post-stats">${postStatHtml(EYE_SVG, p.views, "views")}${postStatHtml(HEART_SVG, p.likes, "likes")}${postStatHtml(CHAT_SVG, p.comments, "comments")}</span>`
    + (url ? `<a class="post-open" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="Open this video on ${escapeHtml(plat)}">↗</a>` : "")
    + `</div>`
    + (capShort ? `<p class="post-cap">${escapeHtml(capShort)}</p>` : "")
    + postDaysHtml(p)
    + postCoachHtml(p)
    + postMadeHtml(p)
    + `</li>`;
}

/** Widths and heights come from data attributes through CSSOM: the CSP drops inline style attributes. */
function paintPostsBars(root) {
  root.querySelectorAll(".goal-bar > i").forEach((el) => { el.style.width = `${Number(el.dataset.pct) || 0}%`; });
  root.querySelectorAll(".spark > i").forEach((el) => { el.style.height = `${Number(el.dataset.pct) || 0}%`; });
  root.querySelectorAll(".post-curve-col > i").forEach((el) => { el.style.height = `${Number(el.dataset.pct) || 0}%`; });
  root.querySelectorAll(".post-curve-usual").forEach((el) => { el.style.bottom = `${Number(el.dataset.bottom) || 0}%`; });
  root.querySelectorAll(".post-ruler > i").forEach((el) => { el.style.left = `${Number(el.dataset.left) || 0}%`; });
}

/* ---- the goal card, shared by Home and Posts ---- */

/** The deals box on a "deals" goal card: a Log a deal button that opens a one-field form (the brand is optional), and an undo
    for the last entry. Every value a creator typed goes in through textContent or escapeHtml. */
function dealActionsHtml(id) {
  const n = Array.isArray(ME.deals) ? ME.deals.length : 0;
  return `<div class="deal-box" data-deals="${id}">`
    + `<form class="deal-form" novalidate hidden><label class="sr-only" for="${id}-brand">Brand (optional)</label>`
    + `<input type="text" class="deal-in" id="${id}-brand" maxlength="60" placeholder="Brand (optional)" autocomplete="off" spellcheck="false">`
    + `<button type="submit" class="btn">Add</button><button type="button" class="linkish" data-deal="cancel">Cancel</button></form>`
    + `<div class="deal-row"><button type="button" class="btn" id="${id}-deal-open" data-deal="open">Log a deal</button>`
    + (n ? `<button type="button" class="linkish" data-deal="undo">Undo last deal</button>` : "") + `</div>`
    + `<p class="bp-msg deal-msg" id="${id}-deal-msg" role="status" aria-live="polite"></p></div>`;
}
function wireDealForms(root, after) {
  root.querySelectorAll("[data-deals]").forEach((box) => {
    const id = box.dataset.deals;
    const form = box.querySelector(".deal-form");
    const open = box.querySelector('[data-deal="open"]');
    const input = box.querySelector(".deal-in");
    open.addEventListener("click", () => { form.hidden = false; open.hidden = true; input.focus(); });
    box.querySelector('[data-deal="cancel"]').addEventListener("click", () => { form.hidden = true; open.hidden = false; input.value = ""; open.focus(); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      logDeal(input.value);
      input.blur();
      after();
      document.getElementById(`${id}-deal-open`)?.focus({ preventScroll: true });
      flashMsg(`${id}-deal-msg`, "Logged.", "good");
    });
    box.querySelector('[data-deal="undo"]')?.addEventListener("click", () => {
      undoDeal();
      after();
      (document.getElementById(`${id}-deal-open`) || document.body).focus?.({ preventScroll: true });
      flashMsg(`${id}-deal-msg`, "Took your last deal back.", "good");
    });
  });
}

/** The "your current rate" field of a "rate" goal: whole US dollars, saved on the creator's own row. Empty clears it. */
function rateFormHtml(id) {
  const v = rateNow();
  return `<form class="rate-form" data-rate-form novalidate><label class="lbl" for="${id}">Your current rate per video</label>`
    + `<span class="rate-row"><span class="rate-cur" aria-hidden="true">$</span>`
    + `<input type="number" class="rate-in" id="${id}" inputmode="numeric" min="1" max="1000000" step="1" placeholder="e.g. 250" value="${v == null ? "" : v}" autocomplete="off" aria-describedby="${id}-msg">`
    + `<button type="submit" class="btn">Save</button></span>`
    + `<p class="bp-msg rate-msg" id="${id}-msg" role="status" aria-live="polite"></p></form>`;
}
function wireRateForms(root, after) {
  root.querySelectorAll("[data-rate-form]").forEach((f) => {
    const input = f.querySelector(".rate-in");
    const msgId = f.querySelector(".rate-msg").id;
    input.addEventListener("input", () => clearFieldError(input, msgId));
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!setRate(input.value)) { fieldError(input, msgId, "Enter your rate in whole dollars."); return; }
      const said = rateNow() ? "Saved." : "Cleared.";
      input.blur();
      after();
      flashMsg(msgId, said, "good");
    });
  });
}

/** The goal card's inner HTML (it lives at the top of Posts; Home no longer shows a goal). where only sets element ids. No priority -> the priority chips; a priority
    with no goal -> the goal chips; a goal -> its heading, its real progress (never a made-up number), what the creator can do about
    it, and the bar. */
function goalCardHtml(where) {
  const id = `${where}-goal`;
  const metric = goalMetric();
  const goal = ME.goal && ME.goal.target && GOAL_KINDS[ME.goal.metric] ? ME.goal : null;
  if (!metric) {
    return `<h2 class="me-card-h">Set your priority</h2><p class="home-sub" id="${id}-lbl">What matters most right now?</p>${priorityChipsHtml(null, `${id}-lbl`)}`;
  }
  if (!goal) {
    return `<h2 class="me-card-h">Set a goal</h2><p class="home-sub" id="${id}-lbl">${escapeHtml(GOAL_ASK[metric][0])}</p>${goalChipsHtml(null, `${id}-lbl`)}`;
  }
  const gp = goalProgress(goal, POSTS, FOLLOWERS);
  let prog;
  if (metric === "grow" && gp.value == null && !hasVerifiedProfile()) {
    prog = `<p class="posts-prog">Add your own account in Settings and verify it, so lynxr can count your followers.</p>`;
  } else if (metric === "perform" && gp.value == null) {
    // Nothing to average yet: say what is missing, in the order a creator can fix it. No number is ever invented.
    if (POSTS === null && POSTS_STATE !== "error") prog = `<p class="posts-prog">Checking your videos…</p>`;
    else if (!hasVerifiedProfile()) prog = `<p class="posts-prog">Link your TikTok or Instagram and lynxr tracks every video on it automatically. <button type="button" class="linkish" data-home="settings">Open Settings</button></p>`;
    else prog = postsProgressHtml(gp);
  } else prog = postsProgressHtml(gp);
  const noBar = (metric === "rate" || metric === "perform") && gp.value == null;
  const pct = gp.value == null ? "—" : `${gp.pct}%`;
  return `<h2 class="me-card-h" id="${id}-h">${escapeHtml(goalHeading(goal))}</h2>`
    + `<p class="home-sub">Priority: ${escapeHtml(PRIORITY_LABEL[metric])}</p>`
    + prog
    + (metric === "deals" ? dealActionsHtml(id) : "")
    + (metric === "rate" ? rateFormHtml(`${id}-rate`) : "")
    + (noBar ? "" : `<div class="goal-bar" role="img" aria-label="${gp.pct}% of your goal"><i data-pct="${gp.pct}"></i></div>`)
    + `<p class="goal-meta"><span>${noBar ? "" : pct}</span><span class="home-links">`
    + `<button type="button" class="linkish" data-home="settings">Change goal</button></span></p>`;
}

/** Chips, deals and rate inside a goal card (or anything holding the same controls). `after` repaints the caller. */
function wireGoalCard(root, after) {
  root.querySelectorAll(".prio-chip").forEach((chip) => chip.addEventListener("click", () => { setPriority(chip.dataset.priority); after(); }));
  root.querySelectorAll(".goal-chip").forEach((chip) => chip.addEventListener("click", () => { setGoal(Number(chip.dataset.goal)); after(); }));
  wireDealForms(root, after);
  wireRateForms(root, after);
}

/** Paint what changes in the Posts view: the goal card and the list of tracked videos. */
function paintPosts() {
  const body = document.getElementById("posts-goal");
  if (!body || VIEW.kind !== "posts") return;
  /* v2: opening Posts is what clears the "new numbers" callout. paintPosts runs on open AND when refreshPosts lands, so a slow
     read still clears it; it writes only when something was new. */
  if (ONBOARD_V2_LIVE && onbNewNumbers()) { ME.postsSeenAt = new Date().toISOString(); save(); paintSideNews(); }
  const a = document.activeElement;
  const busy = (el) => !!(a && el && el.contains(a) && (a.tagName === "INPUT" || a.tagName === "SELECT"));

  if (!busy(body)) {
    body.innerHTML = goalCardHtml("posts");
    paintPostsBars(body);
    wireGoalCard(body, () => { paintPosts(); paintSetupDue(); });
    body.querySelectorAll("[data-home]").forEach((b) => b.addEventListener("click", () => {
      go({ kind: b.dataset.home === "plan" ? "plan" : "you" });
    }));
  }

  paintCoachCard();
  const own = document.getElementById("posts-list");
  if (own.querySelector(".post-made:not(.pm-closing) select")) return;     // a script picker is open: do not rebuild it under the creator
  const mine = Array.isArray(POSTS) ? POSTS : [];
  const verified = hasVerifiedProfile();
  const scanLines = postsScanLines();
  own.innerHTML = `<h2 class="me-card-h">Your videos <span class="pill">${mine.length}</span></h2>`
    + scanLines.map((l) => `<p class="posts-note">${l}</p>`).join("")
    + (POSTS === null ? `<p class="posts-note">${POSTS_STATE === "error" ? "Couldn't load your videos. Try again in a moment." : "Loading…"}</p>`
      : mine.length ? `<ul class="post-rows">${mine.map(postRowHtml).join("")}</ul><p class="bp-msg" id="posts-made-flash" role="status" aria-live="polite"></p>`
      : !verified ? `<p class="posts-note">Link your TikTok or Instagram in Settings and lynxr tracks every video on it automatically.</p><button type="button" class="ghost" id="posts-settings">Open Settings</button>`
      : scanLines.length && scanLines.length >= verifiedProfiles().length ? "" : `<p class="posts-note">lynxr checks your accounts once a day. New videos show up here.</p>`);
  document.getElementById("posts-settings")?.addEventListener("click", () => go({ kind: "you" }));
  paintPostsBars(own);
  wirePostMade(own);
}

function renderPosts(head, body) {
  head.innerHTML = `
    ${paneBarHtml("Posts")}
    ${pageH1("Posts")}`;
  document.getElementById("side-open").addEventListener("click", (e) => {
    const open = document.body.classList.toggle("side-open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });

  body.innerHTML = `
    <section class="section me-card" aria-label="Publishing availability"><h2>Create and share</h2>
      <p>Creating scripts and recording never require a social handle or bio code. Profile tracking below is optional and does not authorize publishing.</p>
      <p>Export your video in Lynxr for iPhone, then use the iOS share sheet or save it to Photos and finish in TikTok or Instagram. Sharing is not proof of publication.</p>
      ${Object.values(LynxrProduct.socialCapabilities).map(item=>`<p>${escapeHtml(item.reason)}</p><button type="button" class="ghost social-unavailable" disabled>${escapeHtml(item.label)} · unavailable</button>`).join('')}
    </section>
    <div class="section me-card" id="posts-goal"></div>
    <div class="section me-card" id="posts-coach" hidden></div>
    <div class="section me-card" id="posts-list"></div>`;
  paintPosts();
}

/* ---------- HOME: the x and the paste box ----------
   Owner, 2026-10-03: Home is the creator app's first view (VIEW.kind "new"): the x and a headline, and the paste box at the
   bottom. renderNewScript() draws the frame once; paintHome() only repaints the headline, so a link half-typed in the box is
   never rebuilt under the creator. Everything shown comes from state already in memory: no request is made to draw it. */

/** What the page says to this creator, by priority (no priority yet reads as the deals one, like the first-run greeting). */
const HOME_HEADLINE = {
  deals: "Let's land your next brand deal", rate: "Let's raise your rate",
  perform: "Let's make brands rebook you", grow: "Let's grow your account",
};
function homeHeadline() {
  const who = setupName();
  const base = HOME_HEADLINE[ME.priority] || HOME_HEADLINE.deals;
  return who ? `${base}, ${who}!` : `${base}!`;
}
/** The name is the user's own data: text, never markup. */
function paintHomeHeadline() {
  const h = document.getElementById("home-h");
  if (h) h.textContent = homeHeadline();
}

/** Open a Library entry from Home, the same landing a send uses. */
function openLibraryEntry(lid) {
  if (!lid) { go({ kind: "library" }); return; }
  LIB_MODE = "all";
  FOCUS_LID = lid;
  go({ kind: "library" });
  focusLibraryEntry({ scroll: true });
}

/** A script being written, shown above the paste box with the same progress block the Library uses. */
function paintHomeWriting() {
  const host = document.getElementById("home-writing");
  if (!host || VIEW.kind !== "new") return;
  const q = writingQueue();
  if (!q.length) { host.innerHTML = ""; return; }
  const a = q[0];
  const brand = a.brandId ? ((brandById(a.brandId) || {}).name || a.brandName || "this brand") : "";
  const stage = brand ? `Writing it for ${escapeHtml(brand)}` : "Reading the video for its original script";
  host.innerHTML = `<div class="section me-card home-writing">${etaBlockHtml(a, stage)}`
    + `<p class="home-writing-foot">${q.length > 1 ? `${q.length - 1} more after this one. ` : ""}`
    + `<button type="button" class="linkish" id="home-writing-open">See it in your library</button></p></div>`;
  document.getElementById("home-writing-open").addEventListener("click", () => openLibraryEntry(a.libraryId));
  paintEta(host);
}

/** Repaint the headline (the priority or the name may have just arrived). Safe to call any time; does nothing off Home. */
function paintHome() {
  if (VIEW.kind !== "new") return;
  paintHomeHeadline();
  paintHomeVerify();
  if (ONBOARD_V2_LIVE) { paintHomeGoal(); paintHomeNews(); paintHomeQuota(); }
}

/** THE BIO-CODE CARD (owner, 2026-10-07: "make the creators do the steps necessary so that I can actually see their posts").
    The link wall releases on a username ADDED, but the worker reads a profile only once its bio code is found, so a username
    that never verifies shows nobody anything. This card sits at the top of Home, for a roster creator who has a username and
    no verified profile, until one verifies. It is NOT a lock: it blocks nothing, the paste box is right under it, and what it
    says after a failed check (private, not found, Instagram's 10 tries used up) always comes with hello@lynxr.io as a real link.
    Roster only, like the wall; fails open (anything not known for sure paints nothing). Everything goes in as text. */
function homeVerifyDue() {
  if (!LINKWALL_LIVE || !ONBOARD_LIVE || AGENCY_STATE !== "ready" || AGENCY?.state !== "accepted") return null;
  if (!Array.isArray(PROFILES) || !PROFILES.length || PROFILES.some((p) => p.verified_at)) return null;
  return PROFILES[0];
}
function paintHomeVerify() {
  const host = document.getElementById("home-verify");
  if (!host) return;
  const p = homeVerifyDue();
  if (!p) { host.textContent = ""; host.dataset.k = ""; return; }
  const spent = p.platform === "instagram" && Number(p.verify_tries) >= IG_VERIFY_TRIES;
  // What the last check said, once there has been one; before that, nothing but the ask.
  const said = spent ? HANDLE_WHY.too_many : p.last_checked_at ? setupBioMessage(p) : "";
  const key = [p.platform, p.handle, p.verify_code, said].join("|");
  if (host.dataset.k === key) return;                      // unchanged: keep the DOM (and the creator's focus) as it is
  host.dataset.k = key;
  host.innerHTML = `<div class="section me-card home-verify" role="region" aria-labelledby="home-verify-h">`
    + `<h2 class="me-card-h" id="home-verify-h">One step left</h2>`
    + `<p class="home-verify-line"></p>`
    + `<p class="home-verify-said" hidden></p>`
    + `<div class="home-verify-act"><button type="button" class="btn" id="home-verify-go">Verify my ${escapeHtml(PLAT_NAME[p.platform] || "account")}</button>`
    + `<span class="home-verify-help">Can't get it to work? You can keep using lynxr. <a href="mailto:hello@lynxr.io">hello@lynxr.io</a></span></div></div>`;
  const line = host.querySelector(".home-verify-line");
  line.append("Put ");
  const code = document.createElement("code");
  code.className = "setup-code";
  code.textContent = p.verify_code;
  line.append(code, ` in your ${PLAT_NAME[p.platform] || "profile"} bio and lynxr can see your posts.`);
  const sayEl = host.querySelector(".home-verify-said");
  if (said) { sayEl.textContent = said; sayEl.hidden = false; }
  host.querySelector("#home-verify-go").addEventListener("click", () => {
    const id = `${p.platform}_code`;
    openSetupModal(false, setupApplies(id) && !setupStatus(id) ? id : null);
  });
}

/* ---------- THE TOUR: a skippable walk down the sidebar ----------
   Owner, 2026-10-02. The x points at each rail item in turn with one short line. It shows once per account (ME.tour, on the
   creator's own row, so another device does not repeat it): to a new account right after the questions, to an existing one the
   first time it reaches Home. It never starts over a script being written, a pasted link about to be sent, or any open popup;
   if the setup stepper opens that visit, the tour waits until it closes (afterSetupClosed). "Replay tour" in Settings runs it
   again. On a phone the rail is a drawer, so the tour opens it and closes it again at the end.
   THE STOPS follow the rail as it is (2026-10-03, the three-row rail): New script, Library, Posts, Lynx Media Group, then the
   account row. Tracking is for every tier, so every account gets the Posts stop (it follows showPostsNav / hasTracking, so a
   kill switch removes it). The account menu is never opened by the tour. */
const TOUR_LIVE = LynxrProduct.flags.TOUR_LIVE;
const TOUR_SEEN_KEY = "lynxr_tour_seen";        // sessionStorage: the tour already started in this tab (a fallback if the save is slow)
let TOUR_TAB_SEEN = false;
const tourSeenInTab = () => { try { if (sessionStorage.getItem(TOUR_SEEN_KEY) === "1") return true; } catch {} return TOUR_TAB_SEEN; };

/** Something that should keep the tour away: a script writing, a paste about to send, a billing return, any open popup. */
function tourBlocked() {
  if (writingQueue().length) return true;
  try { if (sessionStorage.getItem(PASTE_KEY)) return true; } catch {}
  if (BILLING_RETURN) return true;
  if (document.body.classList.contains("modal-open")) return true;
  const setup = document.getElementById("setup-modal");
  return !!(setup && !setup.hidden);
}

/** Start the tour on its own when every condition holds; otherwise do nothing, and the next paint of Home asks again. */
function maybeStartTour() {
  if (ONBOARD_V2_LIVE) return;                                     // v2 teaches the first use inline (the copy tip), not with a tour
  if (!TOUR_LIVE || TOUR || TOUR_TIMER || ME.tour || TOUR_TAB_SEEN || tourSeenInTab()) return;
  if (!unlocked || !SETUP_DECIDED || VIEW.kind !== "new") return;
  if (PLAN_STATE !== "ok" && PLAN_STATE !== "error") return;      // the Posts stop depends on the plan: wait for it
  if (tourBlocked()) return;
  TOUR_TIMER = setTimeout(() => {                                  // after the page has painted, never during the paste
    TOUR_TIMER = null;
    if (TOUR || ME.tour || VIEW.kind !== "new" || tourBlocked()) return;
    startTour(false);
  }, 500);
}

/** The stops for this account, from what the rail actually shows right now. */
function tourStops() {
  const shown = (id) => { const e = document.getElementById(id); return e && !e.hidden && e.getClientRects().length > 0; };
  const out = [];
  const add = (id, line) => { if (shown(id)) out.push({ id, line }); };
  add("nav-new", "Paste a link, get a script for your next UGC video.");
  add("nav-library", "Every script you've made, grouped by the brands you make them for.");
  add("nav-posts", "Every video on your linked accounts, tracked automatically.");
  add("nav-lynx", "Briefs your agency sends you.");
  add("nav-account", "Your plan, feedback and settings live here.");
  return out;
}

/** The tour's elements, built once and kept (hidden) between runs. Every string goes in as text. */
function tourEls() {
  let root = document.getElementById("tour");
  if (!root) {
    root = document.createElement("div");
    root.id = "tour";
    root.hidden = true;
    root.innerHTML = `<div class="tour-block"></div><div class="tour-spot" aria-hidden="true"></div>`
      + `<div class="tour-card" role="dialog" aria-modal="true" aria-label="Quick tour">`
      + `<div class="tour-av" aria-hidden="true"></div>`
      + `<div class="tour-main"><p class="tour-line" id="tour-line" role="status" aria-live="polite"></p>`
      + `<div class="tour-foot"><span class="tour-n"></span><span class="tour-btns">`
      + `<button type="button" class="linkish" data-tour="skip">Skip tour</button>`
      + `<button type="button" class="btn" data-tour="next">Next</button></span></div></div></div>`;
    document.body.appendChild(root);
    const av = root.querySelector(".tour-av");
    if (typeof lynxrAvatar === "function") av.innerHTML = lynxrAvatar("done", "tour-lx");
    // Stops here: a click inside the tour must not reach the document handler that closes the phone drawer.
    root.addEventListener("click", (e) => {
      e.stopPropagation();
      const b = e.target.closest("[data-tour]");
      if (!b || !TOUR) return;
      if (b.dataset.tour === "skip") endTour("skipped");
      else if (TOUR.i + 1 < TOUR.stops.length) showTourStop(TOUR.i + 1);
      else endTour("done");
    });
  }
  return { root, spot: root.querySelector(".tour-spot"), card: root.querySelector(".tour-card"), av: root.querySelector(".tour-av"),
    line: root.querySelector(".tour-line"), n: root.querySelector(".tour-n"), next: root.querySelector('[data-tour="next"]'),
    skip: root.querySelector('[data-tour="skip"]') };
}

function startTour(forced) {
  if (TOUR || !document.getElementById("app")) return;
  if (document.body.classList.contains("modal-open")) return;
  clearTimeout(TOUR_TIMER); TOUR_TIMER = null;
  TOUR_TAB_SEEN = true;
  try { sessionStorage.setItem(TOUR_SEEN_KEY, "1"); } catch {}
  const phone = window.matchMedia("(max-width: 820px)").matches;
  TOUR = { i: 0, stops: [], phone, forced: !!forced, prevFocus: document.activeElement,
    drawerWasOpen: document.body.classList.contains("side-open") };
  const e = tourEls();
  e.root.hidden = false;
  document.body.classList.add("tour-on");
  if (phone) {                                       // the rail is a drawer on a phone: open it for the walk
    document.body.classList.add("side-open");
    document.getElementById("side-open")?.setAttribute("aria-expanded", "true");
  }
  document.getElementById("app").inert = true;       // nothing behind the tour takes focus or a click
  document.addEventListener("keydown", tourKey, true);
  document.addEventListener("focusin", tourFocus, true);
  window.addEventListener("resize", tourPlace);
  window.addEventListener("scroll", tourPlace, true);
  TOUR.stops = tourStops();
  if (!TOUR.stops.length) { endTour("skipped"); return; }
  showTourStop(0);
  requestAnimationFrame(() => e.spot.classList.add("anim"));   // glide between stops, but not in from the corner
}

function showTourStop(i) {
  const t = TOUR;
  if (!t) return;
  t.i = i;
  const stop = t.stops[i];
  const last = i === t.stops.length - 1;
  const e = tourEls();
  e.line.textContent = stop.line;
  e.n.textContent = `${i + 1} of ${t.stops.length}`;
  e.next.textContent = last ? "Done" : "Next";
  if (typeof lynxrMood === "function") lynxrMood(e.av.querySelector(".lx-guy"), last ? "hyped" : "done");
  document.getElementById(stop.id)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  tourPlace();
  e.next.focus({ preventScroll: true });
}

/** Put the highlight on the current item and the card beside it (desktop) or at the far end of the screen (phone). */
function tourPlace() {
  const t = TOUR;
  if (!t) return;
  const e = tourEls();
  const target = document.getElementById(t.stops[t.i].id);
  const r = target ? target.getBoundingClientRect() : null;
  if (!r || !r.width) { e.spot.hidden = true; return; }
  e.spot.hidden = false;
  const pad = 4;
  Object.assign(e.spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const phone = window.matchMedia("(max-width: 820px)").matches;
  e.card.classList.toggle("phone", phone);
  if (phone) {
    e.card.style.left = ""; e.card.style.top = "";
    e.card.dataset.pos = r.top + r.height / 2 > vh / 2 ? "top" : "bottom";   // never on top of the item it points at
  } else {
    delete e.card.dataset.pos;
    const cw = e.card.offsetWidth, ch = e.card.offsetHeight;
    const left = Math.min(r.right + pad + 18, Math.max(12, vw - cw - 12));
    const top = Math.max(12, Math.min(r.top + r.height / 2 - ch / 2, vh - ch - 12));
    e.card.style.left = `${left}px`;
    e.card.style.top = `${top}px`;
    e.card.style.setProperty("--tour-caret", `${Math.max(18, Math.min(ch - 18, r.top + r.height / 2 - top))}px`);
  }
}

function tourKey(e) {
  if (!TOUR) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); endTour("skipped"); return; }
  if (e.key !== "Tab") return;
  // Focus stays on the card's two buttons.
  const card = tourEls().card;
  const f = [...card.querySelectorAll("button")].filter((b) => !b.disabled);
  if (!f.length) return;
  const at = document.activeElement;
  if (!card.contains(at)) { e.preventDefault(); f[0].focus(); }
  else if (e.shiftKey && at === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && at === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
}
function tourFocus(e) {
  if (!TOUR) return;
  const el = tourEls();
  if (!el.root.contains(e.target)) el.next.focus({ preventScroll: true });
}

/** how: "done" | "skipped". Records it on the creator's row, closes a drawer the tour opened, and gives focus back. */
function endTour(how) {
  const t = TOUR;
  if (!t) return;
  TOUR = null;
  document.removeEventListener("keydown", tourKey, true);
  document.removeEventListener("focusin", tourFocus, true);
  window.removeEventListener("resize", tourPlace);
  window.removeEventListener("scroll", tourPlace, true);
  const e = tourEls();
  e.root.hidden = true;
  e.spot.classList.remove("anim");
  document.body.classList.remove("tour-on");
  const app = document.getElementById("app");
  if (app) app.inert = false;
  if (t.phone && !t.drawerWasOpen) {
    document.body.classList.remove("side-open");
    document.getElementById("side-open")?.setAttribute("aria-expanded", "false");
  }
  if (!t.forced || !ME.tour) { ME.tour = { at: new Date().toISOString(), how }; save(); }
  const back = t.prevFocus;
  if (back && back !== document.body && back.isConnected && !back.disabled) back.focus({ preventScroll: true });
  else document.getElementById("pane-head")?.focus({ preventScroll: true });
}

/** Which companies the pasted link is for. Links are sent from one place now,
    so there is no "current brand" to assume — the ticks are the whole answer.
    With a single company there is nothing to choose, so it is pre-ticked; with
    several, sending requires an explicit pick rather than guessing. */
function composeTargets() {
  const named = namedBrands();
  if (!COMPOSE_FOR) return named.length === 1 ? [named[0].id] : [];
  return named.filter((b) => COMPOSE_FOR.has(b.id)).map((b) => b.id);
}

function renderComposeFor() {
  const host = document.getElementById("composer-for");
  if (!host) return;
  // Only NAMED brands are offered. A half-made brand used to appear here as a
  // tickable "Untitled brand" chip, which is an invitation to pick something
  // that cannot be written for. With none of them named there is nothing to
  // choose between, and the send produces the video's original script.
  const named = namedBrands();
  if (!named.length) { host.innerHTML = ""; return; }
  const on = new Set(composeTargets());
  // "Write for", not "write it for": there is no "it" yet at this point — the
  // composer below is still empty, so the label referred to a video the
  // creator has not pasted.
  host.innerHTML = `<span class="lbl">Write for</span>` + named.map((b) => `
    <button type="button" class="for-chip${on.has(b.id) ? " on" : ""}" data-bid="${escapeHtml(b.id)}"
      aria-pressed="${on.has(b.id)}">
      <span class="tick" aria-hidden="true">✓</span>${escapeHtml(b.name || "Untitled brand")}
    </button>`).join("");

  host.querySelectorAll(".for-chip").forEach((chip) => chip.addEventListener("click", () => {
    const next = new Set(composeTargets());
    const id = chip.dataset.bid;
    if (next.has(id)) next.delete(id); else next.add(id);
    // An empty set is a real state now: untick everything and sending refuses,
    // rather than silently guessing a brand for you.
    COMPOSE_FOR = next;
    renderComposeFor();
    // renderComposeFor() rebuilds the whole row, so the chip just pressed no
    // longer exists — a keyboard user ticking three brands would otherwise
    // make three round-trips from the top of the document. Re-find it by
    // data-bid and put focus back where the press landed.
    document.querySelector(`.for-chip[data-bid="${CSS.escape(id)}"]`)?.focus();
  }));
}

function wireComposer() {
  const input = document.getElementById("composer-url");
  const badge = document.getElementById("composer-plat");
  // The composer only exists while the New script view is rendered. Without
  // this guard the top-level call below threw on every page load — and because
  // it threw at module scope, every statement after it (including the
  // confirmation-link handler) silently never ran.
  if (!input || !badge) return;
  const showPlat = () => {
    const u = normalizeUrl(input.value);
    let plat = u ? platformOf(u) : null;
    /* Right site, wrong shape — /explore/, a profile, /foryou — badges as its
       own state so the refusal reads before send. */
    const shape = plat ? linkShape(u) : null;
    if (plat && shape !== "ok") { plat = null; badge.dataset.page = "1"; } else delete badge.dataset.page;
    // Say no while they are still typing, not on submit. The badge already sits
    // in the paste field and is where the eye is, so an unsupported link reads
    // as refused before anyone reaches for the button.
    // v2 Home: a valid link reads as a green check and "TikTok video" / "Instagram reel", and the send button starts its sweep.
    const send = document.getElementById("composer-send");
    if (ONBOARD_V2_LIVE && plat && input.closest(".newscript.home.onb2")) {
      badge.innerHTML = `${ONB_ICON.check}<span class="onb-ok-txt"></span>`;
      badge.querySelector(".onb-ok-txt").textContent = onbKind(u);
      badge.className = "bp-plat on onb-ok";
      send?.classList.add("onb-shim", "onb-ready");
      return;
    }
    send?.classList.remove("onb-shim", "onb-ready");
    badge.textContent = u ? (plat || (shape === "cut_off" ? "link cut off" : badge.dataset.page ? "not a video" : "not supported")) : "";
    badge.className = "bp-plat" + (u ? (plat ? " on" : " on bad") : "");
  };
  input.addEventListener("input", showPlat);
  clearLinkErrorOnFix(input, "composer-note");

  document.getElementById("composer-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = (input.value || "").trim();
    // Refuse an off-platform link BEFORE the cap check and before any library
    // entry exists. The worker enforces the same allowlist — this row belongs to
    // the creator, so the console can walk around anything decided here — but
    // this is the one that explains itself. linkProblem() is that whole ladder:
    // empty, not a link, a page rather than a video, another platform.
    const problem = linkProblem(raw);
    if (problem) {
      fieldError(input, "composer-note", problem);
      if (raw) input.select(); else input.focus();
      return;
    }
    clearFieldError(input, "composer-note");
    const url = normalizeUrl(raw);

    // Refuse before making anything — a company created and then blocked by
    // the cap would leave an empty folder behind. scriptRoom() is the SERVER's
    // remaining allowance when my_allowance() has answered, and the local count
    // only when it has not; see its definition for why this stays a courtesy.
    const room = scriptRoom();
    if (room <= 0) {
      fieldError(input, "composer-note", quotaWallText());
      say(quotaWallText(), "bad");
      return;
    }

    // NO COMPANY YET IS A VALID SEND (owner, 2026-08-13). Making a brand-new
    // account set a company up before it can see anything is the wall that lost
    // a live account once already. So the link goes through as-is and comes
    // back as the video's OWN script — what was said, the shots, the structure.
    // The prompt above the composer, and the card itself, then offer to rewrite
    // it for a company, which is a far easier thing to say yes to once you have
    // seen the machine work.
    if (!ME.brands.length) {
      if (!await reviewGenerationConsent(url,[])) return;
      const { item } = ensureLibraryItem(url);
      const res = queueAdaptation(item, null, true);
      if (!res.ok) { say(res.reason, "bad"); return; }
      input.value = "";
      showPlat();
      await save({ now: true });
      kickLiveSync?.();   // don't leave the poll idling at 60s on the send it exists to catch
      renderSide();
      // The Library is where it lands, same as any other send — the entry is
      // already there with its "writing" chip. LAND ON THE ORIGINAL SCRIPTS
      // TAB, not on whatever was open last: in "By brand" a script belonging to
      // no brand can only appear in the loose block under every named group,
      // which is where it goes to be missed. What you just asked for should be
      // the first thing on screen.
      /* ALL VIDEOS, not Original scripts (owner, 2026-08-18: "bring me to the
         all videos tab with it expanded"). This supersedes the 2026-08-17
         landing but does not undo what it fixed: that decision existed because
         "By brand" cannot show a company-less script at all, and All videos
         renders one card per video with every script under it, so the original
         is fully visible here. One word to revert. */
      LIB_MODE = "all";
      FOCUS_LID = item.id;
      go({ kind: "library" });
      landOnSend(item.id, [res.id]);
      say("Reading it now — you'll get the video's own script.", "good");
      return;
    }

    // composeTargets() only ever returns NAMED brands, so an unnamed one can no
    // longer be ticked-by-default and then block the send. That combination —
    // one brand, no name — used to be a dead end: auto-ticked, then refused for
    // having no name, with no way through and no prompt explaining it.
    const targets = composeTargets().map(brandById).filter(Boolean);

    // Nothing ticked means one of two very different things.
    if (!targets.length) {
      // They HAVE brands worth writing for and picked none — ask.
      if (namedBrands().length) {
        say("Tick which brand this is for.", "bad");
        return;
      }
      // They have no usable brand at all, so send an ORIGINAL SCRIPT: the
      // video's own words, shots and structure, with no rewrite. This is a
      // real result, not a fallback for a failure.
      if (room <= 0) {
        say(quotaWallText(), "bad");
        return;
      }
      if (!await reviewGenerationConsent(url,[])) return;
      const { item: solo } = ensureLibraryItem(url);
      const res = queueAdaptation(solo, null, true);
      if (!res.ok) {
        say(res.reason, "bad");
        return;
      }
      input.value = "";
      showPlat();
      await save({ now: true });
      kickLiveSync?.();
      renderSide();
      renderComposeFor();
      say("On it — reading the video for its original script.", "good");
      LIB_MODE = "all";        // same reason as the no-brand branch above
      FOCUS_LID = solo.id;
      go({ kind: "library" });
      landOnSend(solo.id, [res.id]);
      return;
    }

    // Ticking four companies is four scripts, so the cap has to be checked
    // against the number of TARGETS rather than the number of sends.
    if (targets.length > room) {
      say(`That's ${targets.length} scripts and you have ${room} left of ${scriptGrant()}. `
        + `Untick ${targets.length - room} to send it.`, "bad");
      return;
    }

    if (!await reviewGenerationConsent(url,targets.map(b=>b.name))) return;
    // One library entry however many companies it is written for.
    const { item } = ensureLibraryItem(url);
    const queued = [], skipped = [], queuedIds = [];
    for (const target of targets) {
      const res = queueAdaptation(item, target, true);
      (res.ok ? queued : skipped).push(target.name || "that brand");
      if (res.ok) queuedIds.push(res.id);
    }
    if (!queued.length) {
      say(skipped.length === 1
        ? `You've already got a ${skipped[0]} script from that video.`
        : `Already scripted for ${listOf(skipped)}.`, "bad");
      return;
    }
    input.value = "";
    showPlat();
    await save({ now: true });
    kickLiveSync?.();
    renderSide();
    renderComposeFor();

    const msg = `On it — ${listOf(queued)} ${queued.length > 1 ? "scripts are" : "script is"} being written.`
      + `${skipped.length ? ` (${listOf(skipped)} already had one.)` : ""}`;

    // ALL VIDEOS, not whatever was open last: By brand renders the same video
    // once per brand ticked, where All videos renders one card per video — the
    // shape a batch send needs to land on.
    LIB_MODE = "all";
    FOCUS_LID = item.id;

    // Sending from the New script page moves you to the Library, where the new
    // entry is already sitting with its "writing your script" chip and its
    // estimate. Staying on an emptied composer would look like nothing
    // happened — the confirmation belongs next to the thing it created.
    if (VIEW.kind === "new") {
      go({ kind: "library" });
      landOnSend(item.id, queuedIds);
      flashMsg("lib-flash", msg, "good");
    } else {
      paintLibraryList();
      focusLibraryEntry({ scroll: true });
      say(msg, "good");
    }
    hydrate(item);
  });
}

/* Which paste the tease behind the sign-up belongs to. A late Instagram cover (fetchIgThumb) is painted
   only if no newer paste has happened since it was asked for. */
let TEASE_SEQ = 0;

/* THE MERGED HOME'S SIGNED-OUT COMPOSER. Lives here rather than in a new file
   so PLATFORMS / platformOf() / normalizeUrl() / SUPPORTED_LIST stay a single
   copy — see the Do-not list. Mirrors wireComposer()'s live badge and
   validation exactly, but there is no account yet to send anything to: a
   valid paste is stashed and hands off to the gate instead of being queued. */
function wireHeroComposer() {
  /* EVERY [data-hero] form on the page — the hero has one and the closing
     band repeats it (the reference's own strongest move: the composer IS the
     closing CTA). Scoped lookups, so each instance keeps its own badge, send
     disc and note; the stash, the gate and the loading beat are shared. */
  document.querySelectorAll("form[data-hero]").forEach(wireOneHero);
}
function wireOneHero(form) {
  const input = form.querySelector('input[type="url"]');
  const badge = form.querySelector(".bp-plat");
  const noteId = form.dataset.note;
  const note = (text, tone) => { if (noteId && document.getElementById(noteId)) flashMsg(noteId, text, tone); };
  if (!input || !badge) return;
  const showPlat = () => {
    const u = normalizeUrl(input.value);
    let plat = u ? platformOf(u) : null;
    /* Right site, wrong shape — /explore/, a profile, /foryou — badges as its
       own state so the refusal reads before send. */
    const shape = plat ? linkShape(u) : null;
    if (plat && shape !== "ok") { plat = null; badge.dataset.page = "1"; } else delete badge.dataset.page;
    badge.textContent = u ? (plat || (shape === "cut_off" ? "link cut off" : badge.dataset.page ? "not a video" : "not supported")) : "";
    badge.className = "bp-plat" + (u ? (plat ? " on" : " on bad") : "");
  };
  input.addEventListener("input", showPlat);
  if (noteId) clearLinkErrorOnFix(input, noteId);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = (input.value || "").trim();
    const problem = linkProblem(raw);
    if (problem) {
      if (noteId && document.getElementById(noteId)) fieldError(input, noteId, problem);
      if (raw) input.select(); else input.focus();
      return;
    }
    if (noteId) clearFieldError(input, noteId);
    const url = normalizeUrl(raw);
    const plat = platformOf(url);

    /* INSTAGRAM'S COVER, asked for now so the paid lookup (usually 6–16s) runs under the loading beat
       instead of after it. Only where the tease's video frame is painted: at ≤640px app.css hides
       `.gate-tease-vid`, so a lookup there would be paid for and never seen. TikTok needs none of this —
       its thumbnail rides on fetchSourceMeta's oEmbed, unchanged. */
    const teaseSeq = ++TEASE_SEQ;
    const igThumb = plat === "Instagram" && !matchMedia("(max-width: 640px)").matches
      ? fetchIgThumb(url) : null;

    try { sessionStorage.setItem(PASTE_KEY, JSON.stringify({ url, at: Date.now(), plat })); }
    catch { /* private mode: the link is lost, the signup is not */ }
    const link = document.getElementById("gate-full-link");
    // Only when nothing inbound already claimed `ref` — an actual campaign tag is
    // worth more than the intent signal, and home.js has already run.
    if (link && plat && !new URL(link.href, location.href).searchParams.has("ref")) {
      const u = new URL(link.getAttribute("href"), location.href);
      u.searchParams.set("ref", "composer:" + plat.toLowerCase());
      link.setAttribute("href", u.pathname + u.search);
    }

    /* THE LOADING BEAT (owner: "add a bit of loading time, making it look
       like its loading" — and it is not only looking: the dwell is spent on a
       REAL oEmbed read, which is where the tease's thumbnail comes from).
       ~1.7s minimum so the beat registers, 2.4s cap so a slow relay cannot
       hold the signup hostage. consumePendingPaste() auto-sends the moment
       they are in, because the press that landed them here WAS the send gesture. */
    const send = form.querySelector(".composer-send");
    const face = send ? send.innerHTML : "";
    input.disabled = true;
    if (send) { send.disabled = true; send.innerHTML = loaderMark(); }
    note("reading the video…", "good");
    const t0 = Date.now();
    let m = null;
    try {
      m = await Promise.race([fetchSourceMeta(url),
        new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 2400))]);
    } catch { /* no metadata is fine; the beat still paces */ }
    await new Promise((r) => setTimeout(r, Math.max(0, 1700 - (Date.now() - t0))));

    const thumb = document.getElementById("gate-tease-thumb");
    if (thumb) {
      thumb.onload = null;                                // a late cover from an EARLIER paste must not land here
      thumb.classList.remove("tease-late", "tease-in");
      if (m && m.thumb) { thumb.src = m.thumb; thumb.hidden = false; }
      else { thumb.removeAttribute("src"); thumb.hidden = true; }   // Instagram, or oEmbed said nothing: the gradient frame
    }
    showGate("up");
    const tease = document.getElementById("gate-tease");
    if (tease) tease.hidden = false;
    /* The Instagram cover lands whenever the lookup does — usually after the gate is already open, because
       the beat above never waits past 2.4s. It fades over the gradient only if THIS paste's tease is still
       on screen: a newer paste, Back, or any other way into the gate (showGate hides the tease) leaves it
       alone. A cover that fails to load simply never appears. */
    if (igThumb && thumb && tease) {
      igThumb.then((src) => {
        if (!src || teaseSeq !== TEASE_SEQ || tease.hidden || !document.body.classList.contains("gate-on")) return;
        thumb.onload = () => {
          thumb.onload = null;
          if (teaseSeq !== TEASE_SEQ || tease.hidden) return;
          thumb.classList.add("tease-late");
          thumb.hidden = false;
          requestAnimationFrame(() => requestAnimationFrame(() => thumb.classList.add("tease-in")));
        };
        thumb.src = src;
      });
    }
    /* The composer restores UNDER the gate, so Back lands on a usable hero
       rather than a dead spinner. */
    input.disabled = false;
    if (send) { send.disabled = false; send.innerHTML = face; }
    note("", "");
  });
}
wireHeroComposer();

// ---------- source metadata ----------
async function fetchWithTimeout(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: "follow" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.text();
  } finally { clearTimeout(t); }
}

/* READING A COMPANY'S WEBSITE ----------------------------------------------
   Ported from the agency app, which has done this since launch. Asking a
   creator to WRITE a description of someone else's product is asking the wrong
   person: they make videos, they do not own the positioning, and what they type
   in a hurry is worse than what the company already says about itself on its
   own homepage. So we read the homepage instead.

   Two relays because neither is reliable alone, and a browser cannot fetch a
   third-party page directly. Both are already allowed by this page's CSP. */
async function readViaAllOrigins(url) {
  const raw = await fetchWithTimeout(
    "https://api.allorigins.win/get?url=" + encodeURIComponent(url), 20000);
  const wrapped = JSON.parse(raw);
  const code = wrapped.status?.http_code;
  if (code && code >= 400) throw new Error("site returned " + code);
  return parseSiteHtml(wrapped.contents || "");
}

async function readViaCodetabs(url) {
  return parseSiteHtml(await fetchWithTimeout(
    "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(url), 20000));
}

async function readCompanySite(url) {
  try { return await readViaAllOrigins(url); }
  catch { return await readViaCodetabs(url); }
}

/* A FETCHED PAGE LOSES ITS INLINE STYLES BEFORE DOMParser SEES IT (2026-10-05). DOMParser holds what it
   parses to THIS page's CSP, and style-src 'self' refuses every <style> block and style attribute in a
   third-party page: one "Applying inline style violates…" console error apiece, 175 at once for a single
   Instagram link pasted on the landing page, although the parsed copy is never shown and nothing read from
   it is a style. Comments, scripts, <title> and <textarea> pass through untouched, and attributes are
   matched one at a time, so a caption that merely mentions style= keeps its words. A tag this cannot read
   is left exactly as it was (the worst case is that tag's console error, as before). */
function withoutInlineStyles(html) {
  return String(html).replace(
    /(<!--[\s\S]*?-->|<(script|title|textarea)\b[^>]*>[\s\S]*?<\/\2\s*>)|(<style\b[^>]*>[\s\S]*?<\/style\s*>)|<[a-z][^\s/>]*(?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*\s*\/?>/gi,
    (tag, keep, raw, styleBlock) => (keep ? tag : styleBlock ? "" : tag.replace(
      /(\s+)([^\s"'>/=]+)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/g,
      (attr, space, name) => (name.toLowerCase() === "style" ? "" : attr))));
}

/** DOMParser never executes scripts in the parsed document, so a hostile page
    cannot run anything here — it is inert markup by the time we read it. */
function parseSiteHtml(html) {
  if (!html || html.length < 200) throw new Error("empty read");
  const doc = new DOMParser().parseFromString(withoutInlineStyles(html), "text/html");
  const meta = (sel) => doc.querySelector(sel)?.getAttribute("content") || "";
  return {
    title: (doc.querySelector("title")?.textContent || meta('meta[property="og:title"]')).trim(),
    description: (meta('meta[name="description"]') || meta('meta[property="og:description"]')).trim(),
    headings: [...doc.querySelectorAll("h1, h2, h3")]
      .map((h) => h.textContent.trim().replace(/\s+/g, " "))
      .filter((t) => t.length >= 2 && t.length <= 80),
    text: (doc.body?.textContent || "").replace(/\s+/g, " "),
  };
}

const SITE_NICHES = {
  "Health & Medical": ["health", "med", "clinic", "care", "nurse", "nursing", "doctor", "dental",
    "pharm", "therap", "wellness", "patient", "hospital", "mental", "derm", "vet", "surgery", "emt"],
  "Education & Study": ["edu", "study", "learn", "school", "course", "tutor", "academy", "exam",
    "student", "univers", "class", "teach", "lesson", "quiz", "flashcard"],
  "Fitness": ["fit", "gym", "workout", "train", "muscle", "yoga", "pilates", "run", "athlet",
    "nutrition", "strength", "cardio"],
  "Music & Audio": ["music", "audio", "sound", "song", "beat", "podcast", "guitar", "piano",
    "band", "record", "studio", "vocal", "mix"],
  "Finance & Fintech": ["financ", "fintech", "bank", "invest", "money", "crypto", "trading",
    "loan", "credit", "wealth", "tax", "budget", "payment", "payroll", "insur"],
  "Dating & Relationships": ["dating", "date", "match", "love", "relationship", "single",
    "couple", "romance", "marriage"],
  "Productivity & Apps": ["app", "productiv", "task", "note", "todo", "calendar", "workflow",
    "focus", "habit", "organiz", "planner", "remind"],
  "Marketing & Business": ["market", "agency", "brand", "growth", "seo", "ads", "advert",
    "ecommerce", "shopify", "business", "consult", "sales", "crm", "b2b"],
  "Tech & Software": ["tech", "software", "dev", "code", "coding", "ai", "data", "cloud", "api",
    "platform", "cyber", "engineer", "saas", "robot"],
  "Lifestyle & Entertainment": ["lifestyle", "travel", "food", "recipe", "fashion", "beauty",
    "game", "gaming", "entertain", "movie", "style", "home", "pet"],
};

/** Name, what it is, and a niche — everything brand_digest() needs, taken from
    the company's own words rather than the creator's guess. */
function analyzeCompanySite(read, url) {
  const hay = (read.title + " " + read.description + " " +
    read.headings.join(" ") + " " + read.text.slice(0, 20000)).toLowerCase();

  let best = null, bestScore = 0;
  for (const [niche, words] of Object.entries(SITE_NICHES)) {
    let score = 0;
    for (const w of words) {
      const count = hay.split(w).length - 1;
      if (count) score += w.length * Math.min(count, 5);
    }
    if (score > bestScore) { bestScore = score; best = niche; }
  }

  // The <title> is usually "Brand — tagline"; the first segment is the name.
  let name = (read.title || "").split(/[|–—:·]/)[0].trim();
  if (!name || name.length > 40) {
    try { name = new URL(url).hostname.replace(/^www\./, "").split(".")[0]; } catch { name = ""; }
  }

  // The meta description is the company's own one-line pitch. Failing that,
  // the first real heading — which is what a homepage leads with.
  const desc = read.description
    || read.headings.find((h) => h.split(" ").length >= 3 && h.length <= 120)
    || "";

  return { name, description: desc.slice(0, 300), niche: best || "" };
}

/** "medceptor.com", "https://x.co/y" -> a URL. Anything else -> null, and we
    treat what they typed as a plain company name. */
function asUrl(raw) {
  const s = (raw || "").trim();
  if (!s || /\s/.test(s)) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) return "https://" + s;
  return null;
}

/** Instagram never publishes a bare caption. It wraps the SAME text in
    boilerplate on both og tags, in two different shapes:

      og:title        Stephanie | Study Tips on Instagram: "<caption>"
      og:description  862K likes, 1,699 comments - stephyapps on <date>: "<caption>"

    Neither one IS a title; both CONTAIN one. Lifting the quoted span out is
    what makes an Instagram row read like the TikTok row beside it, which
    arrives from oEmbed as the bare caption already.

    Matched against those two shapes specifically rather than "text after a
    colon". A caption can legitimately contain `said: "no"`, and a YouTube
    title can legitimately contain a colon at all ("How to cook: the basics") —
    a looser rule saws both in half. Measured on a live reel: og:title 233
    chars, og:description 258, identical caption inside each. */
function unwrapCaption(s) {
  const t = String(s || "").replace(/\s+$/, "");
  if (!t) return "";
  const m = t.match(/\bon (?:Instagram|Threads)\s*:\s*["“”](.*)$/s)
    || t.match(/\bon\s+\w+\s+\d{1,2},\s*\d{4}\s*:\s*["“”](.*)$/s);
  // The closing quote may be followed by a full stop and trailing space.
  if (m) return m[1].replace(/["“”][\s.]*$/, "").trim();
  return t.replace(/^[\d.,]+[KM]?\s*likes?,\s*[\d.,]+[KM]?\s*comments?\s*[-–—]\s*/i, "").trim();
}

/** A dead, private or mistyped link does not 404 — it redirects to the
    platform's own landing page, whose og:title is the product name. That is not
    a caption, and letting it through titles the row "TikTok - Make Your Day",
    which is worse than the URL it replaced because every dead link then looks
    identical. Measured with an invalid TikTok id: both relays returned exactly
    that string, and the creator regex read "TikTok" as the handle. Rejecting it
    leaves the caption empty, so sourceLabel() falls back to "TikTok video". */
const PLATFORM_BOILERPLATE =
  /^(tiktok(\s*-\s*make your day)?|instagram|youtube|login\s*[•·|]\s*instagram|instagram photos and videos|before you continue to youtube)$/i;

function metaFromHtml(html) {
  const doc = new DOMParser().parseFromString(withoutInlineStyles(html || ""), "text/html");
  const meta = (s) => doc.querySelector(s)?.getAttribute("content") || "";
  const og = meta('meta[property="og:title"]') || doc.querySelector("title")?.textContent || "";
  const desc = meta('meta[property="og:description"]');
  // og:description carries the @handle that og:title leaves out — it names the
  // ACCOUNT ("stephyapps") where og:title gives the display name ("Stephanie").
  const handle = (og.match(/@([A-Za-z0-9._]+)/) || [])[1]
    || (desc.match(/[-–—]\s*([A-Za-z0-9._]+)\s+on\s+\w+\s+\d/) || [])[1] || "";
  // Same preference order as before — description, then title — so the only
  // behaviour that changes is the unwrapping.
  const caption = unwrapCaption(desc) || unwrapCaption(og) || og;
  // Both fields go together: the same landing page that supplies a product
  // name as the caption supplies "TikTok" as the handle.
  if (PLATFORM_BOILERPLATE.test(caption.trim())) return { caption: "", creator: "" };
  return {
    caption,
    creator: handle || (og.match(/^([^\s(|·]+)/) || [])[1] || "",
  };
}

/** Three routes, tried in order, because no single one covers every platform.
    YouTube answers its own oEmbed with CORS headers. TikTok's oEmbed refuses
    plenty of callers outright (400, no CORS header) and Instagram publishes no
    keyless oEmbed at all, so both fall through to a read-only proxy scraping
    the page's og: tags — the same two relays app.js uses, in the same order,
    because allorigins is more reliable and codetabs is the spare. */
async function fetchSourceMeta(url) {
  const oembed = /tiktok\.com/.test(url)
    ? "https://www.tiktok.com/oembed?url=" + encodeURIComponent(url)
    : /youtube\.com|youtu\.be/.test(url)
    ? "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(url)
    : null;
  if (oembed) {
    try {
      const d = JSON.parse(await fetchWithTimeout(oembed, 15000));
      if (d && d.title) {
        return {
          caption: String(d.title),
          creator: String(d.author_name || d.author_unique_id || "").replace(/^@/, ""),
          // The video's own thumbnail, for the blurred tease behind the sign-up (index.html #gate-tease).
          // Only TikTok's image CDN is kept: the page's img-src allows exactly those hosts.
          thumb: /^https:\/\/[a-z0-9.-]+\.tiktokcdn(?:-us|-eu)?\.com\//i.test(String(d.thumbnail_url || "")) ? String(d.thumbnail_url) : "",
        };
      }
    } catch { /* fall through to the proxies */ }
  }
  /* allorigins is asked for /raw, not /get, on purpose. /get wraps the page in
     a JSON envelope, and measured against a live Instagram reel that envelope
     came back TRUNCATED — HTTP 200, 74KB, an unterminated string — so
     JSON.parse threw and discarded og tags we had ALREADY downloaded. The
     caption was sitting in those bytes. /raw returns the HTML itself (350KB,
     no envelope), so there is nothing that can half-arrive.

     Asked twice because the failures are intermittent upstream 522s rather
     than refusals: over three tries /raw carried the caption twice and timed
     out once, while /get was unusable 3 times out of 3. codetabs stays as the
     spare, though it was answering 522 itself when this was measured. */
  const relays = [
    "https://api.allorigins.win/raw?url=" + encodeURIComponent(url),
    "https://api.allorigins.win/raw?url=" + encodeURIComponent(url),
    "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(url),
  ];
  let best = null;
  for (const relay of relays) {
    try {
      const meta = metaFromHtml(await fetchWithTimeout(relay, 20000));
      // A relay that answers with an error page parses fine and yields nothing.
      // Keep trying rather than returning that as the answer.
      if (meta.caption) return meta;
      best = best || meta;
    } catch { /* next relay */ }
  }
  return best || { caption: "", creator: "" };
}

/* THE INSTAGRAM COVER FOR THE SIGN-UP TEASE (supabase/functions/ig-thumb). Instagram has no
   sign-in-free thumbnail, so a server-side lookup — the paid Apify actor behind view counts, gated by
   per-visitor, daily and monthly limits on the server — copies the cover into our public lynxr-covers
   bucket and answers with that address. Resolves to the image URL or "": it never rejects, and every
   limit, refusal or timeout just leaves the tease's gradient frame. A plain-text POST is a CORS "simple
   request" (no preflight), and the function answers 200 even when it says no, so a refusal is silent
   in the console. Only an address in OUR bucket is accepted. */
const IG_THUMB_FN = `${SB_URL}/functions/v1/ig-thumb`;
async function fetchIgThumb(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 40000);
  try {
    const res = await fetch(IG_THUMB_FN, { method: "POST", body: JSON.stringify({ url }), signal: ctl.signal });
    if (!res.ok) return "";
    const d = await res.json();
    const src = String((d && d.thumb) || "");
    return src.startsWith(`${SB_PUBLIC_PREFIX}lynxr-covers/`) ? src : "";
  } catch { return ""; } finally { clearTimeout(t); }
}

/** Best-effort, fired after the card is already on screen: saving stays instant
    and the entry gets its proper name a second later. A failure is silent — an
    un-hydrated card reads fine, so a red message would be noise. */
async function hydrate(item) {
  if (realTitle(item.title) && item.caption) return;
  let meta;
  try { meta = await fetchSourceMeta(item.url); }
  catch { return; }
  const live = ME.library.find((l) => l.id === item.id);
  if (!live) return;                            // removed while the request was out
  /* WHAT IT LOOKED LIKE BEFORE. A relay that answers 200 with an empty caption
     reaches every line below and changes not one of them — and this used to
     save() and repaint anyway. See the repaint-gate note on hydrateStale. */
  const was = JSON.stringify([live.title, live.caption, live.creator]);
  live.caption = live.caption || meta.caption || "";
  live.creator = live.creator || meta.creator || "";
  live.title = realTitle(live.title)
    || (meta.caption || "").replace(/\s+/g, " ").trim().slice(0, 90);
  let changed = JSON.stringify([live.title, live.caption, live.creator]) !== was;
  // Trash too. A deleted script keeps its own copy of the title, and only the
  // live list was ever updated — so a trashed entry held the old URL fallback
  // for good, which is exactly what the Trash view was rendering.
  for (const a of [...ME.adaptations, ...(ME.trash || [])]) {
    if (a.libraryId === live.id && live.title && a.title !== live.title) {
      a.title = live.title;
      changed = true;
    }
  }
  if (!changed) return;              // learned nothing: no save, no repaint
  save();
  const editing = editInFlight();
  if (!editing) { renderSide(); renderPane(); }   // titles land in both views
}

/* hydrate() only ever ran at send time, so an entry whose relays were down that
   minute stayed unnamed for good — and every Instagram entry saved before the
   /raw fix is in exactly that state. The Library asks again for anything still
   untitled, which is what turns an old `instagram.com/reels/...` row into its
   caption without the creator re-pasting anything.

   One at a time, and tracked in a session Set rather than a flag on the record:
   a relay round-trip measured 4-13s, so twenty entries firing at once would
   stall behind each other; and hydrate() re-renders on success, which calls
   back into here — the Set is what stops that becoming a loop, while still
   letting a NEXT visit retry the ones that failed, since these failures are
   intermittent 522s rather than permanent. */
/* id -> attempts, not a plain Set, because ONE failure must not be final.
   fetchSourceMeta already tries three relays, but allorigins answered 522 on
   roughly a third of measured calls, so a first sweep reliably leaves a couple
   of entries unnamed — and marking them tried meant they sat on "Instagram
   post" until a reload. Two passes: everything once, then whatever is still
   unnamed. Bounded, so a genuinely dead link cannot loop. */
const HYDRATE_TRIED = new Map();
const HYDRATE_PASSES = 2;
let HYDRATING = false;

/** Name a SCRIPT straight from its own source URL.

    hydrate() works through the Library, which is the right route while a
    library entry exists — but a trashed script can outlive the entry it was
    made from (delete the video, keep the bin), and then there is nothing left
    to hydrate and the row sits on "Instagram post" for good. This asks for the
    caption directly and writes it onto the record itself.

    Matched on canonical URL, not id, so one lookup names every sibling script
    of the same video at once — the same link scripted for three brands is
    three records here. */
async function hydrateScript(rec) {
  const url = rec.sourceUrl || "";
  if (!url) return;
  let meta;
  try { meta = await fetchSourceMeta(url); } catch { return; }
  const title = (meta.caption || "").replace(/\s+/g, " ").trim().slice(0, 90);
  if (!title) return;

  const canon = canonUrl(url);
  /* SAME REPAINT GATE AS hydrate(). A title that matches nothing — every record
     for this URL already named, which is the common case on a re-visit — used
     to fall through to save() and a full renderPane() regardless. */
  let changed = false;
  for (const a of [...(ME.adaptations || []), ...(ME.trash || [])]) {
    if (a.sourceUrl && canonUrl(a.sourceUrl) === canon && !realTitle(a.title)) {
      a.title = title;
      changed = true;
    }
  }
  const item = (ME.library || []).find((l) => l.canon === canon);
  if (item) {
    const was = JSON.stringify([item.title, item.caption, item.creator]);
    item.title = realTitle(item.title) || title;
    item.caption = item.caption || meta.caption || "";
    item.creator = item.creator || meta.creator || "";
    if (JSON.stringify([item.title, item.caption, item.creator]) !== was) changed = true;
  }
  if (!changed) return;              // matched nothing: no save, no repaint
  save();
  const editing = editInFlight();
  if (!editing) { renderSide(); renderPane(); }
}

async function hydrateStale() {
  if (HYDRATING) return;
  HYDRATING = true;
  const tries = (id) => HYDRATE_TRIED.get(id) || 0;
  const note = (id) => HYDRATE_TRIED.set(id, tries(id) + 1);
  try {
    // Pass 1 names everything it can; pass 2 picks up whatever a flaky relay
    // dropped. Anything still unnamed after that is left for the next visit.
    for (let pass = 1; pass <= HYDRATE_PASSES; pass++) {
      for (;;) {
        // Library entries first: hydrate() fills caption and creator too, which
        // the card bodies show, where a script record only carries a title.
        const item = ME.library.find((l) => !realTitle(l.title) && tries(l.id) < pass);
        if (item) { note(item.id); await hydrate(item); continue; }
        // Then anything the Library cannot reach — chiefly trashed scripts whose
        // library row is gone, which is every "Instagram post" row in the bin.
        const rec = [...(ME.adaptations || []), ...(ME.trash || [])]
          .find((a) => a.sourceUrl && !realTitle(a.title) && tries(a.id) < pass);
        if (!rec) break;
        note(rec.id);
        await hydrateScript(rec);
      }
    }
  } finally { HYDRATING = false; }
}

// ---------- scripts ----------

/** Still being written.
 *
 *  The worker claims an adaptation before it spends anything, flipping it
 *  "queued" -> "running" so two triggers firing at once can't both process it.
 *  To a creator that distinction is invisible and should stay that way: both
 *  states mean "we're on it". Every status test in this file goes through here
 *  rather than comparing to "queued", which would drop a claimed script out of
 *  the counts and render it as neither waiting nor ready. */
function isWriting(a) {
  return a.status === "queued" || a.status === "running";
}

/* WHAT A CREATOR ACTUALLY WAITS FOR — and it is not what it used to be.

   The old estimate counted five-minute polling passes, because back when
   GitHub Actions wrote the scripts the poll interval dwarfed everything: the
   cron fired roughly every three hours, so the wait was queue, not work, and
   "about 7 minutes" was the honest floor.

   The worker now probes every 2 seconds. Polling has stopped mattering, and
   the wait is very nearly just the work — measured at 48s, 55s and 60s end to
   end. So the model inverts: count SCRIPTS AHEAD, not passes.

   These are only the fallbacks. Once an account has finished a few scripts,
   measuredWorkSec() uses its own real timings instead — the same pipeline is
   slower on a shared Fly vCPU than on an M-series Mac, and no constant written
   here would know that. */
const POLL_SEC = 2;       // worker probe interval
const LATE_SEC = 90;      // grace before admitting something has gone wrong
/* THE FALLBACK BAND, FROM TWO REAL PHONE PASTES (2026-08-17): 56s warm
   and 105s cold. A single number cannot describe that, and a countdown
   built on one would run out in front of the creator on every cold run —
   which is worse for retention than saying nothing. So: a range until
   this account has its own history, then this account's own observed
   median and max. */
const ETA_LO = 50, ETA_HI = 110;
const ETA_MIN_HISTORY = 5;   // finished scripts before we trust an account's own numbers
/* SECONDS STILL TO GO once a phase is known, from the warm run's per-stage
   split (download 2.7 + transcribe 8.0 + cover 0.3 | frames 1.0 + shots/tags
   16.6 | format 8.1 | adapt 16.7). The remaining-time distribution is much
   tighter than the whole-run one, which is why a point estimate is honest
   here and dishonest at the top. */
const PHASE_LEFT = { reading: 45, watching: 27, structure: 19, writing: 17 };
const PHASE_WORDS = {
  reading: "reading the video",
  watching: "watching it",
  structure: "finding the format",
  writing: "writing your script",
};
const PHASE_ORDER = ["reading", "watching", "structure", "writing"];

/* HOW LONG EACH PHASE ACTUALLY TAKES, which is not a quarter of the run each.
   Straight from the warm run's per-stage split that PHASE_LEFT above was
   derived from — download 2.7 + transcribe 8.0 + cover 0.3 | frames 1.0 +
   shots/tags 16.6 | format 8.1 | adapt 16.7 — grouped into the four phases the
   worker publishes. Four equal segments would stall visibly through "watching"
   (the longest) and race through "finding the format" (the shortest), which
   reads as a bar that is guessing. Sized in proportion instead, the bar moves
   at ONE speed from end to end and every segment tells the truth about how
   much of the wait it is. */
const PHASE_SEC = { reading: 11, watching: 18, structure: 8, writing: 17 };
const PHASE_BASE_SEC = 54;   // the run those seconds were measured on

/* THE STRETCH BEFORE ANY PHASE IS KNOWN — sent, not yet claimed. It is short
   in practice (the worker probes every 2s) but it is the single worst moment
   to show nothing: the creator has just pasted and is deciding whether this
   app works. So the bar starts here rather than at zero-width, and creeps
   across this much while it waits to be picked up. */
const QUEUE_HEAD = 0.06;
const QUEUE_HEAD_SEC = 8;

/** Where each phase begins and ends on the bar, 0–1, in proportion to how long
    it really takes. Computed once — PHASE_SEC is a constant. */
const ETA_SPANS = (() => {
  const total = PHASE_ORDER.reduce((n, p) => n + PHASE_SEC[p], 0);
  const out = {};
  let at = QUEUE_HEAD;
  for (const p of PHASE_ORDER) {
    const w = (PHASE_SEC[p] / total) * (1 - QUEUE_HEAD);
    out[p] = [at, at + w];
    at += w;
  }
  return out;
})();

/* NOTHING ON THIS BAR EVER GOES BACKWARDS. The fraction is a function of the
   clock AND of this account's measured pace, and that pace changes underfoot:
   a script finishing mid-wait re-medians measuredWorkSec(), which can shorten
   the scale and pull a phase's fill back. A bar that retreats is worse than no
   bar — it reads as the thing having failed. So the highest fraction ever
   painted for an id is kept and never given up.
   Keyed by adaptation id, pruned against the live queue below rather than on a
   done/error event, because there is no event: a finished script simply stops
   rendering a .loader for paintEta to visit. */
const ETA_HIGH = new Map();

/** The fraction of a span covered after `t` seconds of an expected `d`, easing
    out and never arriving. At t = d it is 85% of the way across, and it keeps
    creeping after that instead of stopping — which is what makes a phase that
    runs long still look alive rather than hung. */
const approach = (t, d) => 1 - Math.exp(-1.897 * Math.max(0, t) / Math.max(1, d));

/** HOW FAR ALONG THE BAR THIS SCRIPT IS, 0–1, plus the per-segment fills that
    implies. The only place the bar's position is decided.

    Time-driven within a phase, phase-driven between them: the published phase
    snaps the bar to that segment's start and the clock carries it across.
    That pairing is what makes it both smooth and honest — it moves every tick
    without the data moving, and it cannot drift far from reality because the
    next phase report pulls it back onto a known anchor. */
function etaProgress(a, eta) {
  // This account's pace against the run PHASE_SEC was measured on. Bounded:
  // one pathological 12-minute script must not stretch every future bar into
  // stillness, and a cached-source run finishing in 4s must not make the next
  // one sprint to the end and sit there.
  const scale = hasEtaHistory()
    ? Math.min(4, Math.max(0.5, measuredWorkSec() / PHASE_BASE_SEC)) : 1;
  const since = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / 1000 : 0);

  let frac;
  if (!eta.phase) {
    /* Queued, or sent and not yet acknowledged. A send still sitting in the
       outbox (eta.late with no phase) is NOT progressing and must not creep:
       there is no worker that can see it, and a moving bar would be the same
       lie the "still queued" wording was fixed to stop telling. */
    frac = eta.late ? QUEUE_HEAD * 0.5
      : QUEUE_HEAD * approach(since(a.addedAt), QUEUE_HEAD_SEC * (eta.waves || 1));
  } else {
    const [lo, hi] = ETA_SPANS[eta.phase];
    // phaseAt is stamped by publish_phase when the phase begins; without it
    // (an older row, or a graft that did not land) the segment sits at its
    // start rather than guessing an elapsed time.
    frac = lo + (hi - lo) * approach(since(a.phaseAt), PHASE_SEC[eta.phase] * scale);
  }

  /* NEVER 100% BEFORE IT IS DONE. The bar arriving while the card still says
     "writing your script" is the one thing that would make it untrustworthy —
     and a done script does not render a loader at all, so nothing here ever
     needs to paint the last 3%. The asymptote already keeps it under 1; this
     is the guard that survives someone retuning the numbers above. */
  frac = Math.min(0.97, Math.max(0, frac));

  const held = ETA_HIGH.get(a.id) || 0;
  if (frac < held) frac = held; else ETA_HIGH.set(a.id, frac);

  const fills = PHASE_ORDER.map((p) => {
    const [lo, hi] = ETA_SPANS[p];
    return Math.min(1, Math.max(0, (frac - lo) / (hi - lo)));
  });
  return { frac, fills };
}
// Scripts ahead of this one in THIS account's queue, plus this one, divided
// by how many the worker takes per pass. Ticking two companies is one wave,
// not two scripts' worth of waiting: process_group runs their adaptations
// concurrently off one shared source pass.
const WORKER_BATCH = 2;   // keep in step with --max-per-creator

// Only a defensive fallback for measuredWorkSec()'s empty-list case below,
// which etaFor() never reaches in practice — it only calls measuredWorkSec()
// once hasEtaHistory() is already true. Kept so that function's own body
// needs no change.
const WORK_SEC = 60;

/** The median seconds a script really takes on this account, newest first.

    attemptedAt -> processedAt is the WORK, with the queue wait excluded —
    addedAt would fold in however long it sat behind other scripts and would
    inflate every future estimate with one bad afternoon. */
function measuredWorkSec() {
  const recent = (ME.adaptations || [])
    .filter((a) => a.status === "done" && a.attemptedAt && a.processedAt)
    .slice(0, 10)                    // adaptations are newest-first
    .map((a) => (new Date(a.processedAt) - new Date(a.attemptedAt)) / 1000)
    // Drop the impossible and the stalled: a sub-3s "script" is a failed run
    // recorded as done, and anything past 15 minutes is a wedged pass, not a
    // duration worth promising anyone.
    .filter((s) => s > 3 && s < 900)
    .sort((x, y) => x - y);
  return recent.length ? recent[Math.floor(recent.length / 2)] : WORK_SEC;
}

/** The max of the same finished-script durations measuredWorkSec() medians —
    the worst that has actually happened on this account lately, not a
    formula. */
function measuredMaxSec() {
  const recent = (ME.adaptations || [])
    .filter((a) => a.status === "done" && a.attemptedAt && a.processedAt)
    .slice(0, 10)
    .map((a) => (new Date(a.processedAt) - new Date(a.attemptedAt)) / 1000)
    .filter((s) => s > 3 && s < 900);
  return recent.length ? Math.max(...recent) : ETA_HI;
}

/** Whether this account has finished enough scripts to trust its own numbers
    over the fallback band. */
function hasEtaHistory() {
  const recent = (ME.adaptations || [])
    .filter((a) => a.status === "done" && a.attemptedAt && a.processedAt)
    .slice(0, 10)
    .map((a) => (new Date(a.processedAt) - new Date(a.attemptedAt)) / 1000)
    .filter((s) => s > 3 && s < 900);
  return recent.length >= ETA_MIN_HISTORY;
}

/** Seconds -> something a person would say out loud, for the whole-run band. */
function etaWords(secs) {
  if (secs <= 75) return "about a minute";
  if (secs < 150) return "about two minutes";
  return `about ${Math.round(secs / 60)} minutes`;
}

/** Seconds -> something a person would say out loud, for TIME LEFT in a
    phase. Deliberately not etaWords(): that rounds everything under 75s to
    "about a minute", which would erase the progress this exists to show. */
function secWords(n) {
  const s = Math.max(5, Math.round(n));
  if (s < 60) return `${s} seconds`;
  const mins = Math.round(s / 60);
  return mins === 1 ? "a minute" : `${mins} minutes`;
}

/** Everything of this creator's still waiting, oldest first — the same order
    the worker now uses, so position here is position there. */
function writingQueue() {
  return ME.adaptations.filter(isWriting)
    .sort((a, b) => String(a.addedAt || "").localeCompare(String(b.addedAt || "")));
}

function etaFor(a) {
  /* A send the server has never acknowledged is NOT queued — no worker can see
     it, so no amount of waiting will produce a script. Saying "it's picked up
     whenever the worker next runs" to someone in this state is the exact lie
     that cost a creator 25 minutes on 2026-08-17. The outbox is already
     retrying; what this has to do is stop promising a queue position that does
     not exist. */
  if (!landed(a)) {
    return {
      late: true,
      text: "Still on this device — your connection dropped on the way out. Retrying automatically; leave this page open.",
      phase: null, step: 0, steps: PHASE_ORDER.length, waves: 1,
    };
  }
  const pos = writingQueue().findIndex((x) => x.id === a.id);
  const ahead = pos < 0 ? 0 : pos;
  // Ticking two brands is one wave, not two scripts' worth of waiting — see
  // WORKER_BATCH above.
  const waves = Math.ceil((ahead + 1) / WORKER_BATCH);
  const hist = hasEtaHistory();
  const lo = hist ? measuredWorkSec() : ETA_LO;   // raw band low, not wave-scaled
  const hi = hist ? measuredMaxSec() : ETA_HI;    // raw band high, not wave-scaled
  const phase = PHASE_ORDER.includes(a.phase) ? a.phase : null;
  const step = phase ? PHASE_ORDER.indexOf(phase) + 1 : 0;
  const steps = PHASE_ORDER.length;
  const waited = a.addedAt ? (Date.now() - new Date(a.addedAt).getTime()) / 1000 : 0;
  // The band's high end, not the median — a normal cold run must not trip the
  // overrun wording just because it landed on the slow side of typical.
  const est = hi * waves;
  // Overdue is worth saying out loud. Silently showing an estimate to someone
  // who has been waiting well past it is how a pilot loses trust.
  if (waited > est + LATE_SEC) {
    const mins = Math.max(1, Math.round(waited / 60));
    const text = phase
      ? `Still ${PHASE_WORDS[phase]} — longer than usual…`
      : `Taking longer than usual — sent ${mins} minute${mins === 1 ? "" : "s"} ago. Still queued; it's picked up whenever the worker next runs.`;
    return { late: true, text, phase, step, steps, waves };
  }
  if (phase) {
    const left = Math.max(5, PHASE_LEFT[phase] + (waves - 1) * hi);
    return { late: false, text: `${PHASE_WORDS[phase]} · about ${secWords(left)} left`, phase, step, steps, waves };
  }
  return { late: false, text: `usually ${Math.round(lo * waves)}–${Math.round(hi * waves)} seconds`, phase, step, steps, waves };
}

/* The loader, the phase and the estimate as one block. Two callers —
   the send overlay and adaptationHtml's writing branch — and one
   definition, because two copies of a progress indicator will disagree
   the first time either is touched. `stage` is HTML already safe to drop
   in as-is (any user data inside it, e.g. a brand name, is escaped by the
   caller) — this only escapes eta.text, which it builds itself. */
function etaBlockHtml(a, stage) {
  /* THE SKELETON ONLY. Everything here is a function of the record, never of
     elapsed time — the estimate, the late marker and which segments are lit are
     written by paintEta() and by nothing else. That split is what lets the poll
     update a waiting card without rebuilding the pane around it, and it is what
     makes the two impossible to drift apart: there is only one writer.
     The rail ships all four segments and starts `hidden`, so a block that never
     reaches paintEta() shows no rail rather than four dead bars. */
  return `<div class="loader" role="status" aria-live="polite" data-eta="${escapeHtml(a.id)}">
      ${loaderMark()}
      <div class="loader-text">
        <div class="loader-stage">${stage}</div>
        <div class="loader-sub bp-eta"></div>
        ${/* A segment per phase, each with its own fill — see etaProgress.
              Still ships `hidden`: paintEta unhides it, so a block that never
              reaches the painter shows nothing rather than four dead bars.
              aria-hidden because .loader's own aria-live already announces the
              phase and the estimate in words; a percentage read out every
              second on top of that is noise, not access. */""}
        <div class="eta-rail" aria-hidden="true" hidden>${
          PHASE_ORDER.map(() => `<i class="eta-seg"><b class="eta-fill"></b></i>`).join("")}</div>
      </div>
    </div>`;
}

/* THE GUY WORKS WHILE A SCRIPT IS BEING WRITTEN (logo kit, LOGO-HANDOFF.md 3.4; plan lynxr-guy-logo.md). The rail's guy,
   the phone's corner guy and the onboarding logo are awake (.is-active, which /lynxr-guy.js turns into the morph)
   whenever any of this creator's scripts is queued or running, and rest when none is. Called from paintEta, which
   already runs on every render, every poll and every eta tick, so there is no new timer and no new spinner. The rail's
   .lx-guy is the #nav-home button itself; the other two are svgs. */
function paintGuyWorking() {
  const on = (ME.adaptations || []).some(isWriting);
  document.querySelectorAll("#nav-home.lx-guy, .pane-mark.lx-guy, .onb-logo-mark.lx-guy")
    .forEach((g) => g.classList.toggle("is-active", on));
}

/* FILL IN EVERY PROGRESS BLOCK ON SCREEN, IN PLACE.
   The only thing that moves without the data moving is the estimate, the
   overdue warning and how much of the rail is lit — so those are the only three
   things this writes, straight onto the nodes already on the page. Rebuilding
   the pane for them is what destroyed and recreated every <details> in it every
   2.5 seconds, which collapsed whatever the creator had expanded.

   Idempotent and cheap — a handful of nodes — so it is safe to call after every
   render and again on every poll. That redundancy is deliberate: a block whose
   render site forgot to call it is filled by the next tick instead of staying
   blank forever.

   The textContent guard is not cosmetic: .loader carries aria-live="polite",
   and writing the identical string back would make a screen reader re-announce
   the estimate every 2.5 seconds. */
function paintEta(root = document) {
  if (!root) return;
  paintGuyWorking();
  root.querySelectorAll(".loader[data-eta]").forEach((el) => {
    const a = (ME.adaptations || []).find((x) => x.id === el.dataset.eta);
    if (!a) return;
    const eta = etaFor(a);
    if (typeof lynxrMood === "function") lynxrMood(el.querySelector(".loader-mark"), eta.phase === "writing" ? "writing" : "reading");
    const sub = el.querySelector(".bp-eta");
    if (sub) {
      if (sub.textContent !== eta.text) sub.textContent = eta.text;
      sub.classList.toggle("bp-partial", !!eta.late);
    }
    const rail = el.querySelector(".eta-rail");
    if (rail) {
      /* SHOWN FROM THE FIRST TICK, not from the first phase. This used to be
         `!(eta.step > 0)`, which hid the whole rail until the worker published
         a phase — so the seconds right after a paste, the ones that decide
         whether someone stays, were the seconds with no progress on screen at
         all. There is always something honest to draw now: the queue head. */
      rail.hidden = false;
      const { fills } = etaProgress(a, eta);
      [...rail.querySelectorAll(".eta-seg")].forEach((seg, i) => {
        /* Widths in proportion to how long each phase takes — see PHASE_SEC.
           Written through CSSOM, never an inline style attribute: `style-src
           'self'` drops those silently and the bar would look uniform without
           one thing in the console to say why. Guarded because this runs
           several times a second and an identical write is still a write. */
        const grow = String(PHASE_SEC[PHASE_ORDER[i]]);
        if (seg.style.flexGrow !== grow) seg.style.flexGrow = grow;
        const fill = seg.querySelector(".eta-fill");
        if (!fill) return;
        const w = `${(fills[i] * 100).toFixed(1)}%`;
        if (fill.style.width !== w) fill.style.width = w;
        fill.classList.toggle("stalled", !!eta.late);
      });
    }
  });
  /* The bar has to move BETWEEN polls or it is four steps in a minute wearing
     a bar's clothing — so painting is also what keeps the ticker alive. Called
     last, and idempotent, so the ticker only ever exists while something on
     screen is actually writing. */
  if (root.querySelector(".loader[data-eta]")) startEtaTicker();
}

/* WHAT MAKES IT A PROGRESS BAR RATHER THAN A PROGRESS STAIRCASE.
   The live sync polls every 2.5s, and the phase behind the bar changes four
   times in a minute; neither is a frame rate. This repaints the fraction on
   its own clock, off the same paintEta the poll uses, so there is still only
   one writer and no second copy of the arithmetic.

   Stops itself the moment nothing on the page is writing — a finished script
   renders no .loader[data-eta], so there is nothing to look for and no
   teardown to remember at any of the render sites. 600ms rather than a frame
   loop because the CSS transition below carries the eye between ticks; this
   only has to keep the target honest. */
let ETA_TICK = null;
function startEtaTicker() {
  if (ETA_TICK) return;
  ETA_TICK = setInterval(() => {
    if (!document.querySelector(".loader[data-eta]")) {
      clearInterval(ETA_TICK);
      ETA_TICK = null;
      return;
    }
    paintEta(document);
    /* Bounded, and pruned here because there is no completion event to prune
       on. Anything not currently in the queue has either finished or failed,
       and either way its high-water mark is dead weight. */
    if (ETA_HIGH.size > 8) {
      const live = new Set(writingQueue().map((x) => x.id));
      [...ETA_HIGH.keys()].forEach((k) => { if (!live.has(k)) ETA_HIGH.delete(k); });
    }
  }, 600);
}

/* ---------- what we ask while the script is being written ----------

   THE PROBLEM THIS EXISTS TO FIX, from a creator reading their own script on
   2026-08-25: "there were some parts to it that the ai seemed to have made up
   like this sentence — 'I've been testing skincare for a living for six
   years'". Nobody had told the model that, because there was nowhere to tell
   it. ADAPT_SYSTEM rule 8 now forbids inventing a life; these questions are
   where the true version comes from, and without them rule 8 just produces
   blanker scripts.

   ASKED DURING THE WAIT BECAUSE THE WAIT IS ALREADY BEING SPENT. A minute of
   watching a bar is the one moment in this app with nothing else to do in it,
   and a question answered there costs the creator nothing. It is also the
   moment they are most likely to answer honestly — they are thinking about
   this exact video.

   NEVER BLOCKING, AND NEVER PRETENDING. Every question is skippable, the card
   never covers the progress bar, and nothing here is required to get a script.
   It also does NOT claim to change the script now being written: the worker
   read this creator's row when it claimed the job and does not read it again,
   so an answer typed now lands on the NEXT script. Saying otherwise would be
   the same kind of lie as a bar that fills to 100% before the work is done. */
const ASK_QS = [
  {
    id: "tried",
    q: (name) => `Have you actually used ${name}?`,
    why: "So a script never puts a review in your mouth that isn't yours.",
    opts: [{ v: "yes", label: "Yes, I use it" }, { v: "no", label: "Not yet" }],
  },
  {
    id: "about",
    q: () => "Anything true about you a script can lean on?",
    why: "Your job, your training, how long you've done this. This is the only "
       + "place a script is allowed to get that from — left empty, it has to "
       + "leave you a blank to fill in instead.",
    placeholder: "e.g. esthetician, three years behind the chair",
  },
  {
    id: "never",
    q: () => "Anything you'd never say on camera?",
    why: "Claims you won't make, words that aren't yours.",
    placeholder: "e.g. never call myself an expert",
  },
];

/* The half-typed answer, kept out of the DOM so a repaint cannot eat it. The
   pane rebuilds on any material change to a script, and someone mid-sentence
   when their card changes state would otherwise watch their words vanish.
   One variable, not a map: exactly one question is on screen at a time. */
let ASK_DRAFT = "";

/** The first question this creator still owes an answer to, or null.
 *  `tried` is brand-scoped — the same person genuinely uses one client's
 *  product and has never touched another's — so it is asked once per company
 *  rather than once per account. The other two are about them, and are asked
 *  once ever. */
function nextAsk(a) {
  const brand = a.brandId ? brandById(a.brandId) : null;
  if (brand && !brand.tried) return ASK_QS[0];
  const done = ME.askDone || [];
  return ASK_QS.slice(1).find((q) => !done.includes(q.id)) || null;
}

/** Mark a question answered — or skipped, which is also an answer for our
 *  purposes: asking again next time would turn a courtesy into nagging. */
function answerAsk(a, id, value) {
  if (id === "tried") {
    const brand = a.brandId ? brandById(a.brandId) : null;
    if (brand) brand.tried = value || "skip";
  } else {
    if (value) ME[id] = value;
    ME.askDone = [...new Set([...(ME.askDone || []), id])];
  }
  ASK_DRAFT = "";
  save();
}

function askInnerHtml(a) {
  const q = nextAsk(a);
  if (!q) {
    return `<p class="askbox-done">Thanks — that goes into your scripts from here on.</p>`;
  }
  const brand = a.brandId ? brandById(a.brandId) : null;
  const title = q.q(escapeHtml((brand || {}).name || "this brand"));
  const row = q.opts
    ? `<div class="askbox-row">${q.opts.map((o) =>
        `<button type="button" class="chip pick" data-askv="${o.v}">${escapeHtml(o.label)}</button>`
      ).join("")}</div>`
    /* A form, so Enter sends it — the handler preventDefaults, and `form-action
       'none'` in the CSP is the backstop if it ever does not. */
    : `<form class="askbox-row" data-askform="1" novalidate>
         <input type="text" class="askbox-input" value="${escapeHtml(ASK_DRAFT)}"
           placeholder="${escapeHtml(q.placeholder)}" autocomplete="off"
           aria-label="${escapeHtml(String(title).replace(/<[^>]*>/g, ""))}">
         <button type="submit" class="btn">Save</button>
       </form>`;
  return `<p class="askbox-lead">While you wait</p>
    <p class="askbox-q">${title}</p>
    <p class="askbox-why">${escapeHtml(q.why)}</p>
    ${row}
    <button type="button" class="linkish askbox-skip">Skip this</button>`;
}

/** The question card that sits UNDER the progress bar on a writing card.
 *
 *  ONE CARD ON SCREEN AT A TIME, on the oldest thing being written. Two
 *  companies sent together are two writing cards, and two copies of the same
 *  question stacked down the page would read as a bug — and answering one
 *  would silently answer the other. */
function askCardHtml(a) {
  if ((writingQueue()[0] || {}).id !== a.id) return "";
  if (!nextAsk(a)) return "";           // nothing left to ask: draw nothing
  return `<div class="askbox" data-askhost="${escapeHtml(a.id)}">${askInnerHtml(a)}</div>`;
}

/* Delegated on the document, once, because the card it belongs to is rebuilt
   by every repaint of the pane — a listener bound to the node would be lost
   with it, and re-binding at each render site is how the other half of this
   file grew its wiring functions. */
document.addEventListener("click", (e) => {
  const host = e.target.closest?.(".askbox[data-askhost]");
  if (!host) return;
  const a = (ME.adaptations || []).find((x) => x.id === host.dataset.askhost);
  if (!a) return;
  const chip = e.target.closest("[data-askv]");
  const skip = e.target.closest(".askbox-skip");
  if (!chip && !skip) return;
  /* THE CARD CAN OUTLIVE THE QUESTION. Settings can answer the same two fields,
     and a sync from another tab lands straight on ME — either way the buttons
     on screen may be asking something already answered. Repaint rather than
     dereference a null question. */
  const q = nextAsk(a);
  if (!q) { host.innerHTML = askInnerHtml(a); return; }
  answerAsk(a, q.id, chip ? chip.dataset.askv : "");
  host.innerHTML = askInnerHtml(a);
});

document.addEventListener("submit", (e) => {
  const host = e.target.closest?.(".askbox[data-askhost]");
  if (!host || !e.target.matches("[data-askform]")) return;
  e.preventDefault();
  const a = (ME.adaptations || []).find((x) => x.id === host.dataset.askhost);
  if (!a) return;
  const q = nextAsk(a);                       // see the click handler above
  if (q) answerAsk(a, q.id, host.querySelector(".askbox-input").value.trim());
  host.innerHTML = askInnerHtml(a);
});

// Half a sentence is worth keeping; see ASK_DRAFT.
document.addEventListener("input", (e) => {
  if (e.target.classList?.contains("askbox-input")) ASK_DRAFT = e.target.value;
});

/** Companies that do NOT already have a script from this source video. */
function brandsWithout(item) {
  const recs = libScripts(item);
  /* A video the worker refused as too long (noteKind "length"; pipeline/video_limits.py) is too
     long for every brand, so offering it again would only queue the same refusal. */
  if (recs.some((a) => a.noteKind === "length")) return [];
  const taken = new Set(recs.filter((a) => a.status !== "error").map((a) => a.brandId));
  return ME.brands.filter((b) => !taken.has(b.id) && (b.name || "").trim());
}

/** Queue the same saved video for more companies, from wherever it's shown.
    This is the whole point of the library holding one entry per video: a
    source worth remaking is usually worth remaking for more than one client,
    and re-pasting the link to do it was busywork.

    This is the ONLY cap check queueAdaptation() itself doesn't make — the
    composer submit handler enforces SCRIPT_CAP on its own two paths (2374,
    2423), but both entry points here (the Library's + Brand chips and
    ad-brandify) called straight into queueAdaptation with nothing stopping
    them, which could push an account past 50 from the browser. Refuse the
    whole call rather than partially queueing some of `brandIds`, matching the
    composer's own "not enough room for all of them" refusal at 2427-2431 —
    that one doesn't trim either.

    Returns what it queued and what it skipped so the caller can re-enable
    whatever UI it disabled and choose its own message — this function has no
    view of what that control is. */
async function alsoWriteFor(item, brandIds, afterRender) {
  const room = scriptRoom();
  if (room <= 0) {
    say(quotaWallText(), "bad");
    return { queued: [], skipped: [] };
  }
  if (brandIds.length > room) {
    say(`That's ${brandIds.length} scripts and you have ${room} left of ${scriptGrant()}. `
      + `Untick ${brandIds.length - room} to send it.`, "bad");
    return { queued: [], skipped: [] };
  }
  if (!await reviewGenerationConsent(item.url,brandIds.map(id=>brandById(id)?.name).filter(Boolean))) return {queued:[],skipped:[]};
  const queued = [], skipped = [];
  for (const id of brandIds) {
    const co = brandById(id);
    if (!co) continue;
    (queueAdaptation(item, co, true).ok ? queued : skipped).push(co.name || "that company");
  }
  if (!queued.length) return { queued, skipped };
  await save({ now: true });
  kickLiveSync?.();
  renderSide();
  if (afterRender) afterRender();
  return { queued, skipped };
}

/** The one place a saved video becomes a queued script. Caller saves. */
/** `co` may be null: a creator with no company yet still gets the video read
    and its own script handed back. The worker treats a missing brandId as a
    finished job rather than an error, and stops before the rewrite. */
let GENERATION_REVIEW = false;
async function reviewGenerationConsent(url, brandNames) {
  if (GENERATION_REVIEW) return false;
  GENERATION_REVIEW = true;
  const ownerId = SB_UID;
  const focus = document.activeElement;
  const dialog = document.createElement("dialog");
  dialog.className = "generation-consent";
  dialog.setAttribute("aria-labelledby","generation-consent-title");
  dialog.innerHTML = `<form method="dialog"><h2 id="generation-consent-title">Review generation</h2>
    <p data-source></p><p data-brands></p><label><input type="checkbox" required> <span data-consent></span></label>
    <p>Queueing saves your request. The worker checks allowance and source availability before processing.</p>
    <div class="generation-consent-actions"><button class="ghost" type="button" data-cancel>Cancel</button><button class="btn" value="generate" disabled>Queue script</button></div></form>`;
  dialog.querySelector("[data-source]").textContent = url;
  dialog.querySelector("[data-brands]").textContent = brandNames.length ? "For: " + brandNames.join(", ") : "Original script • no brand";
  dialog.querySelector("[data-consent]").textContent = LynxrProduct.generationConsentText;
  dialog.querySelector("input").addEventListener("change",event=>{dialog.querySelector("button[value=generate]").disabled=!event.target.checked;});
  dialog.querySelector("[data-cancel]").addEventListener("click",()=>dialog.close("cancel"));
  document.body.append(dialog);
  try {
    return await new Promise(resolve=>{
      dialog.addEventListener("close",()=>resolve(dialog.returnValue==="generate" && ownerId===SB_UID && loadSession()?.user?.id===ownerId),{once:true});
      dialog.showModal();
      dialog.querySelector("[data-cancel]").focus();
    });
  } finally {dialog.remove();GENERATION_REVIEW=false;if(focus?.isConnected)focus.focus();}
}
function queueAdaptation(item, co, consent) {
  try {
    const queued = LynxrProduct.queueCreatorGeneration(ME,{id:newId(),url:item.url,brandId:co ? co.id : null,libraryId:item.id,title:realTitle(item.title),consent},new Date().toISOString());
    if (!queued.created) return {ok:false,id:queued.id,reason:"That source already has a script or is being processed for this brand."};
    ME = queued.data;
    return {ok:true,id:queued.id};
  } catch(error) {return {ok:false,id:null,reason:error.message || "Couldn’t queue this source. Your input is retained."};}
}

/** "Add to my library" — copies one format off a Lynx brief into the
    creator's own library as a normal, editable script. Never queues work:
    the script text already exists (agencySendDoc/briefSendDoc wrote it), so
    this only ever writes to the creator's own lynxr_creators row — nothing
    here touches the roster or delivery tables. */
function addAgencyFormat(doc, f, briefId) {
  // A format Lynx wrote from scratch has no video, and a library entry is one per video: never added (its card offers
  // no button; this guards "Add all" and anything else that calls in).
  if (f?.from_scratch) return { ok: false, reason: "scratch" };
  // 1. Dedupe first — this can be pressed again after a reload.
  const already = [...(ME.adaptations || []), ...(ME.trash || [])]
    .find((a) => a.fromAgency?.formatId === f.id);
  if (already) return { ok: false, reason: "already", id: already.id };

  // 2. Find-or-create the brand named after the client (A4): an agency brief
  // is for a company, and the creator app is one folder per company.
  const key = String(doc.client?.name || "").trim().toLowerCase();
  let b = key && ME.brands.find((x) => (x.name || "").trim().toLowerCase() === key);
  if (!b) {
    b = { id: newId(), name: doc.client?.name || "", site: "", description: doc.client?.sells || "",
          objective: "", niche: "", code: trackCode(doc.client?.name || "") };
    ME.brands.push(b);
  }

  const { item } = ensureLibraryItem(f.source_url, { title: f.title || "" });

  const id = newId();
  ME.adaptations.unshift({
    id, libraryId: item.id, sourceUrl: f.source_url,
    brandId: b.id, brandName: b.name, title: f.title,
    // status:"done" with a populated adaptation is what keeps the worker away
    // from this record — wants_work() (pipeline/process_adaptations.py:1085)
    // only ever claims queued/running/error, so charge_scripts() is never
    // called for it, on any tier (decision 6). `source` (below) carries ONLY the
    // brief's clip and cover, so the copy plays in the library as it did on the
    // brief: hasTags() reads source.tags and hasSourceScript() reads
    // source.script/shots, so neither counts it as a tagged or transcribed video.
    status: "done", addedAt: new Date().toISOString(), code: trackCode(b.name || ""),
    // note_images point at brief files, readable only while the brief is delivered: a library copy keeps each note's
    // words and leaves its images behind (plan agency-note-images-and-scratch-formats).
    adaptation: { hook: f.hook, delivery: f.delivery, cta: "", caption: f.caption,
      beats: (Array.isArray(f.beats) ? f.beats : []).map((x) => {
        if (!x || typeof x !== "object") return x;
        const { note_images: _imgs, ...bt } = x;
        return bt;
      }) },
    ...(lynxClipOf(f) ? { source: { clip: lynxClipOf(f), cover: lynxCoverOf(f) } } : {}),
    fromAgency: {
      briefId, campaignId: doc.campaign_id, formatId: f.id, client: doc.client?.name || "", at: new Date().toISOString(),
    },
  });

  save({ now: true });
  renderSide();
  renderPane();
  return { ok: true, id, brandId: b.id, brandName: b.name };
}

// Status at last paint, so a script that finishes while the page is open
// announces itself instead of quietly swapping a chip.
const SEEN = new Map();
const FLASH = new Set();

/* IS THE CREATOR TYPING RIGHT NOW?

   Three separate places guarded a repaint with an inline
   /^(INPUT|TEXTAREA|SELECT)$/ test on document.activeElement. Script lines are
   edited IN PLACE now — contenteditable spans, which are none of those three
   tags — so every one of those guards would have read "not typing" and let the
   2.5s poll rebuild the card out from under a half-typed line. One definition,
   so the next editable thing cannot miss a guard. */
function isTyping() {
  const el = document.activeElement;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
}

/* IS THERE AN EDIT THE CREATOR HAS NOT FINISHED WITH?

   Only while the caret is in a field. A script line used to wait for its tick, so a changed, unticked line had to block
   repaints as well; lines save themselves now (AUTOSAVE, near save()) and every keystroke is already in ME, so a repaint
   once the caret has gone redraws exactly what was typed. */
function editInFlight() {
  return isTyping();   // AUTOSAVE (2026-11-02): no line waits for a tick any more; every keystroke is already in ME
}

/** THE SECOND A BEAT STARTS, off the `t` string the model already writes.
 *  NOTHING NEW IS FETCHED, QUEUED OR STORED — this value has been on every
 *  beat since the adaptation shipped; the UI simply never read it.
 *
 *  MEASURED, 2026-08-24, across all 27 live scripts / 225 beats in the
 *  production backup: 223 are "0-4.4s" (start-end) and 2 are a bare "23s" /
 *  "91s", both the LAST beat of their script. Starts never go backwards in any
 *  script, which is what makes the start-based lookup in refIndexAt correct
 *  even for the one row whose ENDS overlap ("27-33s" then "30-33s").
 *
 *  FAILS SOFT, DELIBERATELY. Anything else returns null, the beat gets no
 *  data-t, and it simply never lights up — a beat that never highlights is
 *  honest, a beat that highlights at the wrong moment is a lie about the
 *  video the creator is watching. */
function beatStart(t) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?:-\s*\d+(?:\.\d+)?\s*)?s\s*$/.exec(String(t ?? ""));
  return m ? Number(m[1]) : null;
}

function beatRow(bt, carry, silent, adid, idx, tail = "", opts = {}) {
  let say = (bt.say || "").trim();
  let doIt = (bt.do || "").trim();
  let show = (bt.show || "").trim();
  // Collapsing repeats keeps a spoken script readable — the words are the
  // point and an unchanged shot is still running. A silent video is the
  // opposite: DO and SHOW *are* the script, and blanking them would drop the
  // beat entirely, so every beat is printed in full and nothing is dimmed.
  /* REPEATED DO LINES ARE SHOWN (owner, 2026-09-16: "show the repeated do lines too and make them
     editable"). A blanked repeat had no line to click, so that beat's action could not be edited
     in place. Only SHOW still collapses, and spoken scripts do not print SHOW anyway. */
  if (carry && !silent) {
    const wasDo = doIt, wasShow = show;
    if (show && show === carry.show) show = "";
    carry.do = wasDo || carry.do;
    carry.show = wasShow || carry.show;
  }
  /* Each row carries its TYPE as a class. SAY, DO and SHOW are three different
     instructions — words to speak, an action to perform, literal text to put on
     screen — and they were rendering identically in silent scripts, where `dim`
     is false for both DO and SHOW. A wall of same-weight text with a 9.5px
     label as the only distinction is unreadable at a glance, and these are read
     while filming. */
  /* EDITABLE IN PLACE. The value span IS the input — contenteditable rather
     than a textarea swapped in on click, because a textarea has its own box
     model and the line would jump the moment it was touched. That jump is the
     whole complaint about the old editor ("expands it too much"), so the
     resting and editing states here are the SAME element at the same size.
     `plaintext-only` keeps pasted markup out; wireInlineEdit adds a paste
     fallback for engines that ignore it. Absent adid (a preview, the
     teleprompter) the span renders read-only exactly as before. */
  const row = (label, v, dim) => {
    if (!v) return "";
    const f = label.toLowerCase();
    const edit = adid === undefined ? "" :
      ` contenteditable="plaintext-only" role="textbox" tabindex="0" spellcheck="false"` +
      ` data-edit="beat" data-adid="${escapeHtml(adid)}" data-beat="${idx}" data-field="${f}"`;
    return `<span class="bp-lbl bp-lbl-${f}">${label}</span>` +
      `<span class="bp-val bp-${f}${dim ? " bp-dim" : ""}"${edit}>${escapeHtml(v)}</span>`;
  };
  // No timing column. These are recreation beats, not a cut list — the order
  // is the instruction, and "0-4s" invited people to match a stopwatch to a
  // video they are deliberately not copying shot for shot. The `t` values are
  // still stored. (The agency blueprints still show theirs: they annotate a
  // specific existing video, where the timestamp is the point. Hence the
  // scoped .bp-notime class rather than editing the shared .bp-beat grid.)
  // SPOKEN scripts are SAY and DO only. SHOW was a third line to read on every
  // beat when the words are the thing you came for, and it mostly restated the
  // hook as an on-screen caption. It is still extracted and stored — nothing
  // downstream loses it — it just isn't in the way.
  //
  // SILENT scripts keep it, because there it IS the script: `say` is empty by
  // design on every beat, and dropping SHOW would leave a shot list with the
  // actual content missing.
  // opts.show: a format Lynx wrote from scratch prints its SHOW lines on a spoken script too (lynxFormatCardHtml).
  const rows = [row("SAY", say), row("DO", doIt, !silent),
                silent || opts.show ? row("SHOW", show, false) : ""].filter(Boolean);
  if (!rows.length) return "";
  /* data-t IS THE MAPPING THE OWNER ASKED FOR — "it should match up the
     equivilent of the original video". wireAdaptationCards reads it off the
     RENDERED <li>s rather than off ad.beats, so a beat that renders no row at
     all (every line blank, or every line carried over from the beat before)
     cannot slide the whole list out of step with the playhead. Absent when
     beatStart() could not parse `t`; see beatStart. */
  const st = beatStart(bt.t);
  return `<li class="bp-beat"${st === null ? "" : ` data-t="${st}"`}>${rows.join("")}${lynxBeatNoteHtml(bt.note, idx, opts.images)}${tail}</li>`;
}

function scriptText(a) {
  const ad = a.adaptation || {};
  const quiet = ad.delivery === "silent"
    || (Array.isArray(ad.beats) && ad.beats.length && ad.beats.every((b) => !(b.say || "").trim()));
  const lines = [`${a.brandName || "Script"} — from ${a.sourceUrl || ""}`, ""];
  if (quiet) lines.push("NO VOICEOVER — shot by shot, the SHOW lines go on screen.", "");
  if (ad.hook) lines.push(`${quiet ? "OPENING CARD" : "HOOK"}: "${ad.hook}"`, "");
  for (const b of ad.beats || []) {
    if (b.say) lines.push(`  SAY:  ${b.say}`);
    if (b.do) lines.push(`  DO:   ${b.do}`);
    if (quiet && b.show) lines.push(`  SHOW: ${b.show}`);   // matches the card: silent only
  }
  if (ad.cta) lines.push("", `${quiet ? "FINAL CARD" : "CTA"}: ${ad.cta}`);
  if (ad.caption) lines.push("", `CAPTION: ${ad.caption}`);
  return lines.join("\n");
}

/** THE PANEL ITSELF — the original's sections, rendered beside/under the
 *  script inside the same card. Returns "" when there is nothing to show
 *  (refSplitHtml then leaves the script exactly as it was).
 *  `data-refid`, never `data-adid`: wireAdaptationCards enrols
 *  `details.bp-item[data-adid]` in the one-script-open-at-a-time rule, and
 *  this panel must open ALONGSIDE the script, not instead of it — the same
 *  decision `.lib-orig` records for its `data-oid`.
 *  `class="bp-item ref-panel"` on purpose: it inherits the caret rotation,
 *  the bp-open/bp-close reveal and wireDisclosureMotion's close animation
 *  for free — no new motion is introduced.
 *  `open` is always emitted; openDisclosures/restoreDisclosures (below)
 *  preserve whatever the creator does to it across a repaint. */
/** THE PLAYER, OR AN HONEST WAY TO WATCH IT ANYWAY.
 *  THE "watch on <platform>" LINK IS THE NO-CLIP FALLBACK, AND ONLY THAT.
 *  Owner, 2026-08-24: "you can remove this", pointing at it under a working
 *  player — where the clip plays right here it was a second route to what the
 *  player already does. With NO clip it stays, because it is the only recovery
 *  this page can offer for the failures it cannot see: a private, deleted,
 *  age-gated or geo-blocked video is unreachable from a self-hosted copy just
 *  as it was from an embed, and the card would otherwise be a dead end.
 *  SELF-HOSTED, 2026-08-24: pipeline/process_adaptations.py downloads the
 *  source with yt-dlp already (fill_source) and now keeps a downscaled 480p
 *  copy of it in the public lynxr-clips bucket instead of throwing it away —
 *  see clips_bucket.sql's header for what "public" means here. One native
 *  <video> replaces the three per-platform iframes: it is inherently uniform
 *  (no platform chrome, no per-platform aspect class) and `timeupdate` gives
 *  the section highlight a real playhead, which a cross-origin frame never
 *  could (measured 2026-08-24: TikTok's undocumented embed bus posts one,
 *  Instagram's does not, and 24 of 32 live source URLs are Instagram). */
function refPlayHtml(a, key = a.id) {
  const clip = (a.source || {}).clip;
  const href = safeUrl(a.sourceUrl || "");
  if (!clip) {
    const plat = platformLabel(a.sourceUrl || "");
    // "Link" is platformLabel's fallback for rows saved before the paste gate
    // existed. Zero in live data, but "Watch it on Link" must never paint.
    const named = plat !== "Link";
    const watch = href ? `<a class="ref-watch" href="${escapeHtml(href)}"
      target="_blank" rel="noopener noreferrer"
      >${named ? `Watch it on ${escapeHtml(plat)}` : "Watch the original"} <span aria-hidden="true">↗</span></a>` : "";
    // No clip for this entry — it predates the backfill, the transcode
    // failed (a soft fail, never a lost script), or the source is a shape
    // fill_source never got media for. Say so plainly rather than drawing a
    // dead player; the card must not look broken.
    return href ? `<div class="ref-play ref-play-none">
      <p class="bp-hint">${named ? `This one can only be watched on ${escapeHtml(plat)}.`
        : "This one can only be watched where it came from."}</p>${watch}
    </div>` : "";
  }
  /* The record's own cover first — an agency brief's format has one and no library entry for
     coverUrl() to find. For a creator's own record this is the same image coverUrl() returns. */
  const cover = (a.source || {}).cover || coverUrl({ libraryId: a.libraryId, canon: canonUrl(a.sourceUrl || "") });
  /* LYNXR'S OWN CONTROLS, 2026-08-24. `controls` is gone: the browser's default
     chrome was the one part of this card that did not look like the app, and it
     looked different on every browser.
     THE STRUCTURE IS LOAD-BEARING, not decoration:
       .ref-dock   keeps the layout box. When .ref-media goes position: fixed as
                   the mini-player, this is the element that still occupies the
                   space, and it is the IntersectionObserver's target — observing
                   .ref-media itself would make it permanently "visible" the
                   instant it docked and flutter forever.
       .ref-media  the thing that floats. Video + bar, so the corner box gets
                   controls without a second implementation of them.
       .ref-bar    ONE bar with two states. Below the video normally; absolutely
                   positioned over its foot, with the scrubber/time/mute/full
                   dropped and Close added, in the mini state (see app.css).
     data-refvid stays on the <video> and only there — stopRefVideos,
     openDisclosures/restoreDisclosures and wireAdaptationCards all key on it. */
  return `<div class="ref-play">
    <div class="ref-dock">
      <div class="ref-media">
        <video class="ref-video" data-refvid="${escapeHtml(key)}"
          src="${escapeHtml(cdnUrl(safeUrl(clip)))}"
          ${cover ? `poster="${escapeHtml(cdnUrl(cover))}"` : ""}
          preload="metadata" playsinline
          aria-label="The original video"></video>
        <span class="ref-badge" aria-hidden="true"><svg viewBox="0 0 24 24"
          fill="currentColor"><path d="M9 6.5l9 5.5-9 5.5z"/></svg></span>
        <div class="ref-bar">
          <div class="ref-scrub">
            <div class="ref-rail" aria-hidden="true"><i class="ref-rail-fill"></i></div>
            <input class="ref-seek" type="range" min="0" max="100" step="0.01" value="0"
              disabled aria-label="Seek through the original"
              aria-valuetext="0:00 of unknown length">
          </div>
          <div class="ref-btns">
            <button type="button" class="ghost icon-only ref-btn ref-toggle"
              aria-label="Play the original" title="Play">
              <svg class="ico icon-play" viewBox="0 0 24 24" fill="currentColor"
                aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
              <svg class="ico icon-pause" viewBox="0 0 24 24" fill="currentColor"
                aria-hidden="true"><path d="M7 5h3.4v14H7zm6.6 0H17v14h-3.4z"/></svg>
              <svg class="ico icon-wait spin" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
                aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>
            </button>
            <span class="ref-time">0:00 / --:--</span>
            <button type="button" class="ghost icon-only ref-btn ref-mute"
              aria-label="Mute the original" title="Mute">
              <svg class="ico icon-loud" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
                aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zM17 9.5a3.5 3.5 0 0 1 0 5"/></svg>
              <svg class="ico icon-quiet" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
                aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zM17 10l4 4m0-4l-4 4"/></svg>
            </button>
            <button type="button" class="ghost icon-only ref-btn ref-full" hidden
              aria-label="Full screen" title="Full screen">
              <svg class="ico icon-in" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
                aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>
              <svg class="ico icon-out" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
                aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>
            </button>
            <button type="button" class="ghost icon-only ref-btn ref-close" hidden
              aria-label="Close the mini player" title="Close">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" aria-hidden="true"
                ><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

/** PAUSE EVERY OTHER PLAYER — one at a time, across the whole pane.
 *  Called on a new play, and whenever a card or the panel is collapsed —
 *  <details> hides its content with display:none and a <video> hidden that
 *  way KEEPS PLAYING AUDIO, exactly as an iframe did. No `innerHTML` rebuild
 *  and nothing to reconstruct: a native <video> just pauses in place. */
function stopRefVideos(root = document, except = null) {
  root.querySelectorAll("video.ref-video").forEach((v) => {
    if (v !== except && !v.paused) v.pause();
  });
}

/** THE LISTS THAT FOLLOW THE PLAYHEAD, relative to a .ref-split.
 *  .bp-notime is the lynxr script's <ol> and only that; .bp-orig is the
 *  video's own transcript and shot list, which dock beside the same player
 *  since 2026-09-15. Nothing else in either app carries either class — the
 *  agency blueprints share .bp-beats and must never light up or seek. */
const REF_TRACKS = ".ref-main ol.bp-beats:is(.bp-notime, .bp-orig)";

/** WHICH SECTION IS PLAYING. Sections are [t, next.t); the last one is
 *  open-ended. Anything before the first section's t is clamped to 0 —
 *  Every live script's first beat starts at 0.0s (measured, 27 of 27), so the
 *  clamp is defence in depth rather than a case that fires today. */
function refIndexAt(times, t) {
  if (!times || !times.length) return -1;
  let i = 0;
  while (i + 1 < times.length && times[i + 1] <= t) i++;
  return i;
}

let REF_HANDS_OFF = 0;
const HANDS_OFF_MS = 6000;

/** A PERSON JUST ASKED TO BE TAKEN SOMEWHERE — and `seeked` alone cannot say
 *  so. Three different things seek this element: a beat click (seekRefTo), a
 *  scrubber drag (wireRefControls' seekTo), and restoreDisclosures putting
 *  the playhead back on EVERY repaint with nobody touching anything. Only the
 *  first two are a request to move the page. Both already cleared the
 *  hands-off window to mean exactly this, so the clearing moves in here and
 *  records which video and when; the window is short because the `seeked` it
 *  is answering lands in the same breath. */
let REF_SEEK_ASKED = { id: null, at: 0 };
function refSeekAsked(vid) {
  REF_HANDS_OFF = 0;
  REF_SEEK_ASKED = { id: vid && vid.dataset ? vid.dataset.refvid : null, at: Date.now() };
}
function refSeekWasAsked(vid) {
  return !!vid && REF_SEEK_ASKED.id === vid.dataset.refvid
    && Date.now() - REF_SEEK_ASKED.at < 1500;
}

let HANDS_OFF_WIRED = false;
/** wheel / touchmove / pointerdown are the three gestures that are
 *  unambiguously a person, and none of them fires for a programmatic
 *  scrollTo — which is why this needs no is-it-me flag. pointerdown covers the
 *  scrollbar drag, which fires neither of the other two.
 *
 *  THE PLAYER IS EXEMPT. Dragging the <video>'s own scrubber is not "leave me
 *  alone", it is an explicit "take me there" — and suppressing follow for six
 *  seconds after a scrub is exactly when the creator most wants the matching
 *  beat brought into view. Shadow-DOM retargeting puts e.target on the
 *  <video> element itself for a control press, so one closest() covers it. */
function wireHandsOff() {
  if (HANDS_OFF_WIRED) return;
  HANDS_OFF_WIRED = true;
  const off = (e) => {
    const t = e.target;
    if (t && t.closest && t.closest(".ref-play")) return;
    REF_HANDS_OFF = Date.now() + HANDS_OFF_MS;
  };
  document.addEventListener("wheel", off, { passive: true, capture: true });
  document.addEventListener("touchmove", off, { passive: true, capture: true });
  document.addEventListener("pointerdown", off, true);
  /* TYPING IN A LINE IS HANDS-OFF TOO. Lines are edited in place, inside the
     very column that follow scrolls; without this, a video left playing moved
     the line out from under the caret on the next beat. Tab joins the
     navigation keys: focus moving through the script is someone reading it. */
  document.addEventListener("keydown", (e) => {
    if (/^(Arrow|Page|Home|End|Tab)/.test(e.key) || e.key === " "
        || (e.target && e.target.closest && e.target.closest("[data-edit]"))) off(e);
  }, true);
}

/** THE PLAYING BEAT STAYS IN VIEW — inside its own column, never by moving the
 *  page.
 *
 *  Owner, 2026-09-12: "For the scripts that are next to the video playback,
 *  make it cut off wherever the video box ends, and allow me to scroll within
 *  that section so that the script doesn't go super far down. As the video
 *  plays, it automatically scrolls down, so the user stays in the same
 *  position, but it still matches the video."
 *
 *  At >=1180px, with "The original" open and a playable clip, app.css caps
 *  .ref-main at the height of the panel beside it and makes it scroll (the
 *  `.ref-split:has(...) > .ref-main` rule). This scrolls THAT box and nothing
 *  else. The version before it scrolled the PAGE, on the theory that the
 *  sticky panel held the player still — but that panel pins to #pane-scroll,
 *  which never scrolls while .shell is uncapped, so the player rode up and off
 *  the screen with the script. Measured 2026-09-12 at 1440x900: 785px of page
 *  travel in 18s of playback, player included.
 *
 *  STEADY, NOT NUDGED. Every time the beat changes, the lit beat's top is put
 *  the same `lead` below the top of the column, so the line being read stays
 *  where the eye already is while the words move under it — "the user stays in
 *  the same position". The lead (72px, or a fifth of a short column) keeps the
 *  end of the previous beat in sight. The opening beats and the closing ones
 *  stop where the column runs out; that is just scrollTo clamping.
 *
 *  WHERE THE COLUMN IS NOT CAPPED — below 1180px, panel shut, no clip, or a
 *  script shorter than the video — there is nothing to scroll and this does
 *  nothing. The page is never the fallback. No .pane-head offset either: that
 *  header sits over the page, not over this box.
 *
 *  The 2026-08-28 guards stay exactly as they were: nothing inside the
 *  hands-off window, nothing for a card that is shut. */
function followScriptBeat(li) {
  if (Date.now() < REF_HANDS_OFF) return;
  /* NEVER FOR A CARD THAT IS SHUT. Every <video> in the pane carries
     preload="metadata", so `loadedmetadata` fires for the ones inside collapsed
     cards too — with no click and no playback — and a beat inside a closed
     <details> is a content-visibility: hidden subtree whose
     getBoundingClientRect() answers with a STALE rect, not zeros. Measured
     2026-08-28 at 1440px: a collapsed card sitting ~200px down the page
     reported its first beat at top 1053, and the scrollTo that followed clamped
     to the document maximum — the footer. Same guard, same reading, as
     seekRefTo() and restoreDisclosures': never act on something invisible. */
  if (li.closest("details:not([open])")) return;
  const col = li.closest(".ref-main");
  if (!col || !/(auto|scroll)/.test(getComputedStyle(col).overflowY)) return;
  const max = col.scrollHeight - col.clientHeight;
  if (max <= 1) return;
  const lead = Math.min(72, Math.round(col.clientHeight / 5));
  const to = Math.max(0, Math.min(max, Math.round(col.scrollTop
    + li.getBoundingClientRect().top - col.getBoundingClientRect().top - col.clientTop - lead)));
  if (Math.abs(to - col.scrollTop) < 2) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  col.scrollTo({ top: to, behavior: still ? "auto" : "smooth" });
}

function seekRefTo(vid, t) {
  if (!vid || !(t >= 0)) return;
  /* NOT INTO A PANEL THAT IS SHUT. <details> hides its content with
     display: none and a <video> hidden that way KEEPS PLAYING AUDIO — the same
     fact stopRefVideos exists for — so a beat click with "The original"
     collapsed started a clip nobody could see, and the only bar that could
     pause it was inside the very panel that was closed. Owner, 2026-08-24:
     "when i close it, dont allow the video the play". Same guard and the same
     reading as restoreDisclosures': never start one invisibly. */
  if (vid.closest("details:not([open])")) return;
  refSeekAsked(vid);                    // an explicit "take me there" re-arms follow
  /* SEEK ONLY — NEVER START PLAYBACK. Owner, 2026-08-25: "have the side video
     play when i press play so when i click on the script side it doesnt play
     automatically."

     This used to call play() on a paused video, so touching the script started
     the clip. That was already surprising; with lines now editable in place it
     would be untenable, because putting the caret in a line to fix a word
     would also start playing sound. Clicking a beat moves the playhead to that
     moment and leaves it exactly as it found it — the play button and tapping
     the frame are the only two things that start a video.

     A video already PLAYING keeps playing and simply jumps, which is what
     scrubbing means; nothing here pauses it either. */
  const go = () => {
    try { vid.currentTime = t; } catch { /* seek refused, leave it be */ }
  };
  /* currentTime before metadata is loaded is a no-op or a throw. preload
     ="metadata" usually has it by the time a card is readable, but a click one
     tick after open would otherwise land nowhere and look broken. */
  if (vid.readyState >= 1) go();
  else vid.addEventListener("loadedmetadata", go, { once: true });
}

/** THE CONTROL BAR'S BEHAVIOUR. One call per <video>, from the loop in
 *  wireAdaptationCards that already walks video.ref-video[data-refvid].
 *  wireAdaptationCards runs on every repaint and the <video> is a brand-new
 *  element each time, so every listener attached here dies with it — nothing
 *  here may attach to `document` or `window` permanently.
 *
 *  THE BUTTON NEVER DRIVES THE STATE, THE VIDEO DOES. Every visible state is
 *  written from the element's own play/pause/volumechange/waiting events, never
 *  from the click that caused them — because stopRefVideos() pauses this video
 *  from somewhere else entirely (another card starting), and a button that
 *  believed its own click would then be lying. */
function wireRefControls(vid) {
  const media = vid.closest(".ref-media");
  if (!media) return;
  const seek = media.querySelector(".ref-seek");
  const fill = media.querySelector(".ref-rail-fill");
  const time = media.querySelector(".ref-time");
  const toggle = media.querySelector(".ref-toggle");
  const mute = media.querySelector(".ref-mute");
  if (!seek || !fill || !time || !toggle || !mute) return;

  let dragging = false;
  let waitTimer = 0;

  const dur = () => (Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0);
  /* m:ss, via the same formatter the cards already use. lengthLabel returns ""
     at 0, and a scrubber at 0:00 must say 0:00, not nothing. */
  const clock = (s) => lengthLabel(s) || "0:00";

  /* THE ONE WRITER. Called from the element's own events; writes the painted
     fill, the readout, and (conditionally) the range's value. */
  const sync = () => {
    const d = dur();
    media.classList.toggle("is-idle", !d);
    seek.disabled = !d;
    if (d && Number(seek.max) !== d) seek.max = String(d);
    const t = Math.min(vid.currentTime || 0, d || 0);
    /* WIDTH VIA CSSOM. A style="…" attribute is silently discarded under
       style-src 'self' and this is exactly the shape that once shipped bar
       charts that painted as nothing. Never write the attribute. */
    fill.style.width = d ? `${(t / d) * 100}%` : "0%";
    const label = `${clock(t)} / ${d ? clock(d) : "--:--"}`;
    /* Guarded, the same way paintEta guards its own textContent write. */
    if (time.textContent !== label) time.textContent = label;
    media.classList.toggle("has-played", (vid.currentTime || 0) > 0 || !vid.paused);
    /* THE ARIA VALUE FOLLOWS THE USER WHILE THE USER HOLDS THE CONTROL, AND
       FOLLOWS THE VIDEO OTHERWISE. Writing seek.value four times a second while
       the slider has focus makes a screen reader re-announce the position four
       times a second; freezing it while focused costs nothing, because the
       painted fill above is a separate element and still glides, and every
       keyboard seek below computes from vid.currentTime rather than from
       seek.value. One catch-up sync runs on blur. */
    if (dragging || document.activeElement === seek) return;
    if (d) seek.value = String(t);
    const vt = d ? `${clock(t)} of ${clock(d)}` : "0:00 of unknown length";
    if (seek.getAttribute("aria-valuetext") !== vt) seek.setAttribute("aria-valuetext", vt);
  };

  const paint = () => {
    media.classList.toggle("is-playing", !vid.paused && !vid.ended);
    toggle.setAttribute("aria-label", vid.paused ? "Play the original" : "Pause the original");
    toggle.title = vid.paused ? "Play" : "Pause";
    media.classList.toggle("is-muted", vid.muted);
    mute.setAttribute("aria-label", vid.muted ? "Unmute the original" : "Mute the original");
    mute.title = vid.muted ? "Unmute" : "Mute";
  };

  /* A SEEK FROM THE CREATOR IS AN EXPLICIT "TAKE ME THERE", so it clears the
     hands-off window exactly as seekRefTo does — this is when the creator most
     wants the matching beat scrolled into view. It deliberately does NOT call
     seekRefTo: that function also starts playback, and dragging a scrubber on a
     paused video must leave it paused. */
  const seekTo = (t) => {
    const d = dur();
    if (!d) return;
    refSeekAsked(vid);
    try { vid.currentTime = Math.max(0, Math.min(t, d)); } catch { /* refused */ }
  };

  vid.addEventListener("loadedmetadata", sync);
  vid.addEventListener("durationchange", sync);
  vid.addEventListener("timeupdate", sync);
  vid.addEventListener("seeked", sync);
  vid.addEventListener("ended", () => { paint(); sync(); });
  vid.addEventListener("play", () => { paint(); sync(); });
  vid.addEventListener("pause", () => { paint(); sync(); });
  vid.addEventListener("volumechange", paint);

  /* BUFFERING, DEBOUNCED. `waiting` fires on any momentary stall, including
     ones that resolve inside a frame, so swapping the icon on it directly
     flickers. 300ms is long enough that only a real stall shows. */
  const clearWait = () => {
    clearTimeout(waitTimer); waitTimer = 0;
    media.classList.remove("is-waiting");
  };
  vid.addEventListener("waiting", () => {
    clearTimeout(waitTimer);
    waitTimer = setTimeout(() => media.classList.add("is-waiting"), 300);
  });
  ["playing", "canplay", "seeked", "pause", "error"].forEach((e) =>
    vid.addEventListener(e, clearWait));

  toggle.addEventListener("click", () => {
    if (vid.paused) {
      /* Owner, 2026-09-13: a person pressing play is asking to be followed
         again, same as a beat click or a scrubber drag — so this clears
         hands-off exactly as refSeekAsked() does, rather than leaving the
         column to wait out the rest of a stale 6s window. Only here, on the
         gesture itself: NOT on the video's own `play` event, which also
         fires when restoreDisclosures() resumes a clip after a repaint, and
         a programmatic resume must never override someone who is reading
         ahead. */
      REF_HANDS_OFF = 0;
      vid.play().catch(() => { /* autoplay policy said no */ });
    } else vid.pause();
  });
  mute.addEventListener("click", () => { vid.muted = !vid.muted; });

  /* TAP THE FRAME TO PLAY OR PAUSE. With `controls` gone the <video> does
     nothing on its own. .ref-play is exempt from wireHandsOff, so this never
     arms the hands-off window; and wireAdaptationCards' beat-click delegation
     already ignores anything inside .ref-play, so it cannot also seek. */
  vid.addEventListener("click", () => {
    if (vid.paused) {
      REF_HANDS_OFF = 0;   // starting playback clears hands-off — see the toggle's click handler above
      vid.play().catch(() => {});
    } else vid.pause();
  });

  seek.addEventListener("pointerdown", () => {
    dragging = true;
    window.addEventListener("pointerup", () => { dragging = false; sync(); },
      { once: true, capture: true });
  });
  seek.addEventListener("input", () => seekTo(Number(seek.value)));
  seek.addEventListener("change", () => { dragging = false; sync(); });
  seek.addEventListener("blur", sync);
  /* ARROWS SEEK FIVE SECONDS, PAGE KEYS TEN — the step people expect from a
     media scrubber. The native step is 0.01s so that a pointer drag is smooth,
     which would make one arrow press move the playhead by a hundredth of a
     second. Home/End are left native: they land on 0 and on the duration, which
     is already right, and `input` fires so the seek happens anyway. */
  seek.addEventListener("keydown", (e) => {
    const step = /^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/.test(e.key) ? 5
      : /^(PageUp|PageDown)$/.test(e.key) ? 10 : 0;
    if (!step || !dur()) return;
    const back = e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "PageDown";
    e.preventDefault();
    seekTo((vid.currentTime || 0) + (back ? -step : step));
    seek.value = String(vid.currentTime || 0);
    seek.setAttribute("aria-valuetext", `${clock(vid.currentTime || 0)} of ${clock(dur())}`);
  });

  /* ONE MINI AT A TIME. Playing a second card's clip claims the corner and
     evicts the first — stopRefVideos(document, vid) has already paused it, and
     leaving a paused ghost floating over the script while a different video
     plays in its card is exactly the clutter this avoids. */
  vid.addEventListener("play", () => {
    REF_MINI_ID = vid.dataset.refvid;
    document.querySelectorAll(".ref-play.is-mini").forEach((p) => {
      if (!p.contains(vid)) p.classList.remove("is-mini");
    });
  });
  /* Pausing does NOT release the corner — the box must not vanish from under
     the finger that just pressed pause, and resuming from the corner is the
     point. Finishing does: there is nothing left to watch. */
  vid.addEventListener("ended", () => {
    if (REF_MINI_ID === vid.dataset.refvid) REF_MINI_ID = null;
    undockRefMini(media.closest(".ref-play") || document);
  });
  const close = media.querySelector(".ref-close");
  if (close) close.addEventListener("click", () => {
    /* CLOSE MEANS STOP WATCHING. Pausing is the only reading that cannot leave
       audio coming out of a box the creator just dismissed. It does not come
       back on the next scroll; it comes back when play is pressed again. */
    vid.pause();
    REF_MINI_ID = null;
    undockRefMini(media.closest(".ref-play") || document);
  });
  /* IN THE CORNER, A TAP ON THE FRAME TAKES YOU BACK TO THE CARD instead of
     toggling playback — the play button is right there and is unambiguous, and
     "tap the mini to expand it" is the idiom everyone already has. Guarded
     first, so it wins over the play/pause click handler above. */
  vid.addEventListener("click", (e) => {
    const play = media.closest(".ref-play");
    if (!play || !play.classList.contains("is-mini")) return;
    e.stopImmediatePropagation();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    play.querySelector(".ref-dock")
      .scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  }, true);

  /* DRAG THE CORNER BOX, AND LET GO INTO A CORNER. Free while the finger is
     down, snapped to the nearest corner on release — the iPhone picture-in-
     picture gesture, which is the one every creator already has.
     ONLY IN THE MINI STATE, and the guard is read per gesture rather than
     captured: this is the same element that is the panel's full-size player at
     another scroll position, and dragging THAT around would be nonsense.
     app.css's touch-action: none is what keeps the page from taking the
     gesture; see the note on the rule. */
  let drag = null;
  media.addEventListener("pointerdown", (e) => {
    const play = media.closest(".ref-play");
    if (!play || !play.classList.contains("is-mini")) return;
    if (e.target.closest("button")) return;                    // play and × stay buttons
    if (e.pointerType === "mouse" && e.button !== 0) return;
    /* The offsets are DERIVED from the parked corner, not read back off the
       element: the box is always at a corner when a drag starts, and deriving
       them cannot drift from a resize that re-parked it since. */
    const span = refMiniSpan(media);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, span,
             dx: REF_MINI_CORNER.x === "left" ? -span.x : 0,
             dy: REF_MINI_CORNER.y === "top" ? -span.y : 0 };
    media.setPointerCapture(e.pointerId);
  });
  media.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const mx = e.clientX - drag.x, my = e.clientY - drag.y;
    if (!drag.moved) {
      /* 6px of slop, so a tap that wobbles is still a tap — tap-to-expand and
         tap-to-pause both live on this same surface. */
      if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
      drag.moved = true;
      media.classList.remove("is-snapping");     // a new grab cancels the old snap
      media.classList.add("is-dragging");
    }
    /* Clamped to the travel measured at pointerdown, so the box stays whole and
       on screen for the whole drag — which is also what keeps the corner it
       lands in unambiguous. */
    paintRefMini(media, Math.max(-drag.span.x, Math.min(0, drag.dx + mx)),
                        Math.max(-drag.span.y, Math.min(0, drag.dy + my)));
  });
  const dropRefMini = () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    media.classList.remove("is-dragging");
    if (!moved) return;                          // it was a tap; leave it alone
    /* THE CORNER IS DECIDED BY THE BOX'S CENTRE, not by the finger — the finger
       can be anywhere on a 112px box, and what the eye judges is where the box
       itself came to rest. */
    const r = media.getBoundingClientRect();
    REF_MINI_CORNER = {
      x: r.left + r.width / 2 < document.documentElement.clientWidth / 2 ? "left" : "right",
      y: r.top + r.height / 2 < document.documentElement.clientHeight / 2 ? "top" : "bottom",
    };
    /* .is-snapping carries the transition and nothing else does. Taken off on a
       timer rather than on transitionend, because a drop that lands in the
       corner it started from changes no value and fires no transitionend. */
    media.classList.add("is-snapping");
    parkRefMini(media);
    setTimeout(() => media.classList.remove("is-snapping"), 300);
    /* Swallow the click this gesture is about to fire. The timer clears it for
       the case where the drag ended off the box and no click ever comes. */
    REF_MINI_DRAGGED = true;
    setTimeout(() => { REF_MINI_DRAGGED = false; }, 0);
  };
  media.addEventListener("pointerup", dropRefMini);
  media.addEventListener("pointercancel", dropRefMini);
  /* CAPTURE, ON THE WRAPPER, so it lands before the frame's own capture-phase
     tap-to-expand (an ancestor's capture listener runs first) and before the
     bubbling play/pause. */
  media.addEventListener("click", (e) => {
    if (!REF_MINI_DRAGGED) return;
    REF_MINI_DRAGGED = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);

  /* FULLSCREEN, AND ONLY WHERE IT EXISTS. The button ships hidden and is only
     revealed when a route is actually available — a dead control is worse than
     no control.
     THE WRAPPER GOES FULLSCREEN, NOT THE <video>, so this bar goes with it;
     fullscreening the element itself would produce a video with no controls at
     all, since `controls` is gone.
     iPHONE HAS NO ELEMENT FULLSCREEN AT ALL — Safari on iPhone exposes no
     Fullscreen API for elements, only HTMLVideoElement.webkitEnterFullscreen(),
     which hands over to the system player with its own native controls. That is
     the platform-native behaviour every iPhone user expects, and it is the
     honest fallback rather than a broken button. It needs metadata first. */
  const full = media.querySelector(".ref-full");
  const docFS = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const elFS = !!(media.requestFullscreen || media.webkitRequestFullscreen)
    && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const vidFS = typeof vid.webkitEnterFullscreen === "function";
  if (full && (elFS || vidFS)) {
    full.hidden = false;
    full.addEventListener("click", () => {
      if (docFS() === media) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        return;
      }
      if (elFS) {
        (media.requestFullscreen || media.webkitRequestFullscreen).call(media)
          .catch(() => { /* refused; the panel player still works */ });
      } else if (vid.readyState >= 1) {
        vid.webkitEnterFullscreen();
      }
    });
    const fsPaint = () => {
      const on = docFS() === media;
      media.classList.toggle("is-full", on);
      full.setAttribute("aria-label", on ? "Exit full screen" : "Full screen");
      full.title = on ? "Exit full screen" : "Full screen";
    };
    document.addEventListener("fullscreenchange", fsPaint);
    document.addEventListener("webkitfullscreenchange", fsPaint);
    /* Those two DO hang off `document`, so they must be removed when this
       element dies — wireAdaptationCards runs again on every repaint and would
       otherwise stack one pair per repaint forever. `pagehide` is not enough;
       the element's own removal is the signal, so watch for it. */
    media.addEventListener("ref-teardown", () => {
      document.removeEventListener("fullscreenchange", fsPaint);
      document.removeEventListener("webkitfullscreenchange", fsPaint);
    });
  }

  paint();
  sync();
}

/** WHICH VIDEO MAY FLOAT — at most one, ever. Module-level so it survives a
 *  repaint: renderPane() rebuilds every node, and a clip that was floating and
 *  is restored playing must dock again on the fresh observer's first callback.
 *  It is the adaptation id from data-refvid, never a node — the node it names
 *  is detached within milliseconds of any repaint. */
let REF_MINI_ID = null;
let REF_MINI_IO = null;

function undockRefMini(root = document) {
  /*  ROOT ITSELF COUNTS. `is-mini` lives ON the .ref-play element, and
      querySelectorAll only searches DESCENDANTS — so the two call sites that
      hand this the .ref-play element (the `ended` and close-button handlers,
      which reach it via media.closest(".ref-play")) would search inside the
      very node carrying the class and find nothing. Measured live: the × paused
      the video and cleared REF_MINI_ID, but the corner box stayed frozen on
      screen. The card-collapse call sites pass a <details> ancestor and were
      never affected, which is why this only ever showed on dismiss and on a
      clip running to its end. */
  if (root.matches && root.matches(".ref-play.is-mini")) root.classList.remove("is-mini");
  root.querySelectorAll(".ref-play.is-mini").forEach((p) => p.classList.remove("is-mini"));
}

/** WHERE THE CORNER BOX IS PARKED — a CORNER, never a pixel pair. Module-level
 *  for the same reason REF_MINI_ID is: renderPane() rebuilds the node, and the
 *  box has to come back where the creator left it rather than at the factory
 *  corner. Storing the corner rather than the offsets is what makes a rotation
 *  or a window resize land somewhere sensible — the offsets are re-measured
 *  from the viewport as it is every time it parks. */
let REF_MINI_CORNER = { x: "right", y: "bottom" };
/** True for exactly one click: the one a finished drag is about to fire on
 *  whatever sat under the finger — the frame's play/pause, or tap-to-expand. */
let REF_MINI_DRAGGED = false;
/** The right/bottom inset in app.css's .ref-play.is-mini .ref-media rule. The
 *  two are written from each other; change them together or not at all. */
const REF_MINI_EDGE = 12;

/** HOW FAR THE BOX CAN TRAVEL from its bottom-right home, measured now rather
 *  than assumed — .ref-media is 112px wide by CSS and 16/9 of that tall, and
 *  neither number belongs in here. Both spans are >= 0; the offsets applied are
 *  their negatives, because the home corner IS the origin. */
function refMiniSpan(media) {
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  return { x: Math.max(0, vw - media.offsetWidth - REF_MINI_EDGE * 2),
           y: Math.max(0, vh - media.offsetHeight - REF_MINI_EDGE * 2) };
}
function paintRefMini(media, dx, dy) {
  /* Custom properties through CSSOM, never a style attribute — style-src is
     'self' with no 'unsafe-inline', and an inline style="" is discarded
     silently. app.css reads these two into `translate`. */
  media.style.setProperty("--ref-mini-dx", `${Math.round(dx)}px`);
  media.style.setProperty("--ref-mini-dy", `${Math.round(dy)}px`);
}
/** Put it in the corner it belongs to, for the viewport as it is right now. */
function parkRefMini(media) {
  if (!media) return;
  const span = refMiniSpan(media);
  paintRefMini(media, REF_MINI_CORNER.x === "left" ? -span.x : 0,
                      REF_MINI_CORNER.y === "top" ? -span.y : 0);
}
/*  A ROTATION MUST NOT LEAVE IT HALF OFF THE SCREEN. One listener for the whole
    module, attached once at load and holding no node — it asks the document for
    whatever is floating at the moment it fires, so it can never pin a detached
    element from a repaint ago. */
window.addEventListener("resize", () => {
  parkRefMini(document.querySelector(".ref-play.is-mini .ref-media"));
});

/** THE FLOATING CORNER PLAYER, BELOW 1180px ONLY.
 *
 *  IT OBSERVES .ref-dock, NOT .ref-media, AND THAT IS THE WHOLE TRICK. Once
 *  .ref-media is position: fixed it is permanently inside the viewport, so
 *  observing it would undock on the very next callback and flutter forever.
 *  .ref-dock stays in flow and keeps the player's original box (reserved purely
 *  in CSS — see the app.css block), so it reports honestly where the player
 *  WOULD be.
 *
 *  THE BREAKPOINT IS ASKED OF THE COMPUTED STYLE, never of window.innerWidth,
 *  so it cannot drift from the CSS — the same idiom followScriptBeat and
 *  scrollCardToTop already use. At >=1180px .bp-item.ref-panel is
 *  position: sticky, the player is already pinned beside the script, and a
 *  floating box would be redundant and in the way.
 *
 *  THRESHOLDS, WITH HYSTERESIS. Dock when the dock's box is fully out of the
 *  visible area (ratio 0); undock only once 35% of it is back. The dead band
 *  between them is what stops a one-pixel scroll oscillating the state.
 *  rootMargin subtracts the height of whatever is genuinely sticky above the
 *  content — the 56px app header always, plus .pane-head where it is sticky
 *  (it is static below 820px, so on a phone that term is 0). Measured, not
 *  hardcoded, for the same reason as everything else here.
 *
 *  ONE OBSERVER PER REPAINT, and the previous one is disconnected first —
 *  otherwise every repaint would leave an observer holding a detached node. */
function wireRefMini(host) {
  if (REF_MINI_IO) { REF_MINI_IO.disconnect(); REF_MINI_IO = null; }
  const docks = [...host.querySelectorAll(".ref-play > .ref-dock")];
  if (!docks.length) return;
  const stickyH = (sel) => {
    const el = document.querySelector(sel);
    return el && getComputedStyle(el).position === "sticky"
      ? Math.round(el.getBoundingClientRect().height) : 0;
  };
  const top = stickyH("header") + stickyH(".pane-head");
  REF_MINI_IO = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const play = e.target.closest(".ref-play");
      const media = e.target.querySelector(".ref-media");
      const vid = e.target.querySelector("video.ref-video");
      if (!play || !media || !vid) continue;
      const panel = play.closest("details.ref-panel");
      const pinned = panel && getComputedStyle(panel).position === "sticky";
      /* Never float when the panel is already pinned (>=1180px), when this is
         not the video that earned the corner, or while it is fullscreen — a
         fullscreen element lives in the top layer and position: fixed would
         fight it. */
      if (pinned || REF_MINI_ID !== vid.dataset.refvid || document.fullscreenElement) {
        play.classList.remove("is-mini");
        continue;
      }
      if (e.intersectionRatio <= 0) {
        /* Hiding .ref-scrub with display:none while it holds focus would drop
           focus to <body>. Move it to the one control that survives the
           compact state instead. */
        if (media.contains(document.activeElement)
            && !media.querySelector(".ref-toggle").contains(document.activeElement)) {
          media.querySelector(".ref-toggle").focus();
        }
        play.classList.add("is-mini");
        /* IN THE CORNER IT WAS LEFT IN. Measured after the class, because the
           box is only 112px wide once .is-mini has been applied. */
        parkRefMini(media);
      } else if (e.intersectionRatio >= 0.35) {
        play.classList.remove("is-mini");
      }
    }
  }, { root: null, rootMargin: `${-top}px 0px 0px 0px`, threshold: [0, 0.35] });
  docks.forEach((d) => REF_MINI_IO.observe(d));
}

function referenceHtml(a, key = a.id) {
  if(a.noteKind === "campaign_template")return "";
  const clip = (a.source || {}).clip;
  const href = safeUrl(a.sourceUrl || "");
  /* THE PANEL IS THE PLAYER NOW. The shot-list/transcript sections it used to
     hold were removed 2026-08-24 at the owner's request — the highlight that
     followed the playhead moved onto the lynxr script's own beats in
     .ref-main, which is the script the creator actually films from.
     Still drawn with NO clip, so the one age-gated live record keeps its
     honest "this one can only be watched on TikTok" line and its link; that
     was the whole point of refPlayHtml's no-clip branch and it is the only
     recovery this page can offer for a private/deleted/geo-blocked source.
     Returns "" only when there is neither a clip nor a usable link, i.e.
     nothing to put in the panel at all — refSplitHtml then leaves the script
     exactly as it was. */
  if (!clip && !href) return "";
  const cover = thumbHtml(
    coverUrl({ libraryId: a.libraryId, canon: canonUrl(a.sourceUrl || "") }),
    entryLabel(a), a.sourceUrl);
  /* THE 40x56 COVER GOES AWAY WHEN THE PLAYER IS THERE — same frame, same
     file, and two copies of one image stacked is noise. Without a player it is
     the only image the panel has, so it stays. */
  const head = clip ? "" : `<div class="ref-head">${cover}</div>`;
  return `<details class="bp-item ref-panel" open data-refid="${escapeHtml(key)}">
    <summary>
      <span class="bp-caret" aria-hidden="true">▸</span>
      <span class="bp-name">The original</span>
    </summary>
    <div class="bp-body">
      ${refPlayHtml(a, key)}
      ${head}
    </div>
  </details>`;
}

/** The script, with the original beside it when there is one to show.
 *  Returns the script UNCHANGED when the record carries no source — an
 *  errored entry, or one written before the worker stored a shot list. The
 *  card then looks exactly as it does today; an empty panel would read as a
 *  broken one. Measured on the 2026-08-23 backup: 5 of 47 records carry no
 *  `source` at all. */
function refSplitHtml(a, scriptHtml, footHtml = "", key = a.id, panel = null) {
  /* `key` names the panel and its <video> (data-refid / data-refvid). It is the
     record id everywhere except the original-script view, which passes
     `<id>:orig` so it can sit in the same Library card as that record's brand
     script without the two players sharing an identity. See adaptationHtml. */
  /* `panel`, when given, is a ready-made "The original" (an agency brief's, lynxRefPanelHtml) and
     `a` is not read at all — the brief has no record. "" still means "no panel". */
  const ref = panel !== null ? panel : referenceHtml(a, key);
  if (!ref) return scriptHtml + footHtml;
  /*  The foot goes UNDER the split, never inside .ref-main. At >=1180px
      app.css turns .ref-split into minmax(0,1.4fr) minmax(0,1fr), so an
      actions row rendered inside the left column right-aligns to 58% of the
      card — which is exactly what put copy/edit/delete mid-card from the day
      the reference panel shipped (2026-08-23). .bp-icons { margin-left: auto }
      was never at fault; its container was. Held out here the row spans both
      columns and the icons return to the card's own right edge. */
  return `<div class="ref-split"><div class="ref-main">${scriptHtml}</div>${ref}</div>${footHtml}`;
}

/** THE VIDEO'S OWN WORDS, for the clipboard. scriptText() above builds from
 *  `a.adaptation`, which is the BRAND REWRITE — so it was the wrong function
 *  for an original card in both of that card's shapes: on a branded record
 *  borrowed by the Original scripts tab it copied the brand script under a
 *  "<BrandName> — from <url>" header, and on a genuine no-brand record
 *  (`a.adaptation` absent) it copied a header line and nothing else.
 *  Reads only `a.source`, the same place adaptationHtml's asOriginal branch
 *  reads, so what is copied is what is on screen.
 *  Source casing is preserved on purpose — lowercase is a text-transform in
 *  app.css and must never reach a clipboard. */
function originalText(a) {
  const src = a.source || {};
  const segs = Array.isArray((src.script || {}).segments) ? src.script.segments : [];
  const shots = Array.isArray(src.shots) ? src.shots : [];
  const t = (n) => `${Math.round(Number(n) || 0)}s`;
  const lines = [`Original — from ${a.sourceUrl || ""}`, ""];
  if (segs.length) {
    lines.push("WHAT THEY SAY", "");
    for (const [st, , txt] of segs) lines.push(`  ${t(st)}  ${String(txt || "").trim()}`);
  } else {
    lines.push("No speech — this one is carried by what's on screen.");
  }
  if (shots.length) {
    lines.push("", "WHAT'S ON SCREEN", "");
    for (const sh of shots) {
      lines.push(`  ${t(sh.t)}  ${sh.visual || ""}`);
      if ((sh.onscreen_text || "").trim()) lines.push(`          “${sh.onscreen_text.trim()}”`);
    }
  }
  return lines.join("\n");
}

/* ---------- THE TELEPROMPTER ----------

   Reading a script off a phone means looking at the middle of the screen, and
   the front camera is at the TOP — so the footage shows someone reading, eyes
   visibly off-axis. Everything here exists to close that gap: the reading band
   is pinned to the top of the viewport, right under the lens, and the controls
   are pushed to the bottom where a thumb can reach them without the hand
   crossing the frame.

   It scrolls at a constant rate, the way a real teleprompter does — varying
   speed per beat is unreadable. What the beats DO supply is the finish line:
   `t` ("0-3s", "3-7s") gives the video's intended length, so the scroll is
   paced to end when the video should. A generic teleprompter has to ask for a
   words-per-minute setting; this one already knows.

   No recording here, deliberately. That is a much heavier feature — camera
   permissions, codec support, the mirrored-preview/unmirrored-output trap, and
   somewhere to put the file — and the reading half is useful on its own. */

/* SHELVED — turn this back on with one line.

   The whole feature is built and works (beat-timed scroll, 3-2-1 countdown,
   full-bleed camera, mirrored preview against an unmirrored recording), but it
   is parked while the app stays focused on the one job it launched to do: send
   a link, get a script. Flipping this to true restores the button on every
   script card; nothing else has to change.

   Kept rather than deleted deliberately — this is a fair amount of measured
   behaviour (the reading band's position, the pacing derived from `t`, the
   preview/recording mirror split) that would be expensive to rediscover. */
const TP_ENABLED = LynxrProduct.flags.TP_ENABLED;

const TP = { raf: 0, y: 0, playing: false, pxPerSec: 0, last: 0, lock: null };
const TP_PREFS = "lynxr.prompter";
// Speaking pace when a script carries no usable `t` values. 140 wpm is an
// unhurried piece-to-camera; the creator can trim it live with the − / + keys.
const TP_WPM = 140;

function tpPrefs() {
  try { return JSON.parse(localStorage.getItem(TP_PREFS)) || {}; } catch { return {}; }
}
function tpSavePrefs(p) {
  try { localStorage.setItem(TP_PREFS, JSON.stringify(p)); } catch { /* private mode */ }
}

/** The video's intended length, from the beats' own `t` ranges. 0 when the
    script predates `t` or the values don't parse — the caller falls back to
    counting words. */
function scriptSeconds(ad) {
  let end = 0;
  for (const b of (ad.beats || [])) {
    const t = String(b.t || "");
    const span = t.match(/(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)/);
    if (span) { end = Math.max(end, parseFloat(span[2])); continue; }
    const one = t.match(/(\d+(?:\.\d+)?)/);
    if (one) end = Math.max(end, parseFloat(one[1]));
  }
  return end;
}

/** What actually gets read aloud, in order. A spoken script reads its `say`
    lines with `do` beside them as a dim stage direction; a silent one has no
    `say` at all, so the `show` cards become the script — the same swap the
    card and the copied text already make. `show` is never surfaced on a spoken
    script: it is text for the EDIT, not for the mouth, and putting it in the
    reading lane invites people to say it out loud. */
function prompterLines(ad, silent) {
  const out = [];
  if (ad.hook) out.push({ kind: silent ? "card" : "hook", text: String(ad.hook).trim(), cue: "" });
  for (const b of (ad.beats || [])) {
    const words = String((silent ? b.show : b.say) || "").trim();
    const cue = String(b.do || "").trim();
    if (words) out.push({ kind: silent ? "card" : "say", text: words, cue });
    else if (cue) out.push({ kind: "cue", text: "", cue });
  }
  if (ad.cta) out.push({ kind: silent ? "card" : "cta", text: String(ad.cta).trim(), cue: "" });
  return out.filter((l) => l.text || l.cue);
}

function tpEl(id) { return document.getElementById(id); }

function openPrompter(a) {
  const ad = a && a.adaptation;
  const wrap = tpEl("tp");
  if (!ad || !wrap) return;
  /* The teleprompter covers the whole screen at z-index 200, so a clip left
     playing underneath it is audible and unreachable — including the corner
     mini-player. Stop everything on the way in. */
  stopRefVideos(document);
  REF_MINI_ID = null;
  undockRefMini(document);
  const silent = ad.delivery === "silent"
    || (Array.isArray(ad.beats) && ad.beats.length && ad.beats.every((b) => !(b.say || "").trim()));
  const lines = prompterLines(ad, silent);
  if (!lines.length) return;

  const scroll = tpEl("tp-scroll");
  scroll.innerHTML = lines.map((l) => `<div class="tp-line tp-${l.kind}">
      ${l.text ? `<span class="tp-words">${escapeHtml(l.text)}</span>` : ""}
      ${l.cue ? `<span class="tp-cue">${escapeHtml(l.cue)}</span>` : ""}
    </div>`).join("");
  tpEl("tp-brand").textContent = a.brandName || "your script";

  const p = tpPrefs();
  applyTpSize(p.size || 34);
  TP.speed = p.speed || 1;

  wrap.hidden = false;
  document.body.classList.add("modal-open");

  /* Rate is measured AFTER the overlay is visible: a hidden element has no
     layout, so scrollHeight would be 0 and every script would scroll instantly.
     Two frames — one for the unhide, one for the font metrics to settle. */
  /* Parked at the top, NOT playing. Opening the prompter is when you get the
     phone into position and read the first line — if the script starts moving
     on open, the take is already behind you before you have framed yourself.
     Nothing scrolls until the record button is pressed. */
  requestAnimationFrame(() => requestAnimationFrame(() => {
    tpMeasure(ad, lines);
    tpSeek(0);
    tpPlay(false);
  }));
  tpWakeLock();
  /* Camera up front, before the script moves. Two reasons: you cannot frame a
     shot you cannot see, and asking for the permission HERE means the prompt
     is answered while nothing is happening — request it at record time instead
     and the "allow camera" dialog lands on top of the 3-2-1, so the countdown
     runs out while the creator is still tapping it. Refused or absent, this
     quietly stays a teleprompter. */
  tpCamera();
}

/** px/sec such that the script finishes when the video should. */
function tpMeasure(ad, lines) {
  const scroll = tpEl("tp-scroll");
  const band = tpEl("tp-band");
  // The run is the text plus one band-height of lead-out, so the last line
  // travels up to the reading position instead of stopping at the bottom edge.
  TP.run = Math.max(1, scroll.scrollHeight + band.clientHeight * 0.6);
  let secs = scriptSeconds(ad);
  if (!secs) {
    const words = lines.reduce((n, l) => n + (l.text ? l.text.split(/\s+/).length : 0), 0);
    secs = Math.max(4, (words / TP_WPM) * 60);
  }
  TP.pxPerSec = TP.run / secs;
  TP.secs = secs;
  tpEl("tp-len").textContent = `${Math.round(secs)}s`;
}

function applyTpSize(px) {
  // CSSOM, not a style attribute — style-src is 'self' with no 'unsafe-inline',
  // so an inline style attribute here is silently dropped.
  tpEl("tp-scroll").style.fontSize = `${px}px`;
  TP.size = px;
}

function tpSeek(y) {
  TP.y = Math.max(0, Math.min(y, TP.run || 0));
  tpEl("tp-scroll").style.transform = `translate3d(0, ${-TP.y}px, 0)`;
}

function tpPlay(on) {
  TP.playing = on;
  const btn = tpEl("tp-play");
  if (btn) {
    // aria-pressed ONLY — CSS swaps the two faces off it. Never write
    // textContent here: it would replace both svgs with a word and the button
    // would degrade to text permanently (the armDelete bug).
    btn.setAttribute("aria-pressed", String(on));
    // The same button records when there is a camera and merely scrolls when
    // there is not, so it has to say which it is about to do. Calling it
    // "Pause" while it is stopping a take would be a lie about what happens.
    const rec = !!REC.stream;
    const label = on ? (rec ? "Stop recording" : "Pause")
                     : (rec ? "Start recording" : "Play");
    btn.setAttribute("aria-label", label);
    btn.setAttribute("title", label);
  }
  cancelAnimationFrame(TP.raf);
  if (!on) return;
  TP.last = 0;
  const step = (ts) => {
    if (!TP.playing) return;
    if (TP.last) tpSeek(TP.y + TP.pxPerSec * TP.speed * ((ts - TP.last) / 1000));
    TP.last = ts;
    if (TP.y >= (TP.run || 0)) { tpPlay(false); return; }   // reached the end
    TP.raf = requestAnimationFrame(step);
  };
  TP.raf = requestAnimationFrame(step);
}

function tpSpeed(mult) {
  TP.speed = Math.max(0.4, Math.min(2.5, Math.round(mult * 10) / 10));
  tpEl("tp-rate").textContent = `${TP.speed.toFixed(1)}×`;
  tpSavePrefs({ ...tpPrefs(), speed: TP.speed });
}

/* A phone that sleeps mid-take is the one failure that costs a whole
   performance, so hold the screen awake while the prompter is up. Progressive
   enhancement — unsupported browsers just behave as before. */
async function tpWakeLock() {
  try { TP.lock = await navigator.wakeLock.request("screen"); } catch { TP.lock = null; }
}

/* ---------- RECORDING ----------

   The centre button is one control with two jobs, because on a phone they are
   the same moment: hit record and the script starts moving. Splitting them
   would mean pressing play, then reaching for record while already on camera.

   Nothing is uploaded. The recording is held in memory and handed to the
   device — hosting creator footage means storage cost, upload waits, and a far
   heavier privacy posture than the video LINKS this app deals in today. */

const REC = { stream: null, rec: null, chunks: [], on: false, url: "", counting: false, timer: 0 };

/* iOS Safari and Chrome disagree on container support, and an unsupported
   mimeType throws rather than falling back. Ask, in order of preference, and
   let the browser choose if it likes none of them. */
function recMime() {
  const want = ["video/mp4;codecs=h264,aac", "video/mp4",
                "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  for (const m of want) {
    try { if (window.MediaRecorder?.isTypeSupported?.(m)) return m; } catch { /* keep looking */ }
  }
  return "";
}

async function tpCamera() {
  if (REC.stream) return true;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return false;
  try {
    REC.stream = await navigator.mediaDevices.getUserMedia({
      /* ASK FOR 9:16, not just big numbers. width/height alone are treated as
         a size hint and phones happily answer a portrait request with their
         native LANDSCAPE sensor mode — 1280x720 — which then has to be cropped
         to fit a tall screen. That crop is what reads as squished, and it also
         means the preview is showing a different frame from the one being
         recorded. aspectRatio is the constraint that actually asks for the
         shape; short-form is 9:16, so that is what to film in. */
      video: {
        facingMode: "user",
        aspectRatio: { ideal: 9 / 16 },
        width: { ideal: 1080 },
        height: { ideal: 1920 },
      },
      audio: true,
    });
  } catch { return false; }               // denied, or no camera on this device
  const v = tpEl("tp-cam");
  v.srcObject = REC.stream;
  v.play().catch(() => { /* autoplay policy — the stream still records */ });
  tpEl("tp").classList.add("tp-live");
  tpFitCamera();
  return true;
}

/** Make the preview the exact shape of the thing being recorded.

    A camera may refuse the 9:16 request and hand back whatever it has. If that
    happens the preview must not silently pretend otherwise: the creator frames
    the shot against what they can see, so a preview shaped differently from the
    file is how you end up with a head cropped out of the top of every take.
    Reads the REAL track settings and stamps that ratio on the element (CSSOM —
    a style attribute would be dropped by style-src 'self'). */
function tpFitCamera() {
  const v = tpEl("tp-cam");
  const track = REC.stream?.getVideoTracks?.()[0];
  if (!v || !track) return;
  const apply = () => {
    const s = (track.getSettings && track.getSettings()) || {};
    const w = s.width || v.videoWidth;
    const h = s.height || v.videoHeight;
    if (!w || !h) return;
    v.style.aspectRatio = `${w} / ${h}`;
    // Portrait-ish stream: it can fill the screen with only a sliver cropped,
    // which is what "camera fills the screen" should mean. A landscape stream
    // cropped to a phone's shape loses most of the frame, so letterbox it and
    // show the truth instead — the creator can see the shape is wrong and turn
    // the phone, rather than discovering it in the exported file.
    v.classList.toggle("tp-cam-wide", w / h > 1);
  };
  apply();
  // videoWidth is 0 until the first frame decodes, so settle it again then.
  v.addEventListener("loadedmetadata", apply, { once: true });
}

/** 3 … 2 … 1. Resolves false if the creator pressed stop while it ran. */
function tpCountdown(from) {
  const el = tpEl("tp-count");
  return new Promise((done) => {
    let n = from;
    REC.counting = true;
    el.hidden = false;
    const tick = () => {
      if (!REC.counting) { el.hidden = true; done(false); return; }
      if (n === 0) { el.hidden = true; REC.counting = false; done(true); return; }
      el.textContent = String(n);
      n -= 1;
      REC.timer = setTimeout(tick, 1000);
    };
    tick();
  });
}

async function tpStartRecording() {
  const hasCam = await tpCamera();
  // No camera, or permission refused: fall back to being a plain teleprompter
  // rather than refusing to do anything. Reading the script is the part that
  // always works.
  if (!hasCam) { tpSeek(0); tpPlay(true); return; }

  tpPlay(false);
  tpSeek(0);
  if (!(await tpCountdown(3))) return;    // cancelled mid-count

  REC.chunks = [];
  const mime = recMime();
  try {
    REC.rec = new MediaRecorder(REC.stream, mime ? { mimeType: mime } : undefined);
  } catch { REC.rec = new MediaRecorder(REC.stream); }
  REC.rec.ondataavailable = (e) => { if (e.data && e.data.size) REC.chunks.push(e.data); };
  REC.rec.onstop = tpFinishRecording;
  REC.rec.start();
  REC.on = true;
  tpEl("tp").classList.add("tp-rec");
  tpPlay(true);                            // script and camera start together
}

function tpStopRecording() {
  // Cancel a countdown that has not finished — pressing stop during "3, 2, 1"
  // should abandon the take, not queue one up.
  if (REC.counting) {
    REC.counting = false;
    clearTimeout(REC.timer);
    tpEl("tp-count").hidden = true;
    return;
  }
  tpPlay(false);
  tpEl("tp").classList.remove("tp-rec");
  REC.on = false;
  try { REC.rec?.state !== "inactive" && REC.rec?.stop(); } catch { /* already stopped */ }
}

/** The take is done. Hand it to the device — never to a server. */
function tpFinishRecording() {
  if (!REC.chunks.length) return;
  const type = REC.rec?.mimeType || "video/mp4";
  if (REC.url) URL.revokeObjectURL(REC.url);
  REC.url = URL.createObjectURL(new Blob(REC.chunks, { type }));
  REC.chunks = [];
  const ext = /mp4/.test(type) ? "mp4" : "webm";
  const link = tpEl("tp-save");
  if (!link) return;
  link.href = REC.url;
  link.download = `lynxr-take.${ext}`;
  link.hidden = false;
}

/** One button, two jobs. */
function tpMainButton() {
  if (REC.on || REC.counting) { tpStopRecording(); return; }
  tpStartRecording();
}

function closePrompter() {
  const wrap = tpEl("tp");
  if (!wrap || wrap.hidden) return;
  if (REC.on || REC.counting) tpStopRecording();
  tpPlay(false);
  /* Release the camera explicitly. Hiding the overlay leaves the tracks live —
     the recording light stays on and the creator has no way to tell the app
     let go, which is the kind of thing that costs you their trust exactly
     once. Stop every track, then drop the element's reference to the stream. */
  for (const t of (REC.stream?.getTracks() || [])) { try { t.stop(); } catch { /* gone */ } }
  REC.stream = null;
  const cam = tpEl("tp-cam");
  if (cam) cam.srcObject = null;
  wrap.classList.remove("tp-live", "tp-rec");
  wrap.hidden = true;
  document.body.classList.remove("modal-open");
  try { TP.lock?.release(); } catch { /* already gone */ }
  TP.lock = null;
}

function initPrompter() {
  const wrap = tpEl("tp");
  // Shelved: don't wire the controls or the Escape/space key handlers at all.
  // Nothing can reach the overlay, so listening for its keys would only mean
  // the prompter quietly eating the space bar on every page.
  if (!wrap || !TP_ENABLED) return;
  tpEl("tp-close").addEventListener("click", closePrompter);
  tpEl("tp-play").addEventListener("click", tpMainButton);
  // Rewind only. Restart is what you press after a fluffed take, and that is
  // the moment you want to breathe and reset — not be read at again instantly.
  tpEl("tp-restart").addEventListener("click", () => { tpPlay(false); tpSeek(0); });
  tpEl("tp-slower").addEventListener("click", () => tpSpeed(TP.speed - 0.1));
  tpEl("tp-faster").addEventListener("click", () => tpSpeed(TP.speed + 0.1));
  const resize = (d) => {
    applyTpSize(Math.max(18, Math.min(72, TP.size + d)));
    tpSavePrefs({ ...tpPrefs(), size: TP.size });
    // The run length depends on how tall the text is, so re-measure or the
    // pacing silently drifts after a resize.
    TP.run = Math.max(1, tpEl("tp-scroll").scrollHeight + tpEl("tp-band").clientHeight * 0.6);
    TP.pxPerSec = TP.run / (TP.secs || 1);
  };
  tpEl("tp-smaller").addEventListener("click", () => resize(-3));
  tpEl("tp-bigger").addEventListener("click", () => resize(3));
  // Tapping the reading band toggles play — the controls are a thumb-stretch
  // away at the bottom, and mid-take you want the biggest possible target.
  tpEl("tp-band").addEventListener("click", () => tpPlay(!TP.playing));
  document.addEventListener("keydown", (e) => {
    if (wrap.hidden) return;
    if (e.key === "Escape") { closePrompter(); return; }
    if (e.key === " ") { e.preventDefault(); tpPlay(!TP.playing); }
    if (e.key === "ArrowUp") { e.preventDefault(); tpSeek(TP.y - 60); }
    if (e.key === "ArrowDown") { e.preventDefault(); tpSeek(TP.y + 60); }
  });
}

/* Called HERE, not up with the other module-level wiring. `TP_ENABLED` is a
   const, so calling initPrompter() before this point in the file reads it
   inside its temporal dead zone and throws — which does not fail politely:
   the exception stops creator.js mid-evaluation and every declaration below it
   is left uninitialised, taking the whole app down with it. Definition and
   call stay adjacent so they cannot drift apart again. */
initPrompter();

/* THE "LYNXR HOOK RULES" LINE under a script's hook (plan lynxr-hook-scorer.md). The worker writes a.hookCheck in rework mode only;
   it is a CRAFT score from lynxr's own hook rules, never a prediction, and no string here may say otherwise. Each rule id maps to
   [what it passes on, what it misses on]. Edit the hook and the line hides itself, because the score was for the old words; put
   the old words back and it returns. A sibling of .bp-hook, never inside it: .bp-hook is on the lowercase exclusion list and this
   is lynxr's own copy, which the house style lowercases. Nothing here is tappable, and copy and the teleprompter build from
   the ad's fields, not from this markup. */
const HOOK_RULE_LABELS = {
  H1: ["Reason to stay up front", "The reason to stay comes too late"],
  H2: ["Takes a risk", "Plays it safe"],
  H3: ["Best line first", "The best line is buried"],
  H4: ["The video pays it off", "Promises more than the video gives"],
  H5: ["Keeps the payoff back", "Gives the payoff away early"],
  H6: ["Opens in the viewer's world", "Opens like an ad"],
  H7: ["Short and plain", "Too long or wordy"],
  H8: ["Anyone can say it", "Leans on a look or a backstory"],
  H9: ["A stake you can see", "The stake is hard to judge"],
  H10: ["A real reference", "The reference is made up"],
};
const HOOK_CHECK_NOTE = "A craft score from lynxr's own hook rules. It does not predict views.";
function hookCheckHtml(a) {
  if (!(HOOK_CHECK_APP_LIVE || HOOK_CHECK_PREVIEW)) return "";
  const hc = a && a.hookCheck;
  if (!hc || typeof hc !== "object" || typeof hc.score !== "number" || !Number.isFinite(hc.score) || !Array.isArray(hc.rules)) return "";
  if (hc.hook !== (a.adaptation || {}).hook) return "";
  const below = !!hc.below;
  const rules = hc.rules.map((id) => HOOK_RULE_LABELS[id]).filter(Boolean).map((l) => (below ? l[1] : l[0]));
  return `<p class="bp-hookcheck${below ? " is-below" : ""}" title="${escapeHtml(HOOK_CHECK_NOTE)}"><span class="bp-hookcheck-lbl">lynxr hook rules</span><span class="bp-hookcheck-score">${escapeHtml(String(Math.round(hc.score)))}</span>${
    rules.map((t, i) => `<span class="bp-hookcheck-rule">${below && i === 0 ? "Misses: " : ""}${escapeHtml(t)}</span>`).join("")
  }<span class="sr-only">${escapeHtml(HOOK_CHECK_NOTE)}</span></p>`;
}

/** opts.open   — render already expanded. Used inside a Library entry the
 *                creator has just opened: they opened it to read the script, so
 *                a second disclosure to reach it is the step this removes.
 *  opts.nested — this card is inside a Library entry. That entry already shows
 *                the video's thumbnail and its title, so repeating both here
 *                said nothing and made one video look like two. Nested cards
 *                are labelled by what actually differs between them — the brand
 *                each was written for — and drop the thumbnail.
 */
function nativeRecordingHandoffHtml(a, asOriginal = false) {
  if (!LynxrProduct.canRecordScript(asOriginal ? LynxrProduct.originalScript(a) : a)) return "";
  const href = LynxrProduct.recordingLink(a.id, asOriginal);
  if (!href) return "";
  return `<a class="btn record-native" href="${escapeHtml(href)}" aria-label="Open Lynxr on iPhone to record this script">Record on iPhone</a><span class="record-handoff-note">Opens the native camera workflow. Keep this script in the same account; you can also copy it below.</span>`;
}

function adaptationHtml(a, liveName, opts = {}) {
  /* `asOriginal` renders the VIDEO'S OWN script off a record that also holds a
     brand rewrite. Both live on the same record (see hasSourceScript), so the
     Original scripts tab can show the untouched transcript for a video you
     scripted for a company — without queueing anything or spending a script. */
  const { open: forceOpen = false, nested = false, bare = false,
          asOriginal = false } = opts;
  const prevSeen = SEEN.get(a.id);
  const justReady = (prevSeen === "queued" || prevSeen === "running") && a.status === "done";
  if (justReady) FLASH.add(a.id);
  SEEN.set(a.id, a.status);
  const flash = FLASH.has(a.id);
  FLASH.delete(a.id);

  const ad = a.adaptation;
  const lowFit = ad && typeof ad.fit === "number" && ad.fit < 0.45;
  // Trust the model's own `delivery`, but fall back to the beats so scripts
  // written before that field existed still render as silent when they are.
  const silent = !!ad && (ad.delivery === "silent"
    || (Array.isArray(ad.beats) && ad.beats.length
        && ad.beats.every((b) => !(b.say || "").trim())));
  /* TWO BUCKETS ON A FAILURE, because "couldn't fetch" was being shown for
     failures that had nothing to do with the fetch — a model failure on a
     video we read fine tells the creator to go and check their link. Anything
     the worker classified as a source failure keeps the fetch wording;
     everything else it named (`noteKind` is stamped by
     process_adaptations.set_note) is ours. Rows written before `noteKind`
     existed have none, so they keep today's wording rather than silently
     changing meaning. `noteKind "length"` (a video over the 5-minute limit,
     pipeline/video_limits.py) gets its own "too long" chip and the confused
     mood, because the link was the problem, not us.

     THE LAST ARM IS THE LEGACY-ROW FALLBACK. It is only reachable with a
     truthy `brandId` — the `!a.brandId` test sits directly above it — so what
     it describes is a BRANDED entry that finished with no script, while its
     old wording (source-only) names a no-brand ORIGINAL. That string is
     deleted from this file rather than corrected: the pipeline no longer
     writes that state at all (fill_adaptation raises instead of returning
     "done"), so the only rows that can land here are ones written before that. */
  const chip = a.status === "error"
    ? (a.retrying ? statusChip("bp-wait", "still trying", "trying", true)
      : a.noteKind === "length" ? statusChip("bad", "too long", "too long")
      : a.noteKind === "link" ? statusChip("bad", "check the link", "check link")
      : a.noteKind && a.noteKind !== "fetch"
        ? statusChip("bad", "couldn't write", "no script")
        : statusChip("bad", "couldn't fetch", "no video"))
    : a.status !== "done" ? statusChip("bp-wait", "writing your script", "writing", true)
    : a.noteKind === "campaign_template" ? statusChip("", "authored template", "template")
    : asOriginal ? statusChip("good", "original script", "original")
    : lowFit ? statusChip("", "poor fit", "")
    : ad ? statusChip("good", "script ready", "ready")
    : !a.brandId ? statusChip("good", "original script", "original")
    : statusChip("bad", "no script", "");
  const href = a.noteKind === "campaign_template" ? "" : safeUrl(a.sourceUrl || "");
  const id = escapeHtml(a.id);
  // brandName was snapshotted when this was queued, so it goes stale the moment
  // the brand is renamed. Prefer what the brand is called now.
  const brandNow = liveName || a.brandName || "this brand";
  // The same source is usually worth remaking for more than one client, and
  // the library already holds it — so offer the other companies right here
  // rather than making the creator go and paste the link again.
  const srcItem = ME.library.find((l) => l.id === a.libraryId)
    || (a.sourceUrl ? ME.library.find((l) => l.canon === canonUrl(a.sourceUrl)) : null);
  const reuse = srcItem ? brandsWithout(srcItem) : [];

  let body;
  let origIcons = false;   // the original branch draws its own delete; see deleteBtn
  if (isWriting(a)) {
    /* The same mark the brand lookup uses. This is the longest wait in the app
       — a link goes off to be transcribed, watched and rewritten — and it used
       to be two lines of grey text, which reads the same whether the worker is
       running or has died. A moving mark says "still going" on its own.
       The small "writing" chips in the library lists stay as dots: a 46px
       animation inside a status chip would be noise, and those are glanced at
       rather than waited on. */
    body = etaBlockHtml(a, a.brandId
      ? `Writing it for ${escapeHtml(brandNow)}`
      : "Reading the video for its original script")
      /* UNDER the bar, never over it. The wait is the thing the creator came
         to watch; the questions are what we do with the wait, not instead of
         it. See askCardHtml. */
      + askCardHtml(a);
  } else if (a.status === "error" && a.retrying) {
    /* STILL TRYING, NOT FAILED. The worker flags `retrying` while it is working
       on this entry by itself (a read that failed once and is on its ~30-minute
       schedule, or a model step on a retry timer). A red card with Try again
       would tell the creator to do something the worker is already doing, so
       this is the quiet loader with the sentence and no button. */
    body = `<div class="loader">${loaderMark()}<div class="loader-text"><p class="bp-hint">${escapeHtml(a.noteKind ? a.note : "Still trying — this one is taking a little longer.")}</p></div></div>`;
  } else if (a.status === "error") {
    /* NO RETRY BUTTON ON A WALL. `retryable: false` is written by the worker
       (see FETCH_RULES in process_adaptations.py) for the failures whose
       answer cannot change — age-gated, private, deleted, geo-blocked, or a
       link that was never a video. Offering Try again there sends the creator
       round a loop that fails identically every time, which is what makes a
       limitation read as a bug. Undefined counts as retryable: entries written
       before this shipped, and every model-side failure, still get the button. */
    const canRetry = a.retryable !== false;
    /* ONLY COPY THIS APP WROTE. `noteKind` is stamped by
       process_adaptations.set_note(), which takes a registry key and never
       prose — so its presence is the proof this sentence was written for a
       creator. A row written before that existed (two are sitting in live
       `trash` carrying raw yt-dlp stderr, one Restore click from a card) has
       no kind and falls back to the generic sentence, instead of painting
       "ERROR: [TikTok] 7524866777004723486: … Use --cookies-from-browser". */
    const note = a.noteKind ? a.note : "";
    /* The avatar that was writing this card says what happened: confused when
       the LINK was the problem (the chip's own "couldn't fetch" bucket), sorry
       when we failed. */
    const mood = a.noteKind && a.noteKind !== "fetch" && a.noteKind !== "length" && a.noteKind !== "link" ? "sorry" : "confused";
    body = `<div class="loader bp-fail">${loaderMark(mood)}<div class="loader-text"><p class="bp-hint bad">${escapeHtml(note || "That video couldn't be downloaded.")}</p></div></div>
      ${canRetry
        ? `<div class="bp-actions"><button type="button" class="ghost ad-retry" data-adid="${id}">Try again</button></div>`
        : ""}`;
  } else if (ad && !asOriginal) {
    const carry = { do: "", show: "" };
    const script = `
      ${/* A good score explains nothing the script itself doesn't say better, and
            it pushed the hook — the thing you came for — below the fold. Only the
            poor-fit warning still shows: that one changes what you'd do next. */""}
      ${/* APP GLASS PASS, 2026-09-15: a small confused lynxr leads the warning,
            and the words are wrapped so the callout can lay them out beside it. */""}
      ${lowFit ? `<p class="bp-hint bp-partial">${typeof lynxrAvatar === "function" ? lynxrAvatar("confused", "bp-fit-mark") : ""}<span class="bp-partial-txt"><strong>This format doesn't really suit ${escapeHtml(brandNow)}.</strong>
          ${escapeHtml(ad.fit_reason || "")} The script below is written anyway, but a format that fits
          would do better than forcing this one.</span></p>` : ""}
      ${a.format?.name ? `<div class="chips bp-tags"><span class="chip">${escapeHtml(a.format.name)}</span>
        ${a.source?.tags?.format_type ? `<span class="chip">${escapeHtml(a.source.tags.format_type)}</span>` : ""}
        ${a.source?.tags?.hook_pattern ? `<span class="chip">${escapeHtml(a.source.tags.hook_pattern)}</span>` : ""}</div>` : ""}
      ${/* NO NOTE UNDER A DELIVERED SCRIPT. A finished entry no longer carries
            one at all (fill_adaptation writes its internal step failures to
            `diag`, which nothing renders), and the only strings this line
            could ever have painted were those internal ones — a script that
            arrived intact but whose tag call blipped showed "tags failed:
            Overloaded" beneath it. */""}
      ${/* One editing model for the whole card: every value is edited where it
            is read. The old Edit button swapped the entire script for a stacked
            form of labelled textareas — owner, 2026-08-25: "the edit button
            expands it too much and it looks too complicated". */""}
      ${ad.hook ? `<div class="bp-hook"><span class="bp-hook-lbl">${
        silent ? "Opening card" : "Hook"}</span>“<span class="bp-val bp-hookval"
        contenteditable="plaintext-only" role="textbox" tabindex="0" spellcheck="false"
        data-edit="top" data-adid="${id}" data-field="hook">${escapeHtml(ad.hook)}</span>”</div>` : ""}
      ${hookCheckHtml(a)}
      ${silent ? `<p class="bp-hint">No voiceover — put the SHOW line on screen at each beat.</p>` : ""}
      ${/* Silent scripts get no heading. "Shot by shot" sat directly above a
            list of shots, under a line that already says "no voiceover — put
            the show line on screen at each beat", so it named what was
            self-evident twice over. Spoken scripts keep theirs: there the beats
            follow a hook and a delivery note, so the label marks where the
            script itself starts. */""}
      ${silent ? "" : `<div class="bp-heading">Your script</div>`}
      ${/* The index passed here is the beat's REAL index in ad.beats, not its
            position among rendered rows — beatRow returns "" for a beat whose
            every line is blank or carried over, so the two drift apart and an
            edit would land on the wrong beat. */""}
      ${/* "+ add beat here" rides on each beat's top edge and inserts a beat ABOVE it (owner,
            2026-10-04: "allow me to add a beat in-between two beats"); "+ add a beat" below still
            appends. It goes in beatRow's tail so it lives inside the beat's own <li>. */""}
      <ol class="bp-beats bp-notime bp-editable">${(ad.beats || [])
        .map((b, i) => beatRow(b, carry, silent, id, i,
          `<button type="button" class="bp-insbeat" data-adid="${id}" data-at="${i}" title="Add a beat here"
            aria-label="Add a beat above this one">+ add beat here</button>`)).join("")}</ol>
      <button type="button" class="linkish bp-addbeat" data-adid="${id}">+ add a beat</button>
      ${ad.cta ? `<p class="bp-hint"><strong>${silent ? "Final card" : "CTA"}:</strong> <span
        class="bp-val" contenteditable="plaintext-only" role="textbox" tabindex="0" spellcheck="false"
        data-edit="top" data-adid="${id}" data-field="cta">${escapeHtml(ad.cta)}</span></p>` : ""}
      ${ad.caption ? `<p class="bp-hint"><strong>Caption:</strong> <span
        class="bp-val" contenteditable="plaintext-only" role="textbox" tabindex="0" spellcheck="false"
        data-edit="top" data-adid="${id}" data-field="caption">${escapeHtml(ad.caption)}</span></p>` : ""}
      ${/* format.why_it_works is still extracted and stored — it is useful to the
            model and to step 2's clustering — it just isn't shown. It explains the
            format to someone who already has the script, which is analysis nobody
            asked for at the bottom of the thing they came to film. */""}`;
    /*  Everything from here down is the card's FOOTER, held in its own literal
        so refSplitHtml can place it under both columns rather than inside the
        script column. See the comment on refSplitHtml for why. */
    const foot = `
      <div class="bp-actions">
        ${/* The teleprompter leads this row, and is the only labelled button
              here: copy/edit/delete are things you do TO the script, this is
              the thing you do WITH it. Named for what it shows — a silent
              script has no words to read aloud, so its SHOW lines are cue
              cards, the same rename the hook and CTA already take. */""}
        ${nativeRecordingHandoffHtml(a)}
        ${!TP_ENABLED ? "" : `<button type="button" class="btn ad-prompt" data-adid="${id}"
          >${silent ? "Cue cards" : "Teleprompter"}</button>`}
        ${`${/* NO SAVE, NO CANCEL, NO PENCIL. Every line is edited where it is
                read and saves itself as it is typed (AUTOSAVE, near save()), so
                a Save button would be a second way to do what typing already
                did — and a Cancel that appeared to undo edits already written
                would be a lie. The undo is the revert button.

                .ad-save is the card's one quiet status (Saving… / Saved /
                Couldn't save), left of the icons. Copy and delete stay: they
                are things you do TO the script, same as before. Pushed right
                by .bp-icons so the destructive one is not adjacent to the one
                you press most. */""}
          ${editStateHtml(a.id)}
          <span class="bp-icons">
            ${/* ONLY ONCE THERE IS SOMETHING TO GO BACK TO. `adaptationOrig` is
                  written the first time a line is confirmed, and `editedAt`
                  says edits are actually outstanding. BOTH are required: after
                  a revert the snapshot is deliberately kept (so reverting
                  twice cannot lose it) but there is nothing left to undo, and
                  a button offering to undo nothing is a lie. refreshRevertBtn() injects it live the
                  moment that first edit lands, so it does not take a repaint
                  to appear. Armed like every destructive control here — no
                  confirm(), which browsers suppress on repeat. */""}
            ${a.adaptationOrig && a.editedAt ? `<button type="button" class="ghost icon-only ad-revert" data-adid="${id}"
              aria-label="Revert to the script as written" title="Revert to the script as written">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 4v4h4"/></svg>
            </button>` : ""}
            <button type="button" class="ghost icon-only ad-copy" data-adid="${id}"
              aria-label="Copy this script" title="Copy this script">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
            </button>
            <button type="button" class="ghost danger icon-only ad-del" data-adid="${id}"
              aria-label="Delete this script" title="Delete this script">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
            </button>
          </span>`}
      </div>
      ${/* NOT when nested. Inside a Library entry the entry itself already
            offers the leftover brands (see `spare` in libraryEntryHtml), and
            this block offers exactly the same list from the same source — so a
            video with one script rendered "Also write this for + scrubdaddy"
            twice, one under the other. The offer belongs to the VIDEO, which is
            what the Library entry is; a script card only owns it on a brand
            page, where there is no entry above it to carry it. */""}
      ${reuse.length && !nested ? `<div class="bp-heading">Also write this for</div>
        <div class="chips lib-also">${reuse.map((b) => `
          <button type="button" class="chip pick ad-also" data-adid="${id}" data-bid="${escapeHtml(b.id)}"
            >+ ${escapeHtml(b.name)}</button>`).join("")}</div>` : ""}`;
    /*  A finished card's icon row moves under the split. There is no second
        layout any more: editing happens inside the script itself, so the card
        never changes shape. */
    body = refSplitHtml(a, script, foot);
  } else if (asOriginal || !a.brandId) {
    /* THE ORIGINAL SCRIPT — a finished result, not a failure.
       This branch used to be shared with "the rewrite failed", so a creator who
       asked for the original got "Read, but not written yet" and a Try again
       button that would spend another script and produce the same answer. The
       two cases are opposites and are told apart by brandId.
       `asOriginal` reaches this branch from a record that DOES have a brand
       rewrite, which is how the Original scripts tab shows the video's own
       words for a video you scripted for a company. */
    const src = a.source || {};
    const scr = src.script || {};
    const segs = Array.isArray(scr.segments) ? scr.segments : [];
    const shots = Array.isArray(src.shots) ? src.shots : [];
    const t = (n) => `${Math.round(Number(n) || 0)}s`;
    /* SCRIPT VIEWS PASS (owner, 2026-09-15: "some scripts look good like the
       first screenshot and the others look terrible, so make them all look
       good"). This branch used to print a flat table — a mono timecode, a tiny
       tracked SAY/SHOW label and the words, over hairlines — beside nothing.
       It now draws the SAME beat cards the lynxr script draws (beatRow): one
       card per line, the say / show / on screen pill, the words, and the time
       kept as a quiet chip at the end of the card rather than a mono column.

       THE <ol> CARRIES .bp-orig, NEVER .bp-notime. .bp-notime still means "the
       lynxr script" and nothing else (app.css scopes the good look to it and
       the agency blueprints never carry it). .bp-orig is the video's own
       transcript and shot list; app.css gives it the same card look, and the
       player follow in wireAdaptationCards reads both — see REF_TRACKS.

       data-t is the segment's own start, a number already, so there is no
       beatStart() parse to fail. A start that is not a finite number gets no
       data-t and simply never lights up, the same fail-soft rule. */
    const dataT = (n) => Number.isFinite(Number(n)) && n !== null && n !== "" ? ` data-t="${Number(n)}"` : "";
    const time = (n) => `<span class="bp-time">${escapeHtml(t(n))}</span>`;
    const pill = (f, label) => `<span class="bp-lbl bp-lbl-${f}">${label}</span>`;
    const sayRows = segs.map(([st, , txt]) => {
      const words = String(txt || "").trim();
      return words ? `
          <li class="bp-beat"${dataT(st)}>${pill("say", "SAY")}<span class="bp-val bp-say">${escapeHtml(words)}</span>${time(st)}</li>` : "";
    }).join("");
    /* SHOW and ON SCREEN are two rows of one card, both .bp-dim: the visual is
       what the camera sees, the on-screen text is the literal caption. They
       used to share one value split by a line break under a single SHOW label,
       which read the caption as part of the stage direction. */
    const shotRows = shots.map((sh) => {
      const visual = String((sh || {}).visual || "").trim();
      const words = String((sh || {}).onscreen_text || "").trim();
      const rows = [
        visual ? pill("show", "SHOW") + `<span class="bp-val bp-show bp-dim">${escapeHtml(visual)}</span>` : "",
        words ? pill("onscreen", "ON SCREEN") + `<span class="bp-val bp-onscreen bp-dim">“${escapeHtml(words)}”</span>` : "",
      ].filter(Boolean);
      if (!rows.length) return "";
      // The time chip sits in the first row's third column; any second row
      // leaves that cell empty, so it lines up under the first row's words.
      return `
          <li class="bp-beat"${dataT(sh.t)}>${rows[0]}${time(sh.t)}${rows.slice(1).join("")}</li>`;
    }).join("");
    const script = `
      ${a.format?.name ? `<div class="chips bp-tags"><span class="chip">${escapeHtml(a.format.name)}</span>
        ${src.tags?.format_type ? `<span class="chip">${escapeHtml(src.tags.format_type)}</span>` : ""}
        ${src.tags?.hook_pattern ? `<span class="chip">${escapeHtml(src.tags.hook_pattern)}</span>` : ""}</div>` : ""}
      ${sayRows ? `<div class="bp-heading">What they say</div>
        <ol class="bp-beats bp-orig">${sayRows}</ol>`
        : `<p class="bp-hint">No speech &mdash; this one is carried by what's on screen.</p>`}
      ${/* SHOW rows are .bp-dim, SAY rows are not — the same weighting the
            agency blueprints use (row("SAY", say) plain, row("SHOW", …, true)
            dimmed) and the same one beatRow() applies to brand scripts. The
            words are what you came to read; the visuals are the annotation
            around them. */""}
      ${shotRows ? `<div class="bp-heading">What's on screen</div>
        <ol class="bp-beats bp-orig">${shotRows}</ol>` : ""}`;
    const foot = `
      <div class="bp-actions">
        ${nativeRecordingHandoffHtml(a, true)}
        ${/* "Write this for a brand" turns an original INTO a brand script, so
              it makes no sense on a record that already is one — this card is
              only borrowing that record's source to show the video's own words.
              The entry's own "Also write this for" chips are the right control
              there, and they already offer the brands it is NOT written for.
              It leads the row, where the Teleprompter leads a brand script's. */""}
        ${a.brandId ? "" : `<button type="button" class="btn ad-brandify" data-adid="${id}">Write this for a brand</button>`}
        ${/* No rewrite here either — same reason as on a brand script. This is
              the video's own transcript, so "ask again" would return the same
              words anyway. */""}
        ${/* THE SAME ICON ROW A BRAND SCRIPT HAS, so the two cards end the same
              way. .bp-orig-icons keeps refreshRevertBtn out of it: a borrowed
              original carries the brand record's data-adid, and without the
              exclusion confirming an edit on the brand script would inject a
              revert button here too. */""}
        <span class="bp-icons bp-orig-icons">
          ${/* data-orig marks WHICH script this button copies, and it has to be
                on the BUTTON rather than looked up from the record: the same
                record can render twice inside one Library card — once as its
                brand rewrite, once as the video's own words — so two .ad-copy
                buttons can carry the same data-adid and mean different things.
                See originalText. */""}
          <button type="button" class="ghost icon-only ad-copy" data-adid="${id}" data-orig="1"
            aria-label="Copy the original script" title="Copy the original script">
            <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
              ><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
          </button>
          ${/* The record's own delete, moved into the row from .bp-foot. Only
                when there is no brand rewrite on it (`!ad`) — exactly the rule
                `deleteBtn` below applies, which now skips this branch. A
                borrowed original never gets a bin: see origCarrier. */""}
          ${ad ? "" : `<button type="button" class="ghost danger icon-only ad-del" data-adid="${id}"
            aria-label="Delete this script" title="Delete this script">
            <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
              ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
          </button>`}
        </span>
      </div>`;
    /* THE ORIGINAL VIDEO DOCKS BESIDE IT, as it does beside a brand script.
       KEYED `<id>:orig`, not the record id: a borrowed original (the Library
       card's "Original script" row) is the SAME record as the brand script
       above it, and two panels sharing data-refid / data-refvid would have
       restoreDisclosures resume BOTH videos after a repaint, and the mini
       player's REF_MINI_ID could not tell them apart. Nothing looks the
       record up by this key; every consumer only compares keys. */
    body = refSplitHtml(a, script, foot, `${a.id}:orig`);
    origIcons = true;
  } else {
    /* BRANDED, FINISHED, NO SCRIPT — an illegal state the pipeline can no
       longer write (fill_adaptation raises instead of returning "done"), kept
       as defence in depth for rows written before that landed. It used to
       print the joined internal notes: on 2026-08-18 a tester read "Read, but
       not written yet. tags failed: overloaded; format extraction failed:
       overloaded; format extraction failed: overloaded". Fixed copy now, and
       no `a.note` — there is nothing here a creator can act on except the
       retry. The allowance claim is true: lynxr_script_charges.adaptation_id
       is a primary key, so retrying the same entry cannot charge twice. */
    body = `<div class="loader bp-fail">${loaderMark("sorry")}<div class="loader-text"><p class="bp-hint">We couldn't finish this one. Try again — it won't
      take anything more from your allowance.</p></div></div>
      <div class="bp-actions"><button type="button" class="ghost ad-retry" data-adid="${id}">Try again</button></div>`;
  }

  /* THE DONE BEAT. `flash` is true for exactly one render, the one where this
     card went from writing to done, so the avatar that was writing it gets one
     "done" moment above the script, and the next render drops it. The words
     are the status chip's own; no new copy. Never above a failure: a "done"
     card with nothing in it renders the "couldn't finish" body (.bp-fail),
     and a happy avatar stacked over a sorry one contradicts itself (caught in
     verification, 2026-09-15). */
  if (flash && a.status === "done" && !body.includes("bp-fail")) {
    body = `<div class="loader bp-ready" role="status">${loaderMark("done")}<div class="loader-text"><div class="loader-stage">${ad && !asOriginal ? "script ready" : "original script"}</div></div></div>` + body;
  }
  const effectiveStatus = body.includes("bp-fail") ? "failed" : a.status;
  const statusClass = `bp-${isWriting(a) ? "queued" : escapeHtml(effectiveStatus)}${flash ? " bp-flash" : ""}`;
  /* A written script carries its own copy / edit / delete icons on the actions
     row inside `body`, so it gets nothing here — rendering this as well put a
     second pencil and a second trash on every card.

     The other branches (the original transcript, a failed read) have no such
     row, and still need a way to be deleted. */
  const deleteBtn = ad || origIcons ? "" : `
      <div class="bp-foot">
        <button type="button" class="ghost danger icon-only ad-del" data-adid="${id}"
          aria-label="Delete this script" title="Delete this script">
          <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
            ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
        </button>
      </div>`;

  if(a.noteKind === "campaign_template"){
    const context=LynxrCampaign.templateContext(a);
    body=`<section class="campaign-card"><h3>Campaign brief snapshot</h3><p>${escapeHtml(context.notice)}</p>${context.rows.map(field=>`<p>${escapeHtml(field.label)}: ${escapeHtml(field.value)}</p>`).join("")}</section>`+body;
  }

  /* BARE: no summary row at all, just the script.
     Used for the ONLY script on a Library entry. Opening the entry is already
     the decision — a second disclosure underneath it, labelled with a brand
     name the group heading above has just said, was two clicks and two labels
     for one thing. With several scripts the rows come back, because then the
     list is a genuine choice between them. */
  if (bare) {
    return `<div class="bp-item lib-bare ${statusClass}" data-adid="${id}">
      <div class="bp-body">${body}${deleteBtn}</div>
    </div>`;
  }

  /* A WRITING CARD OPENS ITSELF. `wireAdaptationCards` keeps one script open at
     a time because a finished script runs to a couple of screens — a card that
     holds nothing but a mark, a phase and an estimate is four lines, and
     collapsing it hides the only thing it has to say. Two companies sent
     together therefore show two honest clocks rather than two shut rows.
     When it finishes, `justReady` holds it open, so the script appears in the
     place the creator was already looking.

     MEASURED, 2026-08-18 (Brave 151, Chromium): `open` set in the markup was
     expected to fire no toggle event. It DOES — a <details open> inserted by
     innerHTML fires toggle on insertion — which meant the first writing card's
     own toggle ran the one-script-at-a-time handler and shut the second, so two
     companies showed one clock. That handler now exempts writing cards in both
     directions; see the comment on it. Do not re-derive this from the spec. */
  return `<details class="bp-item ${statusClass}"${justReady || forceOpen || isWriting(a) ? " open" : ""} data-adid="${id}">
    <summary>
      <span class="bp-caret" aria-hidden="true">▸</span>
      ${nested ? "" : thumbHtml((a.source || {}).cover, entryLabel(a), a.sourceUrl,
        { tile: true, kind: a.noteKind === "campaign_template" ? "Template" : platformLabel(a.sourceUrl || ""), dur: lengthLabel(videoSeconds({ rec: a })) })}
      ${/* Same resolver the Trash view uses: prefers the live library entry's
            caption, falls back to the platform wording, never a permalink. */""}
      ${/* Under `asOriginal` the record's brand is irrelevant — the card is
            showing the video's own words, not that brand's rewrite — so it must
            not be labelled with the brand name. */""}
      <span class="bp-name">${escapeHtml(nested
        ? (a.brandId && !asOriginal ? brandNow : "Original script")
        : entryLabel(a))}</span>
      ${/* APP GLASS PASS, 2026-09-15: the same @handle line the Library head
            carries, off the library entry behind this script. */""}
      ${!nested && srcItem && srcItem.creator ? `<span class="bp-handle">@${escapeHtml(srcItem.creator)}</span>` : ""}
      ${/* Nested, a green "script ready" sits next to the finished script it is
            describing, under an entry whose own chip already says ready —
            three ways of saying the same thing. Writing and error chips STAY: those
            say something the collapsed card otherwise cannot. */""}
      ${/* THE STATUS CHIP. On a tile it leads the META ROW under the title —
            the same rule that places a library card's, widened rather than
            copied. (Both comments claimed the cover until 2026-08-23; the CSS
            had moved the chip into the row long before.) Eight faces reach it
            (see `chip` above): couldn't fetch / couldn't write / too long (red),
            writing your script (grey + dot), original script and script ready
            (green), poor fit (plain), no script (red). All of them move together,
            and no count is invented for a card that is one script. */""}
      ${nested && a.status === "done" ? "" : chip}
      ${nested ? "" : metaFactsHtml({ rec: a })}
      ${/* Same for the timestamp: the entry above carries the video's own. */""}
      ${nested ? "" : `<span class="bp-when">${escapeHtml(agoLabel(a.addedAt))}</span>`}
      ${/* The ↗ is the parent entry's link too when nested — same video, same
            URL — so it only appears on a standalone card. */""}
      ${href && !nested ? openOriginalHtml(href, platformLabel(a.sourceUrl || "")) : ""}
    </summary>
    <div class="bp-body">${body}${deleteBtn}</div>
  </details>`;
}

function renderScripts(b) {
  const host = document.getElementById("ad-list");
  if (!host) return;
  const list = brandScripts(b);
  if (!list.length) {
    /* A brand you have just finished setting up lands here, so this is the
       first thing a new creator sees after the form — "No scripts yet." alone
       named the state and left them to work out the next move. */
    host.innerHTML = `<div class="empty lib-empty">
      ${emptyDemo()}
      ${/* No explanatory line under the heading: the little animation above it
            already shows a link going in and a script coming out, and the
            button says what pressing it does. The sentence restated both. */""}
      <p><strong>No scripts yet.</strong></p>
      <div class="bp-actions"><button type="button" class="btn" id="brand-empty-cta">Create first script</button></div>
    </div>`;
    // Carries the brand through, the same way the + in the Scripts header does:
    // standing in a company is already the answer to "who is this for", so the
    // composer should not ask again. Sent with nothing ticked, an account with
    // more than one named brand met a refusal on its very first send.
    host.querySelector("#brand-empty-cta").addEventListener("click", () => {
      COMPOSE_FOR = new Set([b.id]);
      go({ kind: "new" });
    });
    return;
  }
  // Same backfill the Library and Trash run — a creator sitting on a brand
  // page never triggered it, so a standalone card could only heal by
  // visiting another view.
  hydrateStale();
  /* The bar is rendered ONCE and the grid repainted underneath it. Rebuilding
     the <input> on every keystroke is what the Library's own re-focus dance
     exists to paper over; not rebuilding it is better than repairing it. */
  host.innerHTML = `
    ${list.length >= LIB_SEARCH_AT ? findBarHtml({
      id: "ad", q: AD_Q, sort: AD_SORT, sorts: ["new", "old", "az"],
      placeholder: "search titles, hooks, captions", brief: "search scripts",
      what: "scripts",
    }) : ""}
    <div id="ad-grid"></div>`;
  wireFindBar("ad", () => paintScriptGrid(b),
    (v) => { AD_Q = v; }, (v) => { AD_SORT = v; });
  paintScriptGrid(b);
}

/** Just the grid — so a keystroke in the search box does not rebuild the box
    underneath the cursor. Same split as renderLibrary / paintLibraryList. */
function paintScriptGrid(b) {
  const host = document.getElementById("ad-grid");
  if (!host) return;
  const all = brandScripts(b);
  const q = AD_Q.trim();
  const shown = findSort(
    q ? all.filter((a) => findMatch(scriptHay(a), q)) : all,
    AD_SORT, (a) => entryLabel(a));

  const count = document.getElementById("ad-count");
  if (count) count.textContent = shown.length === all.length ? "" : `${shown.length} of ${all.length}`;

  if (!shown.length) {
    host.innerHTML = findEmptyHtml(q, "ad");
    const clear = document.getElementById("ad-clear");
    if (clear) clear.addEventListener("click", () => {
      AD_Q = "";
      const box = document.getElementById("ad-q");
      if (box) { box.value = ""; box.focus(); }
      paintScriptGrid(b);
    });
    return;
  }

  host.innerHTML = `<div class="bp-list script-grid">${
    shown.map((a) => adaptationHtml(a, b.name)).join("")}</div>`;
  wireAdaptationCards(host);
  paintEta(host);          // etaBlockHtml only ships the skeleton — see paintEta
}

/* Everything an adaptation card can do, wired against whatever host it was
   rendered into. Extracted from renderScripts because the Library renders
   cards too: an ORIGINAL script belongs to no brand, so no brand page can list
   it, and before this it was written, stored, and visible nowhere. */
/** THE SCROLLER, found rather than assumed. It is NOT the same element at every
 *  width: .pane-scroll carries overflow-y:auto, but on a phone .shell is a
 *  column with no height cap, so that box never actually scrolls
 *  (scrollHeight === clientHeight) and the DOCUMENT does — the same fact that
 *  forced .pane-head to position:static under 820px. Testing for a box that
 *  really scrolls covers both without hardcoding the breakpoint a third time. */
function scrollerFor(el) {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return document.scrollingElement || document.documentElement;
}

/** THE BOX A STICKY ELEMENT PINS TO — its nearest ancestor that is a scroll
 *  container AT ALL (overflow other than visible/clip), whether or not that box
 *  has anything to scroll. That is the CSS rule, and it is not scrollerFor()'s
 *  question: .pane-head is position: sticky inside #pane-scroll at every width
 *  above 820px, but while .shell is uncapped #pane-scroll never moves, the
 *  DOCUMENT does, and the header scrolls away with the page. Computing
 *  `position === "sticky"` alone therefore said "pinned" about a header that
 *  was off-screen. Measured 2026-09-12 at 1440x900 against the real stylesheet:
 *  every opened card landed 96px below the top of the viewport, with the
 *  previous row of tiles showing in the gap (114px at 844x390). */
function stickyBoxOf(el) {
  for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (!/^(visible|clip)$/.test(cs.overflowY) || !/^(visible|clip)$/.test(cs.overflowX)) return n;
  }
  return document.scrollingElement || document.documentElement;
}

/** How much of the top of `scroller` is covered by a pinned .pane-head: its
 *  height (plus its `top`) when it is sticky AND pins to this very scroller,
 *  otherwise 0. Asked of the computed style and the tree, never of the viewport
 *  width, so it follows app.css — including the day .shell is capped and
 *  #pane-scroll becomes the scroller, when the header really does pin. */
function pinnedHeadOver(scroller) {
  const head = document.querySelector(".pane-head");
  if (!head) return 0;
  const cs = getComputedStyle(head);
  if (cs.position !== "sticky" || stickyBoxOf(head) !== scroller) return 0;
  return Math.round(head.getBoundingClientRect().height + (parseFloat(cs.top) || 0));
}

/* THE LANDING IN FLIGHT, if any. One at a time: a second open supersedes the
   first. `card` outlives the flight so the toggle that shuts it can release the
   spacer and an orientation change can put it back; `touched` records that a
   person has scrolled, tapped or pressed a key since it landed. */
const LAND = { card: null, scroller: null, stop: null, touched: false };

/** THE REACH SPACER. A card near the end of a list cannot put its top at the
 *  top of the screen: scrollTo clamps at the maximum, so a short card in the
 *  last row stopped wherever the maximum happened to be. This empty box, the
 *  last child of #pane-scroll (after the footer), is grown to EXACTLY the
 *  shortfall while such a card is open and is 0px the rest of the time — so
 *  there is never standing dead space, only the least needed to land one card.
 *  It sits in #pane-scroll rather than #pane-body so renderPane()'s wholesale
 *  rebuild of #pane-body cannot take it away mid-read and clamp the offset that
 *  renderPane() is about to restore. Height is set through CSSOM (CSP). */
function landSpacer() {
  const pane = document.getElementById("pane-scroll");
  if (!pane) return null;
  let sp = pane.querySelector(":scope > .land-spacer");
  if (!sp) {
    sp = document.createElement("div");
    sp.className = "land-spacer";
    sp.setAttribute("aria-hidden", "true");
    pane.appendChild(sp);
  }
  return sp;
}
const spacerH = (sp) => (sp ? parseFloat(sp.style.height) || 0 : 0);

/** Stop any landing in flight and give back the reach space. Called when the
 *  view changes (go()) and when the landed card is closed. */
function releaseCardLanding() {
  if (LAND.stop) LAND.stop();
  LAND.card = null;
  LAND.scroller = null;
  const sp = document.querySelector("#pane-scroll > .land-spacer");
  if (sp) sp.style.height = "0px";
}

/** Bring an opened card's top edge to the top of the screen, and keep it there
 *  until the layout has stopped moving.
 *
 *  Owner, 2026-08-18: "when i open a script have it auto scroll to the top of
 *  the expanded card". Owner, 2026-09-12: "No matter what orientation on the
 *  screen I'm at, when I click a script that's in a brand or library (wherever
 *  it is), make sure that it auto-scrolls to the very top of the expanded view
 *  for each card." The 2026-08-18 version was one smooth scrollTo aimed from a
 *  single measurement, and it missed in four measured ways:
 *
 *  1. IT MEASURED BEFORE THE CARD ABOVE CLOSED. rAF runs BEFORE the `toggle`
 *     event whose handler enforces one-script-open-at-a-time (measured: click
 *     at 25ms, measurement at 33ms, toggle at 34ms). With a script open above,
 *     the clicked card then jumped up by that script's whole height while the
 *     scroll ran on to the old number: -1109px at 1440x900, -1974px at 390x844.
 *     This is started from the clicked card's own toggle instead (see
 *     wireCardLanding), and re-aims every frame, so anything that moves the
 *     card while it travels is followed rather than overshot.
 *  2. IT SUBTRACTED A HEADER THAT WAS NOT THERE — see stickyBoxOf().
 *  3. A CARD NEAR THE END COULD NOT REACH — see landSpacer().
 *  4. TRASH, AND THE SCRIPT ROWS INSIDE A LIBRARY ENTRY, WERE NEVER WIRED —
 *     see wireCardLanding().
 *
 *  THE SCROLLER IS FOUND BY PROBING. scrollerFor() tests for real overflow, and
 *  on a short list nothing overflows yet — so it answered "the document" even
 *  where #pane-scroll is the box that will scroll once the spacer exists. The
 *  spacer is set to one viewport for the length of one synchronous read (no
 *  frame is painted in between) so whichever box genuinely scrolls reveals
 *  itself, then set to what is really needed.
 *
 *  HANDS OFF. Any wheel, touch, pointer press or key while it is travelling
 *  ends it where it is — a person scrolling wins. `instant` lands in one step
 *  (reduced motion, or an orientation change, where the page has just
 *  reflowed under the reader anyway). */
function scrollCardToTop(card, { instant = false } = {}) {
  if (LAND.stop) LAND.stop();
  const sp = landSpacer();
  if (sp) sp.style.height = `${window.innerHeight}px`;
  const scroller = scrollerFor(card);
  if (sp) sp.style.height = "0px";
  const isDoc = scroller === document.scrollingElement || scroller === document.documentElement;
  const still = instant || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior = still ? "auto" : "smooth";

  // Where the scroller must stand for the card's top to sit under whatever is
  // pinned over it; grows the spacer by exactly the shortfall.
  const aim = () => {
    const base = isDoc ? 0 : scroller.getBoundingClientRect().top + scroller.clientTop;
    const want = Math.max(0, Math.round(scroller.scrollTop + card.getBoundingClientRect().top
      - base - pinnedHeadOver(scroller)));
    if (sp) {
      const have = spacerH(sp);
      const natural = scroller.scrollHeight - scroller.clientHeight - have;
      const need = Math.max(0, want - natural);
      if (need !== have) sp.style.height = `${need}px`;
    }
    return want;
  };

  /* A REPAINT MID-FLIGHT. renderPane() rebuilds #pane-body wholesale and
     restoreDisclosures() re-opens this card as a NEW node — and renderPane()'s
     scrollTop write cancels the browser's smooth scroll on the way. Follow the
     twin (the open copy with the same id nearest to where this one was: "By
     brand" can hold several copies of one video) and keep going. */
  const key = card.dataset.adid ? `[data-adid="${CSS.escape(card.dataset.adid)}"]`
    : card.dataset.lid ? `[data-lid="${CSS.escape(card.dataset.lid)}"]`
    : card.dataset.oid ? `[data-oid="${CSS.escape(card.dataset.oid)}"]` : "";
  let lastTop = card.getBoundingClientRect().top;
  const twin = () => {
    if (!key) return null;
    let best = null;
    let gap = Infinity;
    document.querySelectorAll(`details.bp-item${key}[open]`).forEach((d) => {
      if (!d.matches(LAND_CARDS)) return;
      const g = Math.abs(d.getBoundingClientRect().top - lastTop);
      if (g < gap) { best = d; gap = g; }
    });
    return best;
  };

  let target = aim();
  scroller.scrollTo({ top: target, behavior });
  let deadline = performance.now() + 1500;
  let calm = 0;
  let idleOff = 0;
  let repaint = 0;
  let last = scroller.scrollTop;
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    if (LAND.stop === stop) LAND.stop = null;
  };
  /* RE-AIM ONLY FOR TWO REASONS: the card moved against the page, or a repaint
     replaced it. A scroll that something else caused moves the page and the
     card together, leaves the target where it was, and is never chased back
     (measured: a scrollTo(300) issued 120ms into a landing stayed at ~300).
     AFTER A REPAINT THE SCROLL IS RESTARTED ONCE IT HAS SAT STILL FOR TWO
     FRAMES, not at once. Measured 2026-09-12 (Brave 153): once a scrollTop write
     has interrupted a smooth scroll, a new smooth scrollTo to the SAME target in
     the same or the next task is ignored (600 -> 903 of 1500), while the same
     call two frames later arrives (-> 1500). renderPane() makes exactly that
     write. The window is 30 frames, so this can never become a standing fight. */
  const tick = () => {
    if (!card.isConnected) {
      const next = twin();
      if (!next) return stop();
      card = next;
      LAND.card = next;
      repaint = 30;
      deadline = performance.now() + 1500;
    }
    if (!card.open) return stop();
    lastTop = card.getBoundingClientRect().top;
    const next = aim();
    const st = scroller.scrollTop;
    const idle = Math.abs(st - last) < 0.5;
    idleOff = idle && Math.abs(st - next) > 1 ? idleOff + 1 : 0;
    if (Math.abs(next - target) > 1 || (repaint > 0 && idleOff >= 2)) {
      target = next;
      scroller.scrollTo({ top: target, behavior });
      calm = 0;
      idleOff = 0;
    }
    if (repaint > 0) repaint -= 1;
    calm = idle && Math.abs(st - target) <= 1 ? calm + 1 : 0;
    last = st;
    if (calm >= 6 || performance.now() > deadline) return stop();   // on target and still for ~0.1s
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  LAND.card = card;
  LAND.scroller = scroller;
  LAND.touched = false;
  LAND.stop = stop;
}

/** WHICH CARDS LAND, AND WHEN. Wired ONCE, on the document, like wireHandsOff —
 *  so every place a script card is drawn is covered by construction, including
 *  Trash (renderTrash never called wireAdaptationCards, so it never had the
 *  scroll) and the script rows and "Original script" row inside a Library entry
 *  (the old selector only reached direct children of .script-grid).
 *
 *  A CLICK ASKS; THE CARD'S OWN TOGGLE ANSWERS. The click is what proves a
 *  person did it — Enter and Space on a focused <summary> dispatch one too — and
 *  a <details open> inserted by innerHTML, restoreDisclosures() after a
 *  live-sync repaint, keepOpenAll(), a finishing script held open by
 *  `justReady`: none of those click, so none of those scroll. The toggle is
 *  what proves the open actually happened and that the one-at-a-time handlers
 *  (which run on that same toggle) have shut whatever they were going to shut;
 *  one frame later the layout is final enough to aim at. A click whose default
 *  was prevented (the Trash bin, Restore) or that started on a link or button
 *  inside the summary never asks. An ask that no toggle answers within a
 *  second expires, so a stale one can never fire later on a programmatic open.
 *
 *  Bubble phase for the click, so a handler that stops propagation keeps the
 *  card still exactly as it did before; capture phase for `toggle`, which does
 *  not bubble. */
/* .trash-rows since 2026-09-15: the APP GLASS pass turned Trash from a
   .script-grid into rows, which silently took deleted scripts out of this
   list, so opening one stopped landing at its top. */
const LAND_CARDS = ".script-grid > details.bp-item, .lib-scripts > details.bp-item, .trash-rows > details.bp-item";
let LAND_ASK = null;
let LAND_WIRED = false;
function wireCardLanding() {
  if (LAND_WIRED) return;
  LAND_WIRED = true;
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented) return;
    const sum = e.target.closest && e.target.closest("summary");
    const card = sum && sum.parentElement;
    if (!card || !card.matches(LAND_CARDS) || card.open) return;
    if (e.target.closest("a, button, input, textarea")) return;
    LAND_ASK = { card, at: performance.now() };
  });
  document.addEventListener("toggle", (e) => {
    const card = e.target;
    if (card === LAND.card && !card.open) releaseCardLanding();
    if (!LAND_ASK || LAND_ASK.card !== card) return;
    const fresh = performance.now() - LAND_ASK.at < 1000;
    LAND_ASK = null;
    if (!fresh || !card.open) return;
    /* A card opened by hand starts at the top of its script as well as at the
       top of the screen: a column scrolled on a previous visit would otherwise
       open half-way down. Only here — never on a repaint's re-open and never on
       the orientation re-landing, where the reader's place in the column is
       exactly what should survive. */
    card.querySelectorAll(".ref-main").forEach((m) => { m.scrollTop = 0; });
    requestAnimationFrame(() => { if (card.open) scrollCardToTop(card); });
  }, true);

  /* A PERSON TOUCHING THE PAGE ends a landing in flight — where it is, not
     where it was going: stopping the frame loop alone leaves the browser's own
     smooth scroll running to the old target (measured: a wheel 90ms into a
     landing changed nothing), so the scroller is told to stay put, which
     cancels that animation before the wheel's own scroll is applied. It also
     marks the landed card as the reader's again, so an orientation change
     will not move it. */
  const hands = () => {
    LAND.touched = true;
    if (!LAND.stop) return;
    LAND.stop();
    const s = LAND.scroller;
    if (s) s.scrollTo({ top: s.scrollTop, behavior: "auto" });
  };
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach((t) =>
    addEventListener(t, hands, { capture: true, passive: true }));

  /* GIVE THE REACH SPACE BACK once the reader has scrolled far enough up that
     none of it is on screen — shrinking something wholly below the fold moves
     nothing. Capture phase, because #pane-scroll's scroll does not bubble. */
  document.addEventListener("scroll", () => {
    const sp = document.querySelector("#pane-scroll > .land-spacer");
    const s = LAND.scroller;
    if (LAND.stop || !sp || !s || !spacerH(sp)) return;
    if (s.scrollTop + s.clientHeight <= s.scrollHeight - spacerH(sp)) sp.style.height = "0px";
  }, { capture: true, passive: true });

  /* ROTATION. A phone turned sideways re-flows every card, and the grid's
     column count with it, so the card that was at the top is not any more.
     Put it back — in one step — but only if nobody has touched the page since
     it landed: someone who has scrolled on is reading somewhere else. */
  window.matchMedia("(orientation: portrait)").addEventListener("change", () => {
    const card = LAND.card;
    if (!card || LAND.touched || !card.isConnected || !card.open) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (card.isConnected && card.open && !LAND.touched) scrollCardToTop(card, { instant: true });
    }));
  });
}
wireCardLanding();

/* NO RING WHEN THE PASTE BOX IS CLICKED (owner, 2026-09-15: "get rid of this
   outline once i click on the input box"). A text input matches :focus-visible
   on a mouse click as well as on Tab, so CSS alone cannot tell the two apart.
   A pointer press inside a .composer-row marks it .pointer-focused until the
   field loses focus; app.css drops the ring for that class. Keyboard focus
   (Tab) never gets the class, so it keeps the 2px ring the /accessibility/ page
   promises. A click also ends the autofocus ring on New script. */
document.addEventListener("pointerdown", (e) => {
  const row = e.target.closest && e.target.closest(".composer-row");
  if (!row) return;
  row.classList.add("pointer-focused");
  row.classList.remove("autofocused");
  const input = row.querySelector("input");
  const clear = () => row.classList.remove("pointer-focused");
  if (input) input.addEventListener("blur", clear, { once: true });
}, { capture: true, passive: true });

function wireAdaptationCards(host) {
  if (!host) return;
  stopSummaryLinks(host);
  host.querySelectorAll(".ad-prompt").forEach((btn) => btn.addEventListener("click", () => {
    const a = (ME.adaptations || []).find((x) => x.id === btn.dataset.adid);
    if (a) openPrompter(a);
  }));

  /* ONE SCRIPT OPEN AT A TIME. A script runs to a couple of screens, so two
     expanded at once meant scrolling through the first to discover the second
     — and in the Library, where each entry can hold a script per brand, three
     open at once buried the page.

     Wired per-element rather than delegated: the `toggle` event does not
     bubble. Scoped to [data-adid] so it closes SCRIPTS only — the Library
     entries around them are .bp-item too, and folding those would shut the
     video you are reading inside. Assigning .open re-fires toggle on the ones
     being closed, but they exit on the !d.open guard, so there is no loop.

     WRITING CARDS ARE EXEMPT, BOTH WAYS. The rule exists because a finished
     script runs to a couple of screens. A card that is still writing holds a
     mark, a phase and an estimate — four lines — so it crowds nothing and
     closing it hides the only thing it has to say. Measured 2026-08-18: a
     <details open> inserted by innerHTML DOES fire toggle on insertion, so
     without this exemption the first writing card's own toggle shut the second
     one, and two companies sent together showed one clock instead of two. */
  const cards = [...host.querySelectorAll("details.bp-item[data-adid]")];
  const writing = (el) => {
    const a = (ME.adaptations || []).find((x) => x.id === el.dataset.adid);
    return !!(a && isWriting(a));
  };
  cards.forEach((d) => d.addEventListener("toggle", () => {
    if (!d.open) { stopRefVideos(d); undockRefMini(d); return; }   // a collapsed card must not keep talking, or keep floating
    if (writing(d)) return;            // a clock opening must not shut your script
    cards.forEach((other) => {         // and your script opening must not shut a clock
      if (other !== d && !writing(other)) other.open = false;
    });
  }));

  host.querySelectorAll(".ad-copy").forEach((btn) => btn.addEventListener("click", async () => {
    const a = ME.adaptations.find((x) => x.id === btn.dataset.adid);
    if (!a) return;
    try {
      await navigator.clipboard.writeText(
        btn.dataset.orig ? originalText(a) : scriptText(a));
      /* Swap the ICON, not the text. This button used to say "Copy script" and
         confirmed by setting textContent — which on an icon button replaces the
         svg with a word and leaves it permanently wrong, because the restore
         put the old label back rather than the drawing. Remember innerHTML,
         show a tick, put the drawing back. */
      const face = btn.innerHTML;
      btn.innerHTML = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        ><path d="M20 6L9 17l-5-5"/></svg>`;
      btn.classList.add("ok");
      setTimeout(() => { btn.innerHTML = face; btn.classList.remove("ok"); }, 1400);
    } catch { /* clipboard denied */ }
  }));

  /* THE ORIGINAL, PLAYING: follow the playhead, keep it in view, and let a
     click on a section jump the video there. One block because all three
     read the same `vid`/`lis`/`times` per panel. */
  host.querySelectorAll("video.ref-video[data-refvid]").forEach((vid) => {
    /* THE BEATS BESIDE THE PLAYER. The player lives in the panel; the beats
       live in .ref-main, its SIBLING inside .ref-split — so the scope is the
       split, not the panel.
       Read off the rendered <li>s, and only the ones that actually carry a
       data-t: a beat whose `t` would not parse simply is not a target, and its
       seconds fold into the beat before it. That is a highlight that lingers,
       never one that lands in the wrong place.
       ONE TRACK PER LIST (REF_TRACKS). Beside a brand script that is the lynxr
       script's single ol.bp-notime, exactly as before. Beside the original
       script (2026-09-15, when the video started docking there too) it is the
       transcript's ol.bp-orig and the shot list's: each lights its own current
       card, and only the FIRST track present — the words, or the shots when
       there are no words — moves the column, so two follows never fight. */
    const split = vid.closest(".ref-split");
    const tracks = (split ? [...split.querySelectorAll(REF_TRACKS)] : [])
      .map((ol) => [...ol.querySelectorAll(":scope > li.bp-beat[data-t]")])
      .filter((lis) => lis.length)
      .map((lis) => ({ lis, times: lis.map((li) => Number(li.dataset.t) || 0), idx: -1 }));

    /* timeupdate fires ~4x a second. MOVE A CLASS, never re-render: this list
       is built by innerHTML and rebuilding it four times a second would
       destroy the focus ring, any live text selection and every seek
       handler. loadedmetadata paints the opening highlight and nothing else —
       it fires with nobody watching. */
    /* `follow` is the whole difference between painting the highlight and moving
       the page. Painting is always right; moving is right only when playback or a
       person's own seek put the playhead there. loadedmetadata fires on every
       fresh <video> — first render and every repaint, open card or shut — and
       following it is what scrolled a reading creator to the footer. */
    const mark = (follow) => tracks.forEach((tr, n) => {
      const { lis } = tr;
      const i = refIndexAt(tr.times, vid.currentTime);
      if (i === tr.idx) return;
      if (lis[tr.idx]) {
        lis[tr.idx].classList.remove("on");
        lis[tr.idx].removeAttribute("aria-current");
      }
      tr.idx = i;
      if (lis[i]) {
        lis[i].classList.add("on");
        lis[i].setAttribute("aria-current", "true");
        if (follow && n === 0) followScriptBeat(lis[i]);
      }
    });
    /* A seek can land between two timeupdates, and `play` after a repaint-
       restored currentTime fires no timeupdate until the first frame
       decodes. `ended` deliberately does NOT clear the highlight — the last
       section staying lit reads better than everything going dark at 0:00
       of nothing. */
    vid.addEventListener("timeupdate", () => mark(!vid.paused));
    vid.addEventListener("seeked", () => mark(refSeekWasAsked(vid)));
    vid.addEventListener("play", () => mark(true));
    vid.addEventListener("loadedmetadata", () => mark(false));

    /* ONE AT A TIME, across the whole pane — the rule the iframe player
       already had. A second video starting must silence the first. */
    vid.addEventListener("play", () => stopRefVideos(document, vid));

    /* The bar. Last, so the highlight wiring above is attached first; order
       does not affect correctness, only readability. */
    wireRefControls(vid);
  });

  /* AUTO-SCROLL, HANDS OFF WHEN A PERSON IS SCROLLING THEMSELVES — wired ONCE,
     on the document, in the capture phase. It used to hang off each
     details.ref-panel, which was right while the thing being followed lived
     inside that panel. The beats live in .ref-main, and since 2026-09-12 the
     box that scrolls them during playback is .ref-main itself, capped beside
     a playable clip at >=1180px (see followScriptBeat). A wheel over the
     column — or anywhere else — has to arm hands-off, or follow would pull
     the script back mid-read. Once, because wireAdaptationCards runs on every
     repaint and document outlives every one of them. */
  wireHandsOff();

  /* The floating corner player. Rebuilt per repaint, and it disconnects the
     previous observer itself — see wireRefMini. */
  wireRefMini(host);

  /* CLICK A BEAT, JUMP THE VIDEO THERE. Delegated on the split, guarded on the
     selection — these are lines a creator copies by hand, and a drag-select
     that ends inside a beat must not also move the video.
     ORDERING THAT MAKES HANDS-OFF WORK, unchanged from the section version:
     the document pointerdown above arms the hands-off window, then seekRefTo
     clears it — so a click on a beat always ends with follow re-armed. */
  host.querySelectorAll(".ref-split").forEach((split) => {
    const vid = split.querySelector("video.ref-video");
    if (!vid) return;              // no clip: nothing to seek, no affordance
    /* The affordance is added HERE rather than in beatRow, because beatRow
       cannot know whether this card has a playable clip — one live record is
       age-gated and has none, and "Jump the video to 0:04" on a card with no
       video is a lie. Class and title only; no inline style (CSP). */
    split.querySelectorAll(`${REF_TRACKS} > li.bp-beat[data-t]`)
      .forEach((li) => {
        li.classList.add("bp-seekable");
        li.title = `Move the video to ${lengthLabel(Number(li.dataset.t) || 0) || "0:00"}`;
      });
    split.addEventListener("click", (e) => {
      if (e.target.closest("button, a, textarea, input, .ref-play, .bnote")) return;
      /* An editable value still seeks — the caret and the playhead landing on
         the same beat is the point — but a click that is REFINING a selection
         inside one must not yank the video. The collapsed-selection test below
         covers the drag case; this covers a second click inside a field the
         creator is already in. */
      if (e.target.closest("[data-edit]") && document.activeElement === e.target) return;
      const li = e.target.closest("li.bp-beat[data-t]");
      if (!li) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      seekRefTo(vid, Number(li.dataset.t) || 0);
    });
  });

  /* CLOSING "The original" STOPS ITS VIDEO. Wired per-element because `toggle`
     does not bubble — the same reason the one-script-at-a-time rule below is.
     data-refid, matching openDisclosures: this panel is keyed separately from
     the script card it sits beside. */
  host.querySelectorAll("details.ref-panel[data-refid]").forEach((d) =>
    d.addEventListener("toggle", () => { if (!d.open) { stopRefVideos(d); undockRefMini(d); } }));

  host.querySelectorAll(".ad-retry").forEach((btn) => btn.addEventListener("click", () => {
    const a = ME.adaptations.find((x) => x.id === btn.dataset.adid);
    if (!a) return;
    a.status = "queued";
    // `noteKind` goes with the note it classified — left behind, a re-queued
    // card that fails a second time on a different step would show the FIRST
    // run's chip wording.
    delete a.note; delete a.noteKind; delete a.attemptedAt;
    // A creator's Try again starts a fresh retry window — without this an entry
    // already at 12 passes is final again after one failure.
    delete a.fetchFail; delete a.retrying; delete a.fetchClass; delete a.passes; delete a.final; delete a.finalWhy;
    // `phase` and `phaseAt` belong to the run that FAILED. Left behind, the
    // re-queued card shows that run's progress — "finding the format", with a
    // clock counting from a timestamp minutes old — until the worker happens to
    // overwrite it, which reads as a script already well underway when nothing
    // has started. Clear them with the rest of the failed attempt's state.
    delete a.phase; delete a.phaseAt;
    save(); renderSide(); renderPane();
    say("Re-queued — it'll be picked up on the next pass.", "good");
  }));
  /* The .ad-again handler lived here — "run it again", a second model pass over
     the same video. Removed with its button: it spent a script from the
     allowance to produce a different-but-equivalent answer, and editing by hand
     covers the real need for nothing. Its `force: true` flag went with it — see
     queueAdaptation, which now enforces one script per video per brand with no
     way around it. */

  /* EDITING, IN PLACE, SAVED AS IT IS TYPED (owner, 2026-11-02: "get rid of the check line, and just when they edit it,
     it saves automatically" — the per-line tick of 2026-08-25 is gone; plan ~/.claude/plans/autosave-edits.md).

     Nothing here calls the API, spends from the allowance, or can fail on its own: every keystroke is applied to ME and
     copied to this device (editDraftPut), and flushEdits() writes the row a moment later (AUTOSAVE, near save()).
     Leaving the line saves at once; Enter and Escape both leave it. There is no per-line discard: the way back is the
     browser's undo while the caret is in the line, and the card's revert to the script as written.
     The DOM is never rewritten under the caret: what is stored is the tidy, collapsed text, and the line is tidied on
     screen only once it is left. */
  let refreshRevertBtn = () => {};   // replaced below, once host is known
  const beatsOf = (adid) => {
    const a = ME.adaptations.find((x) => x.id === adid);
    return a && a.adaptation ? a : null;
  };
  const keepOpenAll = (adid) => {
    host.querySelectorAll(`.lib-item, details`).forEach((d) => {
      if (d.querySelector(`[data-adid="${CSS.escape(adid)}"]`)) d.open = true;
    });
  };
  const norm = LynxrProduct.normalizeEditText;

  /* THE SCRIPT AS IT WAS WRITTEN, kept the first time a line changes and never again. Nothing upstream stores one — the
     worker writes `adaptation` and an edit overwrites it in place — so without this snapshot "revert to the original"
     has nothing to revert to. Taken at the LAST moment before the first mutation, so it is the delivered script, not a
     half-edited one. Its presence is also what decides whether the revert button is offered at all. */
  const keepPristine = (a) => {
    LynxrProduct.keepPristine(a);
  };
  /** The stored value a line shows. Looked up fresh every time: a pull may have replaced ME since the card was drawn. */
  const storedOf = (a, el) => el.dataset.edit === "beat"
    ? String(((a.adaptation.beats || [])[Number(el.dataset.beat)] || {})[el.dataset.field] ?? "")
    : String(a.adaptation[el.dataset.field] ?? "");
  /** One keystroke: into ME and onto the device, then a save soon. */
  const editInput = (el) => {
    const a = beatsOf(el.dataset.adid);
    if (!a) return;
    const val = norm(el.textContent);
    if (val === norm(storedOf(a, el))) return;            // a caret move, or typed back to what is stored
    keepPristine(a);
    if (el.dataset.edit === "beat") {
      const b = (a.adaptation.beats || [])[Number(el.dataset.beat)];
      if (!b) return;
      b[el.dataset.field] = val;
    } else {
      a.adaptation[el.dataset.field] = val;
      /* The hook-rules line (hookCheckHtml) scored the OLD words, so it goes the moment the hook changes; a repaint
         brings it back only if the words are put back exactly (hookCheckHtml compares them). */
      if (el.dataset.field === "hook") {
        const hcl = el.closest(".bp-hook")?.nextElementSibling;
        if (hcl && hcl.classList.contains("bp-hookcheck")) hcl.remove();
      }
    }
    a.editedAt = new Date().toISOString();
    editDraftPut(a);
    paintEditState(a.id, "saving");
    refreshRevertBtn(a);
    scheduleEditFlush();
  };
  /** Leaving a line: tidy it on screen, drop a beat whose every line is now empty, save now. */
  const editLeave = (el) => {
    editInput(el);
    const a = beatsOf(el.dataset.adid);
    if (!a) return;
    const shown = norm(el.textContent);
    if (el.textContent !== shown) el.textContent = shown;
    if (el.dataset.edit === "beat") {
      const i = Number(el.dataset.beat);
      const b = (a.adaptation.beats || [])[i];
      /* A beat left with every line empty is one the creator deleted by clearing it (the rule the old Save button
         applied). Its row is taken out here and the later rows renumbered rather than repainting: a repaint during the
         mousedown that moved focus would swallow the click that caused it. */
      if (b && !norm(b.say) && !norm(b.do) && !norm(b.show)) {
        a.adaptation.beats = a.adaptation.beats.filter((x) => x !== b);
        a.editedAt = new Date().toISOString();
        editDraftPut(a);
        el.closest("li.bp-beat")?.remove();
        host.querySelectorAll(`[data-adid="${CSS.escape(a.id)}"][data-beat]`).forEach((x) => {
          const k = Number(x.dataset.beat);
          if (k > i) x.dataset.beat = String(k - 1);
        });
        host.querySelectorAll(`.bp-insbeat[data-adid="${CSS.escape(a.id)}"]`).forEach((x) => {
          const k = Number(x.dataset.at);
          if (k > i) x.dataset.at = String(k - 1);
        });
      }
    }
    flushEdits();
  };

  host.querySelectorAll("[data-edit]").forEach((el) => {
    el.addEventListener("paste", (e) => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData("text/plain");
      document.execCommand("insertText", false, norm(t));
    });
    el.addEventListener("input", () => editInput(el));
    el.addEventListener("blur", () => editLeave(el));
    // Enter and Escape both leave the line, and leaving saves it.
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); el.blur(); }
    });
  });

  /* Adding a beat changes every later beat's index, so the card is rebuilt. Nothing typed is lost: every keystroke is
     already in ME (editInput), and the line being typed in was left, and saved, when the button was pressed. */
  const addBeatAt = (a, at) => {
    keepPristine(a);
    const beats = [...(a.adaptation.beats || [])];
    beats.splice(at, 0, { say: "", do: "Describe the shot", show: "" });
    a.adaptation.beats = beats;
    a.editedAt = new Date().toISOString();
    editDraftPut(a);
    paintEditState(a.id, "saving");
    flushEdits();
    renderPane(); keepOpenAll(a.id);
    // Land the caret in the line just added rather than making them find it.
    document.querySelector(`[data-adid="${CSS.escape(a.id)}"][data-beat="${at}"]`)?.focus();
  };
  host.querySelectorAll(".bp-addbeat").forEach((btn) => btn.addEventListener("click", () => {
    const a = beatsOf(btn.dataset.adid);
    if (a) addBeatAt(a, (a.adaptation.beats || []).length);
  }));
  host.querySelectorAll(".bp-insbeat").forEach((btn) => btn.addEventListener("click", () => {
    const a = beatsOf(btn.dataset.adid);
    const at = Number(btn.dataset.at);
    if (a && Number.isInteger(at) && at >= 0) addBeatAt(a, Math.min(at, (a.adaptation.beats || []).length));
  }));

  /* Bring the revert button into being the moment the first edit is confirmed,
     rather than waiting for a repaint that deliberately does not happen. */
  refreshRevertBtn = (a) => {
    if (!a.adaptationOrig) return;
    host.querySelectorAll(`.bp-icons:not(.bp-orig-icons)`).forEach((row) => {
      if (!row.querySelector(`[data-adid="${CSS.escape(a.id)}"]`)) return;
      if (row.querySelector(".ad-revert")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ghost icon-only ad-revert";
      b.dataset.adid = a.id;
      b.setAttribute("aria-label", "Revert to the script as written");
      b.title = "Revert to the script as written";
      b.innerHTML = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 4v4h4"/></svg>`;
      row.prepend(b);
      wireRevert(b);
    });
  };

  /* THROWS AWAY EVERY EDIT ON THIS SCRIPT, so it is armed rather than instant —
     the same two-click pattern as delete, and for the same reason (no
     confirm(): browsers suppress a repeated one and it returns false at once).
     `adaptationOrig` is kept afterwards, not cleared: reverting twice is a
     no-op rather than a way to lose the original. */
  function wireRevert(btn) {
    armDelete(btn, "Revert edits", async () => {
      const adid = btn.dataset.adid;
      clearTimeout(EDIT_T); EDIT_T = null;
      editDraftDrop(adid);                 // nothing may lay the edits back over the reverted script (AUTOSAVE)
      await EDIT_FLYING;                   // an autosave already out lands first, so the revert is the last write
      const a = ME.adaptations.find((x) => x.id === adid);   // looked up after the wait: a pull may have replaced ME
      if (!a || !a.adaptationOrig) return;
      a.adaptation = JSON.parse(JSON.stringify(a.adaptationOrig));
      delete a.editedAt;
      save({ now: true });
      renderPane(); keepOpenAll(a.id);
      say("Back to the script as written.", "good");
    });
  }
  host.querySelectorAll(".ad-revert").forEach(wireRevert);

  host.querySelectorAll(".ad-del").forEach((btn) => armDelete(btn, "Delete script", () => {
    editDraftDrop(btn.dataset.adid);       // AUTOSAVE: a deleted script's draft must not come back
    trashAdaptations((x) => x.id === btn.dataset.adid);
    save(); renderSide(); renderPane();   // the video stays in the Library
  }));

  /* Turn an original script into a brand script. The video is already in the
     library, so this is the same "also write this for" move the finished cards
     offer — the only difference is that a creator who got here may have no
     brand yet, which is the moment asking for one is a favour rather than a
     toll gate.

     It re-runs the pipeline rather than reusing the source already stored on
     the entry. Reuse would be cheaper (~$0.05 against ~$0.13) and quicker, and
     is worth doing — but it means restructuring the paid worker, which is not
     something to ship untested. Filed in the handoff. */
  host.querySelectorAll(".ad-brandify").forEach((btn) => btn.addEventListener("click", () => {
    const a = ME.adaptations.find((x) => x.id === btn.dataset.adid);
    if (!a) return;
    const item = ME.library.find((l) => l.id === a.libraryId)
      || (a.sourceUrl ? ME.library.find((l) => l.canon === canonUrl(a.sourceUrl)) : null);
    if (!item) { say("That video isn't in your library any more.", "bad"); return; }

    const named = namedBrands();
    if (!named.length) {
      // No brand to write for yet — send them to make one. addBrand() lands on
      // the new brand with the website lookup open, and the video is still in
      // the Library waiting when they come back.
      say("Add a brand first — then write this for them.", "good");
      addBrand();
      return;
    }
    const spare = brandsWithout(item);
    if (!spare.length) {
      say("Every brand already has a script from this video.", "bad");
      return;
    }
    // One brand: no picker needed. Several: the Library row already lists them
    // as chips, so send them there rather than inventing a second picker.
    if (spare.length === 1) alsoWriteFor(item, [spare[0].id]);
    else { go({ kind: "library" }); say("Pick which brand to write it for.", "good"); }
  }));
}

// ---------- boot ----------
function renderAll() {
  // Land on New script. It is where the work happens — a brand page is a shelf
  // you visit to read what came back, not the thing you open the app to do.
  renderSide();
  renderPane();
  renderSyncBadge();
}

let unlocked = false;
function unlock() {
  if (unlocked) return;
  unlocked = true;
  document.getElementById("err").textContent = "";
  document.getElementById("gate").style.display = "none";
  document.getElementById("app").style.display = "block";
  if (HOME) enterApp();
  /* A brief link is waiting (lynxLinkLand): hold on the Lynx loader rather than flash New script while the roster
     answers. "loading" with AGENCY null draws renderLynx's loader without a second my_agency() request. */
  if (LYNX_LINK) { VIEW = { kind: "lynx", _lynxWait: true }; if (!AGENCY) AGENCY_STATE = "loading"; }
  renderAll();
  writeRoute(VIEW, "state");   // the first entry carries its view for Back; the URL is left alone (the link plan reads it)
  startLiveSync();
  // AFTER SIGN-IN. renderAll() has already painted the rail from the local
  // count; this repaints it with the server's the moment it answers. Not
  // awaited — a slow or missing RPC must not hold up the app opening.
  refreshAllowance();
  // Staff only, decided by the database (is_staff()). Not awaited, for the
  // same reason as refreshAllowance above.
  revealAgencySwitch();
  // Same shape, same reason: paints #nav-lynx in only once the roster answer
  // is back, for the ~1% of creators actually on it.
  // …and, when that answer is an open invite, the popup (once per page load).
  // The link wall reads the roster AND who this account is (a CM is never walled), so wait for both.
  const agencyReady = Promise.all([refreshAgency(), myRolesOnce()]).then(() => { renderSide(); if (!lynxLinkLandOnUnlock() && VIEW.kind === "lynx") renderPane(); openAgencyInvite(); });
  // Library and a saved script's folder depend on which brands have rows (Steps 8–9): repaint once the roster answers.
  agencyReady.then(() => { if ((VIEW.kind === "library" || VIEW.kind === "brand") && !editInFlight()) renderPane(); });
  // Setup answers are saved and the overlay decided AFTER renderAll(), which is where a pasted link has already been
  // sent: setup never delays the first script.
  setupAfterUnlock(agencyReady);
  // The plan first (it says whether this account is tracked, which decides the Posts link), then the tracked videos.
  refreshPlan().then(() => { renderSide(); paintHome(); refreshPosts(); maybeStartTour(); });
  refreshGifts();          // Invite friends (B12): not awaited, paints the menu item and the rail callout when it answers
  takeBillingReturn();
  takeInsightsReturn();
}

/* A NEW WEEKLY BRIEF WHILE THE APP SITS OPEN (plan creator-library-campaign-sections.md). Coming back to the tab re-reads
   my_agency() at most once every 5 minutes, roster creators only. It repaints only when the brands or briefs changed, so a
   playing video is not interrupted for nothing, and never mid-edit. A failed re-read keeps what was there (refreshAgency). */
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !unlocked || AGENCY_STATE !== "ready" || !hasAgency()) return;
  if (Date.now() - AGENCY_AT < 5 * 60e3) return;
  const sig = () => JSON.stringify([AGENCY?.state, lynxCampaigns().map((c) => [c.key, c.briefs.map((b) => b.id)])]);
  const before = sig();
  refreshAgency().then(() => {
    if (sig() === before) return;
    renderSide();
    if (["lynxcamp", "lynx", "library", "brand"].includes(VIEW.kind) && !editInFlight()) renderPane();
  });
});

/* BACK FROM STRIPE. billing-checkout sets success_url to /?billing=done,
   cancel_url to /?billing=cancelled and the portal's return_url to
   /?billing=portal — the creator app's own URL, because that is where the answer belongs.

   READ ONCE, THEN WIPED OFF THE ADDRESS BAR. A reload, a bookmark or a link
   pasted to a friend must never replay "payment went through": the flag is a
   one-shot fact about this navigation, not state. history.replaceState keeps
   the #fragment (an invite or confirmation link can carry one) and drops only
   this parameter, so nothing else riding the URL is lost.

   Runs after unlock() so the Plan view it opens has a session behind it. */
function takeBillingReturn() {
  const q = new URLSearchParams(location.search).get("billing");
  if (q !== "done" && q !== "cancelled" && q !== "portal") return;
  BILLING_RETURN = q;
  const u = new URL(location.href);
  u.searchParams.delete("billing");
  history.replaceState(null, "", u.pathname + u.search + u.hash);
  go({ kind: "plan" });
}

/* BACK FROM INSTAGRAM OR TIKTOK. insights-connect sends the browser to /?insights=connected&platform=instagram, or
   cancelled, failed or no_scope, the creator app's own URL, because that is where the answer belongs. Read once and wiped off the
   address bar (the same device as the billing return above: a reload or a pasted link must never replay "connected"); only the two
   parameters this uses are dropped and the #fragment is kept. Then Settings opens on the card, which says what happened. */
const INSIGHTS_RETURN_TEXT = {
  cancelled: ["Authorization was cancelled. Check your saved connections below.", ""],
  failed: ["This connection could not be confirmed. Check your saved connections below. If you granted access and no longer want it, remove Lynxr in the platform's connected-app settings.", "bad"],
  no_scope: ["The required account permissions were not granted. Review them and connect again if you agree.", "bad"],
};
async function takeInsightsReturn() {
  const q = new URLSearchParams(location.search);
  const v = q.get("insights");
  if (!INSIGHTS_APP_LIVE || !["connected", "cancelled", "failed", "no_scope"].includes(v)) return;
  const plat = PLAT_NAME[q.get("platform")] || "Your account";
  const ownerId=SB_UID,platform=q.get("platform");
  INSIGHTS_NOTE = v === "connected"
    ? { text: "Authorization returned. Checking the saved connection…", tone: "" }
    : { text: INSIGHTS_RETURN_TEXT[v][0], tone: INSIGHTS_RETURN_TEXT[v][1] };
  const u = new URL(location.href);
  u.searchParams.delete("insights");
  u.searchParams.delete("platform");
  history.replaceState(null, "", u.pathname + u.search + u.hash);
  go({ kind: "you" });
  const checked=await refreshInsights();
  if(v==="connected" && checked && ownerId===SB_UID && loadSession()?.user?.id===ownerId){
    const confirmed=INSIGHTS_ME?.connected?.some(c=>c.platform===platform&&c.status==="active");
    INSIGHTS_NOTE={text:confirmed?`${plat} has an active saved connection. Available observations are shown below.`:"No active connection was confirmed. Try connecting again.",tone:confirmed?"good":"bad"};paintInsightsCard();
  }
}

/* STAFF-ONLY LINK TO THE AGENCY APP (2026-09-14).
   Shown only when the database says this account is staff. is_staff() is the
   exact check every agency RLS policy uses, so the link cannot disagree with
   what the agency app will actually show. It is a CONVENIENCE, NOT THE GATE:
   /agencyonly/ opens for anyone, and a non-staff account reads zero rows
   there because RLS says so.

   Built here, not in HTML, so the agency path never appears in the markup
   of index.html (the public landing ships this same rail).

   THE TWO APPS KEEP SEPARATE SESSIONS: lynxr_creator_session here,
   lynxr_sb_session in app.js. The first switch on a browser shows that
   app's sign-in once; after that both stay signed in. Do NOT copy a session
   from one key to the other: Supabase refresh tokens are single-use, and a
   second holder using the same token more than 10 seconds later terminates
   the session in BOTH apps. */
async function revealAgencySwitch() {
  if (document.getElementById("nav-agency")) return;
  const roles = await myRolesOnce();         // offline, or neither function answers: no link
  // staff wins: a staff member who is also a CM or manager sees "Agency app"; a manager who is also a CM sees "Manager view"
  const staff = !!roles?.staff, cm = !!roles?.cm, manager = !!roles?.manager;
  const before = document.getElementById("nav-you");     // it joins the account menu, ahead of Settings
  if (!(staff || cm || manager) || !before || document.getElementById("nav-agency")) return;
  const a = document.createElement("a");
  a.className = "side-link";
  a.id = "nav-agency";
  a.setAttribute("role", "menuitem");
  a.tabIndex = -1;
  a.href = "/agencyonly/";
  a.innerHTML = `<svg class="side-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13l-3.5-3.5"/><path d="M20 16H7l3.5 3.5"/></svg><span class="side-label">${staff ? "Agency app" : manager ? "Manager view" : "CM view"}</span>`;
  before.parentNode.insertBefore(a, before);
}

/* SIGNED IN MEANS NO MARKETING. The sections are REMOVED, not hidden: site.js
   holds listeners on the bar, footer.js observes the marketing footer, and a
   hidden #lp-main still answers document.querySelector. Removing `home` also
   drops `.lp` semantics we never took on — see the Do-not list. */
function enterApp() {
  /* The marketing hero ships `interactive-widget=overlays-content` so a tap
     on the paste box cannot reflow the 100svh hero (see the meta's own
     comment in index.html). The APP needs `resizes-content` — it is what
     keeps the composer above the keyboard — so the handover is exactly here.
     A live setAttribute on the viewport meta applies immediately in every
     engine this app supports. */
  document.querySelector('meta[name="viewport"]')?.setAttribute("content",
    "width=device-width, initial-scale=1, maximum-scale=1, interactive-widget=resizes-content");
  document.body.classList.remove("home", "gate-on", "wl-page");
  /* Signed in: this device's waitlist spot link has done its job (home.js lands a signed-out visitor who holds one on the
     queue page). Forget it, so signing out later shows the landing, not a "you're in" page for an account that exists. */
  try { localStorage.removeItem("lynxr_wl_spot"); } catch { /* storage blocked: nothing kept to forget */ }
  window.LP_TEARDOWN?.();
  document.getElementById("lp-main")?.remove();
  document.querySelector(".lp-bar")?.remove();
}

/** Scripts are written off-page, so poll while the tab is visible and repaint
    only when something actually changed — and never mid-keystroke.

    The interval is adaptive: while this creator has something in the worker's
    queue, checking is cheap and the payoff (surfacing a finished script) is
    high, so poll every ~5s. Once the queue drains, back off to 60s — nothing
    is waiting to be noticed. A successful send kicks the loop immediately
    (each send site calls kickLiveSync() once its save() lands) rather than
    leaving it on whatever cadence it was idling at, which is what used to
    hand back 60–120s on the very send this exists to catch. The kick fires
    only after save() resolves, not from queueAdaptation itself — pull()
    replaces ME wholesale, and firing it while the new item is still
    unsaved would race the save and drop the item from local state. */
/* WHAT A REPAINT COULD ACTUALLY SHOW.
   While a script is in flight the worker re-stamps `claimedAt` every 45 seconds
   (the claim heartbeat), writes `phase`/`phaseAt` four times, and sets
   `attemptedAt`/`claimedBy` the moment it claims. Not one of those is read by
   any render path — `phase` reaches the screen only through etaFor(), which
   paintEta() re-runs in place — so comparing the raw JSON reported "something
   changed" and tore the pane down for a field nobody can see.

   A DENY list, not an allow list, on purpose: a field the worker starts writing
   tomorrow defaults to triggering a repaint, which is the safe direction to be
   wrong in. Adding a field here is a claim that no render reads it — check
   before you do.

   `status` is normalised because every render collapses queued and running
   through isWriting(): the claim changes the status string and changes nothing
   on screen. */
const SIG_BLIND = new Set(["phase", "phaseAt", "claimedAt", "claimedBy", "attemptedAt"]);
function paneSig() {
  return JSON.stringify({
    a: (ME.adaptations || []).map((a) => ({ ...a, status: isWriting(a) ? "queued" : a.status })),
    /* WHICH VIDEOS EXIST — ids only. Added 2026-08-19 alongside the
       tagged-video counter. pull() replaces ME wholesale, so a library row
       added or removed on another device moves nothing in ME.adaptations when
       that video has no scripts of its own; the rail's count, the Library list
       and its "Not scripted yet" block all read off exactly those rows, and
       none of them would have repainted. Ids rather than whole rows on
       purpose: a caption hydrating on another device still must not tear this
       pane down, and a title is not part of any count. */
    lib: (ME.library || []).map((l) => l.id),
  }, (k, v) => (SIG_BLIND.has(k) ? undefined : v));
}

let LIVE_STARTED = false;
let liveTimer = null;
let PANE_STALE = false;   // something changed while the creator was typing; repaint when they stop
let kickLiveSync = null;   // set once started; each successful send calls this after its save() lands
function startLiveSync() {
  if (LIVE_STARTED) return;
  LIVE_STARTED = true;
  const tick = async () => {
    clearTimeout(liveTimer);
    if (!SB_TOKEN || document.hidden) { schedule(); return; }
    if (SAVE_PENDING) { schedule(); return; }   // never pull over an unsaved edit
    const before = paneSig();
    try { await pull(); } catch { SYNC_OK = false; }
    renderSyncBadge();
    const editing = editInFlight();
    /* THE RAIL REPAINTS EVEN MID-KEYSTROKE; THE PANE WAITS ITS TURN.
       `editing` is only ever true for an INPUT/TEXTAREA/SELECT, and every one
       of those lives in the pane or the sign-in gate — the rail is buttons and
       text — so renderSide() cannot take the caret, the selection or the focus
       ring away from anything. It used to sit inside the guard with
       renderPane(), and that STRANDED the counts: `before` is re-read from the
       already-changed state on the next tick, so a script that finished while
       someone was typing in the search box was never re-detected and the rail
       stayed wrong until some unrelated render happened to run.
       renderPane() genuinely cannot run while editing — it replaces
       #pane-body and would destroy the field being typed in — so it keeps the
       guard, but the fact that it OWES a repaint is now remembered rather than
       forgotten, and it lands on the first tick after the caret leaves. */
    if (paneSig() !== before) {
      PANE_STALE = true;
      renderSide();                                  // counts, editing or not
    }
    if (PANE_STALE && !editing) { PANE_STALE = false; renderPane(); }
    onbMaybeWin();                                   // v2: the first script has landed -> its screen (once per account)
    /* THE `else if` THAT USED TO LIVE HERE REBUILT THE WHOLE PANE EVERY 2.5s.
       Its job was real — the overdue warning is a function of elapsed time, not
       of ME.adaptations, so something has to re-evaluate it — but renderPane()
       replaces #pane-body's innerHTML, which destroys every <details> in it.
       That was the blink, and it is why an expanded script collapsed on its
       own. paintEta() does the same job on the nodes already on screen without
       replacing one of them, and is cheap enough to run unconditionally.
       It touches only .bp-eta text and the rail's own widths, never a form
       control, so it is safe while `editing` — and `editing` is what protects
       the answer someone is typing into an .askbox-input from the repaint. */
    paintEta(document);
    renderSendOverlay();
    schedule();
  };
  const schedule = () => {
    clearTimeout(liveTimer);
    // 2500 while something is being written, so a finished script is visible
    // within half the old blind spot; the idle 60000 is untouched — this only
    // runs while a creator is actually watching a card write, not as a
    // standing cost.
    // PANE_STALE borrows the same 2500: a repaint that was held back because
    // the creator was typing has to land soon after they stop, and on the idle
    // clock alone it could sit there for a full minute. The fast cadence ends
    // the moment the repaint lands, so it costs nothing once nobody is typing.
    liveTimer = setTimeout(tick, (writingQueue().length || PANE_STALE) ? 2500 : 60000);
  };
  /* AFTER EVERY SUCCESSFUL SEND. All four send sites call this once their
     save() has landed (2830, 2881, 2917, 3559), which is exactly the moment the
     allowance can have moved, so the refresh rides along here rather than being
     repeated four times and forgotten on the fifth. */
  kickLiveSync = () => { clearTimeout(liveTimer); refreshAllowance(); tick(); };
  schedule();
  // COMING BACK TO THE TAB. The row is re-pulled here already; the allowance
  // is the other half of the same "what changed while I was away".
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    refreshAllowance();
    if (hasTracking()) refreshPosts();
    tick();
  });
}

// The gate does double duty: sign in, or create an account. One form, one
// extra field, so the two paths can't drift apart.
/* Three modes, one form: sign in, create an account, and set a new password
   after a reset link. "reset" is the odd one — the person is already
   authenticated by the link they clicked, so it asks for no email and no old
   password, only the replacement. */
/* Which version of the privacy policy a new account agreed to. Bump it when the
   policy changes in a way that matters — the date in privacy/index.html is the
   human version of the same thing. Old rows keep the version they accepted.

   IT DOES NOT RE-PROMPT ANYONE. It is stamped only onto accounts that have no record yet
   (consentStamp, oauthStart, resume) — so bumping it
   records the new wording for everyone who signs up FROM NOW ON and changes
   nothing for an existing creator: no banner, no dialog, no second agreement.
   Do not treat a bump here as consent re-taken. The policy's own "changes to
   this policy" section promises an email for a material change, and that email
   is the mechanism; this is only the label on it. */
const PRIVACY_VERSION = "2026-12-08";
/* The terms' version, from terms/index.html's "last updated" line. The sign-in card's agreement line
   names the terms too since 2026-09-25, so the record says which terms. Bump with that page's date. */
const TERMS_VERSION = "2026-11-20";

/* THE MERGED HOME. `/` hosts three layers in one document — #lp-main
   (marketing), #gate (auth) and #app (the app). HOME is false on any other
   page that loads this file, so every branch below is inert there. */
const HOME = !!document.getElementById("lp-main");
/* THE WAITLIST SWITCH IS THE MARKUP (plan waitlist-referral-queue step 9): index.html's #gate-wait. Revert that markup and
   every waitlist branch in this file goes quiet, so the gate behaves exactly as it did before. home.js paints the
   waitlist cards; this file only routes to them (window.lynxrWaitlist) and words the refusals. */
const WAITLIST_ON = HOME && !!document.getElementById("gate-wait");
/* NO PASSWORD WHILE ON THE WAITLIST (owner, 2026-11-20: "remove the password thing, just have it so that once we launch
   that is when they put in a password"). A join answered "account" (the email already has an account, is staff, holds an
   invite or is on a Lynx roster) no longer opens the create card. The join card says the email already has access and
   points at "sign in" (home.js). ACCESS_EMAIL remembers that email so the sign-in card is prefilled and its switch
   offers "Create one" for it: a Lynx campaign creator's roster email has access but may have no account yet. */
let ACCESS_EMAIL = "";
function gateAccessFromWaitlist(email) {
  ACCESS_EMAIL = email || "";
  const f = document.getElementById("email");
  if (f && email) f.value = email;
}
const WL_REFUSED_SAYS = "lynxr opens in batches, and this email isn't in one yet. Join the waitlist to get your spot.";
const WL_BAD_CODE_SAYS = "Open the link in your lynxr email on this device, or type the code from it below.";
const WL_INVITED_SAYS = "You're in. Choose a password, or continue with Google with this same email.";
const WL_ACCOUNT_SAYS = "You don't need the waitlist. Create your account below, or sign in if you already have one.";
const PASTE_KEY = "lynxr_pending_paste";
const PASTE_TTL_MS = 2 * 60 * 60 * 1000;   // a waiting paste is good for two hours (consumePendingPaste, confirmRedirect)

let GATE_MODE = "in";
/* ONE PASSWORD FIELD ON SIGN-UP — AND ITS ROLLBACK SWITCH (owner, 2026-09-25: make sign-up more
   frictionless). true: "create your account" asks for the password once; the eye (#toggle-pw) is how
   a typo is caught, and "Forgot your password?" is the way back from one. false: the "Confirm password"
   field returns to sign-up and must match, as before. The agreement tick box does not come back
   either way. Flip, bump the ?v= stamp (and 404.html), push. */
const SIGNUP_ONE_PASSWORD = true;
// The "check your email" state (showSent / startSentCooldown). Declared up here, before anything at
// load can call setGateMode, because `let` is unreadable until its line has run.
let SENT_TO = "", SENT_T = null, SENT_LEFT = 0;

/* THE GATE'S FIELD ERRORS — markInvalid() on the gate's own surface. The
   message stays where every gate message already goes, #err (one line under
   the card's fields, role="status"), and the field it is about is flagged,
   described by it, and focused. app.css turns #err red only while a gate field
   is flagged, so "Signing in…" in the same element stays its normal grey.

   The email shape check is new in the sense that the browser used to do it:
   with `novalidate` on the form, "maya" would otherwise reach Supabase and come
   back as "Wrong email or password", which blames the wrong field. Same loose
   test the old wait list used (home.js), for the reason recorded there — a
   strict pattern refuses real addresses. Named differently because home.js and
   this file share a page. */
const emailShapeOk = LynxrAuth.emailValid;
const GATE_FIELD_OK = {
  email: (el) => emailShapeOk(el.value.trim()),
  pw:    (el) => (GATE_MODE === "in" ? el.value.length > 0 : el.value.length >= LynxrAuth.passwordMinLength),
  pw2:   (el) => el.value === document.getElementById("pw").value,
};
let GATE_ERR_TEXT = "";
function gateFieldError(id, text) {
  const el = document.getElementById(id);
  document.getElementById("err").textContent = text;
  GATE_ERR_TEXT = text;
  clearGateErrors();                // one flagged field at a time: the one the sentence is about
  markInvalid(el, "err");
  el?.focus();
  /* A password is retyped, so select it; an address is usually a few keys from
     right ("maya@gmail"), so the caret is left where the person was typing. */
  if (el && el.type === "password" && el.value) el.select();
}
function clearGateErrors() {
  for (const id of Object.keys(GATE_FIELD_OK)) clearInvalid(document.getElementById(id));
}
/* Fixed means fixed: every edit anywhere in the form re-asks the flagged field,
   so matching the confirm box by retyping the FIRST password clears it too. The
   message goes with the flag only if it is still the one this set — a later
   "Signing in…" is not ours to wipe. */
["input", "change"].forEach((type) => document.getElementById("gate-form")?.addEventListener(type, () => {
  const flagged = Object.keys(GATE_FIELD_OK).map((id) => document.getElementById(id))
    .filter((el) => el && el.getAttribute("aria-invalid") === "true");
  if (!flagged.length) return;
  if (flagged.every((el) => GATE_FIELD_OK[el.id](el))) {
    clearGateErrors();
    const err = document.getElementById("err");
    if (err.textContent === GATE_ERR_TEXT) err.textContent = "";
  }
}));

/* ---------- SIGN IN WITH GOOGLE / APPLE ---------- */

/* THE KILL SWITCH, and the slower of the two. Flipping a provider to false here
   hides its button; flipping both hides the block and the "or" with it. But the
   FASTER lever is the Supabase dashboard — Authentication -> Sign In / Providers
   -> disable — which takes effect immediately for everyone, needs no deploy and
   no ?v= bump. Reach for that one first if a provider misbehaves; this is for
   taking the button off the page afterwards.

   GOOGLE ON (owner, 2026-09-20). The Google Cloud client (project `lynxr`,
   consent screen External + published) and the Supabase provider are both
   configured; `/auth/v1/settings` reports `external.google = true`. Apple stays
   off: it needs a paid Apple Developer account.

   STILL THE FORK RISK (the plan's Stage A step 2): an account whose email is
   unconfirmed does NOT link — Supabase mints a second uid with an empty library
   and a fresh allowance. Two such accounts existed when this flipped: an empty
   one from 2026-08-28 that never signed in, and gawin@lynxr.io, invited and
   not yet accepted. Confirm or delete them before this reaches production. */
const OAUTH_ON = LynxrAuth.providers;
const OAUTH_FLAG = "lynxr_oauth";
let OAUTH_RETURN = null;
let OAUTH_LEAVING = false;
let LINK_USER = null;   // /auth/v1/user from the landing link, read by resume() for the consent record

/* WHAT WE LEFT ON THE DOORSTEP. sessionStorage, not localStorage: it belongs to
   this tab and this trip, and a stale one must not outlive the tab. It carries
   the mode we left in (so a refusal reopens the card the creator was actually
   on) and the privacy version they ticked, because the return lands in a fresh
   page load with none of that in memory. */
function takeOauthFlag() {
  try {
    const raw = sessionStorage.getItem(OAUTH_FLAG);
    sessionStorage.removeItem(OAUTH_FLAG);
    if (!raw) return null;
    const f = JSON.parse(raw);
    // Ten minutes is longer than any real trip to a consent screen and shorter
    // than "I left this tab open over lunch".
    return f && Date.now() - (f.at || 0) < 600000 ? f : null;
  } catch { return null; }
}

/* Same per-request redirect_to as sbSignUp() and the reset mail, for the same
   reason: the project's single Site URL is not necessarily the host that served
   this page. It must also be on Supabase's Redirect URLs allow list
   (https://lynxr.io/** and http://localhost:8811/**) or GoTrue silently sends
   the creator to the Site URL instead — signed in, on the wrong page. */
function oauthStart(provider) {
  OAUTH_LEAVING = true;
  lynxLinkStash();
  try {
    sessionStorage.setItem(OAUTH_FLAG, JSON.stringify({
      provider, mode: GATE_MODE, at: Date.now(),
      agreed: PRIVACY_VERSION,   // the agreement line shows beside Google in both modes
    }));
  } catch {}
  const back = encodeURIComponent(location.origin + CREATOR_PATH);
  location.href = `${SB_URL}/auth/v1/authorize?provider=${provider}&redirect_to=${back}`;
}

/* WHEN THE BUTTONS ARE NOT AN OPTION.
   Creating an account is the only mode the front-door gate in
   supabase/invites.sql applies to, and it is the only mode where a provider
   button can be refused by the trigger. CHANGED 2026-11-20 (plan
   waitlist-referral-queue): the trigger now accepts provider "google" for an
   address on the Lynx roster or with an outstanding invite (Google proves the
   address, so no code is needed), so the buttons stay while invites are the
   gate. A refused Google return comes back through signupError, which offers
   the waitlist. Only seats-full still hides them, with the submit button's answer.
   Signing IN is left alone on purpose: it inserts no row for an account that
   already exists, so a creator who set up with Google keeps their way back in
   whatever the front door is doing. */
function applyOauthState() {
  const box = document.getElementById("gate-oauth");
  if (!box) return;
  const any = OAUTH_ON.google || OAUTH_ON.apple;
  const inGate = GATE_MODE === "in" || GATE_MODE === "up";
  const blocked = GATE_MODE === "up" && SEATS_OPEN === false;
  box.hidden = !any || !inGate || blocked;
  document.getElementById("oauth-google").hidden = !OAUTH_ON.google;
  document.getElementById("oauth-apple").hidden = !OAUTH_ON.apple;
}

for (const p of ["google", "apple"]) {
  document.getElementById("oauth-" + p)?.addEventListener("click", () => {
    /* No tick box (owner, 2026-09-25): the line above the buttons — "by continuing you agree to the
       terms and privacy policy" — is the agreement, and oauthStart() carries its version home. */
    document.getElementById("oauth-google").disabled = true;
    document.getElementById("oauth-apple").disabled = true;
    document.getElementById("gate-go").disabled = true;
    // Ours, never server-supplied — gateBusy uses innerHTML.
    gateBusy(document.getElementById("err"),
      p === "google" ? "Taking you to Google…" : "Taking you to Apple…");
    oauthStart(p);
  });
}

// Browser Back can restore a frozen page with its sign-in controls disabled.
addEventListener("pageshow", (event) => {
  if (!event.persisted || !OAUTH_LEAVING) return;
  OAUTH_LEAVING = false;
  try { sessionStorage.removeItem(OAUTH_FLAG); } catch {}
  for (const id of ["oauth-google", "oauth-apple", "gate-go"]) {
    const button = document.getElementById(id);
    if (button) button.disabled = false;
  }
  document.getElementById("err").textContent = "";
});

function setGateMode(mode) {
  GATE_MODE = mode;
  const up = mode === "up";
  const reset = mode === "reset";
  const sent = mode === "sent";      // account made; waiting on the email link
  /* THE WAITLIST'S FOUR MODES (plan waitlist-referral-queue step 9; "gift" from waitlist-beli-referrals B8; "refer" and the
     queue page from the owner's simplification, 2026-11-20): "wait" (the email box), "refer" (right after joining: text a
     friend), "spot" (THE QUEUE PAGE: the place in line) and "gift" (a friend's invite link: "you're invited"). home.js
     paints all four; here they only swap which block shows. "refer" and "spot" are full pages, not a card
     (body.wl-page in app.css): the backdrop, the x, the number, no app chrome. */
  const wl = mode === "wait" || mode === "spot" || mode === "gift" || mode === "refer";
  const wlPage = mode === "spot" || mode === "refer";
  if (mode !== "up") GATE_UP_NOTE = "";
  const pw = document.getElementById("pw");
  document.getElementById("gate-tagline").textContent =
    mode === "wait" ? "join the waitlist" : mode === "spot" ? "coming soon" : mode === "refer" ? "you're on the list"
      : mode === "gift" ? "skip the waitlist"
      : sent ? "check your email"
      : reset ? "choose a new password" : up ? "create your account" : "for creators";
  // The email is known from the link; asking for it again invites a typo that
  // would silently reset nothing.
  document.getElementById("email").hidden = reset;
  // Sign-up asks once (SIGNUP_ONE_PASSWORD; the eye catches a typo). Reset still asks twice.
  document.getElementById("pw2-wrap").hidden = !(reset || (up && !SIGNUP_ONE_PASSWORD));
  document.getElementById("pw2").value = "";
  /* THE AGREEMENT LINE (owner, 2026-09-25: no tick box). Shown wherever an account can be made —
     create, and sign-in too, where "Continue with Google" makes one for a new address. Where it is
     hidden (reset, check your email) the quiet privacy link under the card takes over, so the
     policy is never printed twice. */
  const consent = up || mode === "in";
  document.getElementById("gate-consent").hidden = !consent;
  const fine = document.querySelector("#gate .gate-fine");
  if (fine) fine.hidden = consent || mode === "wait" || mode === "gift" || wlPage;   // promise lines carry their own policy link; the pages stay bare
  /* THE INVITE FIELD IS HIDDEN HERE TOO — the reset that was missing.
     applySeatState() owns SHOWING it, but it opens with
     `if (GATE_MODE !== "up") return;` and setGateMode only calls it when `up`,
     so nothing ever hid it on the way back. An invite box left over from the
     create form then sat on the SIGN-IN form asking existing creators for a
     code that has never applied to signing in (owner, 2026-09-07: "why is there
     an invite code"). It belongs to creating an account, so every mode change re-decides it.

     THE VALUE IS DELIBERATELY NOT CLEARED. An invite link
     (?e=…&c=…) prefills this field AFTER setGateMode("up") has run, and that
     prefill happens once at load — so clearing on every mode change would cost
     an invited creator their code the first time they toggled to sign-in and
     back, with nowhere to get it again. An invite code must not be silently thrown away. */
  document.getElementById("invite-wrap").hidden = !(up && INVITE_REQUIRED && CODE_ASKED);
  document.getElementById("gate-go").textContent =
    reset ? "Save new password" : up ? "Create account" : "Enter";
  pw.setAttribute("autocomplete", up || reset ? "new-password" : "current-password");
  pw.placeholder = up || reset ? "Password (8+ characters)" : "Password";
  /* "sent" is the state after a successful signup: the account exists and the
     only thing left is the link in their inbox. The whole form goes, because
     every field in it is refused until they confirm — offering a filled-in
     password box that cannot work is the app inviting a failure it already
     knows about. */
  document.getElementById("gate-form").hidden = sent || wl;
  // ...and the check-your-email block takes its place (filled by showSent). Leaving "sent" stops
  // the resend countdown and forgets the other-tab notice.
  document.getElementById("gate-sent").hidden = !sent;
  const wWait = document.getElementById("gate-wait");
  if (wWait) wWait.hidden = mode !== "wait";
  const wSpot = document.getElementById("gate-spot");
  if (wSpot) wSpot.hidden = mode !== "spot";
  const wGift = document.getElementById("gate-gift");
  if (wGift) wGift.hidden = mode !== "gift";
  const wRefer = document.getElementById("gate-refer");
  if (wRefer) wRefer.hidden = mode !== "refer";
  document.getElementById("gate-wl-offer")?.setAttribute("hidden", "");
  document.body.classList.toggle("gate-wl", wl);
  document.body.classList.toggle("wl-page", wlPage);
  if (!sent) {
    clearInterval(SENT_T);
    SENT_LEFT = 0;
    document.getElementById("gate-sent-done").hidden = true;
  }
  // Nothing to switch to mid-reset, and no point offering another reset mail.
  document.querySelector(".gate-switch").hidden = reset || wlPage;
  document.getElementById("forgot-wrap").hidden = up || reset || sent || wl;
  /* In "sent" this doubles as the safeguard the old wording carried in a
     sentence. sbSignUp cannot tell a NEW address from one that already has an
     account without leaking which is which, so both land here — and someone who
     re-used an existing address is waiting for a link that was never sent.
     "already have an account? sign in" is exactly what they need, and it says
     the same thing to everyone, so it leaks nothing. */
  const toIn = up || sent || mode === "wait" || mode === "gift";
  document.getElementById("switch-lede").textContent =
    toIn ? "Already have an account?" : "Don't have an account?";
  document.getElementById("switch-mode").textContent = toIn ? "Sign in" : gateWaitFirst() ? "Join the waitlist" : "Create one";
  document.getElementById("err").textContent = "";
  clearGateErrors();
  // The resend link belongs to a failed sign-in, not to the create form.
  document.getElementById("resend-wrap").hidden = true;
  // Same reset, same reason: the seats-full fallback belongs to a live "we're
  // full" answer, not to whatever mode is being switched to.
  document.getElementById("gate-full")?.setAttribute("hidden", "");
  // Both modes share one submit button, so a seat refusal that disabled it must
  // be lifted on the way back to sign-in or existing creators are locked out by
  // a rule that was never about them.
  document.getElementById("gate-go").disabled = false;
  if (up) { if (SEATS_OPEN === null) refreshSeats(); else applySeatState(); }
  applyOauthState();
  paintGateLynxNote(mode);
}

/* WAITLIST FIRST: on the home page with the waitlist markup, "create an account" means "join the waitlist" unless a link
   says otherwise. A brief link (?lynx=), a release or invite link (?c= / ?e=) keep the create card exactly as before. */
const gateWaitFirst = () => WAITLIST_ON && !LYNX_LINK && !INVITE && !INVITED_EMAIL
  && !(ACCESS_EMAIL && (document.getElementById("email")?.value || "").trim().toLowerCase() === ACCESS_EMAIL);
/** home.js, for a join answered "account" (on the Lynx roster, holding an invite, or already signed up): the create card
    with their email in it and one line saying why. A gift link passes its own line (`note`), and "make my account now"
    passes {askCode: true}, so the invite-code field shows BEFORE submit (the code is in their email), not as an error
    after. One argument behaves exactly as before. */
function gateUpFromWaitlist(email, note, opts) {
  const f = document.getElementById("email");
  if (f && email) f.value = email;
  GATE_UP_NOTE = typeof note === "string" && note ? note : WL_ACCOUNT_SAYS;   // before the mode change: setGateMode("up") keeps it and paints it (paintGateLynxNote)
  if (opts?.askCode) CODE_ASKED = true;
  setGateMode("up");
  document.getElementById(email ? "pw" : "email")?.focus();
}

/* THE MERGED HOME'S GATE OPEN/CLOSE. On every other page #gate is simply the
   page — there is nothing to open it FROM or close it BACK TO. Here it is one
   layer among three, so opening and closing it are real actions. */
function showGate(mode) {
  if (!HOME) return;
  /* The blurred script behind the card belongs only to the paste path — "sign in" or a
     bare get-started must not inherit it from an abandoned earlier paste. The paste
     path un-hides it again right after calling this. */
  const tease = document.getElementById("gate-tease");
  if (tease) tease.hidden = true;
  document.body.classList.add("gate-on");
  setGateMode(mode);
  // A real history entry, so the browser Back button closes the card. The
  // state object is what popstate below tests, so a Back that lands on some
  // OTHER entry does not get mistaken for this one.
  try { history.pushState({ lynxrGate: 1 }, "", location.pathname + location.search); } catch {}
  document.getElementById(mode === "reset" ? "pw" : mode === "wait" ? "wl-email" : mode === "spot" ? "wl-num"
    : mode === "refer" ? "wlr-big" : mode === "gift" ? "wlg-email" : "email")?.focus();
}
function hideGate() {
  document.body.classList.remove("gate-on", "wl-page");
  document.getElementById("err").textContent = "";
  clearGateErrors();
}
addEventListener("popstate", () => { if (HOME) hideGate(); });
document.getElementById("gate-back")?.addEventListener("click", () => {
  if (history.state && history.state.lynxrGate) history.back(); else hideGate();
});
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-gate]");
  if (!t || !HOME) return;
  e.preventDefault();           // the control is a real <a href="/"> so it works with JS off
  if (t.dataset.gate === "wait") {                 // the waitlist (home.js); without it, the create card as before
    if (window.lynxrWaitlist) window.lynxrWaitlist.open(); else showGate("up");
    return;
  }
  showGate(t.dataset.gate === "in" ? "in" : "up");
});

lynxLinkInit();   // a brief link (?lynx=), before anything below opens the gate

// The homepage CTA links to ?signup=1, so "Create your account" lands on the
// create form rather than the sign-in form the visitor has no credentials for.
/* With the waitlist (plan waitlist-referral-queue): a bare ?signup=1 (no e/c/lynx) is the public "get started" link and
   opens the waitlist card below instead; a release or invite link carries e/c and behaves exactly as before. */
if (/[?&]signup=1\b/.test(location.search) && !gateWaitFirst()) setGateMode("up");

/* An invite link carries both halves — ?e=<address>&c=<code> — so the invited
   person types a password and nothing else. Filling these in is also the only
   way the address is guaranteed to match the invite: retyping it is where the
   typo lives, and a mismatched address reads as "you're not invited". */
if (INVITED_EMAIL) {
  document.getElementById("email").value = INVITED_EMAIL;
  setGateMode("up");
}
if (INVITE) {
  const f = document.getElementById("invite");
  if (f) f.value = INVITE;
}
/* ON THE HOME PAGE THE GATE IS A LAYER THAT HAS TO BE OPENED. /creatorsonly/
   was retired on 2026-09-15 (owner: "you can delete the creators only, the
   creators either have an account or make an account on lynxr.io main page");
   its stub forwards every link here with the query string intact. On that page
   the gate WAS the page, so setGateMode() alone was enough; here it would set
   the mode of a card nobody can see and leave the invited creator on the
   marketing page. Open it. A creator who is already signed in is taken into
   the app by resume() at the end of this file, which also closes the gate. */
if (HOME && (/[?&]signup=1\b/.test(location.search) || INVITED_EMAIL || INVITE)) {
  if (gateWaitFirst() && window.lynxrWaitlist) window.lynxrWaitlist.open();
  else {
    showGate("up");
    if (INVITED_EMAIL) document.getElementById("pw")?.focus();
  }
}
/* A brief link opened signed out: the sign-in card, with one line saying why (paintGateLynxNote). Not when an invite or
   sign-up link already opened the card, not when a session is stored (resume() takes them in), and not when the
   address carries a confirmation or provider return (sessionFromLink() owns those). */
if (HOME && LYNX_LINK && !document.body.classList.contains("gate-on") && !loadSession()?.refresh_token
    && !/access_token|refresh_token|error/.test(location.hash)) {
  showGate("in");
}

/* Forgot password. Supabase answers /recover with 200 whether or not the
   address exists — deliberately, so the endpoint can't be used to find out who
   has an account — so the wording below must not claim a mail was sent. */
document.getElementById("gate-forgot").addEventListener("click", async () => {
  const err = document.getElementById("err");
  const btn = document.getElementById("gate-forgot");
  const email = (document.getElementById("email").value || "").trim();
  if (!email) {
    gateFieldError("email", "Enter your email first, then tap Forgot your password.");
    return;
  }
  if (!emailShapeOk(email)) {
    gateFieldError("email", "Check your email address — it should look like name@example.com.");
    return;
  }
  btn.disabled = true; btn.setAttribute("aria-busy", "true");
  err.textContent = "Sending…";
  try {
    err.textContent = await LynxrAuth.requestPasswordReset({
      origin: SB_URL, key: SB_KEY, email,
      redirectTo: withLynxLink(location.origin + CREATOR_PATH), request: fetch,
    });
  } catch (ex) {
    err.textContent = ex.message;
  } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
});

/* Recovery for an address that never got its link, or whose link expired.
   Without this the only route is to sign up again — and Supabase answers a
   repeat signup for an existing address with a decoy that sends nothing, so
   the creator would be told to check an inbox nothing is coming to. With
   confirmation on and 50+ signups, some will land here; a dead end at the
   front door is the most expensive kind. */
let RESEND_FOR = "";

function showResend(email) {
  RESEND_FOR = email;
  document.getElementById("resend-wrap").hidden = false;
}

document.getElementById("gate-resend").addEventListener("click", async () => {
  const btn = document.getElementById("gate-resend");
  const err = document.getElementById("err");
  const email = RESEND_FOR || (document.getElementById("email").value || "").trim();
  if (!email) { gateFieldError("email", "Enter your email first."); return; }
  btn.disabled = true;
  err.textContent = "Sending…";
  try {
    await sbResendSignup(email);   // same redirect as sign-up, pasted video included
    err.textContent = "Sent — check your inbox, and your spam folder.";
    document.getElementById("resend-wrap").hidden = true;
  } catch (ex) {
    const m = String(ex.message || "");
    // Supabase answers /resend with 200 even for an address that is already
    // confirmed — the same refusal to confirm who has an account that signup
    // makes. So there is no "already confirmed" case to report here; only a
    // genuine transport or rate-limit failure reaches this branch.
    err.textContent = /rate|too many|429|for security purposes/i.test(m)
      ? "Too many emails just now — wait a minute and try again."
      : "Couldn't send it. Check the address and try again.";
  } finally { btn.disabled = false; }
});

document.getElementById("switch-mode").addEventListener("click", () => {
  /* From sign in: the waitlist when it is the way in (the typed email comes along), else the create card. From
     create / check your email / the waitlist card: sign in. */
  if (GATE_MODE === "in" && gateWaitFirst() && window.lynxrWaitlist) {
    window.lynxrWaitlist.open((document.getElementById("email").value || "").trim());
    return;
  }
  setGateMode(GATE_MODE === "up" || GATE_MODE === "sent" || GATE_MODE === "wait" || GATE_MODE === "gift" ? "in" : "up");
  document.getElementById(document.getElementById("email").value ? "pw" : "email").focus();
});
document.getElementById("gate-wl-offer-go")?.addEventListener("click", () => {
  window.lynxrWaitlist?.open((document.getElementById("email").value || "").trim());
});

/* CHECK YOUR EMAIL (owner, 2026-09-25) — after a sign-up. The resend waits out the same 60 seconds
   Supabase enforces per address (or whatever a 429 says is left), so the button never offers what the
   server will refuse. */
function startSentCooldown(seconds) {
  clearInterval(SENT_T);
  SENT_LEFT = Math.max(0, Math.ceil(Number(seconds) || 0));
  const b = document.getElementById("gate-sent-resend");
  if (!b) return;
  const paint = () => {
    b.disabled = SENT_LEFT > 0;
    b.textContent = SENT_LEFT > 0 ? `send it again in ${SENT_LEFT}s` : "send it again";
  };
  paint();
  if (SENT_LEFT > 0) SENT_T = setInterval(() => {
    SENT_LEFT -= 1;
    paint();
    if (SENT_LEFT <= 0) clearInterval(SENT_T);
  }, 1000);
}
function showSent(email, wait) {
  SENT_TO = email;
  setGateMode("sent");
  document.getElementById("gate-sent-done").hidden = true;
  document.getElementById("gate-sent-addr").textContent = email;
  startSentCooldown(wait);
  // Programmatic focus on the sentence (tabindex -1), so a screen reader reads where the mail went.
  document.getElementById("gate-sent-to").focus();
}
document.getElementById("gate-sent-resend")?.addEventListener("click", async () => {
  if (SENT_LEFT > 0 || !SENT_TO) return;
  const err = document.getElementById("err");
  document.getElementById("gate-sent-resend").disabled = true;
  gateBusy(err, "Sending…");
  try {
    await sbResendSignup(SENT_TO);
    err.textContent = "Sent again — check your inbox and spam folder.";
    startSentCooldown(60);
  } catch (ex) {
    const out = resendError(ex.message);
    err.textContent = out.text;
    startSentCooldown(out.cooldown);
  }
});
// A typo in the address: back to the create form with the address selected. The password was cleared
// after the sign-up went out, so it is typed again.
document.getElementById("gate-sent-change")?.addEventListener("click", () => {
  setGateMode("up");
  const e = document.getElementById("email");
  e.focus();
  e.select();
});
/* THE LINK OPENED IN ANOTHER TAB OF THIS BROWSER: the session appears in localStorage. Say so instead
   of leaving this tab on "check your email" forever, and drop THIS tab's copy of the pending paste —
   the other tab has already sent it (queueAdaptation's per-video dedupe is the backstop). */
addEventListener("storage", (e) => {
  if (e.key !== SB_SESSION_KEY || !e.newValue || GATE_MODE !== "sent" || unlocked) return;
  try { sessionStorage.removeItem(PASTE_KEY); } catch {}
  document.getElementById("gate-sent-done").hidden = false;
});
document.getElementById("gate-sent-here")?.addEventListener("click", () => location.reload());

document.getElementById("gate-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = document.getElementById("err");
  const btn = document.getElementById("gate-go");
  const email = (document.getElementById("email").value || "").trim();
  const pw = document.getElementById("pw");
  const pw2 = document.getElementById("pw2");

  /* Setting a new password after a reset link. Checked BEFORE the email test
     below, because this mode deliberately has no email field — the link
     already said who this is. */
  if (GATE_MODE === "reset") {
    if (pw.value.length < LynxrAuth.passwordMinLength) { gateFieldError("pw", "Use at least 8 characters for your password."); return; }
    if (pw.value !== pw2.value) { gateFieldError("pw2", "Those two passwords don't match — retype the second one."); return; }
    clearGateErrors();
    btn.disabled = true; btn.setAttribute("aria-busy", "true");
    err.textContent = "Saving…";
    try {
      // sbFetch carries the recovery session the link established, and refreshes
      // it if the person sat on this screen past the hour.
      await sbFetch("/auth/v1/user", { method: "PUT", body: JSON.stringify({ password: pw.value }) });
      pw.value = ""; pw2.value = "";
      await pull();
      unlock();
    } catch (ex) {
      err.textContent = /same.*password|different from the old/i.test(ex.message || "")
        ? "That's the password you already had — pick a different one."
        : "Couldn't save the new password. Ask for a fresh reset link and try again.";
      btn.disabled = false; btn.removeAttribute("aria-busy");
    }
    return;
  }

  if (!email || !pw.value) {
    gateFieldError(email ? "pw" : "email", "Enter your email and password.");
    return;
  }
  if (!emailShapeOk(email)) {
    gateFieldError("email", "Check your email address — it should look like name@example.com.");
    return;
  }

  if (GATE_MODE === "up") {
    // Known-full: refuse here rather than sending a request that can only come
    // back as a 500. If the answer never arrived (SEATS_OPEN === null) the
    // signup goes ahead and the trigger decides — the check is a courtesy.
    if (SEATS_OPEN === false) { err.textContent = FULL_MSG; return; }
    if (pw.value.length < LynxrAuth.passwordMinLength) { gateFieldError("pw", "Use at least 8 characters for your password."); return; }
    if (!SIGNUP_ONE_PASSWORD && pw.value !== pw2.value) { gateFieldError("pw2", "Those two passwords don't match — retype the second one."); return; }
    clearGateErrors();
    btn.disabled = true; btn.setAttribute("aria-busy", "true");
    err.textContent = "Creating your account…";
    try {
      const code = (document.getElementById("invite")?.value || INVITE).trim();
      const outcome = await sbSignUp(email, pw.value, code);
      pw.value = ""; pw2.value = "";
      /* Nothing in the form works until the link is clicked, so the check-your-email block replaces
         it. Its "Already have an account? Sign in" line covers the re-used address, where Supabase
         sends nothing and deliberately will not say so. */
      if (outcome === "confirm") { showSent(email, 60); return; }
      await pull();
      // The agreement, on the row (the same shape resume() writes for a link landing).
      ME.privacyAccepted = { version: PRIVACY_VERSION, terms: TERMS_VERSION, at: new Date().toISOString(), via: "password" };
      save();
      unlock();
    } catch (ex) {
      err.textContent = signupError(ex.message);
    } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    return;
  }

  clearGateErrors();
  btn.disabled = true; btn.setAttribute("aria-busy", "true");
  /* The mark, working — the same signal the brand lookup and the script write
     use. Every failure line below stays on textContent: those render messages
     derived from server responses, and innerHTML would make that an injection. */
  gateBusy(err, "Signing in…");
  let signedIn = false;
  try {
    await sbSignIn(email, pw.value);
    signedIn = true;
    pw.value = "";
    gateBusy(err, "Loading your account…");
    await pull();
    unlock();
  } catch (ex) {
    const m = ex.message || "";
    // Once sign-in succeeded the password was fine, so never blame it for what
    // is really a failure to load the account.
    if (/Email not confirmed/i.test(m)) showResend(email);
    err.textContent = signedIn ? accountLoadError(m)
      : /Email not confirmed/i.test(m)
      ? "Confirm your email first — check your inbox for the link."
      : /Invalid login|invalid_grant|Sign-in failed/i.test(m)
      ? "Wrong email or password."
      : "Could not sign in — check your connection.";
    pw.select();
  } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
});

/** Signed in, but the account wouldn't load. The commonest cause by a mile is
    that supabase/schema.sql has never been run, so lynxr_creators does not
    exist and PostgREST answers PGRST205. Reporting that as "check your
    connection" is how you end up retyping a correct password and then trying
    to create an account you already have. */
function accountLoadError(m) {
  if (/PGRST205|PGRST106|lynxr_creators|schema cache/i.test(m)) {
    return "Signed in — but the creator tables don't exist yet. Run supabase/schema.sql in the Supabase SQL editor.";
  }
  return "Signed in, but couldn't load your account — reload to retry.";
}

document.getElementById("toggle-pw").addEventListener("click", () => {
  const pw = document.getElementById("pw");
  const showing = pw.type === "text";
  pw.type = showing ? "password" : "text";
  const label = showing ? "Show password" : "Hide password";
  const b = document.getElementById("toggle-pw");
  b.setAttribute("aria-pressed", String(!showing));
  b.setAttribute("aria-label", label);
  b.setAttribute("title", label);
  pw.focus();
});

// Always a FRESH composer, exactly like pressing new-chat: re-rendering the
// view is what clears the field and resets the company picker.
document.getElementById("nav-new").addEventListener("click", () => go({ kind: "new" }));
document.getElementById("nav-discover")?.addEventListener("click",()=>go({kind:"discover"}));

// Tapping the dimmed page closes the drawer. The scrim is a ::after
// pseudo-element on <body> so it can't carry its own handler — clicks on it
// land on <body>. Rail items already close it via go(); this covers the far
// more common "open it, change my mind, tap the page" gesture, which
// previously left the menu stuck open.
document.addEventListener("click", (e) => {
  if (!document.body.classList.contains("side-open")) return;
  if (e.target.closest("#side") || e.target.closest("#side-open")) return;
  document.body.classList.remove("side-open");
});

/* THE RAIL LOGO: the same destination as New script. From anywhere else it
   IS #nav-new — go() closes the phone drawer and moves focus to the pane. On
   New script itself it deliberately does NOT call go(): that rebuilds the
   composer and throws away a half-pasted link (measured — #nav-new does
   exactly that), and a logo is clicked absent-mindedly far more often than a
   button labelled "New script". There it only closes the drawer, handing
   focus to the pane the way go() would so a keyboard user is not left on a
   control that just slid off-screen. */
/* THE DRAWER'S WAY OUT (owner, 2026-09-16: "add a left arrow indicating its
   going to go back and leave the screen with a left animation"). The arrow in
   the drawer's header and Escape both close it; app.css slides it back out to
   the left. Focus returns to the menu button that opened it, so a keyboard user
   is never left on a control that just slid off-screen. */
function closeSideDrawer() {
  if (!document.body.classList.contains("side-open")) return;
  closeAcctMenu(false);
  document.body.classList.remove("side-open");
  const toggle = document.getElementById("side-open");
  toggle?.setAttribute("aria-expanded", "false");
  toggle?.focus({ preventScroll: true });
}
document.getElementById("side-close")?.addEventListener("click", closeSideDrawer);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSideDrawer();
});

document.getElementById("nav-home")?.addEventListener("click", () => {
  if (VIEW.kind !== "new") { go({ kind: "new" }); return; }
  if (!document.body.classList.contains("side-open")) return;
  document.body.classList.remove("side-open");
  document.getElementById("side-open")?.setAttribute("aria-expanded", "false");
  document.getElementById("pane-head")?.focus({ preventScroll: true });
});
document.getElementById("nav-library").addEventListener("click", () => go({ kind: "library" }));
wireAcctMenu();
document.getElementById("nav-posts")?.addEventListener("click", () => { go({ kind: "posts" }); refreshPosts(); });
document.getElementById("nav-you").addEventListener("click", () => go({ kind: "you" }));
document.getElementById("nav-plan").addEventListener("click", () => go({ kind: "plan" }));
document.getElementById("nav-invite")?.addEventListener("click", () => { go({ kind: "invite" }); if (GIFTS_STATE !== "loading") refreshGifts(); });
document.getElementById("nav-lynx").addEventListener("click", () => go({ kind: "lynx" }));
/* BACK AND FORWARD (plan creator-library-campaign-sections.md). Only entries this app wrote (history.state.lynxrView)
   are pages; anything else (a #fragment link, the sign-in card's entry) is ignored. Never reads the URL (contract C4). */
addEventListener("popstate", (e) => {
  if (!unlocked) return;
  const r = e.state && e.state.lynxrView;
  if (!r) return;
  const v = { kind: r.kind };
  if (r.key) v.key = r.key;
  if (r.briefId) v.briefId = r.briefId;
  if (r.id) v.id = r.id;
  go(v, { nav: "none" });
});
/* THE RAIL TOGGLE AND SETTINGS STAY ONE FACT. theme.js owns the flip and
   announces it; this mirrors the choice into ME so it reaches the creator's
   other devices (same job as Settings' own change handler), and keeps the
   Settings select honest if it is on screen when the rail toggle is pressed. */
document.addEventListener("lynxr-theme", (e) => {
  ME.theme = e.detail.theme;
  save();
  const sel = document.getElementById("me-theme");
  if (sel) sel.value = e.detail.theme;
});
document.getElementById("nav-feedback").addEventListener("click", () => go({ kind: "feedback" }));
// The footer's Feedback link is a view, not a URL, exactly like nav-feedback
// above — it stays inside the app instead of navigating anywhere.
document.getElementById("foot-feedback")?.addEventListener("click", () => go({ kind: "feedback" }));

// The send overlay's only three exits — the X, Escape, and "Read it" (wired
// inside renderSendOverlay() itself, since that node is rebuilt on every
// repaint). No backdrop handler: it does not close on a click outside it.
document.getElementById("send-close")?.addEventListener("click", closeSendOverlay);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.getElementById("send-modal")?.hidden) closeSendOverlay();
});

/** WHAT CAME BACK INSTEAD OF A SESSION. GoTrue puts a provider failure in the
    same URL fragment a confirmation link uses, so this is the only code that can
    see it — GitHub Pages never receives a fragment.

    The refusals a creator can actually hit here are THE SAME REFUSALS
    /auth/v1/signup gives, because the same BEFORE INSERT trigger
    (supabase/invites.sql) decides both. So they go through signupError() and say
    the same words in both places rather than growing a second vocabulary that
    drifts.

    A CANCEL IS NOT A FAILURE. Someone who backed out of Google's account chooser
    made a decision; telling them something went wrong is a lie and it is the
    message they will read most often. Empty string, quiet card. */
function oauthReturnError(p) {
  const code = p.get("error_code") || p.get("error") || "";
  const desc = p.get("error_description") || "";
  const common = LynxrAuth.oauthError(code, desc);
  return common.kind === "unknown" ? signupError(desc || code) : common.message;
}

/** A confirmation (or recovery) link comes back here with the session in the
    URL fragment. Take it, strip it out of the address bar so the tokens never
    sit in history or get pasted into a chat, and go straight in — otherwise a
    creator clicks "confirm", lands on the login form, and has to type the
    password they set thirty seconds ago.

    Fragments never reach a server, so this is the only place that can read it;
    GitHub Pages sees nothing. */
async function sessionFromLink() {
  /* Read and clear the doorstep note BEFORE the early return below, so a plain
     reload — which is what "they wandered off at Google and came back later"
     looks like — throws it away instead of attributing a later confirmation
     link to an OAuth trip that never finished. */
  const oa = takeOauthFlag();
  const hash = location.hash || "";
  if (!hash.includes("access_token") && !hash.includes("error")) return false;
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  history.replaceState(null, "", location.pathname + location.search);

  const err = p.get("error_description") || p.get("error");
  if (err) {
    // A provider refusal reopens the card they left from; a spent confirmation link opens sign-in,
    // because the account already exists and signing in is how an unconfirmed one gets a new link.
    if (HOME) showGate(oa ? (oa.mode === "in" ? "in" : "up") : "in");
    document.getElementById("err").textContent = oa
      ? oauthReturnError(p)
      : /expired|invalid/i.test(err)
        ? "That confirmation link has expired or was already used. Sign in below — if your email still "
          + "needs confirming, you'll be offered a new link."
        : decodeURIComponent(err).replace(/\+/g, " ");
    return false;
  }
  const access_token = p.get("access_token"), refresh_token = p.get("refresh_token");
  if (!access_token || !refresh_token) return false;
  try {
    // The fragment carries no user object, and we need the id to read the row.
    const res = await fetch(`${SB_URL}/auth/v1/user`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${access_token}` } });
    if (!res.ok) return false;
    LINK_USER = await res.json();
    adoptSession({ access_token, refresh_token, user: LINK_USER });
    OAUTH_RETURN = oa;
    // A recovery link authenticates but does NOT change the password. Dropping
    // straight into the app would look like success while leaving the old
    // password in place — so the next sign-in fails exactly as before and the
    // reset appears not to have worked. Say so by asking for the new one.
    // An invite link is the same case: the account has no password yet, and
    // the agency app signs in with nothing else (2026-09-17).
    const kind = p.get("type");
    return kind === "recovery" || kind === "invite" ? kind : true;
  } catch { return false; }
}

// Arriving from a confirmation link, or a session already stored here.
(async function resume() {
  const link = await sessionFromLink();
  if (link === "recovery" || link === "invite") {
    if (HOME) showGate("reset"); else setGateMode("reset");
    document.getElementById("pw").focus();
    document.getElementById("err").textContent =
      link === "invite" ? "Choose a password to finish." : "Set a new password to finish.";
    return;
  }
  if (link) {
    /* The paste that rode the confirmation email (?paste=, see confirmRedirect). Honoured ONLY here —
       a fresh session came in this same load's fragment — so a crafted lynxr.io/?paste=… can never
       make a signed-in creator spend a script. consumePendingPaste() sends it once the app renders. */
    if (LINK_PASTE && !OAUTH_RETURN) stashLinkPaste(LINK_PASTE);
    const had = restoreLocalMe();   // same reason as the session path below
    try { await pull(); } catch (ex) {
      if (!had) { document.getElementById("err").textContent = accountLoadError(ex.message || ""); return; }
      SYNC_OK = false;
      if (DIRTY) scheduleRetry();
    }
    /* CONSENT, RECORDED ON THE ROW (owner, 2026-09-25: the tick box became the line "by continuing you
       agree to the terms and privacy policy"). Any account that reaches the app through a link —
       confirmation or provider — without a record gets one here, once: the versions and moment from the
       signup metadata when there are some (consentStamp), otherwise the versions in force now. Before
       this, an account confirmed by email never got a record at all. */
    if (!ME.privacyAccepted) {
      const c = (LINK_USER && LINK_USER.user_metadata && LINK_USER.user_metadata.consent) || {};
      ME.privacyAccepted = {
        version: c.privacy || (OAUTH_RETURN && OAUTH_RETURN.agreed) || PRIVACY_VERSION,
        terms: c.terms || TERMS_VERSION,
        at: c.at || new Date().toISOString(),
        via: OAUTH_RETURN ? OAUTH_RETURN.provider : (c.via || "email"),
      };
      save();
    }
    unlock();
    return;
  }
  const sess = loadSession();
  if (!sess?.refresh_token) return;
  try { await sbRefresh(sess.refresh_token); }
  catch { clearSession(); if (HOME && LYNX_LINK) { lynxLinkStash(); showGate("in"); } return; }
  /* THE DEVICE MIRROR GOES IN FIRST, BEFORE THE NETWORK IS ASKED ANYTHING.
     Two things fall out of the order. A send that never reached Supabase is
     back in ME by the time pull() runs, so the merge carries it up instead of
     the server's copy erasing it — which is what made a dropped write
     permanent. And if pull() fails outright, there is still a row to open the
     app with: a creator on a dead connection sees their library and their
     waiting card rather than a sign-in error, and the outbox pushes whatever
     is pending the moment the connection returns. */
  const mirrored = restoreLocalMe();
  try {
    await pull();
  } catch (ex) {
    if (!mirrored) {
      document.getElementById("err").textContent = accountLoadError(ex.message || "");
      return;
    }
    SYNC_OK = false;
    if (DIRTY) scheduleRetry();
  }
  unlock();
})();
